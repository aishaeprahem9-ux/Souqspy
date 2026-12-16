import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_TREND_ADS_REQUIRED,
  TREND_COUNTRY_OPTIONS,
  TREND_PREDICTOR_CREDIT_COST,
  calculateRealTrendForecast,
  extractProductNameFromAd,
  getTrendPredictionStatus,
} from './trendPredictor';
import type { RealAdDoc } from '../types';

const NOW_MS = Date.parse('2026-12-11T12:00:00Z');

function makeRealAd(overrides: Partial<RealAdDoc> & { product_name?: string } = {}): RealAdDoc & { product_name?: string } {
  return {
    id: `ad_${Math.random().toString(36).slice(2, 9)}`,
    advertiser_name: 'متجر الأناقة',
    ad_text: 'ساعة ذكية الترا مقاومة للماء عرض اليوم بسعر 199 ريال والدفع عند الاستلام',
    media_url: null,
    media_type: 'image',
    country: 'SA',
    platform: 'Facebook',
    start_date: '2026-12-08',
    days_running: 3,
    ad_library_url: 'https://www.facebook.com/ads/library/?id=123',
    price: 199,
    previous_price: null,
    currency: 'SAR',
    cod_detected: true,
    category: 'Electronics',
    dialect: 'gulf',
    video_type: 'UGC',
    is_top10: false,
    top10_region: '',
    source: 'apify',
    fetched_by: 'test_uid',
    ...overrides,
  };
}

test('TREND_COUNTRY_OPTIONS includes exact 20 countries including Turkey plus All Arab Countries', () => {
  assert.equal(TREND_COUNTRY_OPTIONS.length, 21);
  const codes = TREND_COUNTRY_OPTIONS.map((c) => c.code);
  const expected = [
    'ALL', 'EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'MA', 'DZ',
    'IQ', 'TN', 'YE', 'LB', 'SY', 'PS', 'SD', 'LY', 'MR', 'TR',
  ];
  assert.deepEqual(codes, expected);
  assert.equal(TREND_COUNTRY_OPTIONS.find((c) => c.code === 'ALL')?.nameAr, 'كل الدول العربية');
  assert.equal(TREND_COUNTRY_OPTIONS.find((c) => c.code === 'TR')?.nameAr, 'تركيا');
  assert.equal(TREND_PREDICTOR_CREDIT_COST, 10);
});

test('extractProductNameFromAd extracts clean product titles from real ad_text without fake lists', () => {
  assert.equal(
    extractProductNameFromAd(makeRealAd({ ad_text: 'ساعة ذكية الترا مقاومة للماء بسعر 199 ريال' })).name,
    'ساعة ذكية'
  );
  assert.equal(
    extractProductNameFromAd(makeRealAd({ ad_text: 'كوتشي رياضي أصلي مريح للجري اطلب الآن' })).name,
    'حذاء رياضي'
  );
  assert.equal(
    extractProductNameFromAd(
      makeRealAd({ ad_text: 'حامل جوال مغناطيسي للسيارة — توصيل مجاني والدفع عند الاستلام' })
    ).name,
    'حامل جوال مغناطيسي للسيارة'
  );
  assert.equal(
    extractProductNameFromAd(makeRealAd({ product_name: 'مطحنة قهوة محمولة', ad_text: 'عرض اليوم' })).name,
    'مطحنة قهوة محمولة'
  );
});

test('prediction status thresholds map >=70 Exploding, >=50 Rising, >=30 Stable, <30 Declining', () => {
  assert.equal(getTrendPredictionStatus(70).label, '🔥 سينفجر');
  assert.equal(getTrendPredictionStatus(88).label, '🔥 سينفجر');
  assert.equal(getTrendPredictionStatus(69).label, '📈 صاعد');
  assert.equal(getTrendPredictionStatus(50).label, '📈 صاعد');
  assert.equal(getTrendPredictionStatus(49).label, '➡️ مستقر');
  assert.equal(getTrendPredictionStatus(30).label, '➡️ مستقر');
  assert.equal(getTrendPredictionStatus(29).label, '📉 هابط');
  assert.equal(getTrendPredictionStatus(0).label, '📉 هابط');
});

