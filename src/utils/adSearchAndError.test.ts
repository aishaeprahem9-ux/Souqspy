import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_NO_RESULTS_AR,
  FRIENDLY_LOAD_ERROR_AR,
  buildAccurateSearchFeedback,
  computeExactDaysRunning,
  detectStrictCodInText,
  diagnoseHiddenFilters,
  doesAdTextMatchKeyword,
  extractSmartProductPrice,
  filterAndSortAds,
  mergeAndDedupeAds,
  normalizeArabicSearchText,
  parseSafeJsonText,
  resolveAdEffectivePrice,
  sanitizeUserErrorMessage,
} from './adSearchAndError';
import { expandDialectSynonyms } from './arabCountries';
import type { RealAdDoc } from '../types';

function makeAd(overrides: Partial<RealAdDoc> = {}): RealAdDoc {
  return {
    id: 'ad_1',
    advertiser_name: 'متجر النور',
    ad_text: 'ساعة ذكية مضادة للماء مع الدفع عند الاستلام بـ 499 جنيه',
    media_url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
    media_type: 'image',
    country: 'EG',
    platform: 'Facebook',
    start_date: '2026-12-01',
    days_running: 9,
    ad_library_url: 'https://www.facebook.com/ads/library/?id=111222',
    price: 499,
    previous_price: null,
    currency: 'EGP',
    cod_detected: true,
    category: 'Gadgets',
    dialect: 'egyptian',
    video_type: 'Static',
    is_top10: false,
    top10_region: '',
    source: 'apify',
    fetched_by: 'u1',
    ...overrides,
  };
}

test('normalizes Arabic letters (أ/إ/آ -> ا, ة -> ه, ى -> ي) and numerals', () => {
  assert.equal(normalizeArabicSearchText('سَاعَةٌ ذَكِيَّةٌ'), 'ساعه ذكيه');
  assert.equal(normalizeArabicSearchText('أحذية رياضية ٤٥٠'), 'احذيه رياضيه 450');
});

test('strictly rejects unrelated store/category ads (e.g. بنطلون رياضة & طاولة تنس) on حذاء search', () => {
  const shoeTerms = expandDialectSynonyms('حذاء', 'gulf');

  const unrelatedPants = makeAd({
    id: 'bad_1',
    advertiser_name: 'متجر الرياضة — حذاء',
    category: 'Fashion',
    country: 'SA',
    ad_text: 'بنطلون رياضة نسائي مريح للجري والتمارين SAR229',
    ad_library_url: 'https://www.facebook.com/ads/library/?id=777111',
  });
  const unrelatedPingPong = makeAd({
    id: 'bad_2',
    advertiser_name: 'متجر الرياضة',
    category: 'Fashion',
    country: 'SA',
    ad_text: 'طاولة تنس احترافية قابلة للطي بـ 299 SAR',
    ad_library_url: 'https://www.facebook.com/ads/library/?id=777222',
  });
  const validSneakerSynonym = makeAd({
    id: 'ok_1',
    advertiser_name: 'متجر الرياضة',
    category: 'Fashion',
    country: 'SA',
    ad_text: 'كوتشي رياضي مريح للمشي SAR229 والتوصيل مجاني فوق 299 SAR',
    currency: 'SAR',
    price: 299,
    ad_library_url: 'https://www.facebook.com/ads/library/?id=777333',
  });
  const wrongCountryShoe = makeAd({
    id: 'wrong_country',
    country: 'EG',
    category: 'Fashion',
    ad_text: 'شوز رياضي أصلي بـ 350 جنيه',
    ad_library_url: 'https://www.facebook.com/ads/library/?id=777444',
  });

  const result = filterAndSortAds([unrelatedPants, unrelatedPingPong, validSneakerSynonym, wrongCountryShoe], {
    activeSubTab: 'search',
    terms: shoeTerms,
    country: 'SA',
    platformFilter: 'all',
    daysFilter: 0,
    codFilter: 'all',
    categoryFilter: 'Fashion',
    dialectFilter: 'all',
    videoTypeFilter: 'all',
    minPrice: '200',
    maxPrice: '500',
    sortBy: 'most_running',
  });

  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'ok_1');
  // Re-resolved effective price extracts SAR229 instead of threshold 299
  assert.equal(result[0].price, 229);
});

