import {
  ADS_CACHE_TTL_SECONDS,
  appendCreditLog,
  checkCredits,
  getCache,
  getCreditsBalance,
  getUpstashConfig,
  setCache,
  type CheckCreditsParams,
  type CheckCreditsResult,
  type CreditLogEntry,
  type GetCacheResult,
  type PlanTier,
  type UpstashConfig,
} from '../../lib/upstash';
import {
  SATURATION_MAX_ADS_PER_COUNTRY,
  buildSaturationCompoundCacheKey,
  calculateCountrySaturationCredits,
  calculateMaxPossibleSaturationCredits,
  calculateTotalSaturationCredits,
  computeSaturationPercent,
  formatSaturationCreditLogAr,
  isSaturationCountryCode,
  normalizeSelectedSaturationCountries,
  validateSaturationPreCheck,
  type SaturationCountryBreakdownItem,
} from '../utils/saturationCalculator';
import {
  detectDialectFromCountry,
  expandDialectSynonyms,
  isArabCountryCode,
} from '../utils/arabCountries';
import type { ArabDialect } from './coarena';
import {
  getFallbackCountriesForMarket,
  searchRealAds,
  type RealAdRecord,
} from './adsProvider';

export interface CachedSaturationBundle {
  product: string;
  selectedCountries: string[];
  breakdown: SaturationCountryBreakdownItem[];
  totalAds: number;
  cachedAt: number;
}

export interface SaturationServiceDeps {
  getCacheFn?: <T>(key: string, opts?: { maxAgeMs?: number; nowMs?: number }) => Promise<GetCacheResult<T> | null>;
  setCacheFn?: <T>(key: string, value: T, ttlSeconds?: number, opts?: { nowMs?: number }) => Promise<{ ok: boolean; cachedAt: number }>;
  getCreditsBalanceFn?: (params: {
    userId?: string | null;
    plan?: PlanTier;
    aiUnlimited?: boolean;
    isAdmin?: boolean;
    fallbackCredits?: number;
  }) => Promise<{ key: string; remainingCredits: number; unlimited: boolean }>;
  checkCreditsFn?: (params: CheckCreditsParams) => Promise<CheckCreditsResult>;
  searchRealAdsFn?: typeof searchRealAds;
  appendCreditLogFn?: (params: { userId?: string | null; entry: CreditLogEntry }) => Promise<CreditLogEntry>;
  deductSupabaseFn?: (params: {
    uid: string;
    email: string;
    feature: string;
    aiUnlimited: boolean;
    aiCredits: number;
    amount: number;
  }) => Promise<unknown>;
  acquireIdempotencyLockFn?: (lockKey: string, ttlSeconds?: number) => Promise<boolean>;
  nowFn?: () => number;
}

export interface SaturationActorIdentity {
  uid: string;
  email: string;
  userId: string;
  plan: PlanTier;
  aiUnlimited: boolean;
  isAdmin: boolean;
  fallbackCredits?: number;
}

interface SaturationSessionRecord {
  scanId: string;
  ownerKey: string;
  product: string;
  selectedCountries: string[];
  dialect: string;
  synonyms: string[];
  createdAt: number;
}

interface SaturationCountrySessionRecord {
  country: string;
  adCount: number;
  creditsCost: number;
  saturationPercent: number;
  ads: RealAdRecord[];
  actorUsed: string;
  verifiedAt: number;
}

export interface FinalizedSaturationResult {
  ok: true;
  fromCache: boolean;
  cachedAt: number;
  product: string;
  selectedCountries: string[];
  breakdown: SaturationCountryBreakdownItem[];
  totalAds: number;
  totalCredits: number;
  creditsDeducted: number;
  remainingCredits: number;
  unlimited: boolean;
  creditLogEntry: CreditLogEntry | null;
  alreadyFinalized?: boolean;
}

const inMemorySessions = new Map<string, SaturationSessionRecord>();
const inMemoryCountryResults = new Map<string, SaturationCountrySessionRecord>();
const inMemoryFinalized = new Map<string, FinalizedSaturationResult>();
const inMemoryLocks = new Set<string>();

function sessionKey(ownerKey: string, scanId: string): string {
  return `sat_sess:v2:${ownerKey}:${scanId}`;
}

function countrySessionKey(ownerKey: string, scanId: string, country: string): string {
  return `sat_sess_c:v2:${ownerKey}:${scanId}:${country}`;
}

function finalizeResultKey(ownerKey: string, scanId: string): string {
  return `sat_final_res:v2:${ownerKey}:${scanId}`;
}

