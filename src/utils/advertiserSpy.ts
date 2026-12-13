import { expandDialectSynonyms, getArabCountry } from './arabCountries';
import { computeExactDaysRunning, resolveAdEffectivePrice } from './adSearchAndError';
import { extractProductNameFromAd } from './trendPredictor';
import type { RealAdDoc } from '../types';

export const SPY_PAGES_LIST_CREDIT_COST = 1; // 1 credit = 30 pages
export const SPY_PAGE_SEARCH_CREDIT_COST = 0; // free single-page lookup
export const SPY_FULL_ADS_CREDIT_COST = 1; // viewing full ads of a page
export const SPY_PROFILE_CREDIT_COST = 1; // viewing advertiser profile
export const SPY_COMPARE_CREDIT_COST = 1; // comparing advertisers

export type SpyPageStatus = 'active' | 'paused' | 'stopped';
export type SpyPageGrowth = 'increasing' | 'stable' | 'decreasing';
export type SpySortBy = 'most_ads' | 'longest_running' | 'most_recent';
export type SpyProductBadge = 'WINNER' | 'NEW_TEST' | null;

export interface SpyProductGroup {
  key: string;
  productName: string;
  adCount: number;
  longestDays: number;
  oldestDaysAgo: number;
  newestDaysAgo: number;
  avgPrice: number | null;
  currency: string;
  badge: SpyProductBadge;
  ads: RealAdDoc[];
}

export interface SpyStoreLink {
  storeName: string;
  storeUrl: string;
  productUrl: string;
  adPrice: number | null;
  currency: string;
  adId: string;
}

export interface SpyActivityStats {
  newLast7Days: number;
  newLast30Days: number;
  stoppedAds: number;
  adsPerWeek: number;
  thisMonthCount: number;
  lastMonthCount: number;
  last3MonthsCount: number;
  prev3MonthsCount: number;
  growthPercent: number;
  isExpanding: boolean;
}

export interface AggregatedAdvertiserPage {
  id: string;
  pageName: string;
  normalizedName: string;
  platform: 'Facebook' | 'Instagram' | 'TikTok';
  platforms: Array<'Facebook' | 'Instagram' | 'TikTok'>;
  country: string;
  avatarUrl: string | null;
  verified: boolean;
  pageUrl: string;
  totalActiveAds: number;
  totalAdsLast12Months: number;
  totalAds: number;
  longestRunningDays: number;
  avgDurationDays: number;
  firstSeenDate: string;
  lastActiveDate: string;
  lastActiveDaysAgo: number;
  consistencyDays: number;
  status: SpyPageStatus;
  growth: SpyPageGrowth;
  activity: SpyActivityStats;
  productGroups: SpyProductGroup[];
  repeatedProductsCount: number;
  storeLinks: SpyStoreLink[];
  oldestAd: RealAdDoc;
  newestAd: RealAdDoc;
  ads: RealAdDoc[];
  combinedSearchText: string;
}

export interface SpyComparisonMetricRow {
  key: 'totalAds' | 'avgDuration' | 'productDiversity' | 'repeatedProducts' | 'adsPerWeek';
  labelAr: string;
  labelEn: string;
  values: Array<{ pageId: string; raw: number; formatted: string; isWinner: boolean }>;
}

export function normalizeArabicPageName(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPageQueryFromInput(rawInput: string): {
  cleaned: string;
  normalized: string;
  isUrl: boolean;
  detectedPlatform: 'Facebook' | 'Instagram' | 'TikTok' | null;
} {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { cleaned: '', normalized: '', isUrl: false, detectedPlatform: null };
  }

  let detectedPlatform: 'Facebook' | 'Instagram' | 'TikTok' | null = null;
  const lower = trimmed.toLowerCase();
  if (lower.includes('instagram.com')) detectedPlatform = 'Instagram';
  else if (lower.includes('tiktok.com')) detectedPlatform = 'TikTok';
  else if (lower.includes('facebook.com') || lower.includes('fb.com')) detectedPlatform = 'Facebook';

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /(instagram|facebook|fb|tiktok)\.com\//i.test(trimmed);

  if (looksLikeUrl) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const u = new URL(normalizedUrl);
      const qParam = u.searchParams.get('q') || u.searchParams.get('view_all_page_id');
      if (qParam && qParam.trim()) {
        return {
          cleaned: qParam.trim(),
          normalized: normalizeArabicPageName(qParam),
          isUrl: true,
          detectedPlatform,
        };
      }
      const segments = u.pathname
        .split('/')
        .map((s) => s.trim())
        .filter((s) => s && !['ads', 'library', 'pages', 'profile.php'].includes(s.toLowerCase()));
      const handle = (segments[0] || '').replace(/^@/, '').replace(/[._-]+/g, ' ');
      if (handle) {
        return {
          cleaned: handle,
          normalized: normalizeArabicPageName(handle),
          isUrl: true,
          detectedPlatform,
        };
      }
    } catch {
      // Fallback to plain normalization
    }
  }

  const strippedAt = trimmed.replace(/^@/, '');
  return {
    cleaned: strippedAt,
    normalized: normalizeArabicPageName(strippedAt),
    isUrl: looksLikeUrl,
    detectedPlatform,
  };
}

