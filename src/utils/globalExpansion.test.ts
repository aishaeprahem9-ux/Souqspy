import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTotalSaturationCredits,
  normalizeSelectedSaturationCountries,
} from './saturationCalculator';
import {
  COD_UNAVAILABLE_MSG_AR,
  calculatePrepaidProfit,
  getCodCountryDefaults,
} from './codProfit';
import {
  LANGUAGE_OPTIONS,
  LOCALES,
  getLanguageMeta,
  getLocale,
} from './i18n';
import { buildArabicPdfReportHtml } from './agencyBilling';
import {
  buildGlobalSupplierPlatforms,
  getEstimatedShippingDaysToCountry,
  getSupplierCountryOption,
} from './supplierFinder';
import { calculateRealTrendForecast } from './trendPredictor';
import type { RealAdDoc } from '../types';

test('Test Saturation: USA + France + Brazil + Egypt together returns all 4 countries', () => {
  const selected = normalizeSelectedSaturationCountries(['US', 'FR', 'BR', 'EG']);
  assert.deepEqual(selected, ['US', 'FR', 'BR', 'EG']);

  const res = calculateTotalSaturationCredits([
    { countryCode: 'US', adCount: 45 },
    { countryCode: 'FR', adCount: 22 },
    { countryCode: 'BR', adCount: 8 },
    { countryCode: 'EG', adCount: 31 },
  ]);

  assert.equal(res.breakdown.length, 4);
  assert.deepEqual(
    res.breakdown.map((b) => b.countryCode),
    ['US', 'FR', 'BR', 'EG']
  );
  // 45->1 cr, 22->1 cr, 8->1 cr, 31->1 cr => total 4 credits (50 ads = 1 credit)
  assert.equal(res.totalCredits, 4);
  assert.equal(res.totalAds, 106);
});

test('Test COD: USA shows COD unavailable notice and calculates valid Prepaid profit', () => {
  const us = getCodCountryDefaults('US');
  assert.equal(us.codAvailable, false);
  assert.equal(us.currency, 'USD');
  assert.equal(COD_UNAVAILABLE_MSG_AR, 'COD غير متاح في هذه الدولة، الربح محسوب على الدفع المسبق');

  const prepaid = calculatePrepaidProfit({
    sellingPrice: 50,
    supplierCost: 12,
    shippingCost: us.shippingCost,
    cpa: 8,
    gatewayFeePercent: us.gatewayFeePercent,
    gatewayFeeFixed: us.gatewayFeeFixedLocal,
    refundRatePercent: 3,
  });
  assert.ok(prepaid.profitPerOrder > 0);
  assert.ok(prepaid.gatewayFeePerOrder > 0);
});

test('Test Language: 22 languages registered, German UI + German PDF report render properly', () => {
  assert.equal(LANGUAGE_OPTIONS.length, 22);
  assert.equal(Object.keys(LOCALES).length, 22);

  const deMeta = getLanguageMeta('de');
  assert.equal(deMeta.dir, 'ltr');
  assert.equal(getLocale('de').search.searchBtn, 'Suchen');

  const urMeta = getLanguageMeta('ur');
  assert.equal(urMeta.dir, 'rtl');
  const faMeta = getLanguageMeta('fa');
  assert.equal(faMeta.dir, 'rtl');

  const pdfHtml = buildArabicPdfReportHtml({
    lang: 'de',
    agencyTitle: 'SouqSpy DE',
    clientName: 'Berlin Shop',
    userIdentifier: 'USER-DE-1',
    dateLabel: '2026-12-13',
    analyzedAdsCount: 40,
    favoritesCount: 5,
    competitorsCount: 3,
    connectedStoresCount: 1,
    subscriptionsCount: 1,
    topAds: [],
  });
  assert.ok(pdfHtml.includes('lang="de"'));
  assert.ok(pdfHtml.includes('dir="ltr"'));
  assert.ok(pdfHtml.includes('Markt- und Wettbewerbsanalysebericht'));
});

test('Test Supplier: France returns real shipping time and all 4 global hubs', () => {
  const fr = getSupplierCountryOption('FR');
  assert.equal(fr.code, 'FR');
  assert.equal(getEstimatedShippingDaysToCountry('FR'), 8);
  assert.equal(getEstimatedShippingDaysToCountry('US'), 7);
  assert.equal(getEstimatedShippingDaysToCountry('EG'), 12);

  const hubs = buildGlobalSupplierPlatforms('Smart Watch', 'FR');
  assert.equal(hubs.length, 4);
  assert.deepEqual(
    hubs.map((h) => h.name),
    ['AliExpress', 'Alibaba', 'CJ Dropshipping', 'Zendrop']
  );
  assert.equal(hubs[0].shippingDays, 8);
});

test('Test Trend: Brazil calculates trend strictly from Brazil ads, never Egypt', () => {
  const makeAd = (id: string, country: string, ad_text: string): RealAdDoc => ({
    id,
    country,
    platform: 'Instagram',
    advertiser_name: `Store ${country}`,
    ad_text,
    media_url: 'https://example.com/a.jpg',
    media_type: 'image',
    ad_library_url: 'https://www.facebook.com/ads/library/?id=123',
    fetched_by: 'test',
    start_date: new Date().toISOString(),
    days_running: 3,
    category: 'Fashion',
    price: 99,
    currency: country === 'BR' ? 'BRL' : 'EGP',
    created_at: new Date().toISOString(),
  });

  const ads: RealAdDoc[] = [
    makeAd('br1', 'BR', 'Relógio Inteligente Smartwatch Pro'),
    makeAd('br2', 'BR', 'Relógio Inteligente Smartwatch Pro'),
    makeAd('br3', 'BR', 'Relógio Inteligente Smartwatch Ultra'),
    makeAd('eg1', 'EG', 'عباية خليجية فخمة'),
    makeAd('eg2', 'EG', 'عباية خليجية فخمة'),
    makeAd('eg3', 'EG', 'عباية خليجية فخمة'),
  ];

  const brTrend = calculateRealTrendForecast(ads, 'BR');
  assert.equal(brTrend.status, 'ok');
  if (brTrend.status === 'ok') {
    assert.equal(brTrend.countryCode, 'BR');
    assert.equal(brTrend.totalAdsAnalyzed, 3);
    assert.ok(brTrend.products.every((p) => p.countries.includes('BR') && !p.countries.includes('EG')));
  }
});
