import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRIMARY_ADMIN_GMAIL,
  buildNewUserPayload,
  buildReturningUserLoginPatch,
  computeNextUserSequence,
  computeUpdatedCredits,
  emailToPendingDocId,
  formatSouqUserId,
  isAuthorizedAdminIdentity,
  isStrictAdminEmail,
  parseSouqUserSeq,
  parseTimestampMs,
  resolveSubscriptionStatus,
} from './userPersistence';

test('new user payload starts with sequential SOUQ-ID, NONE plan, zero credits, and null expires_at', () => {
  const doc = buildNewUserPayload({
    uid: 'uid-123',
    userId: 'SOUQ-1001',
    gmail: 'merchant@gmail.com',
    name: 'Merchant',
    photo: 'https://lh3.googleusercontent.com/avatar.png',
    country: 'EG',
    dialect: 'egyptian',
    createdAtValue: 'SERVER_TS',
    lastLoginValue: 'SERVER_TS',
  });
  assert.equal(doc.uid, 'uid-123');
  assert.equal(doc.user_id, 'SOUQ-1001');
  assert.equal(doc.gmail, 'merchant@gmail.com');
  assert.equal(doc.plan, 'NONE');
  assert.equal(doc.expires_at, null);
  assert.equal(doc.ai_credits, 0);
  assert.equal(doc.ai_unlimited, false);
  assert.equal(doc.suspended, false);
  assert.equal(doc.created_at, 'SERVER_TS');
  assert.equal(doc.last_login, 'SERVER_TS');
});

test('returning user login patch NEVER overwrites user_id, plan, expires_at, ai_credits, or created_at', () => {
  const patch = buildReturningUserLoginPatch({
    photo: 'https://lh3.googleusercontent.com/new.png',
    lastLoginValue: 'NEW_TS',
  });
  assert.equal('user_id' in patch, false);
  assert.equal('plan' in patch, false);
  assert.equal('expires_at' in patch, false);
  assert.equal('ai_credits' in patch, false);
  assert.equal('created_at' in patch, false);
  assert.equal(patch.last_login, 'NEW_TS');
  assert.equal(patch.updated_at, 'NEW_TS');
});

test('parses Firestore Timestamp, {seconds, nanoseconds}, Date, and ISO string identically', () => {
  const targetMs = Date.parse('2026-12-06T00:00:00.000Z');
  assert.equal(parseTimestampMs({ toDate: () => new Date(targetMs) }), targetMs);
  assert.equal(parseTimestampMs({ toMillis: () => targetMs }), targetMs);
  assert.equal(parseTimestampMs({ seconds: Math.floor(targetMs / 1000), nanoseconds: 0 }), targetMs);
  assert.equal(parseTimestampMs('2026-12-06T00:00:00.000Z'), targetMs);
  assert.equal(parseTimestampMs(null), null);
});

test('expired user from yesterday (Timestamp) is blocked while plan stays preserved', () => {
  const now = Date.parse('2026-12-07T14:00:00.000Z');
  const yesterdayTimestampLike = {
    toDate: () => new Date('2026-12-06T14:00:00.000Z'),
  };
  const expired = resolveSubscriptionStatus(
    { plan: 'PRO', expires_at: yesterdayTimestampLike, ai_unlimited: false, suspended: false },
    false,
    now
  );
  assert.equal(expired.isPaidActive, false);
  assert.equal(expired.isExpired, true);
  assert.equal(expired.effectivePlan, 'NONE');

  const futureTimestampLike = {
    toDate: () => new Date('2026-12-20T14:00:00.000Z'),
  };
  const active = resolveSubscriptionStatus(
    { plan: 'PRO', expires_at: futureTimestampLike, ai_unlimited: false, suspended: false },
    false,
    now
  );
  assert.equal(active.isPaidActive, true);
  assert.equal(active.isExpired, false);
  assert.equal(active.effectivePlan, 'PRO');
});

