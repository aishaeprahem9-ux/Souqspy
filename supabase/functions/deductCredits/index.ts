import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-edge-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ADMIN_EMAILS = new Set(['maadcox52@gmail.com']);
const FIREBASE_PROJECT_ID = 'sylvan-synthesizer-67cdj';
const FIREBASE_DATABASE_ID = 'ai-studio-66d8334a-cbf7-4f23-adb8-cf4b8aedb17d';

interface DeductRequest {
  uid?: string;
  user_gmail?: string;
  feature?: string;
  ai_unlimited?: boolean;
  initial_credits?: number;
  amount?: number;
}

function roundCredits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getGoogleAccessTokenFromServiceAccount(serviceAccountJson: string): Promise<string> {
  const sa = JSON.parse(serviceAccountJson) as {
    client_email: string;
    private_key: string;
    token_uri?: string;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );
  const unsigned = `${header}.${payload}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${base64UrlEncode(new Uint8Array(sig))}`;

  const tokenRes = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google OAuth failed: ${tokenRes.status} ${errText}`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token: string };
  return tokenJson.access_token;
}

async function deductInFirestoreRest(
  uid: string,
  userGmail: string,
  serviceAccountJson: string,
  amount: number
): Promise<{ deducted: boolean; reason?: string; ai_credits?: number }> {
  const accessToken = await getGoogleAccessTokenFromServiceAccount(serviceAccountJson);
  const docName = `projects/${FIREBASE_PROJECT_ID}/databases/${FIREBASE_DATABASE_ID}/documents/users/${encodeURIComponent(uid)}`;
  const docUrl = `https://firestore.googleapis.com/v1/${docName}`;

  const getRes = await fetch(docUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!getRes.ok) {
    throw new Error(`Firestore read failed: ${getRes.status}`);
  }
  const docData = (await getRes.json()) as {
    fields?: {
      gmail?: { stringValue?: string };
      ai_credits?: { integerValue?: string; doubleValue?: number };
      ai_unlimited?: { booleanValue?: boolean };
      suspended?: { booleanValue?: boolean };
    };
  };

  const fields = docData.fields || {};
  const gmail = (fields.gmail?.stringValue || userGmail || '').toLowerCase();
  if (ADMIN_EMAILS.has(gmail)) {
    return { deducted: false, reason: 'admin_exempt' };
  }
  if (fields.ai_unlimited?.booleanValue === true) {
    return { deducted: false, reason: 'unlimited_exempt' };
  }
  if (fields.suspended?.booleanValue === true) {
    return { deducted: false, reason: 'suspended' };
  }

  const currentCredits = roundCredits(Number(fields.ai_credits?.doubleValue ?? fields.ai_credits?.integerValue ?? 0));
  const deductAmount = roundCredits(Math.max(0, amount));
  if (deductAmount <= 0) {
    return { deducted: false, reason: 'zero_cost', ai_credits: currentCredits };
  }
  if (currentCredits <= 0 || currentCredits < deductAmount) {
    return { deducted: false, reason: 'insufficient_credits', ai_credits: currentCredits };
  }

  const nextCredits = roundCredits(Math.max(0, currentCredits - deductAmount));
  const creditsField = Number.isInteger(nextCredits)
    ? { integerValue: String(nextCredits) }
    : { doubleValue: nextCredits };

  const patchRes = await fetch(
    `${docUrl}?updateMask.fieldPaths=ai_credits&updateMask.fieldPaths=updated_at`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          ai_credits: creditsField,
          updated_at: { timestampValue: new Date().toISOString() },
        },
      }),
    }
  );
  if (!patchRes.ok) {
    const errText = await patchRes.text();
    throw new Error(`Firestore update failed: ${patchRes.status} ${errText}`);
  }

  return { deducted: true, ai_credits: nextCredits };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const expectedSecret = Deno.env.get('SUPABASE_EDGE_SECRET');
    if (expectedSecret) {
      const provided = req.headers.get('x-edge-secret') || '';
      if (provided !== expectedSecret) {
        return new Response(JSON.stringify({ error: 'Unauthorized edge caller' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const body = (await req.json()) as DeductRequest;
    const uid = String(body.uid || '').trim();
    const userGmail = String(body.user_gmail || '').trim().toLowerCase();
    const feature = String(body.feature || 'ai_tool').trim();
    const amount = roundCredits(
      typeof body.amount === 'number' && Number.isFinite(body.amount) ? Math.max(0, body.amount) : 1
    );

    if (!uid) {
      return new Response(JSON.stringify({ error: 'uid is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (ADMIN_EMAILS.has(userGmail) || body.ai_unlimited === true) {
      return new Response(
        JSON.stringify({
          deducted: false,
          reason: ADMIN_EMAILS.has(userGmail) ? 'admin_exempt' : 'unlimited_exempt',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (amount <= 0) {
      return new Response(
        JSON.stringify({
          deducted: false,
          reason: 'zero_cost',
          ai_credits: typeof body.initial_credits === 'number' ? roundCredits(body.initial_credits) : null,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Mode 1: Direct Firestore REST API deduction (requires FIREBASE_SERVICE_ACCOUNT_JSON secret from user-owned GCP project)
    const firebaseSaJson = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON');
    if (firebaseSaJson && firebaseSaJson.trim().startsWith('{')) {
      const result = await deductInFirestoreRest(uid, userGmail, firebaseSaJson, amount);
      const statusCode = result.reason === 'insufficient_credits' ? 402 : 200;
      return new Response(JSON.stringify({ ...result, backend: 'firebase_firestore_rest' }), {
        status: statusCode,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Mode 2: Hybrid Supabase Postgres wallet fallback (works on Firebase Starter Tier with zero GCP billing/IAM)
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: 'Supabase credentials are not configured in Edge Function secrets.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const { data, error } = await supabase.rpc('deduct_user_credit', {
      p_uid: uid,
      p_gmail: userGmail,
      p_feature: feature,
      p_seed_credits: roundCredits(Math.max(0, Number(body.initial_credits ?? 0))),
      p_amount: amount,
    });

    if (error) {
      throw new Error(error.message);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (row && row.deducted === false && row.reason === 'insufficient_credits') {
      return new Response(
        JSON.stringify({
          deducted: false,
          reason: 'insufficient_credits',
          ai_credits: 0,
          error: 'رصيدك خلص، جدد باقتك عبر واتساب',
          backend: 'supabase_postgres',
        }),
        { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        deducted: Boolean(row?.deducted ?? true),
        ai_credits: row?.remaining_credits ?? null,
        backend: 'supabase_postgres',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'deductCredits failed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
