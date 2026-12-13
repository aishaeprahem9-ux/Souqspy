import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEATURE_CATALOG,
  getEffectiveAllowedTabs,
  getFeatureLockAlert,
  isFeatureUnlockedForUser,
} from './smartLock';

test('FEATURE_CATALOG has 13 cards across STARTER (5), PRO (4), and AGENCY (4) with concise explanations', () => {
  assert.equal(FEATURE_CATALOG.length, 13);
  assert.equal(FEATURE_CATALOG.filter((f) => f.tier === 'STARTER').length, 5);
  assert.equal(FEATURE_CATALOG.filter((f) => f.tier === 'PRO').length, 4);
  assert.equal(FEATURE_CATALOG.filter((f) => f.tier === 'AGENCY').length, 4);

  for (const feat of FEATURE_CATALOG) {
    assert.ok(feat.nameAr.length > 5);
    assert.ok(feat.expandDescAr.length > 20 && feat.expandDescAr.length <= 180);
  }
});

test('getFeatureLockAlert returns exact Arabic messages for visitor, STARTER, PRO, and AGENCY', () => {
  const starterFeat = FEATURE_CATALOG.find((f) => f.id === 'saturation')!;
  const proFeat = FEATURE_CATALOG.find((f) => f.id === 'ai-studio')!;
  const agencyFeat = FEATURE_CATALOG.find((f) => f.id === 'white-label')!;

  // Visitor / NONE
  const visitorCtx = { effectivePlan: 'NONE' as const, isPaidActive: false, isAdmin: false };
  const sAlert = getFeatureLockAlert(starterFeat, visitorCtx);
  assert.equal(sAlert.unlocked, false);
  assert.equal(sAlert.messageAr, 'عشان تفتح الميزة دي، اشترك في أي باقة من التلات باقات');
  assert.equal(sAlert.ctaLabelAr, 'شوف الأسعار');
  assert.equal(sAlert.subscribeUrl, '/subscribe');

  const pAlert = getFeatureLockAlert(proFeat, visitorCtx);
  assert.equal(pAlert.unlocked, false);
  assert.equal(pAlert.messageAr, 'الميزة دي في باقة الاحترافية PRO - 2,500، اشترك فيها عشان تفتحها');
  assert.equal(pAlert.ctaLabelAr, 'اشترك في PRO');
  assert.equal(pAlert.subscribeUrl, '/subscribe?plan=PRO');

  const aAlert = getFeatureLockAlert(agencyFeat, visitorCtx);
  assert.equal(aAlert.unlocked, false);
  assert.equal(aAlert.messageAr, 'الميزة دي في باقة الوكالات AGENCY - 6,500، اشترك فيها عشان تفتحها');
  assert.equal(aAlert.ctaLabelAr, 'اشترك في AGENCY');
  assert.equal(aAlert.subscribeUrl, '/subscribe?plan=AGENCY');

  // Active STARTER subscriber
  const starterCtx = { effectivePlan: 'STARTER' as const, isPaidActive: true, isAdmin: false };
  assert.equal(getFeatureLockAlert(starterFeat, starterCtx).unlocked, true);

  const starterToPro = getFeatureLockAlert(proFeat, starterCtx);
  assert.equal(starterToPro.unlocked, false);
  assert.equal(starterToPro.messageAr, 'انت في باقة البداية، اعمل ترقية لـ PRO عشان تفتح الميزة دي');
  assert.equal(starterToPro.subscribeUrl, '/subscribe?plan=PRO');

  const starterToAgency = getFeatureLockAlert(agencyFeat, starterCtx);
  assert.equal(starterToAgency.unlocked, false);
  assert.equal(starterToAgency.messageAr, 'اعمل ترقية لـ AGENCY عشان تفتح الميزة دي');
  assert.equal(starterToAgency.subscribeUrl, '/subscribe?plan=AGENCY');

  // Active PRO subscriber
  const proCtx = { effectivePlan: 'PRO' as const, isPaidActive: true, isAdmin: false };
  assert.equal(getFeatureLockAlert(starterFeat, proCtx).unlocked, true);
  assert.equal(getFeatureLockAlert(proFeat, proCtx).unlocked, true);

  const proToAgency = getFeatureLockAlert(agencyFeat, proCtx);
  assert.equal(proToAgency.unlocked, false);
  assert.equal(proToAgency.messageAr, 'اعمل ترقية لـ AGENCY عشان تفتح الميزة دي');

  // Active AGENCY subscriber
  const agencyCtx = { effectivePlan: 'AGENCY' as const, isPaidActive: true, isAdmin: false };
  assert.equal(getFeatureLockAlert(agencyFeat, agencyCtx).unlocked, true);
});

test('admin per-feature unlock and lock overrides take precedence cleanly', () => {
  const proFeat = FEATURE_CATALOG.find((f) => f.id === 'ai-studio')!;
  const searchFeat = FEATURE_CATALOG.find((f) => f.id === 'search')!;
  const infFeat = FEATURE_CATALOG.find((f) => f.id === 'influencers-suppliers')!;

  // Free user granted 1 PRO feature individually by Admin
  const customCtx = {
    effectivePlan: 'NONE' as const,
    isPaidActive: false,
    isAdmin: false,
    unlockedFeatures: ['ai-studio', 'influencers-suppliers'],
  };
  assert.equal(isFeatureUnlockedForUser(proFeat, customCtx), true);
  assert.equal(isFeatureUnlockedForUser(infFeat, customCtx), true);
  assert.equal(isFeatureUnlockedForUser(searchFeat, customCtx), false);
  const customTabs = getEffectiveAllowedTabs(customCtx);
  assert.deepEqual(customTabs, ['ai-studio', 'influencers', 'suppliers']);

  // Paid STARTER user with 'search' individually locked by Admin
  const restrictedStarter = {
    effectivePlan: 'STARTER' as const,
    isPaidActive: true,
    isAdmin: false,
    lockedFeatures: ['search'],
  };
  assert.equal(isFeatureUnlockedForUser(searchFeat, restrictedStarter), false);
  assert.equal(getEffectiveAllowedTabs(restrictedStarter).includes('search'), false);
  assert.equal(getEffectiveAllowedTabs(restrictedStarter).includes('saturation'), true);
});
