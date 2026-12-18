import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchFirestoreAdsWithToken,
  runRealTrendForecast,
  sanitizeIncomingClientAds,
} from './trendService';
import type { UpstashConfig } from '../../lib/upstash';
import type { RealAdDoc } from '../types';

const TEST_CFG: UpstashConfig = {
  url: 'https://mock-upstash.example.com',
  token: 'mock-token',
};

function createMockUpstashFetch() {
  const store = new Map<string, string>();
  const lists = new Map<string, string[]>();
  const mockFetch: typeof fetch = async (_input, init) => {
    const cmd = JSON.parse(String(init?.body || '[]')) as Array<string | number>;
    const op = String(cmd[0] || '').toUpperCase();
    const key = String(cmd[1] || '');
    if (op === 'GET') {
      return new Response(JSON.stringify({ result: store.get(key) ?? null }), { status: 200 });
    }
    if (op === 'SET') {
      store.set(key, String(cmd[2] ?? ''));
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (op === 'INCRBYFLOAT') {
      const current = Number(store.get(key) ?? 0);
      const next = current + Number(cmd[2] ?? 0);
      store.set(key, String(next));
      return new Response(JSON.stringify({ result: String(next) }), { status: 200 });
    }
    if (op === 'LPUSH') {
      const existing = lists.get(key) || [];
      existing.unshift(String(cmd[2] ?? ''));
      lists.set(key, existing);
      return new Response(JSON.stringify({ result: existing.length }), { status: 200 });
    }
    if (op === 'LTRIM') {
      const existing = lists.get(key) || [];
      lists.set(key, existing.slice(Number(cmd[2] ?? 0), Number(cmd[3] ?? -1) + 1));
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (op === 'LRANGE') {
      const existing = lists.get(key) || [];
      return new Response(JSON.stringify({ result: existing }), { status: 200 });
    }
    return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
  };
  return { mockFetch, store, lists };
}

function makeAd(id: string, country: string, text: string, days = 3): RealAdDoc {
  return {
    id,
    advertiser_name: `Store ${id}`,
    ad_text: text,
    media_url: null,
    media_type: 'image',
    country,
    platform: 'Facebook',
    start_date: new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10),
    days_running: days,
    ad_library_url: `https://www.facebook.com/ads/library/?id=${id}`,
    price: 150,
    previous_price: null,
    currency: 'SAR',
    cod_detected: true,
    category: 'Gadgets',
    dialect: 'gulf',
    video_type: 'UGC',
    is_top10: false,
    top10_region: '',
    source: 'apify',
    fetched_by: 'uid1',
  };
}

test('runRealTrendForecast deducts 0 credits on insufficient_data and returns exact ad count', async () => {
  const { mockFetch, store } = createMockUpstashFetch();
  store.set('credits:SOUQ-2001', '50');

  const firestoreAds = [makeAd('1', 'QA', 'ساعة ذكية الترا', 2)];
  const res = await runRealTrendForecast({
    uid: 'uid1',
    email: 'user@example.com',
    userId: 'SOUQ-2001',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 50,
    country: 'QA',
    firestoreAds,
    upstashConfig: TEST_CFG,
    fetchImpl: mockFetch,
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.result.status, 'insufficient_data');
    assert.equal(res.creditsDeducted, 0);
    assert.equal(res.remainingCredits, 50);
    assert.equal(store.get('credits:SOUQ-2001'), '50');
  }
});

test('runRealTrendForecast deducts 2 credits ONLY when valid country forecast succeeds', async () => {
  const { mockFetch, store } = createMockUpstashFetch();
  store.set('credits:SOUQ-2002', '10');

  const firestoreAds: RealAdDoc[] = [];
  for (let i = 0; i < 6; i += 1) {
    firestoreAds.push(makeAd(`eg_${i}`, 'EG', 'كوتشي رياضي أصلي', 3));
  }

  const res = await runRealTrendForecast({
    uid: 'uid2',
    email: 'user2@example.com',
    userId: 'SOUQ-2002',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 10,
    country: 'EG',
    firestoreAds,
    upstashConfig: TEST_CFG,
    fetchImpl: mockFetch,
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.result.status, 'ok');
    assert.equal(res.creditsDeducted, 2);
    assert.equal(res.remainingCredits, 8);
    assert.equal(store.get('credits:SOUQ-2002'), '8');
    assert.ok(res.creditLogEntry?.message.includes('توقع التريند'));
  }
});

test('runRealTrendForecast blocks execution with 402 and 0 deduction when balance < 2 credits', async () => {
  const { mockFetch, store } = createMockUpstashFetch();
  store.set('credits:SOUQ-2003', '1.5');

  const firestoreAds: RealAdDoc[] = [
    makeAd('sa_1', 'SA', 'ساعة ذكية الترا', 2),
    makeAd('sa_2', 'SA', 'ساعة ذكية الترا', 3),
    makeAd('sa_3', 'SA', 'عباية خليجية', 4),
  ];

  const res = await runRealTrendForecast({
    uid: 'uid3',
    email: 'user3@example.com',
    userId: 'SOUQ-2003',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 1.5,
    country: 'SA',
    firestoreAds,
    upstashConfig: TEST_CFG,
    fetchImpl: mockFetch,
  });

  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 402);
    assert.equal(res.creditsDeducted, 0);
    assert.equal(store.get('credits:SOUQ-2003'), '1.5');
  }
});

test('fetchFirestoreAdsWithToken parses Firestore REST runQuery payload accurately', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify([
        {
          document: {
            name: 'projects/p/databases/(default)/documents/ads/ad_abc',
            fields: {
              advertiser_name: { stringValue: 'متجر الخليج' },
              ad_text: { stringValue: 'ساعة ذكية مقاومة للماء' },
              country: { stringValue: 'SA' },
              platform: { stringValue: 'TikTok' },
              start_date: { stringValue: '2026-12-09' },
              days_running: { integerValue: '2' },
              price: { doubleValue: 189 },
              currency: { stringValue: 'SAR' },
              cod_detected: { booleanValue: true },
              category: { stringValue: 'Gadgets' },
              source: { stringValue: 'apify' },
              fetched_by: { stringValue: 'uid1' },
              userId: { stringValue: 'uid1' },
              ownerId: { stringValue: 'uid1' },
            },
          },
        },
      ]),
      { status: 200 }
    );

  const parsed = await fetchFirestoreAdsWithToken({
    projectId: 'p',
    databaseId: '(default)',
    bearerToken: 'tok',
    uid: 'uid1',
    country: 'SA',
    fetchImpl: mockFetch,
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'ad_abc');
  assert.equal(parsed[0].country, 'SA');
  assert.equal(parsed[0].platform, 'TikTok');
  assert.equal(parsed[0].days_running, 2);
  assert.equal(parsed[0].price, 189);
  assert.equal(parsed[0].cod_detected, true);
  assert.equal(parsed[0].userId, 'uid1');
});

test('sanitizeIncomingClientAds drops malformed records cleanly', () => {
  const sanitized = sanitizeIncomingClientAds([
    null,
    { country: 'INVALID', ad_text: 'bad' },
    { id: 'ok1', country: 'eg', ad_text: 'كوتشي رياضي', days_running: 4, platform: 'Instagram' },
  ], 'uid1');
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].country, 'EG');
  assert.equal(sanitized[0].platform, 'Instagram');
  assert.equal(sanitized[0].userId, 'uid1');
});