test('ignores time duration phrases like 72 ساعة / خلال 24 ساعة on ساعة search while keeping real watch ads', () => {
  const watchTerms = expandDialectSynonyms('ساعة', 'egyptian');
  assert.equal(doesAdTextMatchKeyword('حماية تدوم لحد 72 ساعة ضد التعرق', watchTerms), false);
  assert.equal(doesAdTextMatchKeyword('تجهيز الطلب خلال 24 ساعة في القاهرة', watchTerms), false);
  assert.equal(doesAdTextMatchKeyword('توصيل خلال ساعة واحدة لجميع المحافظات', watchTerms), false);
  assert.equal(doesAdTextMatchKeyword('ساعة يد ذكية والتوصيل خلال 24 ساعة بـ 499 جنيه', watchTerms), true);
  assert.equal(doesAdTextMatchKeyword('أقوى سمارت ووتش رياضية ضد الماء بـ 650 جنيه', watchTerms), true);
});

test('smartly extracts product price with prefix/suffix currencies and ignores shipping & old strike prices', () => {
  assert.equal(extractSmartProductPrice('عرض اليوم SAR229 مع حقيبة إضافية 299 SAR', 'SAR'), 229);
  assert.equal(extractSmartProductPrice('سعر المنتج 350 ريال والشحن 30 ريال لجميع المدن', 'SAR'), 350);
  assert.equal(extractSmartProductPrice('بدلاً من 450 ريال الآن 280 ريال فقط', 'SAR'), 280);
  assert.equal(extractSmartProductPrice('كوتشي أصلي بسعر ٤٥٠ جنيه والدفع عند الاستلام', 'EGP'), 450);
  assert.equal(extractSmartProductPrice('التوصيل 25 ريال والشحن مجاني فوق 500 ريال', 'SAR'), null);

  // resolveAdEffectivePrice corrects stale stored wrong price
  const fixedPrice = resolveAdEffectivePrice({
    ad_text: 'شوز جري SAR229 — شحن مجاني للطلبات فوق 299 SAR',
    price: 299,
    previous_price: null,
    currency: 'SAR',
  });
  assert.equal(fixedPrice, 229);
});

test('diagnoseHiddenFilters pinpoints exact filter(s) hiding valid keyword results', () => {
  const shoeAds = [
    makeAd({
      id: 's1',
      country: 'SA',
      category: 'Fashion',
      ad_text: 'شوز طبي مريح بسعر 180 ريال',
      price: 180,
      currency: 'SAR',
    }),
  ];
  const diagnosis = diagnoseHiddenFilters(shoeAds, {
    activeSubTab: 'search',
    terms: expandDialectSynonyms('حذاء', 'gulf'),
    country: 'SA',
    platformFilter: 'all',
    daysFilter: 0,
    codFilter: 'all',
    categoryFilter: 'Fashion',
    dialectFilter: 'all',
    videoTypeFilter: 'all',
    minPrice: '200',
    maxPrice: '500',
    sortBy: 'most_running',
  });
  assert.equal(diagnosis.keywordAndCountryMatches, 1);
  assert.equal(diagnosis.blockers.length, 1);
  assert.equal(diagnosis.blockers[0].key, 'price');
  assert.equal(diagnosis.blockers[0].countIfRemoved, 1);
});

test('never reports 20 displayed ads when displayedCount is 0 and uses required empty copy', () => {
  const hiddenMsg = buildAccurateSearchFeedback({
    isRtl: true,
    displayedCount: 0,
    rawReturnedCount: 20,
    fromCache: false,
    creditsDeducted: 1,
    hiddenByFilters: {
      keywordAndCountryMatches: 3,
      crossCountryKeywordMatches: 0,
      blockers: [{ key: 'price', labelAr: 'فلتر السعر (200 - 500)', labelEn: 'Price', countIfRemoved: 3 }],
    },
  });
  assert.equal(hiddenMsg.includes('تم عرض 20'), false);
  assert.equal(hiddenMsg.includes('تم عرض 0'), true);
  assert.equal(hiddenMsg.includes('فلتر السعر'), true);

  const emptyMsg = buildAccurateSearchFeedback({
    isRtl: true,
    displayedCount: 0,
    rawReturnedCount: 0,
    fromCache: false,
    creditsDeducted: 0,
  });
  assert.equal(emptyMsg.includes(EMPTY_NO_RESULTS_AR), true);

  const okMsg = buildAccurateSearchFeedback({
    isRtl: true,
    displayedCount: 18,
    rawReturnedCount: 20,
    fromCache: false,
    creditsDeducted: 1,
  });
  assert.equal(okMsg.includes('تم عرض 18 إعلان حقيقي'), true);
});

