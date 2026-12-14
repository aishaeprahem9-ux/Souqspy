import crypto from 'node:crypto';
import {
  FIXED_USD_PLAN_PRICES,
  computeExtendedExpiryIso,
  getPlanDisplayNameAr,
  type BillingPlanKey,
} from '../utils/fxPricing';
import { getCurrentUsdToEgpRate } from './fxRateService';
import { getCache, setCache } from '../../lib/upstash';

export type PaymentMethodType = 'daftarcash_wallet' | 'usdt_trc20' | 'paddle_visa';
export type PaymentRecordStatus = 'pending' | 'succeeded' | 'failed' | 'expired';

export interface DaftarCashRuntimeConfig {
  storeKey: string;
  apiKey: string;
  baseUrl: string;
  webhookSecret: string;
  wePayNumber: string;
  storeSlug: string;
}

export interface AutomatedPaymentRecord {
  id: string;
  orderId: string;
  uid: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  planId: BillingPlanKey;
  planNameAr: string;
  amount: number;
  currency: 'EGP' | 'USD';
  method: PaymentMethodType;
  status: PaymentRecordStatus;
  txId: string | null;
  fxRateUsed: number;
  payAddress?: string | null;
  payAmount?: number | null;
  qrCodeUrl?: string | null;
  redirectUrl?: string | null;
  expiresAt?: string | null;
  providerOrderId?: string | null;
  createdAt: string;
  updatedAt: string;
  activatedUntil?: string | null;
}

const PAYMENTS_CACHE_KEY = 'souqspy:automated_payments:v3';
const DAFTARCASH_CONFIG_CACHE_KEY = 'souqspy:daftarcash_config:v1';
const inMemoryPayments: AutomatedPaymentRecord[] = [];
let inMemoryDaftarCashConfig: Partial<DaftarCashRuntimeConfig> | null = null;
const subscriptionExpiryByUid = new Map<string, { planId: BillingPlanKey; expiresAt: string; active: boolean }>();

function isPlaceholderValue(val: string): boolean {
  const upper = val.trim().toUpperCase();
  return (
    !upper ||
    upper === 'YOUR_STORE_KEY_HERE' ||
    upper === 'YOUR_API_KEY_HERE' ||
    upper === 'SAME AS STORE KEY IF NO SEPARATE SECRET'
  );
}

export async function getDaftarCashConfig(): Promise<DaftarCashRuntimeConfig> {
  if (!inMemoryDaftarCashConfig) {
    const cached = await getCache<Partial<DaftarCashRuntimeConfig>>(DAFTARCASH_CONFIG_CACHE_KEY, {
      maxAgeMs: 365 * 24 * 3600 * 1000,
    }).catch(() => null);
    if (cached?.data && typeof cached.data === 'object') {
      inMemoryDaftarCashConfig = cached.data;
    }
  }

  const saved = inMemoryDaftarCashConfig || {};
  const rawBaseUrl = (saved.baseUrl || process.env.DAFTARCASH_BASE_URL || 'https://daftarcash.com')
    .trim()
    .replace(/\/+$/, '');
  return {
    storeKey: (saved.storeKey ?? process.env.DAFTARCASH_STORE_KEY ?? 'YOUR_STORE_KEY_HERE').trim(),
    apiKey: (saved.apiKey ?? process.env.DAFTARCASH_API_KEY ?? 'YOUR_API_KEY_HERE').trim(),
    baseUrl: rawBaseUrl || 'https://daftarcash.com',
    webhookSecret: (
      saved.webhookSecret ??
      process.env.DAFTARCASH_WEBHOOK_SECRET ??
      'SAME AS STORE KEY IF NO SEPARATE SECRET'
    ).trim(),
    wePayNumber: (saved.wePayNumber ?? process.env.MY_WE_PAY_NUMBER ?? '01500000000').trim(),
    storeSlug: (saved.storeSlug || 'souqspy').trim(),
  };
}