test('calculateRealTrendForecast filters strictly by country and returns insufficient_data with exact count', () => {
  const ads = [
    makeRealAd({ country: 'SA', ad_text: 'ساعة ذكية أصلية' }),
    makeRealAd({ country: 'SA', ad_text: 'عباية خليجية فاخرة' }),
    makeRealAd({ country: 'SA', ad_text: 'عطر عود فاخر' }),
    makeRealAd({ country: 'QA', ad_text: 'حذاء رياضي جلد' }),
  ];

  const kwRes = calculateRealTrendForecast(ads, 'KW', { nowMs: NOW_MS });
  assert.equal(kwRes.status, 'insufficient_data');
  if (kwRes.status === 'insufficient_data') {
    assert.equal(kwRes.totalAdsFound, 0);
    assert.equal(
      kwRes.messageAr,
      'مفيش إعلانات كفاية في الدولة دي (لقيت 0 إعلان بس)، جرب دولة تانية أو اختار كل الدول'
    );
  }

  const qaRes = calculateRealTrendForecast(ads, 'QA', { nowMs: NOW_MS });
  assert.equal(qaRes.status, 'insufficient_data');
  if (qaRes.status === 'insufficient_data') {
    assert.equal(qaRes.totalAdsFound, 1);
    assert.equal(qaRes.minRequired, MIN_TREND_ADS_REQUIRED);
    assert.ok(qaRes.messageAr.includes('لقيت 1 إعلان بس'));
  }
});

