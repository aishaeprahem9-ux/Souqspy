import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORTED_CURRENCIES,
  DEFAULT_PLANS,
  CANONICAL_EGP_PRICES,
  CANONICAL_AI_CREDITS,
  computeUsdPriceFromEgp,
  formatDualPlanPrice,
  getAllowedTabsForPlan,
  isTabAllowedForPlan,
  normalizeStrictPlanRecord,
  buildWhatsAppSubscribeUrl,
  applyDiscountCode,
} from './pricing';

test('enforces exact canonical plan prices, AI credits, and 5 exact features per tier', () => {
  assert.equal(SUPPORTED_CURRENCIES.length, 13);
  assert.equal(DEFAULT_PLANS.length, 3);
  assert.equal(DEFAULT_PLANS.some((p) => (p.id as string) === 'FREE'), false);

  assert.equal(CANONICAL_EGP_PRICES.STARTER, 900);
  assert.equal(CANONICAL_EGP_PRICES.PRO, 2500);
  assert.equal(CANONICAL_EGP_PRICES.AGENCY, 6500);

  assert.equal(CANONICAL_AI_CREDITS.STARTER, 100);
  assert.equal(CANONICAL_AI_CREDITS.PRO, 300);
  assert.equal(CANONICAL_AI_CREDITS.AGENCY, 1000);

  for (const p of DEFAULT_PLANS) {
    assert.equal(p.features_ar.length, 5);
    assert.equal(p.features_en.length, 5);
  }
});

test('computes USD price strictly from owner usdRate without any hardcoded fallback rate', () => {
  assert.equal(computeUsdPriceFromEgp(900, null), null);
  assert.equal(computeUsdPriceFromEgp(2500, undefined), null);
  assert.equal(computeUsdPriceFromEgp(6500, 0), null);

  assert.equal(computeUsdPriceFromEgp(900, 50), 18);
  assert.equal(computeUsdPriceFromEgp(2500, 50), 50);
  assert.equal(computeUsdPriceFromEgp(6500, 50), 130);

  assert.equal(formatDualPlanPrice(2500, 50, 'EGP'), '2,500 EGP / $50');
  assert.equal(formatDualPlanPrice(2500, 50, 'USD'), '$50 USD / 2,500 EGP');
  assert.equal(formatDualPlanPrice(2500, null, 'EGP'), '2,500 EGP / $ ...');

  const normalized = normalizeStrictPlanRecord({ id: 'PRO' }, 50);
  assert.equal(normalized.prices.EGP, 2500);
  assert.equal(normalized.prices.USD, 50);
  assert.equal(normalized.ai_credits, 300);
});

test('enforces strict feature gating per tier so unpurchased features never show', () => {
  const starterTabs = getAllowedTabsForPlan('STARTER', false);
  assert.equal(starterTabs.length, 5);
  assert.equal(isTabAllowedForPlan('search', 'STARTER', false), true);
  assert.equal(isTabAllowedForPlan('ai-studio', 'STARTER', false), false);
  assert.equal(isTabAllowedForPlan('white-label', 'STARTER', false), false);

  const proTabs = getAllowedTabsForPlan('PRO', false);
  assert.equal(proTabs.includes('ai-studio'), true);
  assert.equal(proTabs.includes('alerts'), true);
  assert.equal(proTabs.includes('white-label'), false);
  assert.equal(proTabs.includes('team-accounts'), false);

  const agencyTabs = getAllowedTabsForPlan('AGENCY', false);
  assert.equal(agencyTabs.includes('white-label'), true);
  assert.equal(agencyTabs.includes('team-accounts'), true);
  assert.equal(agencyTabs.includes('arabic-pdf'), true);
  assert.equal(agencyTabs.includes('multi-store'), true);
});

test('builds pre-filled WhatsApp subscription URL', () => {
  const url = buildWhatsAppSubscribeUrl({
    whatsappNumber: '+201012345678',
    userName: 'أحمد',
    userGmail: 'ahmed@gmail.com',
    planName: 'PRO',
    priceText: '2,500 EGP',
    countryName: 'مصر',
  });
  assert.ok(url.startsWith('https://wa.me/201012345678?text='));
  const decoded = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(decoded.includes('أحمد'));
  assert.ok(decoded.includes('ahmed@gmail.com'));
  assert.ok(decoded.includes('PRO'));
});

test('validates and applies active discount codes properly', () => {
  const valid = applyDiscountCode(2500, {
    code: 'ARAB20',
    discount_percent: 20,
    expires_at: '2029-01-01',
    max_uses: 50,
    used_count: 5,
    active: true,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.finalAmount, 2000);

  const expired = applyDiscountCode(2500, {
    code: 'OLD',
    discount_percent: 20,
    expires_at: '2020-01-01',
    max_uses: 50,
    used_count: 5,
    active: true,
  });
  assert.equal(expired.valid, false);
});