test('dedupes merged live ads and Firestore ads without duplicates', () => {
  const liveAd = makeAd({ id: 'live_1' });
  const fsAd = makeAd({ id: 'fs_1' });
  const another = makeAd({
    id: 'fs_2',
    ad_library_url: 'https://www.facebook.com/ads/library/?id=999000',
  });

  const merged = mergeAndDedupeAds([liveAd], [fsAd, another]);
  assert.equal(merged.length, 2);
});

test('parseSafeJsonText handles <!doctype html> gracefully without SyntaxError', () => {
  const htmlRes = parseSafeJsonText('<!doctype html><html><body>502 Bad Gateway</body></html>');
  assert.equal(htmlRes.isHtmlOrInvalid, true);
  assert.equal(htmlRes.data, null);

  const okRes = parseSafeJsonText<{ ok: boolean }>('{"ok":true}');
  assert.equal(okRes.isHtmlOrInvalid, false);
  assert.deepEqual(okRes.data, { ok: true });
});

test('sanitizeUserErrorMessage replaces raw HTML/JSON/network errors with friendly Arabic message', () => {
  assert.equal(
    sanitizeUserErrorMessage(new SyntaxError(`Unexpected token '<', "<!doctype ..." is not valid JSON`)),
    FRIENDLY_LOAD_ERROR_AR
  );
  assert.equal(sanitizeUserErrorMessage(new Error('Failed to fetch')), FRIENDLY_LOAD_ERROR_AR);
  assert.equal(sanitizeUserErrorMessage(new Error('HTTP 504 Gateway Timeout')), FRIENDLY_LOAD_ERROR_AR);
  assert.equal(
    sanitizeUserErrorMessage('رصيدك خلص، جدد باقتك عبر واتساب'),
    'رصيدك خلص، جدد باقتك عبر واتساب'
  );
});

test('computeExactDaysRunning calculates exact day diff from start_date to nowMs instead of trusting stale days_running', () => {
  const nowMs = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(computeExactDaysRunning('2026-12-09', 99, nowMs), 1);
  assert.equal(computeExactDaysRunning('2026-12-03', 2, nowMs), 7);
  assert.equal(computeExactDaysRunning('2026-12-02', 5, nowMs), 8);
  assert.equal(computeExactDaysRunning('2026-07-09', 7, nowMs), 154);
  assert.equal(computeExactDaysRunning('', 12, nowMs), 12);
});

