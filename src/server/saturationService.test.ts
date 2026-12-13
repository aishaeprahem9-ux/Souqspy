import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADS_CACHE_TTL_SECONDS,
  appendCreditLog,
  checkCredits,
  getCache,
  getCreditLogs,
  getCreditsBalance,
  setCache,
  setCreditsBalance,
  type UpstashConfig,
} from '../../lib/upstash';
import {
  finalizeSaturationScan,
  scanSingleSaturationCountry,
  startSaturationScan,
  type SaturationActorIdentity,
  type SaturationServiceDeps,
} from './saturationService';
import type { RealAdRecord } from './adsProvider';

function createMockUpstashFetch() {
  const store = new Map<string, string>();
  const lists = new Map<string, string[]>();

  const mockFetch: typeof fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const cmd = JSON.parse(String(init?.body || '[]')) as Array<string | number>;
    const op = String(cmd[0]).toUpperCase();
    const key = String(cmd[1]);

    if (op === 'GET') {
      return new Response(JSON.stringify({ result: store.has(key) ? store.get(key)! : null }), { status: 200 });
    }
    if (op === 'SET') {
      const val = String(cmd[2]);
      const flags = cmd.slice(3).map((x) => String(x).toUpperCase());
      if (flags.includes('NX') && store.has(key)) {
        return new Response(JSON.stringify({ result: null }), { status: 200 });
      }
      store.set(key, val);
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (op === 'INCRBYFLOAT') {
      const curr = Number(store.get(key) ?? 0);
      const delta = Number(cmd[2] ?? 0);
      const next = Math.round((curr + delta) * 1000) / 1000;
      store.set(key, String(next));
      return new Response(JSON.stringify({ result: String(next) }), { status: 200 });
    }
    if (op === 'LPUSH') {
      const val = String(cmd[2]);
      const prev = lists.get(key) || [];
      lists.set(key, [val, ...prev]);
      return new Response(JSON.stringify({ result: prev.length + 1 }), { status: 200 });
    }
    if (op === 'LTRIM') {
      const start = Number(cmd[2]);
      const stop = Number(cmd[3]);
      const prev = lists.get(key) || [];
      lists.set(key, prev.slice(start, stop + 1));
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (op === 'LRANGE') {
      const start = Number(cmd[2]);
      const stop = Number(cmd[3]);
      const prev = lists.get(key) || [];
      return new Response(JSON.stringify({ result: prev.slice(start, stop + 1) }), { status: 200 });
    }
    if (op === 'EXPIRE') {
      return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    }
    return new Response(JSON.stringify({ result: null }), { status: 200 });
  }) as typeof fetch;

  return { mockFetch, store, lists };
}

function makeFakeAds(country: string, count: number): RealAdRecord[] {
  return Array.from({ length: count }, (_, idx) => ({
    advertiser_name: `Store ${country} #${idx + 1}`,
    ad_text: `ساعة ذكية أصلية عرض ${idx + 1}`,
    media_url: null,
    media_type: 'image',
    country,
    platform: 'Facebook',
    start_date: '2026-12-01',
    days_running: 10,
    ad_library_url: `https://www.facebook.com/ads/library/?id=${country}_${idx}`,
    price: 250,
    currency: 'SAR',
    cod_detected: true,
    category: 'Gadgets',
    dialect: 'gulf',
    video_type: 'Static',
    source: 'apify',
  }));
}

const TEST_CFG: UpstashConfig = { url: 'https://test.upstash.io', token: 'tok' };

function buildDeps(params: {
  countsByCountry: Record<string, number>;
  initialCredits: number;
  userId: string;
  nowRef?: { current: number };
}) {
  const { mockFetch } = createMockUpstashFetch();
  const seenLocks = new Set<string>();
  const nowRef = params.nowRef ?? { current: 1_700_000_000_000 };
  let apifyCalls = 0;

  const initPromise = setCreditsBalance({
    userId: params.userId,
    credits: params.initialCredits,
    config: TEST_CFG,
    fetchImpl: mockFetch,
  });

  const deps: SaturationServiceDeps = {
    nowFn: () => nowRef.current,
    getCacheFn: (k, opts) => getCache(k, { ...opts, config: TEST_CFG, fetchImpl: mockFetch }),
    setCacheFn: (k, v, ttl = ADS_CACHE_TTL_SECONDS, opts) =>
      setCache(k, v, ttl, { ...opts, config: TEST_CFG, fetchImpl: mockFetch }),
    getCreditsBalanceFn: async (p) => {
      await initPromise;
      return getCreditsBalance({ ...p, config: TEST_CFG, fetchImpl: mockFetch });
    },
    checkCreditsFn: async (p) => {
      await initPromise;
      return checkCredits({ ...p, config: TEST_CFG, fetchImpl: mockFetch });
    },
    appendCreditLogFn: (p) => appendCreditLog({ ...p, config: TEST_CFG, fetchImpl: mockFetch }),
    acquireIdempotencyLockFn: async (k) => {
      if (seenLocks.has(k)) return false;
      seenLocks.add(k);
      return true;
    },
    searchRealAdsFn: (async ({ country, maxCap }) => {
      apifyCalls += 1;
      assert.equal(maxCap, 50);
      const count = params.countsByCountry[country] ?? 0;
      return {
        ads: makeFakeAds(country, count),
        source: 'apify',
        actorUsed: 'automation-lab/facebook-ads-library',
        primaryStopped: false,
        backupUsed: false,
        providerErrors: [],
      };
    }) as typeof import('./adsProvider').searchRealAds,
  };

  return { deps, mockFetch, nowRef, getApifyCalls: () => apifyCalls };
}

