import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APIFY_ACTOR_PRICING,
  BACKUP_APIFY_ACTOR,
  BACKUP_APIFY_ACTOR_SLUG,
  FORBIDDEN_EXPENSIVE_ACTOR,
  MAX_ADS_PER_SEARCH,
  PRIMARY_APIFY_ACTOR,
  PRIMARY_APIFY_ACTOR_SLUG,
  normalizeAdSearchLimit,
  searchRealAds,
} from './adsProvider.ts';

test('configures exact required Apify actors and forbids expensive apify/facebook-ads-scraper', () => {
  assert.equal(PRIMARY_APIFY_ACTOR, 'automation-lab/facebook-ads-library');
  assert.equal(PRIMARY_APIFY_ACTOR_SLUG, 'automation-lab~facebook-ads-library');
  assert.equal(BACKUP_APIFY_ACTOR, 'harshmaur/facebook-ads-library-scraper');
  assert.equal(BACKUP_APIFY_ACTOR_SLUG, 'harshmaur~facebook-ads-library-scraper');
  assert.equal(FORBIDDEN_EXPENSIVE_ACTOR, 'apify/facebook-ads-scraper');
  assert.equal(APIFY_ACTOR_PRICING.primary.starterPer1kUsd, 0.5);
  assert.equal(APIFY_ACTOR_PRICING.primary.freePer1kUsd, 0.575);
  assert.equal(APIFY_ACTOR_PRICING.primary.builtInProxy, true);
  assert.equal(APIFY_ACTOR_PRICING.backup.starterPer1kUsd, 0.5);
});

test('uses automation-lab/facebook-ads-library primary without proxy endpoints or forbidden actor', async () => {
  const calledUrls: string[] = [];
  const mockFetch: typeof fetch = (async (url: RequestInfo | URL) => {
    const str = String(url);
    calledUrls.push(str);
    return new Response(
      JSON.stringify([
        {
          page_name: 'متجر السعادة',
          ad_text: 'مكواة بخار أصلية 450 جنيه والدفع عند الاستلام',
          ad_archive_id: '123456',
          publisher_platform: ['facebook'],
          start_date_formatted: '2026-12-01',
        },
      ]),
      { status: 200 }
    );
  }) as typeof fetch;

  const result = await searchRealAds({
    query: 'مكواة',
    country: 'EG',
    apifyApiKey: 'apify_test_key',
    fetchImpl: mockFetch,
  });

  assert.equal(calledUrls.length, 1);
  assert.equal(calledUrls[0].includes('automation-lab~facebook-ads-library'), true);
  assert.equal(calledUrls[0].includes('apify~facebook-ads-scraper'), false);
  assert.equal(calledUrls[0].includes('apify~facebook-ads-library-scraper'), false);
  assert.equal(calledUrls[0].includes('scrapecreators'), false);
  assert.equal(result.source, 'apify');
  assert.equal(result.actorUsed, 'automation-lab/facebook-ads-library');
  assert.equal(result.primaryStopped, false);
  assert.equal(result.backupUsed, false);
  assert.equal(result.ads.length, 1);
  assert.equal(result.ads[0].advertiser_name, 'متجر السعادة');
  assert.equal(result.ads[0].cod_detected, true);
});

test('fails over automatically to harshmaur/facebook-ads-library-scraper when primary stops', async () => {
  const calledUrls: string[] = [];
  const mockFetch: typeof fetch = (async (url: RequestInfo | URL) => {
    const str = String(url);
    calledUrls.push(str);
    if (str.includes('automation-lab~facebook-ads-library')) {
      return new Response('Actor run stopped', { status: 503 });
    }
    return new Response(
      JSON.stringify([
        {
          pageName: 'متجر الخليج',
          adText: 'ساعة ذكية أصلية 199 ريال شحن مجاني',
          adArchiveId: '98765',
          publisherPlatform: ['instagram'],
          startDate: '2026-12-02',
        },
      ]),
      { status: 200 }
    );
  }) as typeof fetch;

  const result = await searchRealAds({
    query: 'ساعة',
    country: 'SA',
    apifyApiKey: 'apify_test_key',
    fetchImpl: mockFetch,
  });

  assert.equal(calledUrls.length, 2);
  assert.equal(calledUrls[0].includes('automation-lab~facebook-ads-library'), true);
  assert.equal(calledUrls[1].includes('harshmaur~facebook-ads-library-scraper'), true);
  assert.equal(result.primaryStopped, true);
  assert.equal(result.backupUsed, true);
  assert.equal(result.actorUsed, 'harshmaur/facebook-ads-library-scraper');
  assert.equal(result.ads[0].advertiser_name, 'متجر الخليج');
  assert.equal(result.ads[0].platform, 'Instagram');
});

test('enforces individual enabledCountries toggles across the 22 Arab countries', async () => {
  await assert.rejects(
    () =>
      searchRealAds({
        query: 'عطر',
        country: 'TN',
        expandAllCountries: false,
        apifyApiKey: 'apify_test_key',
      }),
    /COUNTRY_NOT_ENABLED_BY_ADMIN/
  );

  const mockFetch: typeof fetch = (async () => new Response(JSON.stringify([]), { status: 200 })) as typeof fetch;
  const customEnabled = await searchRealAds({
    query: 'عطر',
    country: 'TN',
    enabledCountries: ['EG', 'TN'],
    apifyApiKey: 'apify_test_key',
    fetchImpl: mockFetch,
  });
  assert.equal(customEnabled.source, 'apify');

  const expanded = await searchRealAds({
    query: 'عطر',
    country: 'TN',
    expandAllCountries: true,
    apifyApiKey: 'apify_test_key',
    fetchImpl: mockFetch,
  });
  assert.equal(expanded.source, 'apify');
});

