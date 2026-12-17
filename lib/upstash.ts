export const ADS_CACHE_TTL_SECONDS = 6 * 60 * 60; // 6 hours
export const ADS_CACHE_TTL_MS = ADS_CACHE_TTL_SECONDS * 1000;

export const ADS_BATCH_SIZE = 50 as const;
export const ADS_PER_CREDIT = 50 as const;
export const MIN_SEARCH_CREDIT_COST = 0.02 as const;
export const MAX_ADS_PER_SEARCH = 5000; // Unlimited paginated ads (50 per batch)
export const STARTER_DAILY_PAID_SEARCH_LIMIT = 5;
export const AD_STUDIO_CREDIT_COST = 0.1;
export const HEAVY_AI_CREDIT_COST = 2;

export const HEAVY_AI_FEATURES = new Set<string>(['trend_predictor']);

export type PlanTier = 'NONE' | 'STARTER' | 'PRO' | 'AGENCY';

export const PLAN_DEFAULT_CREDITS: Record<PlanTier, number> = {
  NONE: 0,
  STARTER: 100,
  PRO: 300,
  AGENCY: 1000,
};

export function roundCredits(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

export function calculateSearchCreditCost(
  adsCount: number,
  options?: { fromCache?: boolean; staleFallback?: boolean; failed?: boolean }
): number {
  if (options?.fromCache || options?.staleFallback || options?.failed) {
    return 0;
  }
  if (!Number.isFinite(adsCount) || adsCount <= 0) {
    return 0;
  }
  const wholeAds = Math.floor(adsCount);
  if (wholeAds <= 0) return 0;
  return Math.max(MIN_SEARCH_CREDIT_COST, roundCredits(wholeAds / ADS_PER_CREDIT));
}

export function calculateAiFeatureCreditCost(feature: string): number {
  const normalized = String(feature || '').trim();
  if (normalized === 'ai_ad_studio') {
    return AD_STUDIO_CREDIT_COST;
  }
  return HEAVY_AI_FEATURES.has(normalized) ? HEAVY_AI_CREDIT_COST : 1;
}

export function getDailyPaidSearchLimit(
  plan: PlanTier,
  options?: { isAdmin?: boolean; aiUnlimited?: boolean }
): number | null {
  if (options?.isAdmin || options?.aiUnlimited) {
    return null;
  }
  return plan === 'STARTER' ? STARTER_DAILY_PAID_SEARCH_LIMIT : null;
}

export interface UpstashConfig {
  url: string;
  token: string;
}

export interface CacheEnvelope<T> {
  value: T;
  cachedAt: number;
}

export interface GetCacheResult<T> {
  data: T;
  cachedAt: number;
  ageHours: number;
}

export interface CheckCreditsParams {
  userId?: string | null;
  plan?: PlanTier;
  aiUnlimited?: boolean;
  isAdmin?: boolean;
  fallbackCredits?: number;
  amount?: number;
  requiredCredits?: number;
  allowPartialOnExhaust?: boolean;
  deduct?: boolean;
  config?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}

export interface CheckCreditsResult {
  allowed: boolean;
  key: string;
  remainingCredits: number;
  deductedAmount: number;
  unlimited: boolean;
  backend: 'upstash' | 'fallback';
  error?: string;
}

export interface DailyPaidSearchStatus {
  allowed: boolean;
  limit: number | null;
  used: number;
  remaining: number | null;
  key: string;
}

export function getUpstashConfig(env: NodeJS.ProcessEnv = process.env): UpstashConfig | null {
  const url = env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '');
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

export function buildAdsCacheKey(query: string, country: string): string {
  const cleanQuery = query.trim().replace(/\s+/g, ' ');
  const cleanCountry = country.trim().toUpperCase();
  return `ads:${cleanQuery}:${cleanCountry}`;
}

export function buildCreditsKey(userId: string): string {
  return `credits:${userId.trim().toUpperCase()}`;
}

export function buildDailyPaidSearchKey(userId: string, nowMs = Date.now()): string {
  const dayStr = new Date(nowMs).toISOString().slice(0, 10);
  return `daily_paid_search:${userId.trim().toUpperCase()}:${dayStr}`;
}

export function formatCacheAgeLabel(cachedAt: number, nowMs = Date.now(), isRtl = true): string {
  const diffMs = Math.max(0, nowMs - cachedAt);
  const hours = Math.floor(diffMs / (60 * 60 * 1000));
  return isRtl ? `آخر تحديث: من ${hours} ساعة` : `Last updated: ${hours}h ago`;
}

async function runRedisCommand<T = unknown>(
  command: Array<string | number>,
  config: UpstashConfig,
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  const res = await fetchImpl(config.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`UPSTASH_HTTP_${res.status}:${errText.slice(0, 120)}`);
  }

  const json = (await res.json()) as { result?: T; error?: string };
  if (json.error) {
    throw new Error(`UPSTASH_CMD_ERROR:${json.error}`);
  }
  return json.result as T;
}

