import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp as initAdminApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { executeCoArenaChain, type ArabDialect } from './src/server/coarena.ts';
import { discoverProductSynonyms } from './src/server/smartSynonyms.ts';
import {
  BACKUP_APIFY_ACTOR,
  PRIMARY_APIFY_ACTOR,
  normalizeAdSearchLimit,
  searchRealAds,
  type RealAdRecord,
} from './src/server/adsProvider.ts';
import {
  INITIAL_ACTIVE_COUNTRY_CODES,
  detectDialectFromCountry,
  expandDialectSynonyms,
  isArabCountryCode,
  isCountryActiveForScraping,
  resolveEnabledCountries,
} from './src/utils/arabCountries.ts';
import { isValidIsoCountryCode } from './src/utils/globalCountries.ts';
import {
  evaluateAdRelevance,
  expandMultilingualSynonyms,
} from './src/utils/relevanceEngine.ts';
import {
  EMPTY_NO_RESULTS_AR,
  computeExactDaysRunning,
  doesAdTextMatchKeyword,
  extractSmartProductPrice,
  resolveAdEffectiveCod,
} from './src/utils/adSearchAndError.ts';
import {
  buildPaymentReceiptPublicId,
  deleteFromCloudinary,
  getSouqSpyCloudinaryConfig,
  isSafeCloudinaryUrl,
  resolveSouqSpyFolder,
  uploadBufferToCloudinary,
  uploadRemoteMediaToCloudinary,
  type SouqSpyMediaSubfolder,
} from './src/server/cloudinary.ts';
import {
  ADS_CACHE_TTL_SECONDS,
  MAX_ADS_PER_SEARCH,
  appendCreditLog,
  buildAdsCacheKey,
  calculateAiFeatureCreditCost,
  calculateSearchCreditCost,
  checkCredits,
  getCache,
  getCreditLogs,
  getCreditsBalance,
  getDailyPaidSearchStatus,
  getUpstashConfig,
  recordDailyPaidSearch,
  roundCredits,
  runQueuedAdsSearch,
  setCreditsBalance,
  type PlanTier,
} from './lib/upstash.ts';
import { runAdStudioGeneration } from './src/server/adStudioService.ts';
import {
  fetchFirestoreAdsWithToken,
  runRealTrendForecast,
  sanitizeIncomingClientAds,
} from './src/server/trendService.ts';
import {
  finalizeSaturationScan,
  scanSingleSaturationCountry,
  startSaturationScan,
  type SaturationActorIdentity,
} from './src/server/saturationService.ts';
import {
  authorizeCompetitorFollow,
  commitCompetitorFollow,
  type CompetitorActorContext,
} from './src/server/competitorService.ts';
import { runRealSupplierSearch } from './src/server/supplierService.ts';
import {
  authorizeOrChargeArabicPdfExport,
  authorizeOrChargeWhiteLabel,
} from './src/server/agencyService.ts';
import {
  authorizeOrChargeSpyAction,
  type SpyBillingAction,
} from './src/server/advertiserSpyService.ts';
import { getArabCountry } from './src/utils/arabCountries.ts';
import {
  dispatchOwnerWhatsappWebhook,
  verifyAndProcessReceipt,
  type WhatsAppAlertType,
} from './src/server/receiptVerifier.ts';
import {
  OWNER_WHATSAPP_INTL,
  RECEIPT_REJECTED_MSG,
} from './src/utils/paymentVerification.ts';
import {
  CANONICAL_EGP_PRICES,
  computeUsdPriceFromEgp,
  type CurrencyCode,
  type PlanId,
} from './src/utils/pricing.ts';
import type { BillingPlanKey } from './src/utils/fxPricing.ts';
import {
  getCurrentUsdToEgpRate,
  refreshUsdToEgpRate,
  startDailyMidnightFxRefresh,
} from './src/server/fxRateService.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Firebase project identifiers: Railway environment variables win, the bundled
// firebase-applet-config.json is only a fallback for local development.
const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
const fileFirebaseConfig: { projectId?: string; firestoreDatabaseId?: string } = fs.existsSync(configPath)
  ? JSON.parse(fs.readFileSync(configPath, 'utf-8'))
  : {};
const firebaseConfig = {
  projectId: (process.env.FIREBASE_PROJECT_ID || fileFirebaseConfig.projectId || '').trim(),
  firestoreDatabaseId: (
    process.env.FIRESTORE_DATABASE_ID ||
    fileFirebaseConfig.firestoreDatabaseId ||
    '(default)'
  ).trim(),
};

if (firebaseConfig.projectId) {
  if (!getApps().length) {
    initAdminApp({ projectId: firebaseConfig.projectId });
  } else {
    getApp();
  }
}

const actorHealthState: {
  primaryActor: string;
  backupActor: string;
  primaryStopped: boolean;
  backupActive: boolean;
  lastError: string | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  alertMessageAr: string | null;
} = {
  primaryActor: PRIMARY_APIFY_ACTOR,
  backupActor: BACKUP_APIFY_ACTOR,
  primaryStopped: false,
  backupActive: false,
  lastError: null,
  lastCheckedAt: null,
  lastSuccessAt: null,
  alertMessageAr: null,
};

function pickValidEnv(...names: string[]): { value: string; source: string | null; isPlaceholder: boolean } {
  for (const name of names) {
    const raw = process.env[name]?.trim();
    if (!raw) continue;
    const lower = raw.toLowerCase();
    const looksPlaceholder =
      lower.startsWith('your_') ||
      lower.startsWith('your-') ||
      lower === 'placeholder' ||
      lower.includes('replace_me') ||
      lower.includes('changeme') ||
      /^x{4,}$/i.test(raw) ||
      /^<.+>$/.test(raw);
    if (looksPlaceholder) {
      return { value: '', source: name, isPlaceholder: true };
    }
    return { value: raw, source: name, isPlaceholder: false };
  }
  return { value: '', source: null, isPlaceholder: false };
}

function getApifyEnv() {
  return pickValidEnv('APIFY_API_TOKEN', 'APIFY_API_KEY');
}

function getCoArenaEnv() {
  return pickValidEnv('COARENA_API_KEY', 'CO_ARENA_API_KEY', 'CORINA_API_KEY');
}

function isAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === 'maadcox52@gmail.com';
}

async function verifyBearerUser(req: express.Request): Promise<{ uid: string; email: string; token: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    if (!decoded.email_verified) return null;
    return { uid: decoded.uid, email: decoded.email || '', token };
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
  last_receipt_hash: string;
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
    const timer = setTimeout(() => controller.abort(), 3500);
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
        last_receipt_hash?: { stringValue?: string };
      };
    };
    const fields = json?.fields;
    if (!fields) return null;

    const rawPlan = String(fields.plan?.stringValue || 'NONE').toUpperCase();
    const plan: PlanTier =
      rawPlan === 'STARTER' || rawPlan === 'PRO' || rawPlan === 'AGENCY' ? rawPlan : 'NONE';
    const suspended = Boolean(fields.suspended?.booleanValue);
    const expiresStr = fields.expires_at?.timestampValue;
    const expiresMs = expiresStr ? Date.parse(expiresStr) : NaN;
    const isExpired = plan !== 'NONE' && (!Number.isFinite(expiresMs) || expiresMs <= Date.now());
    const effectivePlan: PlanTier = !suspended && plan !== 'NONE' && !isExpired ? plan : 'NONE';

    const creditsVal =
      typeof fields.ai_credits?.doubleValue === 'number'
        ? fields.ai_credits.doubleValue
        : fields.ai_credits?.integerValue !== undefined
          ? Number(fields.ai_credits.integerValue)
          : 0;

    return {
      user_id: String(fields.user_id?.stringValue || ''),
      plan,
      effectivePlan,
      ai_credits: roundCredits(Math.max(0, creditsVal)),
      ai_unlimited: Boolean(fields.ai_unlimited?.booleanValue),
      suspended,
      last_receipt_hash: String(fields.last_receipt_hash?.stringValue || ''),
    };
  } catch {
    return null;
  }
}