export async function saveDaftarCashConfig(
  patch: Partial<DaftarCashRuntimeConfig>
): Promise<DaftarCashRuntimeConfig> {
  const current = await getDaftarCashConfig();
  const next: DaftarCashRuntimeConfig = {
    storeKey: typeof patch.storeKey === 'string' ? patch.storeKey.trim() : current.storeKey,
    apiKey: typeof patch.apiKey === 'string' ? patch.apiKey.trim() : current.apiKey,
    baseUrl:
      typeof patch.baseUrl === 'string' && patch.baseUrl.trim()
        ? patch.baseUrl.trim().replace(/\/+$/, '')
        : current.baseUrl,
    webhookSecret:
      typeof patch.webhookSecret === 'string' ? patch.webhookSecret.trim() : current.webhookSecret,
    wePayNumber:
      typeof patch.wePayNumber === 'string' ? patch.wePayNumber.trim() : current.wePayNumber,
    storeSlug:
      typeof patch.storeSlug === 'string' && patch.storeSlug.trim()
        ? patch.storeSlug.trim()
        : current.storeSlug,
  };
  inMemoryDaftarCashConfig = next;
  await setCache(DAFTARCASH_CONFIG_CACHE_KEY, next, 365 * 24 * 3600).catch(() => {});
  return next;
}

export async function testDaftarCashConnection(
  override?: Partial<DaftarCashRuntimeConfig>,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; status: number; message: string; endpoint: string }> {
  const cfg = override
    ? {
        ...(await getDaftarCashConfig()),
        ...Object.fromEntries(Object.entries(override).filter(([, v]) => typeof v === 'string')),
      }
    : await getDaftarCashConfig();

  const endpoint = `${cfg.baseUrl.replace(/\/+$/, '')}/api/v1/payments/create/`;
  if (!cfg.baseUrl.startsWith('http')) {
    return {
      ok: false,
      status: 400,
      message: 'رابط DAFTARCASH_BASE_URL غير صالح (يجب أن يبدأ بـ https://)',
      endpoint,
    };
  }

  const hasRealApiKey = !isPlaceholderValue(cfg.apiKey);
  const hasRealStoreKey = !isPlaceholderValue(cfg.storeKey);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetchImpl(cfg.baseUrl, {
      method: 'GET',
      headers: hasRealApiKey ? { 'X-Merchant-Key': cfg.apiKey } : undefined,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status < 500) {
      return {
        ok: true,
        status: res.status,
        message:
          hasRealApiKey && hasRealStoreKey
            ? `تم الاتصال بـ DaftarCash بنجاح (${cfg.baseUrl}) — المفاتيح جاهزة.`
            : `تم الوصول إلى خادم DaftarCash (${res.status}) — يرجى استبدال القيم المؤقتة بمفاتيحك الحقيقية من تبويب Developers.`,
        endpoint,
      };
    }
    return {
      ok: false,
      status: res.status,
      message: `خادم DaftarCash أعاد خطأ ${res.status}`,
      endpoint,
    };
  } catch {
    return {
      ok: false,
      status: 502,
      message: 'تعذر الوصول إلى خادم DaftarCash. تأكد من DAFTARCASH_BASE_URL واتصال الشبكة.',
      endpoint,
    };
  }
}

async function loadPayments(): Promise<AutomatedPaymentRecord[]> {
  if (inMemoryPayments.length > 0) return inMemoryPayments;
  const cached = await getCache<AutomatedPaymentRecord[]>(PAYMENTS_CACHE_KEY, {
    maxAgeMs: 365 * 24 * 3600 * 1000,
  }).catch(() => null);
  if (cached?.data && Array.isArray(cached.data)) {
    inMemoryPayments.push(...cached.data);
  }
  return inMemoryPayments;
}

async function savePayment(record: AutomatedPaymentRecord): Promise<void> {
  await loadPayments();
  const idx = inMemoryPayments.findIndex((p) => p.orderId === record.orderId);
  if (idx >= 0) {
    inMemoryPayments[idx] = record;
  } else {
    inMemoryPayments.unshift(record);
    if (inMemoryPayments.length > 500) {
      inMemoryPayments.length = 500;
    }
  }
  await setCache(PAYMENTS_CACHE_KEY, inMemoryPayments, 365 * 24 * 3600).catch(() => {});
}

export async function listAutomatedPayments(): Promise<AutomatedPaymentRecord[]> {
  const items = await loadPayments();
  return [...items];
}

export async function getPaymentByOrderId(orderId: string): Promise<AutomatedPaymentRecord | null> {
  const items = await loadPayments();
  return items.find((p) => p.orderId === orderId) || null;
}