test('mandatory test 1: 1 country with 50 ads deducts exactly 2 credits and logs entry', async () => {
  const actor: SaturationActorIdentity = {
    uid: 'u1',
    email: 'u1@example.com',
    userId: 'SOUQ-5001',
    plan: 'STARTER',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 100,
  };
  const { deps, mockFetch } = buildDeps({
    countsByCountry: { SA: 50 },
    initialCredits: 100,
    userId: actor.userId,
  });

  const start = await startSaturationScan({
    actor,
    product: 'ساعة',
    selectedCountries: ['SA'],
    deps,
  });
  assert.equal(start.ok, true);
  assert.equal(start.fromCache, false);
  if (!start.ok || start.fromCache) return;
  assert.equal(start.maxCost, 2);

  const cRes = await scanSingleSaturationCountry({ actor, scanId: start.scanId, country: 'SA', deps });
  assert.equal(cRes.ok, true);
  if (cRes.ok) {
    assert.equal(cRes.adCount, 50);
    assert.equal(cRes.creditsCost, 2);
  }

  const finalRes = await finalizeSaturationScan({ actor, scanId: start.scanId, deps });
  assert.equal(finalRes.ok, true);
  if (!finalRes.ok) return;
  assert.equal(finalRes.totalAds, 50);
  assert.equal(finalRes.creditsDeducted, 2);
  assert.equal(finalRes.remainingCredits, 98);
  assert.equal(finalRes.creditLogEntry?.message, 'تشبع - ساعة - الدول: السعودية - 50 إعلان - خصم 2 كريديت');

  const logs = await getCreditLogs({ userId: actor.userId, config: TEST_CFG, fetchImpl: mockFetch });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].message, 'تشبع - ساعة - الدول: السعودية - 50 إعلان - خصم 2 كريديت');
});

test('mandatory test 2: 2 countries (50 ads + 22 ads) deducts exactly 3 credits', async () => {
  const actor: SaturationActorIdentity = {
    uid: 'u2',
    email: 'u2@example.com',
    userId: 'SOUQ-5002',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 300,
  };
  const { deps } = buildDeps({
    countsByCountry: { SA: 50, EG: 22 },
    initialCredits: 100,
    userId: actor.userId,
  });

  const start = await startSaturationScan({
    actor,
    product: 'عباية',
    selectedCountries: ['SA', 'EG'],
    deps,
  });
  assert.equal(start.ok, true);
  if (!start.ok || start.fromCache) return;
  assert.equal(start.maxCost, 4);

  await scanSingleSaturationCountry({ actor, scanId: start.scanId, country: 'SA', deps });
  await scanSingleSaturationCountry({ actor, scanId: start.scanId, country: 'EG', deps });

  const finalRes = await finalizeSaturationScan({ actor, scanId: start.scanId, deps });
  assert.equal(finalRes.ok, true);
  if (!finalRes.ok) return;
  assert.equal(finalRes.totalAds, 72);
  assert.equal(finalRes.creditsDeducted, 3);
  assert.equal(finalRes.remainingCredits, 97);
  assert.equal(
    finalRes.creditLogEntry?.message,
    'تشبع - عباية - الدول: مصر، السعودية - 72 إعلان - خصم 3 كريديت'
  );
});