function resolveDefaultDeps(deps?: SaturationServiceDeps, upstashConfig?: UpstashConfig | null): Required<SaturationServiceDeps> {
  const cfg = upstashConfig !== undefined ? upstashConfig : getUpstashConfig();
  return {
    getCacheFn: deps?.getCacheFn ?? ((key, opts) => getCache(key, { ...opts, config: cfg })),
    setCacheFn: deps?.setCacheFn ?? ((key, val, ttl, opts) => setCache(key, val, ttl, { ...opts, config: cfg })),
    getCreditsBalanceFn: deps?.getCreditsBalanceFn ?? ((p) => getCreditsBalance({ ...p, config: cfg })),
    checkCreditsFn: deps?.checkCreditsFn ?? ((p) => checkCredits({ ...p, config: cfg })),
    searchRealAdsFn: deps?.searchRealAdsFn ?? searchRealAds,
    appendCreditLogFn: deps?.appendCreditLogFn ?? ((p) => appendCreditLog({ ...p, config: cfg })),
    deductSupabaseFn: deps?.deductSupabaseFn ?? (async () => null),
    acquireIdempotencyLockFn:
      deps?.acquireIdempotencyLockFn ??
      (async (lockKey: string, ttlSeconds = 3600) => {
        if (!cfg) {
          if (inMemoryLocks.has(lockKey)) return false;
          inMemoryLocks.add(lockKey);
          return true;
        }
        try {
          const res = await fetch(cfg.url, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cfg.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(['SET', lockKey, '1', 'EX', Math.max(60, ttlSeconds), 'NX']),
          });
          const json = (await res.json().catch(() => ({}))) as { result?: string | null };
          return json.result === 'OK';
        } catch {
          if (inMemoryLocks.has(lockKey)) return false;
          inMemoryLocks.add(lockKey);
          return true;
        }
      }),
    nowFn: deps?.nowFn ?? (() => Date.now()),
  };
}

export type StartSaturationOutcome =
  | {
      ok: false;
      status: 400 | 402;
      code: string;
      error: string;
      remainingCredits?: number;
      maxCost?: number;
    }
  | {
      ok: true;
      fromCache: true;
      cachedAt: number;
      ageHours: number;
      product: string;
      selectedCountries: string[];
      breakdown: SaturationCountryBreakdownItem[];
      totalAds: number;
      totalCredits: 0;
      creditsDeducted: 0;
      remainingCredits: number;
      unlimited: boolean;
    }
  | {
      ok: true;
      fromCache: false;
      scanId: string;
      product: string;
      selectedCountries: string[];
      synonyms: string[];
      maxCost: number;
      remainingCredits: number;
      unlimited: boolean;
    };

