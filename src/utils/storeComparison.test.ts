import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_COMPARED_COMPETITORS,
  buildCompetitorStoresFromAds,
  buildStoreVsCompetitorComparison,
  formatApifyAgeAr,
  searchCompetitorStores,
  type MyStoreSnapshot,
} from './storeComparison';
import type { RealAdDoc } from '../types';

const nowMs = Date.UTC(2026, 11, 12);
const daysAgoIso = (d: number) => new Date(nowMs - d * 86400000).toISOString();

const SAMPLE_ADS: RealAdDoc[] = [
  {
    id: 'c1',
    platform: 'Instagram',
    country: 'EG',
    advertiser_name: 'Amelior Store',
    ad_text: 'كريم تفتيح البشرة الفوري بسعر 240 جنيه اطلب الآن https://amelior-eg.com/products/cream',
    price: 240,
    currency: 'EGP',
    media_type: 'video',
    media_url: '',
    ad_library_url: 'https://facebook.com/ads/library/?id=c1',
    cod_detected: true,
    category: 'Beauty',
    start_date: daysAgoIso(25),
    days_running: 25,
    fetched_by: 'test',
    created_at: daysAgoIso(25),
  },
  {
    id: 'c2',
    platform: 'Instagram',
    country: 'EG',
    advertiser_name: 'Amelior Store',
    ad_text: 'سيروم الهيالورونيك الجديد بالكامل بسعر 190 جنيه https://amelior-eg.com/products/serum',
    price: 190,
    currency: 'EGP',
    media_type: 'image',
    media_url: '',
    ad_library_url: 'https://facebook.com/ads/library/?id=c2',
    cod_detected: true,
    category: 'Beauty',
    start_date: daysAgoIso(10),
    days_running: 10,
    fetched_by: 'test',
    created_at: daysAgoIso(10),
  },
  {
    id: 'c3',
    platform: 'Instagram',
    country: 'EG',
    advertiser_name: 'Amelior Store',
    ad_text: 'كريم تفتيح البشرة الفوري عرض الشتاء https://amelior-eg.com/products/cream',
    price: 240,
    currency: 'EGP',
    media_type: 'video',
    media_url: '',
    ad_library_url: 'https://facebook.com/ads/library/?id=c3',
    cod_detected: true,
    category: 'Beauty',
    start_date: daysAgoIso(5),
    days_running: 5,
    fetched_by: 'test',
    created_at: daysAgoIso(5),
  },
];

const MY_STORE: MyStoreSnapshot = {
  storeId: 'my_1',
  platform: 'shopify',
  storeName: 'متجر جمالي',
  domain: 'jamali-store.myshopify.com',
  logoUrl: null,
  currency: 'EGP',
  country: 'EG',
  status: 'connected',
  lastSyncedAt: daysAgoIso(0),
  productsCount: 1,
  products: [
    {
      id: 'p1',
      name: 'كريم تفتيح البشرة',
      price: 300,
      stock: 42,
      imageUrl: null,
      productUrl: 'https://jamali-store.myshopify.com/products/cream',
      currency: 'EGP',
    },
  ],
  ordersLast7Days: 12,
  ordersLast30Days: 48,
  revenueLast7Days: 3600,
  revenueLast30Days: 14400,
  lastOrderAt: daysAgoIso(0),
  linkedActiveAds: 1,
  linkedLongestAdDays: 12,
  linkedNewAds30d: 1,
  linkedAdFrequencyDays: 15,
};

test('keeps max 3 compared competitors constant', () => {
  assert.equal(MAX_COMPARED_COMPETITORS, 3);
});

test('aggregates public Apify ads into competitor store snapshots and searches by page, domain, and product', () => {
  const competitors = buildCompetitorStoresFromAds(SAMPLE_ADS, nowMs);
  assert.equal(competitors.length, 1);
  assert.equal(competitors[0].domain, 'amelior-eg.com');
  assert.equal(competitors[0].totalActiveAds, 3);
  assert.equal(competitors[0].growthBadge, 'expanding');
  assert.equal(competitors[0].isDataStaleOver24h, true);

  assert.equal(searchCompetitorStores(competitors, 'Amelior').length, 1);
  assert.equal(searchCompetitorStores(competitors, 'amelior-eg.com').length, 1);
  assert.equal(searchCompetitorStores(competitors, 'سيروم').length, 1);
  assert.equal(searchCompetitorStores(competitors, 'غير_موجود').length, 0);
});

test('builds Store vs Competitor comparison with price diff, 14d opportunities, evidence links, and 3 actionable Arabic insights', () => {
  const [comp] = buildCompetitorStoresFromAds(SAMPLE_ADS, nowMs);
  const result = buildStoreVsCompetitorComparison(MY_STORE, comp);

  // Matching cream product: mine 300 vs competitor 240 => +60 => pricier
  assert.equal(result.priceComparisons.length, 1);
  assert.equal(result.priceComparisons[0].difference, 60);
  assert.equal(result.priceComparisons[0].badge, 'pricier');
  assert.equal(result.priceComparisons[0].winner, 'competitor');
  assert.equal(result.priceComparisons[0].evidenceAdUrl, 'https://facebook.com/ads/library/?id=c1');

  // Serum is new (10d) and missing from my store => opportunity with real ad evidence URL
  assert.equal(result.newCompetitorProducts.length, 1);
  assert.ok(result.newCompetitorProducts[0].name.includes('سيروم'));
  assert.equal(result.newCompetitorProducts[0].evidenceAdUrl, 'https://facebook.com/ads/library/?id=c2');

  // Metric rows include real Facebook Ad Library evidence links
  assert.ok(result.metricRows.every((r) => r.evidenceAdUrl?.startsWith('https://facebook.com/ads/library/')));

  // Data source verification log
  assert.equal(result.dataSourceLog.totalAdsFoundInApify, 3);
  assert.equal(result.dataSourceLog.isStaleOver24h, true);

  // Always generates 3 actionable Arabic insights from real data
  assert.equal(result.aiInsightsAr.length, 3);
  assert.ok(result.aiInsightsAr.some((i) => i.includes('60 جنيه')));
});

test('formats Apify sync age cleanly in Arabic', () => {
  assert.equal(formatApifyAgeAr(0), 'أقل من دقيقة');
  assert.equal(formatApifyAgeAr(5), '5 دقائق');
  assert.equal(formatApifyAgeAr(120), 'ساعتين');
  assert.equal(formatApifyAgeAr(2880), 'يومين');
});
