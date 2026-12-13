import assert from 'node:assert/strict';
import test from 'node:test';
import { authorizeCompetitorFollow, commitCompetitorFollow } from './competitorService';
import type { UpstashConfig } from '../../lib/upstash';

function createMockUpstash(initialBalance: number) {
  const store = new Map<string, string | number>();
  const lists = new Map<string, string[]>();
  const cfg: UpstashConfig = { url: 'https://mock-upstash.local', token: 'mock-token' };

  const fetchImpl: typeof fetch = async (_url, init) => {
    const cmd = JSON.parse(String(init?.body || '[]')) as Array<string | number>;
    const op = String(cmd[0] || '').toUpperCase();
    const key = String(cmd[1] || '');

    if (op === 'GET') {
      return new Response(JSON.stringify({ result: store.has(key) ? store.get(key) : null }), {
        status: 200,
      });
    }
    if (op === 'SET') {
      const val = cmd[2];
      const nx = cmd.includes('NX');
      if (nx && store.has(key)) {
        return new Response(JSON.stringify({ result: null }), { status: 200 });
      }
      store.set(key, typeof val === 'number' ? val : String(val));
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (op === 'INCRBYFLOAT') {
      const current = Number(store.get(key) ?? initialBalance);
      const delta = Number(cmd[2] || 0);
      const next = Math.round((current + delta) * 100) / 100;
      store.set(key, next);
      return new Response(JSON.stringify({ result: String(next) }), { status: 200 });
    }
    if (op === 'LPUSH') {
      const prev = lists.get(key) || [];
      prev.unshift(String(cmd[2] || ''));
      lists.set(key, prev);
      return new Response(JSON.stringify({ result: prev.length }), { status: 200 });
    }
    if (op === 'LTRIM' || op === 'EXPIRE') {
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    return new Response(JSON.stringify({ result: null }), { status: 200 });
  };

  store.set('credits:SOUQ-1001', initialBalance);
  return { cfg, fetchImpl, store };
}

test('balance 10.0 + follow 1 competitor = 9.8, follow 2nd = 9.6 with exact message', async () => {
  const { cfg, fetchImpl, store } = createMockUpstash(10.0);
  const actor = {
    uid: 'u1',
    email: 'user@example.com',
    userId: 'SOUQ-1001',
    plan: 'PRO' as const,
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 10.0,
  };

  const pre1 = await authorizeCompetitorFollow({
    actor,
    competitorName: 'كوكو شوبينج',
    currentCount: 0,
    existingNames: [],
    upstashConfig: cfg,
    fetchImpl,
  });
  assert.equal(pre1.ok, true);

  const commit1 = await commitCompetitorFollow({
    actor,
    competitorName: 'كوكو شوبينج',
    country: 'EG',
    currentCount: 0,
    adCount: 12,
    upstashConfig: cfg,
    fetchImpl,
  });
  assert.equal(commit1.ok, true);
  if (commit1.ok) {
    assert.equal(commit1.creditsDeducted, 0.2);
    assert.equal(commit1.remainingCredits, 9.8);
    assert.equal(commit1.message, 'تمت الإضافة - اتخصم 0.2 - رصيدك الحالي: 9.8');
  }
  assert.equal(Number(store.get('credits:SOUQ-1001')), 9.8);

  const commit2 = await commitCompetitorFollow({
    actor,
    competitorName: 'حرق اسعار اكبر التجار',
    country: 'EG',
    currentCount: 1,
    adCount: 7,
    upstashConfig: cfg,
    fetchImpl,
  });
  assert.equal(commit2.ok, true);
  if (commit2.ok) {
    assert.equal(commit2.remainingCredits, 9.6);
    assert.equal(commit2.message, 'تمت الإضافة - اتخصم 0.2 - رصيدك الحالي: 9.6');
  }
});

test('balance 0.1 + follow attempt = rejected with 402 and 0 deducted', async () => {
  const { cfg, fetchImpl, store } = createMockUpstash(0.1);
  const actor = {
    uid: 'u2',
    email: 'low@example.com',
    userId: 'SOUQ-1001',
    plan: 'STARTER' as const,
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 0.1,
  };

  const pre = await authorizeCompetitorFollow({
    actor,
    competitorName: 'أي منافس',
    currentCount: 2,
    existingNames: [],
    upstashConfig: cfg,
    fetchImpl,
  });
  assert.equal(pre.ok, false);
  if (!pre.ok) {
    assert.equal(pre.status, 402);
    assert.equal(pre.creditsDeducted, 0);
    assert.match(pre.error, /رصيدك مش كفاية/);
    assert.match(pre.error, /0\.2/);
    assert.match(pre.error, /0\.1/);
  }
  assert.equal(Number(store.get('credits:SOUQ-1001')), 0.1);

  const commit = await commitCompetitorFollow({
    actor,
    competitorName: 'أي منافس',
    country: 'SA',
    currentCount: 2,
    upstashConfig: cfg,
    fetchImpl,
  });
  assert.equal(commit.ok, false);
  if (!commit.ok) {
    assert.equal(commit.status, 402);
    assert.equal(commit.creditsDeducted, 0);
  }
  assert.equal(Number(store.get('credits:SOUQ-1001')), 0.1);
});

test('ADMIN follows competitor: 0 credits deducted, balance stays unlimited, shows Admin message', async () => {
  const { cfg, fetchImpl, store } = createMockUpstash(0);
  const adminActor = {
    uid: 'admin1',
    email: 'admin@souqspy.com',
    userId: 'SOUQ-1001',
    plan: 'AGENCY' as const,
    aiUnlimited: true,
    isAdmin: true,
  };

  const pre = await authorizeCompetitorFollow({
    actor: adminActor,
    competitorName: 'متجر التجربة',
    currentCount: 5,
    upstashConfig: cfg,
    fetchImpl,
  });
  assert.equal(pre.ok, true);
  if (pre.ok) {
    assert.equal(pre.unlimited, true);
    assert.equal(pre.creditsCost, 0);
  }

  const commit = await commitCompetitorFollow({
    actor: adminActor,
    competitorName: 'متجر التجربة',
    country: 'AE',
    currentCount: 5,
    upstashConfig: cfg,
    fetchImpl,
  });
  assert.equal(commit.ok, true);
  if (commit.ok) {
    assert.equal(commit.unlimited, true);
    assert.equal(commit.creditsDeducted, 0);
    assert.equal(commit.message, 'أنت ADMIN - هذه العملية مجانية لك - لو كنت مستخدم عادي كانت هتكلف 0.2 كريديت');
  }
  assert.equal(Number(store.get('credits:SOUQ-1001')), 0);
});

test('max 20 competitors cap blocks the 21st addition with 0 deduction', async () => {
  const { cfg, fetchImpl, store } = createMockUpstash(50);
  const actor = {
    uid: 'u3',
    email: 'pro@example.com',
    userId: 'SOUQ-1001',
    plan: 'PRO' as const,
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 50,
  };

  const pre = await authorizeCompetitorFollow({
    actor,
    competitorName: 'منافس ٢١',
    currentCount: 20,
    upstashConfig: cfg,
    fetchImpl,
  });
  assert.equal(pre.ok, false);
  if (!pre.ok) {
    assert.equal(pre.status, 400);
    assert.equal(pre.error, 'وصلت للحد الأقصى 20 منافس');
    assert.equal(pre.creditsDeducted, 0);
  }
  assert.equal(Number(store.get('credits:SOUQ-1001')), 50);
});
