import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADS_CACHE_TTL_SECONDS,
  HEAVY_AI_CREDIT_COST,
  MAX_ADS_PER_SEARCH,
  PLAN_DEFAULT_CREDITS,
  STARTER_DAILY_PAID_SEARCH_LIMIT,
  buildAdsCacheKey,
  buildCreditsKey,
  calculateAiFeatureCreditCost,
  calculateSearchCreditCost,
  checkCredits,
  formatCacheAgeLabel,
  getCache,
  getDailyPaidSearchLimit,
  getDailyPaidSearchStatus,
  getUpstashConfig,
  recordDailyPaidSearch,
  runQueuedAdsSearch,
  setCache,
  setCreditsBalance,
  type UpstashConfig,
} from './upstash.ts';

function createMockUpstashFetch() {
  const store = new Map<string, string>();
  const ttls = new Map<string, number>();

  const mockFetch: typeof fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const cmd = JSON.parse(String(init?.body || '[]')) as Array<string | number>;
    const op = String(cmd[0]).toUpperCase();
    const key = String(cmd[1]);

    if (op === 'GET') {
      const val = store.has(key) ? store.get(key)! : null;
      return new Response(JSON.stringify({ result: val }), { status: 200 });
    }

    if (op === 'SET') {
      const val = String(cmd[2]);
      const flags = cmd.slice(3).map((x) => String(x).toUpperCase());
      const isNx = flags.includes('NX');
      const exIdx = flags.indexOf('EX');
      if (exIdx !== -1) {
        ttls.set(key, Number(cmd[3 + exIdx + 1]));
      }
      if (isNx && store.has(key)) {
        return new Response(JSON.stringify({ result: null }), { status: 200 });
      }
      store.set(key, val);
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }

    if (op === 'DECR') {
      const curr = Number(store.get(key) ?? 0);
      const next = curr - 1;
      store.set(key, String(next));
      return new Response(JSON.stringify({ result: next }), { status: 200 });
    }

    if (op === 'INCR') {
      const curr = Number(store.get(key) ?? 0);
      const next = curr + 1;
      store.set(key, String(next));
      return new Response(JSON.stringify({ result: next }), { status: 200 });
    }

    if (op === 'INCRBYFLOAT') {
      const curr = Number(store.get(key) ?? 0);
      const delta = Number(cmd[2] ?? 0);
      const next = Math.round((curr + delta) * 1000) / 1000;
      store.set(key, String(next));
      return new Response(JSON.stringify({ result: String(next) }), { status: 200 });
    }

    if (op === 'EXPIRE') {
      ttls.set(key, Number(cmd[2] ?? 0));
      return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    }

    if (op === 'DEL') {
      const deleted = store.delete(key) ? 1 : 0;
      return new Response(JSON.stringify({ result: deleted }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: `Unsupported cmd: ${op}` }), { status: 400 });
  }) as typeof fetch;

  return { mockFetch, store, ttls };
}

const TEST_CONFIG: UpstashConfig = {
  url: 'https://example-redis.upstash.io',
  token: 'test-token',
};

test('builds exact ads:<query>:<COUNTRY> and credits:<SOUQ-XXXX> keys', () => {
  assert.equal(buildAdsCacheKey('مكواة', 'eg'), 'ads:مكواة:EG');
  assert.equal(buildAdsCacheKey('  عباية   سوداء ', 'sa'), 'ads:عباية سوداء:SA');
  assert.equal(buildCreditsKey('souq-1005'), 'credits:SOUQ-1005');
});

test('reads Upstash env vars only from Environment Variables', () => {
  assert.equal(getUpstashConfig({}), null);
  assert.deepEqual(
    getUpstashConfig({
      UPSTASH_REDIS_REST_URL: 'https://my.upstash.io/',
      UPSTASH_REDIS_REST_TOKEN: 'secret-tok',
    }),
    { url: 'https://my.upstash.io', token: 'secret-tok' }
  );
});