export async function getCache<T>(
  key: string,
  options?: {
    maxAgeMs?: number;
    nowMs?: number;
    config?: UpstashConfig | null;
    fetchImpl?: typeof fetch;
  }
): Promise<GetCacheResult<T> | null> {
  const config = options?.config !== undefined ? options.config : getUpstashConfig();
  if (!config) return null;

  const raw = await runRedisCommand<string | null>(['GET', key], config, options?.fetchImpl);
  if (!raw || typeof raw !== 'string') return null;

  try {
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.cachedAt !== 'number' || !('value' in parsed)) {
      return null;
    }
    const nowMs = options?.nowMs ?? Date.now();
    const maxAgeMs = options?.maxAgeMs ?? ADS_CACHE_TTL_MS;
    const ageMs = Math.max(0, nowMs - parsed.cachedAt);
    if (ageMs >= maxAgeMs) {
      return null;
    }
    return {
      data: parsed.value,
      cachedAt: parsed.cachedAt,
      ageHours: Math.floor(ageMs / (60 * 60 * 1000)),
    };
  } catch {
    return null;
  }
}

export async function setCache<T>(
  key: string,
  value: T,
  ttlSeconds = ADS_CACHE_TTL_SECONDS,
  options?: {
    nowMs?: number;
    config?: UpstashConfig | null;
    fetchImpl?: typeof fetch;
  }
): Promise<{ ok: boolean; cachedAt: number }> {
  const cachedAt = options?.nowMs ?? Date.now();
  const config = options?.config !== undefined ? options.config : getUpstashConfig();
  if (!config) {
    return { ok: false, cachedAt };
  }

  const envelope: CacheEnvelope<T> = {
    value,
    cachedAt,
  };

  await runRedisCommand(
    ['SET', key, JSON.stringify(envelope), 'EX', Math.max(1, Math.floor(ttlSeconds))],
    config,
    options?.fetchImpl
  );

  return { ok: true, cachedAt };
}