test('allows unlimited paginated ads across normalizeAdSearchLimit and Apify actor requests', async () => {
  assert.ok(MAX_ADS_PER_SEARCH >= 1000);
  assert.equal(normalizeAdSearchLimit(undefined), MAX_ADS_PER_SEARCH);
  assert.equal(normalizeAdSearchLimit(80), 80);
  assert.equal(normalizeAdSearchLimit(0), 1);
  assert.equal(normalizeAdSearchLimit(50), 50);

  const captured: { payload: Record<string, unknown> | null } = { payload: null };
  const manyRawAds = Array.from({ length: 45 }, (_, idx) => ({
    page_name: `Store ${idx + 1}`,
    ad_text: `ساعة ذكية أصلية عرض رقم ${idx + 1}`,
    ad_archive_id: `ad-${idx + 1}`,
    publisher_platform: ['facebook'],
    start_date_formatted: '2026-12-05',
  }));

  const mockFetch: typeof fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    captured.payload = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    return new Response(JSON.stringify(manyRawAds), { status: 200 });
  }) as typeof fetch;

  const capped = await searchRealAds({
    query: 'ساعة',
    country: 'EG',
    limit: 99,
    apifyApiKey: 'apify_test_key',
    fetchImpl: mockFetch,
  });

  assert.equal(captured.payload?.maxAds, 30);
  assert.equal(capped.ads.length, 30);
});

test('extracts bodyText, title, imageUrls, videoUrls, platforms, and filters out non-watch 72 ساعة and unrelated catalog items', async () => {
  const mockFetch: typeof fetch = (async () =>
    new Response(
      JSON.stringify([
        {
          adArchiveId: '1742170600354617',
          adLibraryUrl: 'https://www.facebook.com/ads/library/?id=1742170600354617',
          pageName: 'Amazon.eg',
          startDate: '2026-11-20',
          platforms: ['FACEBOOK', 'INSTAGRAM'],
          bodyText: 'اكتشف ما يحبه الجميع',
          title: 'ساعة ذكية رياضية ضد الماء بـ 499 جنيه والدفع عند الاستلام',
          imageUrls: ['https://scontent.example.com/ad-watch.jpg'],
          videoUrls: [],
        },
        {
          adArchiveId: '1561119169106765',
          adLibraryUrl: 'https://www.facebook.com/ads/library/?id=1561119169106765',
          pageName: 'Dove',
          startDate: '2026-10-28',
          platforms: ['FACEBOOK'],
          bodyText: 'حماية تدوم لحد 72 ساعة',
          title: null,
          imageUrls: [],
          videoUrls: ['https://video.example.com/dove.mp4'],
        },
        {
          adArchiveId: '998877665544',
          adLibraryUrl: 'https://www.facebook.com/ads/library/?id=998877665544',
          pageName: 'Watches EG',
          startDate: '2026-11-28',
          platforms: ['FACEBOOK'],
          bodyText: 'أفخم ساعة يد رجالية كلاسيك EGP 650',
          title: 'توصيل خلال 24 ساعة',
          imageUrls: [],
          videoUrls: ['https://video.example.com/watch-promo.mp4'],
        },
      ]),
      { status: 200 }
    )) as typeof fetch;

  const result = await searchRealAds({
    query: 'ساعة',
    country: 'EG',
    apifyApiKey: 'apify_test_key',
    fetchImpl: mockFetch,
  });

  // Dove (72 ساعة) must be excluded, while both genuine watch ads remain
  assert.equal(result.ads.length, 2);
  assert.equal(result.ads[0].advertiser_name, 'Amazon.eg');
  assert.equal(result.ads[0].ad_text.includes('ساعة ذكية رياضية'), true);
  assert.equal(result.ads[0].media_url, 'https://scontent.example.com/ad-watch.jpg');
  assert.equal(result.ads[0].media_type, 'image');
  assert.equal(result.ads[0].platform, 'Instagram');
  assert.equal(result.ads[0].price, 499);
  assert.equal(result.ads[0].cod_detected, true);
  assert.equal(result.ads[0].ad_library_url, 'https://www.facebook.com/ads/library/?id=1742170600354617');
  assert.equal(result.ads[1].advertiser_name, 'Watches EG');
  assert.equal(result.ads[1].media_type, 'video');
  assert.equal(result.ads[1].media_url, 'https://video.example.com/watch-promo.mp4');
  assert.equal(result.ads[1].price, 650);
});

test('keeps regular search capped at 30 while allowing up to 50 ads and TN in saturation mode', async () => {
  const manyRawAds = Array.from({ length: 65 }, (_, idx) => ({
    page_name: `TN Store ${idx + 1}`,
    ad_text: `ساعة ذكية أصلية عرض ${idx + 1}`,
    ad_archive_id: `tn-${idx + 1}`,
    publisher_platform: ['facebook'],
    start_date_formatted: '2026-12-05',
  }));

  let capturedMaxAds: unknown = null;
  const mockFetch: typeof fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    capturedMaxAds = body.maxAds;
    return new Response(JSON.stringify(manyRawAds), { status: 200 });
  }) as typeof fetch;

  const satRes = await searchRealAds({
    query: 'ساعة',
    country: 'TN',
    limit: 50,
    maxCap: 50,
    allowSaturationCountries: true,
    expandAllCountries: false,
    apifyApiKey: 'apify_test_key',
    fetchImpl: mockFetch,
  });

  assert.equal(capturedMaxAds, 50);
  assert.equal(satRes.ads.length, 50);
  assert.equal(satRes.ads[0].country, 'TN');
});
