import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ERROR_INSUFFICIENT_CREDITS_AR,
  ERROR_SELECT_ONE_COUNTRY_AR,
  SATURATION_MAX_ADS_PER_COUNTRY,
  SATURATION_MAP_COUNTRY_CODES,
  buildSaturationCompoundCacheKey,
  calculateCountrySaturationCredits,
  calculateMaxPossibleSaturationCredits,
  calculateTotalSaturationCredits,
  computeSaturationPercent,
  formatPostScanBreakdownAr,
  formatPostScanTotalAr,
  formatPreScanSummaryAr,
  formatSaturationCreditLogAr,
  formatSelectionCostPreviewAr,
  getSaturationMapCountries,
  normalizeSelectedSaturationCountries,
  validateSaturationPreCheck,
} from './saturationCalculator';

test('defines exact 11 Arab countries for saturation checkboxes including TN', () => {
  assert.deepEqual([...SATURATION_MAP_COUNTRY_CODES], [
    'EG',
    'SA',
    'AE',
    'KW',
    'QA',
    'JO',
    'MA',
    'DZ',
    'TN',
    'IQ',
    'OM',
  ]);
  const list = getSaturationMapCountries();
  assert.ok(list.length >= 195);
  assert.equal(list.find((c) => c.code === 'TN')?.nameAr, 'تونس');
  assert.deepEqual(normalizeSelectedSaturationCountries(['SA', 'EG', 'SA', 'US']), ['SA', 'EG', 'US']);
});

test('calculates proportional per-country credits cleanly: ads / 50, min 0.02', () => {
  assert.ok(SATURATION_MAX_ADS_PER_COUNTRY >= 1000);
  assert.equal(calculateCountrySaturationCredits(0), 0);
  assert.equal(calculateCountrySaturationCredits(1), 0.02);
  assert.equal(calculateCountrySaturationCredits(5), 0.1);
  assert.equal(calculateCountrySaturationCredits(22), 0.44);
  assert.equal(calculateCountrySaturationCredits(25), 0.5);
  assert.equal(calculateCountrySaturationCredits(50), 1);
  assert.equal(calculateCountrySaturationCredits(73), 1.46);
  assert.equal(calculateCountrySaturationCredits(100), 2);
  assert.equal(calculateCountrySaturationCredits(150), 3);
});

test('handles 1 country (50 ads => 1 credit) and 2 countries (50 + 50 => 2 credits) and 11 countries initial 11 credits', () => {
  const single = calculateTotalSaturationCredits([{ countryCode: 'SA', adCount: 50 }]);
  assert.equal(single.totalAds, 50);
  assert.equal(single.totalCredits, 1);
  assert.equal(single.breakdown[0].saturationPercent, 100);
  assert.equal(single.breakdown[0].level, 'saturated');

  const dual = calculateTotalSaturationCredits([
    { countryCode: 'SA', adCount: 50 },
    { countryCode: 'EG', adCount: 50 },
  ]);
  assert.equal(dual.totalAds, 100);
  assert.equal(dual.totalCredits, 2);

  assert.equal(calculateMaxPossibleSaturationCredits(SATURATION_MAP_COUNTRY_CODES), 11);
  assert.equal(calculateMaxPossibleSaturationCredits(['EG', 'SA', 'AE']), 3);
  assert.equal(computeSaturationPercent(50), 100);
  assert.equal(computeSaturationPercent(0), 0);
});

test('blocks 0 selected countries and blocks insufficient credit balance before starting', () => {
  const zeroCountries = validateSaturationPreCheck({
    selectedCountries: [],
    currentCredits: 100,
  });
  assert.equal(zeroCountries.allowed, false);
  assert.equal(zeroCountries.code, 'NO_COUNTRY_SELECTED');
  assert.equal(zeroCountries.reasonAr, ERROR_SELECT_ONE_COUNTRY_AR);

  const lowBalance = validateSaturationPreCheck({
    selectedCountries: ['EG', 'SA', 'AE'],
    currentCredits: 2,
  });
  assert.equal(lowBalance.allowed, false);
  assert.equal(lowBalance.code, 'INSUFFICIENT_CREDITS');
  assert.equal(lowBalance.reasonAr, ERROR_INSUFFICIENT_CREDITS_AR);
  assert.equal(lowBalance.maxCost, 3);

  const exactBalance = validateSaturationPreCheck({
    selectedCountries: ['EG', 'SA', 'AE'],
    currentCredits: 3,
  });
  assert.equal(exactBalance.allowed, true);
  assert.equal(exactBalance.maxCost, 3);

  const adminUnlimited = validateSaturationPreCheck({
    selectedCountries: ['EG', 'SA', 'AE'],
    currentCredits: 0,
    unlimited: true,
  });
  assert.equal(adminUnlimited.allowed, true);
});

test('builds compound cache key combining product AND sorted selected countries', () => {
  const k1 = buildSaturationCompoundCacheKey('ساعة', ['SA', 'EG']);
  const k2 = buildSaturationCompoundCacheKey('ساعة', ['EG', 'SA']);
  const k3 = buildSaturationCompoundCacheKey('ساعة', ['EG', 'SA', 'AE']);
  const k4 = buildSaturationCompoundCacheKey('حذاء', ['EG', 'SA']);

  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.notEqual(k1, k4);
  assert.equal(k1.startsWith('sat_calc:v2:'), true);
});

test('formats exact Arabic preview, breakdown, total, and credit log strings', () => {
  assert.equal(
    formatSelectionCostPreviewAr(3),
    'اخترت 3 دول - ادفع فقط على قد ما تشوف: 1 كريديت = 50 إعلان (مثلاً 25 إعلان = 0.5 كريديت · الحد الأقصى للدفعة الأولى 3 كريديت)'
  );
  assert.equal(
    formatPreScanSummaryAr({ selectedCount: 3, currentCredits: 100 }),
    'اخترت 3 دول - إعلانات غير محدودة (50 إعلان = 1.00 كريديت بخصم تناسبي حتى 0.02 حد أدنى) - الحد الأقصى الأولي 3 كريديت - رصيدك الحالي 100.00'
  );

  const dual = calculateTotalSaturationCredits([
    { countryCode: 'SA', adCount: 50 },
    { countryCode: 'EG', adCount: 22 },
  ]);
  assert.equal(dual.totalCredits, 1.44);
  assert.equal(
    formatPostScanBreakdownAr(dual.breakdown),
    'السعودية: ظهر 50 إعلان - 1.00 كريديت، مصر: ظهر 22 إعلان - 0.44 كريديت'
  );
  assert.equal(
    formatPostScanTotalAr({ totalAds: 72, totalCredits: 1.44, newBalance: 98.56 }),
    'الإجمالي: ظهر 72 إعلان - تم خصم 1.44 كريديت - رصيدك الجديد 98.56'
  );
  assert.equal(
    formatSaturationCreditLogAr({
      product: 'ساعة',
      countryCodes: ['EG', 'SA'],
      totalAds: 72,
      totalCredits: 1.44,
    }),
    'تشبع - ساعة - الدول: مصر، السعودية - 72 إعلان - خصم 1.44 كريديت'
  );
});