test('mandatory test 3: 0 countries selected blocks starting with exact Arabic message and low balance blocks too', async () => {
  const actor: SaturationActorIdentity = {
    uid: 'u3',
    email: 'u3@example.com',
    userId: 'SOUQ-5003',
    plan: 'STARTER',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 3,
  };
  const { deps } = buildDeps({
    countsByCountry: { SA: 50, EG: 22 },
    initialCredits: 3,
    userId: actor.userId,
  });

  const noCountries = await startSaturationScan({
    actor,
    product: 'ساعة',
    selectedCountries: [],
    deps,
  });
  assert.equal(noCountries.ok, false);
  if (!noCountries.ok) {
    assert.equal(noCountries.error, 'اختار دولة واحدة على الأقل');
  }

  // Balance is 3, 2 countries selected -> maxCost = 4 -> blocked!
  const lowBal = await startSaturationScan({
    actor,
    product: 'ساعة',
    selectedCountries: ['SA', 'EG'],
    deps,
  });
  assert.equal(lowBal.ok, false);
  if (!lowBal.ok) {
    assert.equal(lowBal.status, 402);
    assert.equal(lowBal.error, 'رصيدك مش كفاية');
  }
});

test('mandatory test 4: compound cache returns 0 credits within 5 mins for same product+countries, misses on different countries, charges on forceRefresh', async () => {
  const actor: SaturationActorIdentity = {
    uid: 'u4',
    email: 'u4@example.com',
    userId: 'SOUQ-5004',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 100,
  };
  const nowRef = { current: 1_700_000_000_000 };
  const { deps, getApifyCalls } = buildDeps({
    countsByCountry: { SA: 50, EG: 22, TN: 12 },
    initialCredits: 100,
    userId: actor.userId,
    nowRef,
  });

  // Initial live scan for SA + EG (50 + 22 => 3 credits)
  const s1 = await startSaturationScan({ actor, product: 'شنطة', selectedCountries: ['SA', 'EG'], deps });
  assert.equal(s1.ok && !s1.fromCache, true);
  if (!s1.ok || s1.fromCache) return;
  await scanSingleSaturationCountry({ actor, scanId: s1.scanId, country: 'SA', deps });
  await scanSingleSaturationCountry({ actor, scanId: s1.scanId, country: 'EG', deps });
  const f1 = await finalizeSaturationScan({ actor, scanId: s1.scanId, deps });
  assert.equal(f1.ok && f1.remainingCredits === 97, true);
  assert.equal(getApifyCalls(), 2);

  // Repeat 5 minutes later with ['EG', 'SA'] (different input order, same set) -> cache hit, 0 credits!
  nowRef.current += 5 * 60 * 1000;
  const s2 = await startSaturationScan({ actor, product: 'شنطة', selectedCountries: ['EG', 'SA'], deps });
  assert.equal(s2.ok, true);
  assert.equal(s2.fromCache, true);
  if (s2.ok && s2.fromCache) {
    assert.equal(s2.creditsDeducted, 0);
    assert.equal(s2.totalAds, 72);
    assert.equal(s2.remainingCredits, 97);
    assert.equal(getApifyCalls(), 2); // No extra Apify calls!
  }

  // Different country combo (adds TN) -> compound key MISSES cache and hits Apify (and TN is allowed!)
  const s3 = await startSaturationScan({ actor, product: 'شنطة', selectedCountries: ['EG', 'SA', 'TN'], deps });
  assert.equal(s3.ok && !s3.fromCache, true);
  if (!s3.ok || s3.fromCache) return;
  await scanSingleSaturationCountry({ actor, scanId: s3.scanId, country: 'EG', deps });
  await scanSingleSaturationCountry({ actor, scanId: s3.scanId, country: 'SA', deps });
  await scanSingleSaturationCountry({ actor, scanId: s3.scanId, country: 'TN', deps });
  const f3 = await finalizeSaturationScan({ actor, scanId: s3.scanId, deps });
  assert.equal(f3.ok, true);
  if (f3.ok) {
    assert.equal(f3.totalAds, 84); // 22 + 50 + 12
    assert.equal(f3.creditsDeducted, 4); // 1 + 2 + 1
    assert.equal(f3.remainingCredits, 93);
  }

  // Force refresh on ['EG', 'SA'] bypasses cache and deducts normally (93 - 3 = 90)
  const s4 = await startSaturationScan({
    actor,
    product: 'شنطة',
    selectedCountries: ['EG', 'SA'],
    forceRefresh: true,
    deps,
  });
  assert.equal(s4.ok && !s4.fromCache, true);
  if (!s4.ok || s4.fromCache) return;
  await scanSingleSaturationCountry({ actor, scanId: s4.scanId, country: 'EG', deps });
  await scanSingleSaturationCountry({ actor, scanId: s4.scanId, country: 'SA', deps });
  const f4 = await finalizeSaturationScan({ actor, scanId: s4.scanId, deps });
  assert.equal(f4.ok && f4.creditsDeducted === 3 && f4.remainingCredits === 90, true);
});
