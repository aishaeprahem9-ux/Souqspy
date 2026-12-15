import type { IncomingMessage, ServerResponse } from 'node:http';
import firebaseConfig from '../../firebase-applet-config.json';
import { runAdStudioGeneration } from '../../src/server/adStudioService';
import { getUpstashConfig, roundCredits, type PlanTier } from '../../lib/upstash';

type VercelRequest = IncomingMessage & {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
};

type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => VercelResponse;
  setHeader: (name: string, value: string | string[]) => void;
  end: (chunk?: unknown) => VercelResponse;
};

function readEnvClean(name: string): string {
  const raw = process.env[name]?.trim() || '';
  if (!raw) return '';
  const lower = raw.toLowerCase();
  const isPlaceholder =
    lower.startsWith('your_') ||
    lower.startsWith('your-') ||
    lower === 'placeholder' ||
    lower.includes('replace_me') ||
    lower.includes('changeme') ||
    /^x{4,}$/i.test(raw) ||
    /^<.+>$/.test(raw);
  return isPlaceholder ? '' : raw;
}

function getHeader(req: VercelRequest, name: string): string {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0] || '';
  return typeof val === 'string' ? val : '';
}

async function parseJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function isAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === 'maadcox52@gmail.com';
}

async function verifyFirebaseBearerToken(
  req: VercelRequest
): Promise<{ uid: string; email: string; token: string } | null> {
  const authHeader = getHeader(req, 'authorization');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const apiKey = String(firebaseConfig.apiKey || '').trim();
  if (!apiKey) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.emailVerified) return null;
    return {
      uid: user.localId,
      email: user.email || '',
      token,
    };
  } catch {
    return null;
  }
}

interface VerifiedFirestoreUserDoc {
  user_id: string;
  plan: PlanTier;
  effectivePlan: PlanTier;
  ai_credits: number;
  ai_unlimited: boolean;
  suspended: boolean;
}

async function fetchFirestoreUserDocWithToken(
  uid: string,
  bearerToken: string
): Promise<VerifiedFirestoreUserDoc | null> {
  const projectId = String(firebaseConfig.projectId || '').trim();
  const databaseId = String(firebaseConfig.firestoreDatabaseId || '(default)').trim();
  if (!projectId || !uid || !bearerToken) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(uid)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearerToken}` },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      fields?: {
        user_id?: { stringValue?: string };
        plan?: { stringValue?: string };
        ai_credits?: { doubleValue?: number; integerValue?: string | number };
        ai_unlimited?: { booleanValue?: boolean };
        suspended?: { booleanValue?: boolean };
        expires_at?: { timestampValue?: string; nullValue?: unknown };
      };
    };
    const fields = json?.fields;
    if (!fields) return null;

    const rawPlan = String(fields.plan?.stringValue || 'NONE').toUpperCase();
    const plan: PlanTier =
      rawPlan === 'STARTER' || rawPlan === 'PRO' || rawPlan === 'AGENCY' ? rawPlan : 'NONE';
    const suspended = Boolean(fields.suspended?.booleanValue);
    const expiresStr = fields.expires_at?.timestampValue;
    const isExpired =
      typeof expiresStr === 'string' && expiresStr.length > 0 && Date.parse(expiresStr) < Date.now();
    const effectivePlan: PlanTier = suspended || isExpired ? 'NONE' : plan;
    const rawCredits = fields.ai_credits?.doubleValue ?? fields.ai_credits?.integerValue;
    const aiCredits =
      rawCredits !== undefined && Number.isFinite(Number(rawCredits))
        ? roundCredits(Math.max(0, Number(rawCredits)))
        : 0;

    return {
      user_id: String(fields.user_id?.stringValue || ''),
      plan,
      effectivePlan,
      ai_credits: aiCredits,
      ai_unlimited: Boolean(fields.ai_unlimited?.booleanValue),
      suspended,
    };
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({
      ok: false,
      error: 'Method Not Allowed',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    });
  }

  const geminiApiKey = readEnvClean('GEMINI_API_KEY');
  if (!geminiApiKey) {
    return res.status(500).json({
      ok: false,
      error: 'المفتاح مش متظبط على Vercel',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    });
  }

  const user = await verifyFirebaseBearerToken(req);
  if (!user) {
    return res.status(401).json({
      ok: false,
      error: 'يرجى تسجيل الدخول بحساب Google أولاً',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    });
  }

  const body = await parseJsonBody(req);
  const adminBypass = isAdminEmail(user.email);
  const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);

  if (!adminBypass && trustedDoc?.suspended) {
    return res.status(403).json({
      ok: false,
      error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    });
  }

  const bodyPlanRaw = typeof body.plan === 'string' ? body.plan.trim().toUpperCase() : 'NONE';
  const bodyPlan: PlanTier =
    bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY'
      ? bodyPlanRaw
      : 'NONE';
  const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
  const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(body.aiUnlimited);
  const effectiveCredits =
    trustedDoc !== null
      ? trustedDoc.ai_credits
      : typeof body.aiCredits === 'number'
        ? roundCredits(Math.max(0, body.aiCredits))
        : undefined;
  const effectiveUserId =
    trustedDoc?.user_id || (typeof body.userId === 'string' ? body.userId : undefined);

  if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
    return res.status(403).json({
      ok: false,
      error: 'اشترك عبر واتساب عشان تستخدم استوديو الإعلانات',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    });
  }

  const coarenaApiKey =
    readEnvClean('COARENA_API_KEY') ||
    readEnvClean('CO_ARENA_API_KEY') ||
    readEnvClean('CORINA_API_KEY') ||
    undefined;

  try {
    const result = await runAdStudioGeneration({
      uid: user.uid,
      email: user.email,
      userId: effectiveUserId,
      plan: effectivePlan,
      aiUnlimited: effectiveUnlimited,
      isAdmin: adminBypass,
      fallbackCredits: effectiveCredits,
      productName: typeof body.productName === 'string' ? body.productName : '',
      priceText: typeof body.priceText === 'string' ? body.priceText : '',
      targetCountry: typeof body.targetCountry === 'string' ? body.targetCountry : 'EG',
      dialectOverride:
        typeof body.dialectOverride === 'string' ? body.dialectOverride : undefined,
      keyBenefit: typeof body.keyBenefit === 'string' ? body.keyBenefit : '',
      targetAudience:
        body.targetAudience === 'women' || body.targetAudience === 'men'
          ? body.targetAudience
          : 'all',
      coarenaApiKey,
      geminiApiKey,
      upstashConfig: getUpstashConfig(),
    });

    return res.status(result.status).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(500).json({
      ok: false,
      error: message || 'خطأ غير متوقع أثناء توليد السكربت',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    });
  }
}