test('strictly enforces 1..daysFilter ceiling (hides 8-day and 154-day ads on 7-day filter) and sorts most_running within range', () => {
  const nowMs = Date.parse('2026-12-10T12:00:00Z');
  const shoeTerms = expandDialectSynonyms('حذاء', 'gulf');

  const ad1Day = makeAd({
    id: 'd1',
    country: 'SA',
    category: 'Fashion',
    start_date: '2026-12-09',
    days_running: 1,
    ad_text: 'حذاء رياضي كوتشي بسعر 250 ريال الدفع عند الاستلام',
    price: 250,
    currency: 'SAR',
  });
  const ad6Days = makeAd({
    id: 'd6',
    country: 'SA',
    category: 'Fashion',
    start_date: '2026-12-04',
    days_running: 6,
    ad_text: 'شوز جري مريح بسعر 320 ريال الدفع عند الاستلام',
    price: 320,
    currency: 'SAR',
  });
  const ad7Days = makeAd({
    id: 'd7',
    country: 'SA',
    category: 'Fashion',
    start_date: '2026-12-03',
    days_running: 7,
    ad_text: 'جزمة طبية للمشي بسعر 400 ريال عند الاستلام',
    price: 400,
    currency: 'SAR',
  });
  const ad8Days = makeAd({
    id: 'd8',
    country: 'SA',
    category: 'Fashion',
    start_date: '2026-12-02',
    days_running: 3, // stale cached days_running must NOT trick filter!
    ad_text: 'كوتشي كلاسيك بسعر 280 ريال الدفع عند الاستلام',
    price: 280,
    currency: 'SAR',
  });
  const ad154Days = makeAd({
    id: 'd154',
    country: 'SA',
    category: 'Fashion',
    start_date: '2026-07-09',
    days_running: 154,
    ad_text: 'حذاء فخم بسعر 350 ريال الدفع عند الاستلام',
    price: 350,
    currency: 'SAR',
  });

  const baseOpts = {
    activeSubTab: 'search' as const,
    terms: shoeTerms,
    country: 'SA',
    platformFilter: 'all' as const,
    codFilter: 'all' as const,
    categoryFilter: 'Fashion',
    dialectFilter: 'all',
    videoTypeFilter: 'all',
    minPrice: '200',
    maxPrice: '500',
    sortBy: 'most_running' as const,
    nowMs,
  };

  const sevenDays = filterAndSortAds([ad1Day, ad6Days, ad7Days, ad8Days, ad154Days], {
    ...baseOpts,
    daysFilter: 7,
  });
  assert.deepEqual(
    sevenDays.map((a) => [a.id, a.days_running]),
    [
      ['d7', 7],
      ['d6', 6],
      ['d1', 1],
    ]
  );

  const thirtyDays = filterAndSortAds([ad1Day, ad6Days, ad7Days, ad8Days, ad154Days], {
    ...baseOpts,
    daysFilter: 30,
  });
  assert.deepEqual(
    thirtyDays.map((a) => a.id),
    ['d8', 'd7', 'd6', 'd1']
  );

  const anyDays = filterAndSortAds([ad1Day, ad6Days, ad7Days, ad8Days, ad154Days], {
    ...baseOpts,
    daysFilter: 0,
  });
  assert.deepEqual(
    anyDays.map((a) => a.id),
    ['d154', 'd8', 'd7', 'd6', 'd1']
  );
});

test('detectStrictCodInText does not mark free-shipping-only ads as COD', () => {
  assert.equal(detectStrictCodInText('حذاء رياضي 299 ريال شحن مجاني للجميع'), false);
  assert.equal(detectStrictCodInText('حذاء رياضي 299 ريال التوصيل مجاني الدفع اونلاين'), false);
  assert.equal(detectStrictCodInText('حذاء رياضي 299 ريال الدفع عند الاستلام'), true);
  assert.equal(detectStrictCodInText('Sneakers SAR 250 Cash on Delivery available'), true);
});