export async function setCreditsBalance(params: {
  userId: string;
  credits: number;
  config?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; key: string; remainingCredits: number }> {
  const cleanUserId = (params.userId || '').trim().toUpperCase();
  const key = cleanUserId ? buildCreditsKey(cleanUserId) : 'credits:UNKNOWN';
  const normalized = roundCredits(Math.max(0, Number(params.credits) || 0));
  const config = params.config !== undefined ? params.config : getUpstashConfig();
  if (!config || !cleanUserId) {
    return { ok: false, key, remainingCredits: normalized };
  }
  await runRedisCommand(['SET', key, normalized], config, params.fetchImpl ?? fetch);
  return { ok: true, key, remainingCredits: normalized };
}

export async function getCreditsBalance(params: {
  userId?: string | null;
  plan?: PlanTier;
  aiUnlimited?: boolean;
  isAdmin?: boolean;
  fallbackCredits?: number;
  config?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<{
  key: string;
  remainingCredits: number;
  unlimited: boolean;
  backend: 'upstash' | 'fallback';
}> {
  const {
    userId,
    plan = 'NONE',
    aiUnlimited = false,
    isAdmin = false,
    fallbackCredits,
    fetchImpl = fetch,
  } = params;

  const cleanUserId = (userId || '').trim().toUpperCase();
  const key = cleanUserId ? buildCreditsKey(cleanUserId) : 'credits:UNKNOWN';

  if (isAdmin || aiUnlimited) {
    return {
      key,
      remainingCredits: 999999,
      unlimited: true,
      backend: 'upstash',
    };
  }

  const seedCredits =
    typeof fallbackCredits === 'number' && Number.isFinite(fallbackCredits)
      ? roundCredits(Math.max(0, fallbackCredits))
      : PLAN_DEFAULT_CREDITS[plan] ?? 0;

  const config = params.config !== undefined ? params.config : getUpstashConfig();
  if (!config || !cleanUserId) {
    return {
      key,
      remainingCredits: seedCredits,
      unlimited: false,
      backend: 'fallback',
    };
  }

  let currentRaw = await runRedisCommand<string | number | null>(['GET', key], config, fetchImpl);
  if (currentRaw === null || currentRaw === undefined) {
    await runRedisCommand(['SET', key, seedCredits, 'NX'], config, fetchImpl);
    currentRaw = await runRedisCommand<string | number | null>(['GET', key], config, fetchImpl);
  }
  const currentBalance = roundCredits(Math.max(0, Number(currentRaw ?? seedCredits) || 0));
  return {
    key,
    remainingCredits: currentBalance,
    unlimited: false,
    backend: 'upstash',
  };
}

export interface CreditLogEntry {
  id: string;
  type: 'saturation' | 'search' | 'ai';
  message: string;
  creditsDeducted: number;
  remainingCredits?: number;
  unlimited?: boolean;
  product?: string;
  countries?: string[];
  totalAds?: number;
  createdAt: string;
}

const inMemoryCreditLogs = new Map<string, CreditLogEntry[]>();

export function buildCreditLogsKey(userId: string): string {
  return `credit_logs:${userId.trim().toUpperCase()}`;
}

export async function appendCreditLog(params: {
  userId?: string | null;
  entry: CreditLogEntry;
  config?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<CreditLogEntry> {
  const cleanUserId = (params.userId || '').trim().toUpperCase();
  if (!cleanUserId) return params.entry;
  const key = buildCreditLogsKey(cleanUserId);
  const config = params.config !== undefined ? params.config : getUpstashConfig();
  if (!config) {
    const prev = inMemoryCreditLogs.get(key) || [];
    inMemoryCreditLogs.set(key, [params.entry, ...prev].slice(0, 100));
    return params.entry;
  }
  try {
    await runRedisCommand(['LPUSH', key, JSON.stringify(params.entry)], config, params.fetchImpl ?? fetch);
    await runRedisCommand(['LTRIM', key, 0, 99], config, params.fetchImpl ?? fetch);
    await runRedisCommand(['EXPIRE', key, 90 * 24 * 60 * 60], config, params.fetchImpl ?? fetch).catch(() => {});
  } catch {
    const prev = inMemoryCreditLogs.get(key) || [];
    inMemoryCreditLogs.set(key, [params.entry, ...prev].slice(0, 100));
  }
  return params.entry;
}

export async function getCreditLogs(params: {
  userId?: string | null;
  limit?: number;
  config?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<CreditLogEntry[]> {
  const cleanUserId = (params.userId || '').trim().toUpperCase();
  if (!cleanUserId) return [];
  const key = buildCreditLogsKey(cleanUserId);
  const safeLimit = Math.min(100, Math.max(1, Math.floor(params.limit ?? 30)));
  const config = params.config !== undefined ? params.config : getUpstashConfig();
  if (!config) {
    return (inMemoryCreditLogs.get(key) || []).slice(0, safeLimit);
  }
  try {
    const rawList = await runRedisCommand<string[] | null>(
      ['LRANGE', key, 0, safeLimit - 1],
      config,
      params.fetchImpl ?? fetch
    );
    if (!Array.isArray(rawList)) return [];
    const parsed: CreditLogEntry[] = [];
    for (const raw of rawList) {
      if (typeof raw !== 'string') continue;
      try {
        const obj = JSON.parse(raw) as CreditLogEntry;
        if (obj && typeof obj.message === 'string') {
          parsed.push(obj);
        }
      } catch {
        // skip malformed log line
      }
    }
    return parsed;
  } catch {
    return (inMemoryCreditLogs.get(key) || []).slice(0, safeLimit);
  }
}

export async function checkCredits(params: CheckCreditsParams): Promise<CheckCreditsResult> {
  const {
    userId,
    plan = 'NONE',
    aiUnlimited = false,
    isAdmin = false,
    fallbackCredits,
    amount = 1,
    requiredCredits,
    allowPartialOnExhaust = false,
    deduct = true,
    fetchImpl = fetch,
  } = params;

  const cleanUserId = (userId || '').trim().toUpperCase();
  const key = cleanUserId ? buildCreditsKey(cleanUserId) : 'credits:UNKNOWN';

  if (isAdmin || aiUnlimited) {
    return {
      allowed: true,
      key,
      remainingCredits: 999999,
      deductedAmount: 0,
      unlimited: true,
      backend: 'upstash',
    };
  }

  const deductAmount = roundCredits(
    typeof amount === 'number' && Number.isFinite(amount) ? Math.max(0, amount) : 1
  );
  const minNeeded = roundCredits(
    typeof requiredCredits === 'number' && Number.isFinite(requiredCredits)
      ? Math.max(0, requiredCredits)
      : deduct
        ? deductAmount
        : MIN_SEARCH_CREDIT_COST
  );

  const seedCredits =
    typeof fallbackCredits === 'number' && Number.isFinite(fallbackCredits)
      ? roundCredits(Math.max(0, fallbackCredits))
      : PLAN_DEFAULT_CREDITS[plan] ?? 0;

  const config = params.config !== undefined ? params.config : getUpstashConfig();
  if (!config || !cleanUserId) {
    if (seedCredits <= 0 || (!allowPartialOnExhaust && seedCredits < minNeeded)) {
      return {
        allowed: false,
        key,
        remainingCredits: seedCredits,
        deductedAmount: 0,
        unlimited: false,
        backend: 'fallback',
        error: 'رصيدك خلص، جدد باقتك عبر واتساب',
      };
    }
    if (!deduct || deductAmount <= 0) {
      return {
        allowed: true,
        key,
        remainingCredits: seedCredits,
        deductedAmount: 0,
        unlimited: false,
        backend: 'fallback',
      };
    }
    const remaining = roundCredits(Math.max(0, seedCredits - deductAmount));
    return {
      allowed: true,
      key,
      remainingCredits: remaining,
      deductedAmount: roundCredits(seedCredits - remaining),
      unlimited: false,
      backend: 'fallback',
    };
  }

  let currentRaw = await runRedisCommand<string | number | null>(['GET', key], config, fetchImpl);
  if (currentRaw === null || currentRaw === undefined) {
    await runRedisCommand(['SET', key, seedCredits, 'NX'], config, fetchImpl);
    currentRaw = await runRedisCommand<string | number | null>(['GET', key], config, fetchImpl);
  }

  const currentBalance = roundCredits(Number(currentRaw ?? seedCredits) || 0);

  if (!deduct || deductAmount <= 0) {
    if (currentBalance <= 0 || currentBalance < minNeeded) {
      return {
        allowed: false,
        key,
        remainingCredits: currentBalance,
        deductedAmount: 0,
        unlimited: false,
        backend: 'upstash',
        error: 'رصيدك خلص، جدد باقتك عبر واتساب',
      };
    }
    return {
      allowed: true,
      key,
      remainingCredits: currentBalance,
      deductedAmount: 0,
      unlimited: false,
      backend: 'upstash',
    };
  }

  if (currentBalance <= 0 || (!allowPartialOnExhaust && currentBalance < deductAmount)) {
    return {
      allowed: false,
      key,
      remainingCredits: currentBalance,
      deductedAmount: 0,
      unlimited: false,
      backend: 'upstash',
      error: 'رصيدك خلص، جدد باقتك عبر واتساب',
    };
  }

  const afterRaw = Number(
    await runRedisCommand<string | number>(['INCRBYFLOAT', key, -deductAmount], config, fetchImpl)
  );

  let nextBalance = roundCredits(afterRaw);
  if (!Number.isFinite(afterRaw) || afterRaw < 0) {
    await runRedisCommand(['SET', key, 0], config, fetchImpl);
    nextBalance = 0;
  }

  return {
    allowed: true,
    key,
    remainingCredits: nextBalance,
    deductedAmount: roundCredits(Math.max(0, currentBalance - nextBalance)),
    unlimited: false,
    backend: 'upstash',
  };
}

const inMemoryDailySearches = new Map<string, number>();

export async function getDailyPaidSearchStatus(params: {
  userId?: string | null;
  plan?: PlanTier;
  isAdmin?: boolean;
  aiUnlimited?: boolean;
  nowMs?: number;
  config?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<DailyPaidSearchStatus> {
  const {
    userId,
    plan = 'NONE',
    isAdmin = false,
    aiUnlimited = false,
    nowMs = Date.now(),
    fetchImpl = fetch,
  } = params;

  const cleanUserId = (userId || '').trim().toUpperCase();
  const key = cleanUserId ? buildDailyPaidSearchKey(cleanUserId, nowMs) : 'daily_paid_search:UNKNOWN';
  const limit = getDailyPaidSearchLimit(plan, { isAdmin, aiUnlimited });

  if (limit === null || !cleanUserId) {
    return {
      allowed: true,
      limit,
      used: 0,
      remaining: limit,
      key,
    };
  }

  const config = params.config !== undefined ? params.config : getUpstashConfig();
  let used = 0;
  if (!config) {
    used = inMemoryDailySearches.get(key) || 0;
  } else {
    const raw = await runRedisCommand<string | number | null>(['GET', key], config, fetchImpl);
    used = Math.max(0, Math.floor(Number(raw ?? 0) || 0));
  }

  const remaining = Math.max(0, limit - used);
  return {
    allowed: used < limit,
    limit,
    used,
    remaining,
    key,
  };
}

export async function recordDailyPaidSearch(params: {
  userId?: string | null;
  plan?: PlanTier;
  isAdmin?: boolean;
  aiUnlimited?: boolean;
  nowMs?: number;
  config?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}): Promise<DailyPaidSearchStatus> {
  const {
    userId,
    plan = 'NONE',
    isAdmin = false,
    aiUnlimited = false,
    nowMs = Date.now(),
    fetchImpl = fetch,
  } = params;

  const cleanUserId = (userId || '').trim().toUpperCase();
  const key = cleanUserId ? buildDailyPaidSearchKey(cleanUserId, nowMs) : 'daily_paid_search:UNKNOWN';
  const limit = getDailyPaidSearchLimit(plan, { isAdmin, aiUnlimited });

  if (limit === null || !cleanUserId) {
    return {
      allowed: true,
      limit,
      used: 0,
      remaining: limit,
      key,
    };
  }

  const config = params.config !== undefined ? params.config : getUpstashConfig();
  let nextUsed = 0;
  if (!config) {
    nextUsed = (inMemoryDailySearches.get(key) || 0) + 1;
    inMemoryDailySearches.set(key, nextUsed);
  } else {
    nextUsed = Math.max(0, Math.floor(Number(await runRedisCommand<number>(['INCR', key], config, fetchImpl)) || 0));
    await runRedisCommand(['EXPIRE', key, 48 * 60 * 60], config, fetchImpl).catch(() => {});
  }

  const remaining = Math.max(0, limit - nextUsed);
  return {
    allowed: nextUsed <= limit,
    limit,
    used: nextUsed,
    remaining,
    key,
  };
}

export const STALE_ADS_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days backup archive
const inMemoryStaleCache = new Map<string, CacheEnvelope<unknown>>();

export function buildStaleAdsCacheKey(cacheKey: string): string {
  return `stale:${cacheKey}`;
}

async function persistStaleSnapshot<T>(
  cacheKey: string,
  value: T,
  cachedAt: number,
  config: UpstashConfig | null,
  fetchImpl: typeof fetch
): Promise<void> {
  const envelope: CacheEnvelope<T> = { value, cachedAt };
  inMemoryStaleCache.set(cacheKey, envelope as CacheEnvelope<unknown>);
  if (!config) return;
  await runRedisCommand(
    ['SET', buildStaleAdsCacheKey(cacheKey), JSON.stringify(envelope), 'EX', STALE_ADS_TTL_SECONDS],
    config,
    fetchImpl
  ).catch(() => {});
}

async function readStaleSnapshot<T>(
  cacheKey: string,
  config: UpstashConfig | null,
  fetchImpl: typeof fetch
): Promise<{ data: T; cachedAt: number } | null> {
  if (config) {
    try {
      const raw = await runRedisCommand<string | null>(
        ['GET', buildStaleAdsCacheKey(cacheKey)],
        config,
        fetchImpl
      );
      if (raw && typeof raw === 'string') {
        const parsed = JSON.parse(raw) as CacheEnvelope<T>;
        if (parsed && typeof parsed.cachedAt === 'number' && 'value' in parsed) {
          return { data: parsed.value, cachedAt: parsed.cachedAt };
        }
      }
    } catch {
      // Fall back to in-memory stale snapshot if Redis read fails
    }
  }
  const mem = inMemoryStaleCache.get(cacheKey) as CacheEnvelope<T> | undefined;
  if (mem && typeof mem.cachedAt === 'number' && 'value' in mem) {
    return { data: mem.value, cachedAt: mem.cachedAt };
  }
  return null;
}

const inFlightSearches = new Map<string, Promise<unknown>>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runQueuedAdsSearch<T>(params: {
  cacheKey: string;
  ttlSeconds?: number;
  fetcher: () => Promise<T>;
  shouldCache?: (value: T) => boolean;
  config?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
  pollIntervalMs?: number;
  maxWaitMs?: number;
}): Promise<{ data: T; cachedAt: number; fromCache: boolean; staleFallback?: boolean }> {
  const {
    cacheKey,
    ttlSeconds = ADS_CACHE_TTL_SECONDS,
    fetcher,
    shouldCache = () => true,
    fetchImpl = fetch,
    pollIntervalMs = 300,
    maxWaitMs = 25000,
  } = params;
  const config = params.config !== undefined ? params.config : getUpstashConfig();

  // 1. Fast cache check
  const cached = await getCache<T>(cacheKey, { config, fetchImpl });
  if (cached) {
    return { data: cached.data, cachedAt: cached.cachedAt, fromCache: true, staleFallback: false };
  }

  // 2. Single-flight in-process queue: 10 concurrent users on this server share 1 promise
  const existingFlight = inFlightSearches.get(cacheKey) as
    | Promise<{ data: T; cachedAt: number; fromCache: boolean; staleFallback?: boolean }>
    | undefined;
  if (existingFlight) {
    return await existingFlight;
  }

  const leaderPromise = (async (): Promise<{
    data: T;
    cachedAt: number;
    fromCache: boolean;
    staleFallback?: boolean;
  }> => {
    const executeWithStaleFallback = async (): Promise<{
      data: T;
      cachedAt: number;
      fromCache: boolean;
      staleFallback?: boolean;
    }> => {
      try {
        const fresh = await fetcher();
        if (shouldCache(fresh)) {
          const nowTs = Date.now();
          if (config) {
            const stored = await setCache(cacheKey, fresh, ttlSeconds, { config, fetchImpl, nowMs: nowTs });
            await persistStaleSnapshot(cacheKey, fresh, stored.cachedAt, config, fetchImpl);
            return { data: fresh, cachedAt: stored.cachedAt, fromCache: false, staleFallback: false };
          }
          await persistStaleSnapshot(cacheKey, fresh, nowTs, null, fetchImpl);
          return { data: fresh, cachedAt: nowTs, fromCache: false, staleFallback: false };
        }
        const staleWhenEmpty = await readStaleSnapshot<T>(cacheKey, config, fetchImpl);
        if (staleWhenEmpty && shouldCache(staleWhenEmpty.data)) {
          return {
            data: staleWhenEmpty.data,
            cachedAt: staleWhenEmpty.cachedAt,
            fromCache: true,
            staleFallback: true,
          };
        }
        return { data: fresh, cachedAt: Date.now(), fromCache: false, staleFallback: false };
      } catch (err) {
        const staleOnError = await readStaleSnapshot<T>(cacheKey, config, fetchImpl);
        if (staleOnError && shouldCache(staleOnError.data)) {
          return {
            data: staleOnError.data,
            cachedAt: staleOnError.cachedAt,
            fromCache: true,
            staleFallback: true,
          };
        }
        throw err;
      }
    };

    if (config) {
      const lockKey = `lock:${cacheKey}`;
      const acquired = await runRedisCommand<string | null>(
        ['SET', lockKey, '1', 'NX', 'EX', 30],
        config,
        fetchImpl
      ).catch(() => 'OK');

      if (acquired !== 'OK') {
        // Another worker holds the lock — wait for it to populate Upstash cache
        const deadline = Date.now() + maxWaitMs;
        while (Date.now() < deadline) {
          await sleep(pollIntervalMs);
          const ready = await getCache<T>(cacheKey, { config, fetchImpl });
          if (ready) {
            return { data: ready.data, cachedAt: ready.cachedAt, fromCache: true, staleFallback: false };
          }
        }
      }

      try {
        // Double check cache right before hitting Apify
        const doubleCheck = await getCache<T>(cacheKey, { config, fetchImpl });
        if (doubleCheck) {
          return { data: doubleCheck.data, cachedAt: doubleCheck.cachedAt, fromCache: true, staleFallback: false };
        }

        return await executeWithStaleFallback();
      } finally {
        await runRedisCommand(['DEL', lockKey], config, fetchImpl).catch(() => {});
      }
    }

    return await executeWithStaleFallback();
  })();

  inFlightSearches.set(cacheKey, leaderPromise);
  try {
    return await leaderPromise;
  } finally {
    inFlightSearches.delete(cacheKey);
  }
}