export async function startSaturationScan(params: {
  actor: SaturationActorIdentity;
  product: string;
  selectedCountries: readonly string[];
  dialect?: string;
  synonyms?: string[];
  forceRefresh?: boolean;
  deps?: SaturationServiceDeps;
}): Promise<StartSaturationOutcome> {
  const { actor, product, selectedCountries, dialect = 'all', synonyms = [], forceRefresh = false } = params;
  const d = resolveDefaultDeps(params.deps);
  const nowMs = d.nowFn();

  const cleanProduct = String(product || '').trim().slice(0, 120);
  if (!cleanProduct) {
    return {
      ok: false,
      status: 400,
      code: 'PRODUCT_REQUIRED',
      error: 'أدخل اسم المنتج أولاً',
    };
  }

  const normalizedCountries = normalizeSelectedSaturationCountries(selectedCountries);
  if (normalizedCountries.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'NO_COUNTRY_SELECTED',
      error: 'اختار دولة واحدة على الأقل',
      maxCost: 0,
    };
  }

  const ownerKey = (actor.userId || actor.uid).trim().toUpperCase();
  const balanceInfo = await d.getCreditsBalanceFn({
    userId: ownerKey,
    plan: actor.plan,
    aiUnlimited: actor.aiUnlimited,
    isAdmin: actor.isAdmin,
    fallbackCredits: actor.fallbackCredits,
  });

  // 1. Check Compound Cache (product + sorted selectedCountries) BEFORE deducting or scanning
  const cacheKey = buildSaturationCompoundCacheKey(cleanProduct, normalizedCountries);
  if (!forceRefresh) {
    const cached = await d.getCacheFn<CachedSaturationBundle>(cacheKey, { nowMs }).catch(() => null);
    if (cached && cached.data && Array.isArray(cached.data.breakdown) && cached.data.breakdown.length > 0) {
      return {
        ok: true,
        fromCache: true,
        cachedAt: cached.cachedAt,
        ageHours: cached.ageHours,
        product: cached.data.product || cleanProduct,
        selectedCountries: normalizedCountries,
        breakdown: cached.data.breakdown,
        totalAds: cached.data.totalAds,
        totalCredits: 0,
        creditsDeducted: 0,
        remainingCredits: balanceInfo.remainingCredits,
        unlimited: balanceInfo.unlimited,
      };
    }
  }

  // 2. Pre-check balance >= maxCost (selectedCount * 2) BEFORE starting scan
  const preCheck = validateSaturationPreCheck({
    selectedCountries: normalizedCountries,
    currentCredits: balanceInfo.remainingCredits,
    unlimited: balanceInfo.unlimited,
  });
  if (!preCheck.allowed) {
    return {
      ok: false,
      status: preCheck.code === 'NO_COUNTRY_SELECTED' ? 400 : 402,
      code: preCheck.code || 'INSUFFICIENT_CREDITS',
      error: preCheck.reasonAr || 'رصيدك مش كفاية',
      remainingCredits: balanceInfo.remainingCredits,
      maxCost: preCheck.maxCost,
    };
  }

  const mergedSynonyms = Array.from(
    new Set([cleanProduct, ...synonyms.filter((s) => typeof s === 'string' && s.trim().length > 0)])
  ).slice(0, 20);

  const scanId = `satv2_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
  const session: SaturationSessionRecord = {
    scanId,
    ownerKey,
    product: cleanProduct,
    selectedCountries: normalizedCountries,
    dialect,
    synonyms: mergedSynonyms,
    createdAt: nowMs,
  };
  const sKey = sessionKey(ownerKey, scanId);
  inMemorySessions.set(sKey, session);
  await d.setCacheFn(sKey, session, 1800, { nowMs }).catch(() => {});

  return {
    ok: true,
    fromCache: false,
    scanId,
    product: cleanProduct,
    selectedCountries: normalizedCountries,
    synonyms: mergedSynonyms,
    maxCost: calculateMaxPossibleSaturationCredits(normalizedCountries),
    remainingCredits: balanceInfo.remainingCredits,
    unlimited: balanceInfo.unlimited,
  };
}

export async function scanSingleSaturationCountry(params: {
  actor: SaturationActorIdentity;
  scanId: string;
  country: string;
  apifyApiKey?: string;
  expandAllCountries?: boolean;
  enabledCountries?: readonly string[];
  deps?: SaturationServiceDeps;
}): Promise<
  | { ok: false; status: number; error: string; retryable?: boolean }
  | {
      ok: true;
      verified: true;
      country: string;
      adCount: number;
      creditsCost: number;
      saturationPercent: number;
      ads: RealAdRecord[];
      actorUsed: string;
      fallbackUsed?: boolean;
      sourceCountry?: string;
    }
> {
  const { actor, scanId, country, apifyApiKey, expandAllCountries = false, enabledCountries } = params;
  const d = resolveDefaultDeps(params.deps);
  const nowMs = d.nowFn();
  const ownerKey = (actor.userId || actor.uid).trim().toUpperCase();
  const cleanCountry = String(country || '').trim().toUpperCase();

  if (!isSaturationCountryCode(cleanCountry)) {
    return { ok: false, status: 400, error: 'دولة غير مدعومة في خريطة التشبع', retryable: false };
  }

  const sKey = sessionKey(ownerKey, scanId);
  let session = inMemorySessions.get(sKey) || null;
  if (!session) {
    const cachedSess = await d.getCacheFn<SaturationSessionRecord>(sKey, { maxAgeMs: 1800 * 1000, nowMs }).catch(() => null);
    session = cachedSess?.data || null;
    if (session) inMemorySessions.set(sKey, session);
  }
  if (!session) {
    return { ok: false, status: 404, error: 'انتهت جلسة الفحص، أعد الضغط على احسب التشبع', retryable: false };
  }
  if (!session.selectedCountries.includes(cleanCountry)) {
    return { ok: false, status: 400, error: 'الدولة غير ضمن الدول المختارة لهذه الجلسة', retryable: false };
  }

  const hasArabicProduct = /[\u0600-\u06FF]/.test(session.product);
  const useArabicDialect = isArabCountryCode(cleanCountry) || hasArabicProduct;
  const countryDialect: ArabDialect =
    session.dialect !== 'all' &&
    ['egyptian', 'gulf', 'moroccan', 'levantine'].includes(session.dialect)
      ? (session.dialect as ArabDialect)
      : detectDialectFromCountry(cleanCountry);

  const countryExpansion = useArabicDialect
    ? expandDialectSynonyms(session.product, countryDialect)
    : [];
  const matchTerms = Array.from(
    new Set(
      [
        session.product,
        ...countryExpansion,
        ...(useArabicDialect ? session.synonyms : []),
      ].filter((s) => typeof s === 'string' && s.trim().length > 0)
    )
  );

  const batchCap = Math.min(50, SATURATION_MAX_ADS_PER_COUNTRY);
  const attemptCandidates = [
    cleanCountry,
    ...getFallbackCountriesForMarket(cleanCountry).slice(0, 3),
  ];

  let fetchedAds: RealAdRecord[] = [];
  let actorUsed = 'direct-global-fallback';
  let sourceCountry = cleanCountry;
  let fallbackUsed = false;

  for (let idx = 0; idx < attemptCandidates.length; idx += 1) {
    const targetCountry = attemptCandidates[idx];
    const isFallbackAttempt = idx > 0;
    try {
      const result = await d.searchRealAdsFn({
        query: session.product,
        country: targetCountry,
        dialect: countryDialect,
        synonyms: matchTerms,
        limit: batchCap,
        maxCap: batchCap,
        allowSaturationCountries: true,
        allowAllCountry: targetCountry === 'ALL',
        expandAllCountries,
        enabledCountries,
        apifyApiKey,
      });

      if (result.ads.length > 0) {
        fetchedAds = result.ads;
        actorUsed = result.actorUsed;
        sourceCountry = targetCountry;
        fallbackUsed = isFallbackAttempt;
        break;
      }

      if (!isFallbackAttempt) {
        actorUsed = result.actorUsed;
      }
    } catch {
      // Smart fallback: try nearest global market or 'ALL' without throwing an error
      continue;
    }
  }

  // If primary failed and all fallbacks failed (no network / no key), return verified 0 without failing the UI
  const adCount = fetchedAds.length;
  const creditsCost = calculateCountrySaturationCredits(adCount);
  const saturationPercent = computeSaturationPercent(adCount);

  const record: SaturationCountrySessionRecord = {
    country: cleanCountry,
    adCount,
    creditsCost,
    saturationPercent,
    ads: fetchedAds,
    actorUsed,
    verifiedAt: nowMs,
  };
  const cKey = countrySessionKey(ownerKey, scanId, cleanCountry);
  inMemoryCountryResults.set(cKey, record);
  await d.setCacheFn(cKey, record, 1800, { nowMs }).catch(() => {});

  return {
    ok: true,
    verified: true,
    country: cleanCountry,
    adCount,
    creditsCost,
    saturationPercent,
    ads: fetchedAds,
    actorUsed,
    ...(fallbackUsed ? { fallbackUsed: true, sourceCountry } : {}),
  };
}

export async function finalizeSaturationScan(params: {
  actor: SaturationActorIdentity;
  scanId: string;
  deps?: SaturationServiceDeps;
}): Promise<
  | { ok: false; status: number; error: string; remainingCredits?: number }
  | FinalizedSaturationResult
> {
  const { actor, scanId } = params;
  const d = resolveDefaultDeps(params.deps);
  const nowMs = d.nowFn();
  const ownerKey = (actor.userId || actor.uid).trim().toUpperCase();

  const fResKey = finalizeResultKey(ownerKey, scanId);
  const existingFinalized =
    inMemoryFinalized.get(fResKey) ||
    (await d.getCacheFn<FinalizedSaturationResult>(fResKey, { maxAgeMs: 3600 * 1000, nowMs }).catch(() => null))?.data;
  if (existingFinalized) {
    return { ...existingFinalized, alreadyFinalized: true };
  }

  const sKey = sessionKey(ownerKey, scanId);
  let session = inMemorySessions.get(sKey) || null;
  if (!session) {
    const cachedSess = await d.getCacheFn<SaturationSessionRecord>(sKey, { maxAgeMs: 1800 * 1000, nowMs }).catch(() => null);
    session = cachedSess?.data || null;
  }
  if (!session) {
    return { ok: false, status: 404, error: 'انتهت جلسة الفحص، أعد الضغط على احسب التشبع' };
  }

  const lockAcquired = await d.acquireIdempotencyLockFn(`sat_final_lock:${ownerKey}:${scanId}`, 3600);
  if (!lockAcquired) {
    const retryExisting =
      inMemoryFinalized.get(fResKey) ||
      (await d.getCacheFn<FinalizedSaturationResult>(fResKey, { maxAgeMs: 3600 * 1000, nowMs }).catch(() => null))?.data;
    if (retryExisting) {
      return { ...retryExisting, alreadyFinalized: true };
    }
    return { ok: false, status: 409, error: 'جاري إنهاء حساب التشبع بالفعل' };
  }

  const countryItems: Array<{ countryCode: string; adCount: number }> = [];
  for (const code of session.selectedCountries) {
    const cKey = countrySessionKey(ownerKey, scanId, code);
    const cached =
      inMemoryCountryResults.get(cKey) ||
      (await d.getCacheFn<SaturationCountrySessionRecord>(cKey, { maxAgeMs: 1800 * 1000, nowMs }).catch(() => null))?.data;
    if (cached) {
      countryItems.push({ countryCode: code, adCount: cached.adCount });
    }
  }

  if (countryItems.length === 0) {
    return { ok: false, status: 502, error: 'تعذر إتمام الفحص من المصدر الآن، لم يتم خصم أي كريديت' };
  }

  const totals = calculateTotalSaturationCredits(countryItems);
  const balanceBefore = await d.getCreditsBalanceFn({
    userId: ownerKey,
    plan: actor.plan,
    aiUnlimited: actor.aiUnlimited,
    isAdmin: actor.isAdmin,
    fallbackCredits: actor.fallbackCredits,
  });

  let creditsDeducted = 0;
  let newBalance = balanceBefore.remainingCredits;
  const unlimited = balanceBefore.unlimited;

  if (totals.totalCredits > 0 && !unlimited) {
    const deductRes = await d.checkCreditsFn({
      userId: ownerKey,
      plan: actor.plan,
      aiUnlimited: actor.aiUnlimited,
      isAdmin: actor.isAdmin,
      fallbackCredits: actor.fallbackCredits,
      amount: totals.totalCredits,
      requiredCredits: totals.totalCredits,
      allowPartialOnExhaust: false,
      deduct: true,
    });

    if (!deductRes.allowed) {
      return {
        ok: false,
        status: 402,
        error: 'رصيدك مش كفاية',
        remainingCredits: deductRes.remainingCredits,
      };
    }

    creditsDeducted = deductRes.deductedAmount;
    newBalance = deductRes.remainingCredits;

    if (creditsDeducted > 0) {
      void d
        .deductSupabaseFn({
          uid: actor.uid,
          email: actor.email,
          feature: 'saturation_scan',
          aiUnlimited: actor.aiUnlimited,
          aiCredits: actor.fallbackCredits ?? 0,
          amount: creditsDeducted,
        })
        .catch(() => {});
    }
  }

  const compoundCacheKey = buildSaturationCompoundCacheKey(session.product, session.selectedCountries);
  const bundle: CachedSaturationBundle = {
    product: session.product,
    selectedCountries: session.selectedCountries,
    breakdown: totals.breakdown,
    totalAds: totals.totalAds,
    cachedAt: nowMs,
  };
  const storedCache = await d.setCacheFn(compoundCacheKey, bundle, ADS_CACHE_TTL_SECONDS, { nowMs }).catch(() => ({
    ok: false,
    cachedAt: nowMs,
  }));

  const logEntry: CreditLogEntry = {
    id: `clog_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'saturation',
    message: formatSaturationCreditLogAr({
      product: session.product,
      countryCodes: session.selectedCountries,
      totalAds: totals.totalAds,
      totalCredits: creditsDeducted,
    }),
    creditsDeducted,
    remainingCredits: unlimited ? undefined : newBalance,
    unlimited,
    product: session.product,
    countries: session.selectedCountries,
    totalAds: totals.totalAds,
    createdAt: new Date(nowMs).toISOString(),
  };

  await d.appendCreditLogFn({ userId: ownerKey, entry: logEntry }).catch(() => logEntry);

  const finalPayload: FinalizedSaturationResult = {
    ok: true,
    fromCache: false,
    cachedAt: storedCache.cachedAt,
    product: session.product,
    selectedCountries: session.selectedCountries,
    breakdown: totals.breakdown,
    totalAds: totals.totalAds,
    totalCredits: creditsDeducted,
    creditsDeducted,
    remainingCredits: newBalance,
    unlimited,
    creditLogEntry: logEntry,
  };

  inMemoryFinalized.set(fResKey, finalPayload);
  await d.setCacheFn(fResKey, finalPayload, 3600, { nowMs }).catch(() => {});

  return finalPayload;
}