test('enforces strict AND across all 8 filters simultaneously for حذاء / SA / 7d / 200-500 / COD yes / Fashion / UGC / gulf', () => {
  const nowMs = Date.parse('2026-12-10T12:00:00Z');
  const shoeTerms = expandDialectSynonyms('حذاء', 'gulf');

  const perfectMatch = makeAd({
    id: 'perfect',
    country: 'SA',
    platform: 'TikTok',
    start_date: '2026-12-06',
    days_running: 4,
    ad_text: 'حذاء رياضي رجالي مريح بسعر 349 ريال الدفع عند الاستلام',
    price: 349,
    currency: 'SAR',
    cod_detected: true,
    category: 'Fashion',
    dialect: 'gulf',
    video_type: 'UGC',
  });

  const failDays = makeAd({ ...perfectMatch, id: 'fail_days', start_date: '2026-11-01', days_running: 39 });
  const failCountry = makeAd({ ...perfectMatch, id: 'fail_country', country: 'EG' });
  const failPriceLow = makeAd({
    ...perfectMatch,
    id: 'fail_price_low',
    ad_text: 'حذاء رياضي بسعر 199 ريال الدفع عند الاستلام',
    price: 199,
  });
  const failPriceHigh = makeAd({
    ...perfectMatch,
    id: 'fail_price_high',
    ad_text: 'حذاء رياضي بسعر 501 ريال الدفع عند الاستلام',
    price: 501,
  });
  const failCodFreeShipOnly = makeAd({
    ...perfectMatch,
    id: 'fail_cod',
    ad_text: 'حذاء رياضي بسعر 349 ريال شحن مجاني فقط',
    cod_detected: true, // even stale true gets corrected!
  });
  const failCategory = makeAd({ ...perfectMatch, id: 'fail_cat', category: 'Gadgets' });
  const failFormat = makeAd({ ...perfectMatch, id: 'fail_fmt', video_type: 'Static' });
  const failDialect = makeAd({ ...perfectMatch, id: 'fail_dialect', dialect: 'egyptian' });
  const failKeyword = makeAd({
    ...perfectMatch,
    id: 'fail_kw',
    ad_text: 'تيشيرت قطن فاخر بسعر 349 ريال الدفع عند الاستلام',
  });

  const filtered = filterAndSortAds(
    [
      perfectMatch,
      failDays,
      failCountry,
      failPriceLow,
      failPriceHigh,
      failCodFreeShipOnly,
      failCategory,
      failFormat,
      failDialect,
      failKeyword,
    ],
    {
      activeSubTab: 'search',
      terms: shoeTerms,
      country: 'SA',
      platformFilter: 'all',
      daysFilter: 7,
      codFilter: 'yes',
      categoryFilter: 'Fashion',
      dialectFilter: 'gulf',
      videoTypeFilter: 'UGC',
      minPrice: '200',
      maxPrice: '500',
      sortBy: 'most_running',
      nowMs,
    }
  );

  assert.deepEqual(
    filtered.map((a) => a.id),
    ['perfect']
  );
});

test('diagnoseHiddenFilters detects both single days blocker and multi-filter simultaneous conflicts', () => {
  const nowMs = Date.parse('2026-12-10T12:00:00Z');
  const oldExpensiveShoe = makeAd({
    id: 'old_1',
    country: 'SA',
    category: 'Fashion',
    video_type: 'Static',
    start_date: '2026-10-01',
    days_running: 70,
    ad_text: 'حذاء جلدي بسعر 150 ريال',
    price: 150,
    currency: 'SAR',
  });

  const diagnosis = diagnoseHiddenFilters([oldExpensiveShoe], {
    activeSubTab: 'search',
    terms: expandDialectSynonyms('حذاء', 'gulf'),
    country: 'SA',
    platformFilter: 'all',
    daysFilter: 7,
    codFilter: 'all',
    categoryFilter: 'Fashion',
    dialectFilter: 'all',
    videoTypeFilter: 'UGC',
    minPrice: '200',
    maxPrice: '500',
    sortBy: 'most_running',
    nowMs,
  });

  assert.equal(diagnosis.keywordAndCountryMatches, 1);
  const keys = diagnosis.blockers.map((b) => b.key);
  assert.equal(keys.includes('days'), true);
  assert.equal(keys.includes('price'), true);
  assert.equal(keys.includes('videoType'), true);
  const daysBlocker = diagnosis.blockers.find((b) => b.key === 'days');
  assert.equal(daysBlocker?.labelAr.includes('1 - 7 يوم'), true);
});

test('matches multi-word product terms across separated tokens while rejecting unrelated partial matches', () => {
  const earbudsTerms = expandDialectSynonyms('سماعة بلوتوث', 'egyptian');
  assert.equal(
    doesAdTextMatchKeyword('أحدث سماعة أذن لاسلكية تعمل بتقنية بلوتوث 5.3 مع ميكروفون', earbudsTerms),
    true
  );
  assert.equal(
    doesAdTextMatchKeyword('مكبر صوت بلوتوث محمول للشاطئ والسفر', earbudsTerms),
    false
  );

  const whiteningTerms = expandDialectSynonyms('كريم تفتيح', 'gulf');
  assert.equal(
    doesAdTextMatchKeyword('أقوى كريم طبيعي لتفتيح البشرة وإزالة البقع', whiteningTerms),
    true
  );
  assert.equal(
    doesAdTextMatchKeyword('كريم مرطب للقدمين باليوريا والشيا', whiteningTerms),
    false
  );
});