export async function activateOrExtendSubscription(params: {
  uid: string;
  planId: BillingPlanKey;
  orderId: string;
  txId?: string | null;
}): Promise<{ expiresAt: string; planId: BillingPlanKey }> {
  const existing = subscriptionExpiryByUid.get(params.uid);
  const expiresAt = computeExtendedExpiryIso(
    existing?.active ? existing.expiresAt : null,
    30
  );
  subscriptionExpiryByUid.set(params.uid, {
    planId: params.planId,
    expiresAt,
    active: true,
  });

  const rec = await getPaymentByOrderId(params.orderId);
  if (rec) {
    rec.status = 'succeeded';
    rec.txId = params.txId || rec.txId || null;
    rec.activatedUntil = expiresAt;
    rec.updatedAt = new Date().toISOString();
    await savePayment(rec);
  }

  return { expiresAt, planId: params.planId };
}

export async function cancelSubscriptionByUid(uid: string): Promise<void> {
  const existing = subscriptionExpiryByUid.get(uid);
  if (existing) {
    subscriptionExpiryByUid.set(uid, { ...existing, active: false });
  }
}

export function getSubscriptionStatus(uid: string): {
  active: boolean;
  planId: BillingPlanKey | null;
  expiresAt: string | null;
  expiredEmailNotice?: string;
} {
  const rec = subscriptionExpiryByUid.get(uid);
  if (!rec) return { active: false, planId: null, expiresAt: null };
  const expired = Date.parse(rec.expiresAt) <= Date.now();
  if (expired && rec.active) {
    subscriptionExpiryByUid.set(uid, { ...rec, active: false });
    return {
      active: false,
      planId: rec.planId,
      expiresAt: rec.expiresAt,
      expiredEmailNotice: 'اشتراكك انتهى، جدد',
    };
  }
  return { active: rec.active && !expired, planId: rec.planId, expiresAt: rec.expiresAt };
}

/**
 * Create a DaftarCash payment (WE Pay / Vodafone Cash / Orange Cash / Etisalat Cash / InstaPay).
 * Per DaftarCash docs: POST /api/v1/payments/create/ with `X-Merchant-Key` header returning `checkout_url`.
 */
export async function createDaftarCashWalletPayment(params: {
  uid: string;
  planId: BillingPlanKey;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  txReference?: string;
  webhookUrl?: string;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; payment: AutomatedPaymentRecord; wePayNumber: string; checkoutUrl: string }
  | { ok: false; status: number; error: string }
> {
  const cfg = await getDaftarCashConfig();
  const fx = await getCurrentUsdToEgpRate();
  // Whole EGP only, no piasters
  const amountEgp = Math.round(fx.pricesEgp[params.planId]);
  const orderId = `DC_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const phone = (params.customerPhone || '').replace(/\D/g, '');
  const txRef = (params.txReference || '').trim();

  const fallbackParams = new URLSearchParams({
    amount: String(amountEgp),
    order_id: orderId,
    customer_email: params.customerEmail,
    customer_name: params.customerName,
    ...(phone ? { phone } : {}),
    ...(txRef ? { reference: txRef } : {}),
  });
  let checkoutUrl = `${cfg.baseUrl}?${fallbackParams.toString()}`;
  let providerOrderId: string | null = null;
  let txId: string | null = txRef || null;

  if (!isPlaceholderValue(cfg.apiKey)) {
    const fetchImpl = params.fetchImpl || fetch;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await fetchImpl(`${cfg.baseUrl}/api/v1/payments/create/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Merchant-Key': cfg.apiKey,
        },
        body: JSON.stringify({
          order_id: orderId,
          amount: amountEgp,
          currency: 'EGP',
          description: `SouqSpy ${params.planId} (30 days)`,
          customer_name: params.customerName,
          customer_email: params.customerEmail,
          customer_phone: phone || undefined,
          reference: txRef || undefined,
          webhook_url: params.webhookUrl || undefined,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const json = (await res.json()) as {
          checkout_url?: string;
          payment_url?: string;
          url?: string;
          payment_id?: string | number;
          id?: string | number;
          data?: {
            checkout_url?: string;
            payment_url?: string;
            url?: string;
            payment_id?: string | number;
            id?: string | number;
          };
        };
        const candidateUrl =
          json.checkout_url ||
          json.payment_url ||
          json.url ||
          json.data?.checkout_url ||
          json.data?.payment_url ||
          json.data?.url;
        if (candidateUrl && typeof candidateUrl === 'string' && candidateUrl.startsWith('http')) {
          checkoutUrl = candidateUrl;
        }
        const paymentId = json.payment_id || json.id || json.data?.payment_id || json.data?.id;
        if (paymentId) {
          providerOrderId = String(paymentId);
          txId = txId || String(paymentId);
        }
      }
    } catch {
      // Keep fallback checkout URL cleanly
    }
  }

  const record: AutomatedPaymentRecord = {
    id: orderId,
    orderId,
    uid: params.uid,
    customerName: params.customerName,
    customerEmail: params.customerEmail,
    customerPhone: phone,
    planId: params.planId,
    planNameAr: getPlanDisplayNameAr(params.planId),
    amount: amountEgp,
    currency: 'EGP',
    method: 'daftarcash_wallet',
    status: 'pending',
    txId,
    fxRateUsed: fx.effectiveRate,
    redirectUrl: checkoutUrl,
    providerOrderId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await savePayment(record);

  return {
    ok: true,
    payment: record,
    wePayNumber: cfg.wePayNumber,
    checkoutUrl,
  };
}

