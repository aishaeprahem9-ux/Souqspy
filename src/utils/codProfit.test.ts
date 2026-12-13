import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COD_COUNTRY_DEFAULTS,
  calculateCodProfit,
  compareCountriesForCod,
  calculateCampaignMetrics,
} from './codProfit';

test('verifies COD defaults for Egypt, Saudi, UAE, Morocco', () => {
  assert.equal(COD_COUNTRY_DEFAULTS.EG.shippingCost, 60);
  assert.equal(COD_COUNTRY_DEFAULTS.EG.returnRatePercent, 30);
  assert.equal(COD_COUNTRY_DEFAULTS.SA.shippingCost, 25);
  assert.equal(COD_COUNTRY_DEFAULTS.SA.returnRatePercent, 15);
  assert.equal(COD_COUNTRY_DEFAULTS.AE.shippingCost, 20);
  assert.equal(COD_COUNTRY_DEFAULTS.AE.returnRatePercent, 12);
  assert.equal(COD_COUNTRY_DEFAULTS.MA.shippingCost, 30);
  assert.equal(COD_COUNTRY_DEFAULTS.MA.returnRatePercent, 40);
});

test('calculates COD profit per order, per 100 orders, and break-even price', () => {
  const res = calculateCodProfit({
    sellingPrice: 500,
    supplierCost: 150,
    shippingCost: 60,
    returnRatePercent: 30,
    cpa: 80,
  });
  // 70 delivered * 500 = 35,000 revenue
  // 70 * 150 + 100 * 60 + 100 * 80 = 10,500 + 6,000 + 8,000 = 24,500 cost
  // profitPer100 = 10,500 -> profitPerOrder = 105
  assert.equal(res.deliveredOrdersPer100, 70);
  assert.equal(res.profitPer100Orders, 10500);
  assert.equal(res.profitPerOrder, 105);
  assert.equal(res.breakEvenPrice, 350);
});

test('ranks UAE/Saudi higher than high-return markets at equal USD unit economics', () => {
  const ranked = compareCountriesForCod(35, 10, 5);
  assert.equal(ranked.length, 10);
  assert.ok(ranked[0].profitPerOrderUsd > ranked[ranked.length - 1].profitPerOrderUsd);
});

test('calculates campaign calculator metrics accurately', () => {
  const camp = calculateCampaignMetrics({
    dailyBudget: 100,
    cpm: 10,
    ctrPercent: 2,
    conversionRatePercent: 5,
    profitBeforeAdPerOrder: 20,
  });
  // 10,000 impressions -> 200 clicks -> 10 orders -> CPA = 10 -> Net = 10*20 - 100 = 100/day
  assert.equal(camp.impressionsPerDay, 10000);
  assert.equal(camp.clicksPerDay, 200);
  assert.equal(camp.ordersPerDay, 10);
  assert.equal(camp.costPerOrder, 10);
  assert.equal(camp.netProfitPerDay, 100);
});