test('caches ads for 6 hours (21600s) and rejects entries older than 6 hours', async () => {
  const { mockFetch, ttls } = createMockUpstashFetch();
  const key = buildAdsCacheKey('مكواة', 'EG');
  const start = 1_700_000_000_000;

  await setCache(key, { ads: [{ id: '1' }], source: 'apify' }, ADS_CACHE_TTL_SECONDS, {
    nowMs: start,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });

  assert.equal(ttls.get(key), 21600);

  const fresh = await getCache<{ ads: Array<{ id: string }>; source: string }>(key, {
    nowMs: start + 2 * 60 * 60 * 1000,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.ok(fresh);
  assert.equal(fresh.ageHours, 2);
  assert.equal(fresh.data.ads.length, 1);
  assert.equal(formatCacheAgeLabel(fresh.cachedAt, start + 2 * 60 * 60 * 1000, true), 'آخر تحديث: من 2 ساعة');

  const stale = await getCache(key, {
    nowMs: start + 6 * 60 * 60 * 1000 + 1000,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(stale, null);
});

test('coalesces 10 concurrent identical searches so Apify runs only once', async () => {
  const { mockFetch } = createMockUpstashFetch();
  const key = buildAdsCacheKey('مكواة', 'EG');
  let providerCalls = 0;

  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      runQueuedAdsSearch({
        cacheKey: key,
        config: TEST_CONFIG,
        fetchImpl: mockFetch,
        fetcher: async () => {
          providerCalls += 1;
          await new Promise((r) => setTimeout(r, 40));
          return { ads: [{ advertiser_name: 'متجر النور' }], source: 'apify' as const };
        },
      })
    )
  );

  assert.equal(providerCalls, 1);
  assert.equal(results.length, 10);
  for (const res of results) {
    assert.equal(res.data.ads[0].advertiser_name, 'متجر النور');
  }

  const cachedRes = await runQueuedAdsSearch({
    cacheKey: key,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
    fetcher: async () => {
      providerCalls += 1;
      return { ads: [], source: 'apify' as const };
    },
  });
  assert.equal(providerCalls, 1);
  assert.equal(cachedRes.fromCache, true);
});

test('fair credit cost formula: cache=0, 0ads/fail=0, 1-15=0.5, 16-30=1, heavy AI=2', () => {
  assert.equal(MAX_ADS_PER_SEARCH, 30);
  assert.equal(HEAVY_AI_CREDIT_COST, 2);
  assert.equal(STARTER_DAILY_PAID_SEARCH_LIMIT, 5);

  assert.equal(calculateSearchCreditCost(25, { fromCache: true }), 0);
  assert.equal(calculateSearchCreditCost(10, { staleFallback: true }), 0);
  assert.equal(calculateSearchCreditCost(10, { failed: true }), 0);
  assert.equal(calculateSearchCreditCost(0), 0);

  assert.equal(calculateSearchCreditCost(1), 0.5);
  assert.equal(calculateSearchCreditCost(10), 0.5);
  assert.equal(calculateSearchCreditCost(15), 0.5);

  assert.equal(calculateSearchCreditCost(16), 1);
  assert.equal(calculateSearchCreditCost(25), 1);
  assert.equal(calculateSearchCreditCost(30), 1);

  assert.equal(calculateAiFeatureCreditCost('ai_ad_studio'), 0.1);
  assert.equal(calculateAiFeatureCreditCost('trend_predictor'), 2);
  assert.equal(calculateAiFeatureCreditCost('other_tool'), 1);
});

test('checkCredits supports 10 consecutive 0.1 deductions from 10.0 to exactly 9.0', async () => {
  const { mockFetch } = createMockUpstashFetch();
  let balance = 10.0;
  for (let i = 0; i < 10; i += 1) {
    const res = await checkCredits({
      userId: 'SOUQ-DEC-1',
      plan: 'STARTER',
      fallbackCredits: 10.0,
      amount: 0.1,
      requiredCredits: 0.1,
      allowPartialOnExhaust: false,
      deduct: true,
      config: TEST_CONFIG,
      fetchImpl: mockFetch,
    });
    assert.equal(res.allowed, true);
    assert.equal(res.deductedAmount, 0.1);
    balance = res.remainingCredits;
  }
  assert.equal(balance, 9.0);
});

test('checkCredits initializes Starter=100/PRO=300/AGENCY=1000, supports 0.5/1/2 deductions, and blocks insufficient balance', async () => {
  assert.equal(PLAN_DEFAULT_CREDITS.STARTER, 100);
  assert.equal(PLAN_DEFAULT_CREDITS.PRO, 300);
  assert.equal(PLAN_DEFAULT_CREDITS.AGENCY, 1000);

  const { mockFetch } = createMockUpstashFetch();

  // Starter initializes to 100 -> deduct 0.5 -> 99.5
  const first = await checkCredits({
    userId: 'SOUQ-1001',
    plan: 'STARTER',
    amount: 0.5,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(first.allowed, true);
  assert.equal(first.key, 'credits:SOUQ-1001');
  assert.equal(first.deductedAmount, 0.5);
  assert.equal(first.remainingCredits, 99.5);

  // Next deduction 1 -> 98.5
  const second = await checkCredits({
    userId: 'SOUQ-1001',
    plan: 'STARTER',
    amount: 1,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(second.allowed, true);
  assert.equal(second.deductedAmount, 1);
  assert.equal(second.remainingCredits, 98.5);

  // Heavy AI deduction 2 -> 96.5
  const heavy = await checkCredits({
    userId: 'SOUQ-1001',
    plan: 'STARTER',
    amount: 2,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(heavy.allowed, true);
  assert.equal(heavy.deductedAmount, 2);
  assert.equal(heavy.remainingCredits, 96.5);

  // Pre-check requiring 2 credits fails when balance is 0.5
  await setCreditsBalance({
    userId: 'SOUQ-1003',
    credits: 0.5,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  const lowBalanceForHeavyAi = await checkCredits({
    userId: 'SOUQ-1003',
    plan: 'PRO',
    deduct: false,
    requiredCredits: 2,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(lowBalanceForHeavyAi.allowed, false);
  assert.equal(lowBalanceForHeavyAi.remainingCredits, 0.5);

  // Zero balance user is stopped immediately
  const zeroUser = await checkCredits({
    userId: 'SOUQ-1002',
    plan: 'PRO',
    fallbackCredits: 0,
    amount: 0.5,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(zeroUser.allowed, false);
  assert.equal(zeroUser.remainingCredits, 0);
  assert.equal(zeroUser.error, 'رصيدك خلص، جدد باقتك عبر واتساب');
});

test('STARTER enforces 5 paid searches/day limit while PRO and AGENCY have no daily limit', async () => {
  const { mockFetch } = createMockUpstashFetch();
  const nowMs = Date.parse('2026-12-09T10:00:00.000Z');

  assert.equal(getDailyPaidSearchLimit('STARTER'), 5);
  assert.equal(getDailyPaidSearchLimit('PRO'), null);
  assert.equal(getDailyPaidSearchLimit('AGENCY'), null);
  assert.equal(getDailyPaidSearchLimit('STARTER', { isAdmin: true }), null);

  for (let i = 1; i <= 5; i++) {
    const before = await getDailyPaidSearchStatus({
      userId: 'SOUQ-2001',
      plan: 'STARTER',
      nowMs,
      config: TEST_CONFIG,
      fetchImpl: mockFetch,
    });
    assert.equal(before.allowed, true);
    assert.equal(before.used, i - 1);

    const rec = await recordDailyPaidSearch({
      userId: 'SOUQ-2001',
      plan: 'STARTER',
      nowMs,
      config: TEST_CONFIG,
      fetchImpl: mockFetch,
    });
    assert.equal(rec.used, i);
    assert.equal(rec.remaining, 5 - i);
  }

  const sixthBlocked = await getDailyPaidSearchStatus({
    userId: 'SOUQ-2001',
    plan: 'STARTER',
    nowMs,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(sixthBlocked.allowed, false);
  assert.equal(sixthBlocked.used, 5);
  assert.equal(sixthBlocked.remaining, 0);

  const proUnlimitedDaily = await getDailyPaidSearchStatus({
    userId: 'SOUQ-2002',
    plan: 'PRO',
    nowMs,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
  });
  assert.equal(proUnlimitedDaily.allowed, true);
  assert.equal(proUnlimitedDaily.limit, null);
});

test('returns preserved stale ads instead of failing when live Apify refresh fails after 6h expiry', async () => {
  const { mockFetch, store } = createMockUpstashFetch();
  const key = buildAdsCacheKey('عطر', 'EG');

  const initial = await runQueuedAdsSearch({
    cacheKey: key,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
    shouldCache: (v) => v.ads.length > 0,
    fetcher: async () => ({ ads: [{ id: 'old-real-ad' }], source: 'apify' as const }),
  });
  assert.equal(initial.staleFallback, false);

  store.delete(key);

  const fallback = await runQueuedAdsSearch<{ ads: Array<{ id: string }>; source: 'apify' }>({
    cacheKey: key,
    config: TEST_CONFIG,
    fetchImpl: mockFetch,
    shouldCache: (v) => v.ads.length > 0,
    fetcher: async () => {
      throw new Error('Apify actor stopped');
    },
  });

  assert.equal(fallback.staleFallback, true);
  assert.equal(fallback.fromCache, true);
  assert.equal(fallback.data.ads[0].id, 'old-real-ad');
});
