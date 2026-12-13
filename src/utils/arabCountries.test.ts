import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARAB_COUNTRIES,
  INITIAL_ACTIVE_COUNTRY_CODES,
  isArabCountryCode,
  isCountryActiveForScraping,
  getActiveArabCountries,
  expandDialectSynonyms,
  computeSaturationStatus,
  summarizeSaturationHeadline,
  generateArabicMorphVariants,
  hasKnownSynonymGroup,
  sortSaturationResults,
  summarizeSmartSaturation,
} from './arabCountries';

test('contains exactly 22 Arab countries and rejects Global/US', () => {
  assert.equal(ARAB_COUNTRIES.length, 22);
  assert.equal(isArabCountryCode('EG'), true);
  assert.equal(isArabCountryCode('SA'), true);
  assert.equal(isArabCountryCode('KM'), true);
  assert.equal(isArabCountryCode('US'), false);
  assert.equal(isArabCountryCode('GLOBAL'), false);
});

test('starts with 11 initial countries (EG, SA, AE, MA, DZ, QA, KW, BH, IQ, JO, OM) and 11 OFF, supporting individual 22-country toggles', async () => {
  const { resolveEnabledCountries } = await import('./arabCountries');
  const expectedInitial11 = ['EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'MA', 'DZ', 'JO', 'IQ'];
  const expectedOff11 = ['TN', 'LY', 'LB', 'SY', 'PS', 'SD', 'YE', 'MR', 'SO', 'DJ', 'KM'];

  assert.deepEqual([...INITIAL_ACTIVE_COUNTRY_CODES], expectedInitial11);
  assert.deepEqual(resolveEnabledCountries(undefined, false), expectedInitial11);
  assert.equal(resolveEnabledCountries(undefined, true).length, 22);

  // Admin turns TN ON and DZ OFF individually
  const custom = resolveEnabledCountries(['EG', 'SA', 'AE', 'MA', 'TN', 'INVALID']);
  assert.deepEqual(custom, ['EG', 'SA', 'AE', 'MA', 'TN']);
  assert.equal(getActiveArabCountries(custom).length, 5);
  assert.equal(isCountryActiveForScraping('TN', custom), true);
  assert.equal(isCountryActiveForScraping('DZ', custom), false);

  // Legacy boolean / initial mode verifies 11 ON and 11 OFF
  assert.equal(getActiveArabCountries(false).length, 11);
  assert.equal(getActiveArabCountries(true).length, 22);
  for (const onCode of expectedInitial11) {
    assert.equal(isCountryActiveForScraping(onCode, false), true, `${onCode} should be ON initially`);
  }
  for (const offCode of expectedOff11) {
    assert.equal(isCountryActiveForScraping(offCode, false), false, `${offCode} should be OFF initially`);
    assert.equal(isCountryActiveForScraping(offCode, true), true, `${offCode} should be ON when expanded to 22`);
  }
});

test('expands dialect synonyms accurately across حذاء، ساعة، شنطة، عباية، هودي، سماعة بلوتوث، مكواة، مجفف شعر', () => {
  const expandedIron = expandDialectSynonyms('مكواة');
  assert.equal(expandedIron.includes('سيشوار'), true);
  assert.equal(expandedIron.includes('ليسور'), true);
  assert.equal(expandedIron.includes('كاوية'), true);

  const hairDryer = expandDialectSynonyms('مجفف شعر', 'gulf');
  assert.equal(hairDryer.includes('استشوار'), true);
  assert.equal(hairDryer.includes('سيشوار'), true);
  assert.equal(hairDryer.includes('hair dryer'), true);

  const shoesGulf = expandDialectSynonyms('حذاء', 'gulf');
  assert.equal(shoesGulf.includes('كوتشي'), true);
  assert.equal(shoesGulf.includes('جزمة'), true);
  assert.equal(shoesGulf.includes('شوز'), true);
  assert.equal(shoesGulf.includes('سبادري'), true);

  const watchesEg = expandDialectSynonyms('ساعة', 'egyptian');
  assert.equal(watchesEg.includes('ووتش'), true);
  assert.equal(watchesEg.includes('ساعات'), true);
  assert.equal(watchesEg.includes('سمارت ووتش'), true);

  const bagsAe = expandDialectSynonyms('شنطة', 'gulf');
  assert.equal(bagsAe.includes('حقيبة'), true);
  assert.equal(bagsAe.includes('باج'), true);

  const abayaGulf = expandDialectSynonyms('عباية', 'gulf');
  assert.equal(abayaGulf.includes('عبايات'), true);
  assert.equal(abayaGulf.includes('دراعة'), true);
  assert.equal(abayaGulf.includes('قفطان'), true);

  // هودي must stay cleanly separated from قميص/تيشيرت
  const hoodieTerms = expandDialectSynonyms('هودي', 'egyptian');
  assert.equal(hoodieTerms.includes('سويت شيرت'), true);
  assert.equal(hoodieTerms.includes('هودي اوفر سايز'), true);
  assert.equal(hoodieTerms.includes('قميص'), false);

  const earbudsTerms = expandDialectSynonyms('سماعة بلوتوث', 'egyptian');
  assert.equal(earbudsTerms.includes('ايربودز'), true);
  assert.equal(earbudsTerms.includes('سماعة لاسلكية'), true);
  assert.equal(earbudsTerms.includes('صب'), false);

  assert.equal(hasKnownSynonymGroup('سماعة بلوتوث'), true);
  assert.equal(hasKnownSynonymGroup('جهاز قياس السكر بالليزر'), false);
});

test('generates Arabic morphological singular/plural and definite article variants for unseen products', () => {
  const variants = generateArabicMorphVariants('مقلاة');
  assert.equal(variants.includes('المقلاة'), true);
  assert.equal(variants.includes('مقلاات'), true);

  const multiWord = generateArabicMorphVariants('فرشاة تنظيف');
  assert.equal(multiWord.includes('فرشاات تنظيف'), true);
  assert.equal(multiWord.includes('فرشاة التنظيف'), true);
});

test('calculates saturation levels, sorts ascending (lowest first), and generates smart recommendation only after scan finishes', () => {
  const opp = computeSaturationStatus('AE', 6);
  const crowd = computeSaturationStatus('SA', 30);
  const sat = computeSaturationStatus('EG', 45);
  assert.equal(opp.level, 'opportunity');
  assert.equal(crowd.level, 'crowded');
  assert.equal(sat.level, 'saturated');
  assert.equal(summarizeSaturationHeadline([sat, opp]), 'مشبع في مصر، فرصة في الإمارات');

  const sorted = sortSaturationResults([sat, crowd, opp]);
  assert.deepEqual(
    sorted.map((r) => [r.countryCode, r.adCount]),
    [
      ['AE', 6],
      ['SA', 30],
      ['EG', 45],
    ]
  );

  // During active scanning, Golden Opportunity is NOT prematurely declared
  const scanningSummary = summarizeSmartSaturation({
    product: 'عباية',
    results: [crowd, opp],
    totalCountries: 11,
    isScanning: true,
    isRtl: true,
  });
  assert.equal(scanningSummary.goldenCountryCode, null);
  assert.equal(scanningSummary.headline.includes('جاري حساب التشبع'), true);

  // After scan finishes, lowest verified country is Golden Opportunity with actionable recommendation
  const finalSummary = summarizeSmartSaturation({
    product: 'عباية',
    results: [crowd, opp],
    totalCountries: 11,
    isScanning: false,
    isRtl: true,
  });
  assert.equal(finalSummary.goldenCountryCode, 'AE');
  assert.equal(finalSummary.headline.includes('الإمارات'), true);
  assert.equal(finalSummary.recommendation?.includes('السعودية مزدحمة في عباية (30 إعلان)، جرب الإمارات (6 إعلان)'), true);

  // When every market hits the 30-ad ceiling, do NOT crown one of them as Golden Opportunity
  const all30 = summarizeSmartSaturation({
    product: 'عباية',
    results: [computeSaturationStatus('SA', 30), computeSaturationStatus('EG', 30)],
    totalCountries: 2,
    isScanning: false,
    isRtl: true,
  });
  assert.equal(all30.goldenCountryCode, null);
  assert.equal(all30.headline.includes('منافسة مرتفعة'), true);
});
