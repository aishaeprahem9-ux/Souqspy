import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authorizeOrChargeArabicPdfExport,
  authorizeOrChargeWhiteLabel,
  type AgencyActorContext,
} from './agencyService';

const userWith10: AgencyActorContext = {
  uid: 'u1',
  email: 'user@example.com',
  userId: 'SOUQ-2001',
  plan: 'AGENCY',
  aiUnlimited: false,
  isAdmin: false,
  fallbackCredits: 10.0,
};

const adminActor: AgencyActorContext = {
  uid: 'adm',
  email: 'maadcox52@gmail.com',
  userId: 'SOUQ-0001',
  plan: 'AGENCY',
  aiUnlimited: true,
  isAdmin: true,
  fallbackCredits: 0,
};

test('White Label first activation charges 1 credit (10.0 -> 9.0); subsequent rename is free', async () => {
  const first = await authorizeOrChargeWhiteLabel({
    actor: userWith10,
    agencyName: 'وكالة نور',
    alreadyActivated: false,
    mode: 'commit',
    upstashConfig: null,
  });
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.creditsDeducted, 1);
    assert.equal(first.remainingCredits, 9.0);
  }

  const rename = await authorizeOrChargeWhiteLabel({
    actor: { ...userWith10, fallbackCredits: 9.0 },
    agencyName: 'وكالة النور الجديدة',
    alreadyActivated: true,
    mode: 'commit',
    upstashConfig: null,
  });
  assert.equal(rename.ok, true);
  if (rename.ok) {
    assert.equal(rename.creditsDeducted, 0);
    assert.equal(rename.remainingCredits, 9.0);
    assert.equal(rename.alreadyActivated, true);
  }
});

test('White Label blocks activation when balance < 1 with exact Arabic message', async () => {
  const blocked = await authorizeOrChargeWhiteLabel({
    actor: { ...userWith10, fallbackCredits: 0.5 },
    agencyName: 'وكالة نور',
    alreadyActivated: false,
    mode: 'check',
    upstashConfig: null,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 402);
    assert.equal(blocked.creditsDeducted, 0);
    assert.equal(blocked.error, 'رصيدك مش كفاية، محتاج 1 كريديت لتفعيل White Label');
  }
});

test('White Label for ADMIN is free with exact Arabic notice', async () => {
  const adm = await authorizeOrChargeWhiteLabel({
    actor: adminActor,
    agencyName: 'وكالة نور',
    alreadyActivated: false,
    mode: 'commit',
    upstashConfig: null,
  });
  assert.equal(adm.ok, true);
  if (adm.ok) {
    assert.equal(adm.creditsDeducted, 0);
    assert.equal(adm.unlimited, true);
    assert.equal(
      adm.message,
      'أنت ADMIN - مجاني لك - لو كنت مستخدم عادي كانت هتكلف 1 كريديت'
    );
  }
});

test('Arabic PDF export charges 0.5 per export (10.0 -> 9.5 -> 9.0) and blocks < 0.5', async () => {
  const first = await authorizeOrChargeArabicPdfExport({
    actor: userWith10,
    agencyName: 'وكالة نور',
    mode: 'commit',
    upstashConfig: null,
  });
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.creditsDeducted, 0.5);
    assert.equal(first.remainingCredits, 9.5);
  }

  const second = await authorizeOrChargeArabicPdfExport({
    actor: { ...userWith10, fallbackCredits: 9.5 },
    agencyName: 'وكالة نور',
    mode: 'commit',
    upstashConfig: null,
  });
  assert.equal(second.ok, true);
  if (second.ok) {
    assert.equal(second.creditsDeducted, 0.5);
    assert.equal(second.remainingCredits, 9.0);
  }

  const blocked = await authorizeOrChargeArabicPdfExport({
    actor: { ...userWith10, fallbackCredits: 0.25 },
    agencyName: 'وكالة نور',
    mode: 'check',
    upstashConfig: null,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 402);
    assert.equal(blocked.creditsDeducted, 0);
    assert.equal(blocked.error, 'رصيدك مش كفاية');
  }

  const adm = await authorizeOrChargeArabicPdfExport({
    actor: adminActor,
    agencyName: 'وكالة نور',
    mode: 'commit',
    upstashConfig: null,
  });
  assert.equal(adm.ok, true);
  if (adm.ok) {
    assert.equal(adm.creditsDeducted, 0);
    assert.equal(adm.unlimited, true);
    assert.equal(
      adm.message,
      'أنت ADMIN - مجاني لك - لو كنت مستخدم عادي كانت هتكلف 0.5 كريديت'
    );
  }
});