test('calculateRealTrendForecast groups >=65 real multi-country ads, applies exact math, sorts top 10, and differs by country', () => {
  const ads: Array<RealAdDoc & { product_name?: string }> = [];

  // SA: 50 smartwatch ads (45 recent <7d @ 3d, 5 older @ 20d) => growth=90%, avgDays=4.7
  // Wait: let's make 1 product hit >=70 (`50*0.4 + 100*0.4 + 50*0.2 = 20 + 40 + 10 = 70`),
  // another >=50, another >=30, another <30, plus 8 more products (total > 10 products in SA)
  // Exploding product in SA: 55 ads with mixed days so growth=90.9%, avg=40 -> 22 + 36.36 + 8 = 66,
  // or 35 ads @ avgDays 75 with 30 <7d? Better: 50 ads (45 @ 4 days + 5 @ 300 days -> growth=90%, avg=33.6 => 20+36+6.72=63),
  // To hit 70+ naturally: 50 ads where 45 started 2d ago and 5 started 360d ago -> avgDays = (90+1800)/50 = 37.8 -> 20 + 36 + 7.56 = 64,
  // Wait: 80 ads where 72 are 2d old and 8 are 360d old -> 80*0.4=32, growth=90*0.4=36, avgDays=37.8*0.2=7.56 => 76!
  for (let i = 0; i < 80; i += 1) {
    const isOld = i < 8;
    ads.push(
      makeRealAd({
        id: `sa_watch_${i}`,
        country: 'SA',
        platform: i % 2 === 0 ? 'TikTok' : 'Instagram',
        ad_text: 'ساعة ذكية الترا شاشة أموليد بسعر 199 ريال',
        start_date: isOld ? '2025-12-16' : '2026-12-09', // 360d vs 2d
        days_running: isOld ? 360 : 2,
      })
    );
  }

  // Rising product in SA (Breakout ~50..69): 25 ads, 100% <7d (2d), + avg? 25*0.4 + 100*0.4 + 2*0.2 = 10 + 40 + 0.4 = 50 -> 📈 صاعد!
  for (let i = 0; i < 25; i += 1) {
    ads.push(
      makeRealAd({
        id: `sa_abaya_${i}`,
        country: 'SA',
        platform: 'Instagram',
        ad_text: 'عباية خليجية مطرزة عرض خاص 249 ريال',
        start_date: '2026-12-09',
        days_running: 2,
      })
    );
  }

  // Stable product in SA (Breakout ~30..49): 5 ads, 4 <7d (80% * 0.4 = 32), 1 @ 20d (avg = 5.6 -> 1.12) => ~35 -> ➡️ مستقر
  for (let i = 0; i < 5; i += 1) {
    ads.push(
      makeRealAd({
        id: `sa_perfume_${i}`,
        country: 'SA',
        ad_text: 'عطر عود ملكي فاخر ثبات 24 ساعة',
        start_date: i === 0 ? '2026-11-21' : '2026-12-09',
        days_running: i === 0 ? 20 : 2,
      })
    );
  }

  // Declining product in SA (Breakout < 30): 4 ads all running 40 days (0% <7d) => 4*0.4 + 0 + 40*0.2 = 9.6 -> 10 -> 📉 هابط
  for (let i = 0; i < 4; i += 1) {
    ads.push(
      makeRealAd({
        id: `sa_iron_${i}`,
        country: 'SA',
        ad_text: 'مكواة بخار محمولة للسفر',
        start_date: '2026-11-01',
        days_running: 40,
      })
    );
  }

  // 8 additional unique SA products so total SA products = 12 (verifying Top 10 cap)
  const extraProducts = [
    'حامل جوال مغناطيسي للسيارة',
    'مصباح طاقة شمسية للحديقة',
    'ماكينة حلاقة احترافية',
    'جهاز تنقية الهواء المنزلي',
    'وسادة طبية ميموري فوم',
    'مطحنة بهارات كهربائية',
    'كابل شحن سريع مغناطيسي',
    'مرطب جو بالبخار العطري',
  ];
  extraProducts.forEach((p, idx) => {
    ads.push(
      makeRealAd({
        id: `sa_extra_${idx}`,
        country: 'SA',
        ad_text: `${p} توصيل سريع والدفع عند الاستلام`,
        start_date: '2026-12-06', // 5d (<7d -> growth 100%)
        days_running: 5,
      })
    );
  });

  // Egypt (EG) has completely different products: 10 sneakers ads & 5 skincare ads
  for (let i = 0; i < 10; i += 1) {
    ads.push(
      makeRealAd({
        id: `eg_shoes_${i}`,
        country: 'EG',
        currency: 'EGP',
        price: 650,
        ad_text: 'كوتشي رياضي رجالي أصلي في مصر 650 جنيه',
        start_date: i < 8 ? '2026-12-08' : '2026-11-10',
        days_running: i < 8 ? 3 : 31,
      })
    );
  }

  // Turkey (TR) has 4 hoodie ads
  for (let i = 0; i < 4; i += 1) {
    ads.push(
      makeRealAd({
        id: `tr_hoodie_${i}`,
        country: 'TR',
        currency: 'TRY',
        price: 890,
        ad_text: 'هودي شتوي قطن تركي ثقيل',
        start_date: '2026-12-08',
        days_running: 3,
      })
    );
  }

  assert.ok(ads.length >= 65);

  const saResult = calculateRealTrendForecast(ads, 'SA', { nowMs: NOW_MS });
  assert.equal(saResult.status, 'ok');
  if (saResult.status === 'ok') {
    assert.equal(saResult.countryCode, 'SA');
    assert.equal(saResult.totalAdsAnalyzed, 122);
    assert.equal(saResult.totalProductsGrouped, 12);
    assert.equal(saResult.products.length, 10); // Top 10 cap!

    const watch = saResult.products[0];
    assert.equal(watch.rank, 1);
    assert.equal(watch.productName, 'ساعة ذكية');
    assert.equal(watch.activeAdsCount, 80);
    assert.equal(watch.recentAdsUnder7d, 72);
    assert.equal(watch.growthRate, 90);
    assert.equal(watch.avgDaysRunning, 37.8);
    // 80*0.4 + 90*0.4 + 37.8*0.2 = 32 + 36 + 7.56 = 75.56 -> 76
    assert.equal(watch.breakoutIndex, 76);
    assert.equal(watch.predictionLabel, '🔥 سينفجر');

    const abaya = saResult.products[1];
    assert.equal(abaya.productName, 'عباية نسائية');
    assert.equal(abaya.activeAdsCount, 25);
    assert.equal(abaya.growthRate, 100);
    assert.equal(abaya.breakoutIndex, 50);
    assert.equal(abaya.predictionLabel, '📈 صاعد');

    // Sorted descending by breakoutIndex
    for (let i = 1; i < saResult.products.length; i += 1) {
      assert.ok(saResult.products[i - 1].breakoutIndex >= saResult.products[i].breakoutIndex);
    }
  }

  // Country isolation: EG gives sneakers (not SA watches)
  const egResult = calculateRealTrendForecast(ads, 'EG', { nowMs: NOW_MS });
  assert.equal(egResult.status, 'ok');
  if (egResult.status === 'ok') {
    assert.equal(egResult.totalAdsAnalyzed, 10);
    assert.equal(egResult.products.length, 1);
    assert.equal(egResult.products[0].productName, 'حذاء رياضي');
    assert.equal(egResult.products[0].activeAdsCount, 10);
    assert.equal(egResult.products[0].growthRate, 80);
    assert.equal(egResult.products[0].predictionLabel, '➡️ مستقر');
  }

  // Turkey (TR) works directly
  const trResult = calculateRealTrendForecast(ads, 'TR', { nowMs: NOW_MS });
  assert.equal(trResult.status, 'ok');
  if (trResult.status === 'ok') {
    assert.equal(trResult.countryCode, 'TR');
    assert.equal(trResult.countryNameAr, 'تركيا');
    assert.equal(trResult.products[0].productName, 'هودي شتوي');
  }

  // ALL merges all countries
  const allResult = calculateRealTrendForecast(ads, 'ALL', { nowMs: NOW_MS });
  assert.equal(allResult.status, 'ok');
  if (allResult.status === 'ok') {
    assert.equal(allResult.totalAdsAnalyzed, ads.length);
    assert.equal(allResult.products.length, 10);
  }
});
