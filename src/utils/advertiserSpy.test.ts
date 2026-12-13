import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPY_COMPARE_CREDIT_COST,
  SPY_FULL_ADS_CREDIT_COST,
  SPY_PAGES_LIST_CREDIT_COST,
  SPY_PAGE_SEARCH_CREDIT_COST,
  SPY_PROFILE_CREDIT_COST,
  aggregateAdsByPage,
  buildAdvertiserComparison,
  extractPageQueryFromInput,
  searchPageByNameOrUrl,
  searchPagesByProductNiche,
} from './advertiserSpy';
import type { RealAdDoc } from '../types';

const NOW_MS = Date.parse('2026-12-12T12:00:00Z');

function makeAd(overrides: Partial<RealAdDoc> & { id: string }): RealAdDoc {
  return {
    advertiser_name: 'Amelior',
    ad_text: 'سيروم العناية بالبشرة الأصلي بسعر 450 جنيه https://amelior-shop.com/products/serum',
    media_url: null,
    media_type: 'image',
    country: 'EG',
    platform: 'Instagram',
    start_date: '2026-12-10',
    days_running: 2,
    ad_library_url: 'https://www.facebook.com/ads/library/?id=123',
    price: 450,
    currency: 'EGP',
    cod_detected: true,
    category: 'Beauty',
    fetched_by: 'u1',
    ...overrides,
  };
}

test('keeps exact spy credit pricing constants', () => {
  assert.equal(SPY_PAGES_LIST_CREDIT_COST, 1);
  assert.equal(SPY_PAGE_SEARCH_CREDIT_COST, 0);
  assert.equal(SPY_FULL_ADS_CREDIT_COST, 1);
  assert.equal(SPY_PROFILE_CREDIT_COST, 1);
  assert.equal(SPY_COMPARE_CREDIT_COST, 1);
});

test('aggregates multiple ads for the same advertiser and platform into exactly ONE page row', () => {
  const ads: RealAdDoc[] = [
    makeAd({ id: 'a1', advertiser_name: 'Amelior', platform: 'Instagram', start_date: '2025-11-21', days_running: 386 }),
    makeAd({ id: 'a2', advertiser_name: 'Amelior', platform: 'Instagram', start_date: '2026-12-08', days_running: 4 }),
    makeAd({ id: 'a3', advertiser_name: 'Amelior', platform: 'Instagram', start_date: '2026-12-10', days_running: 2 }),
    makeAd({ id: 'b1', advertiser_name: 'Amelior', platform: 'Facebook', start_date: '2026-11-01', days_running: 41 }),
    makeAd({ id: 'c1', advertiser_name: 'كوكو شوبينج', platform: 'Facebook', ad_text: 'عباية شتوي فاخرة بسعر 890 جنيه', start_date: '2026-09-01', days_running: 102 }),
  ];

  const pages = aggregateAdsByPage(ads, NOW_MS);
  assert.equal(pages.length, 3); // Amelior IG + Amelior FB + كوكو FB

  const ameliorIg = pages.find((p) => p.pageName === 'Amelior' && p.platform === 'Instagram');
  assert.ok(ameliorIg);
  assert.equal(ameliorIg.totalAds, 3);
  assert.equal(ameliorIg.longestRunningDays, 386);
  assert.equal(ameliorIg.status, 'active');
  assert.deepEqual(ameliorIg.platforms.sort(), ['Facebook', 'Instagram']);
  assert.ok(ameliorIg.storeLinks.length >= 1);
  assert.equal(ameliorIg.storeLinks[0].storeName, 'amelior-shop.com');
  assert.ok(ameliorIg.productGroups.some((g) => g.badge === 'WINNER'));
});

test('extracts page handles from full Instagram/Facebook/TikTok URLs and supports dual search', () => {
  const parsed = extractPageQueryFromInput('https://instagram.com/amelior');
  assert.equal(parsed.isUrl, true);
  assert.equal(parsed.detectedPlatform, 'Instagram');
  assert.equal(parsed.normalized, 'amelior');

  const pages = aggregateAdsByPage(
    [
      makeAd({ id: 'a1', advertiser_name: 'Amelior', platform: 'Instagram', ad_text: 'سيروم بشرة طبيعي' }),
      makeAd({ id: 'a2', advertiser_name: 'Amelior Care', platform: 'Instagram', ad_text: 'كريم ترطيب' }),
      makeAd({ id: 'b1', advertiser_name: 'نور للعبايات', platform: 'TikTok', country: 'SA', ad_text: 'عبايات خليجية فخمة' }),
    ],
    NOW_MS
  );

  const byUrl = searchPageByNameOrUrl(pages, 'instagram.com/amelior');
  assert.equal(byUrl.exactMatches.length, 2);
  assert.equal(byUrl.exactMatches[0].pageName, 'Amelior');

  const missing = searchPageByNameOrUrl(pages, 'amelioxyz');
  assert.equal(missing.exactMatches.length, 0);

  const niche = searchPagesByProductNiche(pages, {
    query: 'عباية',
    country: 'SA',
    sortBy: 'most_ads',
  });
  assert.equal(niche.length, 1);
  assert.equal(niche[0].pageName, 'نور للعبايات');
});

test('builds advertiser comparison table and highlights winning metrics cleanly', () => {
  const pages = aggregateAdsByPage(
    [
      makeAd({ id: '1', advertiser_name: 'Store A', days_running: 120, start_date: '2026-08-14' }),
      makeAd({ id: '2', advertiser_name: 'Store A', days_running: 60, start_date: '2026-10-13' }),
      makeAd({ id: '3', advertiser_name: 'Store B', days_running: 20, start_date: '2026-11-22' }),
    ],
    NOW_MS
  );

  const rows = buildAdvertiserComparison(pages);
  assert.equal(rows.length, 5);
  const totalAdsRow = rows.find((r) => r.key === 'totalAds');
  assert.ok(totalAdsRow);
  const storeAVal = totalAdsRow.values.find((v) => v.pageId.includes('store a'));
  assert.equal(storeAVal?.isWinner, true);
});
