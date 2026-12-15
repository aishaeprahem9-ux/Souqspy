import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import firebaseConfig from '../../firebase-applet-config.json';
import { executeCoArenaChain, type ArabDialect } from '../../src/server/coarena';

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

function extractReadableErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return 'خطأ غير معروف أثناء الاتصال بـ Gemini';
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string; status?: string } };
      if (parsed?.error?.message) {
        return parsed.error.status
          ? `${parsed.error.status}: ${parsed.error.message}`
          : parsed.error.message;
      }
    } catch {
      // ignore
    }
  }
  return trimmed.length > 350 ? `${trimmed.slice(0, 350)}...` : trimmed;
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
    return res.status(405).json({ error: 'Method Not Allowed', status: 'error' });
  }

  const geminiApiKey = readEnvClean('GEMINI_API_KEY');
  const coarenaApiKey =
    readEnvClean('COARENA_API_KEY') ||
    readEnvClean('CO_ARENA_API_KEY') ||
    readEnvClean('CORINA_API_KEY');

  if (!geminiApiKey && !coarenaApiKey) {
    return res.status(500).json({
      error: 'المفتاح مش متظبط على Vercel',
      status: 'error',
    });
  }

  const user = await verifyFirebaseBearerToken(req);
  if (!user) {
    return res.status(401).json({
      error: 'يرجى تسجيل الدخول بحساب Google أولاً',
      status: 'error',
    });
  }

  const body = await parseJsonBody(req);
  const feature = typeof body.feature === 'string' ? body.feature : '';
  const userPrompt = typeof body.userPrompt === 'string' ? body.userPrompt.trim() : '';
  const systemPrompt =
    typeof body.systemPrompt === 'string' && body.systemPrompt.trim()
      ? body.systemPrompt
      : 'أنت خبير تجارة إلكترونية عربية وإعلانات الدفع عند الاستلام (COD) في منصة SouqSpy.';
  const dialect = (typeof body.dialect === 'string' ? body.dialect : 'egyptian') as ArabDialect;

  if (!feature || !userPrompt) {
    return res.status(400).json({ error: 'بيانات الطلب غير مكتملة', status: 'error' });
  }

  if (coarenaApiKey) {
    try {
      const result = await executeCoArenaChain({
        apiKey: coarenaApiKey,
        systemPrompt,
        userPrompt: userPrompt.slice(0, 6000),
        dialect,
      });
      return res.status(200).json({ ...result, creditsDeducted: 0 });
    } catch {
      if (!geminiApiKey) {
        return res.status(500).json({
          error: 'المفتاح مش متظبط على Vercel',
          status: 'error',
        });
      }
    }
  }

  const ai = new GoogleGenAI({ apiKey: geminiApiKey });
  const models = [
    'gemini-2.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-4-hydrogen',
    'gemini-2.0-flash',
  ] as const;

  let lastError: unknown = null;
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userPrompt.slice(0, 6000),
        config: {
          systemInstruction: systemPrompt,
          temperature: 0.7,
        },
      });
      const content = typeof response.text === 'string' ? response.text.trim() : '';
      if (content) {
        return res.status(200).json({
          content,
          ai_used: model,
          ui_label_en: `Gemini (${model})`,
          tokens: Math.ceil((systemPrompt.length + userPrompt.length + content.length) / 4),
          cost: 0,
          status: 'success',
          creditsDeducted: 0,
        });
      }
      lastError = new Error(`Gemini (${model}) returned an empty response.`);
    } catch (err) {
      lastError = err;
      const msg = extractReadableErrorMessage(err);
      if (
        msg.toLowerCase().includes('api key not valid') ||
        msg.toLowerCase().includes('api_key_invalid') ||
        msg.toLowerCase().includes('permission_denied') ||
        msg.toLowerCase().includes('unauthenticated')
      ) {
        return res.status(502).json({
          error: msg,
          status: 'error',
        });
      }
    }
  }

  return res.status(502).json({
    error: extractReadableErrorMessage(lastError),
    status: 'error',
  });
}