async function fetchOwnerPublicSettings(): Promise<{
  usdRate: number | null;
  expandAllCountries: boolean;
  enabledCountries: string[];
}> {
  const defaultCountries = [...INITIAL_ACTIVE_COUNTRY_CODES];
  const projectId = String(firebaseConfig.projectId || '').trim();
  const databaseId = String(firebaseConfig.firestoreDatabaseId || '(default)').trim();
  if (!projectId) {
    return { usdRate: null, expandAllCountries: false, enabledCountries: defaultCountries };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/settings/public`,
      { method: 'GET', signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) {
      return { usdRate: null, expandAllCountries: false, enabledCountries: defaultCountries };
    }
    const json = (await res.json()) as {
      fields?: {
        usd_rate?: { doubleValue?: number; integerValue?: string | number };
        expand_all_countries?: { booleanValue?: boolean };
        enabled_countries?: { arrayValue?: { values?: Array<{ stringValue?: string }> } };
      };
    };
    const field = json?.fields?.usd_rate;
    const raw =
      typeof field?.doubleValue === 'number'
        ? field.doubleValue
        : field?.integerValue !== undefined
          ? Number(field.integerValue)
          : NaN;
    const expandAllCountries = Boolean(json?.fields?.expand_all_countries?.booleanValue);
    const rawArr = json?.fields?.enabled_countries?.arrayValue?.values
      ?.map((v) => v.stringValue)
      .filter((v): v is string => typeof v === 'string');
    const enabledCountries = resolveEnabledCountries(
      json?.fields?.enabled_countries ? (rawArr || []) : undefined,
      expandAllCountries
    );
    return {
      usdRate: Number.isFinite(raw) && raw > 0 ? raw : null,
      expandAllCountries,
      enabledCountries,
    };
  } catch {
    return { usdRate: null, expandAllCountries: false, enabledCountries: defaultCountries };
  }
}

async function callSupabaseDeductCredits(params: {
  uid: string;
  email: string;
  feature: string;
  aiUnlimited: boolean;
  aiCredits: number;
  amount?: number;
}): Promise<{ deducted: boolean; remainingCredits?: number; backend?: string } | null> {
  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseKey) {
    return null;
  }

  const cleanAmount = Math.max(0.1, roundCredits(params.amount ?? 1));
  const cleanSeedCredits = roundCredits(Math.max(0, Number(params.aiCredits ?? 0)));

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${supabaseKey}`,
    apikey: supabaseKey,
  };
  if (process.env.SUPABASE_EDGE_SECRET?.trim()) {
    headers['x-edge-secret'] = process.env.SUPABASE_EDGE_SECRET.trim();
  }

  const res = await fetch(`${supabaseUrl}/functions/v1/deductCredits`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      uid: params.uid,
      user_gmail: params.email,
      feature: params.feature,
      ai_unlimited: params.aiUnlimited,
      initial_credits: cleanSeedCredits,
      amount: cleanAmount,
    }),
  });

  if (res.status === 404 && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/deduct_user_credit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
      body: JSON.stringify({
        p_uid: params.uid,
        p_gmail: params.email,
        p_feature: params.feature,
        p_seed_credits: cleanSeedCredits,
        p_amount: cleanAmount,
      }),
    });

    const rpcData = (await rpcRes.json().catch(() => null)) as
      | Array<{ deducted?: boolean; remaining_credits?: number; reason?: string }>
      | { message?: string; error?: string }
      | null;

    if (!rpcRes.ok) {
      const errMsg =
        !Array.isArray(rpcData) && rpcData
          ? rpcData.message || rpcData.error || `SUPABASE_RPC_HTTP_${rpcRes.status}`
          : `SUPABASE_RPC_HTTP_${rpcRes.status}`;
      throw new Error(errMsg);
    }

    const row = Array.isArray(rpcData) ? rpcData[0] : null;
    if (row && row.deducted === false && row.reason === 'insufficient_credits') {
      throw new Error('INSUFFICIENT_CREDITS');
    }

    return {
      deducted: Boolean(row?.deducted ?? true),
      remainingCredits: typeof row?.remaining_credits === 'number' ? row.remaining_credits : undefined,
      backend: 'supabase_postgres_rpc',
    };
  }

  const data = (await res.json().catch(() => ({}))) as {
    deducted?: boolean;
    ai_credits?: number;
    backend?: string;
    error?: string;
    reason?: string;
  };

  if (res.status === 402 || data.reason === 'insufficient_credits') {
    throw new Error('INSUFFICIENT_CREDITS');
  }
  if (!res.ok) {
    throw new Error(data.error || `SUPABASE_DEDUCT_HTTP_${res.status}`);
  }

  return {
    deducted: Boolean(data.deducted),
    remainingCredits: typeof data.ai_credits === 'number' ? data.ai_credits : undefined,
    backend: data.backend,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '2mb',
      verify: (req: express.Request & { rawBody?: string }, _res, buf) => {
        if (req.originalUrl?.includes('webhook')) {
          req.rawBody = buf.toString('utf8');
        }
      },
    })
  );
  startDailyMidnightFxRefresh();

  // Lightweight liveness probe for Railway (no external calls).
  app.get('/healthz', (_req, res) => {
    res.status(200).send('ok');
  });

  app.get('/api/health', async (_req, res) => {
    const publicSettings = await fetchOwnerPublicSettings();
    const apifyEnv = getApifyEnv();
    const coarenaEnv = getCoArenaEnv();
    const cloudinaryCfg = getSouqSpyCloudinaryConfig();
    const upstashCfg = getUpstashConfig();
    const supabaseConfigured = Boolean(
      process.env.SUPABASE_URL?.trim() &&
        (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_ANON_KEY?.trim())
    );
    res.json({
      ok: true,
      apifyConfigured: Boolean(apifyEnv.value),
      apifyKeySource: apifyEnv.source,
      coarenaConfigured: Boolean(coarenaEnv.value),
      coarenaKeySource: coarenaEnv.source,
      cloudinaryConfigured: Boolean(cloudinaryCfg),
      upstashConfigured: Boolean(upstashCfg),
      supabaseConfigured,
      supabaseEdgeSecretConfigured: Boolean(process.env.SUPABASE_EDGE_SECRET?.trim()),
      geminiConfigured: Boolean(pickValidEnv('GEMINI_API_KEY').value),
      whatsappWebhookConfigured: Boolean(process.env.WHATSAPP_WEBHOOK_URL?.trim()),
      expandAllCountries: publicSettings.expandAllCountries,
      enabledCountries: publicSettings.enabledCountries,
      apifyActorStatus: {
        ...actorHealthState,
        configured: Boolean(apifyEnv.value),
      },
    });
  });

  app.post('/api/payments/verify-receipt', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const body = req.body || {};
    const receiptHash = typeof body.receiptHash === 'string' ? body.receiptHash.trim() : '';
    const cloudinaryUrl =
      typeof body.cloudinaryUrl === 'string' && body.cloudinaryUrl.trim()
        ? body.cloudinaryUrl.trim()
        : typeof body.screenshotUrl === 'string'
          ? body.screenshotUrl.trim()
          : '';
    const publicId = typeof body.publicId === 'string' ? body.publicId.trim() : '';
    const uploadedAt = typeof body.uploadedAt === 'string' ? body.uploadedAt.trim() : '';
    const plan = body.plan as PlanId;
    const currency = (typeof body.currency === 'string' ? body.currency : 'EGP') as CurrencyCode;
    const selectedMethod = body.selectedMethod || {};
    const userName = typeof body.userName === 'string' && body.userName.trim() ? body.userName.trim() : user.email;
    const userId = typeof body.userId === 'string' && body.userId.trim() ? body.userId.trim() : '';

    if (
      !receiptHash ||
      !isSafeCloudinaryUrl(cloudinaryUrl) ||
      !['STARTER', 'PRO', 'AGENCY'].includes(plan) ||
      typeof selectedMethod.name !== 'string' ||
      !selectedMethod.name.trim()
    ) {
      return res.status(400).json({
        approved: false,
        userMessage: RECEIPT_REJECTED_MSG,
        reason: 'invalid_payload',
      });
    }

    const expectedAmountEgp = CANONICAL_EGP_PRICES[plan];
    const { usdRate: ownerUsdRate } = await fetchOwnerPublicSettings();
    const expectedAmountUsd = computeUsdPriceFromEgp(expectedAmountEgp, ownerUsdRate);
    const primaryExpectedAmount =
      currency === 'USD' && expectedAmountUsd !== null ? expectedAmountUsd : expectedAmountEgp;
    const effectiveExpectedCurrency: CurrencyCode =
      currency === 'USD' && expectedAmountUsd !== null ? 'USD' : 'EGP';

    try {
      const outcome = await verifyAndProcessReceipt({
        receiptHash,
        cloudinaryUrl,
        publicId,
        uploadedAt,
        plan,
        currency: effectiveExpectedCurrency,
        expectedAmount: primaryExpectedAmount,
        expectedAmountEgp,
        expectedAmountUsd,
        ownerUsdRate,
        selectedMethod: {
          id: String(selectedMethod.id || ''),
          name: String(selectedMethod.name).trim(),
          wallet_number: String(selectedMethod.wallet_number || '').trim(),
          network: typeof selectedMethod.network === 'string' ? selectedMethod.network.trim() : undefined,
        },
        userName,
        userId,
      });
      return res.json(outcome);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      if (detail === 'GEMINI_API_KEY_NOT_CONFIGURED') {
        return res.status(503).json({
          approved: false,
          userMessage: 'خدمة المراجعة الآلية للإيصالات تحتاج تفعيل GEMINI_API_KEY على السيرفر، يمكنك إرسال الإيصال أو التواصل مع خدمة العملاء.',
          reason: detail,
        });
      }
      return res.status(502).json({
        approved: false,
        userMessage: RECEIPT_REJECTED_MSG,
        reason: detail,
      });
    }
  });

  app.post('/api/payments/delete-screenshot', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user || !isAdminEmail(user.email)) {
      return res.status(403).json({ error: 'صلاحية المالك مطلوبة لحذف اسكرين الدفع' });
    }

    const body = req.body || {};
    const publicId = typeof body.publicId === 'string' ? body.publicId.trim() : '';
    const uploadedAtIso = typeof body.uploadedAtIso === 'string' ? body.uploadedAtIso.trim() : '';

    if (!publicId || !publicId.startsWith('souqspy/payments/')) {
      return res.status(400).json({ error: 'معرف الصورة غير صالح أو خارج مجلد souqspy/payments' });
    }

    const uploadedMs = uploadedAtIso ? Date.parse(uploadedAtIso) : NaN;
    if (!Number.isFinite(uploadedMs)) {
      return res.status(400).json({ error: 'تاريخ رفع الاسكرين غير صالح' });
    }

    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    if (Date.now() - uploadedMs < thirtyDaysMs) {
      return res.status(400).json({ error: 'لا يمكن حذف اسكرين التحويل قبل مرور 30 يوماً من تاريخ الرفع' });
    }

    const cloudinaryConfig = getSouqSpyCloudinaryConfig();
    if (!cloudinaryConfig) {
      return res.status(503).json({ error: 'CLOUDINARY_NOT_CONFIGURED' });
    }

    try {
      const result = await deleteFromCloudinary({
        publicId,
        resourceType: 'image',
        config: cloudinaryConfig,
      });
      return res.json({ ok: result.deleted, result: result.result });
    } catch (err) {
      return res.status(502).json({
        error: 'تعذر حذف الصورة من Cloudinary',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/whatsapp/notify', async (req, res) => {
    const body = req.body || {};
    const allowedTypes = new Set<WhatsAppAlertType>([
      'complaint',
      'payment_activation',
      'plan_cancelled',
      'competitor_alert',
      'general_alert',
    ]);
    const rawType = typeof body.type === 'string' ? (body.type as WhatsAppAlertType) : 'complaint';
    const type: WhatsAppAlertType = allowedTypes.has(rawType) ? rawType : 'complaint';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    if (!message) {
      return res.status(400).json({ error: 'نص الرسالة مطلوب' });
    }

    const metadata =
      body.metadata && typeof body.metadata === 'object' ? (body.metadata as Record<string, unknown>) : {};
    const webhookRes = await dispatchOwnerWhatsappWebhook({
      type,
      message,
      metadata,
    });
    const waUrl = `https://wa.me/${OWNER_WHATSAPP_INTL}?text=${encodeURIComponent(message)}`;
    return res.json({
      ok: true,
      ownerWhatsapp: OWNER_WHATSAPP_INTL,
      deliveredViaWebhook: webhookRes.deliveredViaWebhook,
      waUrl,
    });
  });

  app.post(
    '/api/media/upload',
    express.raw({ type: ['image/*', 'video/*', 'application/octet-stream'], limit: '15mb' }),
    async (req, res) => {
      const user = await verifyBearerUser(req);
      if (!user) {
        return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
      }

      const purpose = String(req.query.purpose || '').trim();
      let subfolder: SouqSpyMediaSubfolder | null = null;
      if (purpose === 'landing-page') {
        subfolder = 'landing-pages';
      } else if (purpose === 'payment-receipt') {
        subfolder = 'payments';
      }

      if (!subfolder) {
        return res.status(400).json({ error: 'نوع الملف غير مدعوم' });
      }

      const cloudinaryConfig = getSouqSpyCloudinaryConfig();
      if (!cloudinaryConfig) {
        return res.status(503).json({
          error:
            purpose === 'payment-receipt'
              ? 'يرجى تفعيل مفاتيح Cloudinary في ملف .env على السيرفر لرفع إيصالات الدفع'
              : 'CLOUDINARY_NOT_CONFIGURED',
          code: 'CLOUDINARY_NOT_CONFIGURED',
        });
      }

      const bodyBuffer = req.body;
      if (!Buffer.isBuffer(bodyBuffer) || bodyBuffer.length === 0) {
        return res.status(400).json({ error: 'الملف فارغ أو غير صالح' });
      }
      if (bodyBuffer.length > 15 * 1024 * 1024) {
        return res.status(413).json({ error: 'حجم الملف يتجاوز الحد المسموح (15 ميجابايت)' });
      }

      const rawMime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const allowedMimes = new Set([
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'image/gif',
        'video/mp4',
        'video/webm',
      ]);
      if (!allowedMimes.has(rawMime)) {
        return res.status(400).json({ error: 'صيغة الملف غير مدعومة (المسموح صور أو فيديو MP4/WebM)' });
      }

      const resourceType: 'image' | 'video' = rawMime.startsWith('video/') ? 'video' : 'image';
      const userIdQuery = String(req.query.userId || '').trim() || 'SOUQ-USER';
      const now = new Date();
      const customPublicId =
        subfolder === 'payments' ? buildPaymentReceiptPublicId(userIdQuery, now) : undefined;

      try {
        const uploaded = await uploadBufferToCloudinary({
          buffer: bodyBuffer,
          mimeType: rawMime,
          fileName: customPublicId || `${user.uid}_${now.getTime()}`,
          publicId: customPublicId,
          subfolder,
          resourceType,
          config: cloudinaryConfig,
        });
        return res.json({
          url: uploaded.url,
          cloudinary_url: uploaded.url,
          public_id: uploaded.public_id,
          folder: resolveSouqSpyFolder(subfolder),
          uploaded_at: now.toISOString(),
        });
      } catch (err) {
        return res.status(502).json({
          error: 'تعذر رفع الملف إلى Cloudinary الآن',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }
  );

  app.get('/api/credits/me', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const adminBypass = isAdminEmail(user.email);
    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    const queryUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const queryPlanRaw = typeof req.query.plan === 'string' ? req.query.plan.trim().toUpperCase() : '';
    const queryPlan: PlanTier =
      queryPlanRaw === 'STARTER' || queryPlanRaw === 'PRO' || queryPlanRaw === 'AGENCY'
        ? queryPlanRaw
        : 'NONE';
    const queryCredits = Number(req.query.aiCredits);
    const queryUnlimited = req.query.aiUnlimited === 'true';

    const effectiveUserId = trustedDoc?.user_id || queryUserId;
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : queryPlan;
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : Number.isFinite(queryCredits)
          ? roundCredits(Math.max(0, queryCredits))
          : undefined;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : queryUnlimited;

    try {
      const [creditStatus, dailyPaidSearches] = await Promise.all([
        getCreditsBalance({
          userId: effectiveUserId,
          plan: effectivePlan,
          aiUnlimited: effectiveUnlimited,
          isAdmin: adminBypass,
          fallbackCredits: effectiveCredits,
        }),
        getDailyPaidSearchStatus({
          userId: effectiveUserId,
          plan: effectivePlan,
          isAdmin: adminBypass,
          aiUnlimited: effectiveUnlimited,
        }),
      ]);

      return res.json({
        ok: true,
        remainingCredits: creditStatus.remainingCredits,
        unlimited: creditStatus.unlimited,
        dailyPaidSearches,
      });
    } catch (err) {
      return res.status(502).json({
        error: 'تعذر قراءة الرصيد الحالي',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.get('/api/credits/logs', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }
    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    const queryUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const effectiveUserId = trustedDoc?.user_id || queryUserId || user.uid;
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 30;
    try {
      const logs = await getCreditLogs({ userId: effectiveUserId, limit });
      return res.json({ ok: true, logs });
    } catch {
      return res.json({ ok: true, logs: [] });
    }
  });

  app.post('/api/credits/sync', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const body = req.body || {};

    if (isAdminEmail(user.email)) {
      const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const targetCredits = Number(body.credits);
      if (!targetUserId || !Number.isFinite(targetCredits) || targetCredits < 0) {
        return res.status(400).json({ error: 'بيانات مزامنة الرصيد غير صالحة' });
      }
      try {
        const synced = await setCreditsBalance({
          userId: targetUserId,
          credits: targetCredits,
        });
        return res.json({ ok: synced.ok, remainingCredits: synced.remainingCredits });
      } catch (err) {
        return res.status(502).json({
          error: 'تعذر مزامنة الرصيد في Redis',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (body.mode === 'receipt_activation') {
      const receiptHash = typeof body.receiptHash === 'string' ? body.receiptHash.trim() : '';
      const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
      if (
        !receiptHash ||
        !trustedDoc ||
        !trustedDoc.user_id ||
        trustedDoc.last_receipt_hash !== receiptHash
      ) {
        return res.status(403).json({ error: 'تعذر التحقق من تفعيل الإيصال' });
      }

      const upstashConfig = getUpstashConfig();
      if (upstashConfig) {
        try {
          const guardRes = await fetch(upstashConfig.url, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${upstashConfig.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(['SET', `synced_receipt:${receiptHash}`, '1', 'EX', 2592000, 'NX']),
          });
          const guardJson = (await guardRes.json().catch(() => ({}))) as { result?: string | null };
          if (guardJson.result !== 'OK') {
            return res.json({ ok: true, alreadySynced: true });
          }
        } catch {
          // Proceed with best-effort sync
        }
      }

      try {
        const synced = await setCreditsBalance({
          userId: trustedDoc.user_id,
          credits: trustedDoc.ai_credits,
        });
        return res.json({ ok: synced.ok, remainingCredits: synced.remainingCredits });
      } catch (err) {
        return res.status(502).json({
          error: 'تعذر مزامنة الرصيد بعد التفعيل',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return res.status(403).json({ error: 'صلاحية الإدارة مطلوبة لمزامنة الرصيد' });
  });

  app.post('/api/ai/run', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const adminBypass = isAdminEmail(user.email);
    const { feature, systemPrompt, userPrompt, dialect, plan, aiCredits, aiUnlimited, userId } = req.body || {};

    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return res.status(403).json({ error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' });
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY' ? bodyPlanRaw : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' ? userId : undefined);

    if (!adminBypass) {
      if (!effectivePlan || effectivePlan === 'NONE') {
        return res.status(403).json({ error: 'اشترك عبر واتساب عشان تستخدم أدوات الذكاء الاصطناعي' });
      }
    }

    if (!feature || typeof userPrompt !== 'string' || !userPrompt.trim()) {
      return res.status(400).json({ error: 'بيانات الطلب غير مكتملة' });
    }

    const aiCost = calculateAiFeatureCreditCost(String(feature));

    // Pre-check credits BEFORE calling CoArena (so failed AI calls cost 0 credits)
    try {
      const preCheck = await checkCredits({
        userId: effectiveUserId,
        plan: effectivePlan,
        aiUnlimited: effectiveUnlimited,
        isAdmin: adminBypass,
        fallbackCredits: effectiveCredits,
        requiredCredits: aiCost,
        deduct: false,
      });
      if (!preCheck.allowed) {
        return res.status(402).json({
          error:
            aiCost > 1 && preCheck.remainingCredits > 0
              ? `رصيدك الحالي (${preCheck.remainingCredits}) غير كافٍ لهذه الأداة (${aiCost} كريديت مطلوبة). جدد باقتك عبر واتساب`
              : 'رصيدك خلص، جدد باقتك عبر واتساب',
          remainingCredits: preCheck.remainingCredits,
          requiredCredits: aiCost,
        });
      }
    } catch {
      if (!adminBypass && !effectiveUnlimited && typeof effectiveCredits === 'number' && effectiveCredits < aiCost) {
        return res.status(402).json({ error: 'رصيدك خلص، جدد باقتك عبر واتساب' });
      }
    }

    try {
      const result = await executeCoArenaChain({
        apiKey: getCoArenaEnv().value,
        systemPrompt:
          typeof systemPrompt === 'string' && systemPrompt.trim()
            ? systemPrompt
            : 'أنت خبير تجارة إلكترونية عربية وإعلانات الدفع عند الاستلام (COD) في منصة SouqSpy.',
        userPrompt: userPrompt.slice(0, 6000),
        dialect: (dialect as ArabDialect) || 'egyptian',
      });

      let upstashCreditResult: Awaited<ReturnType<typeof checkCredits>> | null = null;
      if (!adminBypass && !effectiveUnlimited) {
        try {
          upstashCreditResult = await checkCredits({
            userId: effectiveUserId,
            plan: effectivePlan,
            aiUnlimited: effectiveUnlimited,
            isAdmin: adminBypass,
            fallbackCredits: effectiveCredits,
            amount: aiCost,
            requiredCredits: aiCost,
            allowPartialOnExhaust: false,
            deduct: true,
          });
        } catch {
          // Best-effort Upstash deduction
        }
      }

      let deduction: { deducted: boolean; remainingCredits?: number; backend?: string } | null = null;
      if (!adminBypass && !effectiveUnlimited) {
        try {
          deduction = await callSupabaseDeductCredits({
            uid: user.uid,
            email: user.email,
            feature: String(feature),
            aiUnlimited: effectiveUnlimited,
            aiCredits: effectiveCredits ?? 0,
            amount: aiCost,
          });
        } catch (deductErr) {
          if (deductErr instanceof Error && deductErr.message === 'INSUFFICIENT_CREDITS') {
            return res.status(402).json({ error: 'رصيدك خلص، جدد باقتك عبر واتساب' });
          }
          // Non-fatal if Supabase is not yet migrated to fractional numeric credits
        }
      }

      const creditsDeducted =
        adminBypass || effectiveUnlimited ? 0 : (upstashCreditResult?.deductedAmount ?? aiCost);
      const remainingCredits =
        upstashCreditResult && !upstashCreditResult.unlimited
          ? upstashCreditResult.remainingCredits
          : undefined;

      if (creditsDeducted > 0) {
        const logOwner = (effectiveUserId || user.uid).trim().toUpperCase();
        await appendCreditLog({
          userId: logOwner,
          entry: {
            id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            type: 'ai',
            message: `أداة AI (${String(feature)}) - خصم ${creditsDeducted} كريديت`,
            creditsDeducted,
            remainingCredits,
            createdAt: new Date().toISOString(),
          },
        }).catch(() => {});
      }

      return res.json({
        ...result,
        creditsDeducted,
        ...(remainingCredits !== undefined
          ? { remainingCredits, upstashCredits: remainingCredits }
          : {}),
        ...(deduction ? { deduction } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return res.status(503).json({
        error: 'الذكاء الاصطناعي مشغول حالياً، حاول بعد دقيقة',
        detail: message === 'COARENA_API_KEY_NOT_CONFIGURED' ? 'COARENA_API_KEY_NOT_CONFIGURED' : undefined,
        status: 'error',
      });
    }
  });

  app.post('/api/ai/studio', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({
        error: 'يرجى تسجيل الدخول بحساب Google أولاً',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      });
    }

    const adminBypass = isAdminEmail(user.email);
    const {
      productName,
      priceText,
      targetCountry,
      dialectOverride,
      keyBenefit,
      targetAudience,
      plan,
      aiCredits,
      aiUnlimited,
      userId,
    } = req.body || {};

    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return res.status(403).json({
        error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      });
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY' ? bodyPlanRaw : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' ? userId : undefined);

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return res.status(403).json({
        error: 'اشترك عبر واتساب عشان تستخدم استوديو الإعلانات',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      });
    }

    const result = await runAdStudioGeneration({
      uid: user.uid,
      email: user.email,
      userId: effectiveUserId,
      plan: effectivePlan,
      aiUnlimited: effectiveUnlimited,
      isAdmin: adminBypass,
      fallbackCredits: effectiveCredits,
      productName: typeof productName === 'string' ? productName : '',
      priceText: typeof priceText === 'string' ? priceText : '',
      targetCountry: typeof targetCountry === 'string' ? targetCountry : 'EG',
      dialectOverride: typeof dialectOverride === 'string' ? dialectOverride : undefined,
      keyBenefit: typeof keyBenefit === 'string' ? keyBenefit : '',
      targetAudience:
        targetAudience === 'women' || targetAudience === 'men' ? targetAudience : 'all',
      coarenaApiKey: getCoArenaEnv().value,
      geminiApiKey: pickValidEnv('GEMINI_API_KEY').value,
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'ai_ad_studio',
          aiUnlimited: effectiveUnlimited,
          aiCredits: effectiveCredits ?? 0,
          amount,
        });
      },
    });

    if (!result.ok) {
      return res.status(result.status).json(result);
    }
    return res.json(result);
  });

  app.post('/api/trends/calculate', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({
        ok: false,
        error: 'يرجى تسجيل الدخول بحساب Google أولاً',
        creditsDeducted: 0,
      });
    }

    const adminBypass = isAdminEmail(user.email);
    const { country, ads: rawClientAds, plan, aiCredits, aiUnlimited, userId } = req.body || {};

    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return res.status(403).json({
        ok: false,
        error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب',
        creditsDeducted: 0,
      });
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY'
        ? bodyPlanRaw
        : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' ? userId : undefined);

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return res.status(403).json({
        ok: false,
        error: 'اشترك عبر واتساب عشان تفتح توقع التريند',
        creditsDeducted: 0,
      });
    }

    const selectedCountry = typeof country === 'string' && country.trim() ? country.trim().toUpperCase() : 'ALL';
    const projectId = String(firebaseConfig.projectId || '').trim();
    const databaseId = String(firebaseConfig.firestoreDatabaseId || '(default)').trim();

    const [firestoreAds, clientAds] = await Promise.all([
      fetchFirestoreAdsWithToken({
        projectId,
        databaseId,
        bearerToken: user.token,
        country: selectedCountry,
        limit: 500,
      }),
      Promise.resolve(sanitizeIncomingClientAds(rawClientAds)),
    ]);

    const outcome = await runRealTrendForecast({
      uid: user.uid,
      email: user.email,
      userId: effectiveUserId,
      plan: effectivePlan,
      aiUnlimited: effectiveUnlimited,
      isAdmin: adminBypass,
      fallbackCredits: effectiveCredits,
      country: selectedCountry,
      clientAds,
      firestoreAds,
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'trend_predictor',
          aiUnlimited: effectiveUnlimited,
          aiCredits: effectiveCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/ads/search', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const adminBypass = isAdminEmail(user.email);
    const { query, country, platform, category, dialect, synonyms, limit, plan, userId, aiCredits, aiUnlimited } =
      req.body || {};

    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return res.status(403).json({ error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' });
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY' ? bodyPlanRaw : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' ? userId : '');

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return res.status(403).json({ error: 'اشترك عبر واتساب عشان تشوف الإعلانات' });
    }

    if (typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'أدخل كلمة بحث صالحة' });
    }

    const cleanQuery = query.trim().slice(0, 120);
    const cleanCountry = typeof country === 'string' ? country.trim().toUpperCase() : 'EG';
    const cleanDialect = typeof dialect === 'string' && dialect.trim() ? dialect.trim() : detectDialectFromCountry(cleanCountry);
    const clientSynonyms = Array.isArray(synonyms)
      ? synonyms.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 12)
      : [];
    const smartSynRes = await discoverProductSynonyms({
      query: cleanQuery,
      dialect: (cleanDialect === 'egyptian' || cleanDialect === 'gulf' || cleanDialect === 'moroccan' || cleanDialect === 'levantine'
        ? cleanDialect
        : isArabCountryCode(cleanCountry)
          ? detectDialectFromCountry(cleanCountry)
          : 'egyptian') as ArabDialect,
      coarenaApiKey: getCoArenaEnv().value,
      upstashConfig: getUpstashConfig(),
    }).catch(() => ({ synonyms: expandDialectSynonyms(cleanQuery, cleanDialect), source: 'morphological' as const }));
    const matchTerms = Array.from(
      new Set([
        cleanQuery,
        ...clientSynonyms,
        ...smartSynRes.synonyms,
        ...expandMultilingualSynonyms(cleanQuery),
      ])
    );
    const effectiveLimit = normalizeAdSearchLimit(typeof limit === 'number' ? limit : undefined);
    const { expandAllCountries, enabledCountries } = await fetchOwnerPublicSettings();

    if (!isValidIsoCountryCode(cleanCountry)) {
      return res.status(400).json({
        ads: [],
        error: 'كود الدولة غير صحيح. اختر أي دولة من قائمة الـ 195+ دولة حول العالم.',
      });
    }

    const cacheKey = `v2:${buildAdsCacheKey(cleanQuery, cleanCountry)}`;

    // 1. Check Upstash 6h cache FIRST — cache hits cost 0 credits and NEVER count toward STARTER daily limit
    try {
      const cachedHit = await getCache<{
        ads: RealAdRecord[];
        source: 'apify';
        actorUsed?: string;
        primaryStopped?: boolean;
        backupUsed?: boolean;
      }>(cacheKey).catch(() => null);

      if (cachedHit && Array.isArray(cachedHit.data?.ads) && cachedHit.data.ads.length > 0) {
        const sanitizedCached = cachedHit.data.ads
          .filter(
            (ad) =>
              ad.country.toUpperCase() === cleanCountry &&
              doesAdTextMatchKeyword(ad.ad_text, matchTerms) &&
              evaluateAdRelevance(ad, cleanQuery).relevant
          )
          .map((ad) => ({
            ...ad,
            price: extractSmartProductPrice(ad.ad_text, ad.currency) ?? ad.price,
            days_running: computeExactDaysRunning(ad.start_date, ad.days_running),
            cod_detected: resolveAdEffectiveCod(ad),
          }))
          .slice(0, effectiveLimit);

        if (sanitizedCached.length > 0) {
          const [creditSnapshot, dailyPaidSearches] = await Promise.all([
            checkCredits({
              userId: effectiveUserId,
              plan: effectivePlan,
              aiUnlimited: effectiveUnlimited,
              isAdmin: adminBypass,
              fallbackCredits: effectiveCredits,
              deduct: false,
              requiredCredits: 0.5,
            }).catch(() => null),
            getDailyPaidSearchStatus({
              userId: effectiveUserId,
              plan: effectivePlan,
              isAdmin: adminBypass,
              aiUnlimited: effectiveUnlimited,
            }).catch(() => null),
          ]);

          return res.json({
            ads: sanitizedCached,
            source: cachedHit.data.source || 'apify',
            actorUsed: cachedHit.data.actorUsed,
            cachedAt: cachedHit.cachedAt,
            fromCache: true,
            staleFallback: false,
            creditsDeducted: 0,
            remainingCredits:
              creditSnapshot && !creditSnapshot.unlimited ? creditSnapshot.remainingCredits : undefined,
            dailyPaidSearches,
          });
        }
      }
    } catch {
      // Proceed to fresh search if cache check fails
    }

    // 2. Cache miss -> check STARTER daily paid search limit (5/day) BEFORE calling Apify
    if (effectivePlan === 'STARTER' && !adminBypass && !effectiveUnlimited) {
      const dailyStatus = await getDailyPaidSearchStatus({
        userId: effectiveUserId,
        plan: effectivePlan,
        isAdmin: adminBypass,
        aiUnlimited: effectiveUnlimited,
      }).catch(() => null);

      if (dailyStatus && !dailyStatus.allowed) {
        return res.status(429).json({
          ads: [],
          creditsDeducted: 0,
          dailyPaidSearches: dailyStatus,
          error: `وصلت للحد اليومي لباقة البداية (${dailyStatus.used}/${dailyStatus.limit} بحوث مدفوعة اليوم). البحث من النتائج المحفوظة (الكاش) مجاني وبدون حد يومي، أو يمكنك الترقية إلى PRO/AGENCY.`,
        });
      }
    }

    // 3. Cache miss -> pre-check user has at least 0.5 credits before hitting Apify
    try {
      const preCredit = await checkCredits({
        userId: effectiveUserId,
        plan: effectivePlan,
        aiUnlimited: effectiveUnlimited,
        isAdmin: adminBypass,
        fallbackCredits: effectiveCredits,
        requiredCredits: 0.5,
        deduct: false,
      });
      if (!preCredit.allowed) {
        return res.status(402).json({
          ads: [],
          creditsDeducted: 0,
          remainingCredits: preCredit.remainingCredits,
          error: 'رصيدك خلص، جدد باقتك عبر واتساب',
        });
      }
    } catch {
      if (!adminBypass && !effectiveUnlimited && typeof effectiveCredits === 'number' && effectiveCredits < 0.5) {
        return res.status(402).json({
          ads: [],
          creditsDeducted: 0,
          error: 'رصيدك خلص، جدد باقتك عبر واتساب',
        });
      }
    }

    try {
      const queued = await runQueuedAdsSearch<{
        ads: RealAdRecord[];
        source: 'apify';
        actorUsed?: string;
        primaryStopped?: boolean;
        backupUsed?: boolean;
      }>({
        cacheKey,
        ttlSeconds: ADS_CACHE_TTL_SECONDS,
        shouldCache: (val) => val.ads.length > 0,
        fetcher: async () => {
          actorHealthState.lastCheckedAt = new Date().toISOString();
          try {
            const result = await searchRealAds({
              query: cleanQuery,
              country: cleanCountry,
              platform: typeof platform === 'string' ? platform : undefined,
              category: typeof category === 'string' ? category : undefined,
              dialect: cleanDialect,
              synonyms: clientSynonyms,
              limit: effectiveLimit,
              expandAllCountries,
              enabledCountries,
              apifyApiKey: getApifyEnv().value,
            });

            if (result.primaryStopped) {
              actorHealthState.primaryStopped = true;
              actorHealthState.backupActive = result.backupUsed;
              actorHealthState.lastError = result.providerErrors[0] || 'Primary actor stopped';
              actorHealthState.alertMessageAr = result.backupUsed
                ? `الروبوت واقف (${PRIMARY_APIFY_ACTOR}) — الموقع شغال على البديل ${BACKUP_APIFY_ACTOR}`
                : 'الروبوت واقف';
            } else {
              actorHealthState.primaryStopped = false;
              actorHealthState.backupActive = false;
              actorHealthState.lastError = null;
              actorHealthState.alertMessageAr = null;
            }
            if (result.ads.length > 0) {
              actorHealthState.lastSuccessAt = new Date().toISOString();
            }

            const cloudinaryConfig = getSouqSpyCloudinaryConfig();
            const adsToReturn = result.ads.slice(0, MAX_ADS_PER_SEARCH);
            if (cloudinaryConfig && adsToReturn.length > 0) {
              await Promise.allSettled(
                adsToReturn.map(async (ad) => {
                  if (!ad.media_url || !ad.media_url.startsWith('https://')) return;
                  try {
                    const optimizedUrl = await uploadRemoteMediaToCloudinary({
                      sourceUrl: ad.media_url,
                      subfolder: 'ads',
                      resourceType: ad.media_type,
                      config: cloudinaryConfig,
                    });
                    ad.media_url = optimizedUrl;
                  } catch {
                    // Keep verified original https:// URL if remote fetch/upload fails
                  }
                })
              );
            }

            return {
              ads: adsToReturn,
              source: result.source,
              actorUsed: result.actorUsed,
              primaryStopped: result.primaryStopped,
              backupUsed: result.backupUsed,
            };
          } catch (providerErr) {
            actorHealthState.primaryStopped = true;
            actorHealthState.backupActive = false;
            actorHealthState.lastError =
              providerErr instanceof Error ? providerErr.message : String(providerErr);
            actorHealthState.alertMessageAr = 'الروبوت واقف — يتم عرض الإعلانات المحفوظة للعملاء مؤقتاً';
            throw providerErr;
          }
        },
      });

      const returnedAds = queued.data.ads
        .filter(
          (ad) =>
            ad.country.toUpperCase() === cleanCountry &&
            doesAdTextMatchKeyword(ad.ad_text, matchTerms) &&
            evaluateAdRelevance(ad, cleanQuery).relevant
        )
        .map((ad) => ({
          ...ad,
          price: extractSmartProductPrice(ad.ad_text, ad.currency) ?? ad.price,
          days_running: computeExactDaysRunning(ad.start_date, ad.days_running),
          cod_detected: resolveAdEffectiveCod(ad),
        }))
        .slice(0, effectiveLimit);

      if (returnedAds.length === 0) {
        return res.json({
          ads: [],
          source: queued.data.source,
          cachedAt: queued.cachedAt,
          fromCache: queued.fromCache,
          staleFallback: Boolean(queued.staleFallback),
          creditsDeducted: 0,
          message: EMPTY_NO_RESULTS_AR,
        });
      }

      // 4. Universal Unlimited Fair Credit Deduction:
      //    fromCache / staleFallback / 0 ads => 0 credits
      //    live ads => ceil(totalAdsShown / 50) credits (1-50 = 1, 51-100 = 2, 101-150 = 3, ...)
      const searchCost = calculateSearchCreditCost(returnedAds.length, {
        fromCache: queued.fromCache,
        staleFallback: Boolean(queued.staleFallback),
      });

      let creditsDeducted = 0;
      let remainingCredits: number | undefined = undefined;
      let dailyPaidSearches = await getDailyPaidSearchStatus({
        userId: effectiveUserId,
        plan: effectivePlan,
        isAdmin: adminBypass,
        aiUnlimited: effectiveUnlimited,
      }).catch(() => null);

      if (searchCost > 0 && !adminBypass && !effectiveUnlimited) {
        try {
          const deductRes = await checkCredits({
            userId: effectiveUserId,
            plan: effectivePlan,
            aiUnlimited: effectiveUnlimited,
            isAdmin: adminBypass,
            fallbackCredits: effectiveCredits,
            amount: searchCost,
            requiredCredits: searchCost,
            allowPartialOnExhaust: true,
            deduct: true,
          });
          creditsDeducted = deductRes.deductedAmount;
          remainingCredits = deductRes.unlimited ? undefined : deductRes.remainingCredits;
        } catch {
          creditsDeducted = searchCost;
        }

        if (effectivePlan === 'STARTER') {
          dailyPaidSearches = await recordDailyPaidSearch({
            userId: effectiveUserId,
            plan: effectivePlan,
            isAdmin: adminBypass,
            aiUnlimited: effectiveUnlimited,
          }).catch(() => dailyPaidSearches);
        }

        void callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'ads_search',
          aiUnlimited: effectiveUnlimited,
          aiCredits: effectiveCredits ?? 0,
          amount: searchCost,
        }).catch(() => {});

        if (creditsDeducted > 0) {
          const logOwner = (effectiveUserId || user.uid).trim().toUpperCase();
          await appendCreditLog({
            userId: logOwner,
            entry: {
              id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              type: 'search',
              message: `بحث - ${cleanQuery} (${getArabCountry(cleanCountry).nameAr}) - ${returnedAds.length} إعلان - خصم ${creditsDeducted} كريديت`,
              creditsDeducted,
              remainingCredits,
              product: cleanQuery,
              countries: [cleanCountry],
              totalAds: returnedAds.length,
              createdAt: new Date().toISOString(),
            },
          }).catch(() => {});
        }
      } else if (!adminBypass && !effectiveUnlimited) {
        const snapshot = await checkCredits({
          userId: effectiveUserId,
          plan: effectivePlan,
          aiUnlimited: effectiveUnlimited,
          isAdmin: adminBypass,
          fallbackCredits: effectiveCredits,
          deduct: false,
          requiredCredits: 0.5,
        }).catch(() => null);
        if (snapshot && !snapshot.unlimited) {
          remainingCredits = snapshot.remainingCredits;
        }
      }

      return res.json({
        ads: returnedAds,
        source: queued.data.source,
        actorUsed: queued.data.actorUsed,
        cachedAt: queued.cachedAt,
        fromCache: queued.fromCache,
        staleFallback: Boolean(queued.staleFallback),
        creditsDeducted,
        ...(remainingCredits !== undefined ? { remainingCredits } : {}),
        ...(dailyPaidSearches ? { dailyPaidSearches } : {}),
        message: queued.staleFallback
          ? 'تم عرض الإعلانات المحفوظة مسبقاً لحين استقرار التحديث المباشر'
          : undefined,
      });
    } catch {
      return res.status(502).json({
        ads: [],
        staleFallback: false,
        creditsDeducted: 0,
        error: 'في مشكلة في تحميل النتائج، جرب تاني',
      });
    }
  });

  async function resolveSaturationActor(
    req: express.Request,
    user: { uid: string; email: string; token: string }
  ): Promise<
    | { ok: false; status: number; error: string }
    | { ok: true; actor: SaturationActorIdentity }
  > {
    const adminBypass = isAdminEmail(user.email);
    const { plan, userId, aiCredits, aiUnlimited } = req.body || {};
    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return { ok: false, status: 403, error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' };
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY'
        ? bodyPlanRaw
        : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' && userId.trim() ? userId.trim() : user.uid);

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return { ok: false, status: 403, error: 'اشترك عبر واتساب عشان تشوف الإعلانات' };
    }

    return {
      ok: true,
      actor: {
        uid: user.uid,
        email: user.email,
        userId: effectiveUserId,
        plan: effectivePlan,
        aiUnlimited: effectiveUnlimited,
        isAdmin: adminBypass,
        fallbackCredits: effectiveCredits,
      },
    };
  }

  app.post('/api/ads/synonyms', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const body = req.body || {};
    const cleanQuery = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : '';
    if (!cleanQuery) {
      return res.status(400).json({ error: 'أدخل اسم المنتج أولاً' });
    }
    const rawDialect = typeof body.dialect === 'string' ? body.dialect.trim() : 'egyptian';
    const dialect: ArabDialect =
      rawDialect === 'egyptian' ||
      rawDialect === 'gulf' ||
      rawDialect === 'moroccan' ||
      rawDialect === 'levantine'
        ? rawDialect
        : 'egyptian';

    const result = await discoverProductSynonyms({
      query: cleanQuery,
      dialect,
      coarenaApiKey: getCoArenaEnv().value,
      upstashConfig: getUpstashConfig(),
    });

    return res.json({
      ok: true,
      synonyms: result.synonyms,
      source: result.source,
    });
  });

  app.post('/api/ads/saturation/start', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const resolved = await resolveSaturationActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }

    const { query, selectedCountries, dialect, synonyms, forceRefresh } = req.body || {};
    const outcome = await startSaturationScan({
      actor: resolved.actor,
      product: typeof query === 'string' ? query : '',
      selectedCountries: Array.isArray(selectedCountries) ? selectedCountries : [],
      dialect: typeof dialect === 'string' ? dialect : 'all',
      synonyms: Array.isArray(synonyms) ? synonyms : [],
      forceRefresh: Boolean(forceRefresh),
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/ads/saturation/country', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const resolved = await resolveSaturationActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }

    const { scanId, country } = req.body || {};
    const { expandAllCountries, enabledCountries } = await fetchOwnerPublicSettings();
    const outcome = await scanSingleSaturationCountry({
      actor: resolved.actor,
      scanId: typeof scanId === 'string' ? scanId.trim() : '',
      country: typeof country === 'string' ? country.trim().toUpperCase() : '',
      apifyApiKey: getApifyEnv().value,
      expandAllCountries,
      enabledCountries,
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }

    const cloudinaryConfig = getSouqSpyCloudinaryConfig();
    if (cloudinaryConfig && outcome.ads.length > 0) {
      await Promise.allSettled(
        outcome.ads.slice(0, 12).map(async (ad) => {
          if (!ad.media_url || !ad.media_url.startsWith('https://')) return;
          try {
            const optimizedUrl = await uploadRemoteMediaToCloudinary({
              sourceUrl: ad.media_url,
              subfolder: 'ads',
              resourceType: ad.media_type,
              config: cloudinaryConfig,
            });
            ad.media_url = optimizedUrl;
          } catch {
            // Keep verified https:// URL
          }
        })
      );
    }

    return res.json(outcome);
  });

  app.post('/api/ads/saturation/finalize', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const resolved = await resolveSaturationActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }

    const { scanId } = req.body || {};
    const outcome = await finalizeSaturationScan({
      actor: resolved.actor,
      scanId: typeof scanId === 'string' ? scanId.trim() : '',
      deps: {
        deductSupabaseFn: (p) => callSupabaseDeductCredits(p),
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  async function resolveCompetitorActor(
    req: express.Request,
    user: { uid: string; email: string; token: string }
  ): Promise<
    | { ok: false; status: number; error: string }
    | { ok: true; actor: CompetitorActorContext }
  > {
    const adminBypass = isAdminEmail(user.email);
    const { plan, userId, aiCredits, aiUnlimited } = req.body || {};
    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return { ok: false, status: 403, error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' };
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY'
        ? bodyPlanRaw
        : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId =
      trustedDoc?.user_id || (typeof userId === 'string' && userId.trim() ? userId.trim() : user.uid);

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return { ok: false, status: 403, error: 'اشترك عبر واتساب عشان تتابع المنافسين' };
    }

    return {
      ok: true,
      actor: {
        uid: user.uid,
        email: user.email,
        userId: effectiveUserId,
        plan: effectivePlan,
        aiUnlimited: effectiveUnlimited,
        isAdmin: adminBypass,
        fallbackCredits: effectiveCredits,
      },
    };
  }

  app.post('/api/competitors/follow-check', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { competitorName, currentCount, existingNames } = req.body || {};
    const outcome = await authorizeCompetitorFollow({
      actor: resolved.actor,
      competitorName: typeof competitorName === 'string' ? competitorName : '',
      currentCount: typeof currentCount === 'number' ? currentCount : 0,
      existingNames: Array.isArray(existingNames) ? existingNames.filter((n): n is string => typeof n === 'string') : [],
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/competitors/follow-commit', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { competitorName, country, currentCount, adCount } = req.body || {};
    const outcome = await commitCompetitorFollow({
      actor: resolved.actor,
      competitorName: typeof competitorName === 'string' ? competitorName : '',
      country: typeof country === 'string' ? country : 'ALL',
      currentCount: typeof currentCount === 'number' ? currentCount : 0,
      adCount: typeof adCount === 'number' ? adCount : undefined,
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'competitor_follow',
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/suppliers/search', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { productName, countryCode } = req.body || {};
    const outcome = await runRealSupplierSearch({
      uid: resolved.actor.uid,
      email: resolved.actor.email,
      userId: resolved.actor.userId,
      plan: resolved.actor.plan,
      aiUnlimited: resolved.actor.aiUnlimited,
      isAdmin: resolved.actor.isAdmin,
      fallbackCredits: resolved.actor.fallbackCredits,
      productName: typeof productName === 'string' ? productName : '',
      countryCode: typeof countryCode === 'string' ? countryCode : 'EG',
      geminiApiKey: pickValidEnv('GEMINI_API_KEY').value,
      coarenaApiKey: getCoArenaEnv().value,
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'supplier_finder',
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/agency/white-label-billing', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { agencyName, alreadyActivated, mode } = req.body || {};
    const outcome = await authorizeOrChargeWhiteLabel({
      actor: resolved.actor,
      agencyName: typeof agencyName === 'string' ? agencyName : '',
      alreadyActivated: Boolean(alreadyActivated),
      mode: mode === 'commit' ? 'commit' : 'check',
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'white_label_activation',
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/agency/pdf-export-billing', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { agencyName, mode } = req.body || {};
    const outcome = await authorizeOrChargeArabicPdfExport({
      actor: resolved.actor,
      agencyName: typeof agencyName === 'string' ? agencyName : 'SouqSpy Agency',
      mode: mode === 'commit' ? 'commit' : 'check',
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'arabic_pdf_export',
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/spy/billing', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { action, targetLabel, mode } = req.body || {};
    const validActions: SpyBillingAction[] = ['list_pages', 'page_ads', 'profile', 'compare'];
    const safeAction: SpyBillingAction = validActions.includes(action) ? action : 'profile';

    const outcome = await authorizeOrChargeSpyAction({
      actor: resolved.actor,
      action: safeAction,
      targetLabel: typeof targetLabel === 'string' ? targetLabel : '',
      mode: mode === 'check' ? 'check' : 'commit',
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: `spy_${safeAction}`,
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  // ---- Dynamic Daily USD -> EGP FX Pricing ----
  app.get('/api/fx/rate', async (_req, res) => {
    try {
      const snapshot = await getCurrentUsdToEgpRate();
      return res.json({ ok: true, fx: snapshot });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر تحميل سعر الدولار' });
    }
  });

  app.post('/api/admin/fx/refresh', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user || !isAdminEmail(user.email)) {
      return res.status(403).json({ ok: false, error: 'Admin access required' });
    }
    const snapshot = await refreshUsdToEgpRate();
    return res.json({ ok: true, fx: snapshot });
  });

  // Manual payments only (Vodafone Cash, USDT TRC20, USDT BEP20) — no automated payment gateways.

  // Stores section is strictly Manual / CSV only (all API & OAuth integrations removed).

  // Ensure /api/* NEVER falls through to SPA HTML or Express HTML error pages
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'في مشكلة في تحميل النتائج، جرب تاني' });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      console.error('API route error:', err);
      return res.status(500).json({ error: 'في مشكلة في تحميل النتائج، جرب تاني' });
    }
    return next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      console.error('dist/index.html not found - run "npm run build" before "npm start".');
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`SouqSpy server listening on 0.0.0.0:${port} (${process.env.NODE_ENV || 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SouqSpy server:', err);
  process.exit(1);
});
bleValue
        : field?.integerValue !== undefined
          ? Number(field.integerValue)
          : NaN;
    const expandAllCountries = Boolean(json?.fields?.expand_all_countries?.booleanValue);
    const rawArr = json?.fields?.enabled_countries?.arrayValue?.values
      ?.map((v) => v.stringValue)
      .filter((v): v is string => typeof v === 'string');
    const enabledCountries = resolveEnabledCountries(
      json?.fields?.enabled_countries ? (rawArr || []) : undefined,
      expandAllCountries
    );
    return {
      usdRate: Number.isFinite(raw) && raw > 0 ? raw : null,
      expandAllCountries,
      enabledCountries,
    };
  } catch {
    return { usdRate: null, expandAllCountries: false, enabledCountries: defaultCountries };
  }
}

async function callSupabaseDeductCredits(params: {
  uid: string;
  email: string;
  feature: string;
  aiUnlimited: boolean;
  aiCredits: number;
  amount?: number;
}): Promise<{ deducted: boolean; remainingCredits?: number; backend?: string } | null> {
  const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseKey) {
    return null;
  }

  const cleanAmount = Math.max(0.1, roundCredits(params.amount ?? 1));
  const cleanSeedCredits = roundCredits(Math.max(0, Number(params.aiCredits ?? 0)));

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${supabaseKey}`,
    apikey: supabaseKey,
  };
  if (process.env.SUPABASE_EDGE_SECRET?.trim()) {
    headers['x-edge-secret'] = process.env.SUPABASE_EDGE_SECRET.trim();
  }

  const res = await fetch(`${supabaseUrl}/functions/v1/deductCredits`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      uid: params.uid,
      user_gmail: params.email,
      feature: params.feature,
      ai_unlimited: params.aiUnlimited,
      initial_credits: cleanSeedCredits,
      amount: cleanAmount,
    }),
  });

  if (res.status === 404 && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/deduct_user_credit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
      body: JSON.stringify({
        p_uid: params.uid,
        p_gmail: params.email,
        p_feature: params.feature,
        p_seed_credits: cleanSeedCredits,
        p_amount: cleanAmount,
      }),
    });

    const rpcData = (await rpcRes.json().catch(() => null)) as
      | Array<{ deducted?: boolean; remaining_credits?: number; reason?: string }>
      | { message?: string; error?: string }
      | null;

    if (!rpcRes.ok) {
      const errMsg =
        !Array.isArray(rpcData) && rpcData
          ? rpcData.message || rpcData.error || `SUPABASE_RPC_HTTP_${rpcRes.status}`
          : `SUPABASE_RPC_HTTP_${rpcRes.status}`;
      throw new Error(errMsg);
    }

    const row = Array.isArray(rpcData) ? rpcData[0] : null;
    if (row && row.deducted === false && row.reason === 'insufficient_credits') {
      throw new Error('INSUFFICIENT_CREDITS');
    }

    return {
      deducted: Boolean(row?.deducted ?? true),
      remainingCredits: typeof row?.remaining_credits === 'number' ? row.remaining_credits : undefined,
      backend: 'supabase_postgres_rpc',
    };
  }

  const data = (await res.json().catch(() => ({}))) as {
    deducted?: boolean;
    ai_credits?: number;
    backend?: string;
    error?: string;
    reason?: string;
  };

  if (res.status === 402 || data.reason === 'insufficient_credits') {
    throw new Error('INSUFFICIENT_CREDITS');
  }
  if (!res.ok) {
    throw new Error(data.error || `SUPABASE_DEDUCT_HTTP_${res.status}`);
  }

  return {
    deducted: Boolean(data.deducted),
    remainingCredits: typeof data.ai_credits === 'number' ? data.ai_credits : undefined,
    backend: data.backend,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '2mb',
      verify: (req: express.Request & { rawBody?: string }, _res, buf) => {
        if (req.originalUrl?.includes('webhook')) {
          req.rawBody = buf.toString('utf8');
        }
      },
    })
  );
  startDailyMidnightFxRefresh();

  app.get('/api/health', async (_req, res) => {
    const publicSettings = await fetchOwnerPublicSettings();
    const apifyEnv = getApifyEnv();
    const coarenaEnv = getCoArenaEnv();
    const cloudinaryCfg = getSouqSpyCloudinaryConfig();
    const upstashCfg = getUpstashConfig();
    const supabaseConfigured = Boolean(
      process.env.SUPABASE_URL?.trim() &&
        (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_ANON_KEY?.trim())
    );
    res.json({
      ok: true,
      apifyConfigured: Boolean(apifyEnv.value),
      apifyKeySource: apifyEnv.source,
      coarenaConfigured: Boolean(coarenaEnv.value),
      coarenaKeySource: coarenaEnv.source,
      cloudinaryConfigured: Boolean(cloudinaryCfg),
      upstashConfigured: Boolean(upstashCfg),
      supabaseConfigured,
      supabaseEdgeSecretConfigured: Boolean(process.env.SUPABASE_EDGE_SECRET?.trim()),
      geminiConfigured: Boolean(pickValidEnv('GEMINI_API_KEY').value),
      whatsappWebhookConfigured: Boolean(process.env.WHATSAPP_WEBHOOK_URL?.trim()),
      expandAllCountries: publicSettings.expandAllCountries,
      enabledCountries: publicSettings.enabledCountries,
      apifyActorStatus: {
        ...actorHealthState,
        configured: Boolean(apifyEnv.value),
      },
    });
  });

  app.post('/api/payments/verify-receipt', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const body = req.body || {};
    const receiptHash = typeof body.receiptHash === 'string' ? body.receiptHash.trim() : '';
    const cloudinaryUrl =
      typeof body.cloudinaryUrl === 'string' && body.cloudinaryUrl.trim()
        ? body.cloudinaryUrl.trim()
        : typeof body.screenshotUrl === 'string'
          ? body.screenshotUrl.trim()
          : '';
    const publicId = typeof body.publicId === 'string' ? body.publicId.trim() : '';
    const uploadedAt = typeof body.uploadedAt === 'string' ? body.uploadedAt.trim() : '';
    const plan = body.plan as PlanId;
    const currency = (typeof body.currency === 'string' ? body.currency : 'EGP') as CurrencyCode;
    const selectedMethod = body.selectedMethod || {};
    const userName = typeof body.userName === 'string' && body.userName.trim() ? body.userName.trim() : user.email;
    const userId = typeof body.userId === 'string' && body.userId.trim() ? body.userId.trim() : '';

    if (
      !receiptHash ||
      !isSafeCloudinaryUrl(cloudinaryUrl) ||
      !['STARTER', 'PRO', 'AGENCY'].includes(plan) ||
      typeof selectedMethod.name !== 'string' ||
      !selectedMethod.name.trim()
    ) {
      return res.status(400).json({
        approved: false,
        userMessage: RECEIPT_REJECTED_MSG,
        reason: 'invalid_payload',
      });
    }

    const expectedAmountEgp = CANONICAL_EGP_PRICES[plan];
    const { usdRate: ownerUsdRate } = await fetchOwnerPublicSettings();
    const expectedAmountUsd = computeUsdPriceFromEgp(expectedAmountEgp, ownerUsdRate);
    const primaryExpectedAmount =
      currency === 'USD' && expectedAmountUsd !== null ? expectedAmountUsd : expectedAmountEgp;
    const effectiveExpectedCurrency: CurrencyCode =
      currency === 'USD' && expectedAmountUsd !== null ? 'USD' : 'EGP';

    try {
      const outcome = await verifyAndProcessReceipt({
        receiptHash,
        cloudinaryUrl,
        publicId,
        uploadedAt,
        plan,
        currency: effectiveExpectedCurrency,
        expectedAmount: primaryExpectedAmount,
        expectedAmountEgp,
        expectedAmountUsd,
        ownerUsdRate,
        selectedMethod: {
          id: String(selectedMethod.id || ''),
          name: String(selectedMethod.name).trim(),
          wallet_number: String(selectedMethod.wallet_number || '').trim(),
          network: typeof selectedMethod.network === 'string' ? selectedMethod.network.trim() : undefined,
        },
        userName,
        userId,
      });
      return res.json(outcome);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      if (detail === 'GEMINI_API_KEY_NOT_CONFIGURED') {
        return res.status(503).json({
          approved: false,
          userMessage: 'خدمة المراجعة الآلية للإيصالات تحتاج تفعيل GEMINI_API_KEY على السيرفر، يمكنك إرسال الإيصال أو التواصل مع خدمة العملاء.',
          reason: detail,
        });
      }
      return res.status(502).json({
        approved: false,
        userMessage: RECEIPT_REJECTED_MSG,
        reason: detail,
      });
    }
  });

  app.post('/api/payments/delete-screenshot', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user || !isAdminEmail(user.email)) {
      return res.status(403).json({ error: 'صلاحية المالك مطلوبة لحذف اسكرين الدفع' });
    }

    const body = req.body || {};
    const publicId = typeof body.publicId === 'string' ? body.publicId.trim() : '';
    const uploadedAtIso = typeof body.uploadedAtIso === 'string' ? body.uploadedAtIso.trim() : '';

    if (!publicId || !publicId.startsWith('souqspy/payments/')) {
      return res.status(400).json({ error: 'معرف الصورة غير صالح أو خارج مجلد souqspy/payments' });
    }

    const uploadedMs = uploadedAtIso ? Date.parse(uploadedAtIso) : NaN;
    if (!Number.isFinite(uploadedMs)) {
      return res.status(400).json({ error: 'تاريخ رفع الاسكرين غير صالح' });
    }

    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    if (Date.now() - uploadedMs < thirtyDaysMs) {
      return res.status(400).json({ error: 'لا يمكن حذف اسكرين التحويل قبل مرور 30 يوماً من تاريخ الرفع' });
    }

    const cloudinaryConfig = getSouqSpyCloudinaryConfig();
    if (!cloudinaryConfig) {
      return res.status(503).json({ error: 'CLOUDINARY_NOT_CONFIGURED' });
    }

    try {
      const result = await deleteFromCloudinary({
        publicId,
        resourceType: 'image',
        config: cloudinaryConfig,
      });
      return res.json({ ok: result.deleted, result: result.result });
    } catch (err) {
      return res.status(502).json({
        error: 'تعذر حذف الصورة من Cloudinary',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/whatsapp/notify', async (req, res) => {
    const body = req.body || {};
    const allowedTypes = new Set<WhatsAppAlertType>([
      'complaint',
      'payment_activation',
      'plan_cancelled',
      'competitor_alert',
      'general_alert',
    ]);
    const rawType = typeof body.type === 'string' ? (body.type as WhatsAppAlertType) : 'complaint';
    const type: WhatsAppAlertType = allowedTypes.has(rawType) ? rawType : 'complaint';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    if (!message) {
      return res.status(400).json({ error: 'نص الرسالة مطلوب' });
    }

    const metadata =
      body.metadata && typeof body.metadata === 'object' ? (body.metadata as Record<string, unknown>) : {};
    const webhookRes = await dispatchOwnerWhatsappWebhook({
      type,
      message,
      metadata,
    });
    const waUrl = `https://wa.me/${OWNER_WHATSAPP_INTL}?text=${encodeURIComponent(message)}`;
    return res.json({
      ok: true,
      ownerWhatsapp: OWNER_WHATSAPP_INTL,
      deliveredViaWebhook: webhookRes.deliveredViaWebhook,
      waUrl,
    });
  });

  app.post(
    '/api/media/upload',
    express.raw({ type: ['image/*', 'video/*', 'application/octet-stream'], limit: '15mb' }),
    async (req, res) => {
      const user = await verifyBearerUser(req);
      if (!user) {
        return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
      }

      const purpose = String(req.query.purpose || '').trim();
      let subfolder: SouqSpyMediaSubfolder | null = null;
      if (purpose === 'landing-page') {
        subfolder = 'landing-pages';
      } else if (purpose === 'payment-receipt') {
        subfolder = 'payments';
      }

      if (!subfolder) {
        return res.status(400).json({ error: 'نوع الملف غير مدعوم' });
      }

      const cloudinaryConfig = getSouqSpyCloudinaryConfig();
      if (!cloudinaryConfig) {
        return res.status(503).json({
          error:
            purpose === 'payment-receipt'
              ? 'يرجى تفعيل مفاتيح Cloudinary في ملف .env على السيرفر لرفع إيصالات الدفع'
              : 'CLOUDINARY_NOT_CONFIGURED',
          code: 'CLOUDINARY_NOT_CONFIGURED',
        });
      }

      const bodyBuffer = req.body;
      if (!Buffer.isBuffer(bodyBuffer) || bodyBuffer.length === 0) {
        return res.status(400).json({ error: 'الملف فارغ أو غير صالح' });
      }
      if (bodyBuffer.length > 15 * 1024 * 1024) {
        return res.status(413).json({ error: 'حجم الملف يتجاوز الحد المسموح (15 ميجابايت)' });
      }

      const rawMime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const allowedMimes = new Set([
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'image/gif',
        'video/mp4',
        'video/webm',
      ]);
      if (!allowedMimes.has(rawMime)) {
        return res.status(400).json({ error: 'صيغة الملف غير مدعومة (المسموح صور أو فيديو MP4/WebM)' });
      }

      const resourceType: 'image' | 'video' = rawMime.startsWith('video/') ? 'video' : 'image';
      const userIdQuery = String(req.query.userId || '').trim() || 'SOUQ-USER';
      const now = new Date();
      const customPublicId =
        subfolder === 'payments' ? buildPaymentReceiptPublicId(userIdQuery, now) : undefined;

      try {
        const uploaded = await uploadBufferToCloudinary({
          buffer: bodyBuffer,
          mimeType: rawMime,
          fileName: customPublicId || `${user.uid}_${now.getTime()}`,
          publicId: customPublicId,
          subfolder,
          resourceType,
          config: cloudinaryConfig,
        });
        return res.json({
          url: uploaded.url,
          cloudinary_url: uploaded.url,
          public_id: uploaded.public_id,
          folder: resolveSouqSpyFolder(subfolder),
          uploaded_at: now.toISOString(),
        });
      } catch (err) {
        return res.status(502).json({
          error: 'تعذر رفع الملف إلى Cloudinary الآن',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }
  );

  app.get('/api/credits/me', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const adminBypass = isAdminEmail(user.email);
    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    const queryUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const queryPlanRaw = typeof req.query.plan === 'string' ? req.query.plan.trim().toUpperCase() : '';
    const queryPlan: PlanTier =
      queryPlanRaw === 'STARTER' || queryPlanRaw === 'PRO' || queryPlanRaw === 'AGENCY'
        ? queryPlanRaw
        : 'NONE';
    const queryCredits = Number(req.query.aiCredits);
    const queryUnlimited = req.query.aiUnlimited === 'true';

    const effectiveUserId = trustedDoc?.user_id || queryUserId;
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : queryPlan;
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : Number.isFinite(queryCredits)
          ? roundCredits(Math.max(0, queryCredits))
          : undefined;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : queryUnlimited;

    try {
      const [creditStatus, dailyPaidSearches] = await Promise.all([
        getCreditsBalance({
          userId: effectiveUserId,
          plan: effectivePlan,
          aiUnlimited: effectiveUnlimited,
          isAdmin: adminBypass,
          fallbackCredits: effectiveCredits,
        }),
        getDailyPaidSearchStatus({
          userId: effectiveUserId,
          plan: effectivePlan,
          isAdmin: adminBypass,
          aiUnlimited: effectiveUnlimited,
        }),
      ]);

      return res.json({
        ok: true,
        remainingCredits: creditStatus.remainingCredits,
        unlimited: creditStatus.unlimited,
        dailyPaidSearches,
      });
    } catch (err) {
      return res.status(502).json({
        error: 'تعذر قراءة الرصيد الحالي',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.get('/api/credits/logs', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }
    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    const queryUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const effectiveUserId = trustedDoc?.user_id || queryUserId || user.uid;
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 30;
    try {
      const logs = await getCreditLogs({ userId: effectiveUserId, limit });
      return res.json({ ok: true, logs });
    } catch {
      return res.json({ ok: true, logs: [] });
    }
  });

  app.post('/api/credits/sync', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const body = req.body || {};

    if (isAdminEmail(user.email)) {
      const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const targetCredits = Number(body.credits);
      if (!targetUserId || !Number.isFinite(targetCredits) || targetCredits < 0) {
        return res.status(400).json({ error: 'بيانات مزامنة الرصيد غير صالحة' });
      }
      try {
        const synced = await setCreditsBalance({
          userId: targetUserId,
          credits: targetCredits,
        });
        return res.json({ ok: synced.ok, remainingCredits: synced.remainingCredits });
      } catch (err) {
        return res.status(502).json({
          error: 'تعذر مزامنة الرصيد في Redis',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (body.mode === 'receipt_activation') {
      const receiptHash = typeof body.receiptHash === 'string' ? body.receiptHash.trim() : '';
      const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
      if (
        !receiptHash ||
        !trustedDoc ||
        !trustedDoc.user_id ||
        trustedDoc.last_receipt_hash !== receiptHash
      ) {
        return res.status(403).json({ error: 'تعذر التحقق من تفعيل الإيصال' });
      }

      const upstashConfig = getUpstashConfig();
      if (upstashConfig) {
        try {
          const guardRes = await fetch(upstashConfig.url, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${upstashConfig.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(['SET', `synced_receipt:${receiptHash}`, '1', 'EX', 2592000, 'NX']),
          });
          const guardJson = (await guardRes.json().catch(() => ({}))) as { result?: string | null };
          if (guardJson.result !== 'OK') {
            return res.json({ ok: true, alreadySynced: true });
          }
        } catch {
          // Proceed with best-effort sync
        }
      }

      try {
        const synced = await setCreditsBalance({
          userId: trustedDoc.user_id,
          credits: trustedDoc.ai_credits,
        });
        return res.json({ ok: synced.ok, remainingCredits: synced.remainingCredits });
      } catch (err) {
        return res.status(502).json({
          error: 'تعذر مزامنة الرصيد بعد التفعيل',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return res.status(403).json({ error: 'صلاحية الإدارة مطلوبة لمزامنة الرصيد' });
  });

  app.post('/api/ai/run', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const adminBypass = isAdminEmail(user.email);
    const { feature, systemPrompt, userPrompt, dialect, plan, aiCredits, aiUnlimited, userId } = req.body || {};

    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return res.status(403).json({ error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' });
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY' ? bodyPlanRaw : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' ? userId : undefined);

    if (!adminBypass) {
      if (!effectivePlan || effectivePlan === 'NONE') {
        return res.status(403).json({ error: 'اشترك عبر واتساب عشان تستخدم أدوات الذكاء الاصطناعي' });
      }
    }

    if (!feature || typeof userPrompt !== 'string' || !userPrompt.trim()) {
      return res.status(400).json({ error: 'بيانات الطلب غير مكتملة' });
    }

    const aiCost = calculateAiFeatureCreditCost(String(feature));

    // Pre-check credits BEFORE calling CoArena (so failed AI calls cost 0 credits)
    try {
      const preCheck = await checkCredits({
        userId: effectiveUserId,
        plan: effectivePlan,
        aiUnlimited: effectiveUnlimited,
        isAdmin: adminBypass,
        fallbackCredits: effectiveCredits,
        requiredCredits: aiCost,
        deduct: false,
      });
      if (!preCheck.allowed) {
        return res.status(402).json({
          error:
            aiCost > 1 && preCheck.remainingCredits > 0
              ? `رصيدك الحالي (${preCheck.remainingCredits}) غير كافٍ لهذه الأداة (${aiCost} كريديت مطلوبة). جدد باقتك عبر واتساب`
              : 'رصيدك خلص، جدد باقتك عبر واتساب',
          remainingCredits: preCheck.remainingCredits,
          requiredCredits: aiCost,
        });
      }
    } catch {
      if (!adminBypass && !effectiveUnlimited && typeof effectiveCredits === 'number' && effectiveCredits < aiCost) {
        return res.status(402).json({ error: 'رصيدك خلص، جدد باقتك عبر واتساب' });
      }
    }

    try {
      const result = await executeCoArenaChain({
        apiKey: getCoArenaEnv().value,
        systemPrompt:
          typeof systemPrompt === 'string' && systemPrompt.trim()
            ? systemPrompt
            : 'أنت خبير تجارة إلكترونية عربية وإعلانات الدفع عند الاستلام (COD) في منصة SouqSpy.',
        userPrompt: userPrompt.slice(0, 6000),
        dialect: (dialect as ArabDialect) || 'egyptian',
      });

      let upstashCreditResult: Awaited<ReturnType<typeof checkCredits>> | null = null;
      if (!adminBypass && !effectiveUnlimited) {
        try {
          upstashCreditResult = await checkCredits({
            userId: effectiveUserId,
            plan: effectivePlan,
            aiUnlimited: effectiveUnlimited,
            isAdmin: adminBypass,
            fallbackCredits: effectiveCredits,
            amount: aiCost,
            requiredCredits: aiCost,
            allowPartialOnExhaust: false,
            deduct: true,
          });
        } catch {
          // Best-effort Upstash deduction
        }
      }

      let deduction: { deducted: boolean; remainingCredits?: number; backend?: string } | null = null;
      if (!adminBypass && !effectiveUnlimited) {
        try {
          deduction = await callSupabaseDeductCredits({
            uid: user.uid,
            email: user.email,
            feature: String(feature),
            aiUnlimited: effectiveUnlimited,
            aiCredits: effectiveCredits ?? 0,
            amount: aiCost,
          });
        } catch (deductErr) {
          if (deductErr instanceof Error && deductErr.message === 'INSUFFICIENT_CREDITS') {
            return res.status(402).json({ error: 'رصيدك خلص، جدد باقتك عبر واتساب' });
          }
          // Non-fatal if Supabase is not yet migrated to fractional numeric credits
        }
      }

      const creditsDeducted =
        adminBypass || effectiveUnlimited ? 0 : (upstashCreditResult?.deductedAmount ?? aiCost);
      const remainingCredits =
        upstashCreditResult && !upstashCreditResult.unlimited
          ? upstashCreditResult.remainingCredits
          : undefined;

      if (creditsDeducted > 0) {
        const logOwner = (effectiveUserId || user.uid).trim().toUpperCase();
        await appendCreditLog({
          userId: logOwner,
          entry: {
            id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            type: 'ai',
            message: `أداة AI (${String(feature)}) - خصم ${creditsDeducted} كريديت`,
            creditsDeducted,
            remainingCredits,
            createdAt: new Date().toISOString(),
          },
        }).catch(() => {});
      }

      return res.json({
        ...result,
        creditsDeducted,
        ...(remainingCredits !== undefined
          ? { remainingCredits, upstashCredits: remainingCredits }
          : {}),
        ...(deduction ? { deduction } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return res.status(503).json({
        error: 'الذكاء الاصطناعي مشغول حالياً، حاول بعد دقيقة',
        detail: message === 'COARENA_API_KEY_NOT_CONFIGURED' ? 'COARENA_API_KEY_NOT_CONFIGURED' : undefined,
        status: 'error',
      });
    }
  });

  app.post('/api/ai/studio', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({
        error: 'يرجى تسجيل الدخول بحساب Google أولاً',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      });
    }

    const adminBypass = isAdminEmail(user.email);
    const {
      productName,
      priceText,
      targetCountry,
      dialectOverride,
      keyBenefit,
      targetAudience,
      plan,
      aiCredits,
      aiUnlimited,
      userId,
    } = req.body || {};

    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return res.status(403).json({
        error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      });
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY' ? bodyPlanRaw : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' ? userId : undefined);

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return res.status(403).json({
        error: 'اشترك عبر واتساب عشان تستخدم استوديو الإعلانات',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      });
    }

    const result = await runAdStudioGeneration({
      uid: user.uid,
      email: user.email,
      userId: effectiveUserId,
      plan: effectivePlan,
      aiUnlimited: effectiveUnlimited,
      isAdmin: adminBypass,
      fallbackCredits: effectiveCredits,
      productName: typeof productName === 'string' ? productName : '',
      priceText: typeof priceText === 'string' ? priceText : '',
      targetCountry: typeof targetCountry === 'string' ? targetCountry : 'EG',
      dialectOverride: typeof dialectOverride === 'string' ? dialectOverride : undefined,
      keyBenefit: typeof keyBenefit === 'string' ? keyBenefit : '',
      targetAudience:
        targetAudience === 'women' || targetAudience === 'men' ? targetAudience : 'all',
      coarenaApiKey: getCoArenaEnv().value,
      geminiApiKey: pickValidEnv('GEMINI_API_KEY').value,
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'ai_ad_studio',
          aiUnlimited: effectiveUnlimited,
          aiCredits: effectiveCredits ?? 0,
          amount,
        });
      },
    });

    if (!result.ok) {
      return res.status(result.status).json(result);
    }
    return res.json(result);
  });

  app.post('/api/trends/calculate', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({
        ok: false,
        error: 'يرجى تسجيل الدخول بحساب Google أولاً',
        creditsDeducted: 0,
      });
    }

    const adminBypass = isAdminEmail(user.email);
    const { country, ads: rawClientAds, plan, aiCredits, aiUnlimited, userId } = req.body || {};

    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return res.status(403).json({
        ok: false,
        error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب',
        creditsDeducted: 0,
      });
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY'
        ? bodyPlanRaw
        : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' ? userId : undefined);

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return res.status(403).json({
        ok: false,
        error: 'اشترك عبر واتساب عشان تفتح توقع التريند',
        creditsDeducted: 0,
      });
    }

    const selectedCountry = typeof country === 'string' && country.trim() ? country.trim().toUpperCase() : 'ALL';
    const projectId = String(firebaseConfig.projectId || '').trim();
    const databaseId = String(firebaseConfig.firestoreDatabaseId || '(default)').trim();

    const [firestoreAds, clientAds] = await Promise.all([
      fetchFirestoreAdsWithToken({
        projectId,
        databaseId,
        bearerToken: user.token,
        country: selectedCountry,
        limit: 500,
      }),
      Promise.resolve(sanitizeIncomingClientAds(rawClientAds)),
    ]);

    const outcome = await runRealTrendForecast({
      uid: user.uid,
      email: user.email,
      userId: effectiveUserId,
      plan: effectivePlan,
      aiUnlimited: effectiveUnlimited,
      isAdmin: adminBypass,
      fallbackCredits: effectiveCredits,
      country: selectedCountry,
      clientAds,
      firestoreAds,
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'trend_predictor',
          aiUnlimited: effectiveUnlimited,
          aiCredits: effectiveCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/ads/search', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const adminBypass = isAdminEmail(user.email);
    const { query, country, platform, category, dialect, synonyms, limit, plan, userId, aiCredits, aiUnlimited } =
      req.body || {};

    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return res.status(403).json({ error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' });
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY' ? bodyPlanRaw : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' ? userId : '');

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return res.status(403).json({ error: 'اشترك عبر واتساب عشان تشوف الإعلانات' });
    }

    if (typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'أدخل كلمة بحث صالحة' });
    }

    const cleanQuery = query.trim().slice(0, 120);
    const cleanCountry = typeof country === 'string' ? country.trim().toUpperCase() : 'EG';
    const cleanDialect = typeof dialect === 'string' && dialect.trim() ? dialect.trim() : detectDialectFromCountry(cleanCountry);
    const clientSynonyms = Array.isArray(synonyms)
      ? synonyms.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 12)
      : [];
    const smartSynRes = await discoverProductSynonyms({
      query: cleanQuery,
      dialect: (cleanDialect === 'egyptian' || cleanDialect === 'gulf' || cleanDialect === 'moroccan' || cleanDialect === 'levantine'
        ? cleanDialect
        : isArabCountryCode(cleanCountry)
          ? detectDialectFromCountry(cleanCountry)
          : 'egyptian') as ArabDialect,
      coarenaApiKey: getCoArenaEnv().value,
      upstashConfig: getUpstashConfig(),
    }).catch(() => ({ synonyms: expandDialectSynonyms(cleanQuery, cleanDialect), source: 'morphological' as const }));
    const matchTerms = Array.from(
      new Set([
        cleanQuery,
        ...clientSynonyms,
        ...smartSynRes.synonyms,
        ...expandMultilingualSynonyms(cleanQuery),
      ])
    );
    const effectiveLimit = normalizeAdSearchLimit(typeof limit === 'number' ? limit : undefined);
    const { expandAllCountries, enabledCountries } = await fetchOwnerPublicSettings();

    if (!isValidIsoCountryCode(cleanCountry)) {
      return res.status(400).json({
        ads: [],
        error: 'كود الدولة غير صحيح. اختر أي دولة من قائمة الـ 195+ دولة حول العالم.',
      });
    }

    const cacheKey = `v2:${buildAdsCacheKey(cleanQuery, cleanCountry)}`;

    // 1. Check Upstash 6h cache FIRST — cache hits cost 0 credits and NEVER count toward STARTER daily limit
    try {
      const cachedHit = await getCache<{
        ads: RealAdRecord[];
        source: 'apify';
        actorUsed?: string;
        primaryStopped?: boolean;
        backupUsed?: boolean;
      }>(cacheKey).catch(() => null);

      if (cachedHit && Array.isArray(cachedHit.data?.ads) && cachedHit.data.ads.length > 0) {
        const sanitizedCached = cachedHit.data.ads
          .filter(
            (ad) =>
              ad.country.toUpperCase() === cleanCountry &&
              doesAdTextMatchKeyword(ad.ad_text, matchTerms) &&
              evaluateAdRelevance(ad, cleanQuery).relevant
          )
          .map((ad) => ({
            ...ad,
            price: extractSmartProductPrice(ad.ad_text, ad.currency) ?? ad.price,
            days_running: computeExactDaysRunning(ad.start_date, ad.days_running),
            cod_detected: resolveAdEffectiveCod(ad),
          }))
          .slice(0, effectiveLimit);

        if (sanitizedCached.length > 0) {
          const [creditSnapshot, dailyPaidSearches] = await Promise.all([
            checkCredits({
              userId: effectiveUserId,
              plan: effectivePlan,
              aiUnlimited: effectiveUnlimited,
              isAdmin: adminBypass,
              fallbackCredits: effectiveCredits,
              deduct: false,
              requiredCredits: 0.5,
            }).catch(() => null),
            getDailyPaidSearchStatus({
              userId: effectiveUserId,
              plan: effectivePlan,
              isAdmin: adminBypass,
              aiUnlimited: effectiveUnlimited,
            }).catch(() => null),
          ]);

          return res.json({
            ads: sanitizedCached,
            source: cachedHit.data.source || 'apify',
            actorUsed: cachedHit.data.actorUsed,
            cachedAt: cachedHit.cachedAt,
            fromCache: true,
            staleFallback: false,
            creditsDeducted: 0,
            remainingCredits:
              creditSnapshot && !creditSnapshot.unlimited ? creditSnapshot.remainingCredits : undefined,
            dailyPaidSearches,
          });
        }
      }
    } catch {
      // Proceed to fresh search if cache check fails
    }

    // 2. Cache miss -> check STARTER daily paid search limit (5/day) BEFORE calling Apify
    if (effectivePlan === 'STARTER' && !adminBypass && !effectiveUnlimited) {
      const dailyStatus = await getDailyPaidSearchStatus({
        userId: effectiveUserId,
        plan: effectivePlan,
        isAdmin: adminBypass,
        aiUnlimited: effectiveUnlimited,
      }).catch(() => null);

      if (dailyStatus && !dailyStatus.allowed) {
        return res.status(429).json({
          ads: [],
          creditsDeducted: 0,
          dailyPaidSearches: dailyStatus,
          error: `وصلت للحد اليومي لباقة البداية (${dailyStatus.used}/${dailyStatus.limit} بحوث مدفوعة اليوم). البحث من النتائج المحفوظة (الكاش) مجاني وبدون حد يومي، أو يمكنك الترقية إلى PRO/AGENCY.`,
        });
      }
    }

    // 3. Cache miss -> pre-check user has at least 0.5 credits before hitting Apify
    try {
      const preCredit = await checkCredits({
        userId: effectiveUserId,
        plan: effectivePlan,
        aiUnlimited: effectiveUnlimited,
        isAdmin: adminBypass,
        fallbackCredits: effectiveCredits,
        requiredCredits: 0.5,
        deduct: false,
      });
      if (!preCredit.allowed) {
        return res.status(402).json({
          ads: [],
          creditsDeducted: 0,
          remainingCredits: preCredit.remainingCredits,
          error: 'رصيدك خلص، جدد باقتك عبر واتساب',
        });
      }
    } catch {
      if (!adminBypass && !effectiveUnlimited && typeof effectiveCredits === 'number' && effectiveCredits < 0.5) {
        return res.status(402).json({
          ads: [],
          creditsDeducted: 0,
          error: 'رصيدك خلص، جدد باقتك عبر واتساب',
        });
      }
    }

    try {
      const queued = await runQueuedAdsSearch<{
        ads: RealAdRecord[];
        source: 'apify';
        actorUsed?: string;
        primaryStopped?: boolean;
        backupUsed?: boolean;
      }>({
        cacheKey,
        ttlSeconds: ADS_CACHE_TTL_SECONDS,
        shouldCache: (val) => val.ads.length > 0,
        fetcher: async () => {
          actorHealthState.lastCheckedAt = new Date().toISOString();
          try {
            const result = await searchRealAds({
              query: cleanQuery,
              country: cleanCountry,
              platform: typeof platform === 'string' ? platform : undefined,
              category: typeof category === 'string' ? category : undefined,
              dialect: cleanDialect,
              synonyms: clientSynonyms,
              limit: effectiveLimit,
              expandAllCountries,
              enabledCountries,
              apifyApiKey: getApifyEnv().value,
            });

            if (result.primaryStopped) {
              actorHealthState.primaryStopped = true;
              actorHealthState.backupActive = result.backupUsed;
              actorHealthState.lastError = result.providerErrors[0] || 'Primary actor stopped';
              actorHealthState.alertMessageAr = result.backupUsed
                ? `الروبوت واقف (${PRIMARY_APIFY_ACTOR}) — الموقع شغال على البديل ${BACKUP_APIFY_ACTOR}`
                : 'الروبوت واقف';
            } else {
              actorHealthState.primaryStopped = false;
              actorHealthState.backupActive = false;
              actorHealthState.lastError = null;
              actorHealthState.alertMessageAr = null;
            }
            if (result.ads.length > 0) {
              actorHealthState.lastSuccessAt = new Date().toISOString();
            }

            const cloudinaryConfig = getSouqSpyCloudinaryConfig();
            const adsToReturn = result.ads.slice(0, MAX_ADS_PER_SEARCH);
            if (cloudinaryConfig && adsToReturn.length > 0) {
              await Promise.allSettled(
                adsToReturn.map(async (ad) => {
                  if (!ad.media_url || !ad.media_url.startsWith('https://')) return;
                  try {
                    const optimizedUrl = await uploadRemoteMediaToCloudinary({
                      sourceUrl: ad.media_url,
                      subfolder: 'ads',
                      resourceType: ad.media_type,
                      config: cloudinaryConfig,
                    });
                    ad.media_url = optimizedUrl;
                  } catch {
                    // Keep verified original https:// URL if remote fetch/upload fails
                  }
                })
              );
            }

            return {
              ads: adsToReturn,
              source: result.source,
              actorUsed: result.actorUsed,
              primaryStopped: result.primaryStopped,
              backupUsed: result.backupUsed,
            };
          } catch (providerErr) {
            actorHealthState.primaryStopped = true;
            actorHealthState.backupActive = false;
            actorHealthState.lastError =
              providerErr instanceof Error ? providerErr.message : String(providerErr);
            actorHealthState.alertMessageAr = 'الروبوت واقف — يتم عرض الإعلانات المحفوظة للعملاء مؤقتاً';
            throw providerErr;
          }
        },
      });

      const returnedAds = queued.data.ads
        .filter(
          (ad) =>
            ad.country.toUpperCase() === cleanCountry &&
            doesAdTextMatchKeyword(ad.ad_text, matchTerms) &&
            evaluateAdRelevance(ad, cleanQuery).relevant
        )
        .map((ad) => ({
          ...ad,
          price: extractSmartProductPrice(ad.ad_text, ad.currency) ?? ad.price,
          days_running: computeExactDaysRunning(ad.start_date, ad.days_running),
          cod_detected: resolveAdEffectiveCod(ad),
        }))
        .slice(0, effectiveLimit);

      if (returnedAds.length === 0) {
        return res.json({
          ads: [],
          source: queued.data.source,
          cachedAt: queued.cachedAt,
          fromCache: queued.fromCache,
          staleFallback: Boolean(queued.staleFallback),
          creditsDeducted: 0,
          message: EMPTY_NO_RESULTS_AR,
        });
      }

      // 4. Universal Unlimited Fair Credit Deduction:
      //    fromCache / staleFallback / 0 ads => 0 credits
      //    live ads => ceil(totalAdsShown / 50) credits (1-50 = 1, 51-100 = 2, 101-150 = 3, ...)
      const searchCost = calculateSearchCreditCost(returnedAds.length, {
        fromCache: queued.fromCache,
        staleFallback: Boolean(queued.staleFallback),
      });

      let creditsDeducted = 0;
      let remainingCredits: number | undefined = undefined;
      let dailyPaidSearches = await getDailyPaidSearchStatus({
        userId: effectiveUserId,
        plan: effectivePlan,
        isAdmin: adminBypass,
        aiUnlimited: effectiveUnlimited,
      }).catch(() => null);

      if (searchCost > 0 && !adminBypass && !effectiveUnlimited) {
        try {
          const deductRes = await checkCredits({
            userId: effectiveUserId,
            plan: effectivePlan,
            aiUnlimited: effectiveUnlimited,
            isAdmin: adminBypass,
            fallbackCredits: effectiveCredits,
            amount: searchCost,
            requiredCredits: searchCost,
            allowPartialOnExhaust: true,
            deduct: true,
          });
          creditsDeducted = deductRes.deductedAmount;
          remainingCredits = deductRes.unlimited ? undefined : deductRes.remainingCredits;
        } catch {
          creditsDeducted = searchCost;
        }

        if (effectivePlan === 'STARTER') {
          dailyPaidSearches = await recordDailyPaidSearch({
            userId: effectiveUserId,
            plan: effectivePlan,
            isAdmin: adminBypass,
            aiUnlimited: effectiveUnlimited,
          }).catch(() => dailyPaidSearches);
        }

        void callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'ads_search',
          aiUnlimited: effectiveUnlimited,
          aiCredits: effectiveCredits ?? 0,
          amount: searchCost,
        }).catch(() => {});

        if (creditsDeducted > 0) {
          const logOwner = (effectiveUserId || user.uid).trim().toUpperCase();
          await appendCreditLog({
            userId: logOwner,
            entry: {
              id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              type: 'search',
              message: `بحث - ${cleanQuery} (${getArabCountry(cleanCountry).nameAr}) - ${returnedAds.length} إعلان - خصم ${creditsDeducted} كريديت`,
              creditsDeducted,
              remainingCredits,
              product: cleanQuery,
              countries: [cleanCountry],
              totalAds: returnedAds.length,
              createdAt: new Date().toISOString(),
            },
          }).catch(() => {});
        }
      } else if (!adminBypass && !effectiveUnlimited) {
        const snapshot = await checkCredits({
          userId: effectiveUserId,
          plan: effectivePlan,
          aiUnlimited: effectiveUnlimited,
          isAdmin: adminBypass,
          fallbackCredits: effectiveCredits,
          deduct: false,
          requiredCredits: 0.5,
        }).catch(() => null);
        if (snapshot && !snapshot.unlimited) {
          remainingCredits = snapshot.remainingCredits;
        }
      }

      return res.json({
        ads: returnedAds,
        source: queued.data.source,
        actorUsed: queued.data.actorUsed,
        cachedAt: queued.cachedAt,
        fromCache: queued.fromCache,
        staleFallback: Boolean(queued.staleFallback),
        creditsDeducted,
        ...(remainingCredits !== undefined ? { remainingCredits } : {}),
        ...(dailyPaidSearches ? { dailyPaidSearches } : {}),
        message: queued.staleFallback
          ? 'تم عرض الإعلانات المحفوظة مسبقاً لحين استقرار التحديث المباشر'
          : undefined,
      });
    } catch {
      return res.status(502).json({
        ads: [],
        staleFallback: false,
        creditsDeducted: 0,
        error: 'في مشكلة في تحميل النتائج، جرب تاني',
      });
    }
  });

  async function resolveSaturationActor(
    req: express.Request,
    user: { uid: string; email: string; token: string }
  ): Promise<
    | { ok: false; status: number; error: string }
    | { ok: true; actor: SaturationActorIdentity }
  > {
    const adminBypass = isAdminEmail(user.email);
    const { plan, userId, aiCredits, aiUnlimited } = req.body || {};
    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return { ok: false, status: 403, error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' };
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY'
        ? bodyPlanRaw
        : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId = trustedDoc?.user_id || (typeof userId === 'string' && userId.trim() ? userId.trim() : user.uid);

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return { ok: false, status: 403, error: 'اشترك عبر واتساب عشان تشوف الإعلانات' };
    }

    return {
      ok: true,
      actor: {
        uid: user.uid,
        email: user.email,
        userId: effectiveUserId,
        plan: effectivePlan,
        aiUnlimited: effectiveUnlimited,
        isAdmin: adminBypass,
        fallbackCredits: effectiveCredits,
      },
    };
  }

  app.post('/api/ads/synonyms', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const body = req.body || {};
    const cleanQuery = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : '';
    if (!cleanQuery) {
      return res.status(400).json({ error: 'أدخل اسم المنتج أولاً' });
    }
    const rawDialect = typeof body.dialect === 'string' ? body.dialect.trim() : 'egyptian';
    const dialect: ArabDialect =
      rawDialect === 'egyptian' ||
      rawDialect === 'gulf' ||
      rawDialect === 'moroccan' ||
      rawDialect === 'levantine'
        ? rawDialect
        : 'egyptian';

    const result = await discoverProductSynonyms({
      query: cleanQuery,
      dialect,
      coarenaApiKey: getCoArenaEnv().value,
      upstashConfig: getUpstashConfig(),
    });

    return res.json({
      ok: true,
      synonyms: result.synonyms,
      source: result.source,
    });
  });

  app.post('/api/ads/saturation/start', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const resolved = await resolveSaturationActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }

    const { query, selectedCountries, dialect, synonyms, forceRefresh } = req.body || {};
    const outcome = await startSaturationScan({
      actor: resolved.actor,
      product: typeof query === 'string' ? query : '',
      selectedCountries: Array.isArray(selectedCountries) ? selectedCountries : [],
      dialect: typeof dialect === 'string' ? dialect : 'all',
      synonyms: Array.isArray(synonyms) ? synonyms : [],
      forceRefresh: Boolean(forceRefresh),
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/ads/saturation/country', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const resolved = await resolveSaturationActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }

    const { scanId, country } = req.body || {};
    const { expandAllCountries, enabledCountries } = await fetchOwnerPublicSettings();
    const outcome = await scanSingleSaturationCountry({
      actor: resolved.actor,
      scanId: typeof scanId === 'string' ? scanId.trim() : '',
      country: typeof country === 'string' ? country.trim().toUpperCase() : '',
      apifyApiKey: getApifyEnv().value,
      expandAllCountries,
      enabledCountries,
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }

    const cloudinaryConfig = getSouqSpyCloudinaryConfig();
    if (cloudinaryConfig && outcome.ads.length > 0) {
      await Promise.allSettled(
        outcome.ads.slice(0, 12).map(async (ad) => {
          if (!ad.media_url || !ad.media_url.startsWith('https://')) return;
          try {
            const optimizedUrl = await uploadRemoteMediaToCloudinary({
              sourceUrl: ad.media_url,
              subfolder: 'ads',
              resourceType: ad.media_type,
              config: cloudinaryConfig,
            });
            ad.media_url = optimizedUrl;
          } catch {
            // Keep verified https:// URL
          }
        })
      );
    }

    return res.json(outcome);
  });

  app.post('/api/ads/saturation/finalize', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب Google أولاً' });
    }

    const resolved = await resolveSaturationActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ error: resolved.error });
    }

    const { scanId } = req.body || {};
    const outcome = await finalizeSaturationScan({
      actor: resolved.actor,
      scanId: typeof scanId === 'string' ? scanId.trim() : '',
      deps: {
        deductSupabaseFn: (p) => callSupabaseDeductCredits(p),
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  async function resolveCompetitorActor(
    req: express.Request,
    user: { uid: string; email: string; token: string }
  ): Promise<
    | { ok: false; status: number; error: string }
    | { ok: true; actor: CompetitorActorContext }
  > {
    const adminBypass = isAdminEmail(user.email);
    const { plan, userId, aiCredits, aiUnlimited } = req.body || {};
    const trustedDoc = await fetchFirestoreUserDocWithToken(user.uid, user.token);
    if (!adminBypass && trustedDoc?.suspended) {
      return { ok: false, status: 403, error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' };
    }

    const bodyPlanRaw = typeof plan === 'string' ? plan.trim().toUpperCase() : 'NONE';
    const bodyPlan: PlanTier =
      bodyPlanRaw === 'STARTER' || bodyPlanRaw === 'PRO' || bodyPlanRaw === 'AGENCY'
        ? bodyPlanRaw
        : 'NONE';
    const effectivePlan: PlanTier = trustedDoc ? trustedDoc.effectivePlan : bodyPlan;
    const effectiveUnlimited = trustedDoc ? trustedDoc.ai_unlimited : Boolean(aiUnlimited);
    const effectiveCredits =
      trustedDoc !== null
        ? trustedDoc.ai_credits
        : typeof aiCredits === 'number'
          ? roundCredits(Math.max(0, aiCredits))
          : undefined;
    const effectiveUserId =
      trustedDoc?.user_id || (typeof userId === 'string' && userId.trim() ? userId.trim() : user.uid);

    if (!adminBypass && (!effectivePlan || effectivePlan === 'NONE')) {
      return { ok: false, status: 403, error: 'اشترك عبر واتساب عشان تتابع المنافسين' };
    }

    return {
      ok: true,
      actor: {
        uid: user.uid,
        email: user.email,
        userId: effectiveUserId,
        plan: effectivePlan,
        aiUnlimited: effectiveUnlimited,
        isAdmin: adminBypass,
        fallbackCredits: effectiveCredits,
      },
    };
  }

  app.post('/api/competitors/follow-check', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { competitorName, currentCount, existingNames } = req.body || {};
    const outcome = await authorizeCompetitorFollow({
      actor: resolved.actor,
      competitorName: typeof competitorName === 'string' ? competitorName : '',
      currentCount: typeof currentCount === 'number' ? currentCount : 0,
      existingNames: Array.isArray(existingNames) ? existingNames.filter((n): n is string => typeof n === 'string') : [],
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/competitors/follow-commit', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { competitorName, country, currentCount, adCount } = req.body || {};
    const outcome = await commitCompetitorFollow({
      actor: resolved.actor,
      competitorName: typeof competitorName === 'string' ? competitorName : '',
      country: typeof country === 'string' ? country : 'ALL',
      currentCount: typeof currentCount === 'number' ? currentCount : 0,
      adCount: typeof adCount === 'number' ? adCount : undefined,
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'competitor_follow',
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/suppliers/search', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { productName, countryCode } = req.body || {};
    const outcome = await runRealSupplierSearch({
      uid: resolved.actor.uid,
      email: resolved.actor.email,
      userId: resolved.actor.userId,
      plan: resolved.actor.plan,
      aiUnlimited: resolved.actor.aiUnlimited,
      isAdmin: resolved.actor.isAdmin,
      fallbackCredits: resolved.actor.fallbackCredits,
      productName: typeof productName === 'string' ? productName : '',
      countryCode: typeof countryCode === 'string' ? countryCode : 'EG',
      geminiApiKey: pickValidEnv('GEMINI_API_KEY').value,
      coarenaApiKey: getCoArenaEnv().value,
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'supplier_finder',
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/agency/white-label-billing', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { agencyName, alreadyActivated, mode } = req.body || {};
    const outcome = await authorizeOrChargeWhiteLabel({
      actor: resolved.actor,
      agencyName: typeof agencyName === 'string' ? agencyName : '',
      alreadyActivated: Boolean(alreadyActivated),
      mode: mode === 'commit' ? 'commit' : 'check',
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'white_label_activation',
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/agency/pdf-export-billing', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { agencyName, mode } = req.body || {};
    const outcome = await authorizeOrChargeArabicPdfExport({
      actor: resolved.actor,
      agencyName: typeof agencyName === 'string' ? agencyName : 'SouqSpy Agency',
      mode: mode === 'commit' ? 'commit' : 'check',
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: 'arabic_pdf_export',
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  app.post('/api/spy/billing', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً', creditsDeducted: 0 });
    }
    const resolved = await resolveCompetitorActor(req, user);
    if (!resolved.ok) {
      return res.status(resolved.status).json({ ok: false, error: resolved.error, creditsDeducted: 0 });
    }

    const { action, targetLabel, mode } = req.body || {};
    const validActions: SpyBillingAction[] = ['list_pages', 'page_ads', 'profile', 'compare'];
    const safeAction: SpyBillingAction = validActions.includes(action) ? action : 'profile';

    const outcome = await authorizeOrChargeSpyAction({
      actor: resolved.actor,
      action: safeAction,
      targetLabel: typeof targetLabel === 'string' ? targetLabel : '',
      mode: mode === 'check' ? 'check' : 'commit',
      onSupabaseDeduct: async (amount) => {
        await callSupabaseDeductCredits({
          uid: user.uid,
          email: user.email,
          feature: `spy_${safeAction}`,
          aiUnlimited: resolved.actor.aiUnlimited,
          aiCredits: resolved.actor.fallbackCredits ?? 0,
          amount,
        });
      },
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json(outcome);
    }
    return res.json(outcome);
  });

  // ---- Dynamic Daily USD -> EGP FX Pricing ----
  app.get('/api/fx/rate', async (_req, res) => {
    try {
      const snapshot = await getCurrentUsdToEgpRate();
      return res.json({ ok: true, fx: snapshot });
    } catch {
      return res.status(500).json({ ok: false, error: 'تعذر تحميل سعر الدولار' });
    }
  });

  app.post('/api/admin/fx/refresh', async (req, res) => {
    const user = await verifyBearerUser(req);
    if (!user || !isAdminEmail(user.email)) {
      return res.status(403).json({ ok: false, error: 'Admin access required' });
    }
    const snapshot = await refreshUsdToEgpRate();
    return res.json({ ok: true, fx: snapshot });
  });

  // Manual payments only (Vodafone Cash, USDT TRC20, USDT BEP20) — no automated payment gateways.

  // Stores section is strictly Manual / CSV only (all API & OAuth integrations removed).

  // Ensure /api/* NEVER falls through to SPA HTML or Express HTML error pages
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'في مشكلة في تحميل النتائج، جرب تاني' });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      console.error('API route error:', err);
      return res.status(500).json({ error: 'في مشكلة في تحميل النتائج، جرب تاني' });
    }
    return next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`SouqSpy server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SouqSpy server:', err);
  process.exit(1);
});