test('admin with NONE plan and 0 credits still gets PRO+ access and unlimited AI', () => {
  const now = Date.parse('2026-12-07T14:00:00.000Z');
  const adminStatus = resolveSubscriptionStatus(
    { plan: 'NONE', expires_at: null, ai_unlimited: false, suspended: false },
    true,
    now
  );
  assert.equal(adminStatus.isPaidActive, true);
  assert.equal(adminStatus.isExpired, false);
  assert.equal(adminStatus.effectivePlan, 'PRO');
  assert.equal(adminStatus.hasUnlimitedCredits, true);
});

test('suspended user loses paid access immediately even with future expiry', () => {
  const now = Date.parse('2026-12-07T14:00:00.000Z');
  const suspendedStatus = resolveSubscriptionStatus(
    {
      plan: 'AGENCY',
      expires_at: { toDate: () => new Date('2027-01-01T00:00:00.000Z') },
      suspended: true,
    },
    false,
    now
  );
  assert.equal(suspendedStatus.isSuspended, true);
  assert.equal(suspendedStatus.isPaidActive, false);
  assert.equal(suspendedStatus.effectivePlan, 'NONE');
});

test('SOUQ-XXXX sequence formatting, parsing, and collision-free allocation', () => {
  assert.equal(formatSouqUserId(1001), 'SOUQ-1001');
  assert.equal(parseSouqUserSeq('SOUQ-1004'), 1004);
  assert.equal(parseSouqUserSeq('invalid'), null);
  assert.equal(computeNextUserSequence([], undefined), 1001);
  assert.equal(computeNextUserSequence(['SOUQ-1001', 'SOUQ-1002'], 1002), 1003);
  assert.equal(computeNextUserSequence(['SOUQ-1001'], 1005), 1005);
});

test('credit operations add, deduct (clamped >= 0 with 0.5 decimals), zero, and unlimited', () => {
  assert.deepEqual(computeUpdatedCredits(20, 'add', 50), { ai_credits: 70, ai_unlimited: false });
  assert.deepEqual(computeUpdatedCredits(100, 'deduct', 0.5), { ai_credits: 99.5, ai_unlimited: false });
  assert.deepEqual(computeUpdatedCredits(99.5, 'deduct', 1), { ai_credits: 98.5, ai_unlimited: false });
  assert.deepEqual(computeUpdatedCredits(5, 'deduct', 12), { ai_credits: 0, ai_unlimited: false });
  assert.deepEqual(computeUpdatedCredits(50, 'zero'), { ai_credits: 0, ai_unlimited: false });
  assert.deepEqual(computeUpdatedCredits(10, 'unlimited'), { ai_credits: 10, ai_unlimited: true });
});

test('emailToPendingDocId produces valid deterministic Firestore ID', () => {
  const id1 = emailToPendingDocId('Merchant@Gmail.com');
  const id2 = emailToPendingDocId('merchant@gmail.com');
  assert.equal(id1, id2);
  assert.match(id1, /^[a-zA-Z0-9_-]+$/);
  assert.ok(id1.length <= 128);
});

test('strict admin access allows ONLY maadcox52@gmail.com and blocks all other emails', () => {
  assert.equal(PRIMARY_ADMIN_GMAIL, 'maadcox52@gmail.com');
  assert.equal(isStrictAdminEmail('maadcox52@gmail.com'), true);
  assert.equal(isStrictAdminEmail('  MAADCOX52@GMAIL.COM  '), true);
  assert.equal(isStrictAdminEmail('admin@souqspy.com'), false);
  assert.equal(isStrictAdminEmail('other@gmail.com'), false);
  assert.equal(isStrictAdminEmail(''), false);
  assert.equal(isStrictAdminEmail(null), false);

  assert.equal(isAuthorizedAdminIdentity('maadcox52@gmail.com', 'maadcox52@gmail.com'), true);
  assert.equal(isAuthorizedAdminIdentity('maadcox52@gmail.com', 'other@gmail.com'), false);
  assert.equal(isAuthorizedAdminIdentity('admin@souqspy.com', 'admin@souqspy.com'), false);

  const nonAdminStatus = resolveSubscriptionStatus(
    { plan: 'NONE', expires_at: null, ai_unlimited: false, suspended: false },
    isStrictAdminEmail('admin@souqspy.com')
  );
  assert.equal(nonAdminStatus.isPaidActive, false);
  assert.equal(nonAdminStatus.hasUnlimitedCredits, false);
});