/**
 * Verify DaftarCash webhook HMAC-SHA256 signature against the raw request body.
 */
export function verifyDaftarCashSignature(
  rawBody: string,
  receivedSignature: string,
  secret: string
): boolean {
  if (!secret || isPlaceholderValue(secret) || !receivedSignature) return false;
  const cleanSig = receivedSignature.trim().replace(/^sha256=/i, '');
  const computed = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  try {
    return crypto.timingSafeEqual(
      Buffer.from(computed.toLowerCase(), 'hex'),
      Buffer.from(cleanSig.toLowerCase(), 'hex')
    );
  } catch {
    return false;
  }
}

/**
 * Create a unique NOWPayments USDT TRC20 invoice for fixed USD plan price ($19/$48/$140).
 */
export async function createNowPaymentsUsdtPayment(params: {
  uid: string;
  planId: BillingPlanKey;
  customerName: string;
  customerEmail: string;
  callbackUrl?: string;
  nowpaymentsApiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; payment: AutomatedPaymentRecord } | { ok: false; status: number; error: string }> {
  const apiKey = (params.nowpaymentsApiKey || process.env.NOWPAYMENTS_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'بوابة NOWPayments قيد الإعداد حالياً. يرجى ضبط NOWPAYMENTS_API_KEY في ملف .env',
    };
  }

  const amountUsd = FIXED_USD_PLAN_PRICES[params.planId];
  const orderId = `NP_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const fx = await getCurrentUsdToEgpRate();

  const fetchImpl = params.fetchImpl || fetch;
  try {
    const res = await fetchImpl('https://api.nowpayments.io/v1/payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        price_amount: amountUsd,
        price_currency: 'usd',
        pay_currency: 'usdttrc20',
        order_id: orderId,
        order_description: `SouqSpy ${params.planId} (30 days)`,
        ...(params.callbackUrl ? { ipn_callback_url: params.callbackUrl } : {}),
      }),
    });

    if (!res.ok) {
      return { ok: false, status: 502, error: 'تعذر إنشاء عنوان الدفع، حاول تاني' };
    }

    const json = (await res.json()) as {
      payment_id?: number | string;
      pay_address?: string;
      pay_amount?: number;
    };

    if (!json.pay_address) {
      return { ok: false, status: 502, error: 'تعذر إنشاء عنوان الدفع، حاول تاني' };
    }

    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
      json.pay_address
    )}`;

    const record: AutomatedPaymentRecord = {
      id: orderId,
      orderId,
      uid: params.uid,
      customerName: params.customerName,
      customerEmail: params.customerEmail,
      customerPhone: '',
      planId: params.planId,
      planNameAr: getPlanDisplayNameAr(params.planId),
      amount: amountUsd,
      currency: 'USD',
      method: 'usdt_trc20',
      status: 'pending',
      txId: json.payment_id ? String(json.payment_id) : null,
      fxRateUsed: fx.effectiveRate,
      payAddress: json.pay_address,
      payAmount: typeof json.pay_amount === 'number' ? json.pay_amount : amountUsd,
      qrCodeUrl,
      expiresAt,
      providerOrderId: json.payment_id ? String(json.payment_id) : null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await savePayment(record);
    return { ok: true, payment: record };
  } catch {
    return { ok: false, status: 502, error: 'تعذر إنشاء عنوان الدفع، حاول تاني' };
  }
}

export function verifyNowPaymentsSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  try {
    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const sorted = JSON.stringify(parsed, Object.keys(parsed).sort());
    const computed = crypto.createHmac('sha512', secret).update(sorted).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}