function parseStartDateMs(startDate: string | undefined, fallbackDaysRunning: number, nowMs: number): number {
  if (startDate) {
    const parsed = Date.parse(startDate);
    if (Number.isFinite(parsed) && parsed <= nowMs + 86400000) {
      return Math.min(parsed, nowMs);
    }
  }
  const safeDays = Math.max(0, Math.floor(Number(fallbackDaysRunning) || 1));
  return nowMs - safeDays * 86400000;
}

function formatIsoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function extractStoreLinksFromAds(ads: RealAdDoc[]): SpyStoreLink[] {
  const seen = new Set<string>();
  const results: SpyStoreLink[] = [];
  const urlRegex = /https?:\/\/[^\s"'<>)\]]+/gi;
  const blockedHosts = new Set([
    'facebook.com',
    'www.facebook.com',
    'm.facebook.com',
    'fb.com',
    'fb.me',
    'instagram.com',
    'www.instagram.com',
    'tiktok.com',
    'www.tiktok.com',
    'vm.tiktok.com',
    'wa.me',
    'api.whatsapp.com',
    'bit.ly',
    'youtu.be',
    'youtube.com',
  ]);

  for (const ad of ads) {
    const text = ad.ad_text || '';
    const matches = text.match(urlRegex) || [];
    const price = resolveAdEffectivePrice(ad);
    const currency = ad.currency || getArabCountry(ad.country).currency;

    for (const rawUrl of matches) {
      const cleaned = rawUrl.replace(/[.,;!?]+$/, '');
      try {
        const parsed = new URL(cleaned);
        const host = parsed.hostname.toLowerCase();
        if (blockedHosts.has(host)) continue;
        if (!/^https?:$/.test(parsed.protocol)) continue;
        const storeUrl = `${parsed.protocol}//${parsed.hostname}`;
        const key = `${storeUrl}|${cleaned}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const storeName = parsed.hostname.replace(/^www\./i, '');
        results.push({
          storeName,
          storeUrl,
          productUrl: cleaned,
          adPrice: price,
          currency,
          adId: ad.id,
        });
      } catch {
        // skip invalid URLs
      }
    }
  }

  return results;
}

export function aggregateAdsByPage(
  ads: RealAdDoc[],
  nowMs: number = Date.now()
): AggregatedAdvertiserPage[] {
  if (!Array.isArray(ads) || ads.length === 0) return [];

  // Track all platforms per normalized advertiser name for profile view
  const platformsByAdvertiser = new Map<string, Set<'Facebook' | 'Instagram' | 'TikTok'>>();
  const grouped = new Map<
    string,
    {
      displayName: string;
      normalizedName: string;
      platform: 'Facebook' | 'Instagram' | 'TikTok';
      country: string;
      ads: RealAdDoc[];
    }
  >();

  for (const ad of ads) {
    const rawName = String(ad.advertiser_name || '').trim();
    if (!rawName) continue;
    const normName = normalizeArabicPageName(rawName);
    if (!normName) continue;
    const platform = ad.platform || 'Facebook';

    if (!platformsByAdvertiser.has(normName)) {
      platformsByAdvertiser.set(normName, new Set());
    }
    platformsByAdvertiser.get(normName)!.add(platform);

    const groupKey = `${normName}__${platform}`;
    const existing = grouped.get(groupKey);
    if (existing) {
      existing.ads.push(ad);
    } else {
      grouped.set(groupKey, {
        displayName: rawName,
        normalizedName: normName,
        platform,
        country: ad.country || 'EG',
        ads: [ad],
      });
    }
  }

  const pages: AggregatedAdvertiserPage[] = [];

  for (const [groupKey, bucket] of grouped.entries()) {
    const enriched = bucket.ads.map((ad) => {
      const exactDays = computeExactDaysRunning(ad.start_date, ad.days_running, nowMs);
      const startMs = parseStartDateMs(ad.start_date, exactDays, nowMs);
      const ageDays = Math.max(0, Math.floor((nowMs - startMs) / 86400000));
      const lastActiveDaysAgo = Math.max(0, ageDays - Math.max(0, exactDays - 1));
      const isActiveWindow = lastActiveDaysAgo <= 30;
      return { ad, exactDays, startMs, ageDays, lastActiveDaysAgo, isActiveWindow };
    });

    enriched.sort((a, b) => a.startMs - b.startMs);
    const oldest = enriched[0];
    const newest = enriched[enriched.length - 1];

    const totalAds = enriched.length;
    const totalActiveAds = enriched.filter((e) => e.isActiveWindow).length;
    const totalAdsLast12Months = enriched.filter((e) => e.ageDays <= 365).length;
    const longestRunningDays = enriched.reduce((m, e) => Math.max(m, e.exactDays), 0);
    const avgDurationDays = Math.round(
      enriched.reduce((sum, e) => sum + e.exactDays, 0) / Math.max(1, totalAds)
    );

    const minLastActiveDaysAgo = enriched.reduce(
      (min, e) => Math.min(min, e.lastActiveDaysAgo),
      Infinity
    );
    const lastActiveMs = nowMs - minLastActiveDaysAgo * 86400000;

    // Status: Active Now (< 7 days) / Paused (> 30 days) / Stopped (> 90 days)
    let status: SpyPageStatus = 'active';
    if (minLastActiveDaysAgo > 90) {
      status = 'stopped';
    } else if (minLastActiveDaysAgo > 30) {
      status = 'paused';
    } else if (minLastActiveDaysAgo >= 7) {
      status = 'paused';
    } else {
      status = 'active';
    }

    const spanDays = Math.max(1, Math.round((newest.startMs - oldest.startMs) / 86400000));
    const consistencyDays =
      totalAds <= 1 ? Math.max(1, oldest.exactDays) : Math.max(1, Math.round(spanDays / (totalAds - 1)));

    const newLast7Days = enriched.filter((e) => e.ageDays <= 7).length;
    const newLast30Days = enriched.filter((e) => e.ageDays <= 30).length;
    const stoppedAds = enriched.filter((e) => e.lastActiveDaysAgo > 30).length;
    const thisMonthCount = newLast30Days;
    const lastMonthCount = enriched.filter((e) => e.ageDays > 30 && e.ageDays <= 60).length;
    const last3MonthsCount = enriched.filter((e) => e.ageDays <= 90).length;
    const prev3MonthsCount = enriched.filter((e) => e.ageDays > 90 && e.ageDays <= 180).length;

    const growthPercent =
      prev3MonthsCount === 0
        ? last3MonthsCount > 0
          ? 100
          : 0
        : Math.round(((last3MonthsCount - prev3MonthsCount) / prev3MonthsCount) * 100);

    let growth: SpyPageGrowth = 'stable';
    if (last3MonthsCount > prev3MonthsCount) growth = 'increasing';
    else if (last3MonthsCount < prev3MonthsCount) growth = 'decreasing';

    const isExpanding =
      (prev3MonthsCount > 0 && last3MonthsCount > prev3MonthsCount * 1.5) ||
      (lastMonthCount > 0 && thisMonthCount > lastMonthCount * 1.5);

    const weeksSpan = Math.max(1, spanDays / 7);
    const adsPerWeek = Math.round((totalAds / weeksSpan) * 10) / 10;

    // Group products inside this advertiser's ads
    const prodMap = new Map<string, typeof enriched>();
    for (const item of enriched) {
      const extracted = extractProductNameFromAd(item.ad);
      const normProd = normalizeArabicPageName(extracted.key || extracted.name) || 'منتج متنوع';
      const list = prodMap.get(normProd) || [];
      list.push(item);
      prodMap.set(normProd, list);
    }

    const productGroups: SpyProductGroup[] = Array.from(prodMap.entries())
      .map(([key, items]) => {
        const displayProd = extractProductNameFromAd(items[0].ad).name;
        const longestDays = items.reduce((m, e) => Math.max(m, e.exactDays), 0);
        const oldestDaysAgo = items.reduce((m, e) => Math.max(m, e.ageDays), 0);
        const newestDaysAgo = items.reduce((m, e) => Math.min(m, e.ageDays), Infinity);
        const prices = items
          .map((e) => resolveAdEffectivePrice(e.ad))
          .filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0);
        const avgPrice =
          prices.length > 0
            ? Math.round(prices.reduce((s, v) => s + v, 0) / prices.length)
            : null;
        const badge: SpyProductBadge =
          longestDays > 90 ? 'WINNER' : oldestDaysAgo < 14 ? 'NEW_TEST' : null;

        return {
          key,
          productName: displayProd || bucket.displayName,
          adCount: items.length,
          longestDays,
          oldestDaysAgo,
          newestDaysAgo,
          avgPrice,
          currency: items[0].ad.currency || getArabCountry(bucket.country).currency,
          badge,
          ads: items.map((e) => e.ad),
        };
      })
      .sort((a, b) => b.adCount - a.adCount || b.longestDays - a.longestDays);

    const repeatedProductsCount = productGroups.filter((p) => p.adCount >= 2).length;
    const storeLinks = extractStoreLinksFromAds(bucket.ads);
    const avatarUrl =
      enriched.find((e) => e.ad.media_url && e.ad.media_url.startsWith('https://'))?.ad.media_url ||
      null;

    pages.push({
      id: groupKey,
      pageName: bucket.displayName,
      normalizedName: bucket.normalizedName,
      platform: bucket.platform,
      platforms: Array.from(platformsByAdvertiser.get(bucket.normalizedName) || [bucket.platform]),
      country: bucket.country,
      avatarUrl,
      verified: totalAds >= 5 || longestRunningDays >= 60,
      pageUrl:
        newest.ad.ad_library_url ||
        `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=${bucket.country}&q=${encodeURIComponent(bucket.displayName)}`,
      totalActiveAds,
      totalAdsLast12Months,
      totalAds,
      longestRunningDays,
      avgDurationDays,
      firstSeenDate: formatIsoDate(oldest.startMs),
      lastActiveDate: formatIsoDate(lastActiveMs),
      lastActiveDaysAgo: minLastActiveDaysAgo,
      consistencyDays,
      status,
      growth,
      activity: {
        newLast7Days,
        newLast30Days,
        stoppedAds,
        adsPerWeek,
        thisMonthCount,
        lastMonthCount,
        last3MonthsCount,
        prev3MonthsCount,
        growthPercent,
        isExpanding,
      },
      productGroups,
      repeatedProductsCount,
      storeLinks,
      oldestAd: oldest.ad,
      newestAd: newest.ad,
      ads: bucket.ads,
      combinedSearchText: normalizeArabicPageName(
        [
          bucket.displayName,
          ...bucket.ads.map((a) => `${a.ad_text} ${a.category || ''}`),
        ].join(' ')
      ),
    });
  }

  return pages.sort((a, b) => b.totalAds - a.totalAds || b.longestRunningDays - a.longestRunningDays);
}

export function searchPageByNameOrUrl(
  pages: AggregatedAdvertiserPage[],
  rawInput: string
): {
  queryInfo: ReturnType<typeof extractPageQueryFromInput>;
  exactMatches: AggregatedAdvertiserPage[];
  similarPages: AggregatedAdvertiserPage[];
} {
  const queryInfo = extractPageQueryFromInput(rawInput);
  if (!queryInfo.normalized) {
    return { queryInfo, exactMatches: [], similarPages: [] };
  }

  const exactMatches = pages.filter((p) => {
    const platformOk = !queryInfo.detectedPlatform || p.platform === queryInfo.detectedPlatform;
    const nameMatch =
      p.normalizedName === queryInfo.normalized ||
      p.normalizedName.includes(queryInfo.normalized) ||
      queryInfo.normalized.includes(p.normalizedName);
    return nameMatch && platformOk;
  });

  if (exactMatches.length > 0) {
    return { queryInfo, exactMatches, similarPages: [] };
  }

  // Fallback cross-platform match before declaring "not found"
  const crossPlatform = pages.filter(
    (p) =>
      p.normalizedName.includes(queryInfo.normalized) ||
      queryInfo.normalized.includes(p.normalizedName)
  );
  if (crossPlatform.length > 0) {
    return { queryInfo, exactMatches: crossPlatform, similarPages: [] };
  }

  // Compute similar pages by token overlap
  const tokens = queryInfo.normalized.split(' ').filter((t) => t.length >= 2);
  const similarPages = pages
    .map((page) => {
      let score = 0;
      for (const tok of tokens) {
        if (page.normalizedName.includes(tok)) score += 3;
        else if (tok.length >= 3 && page.normalizedName.includes(tok.slice(0, 3))) score += 1;
      }
      return { page, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.page.totalAds - a.page.totalAds)
    .slice(0, 5)
    .map((entry) => entry.page);

  return { queryInfo, exactMatches: [], similarPages };
}

export function searchPagesByProductNiche(
  pages: AggregatedAdvertiserPage[],
  options: {
    query: string;
    country?: string;
    platform?: string;
    status?: string;
    sortBy?: SpySortBy;
  }
): AggregatedAdvertiserPage[] {
  const cleanQuery = String(options.query || '').trim();
  const countryCode = (options.country || 'ALL').toUpperCase();
  const platform = options.platform || 'ALL';
  const status = options.status || 'ALL';
  const sortBy: SpySortBy = options.sortBy || 'most_ads';

  const dialect = countryCode !== 'ALL' ? getArabCountry(countryCode).dialect : 'egyptian';
  const expandedTerms = cleanQuery
    ? expandDialectSynonyms(cleanQuery, dialect)
        .map((t) => normalizeArabicPageName(t))
        .filter(Boolean)
    : [];

  const filtered = pages.filter((p) => {
    if (countryCode !== 'ALL' && p.country.toUpperCase() !== countryCode) return false;
    if (platform !== 'ALL' && p.platform !== platform) return false;
    if (status !== 'ALL' && p.status !== status) return false;
    if (expandedTerms.length > 0) {
      const matched = expandedTerms.some((term) => p.combinedSearchText.includes(term));
      if (!matched) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'longest_running') {
      return b.longestRunningDays - a.longestRunningDays || b.totalAds - a.totalAds;
    }
    if (sortBy === 'most_recent') {
      return a.lastActiveDaysAgo - b.lastActiveDaysAgo || b.totalAds - a.totalAds;
    }
    return b.totalAds - a.totalAds || b.longestRunningDays - a.longestRunningDays;
  });
}

export function buildAdvertiserComparison(
  selectedPages: AggregatedAdvertiserPage[]
): SpyComparisonMetricRow[] {
  const makeRow = (
    key: SpyComparisonMetricRow['key'],
    labelAr: string,
    labelEn: string,
    extractor: (p: AggregatedAdvertiserPage) => number,
    formatter: (v: number) => string
  ): SpyComparisonMetricRow => {
    const rawValues = selectedPages.map((p) => ({ pageId: p.id, raw: extractor(p) }));
    const maxVal = rawValues.reduce((m, x) => Math.max(m, x.raw), -Infinity);
    return {
      key,
      labelAr,
      labelEn,
      values: rawValues.map((item) => ({
        pageId: item.pageId,
        raw: item.raw,
        formatted: formatter(item.raw),
        isWinner: item.raw === maxVal && maxVal > 0,
      })),
    };
  };

  return [
    makeRow('totalAds', 'عدد الإعلانات', 'Total Ads', (p) => p.totalAds, (v) => `${v}`),
    makeRow('avgDuration', 'متوسط مدة التشغيل', 'Avg Run Duration', (p) => p.avgDurationDays, (v) => `${v} يوم`),
    makeRow('productDiversity', 'تنوع المنتجات', 'Product Diversity', (p) => p.productGroups.length, (v) => `${v} منتج`),
    makeRow('repeatedProducts', 'المنتجات المكررة', 'Repeated Products', (p) => p.repeatedProductsCount, (v) => `${v}`),
    makeRow('adsPerWeek', 'النشاط الإعلاني (إعلان/أسبوع)', 'Ads / Week', (p) => p.activity.adsPerWeek, (v) => `${v}/أسبوع`),
  ];
}
