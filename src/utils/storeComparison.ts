import { computeExactDaysRunning, resolveAdEffectivePrice } from './adSearchAndError';
import { extractStoreLinksFromAds, normalizeArabicPageName } from './advertiserSpy';
import { getArabCountry } from './arabCountries';
import { extractProductNameFromAd } from './trendPredictor';
import type { RealAdDoc } from '../types';

export type StorePlatformId =
  | 'shopify'
  | 'salla'
  | 'zid'
  | 'woocommerce'
  | 'expandcart'
  | 'youcan'
  | 'ecomz'
  | 'magento'
  | 'opencart'
  | 'custom'
  | 'other';

export type StoreConnectionMethod =
  | 'oauth'
  | 'woocommerce_api'
  | 'generic_api'
  | 'csv_import'
  | 'manual';

export const MAX_COMPARED_COMPETITORS = 3;
export const STORE_AUTO_SYNC_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

export interface SyncedStoreProduct {
  id: string;
  name: string;
  price: number;
  stock: number | null;
  imageUrl: string | null;
  productUrl: string | null;
  currency: string;
  updatedAt?: string | null;
}

export interface MyStoreSnapshot {
  storeId: string;
  platform: StorePlatformId;
  platformLabel?: string;
  connectionMethod?: StoreConnectionMethod;
  storeName: string;
  domain: string;
  logoUrl: string | null;
  currency: string;
  country: string;
  status: 'connected' | 'error';
  lastSyncedAt: string;
  productsCount: number;
  products: SyncedStoreProduct[];
  ordersLast7Days: number;
  ordersLast30Days: number;
  revenueLast7Days: number;
  revenueLast30Days: number;
  lastOrderAt: string | null;
  // Optional linked active ads stats if owner matches their own page
  linkedActiveAds?: number;
  linkedLongestAdDays?: number;
  linkedNewAds30d?: number;
  linkedAdFrequencyDays?: number | null;
}

export const APIFY_STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface CompetitorProductSummary {
  key: string;
  name: string;
  price: number | null;
  currency: string;
  adCount: number;
  firstSeenDaysAgo: number;
  longestRunningDays: number;
  isNewLast14Days: boolean;
  productUrl: string | null;
  evidenceAdUrl: string | null;
}

export interface CompetitorStoreSnapshot {
  id: string;
  pageName: string;
  normalizedName: string;
  domain: string | null;
  platform: 'Facebook' | 'Instagram' | 'TikTok';
  country: string;
  currency: string;
  status: 'active' | 'paused';
  totalActiveAds: number;
  totalAds: number;
  longestRunningAdDays: number;
  newAdsLast30Days: number;
  prev30DaysAds: number;
  adFrequencyDays: number | null;
  growthBadge: 'expanding' | 'stopping' | 'stable';
  lastAdActivityDaysAgo: number;
  lastAdDate: string;
  lastApifySyncAt: string;
  lastApifySyncAgeMinutes: number;
  isDataStaleOver24h: boolean;
  products: CompetitorProductSummary[];
  productDiversity: number;
  sampleAd: RealAdDoc;
}

export interface ProductPriceComparisonRow {
  productName: string;
  myPrice: number;
  competitorPrice: number;
  currency: string;
  difference: number; // myPrice - competitorPrice (>0 means I am more expensive)
  badge: 'cheaper' | 'pricier' | 'equal';
  winner: 'mine' | 'competitor' | 'tie';
  evidenceAdUrl: string | null;
}

export interface StoreComparisonMetricRow {
  id: string;
  section: 'products' | 'ads' | 'health';
  labelAr: string;
  labelEn: string;
  myValueDisplay: string;
  competitorValueDisplay: string;
  winner: 'mine' | 'competitor' | 'tie';
  evidenceAdUrl: string | null;
}

export interface StoreVsCompetitorComparison {
  competitor: CompetitorStoreSnapshot;
  myStore: MyStoreSnapshot;
  priceComparisons: ProductPriceComparisonRow[];
  newCompetitorProducts: CompetitorProductSummary[]; // started advertising in last 14 days and I don't have
  missingProducts: CompetitorProductSummary[]; // competitor sells & I don't have
  metricRows: StoreComparisonMetricRow[];
  aiInsightsAr: string[];
  dataSourceLog: {
    totalAdsFoundInApify: number;
    lastSyncIso: string;
    ageMinutes: number;
    isStaleOver24h: boolean;
  };
}

function getSafeExternalUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

function parseTimestampMs(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === 'object') {
    const obj = val as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  return null;
}

export function formatApifyAgeAr(minutes: number): string {
  const safe = Math.max(0, Math.floor(minutes));
  if (safe < 1) return 'أقل من دقيقة';
  if (safe === 1) return 'دقيقة واحدة';
  if (safe === 2) return 'دقيقتين';
  if (safe <= 10) return `${safe} دقائق`;
  if (safe < 60) return `${safe} دقيقة`;
  const hours = Math.floor(safe / 60);
  if (hours === 1) return 'ساعة واحدة';
  if (hours === 2) return 'ساعتين';
  if (hours <= 10) return `${hours} ساعات`;
  if (hours < 24) return `${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'يوم واحد';
  if (days === 2) return 'يومين';
  if (days <= 10) return `${days} أيام`;
  return `${days} يوم`;
}

function parseStartMs(startDate: string | undefined, exactDays: number, nowMs: number): number {
  if (startDate && typeof startDate === 'string') {
    const parsed = Date.parse(startDate);
    if (Number.isFinite(parsed) && parsed <= nowMs + 86400000) {
      return parsed;
    }
  }
  return nowMs - Math.max(0, exactDays - 1) * 86400000;
}

function tokenOverlapScore(a: string, b: string): number {
  const normA = normalizeArabicPageName(a);
  const normB = normalizeArabicPageName(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.includes(normB) || normB.includes(normA)) return 0.85;

  const setA = new Set(normA.split(' ').filter((w) => w.length >= 2));
  const setB = new Set(normB.split(' ').filter((w) => w.length >= 2));
  if (setA.size === 0 || setB.size === 0) return 0;

  let common = 0;
  for (const w of setA) {
    if (setB.has(w)) common += 1;
  }
  return common / Math.max(setA.size, setB.size);
}

/**
 * Groups public Apify ads strictly into CompetitorStoreSnapshot entries (public ad data only).
 */
export function buildCompetitorStoresFromAds(
  ads: RealAdDoc[],
  nowMs: number = Date.now()
): CompetitorStoreSnapshot[] {
  if (!Array.isArray(ads) || ads.length === 0) return [];

  const buckets = new Map<
    string,
    {
      pageName: string;
      normalizedName: string;
      platform: 'Facebook' | 'Instagram' | 'TikTok';
      country: string;
      ads: RealAdDoc[];
    }
  >();

  for (const ad of ads) {
    const rawName = String(ad.advertiser_name || '').trim();
    if (!rawName) continue;
    const norm = normalizeArabicPageName(rawName);
    if (!norm) continue;
    const existing = buckets.get(norm);
    if (existing) {
      existing.ads.push(ad);
    } else {
      buckets.set(norm, {
        pageName: rawName,
        normalizedName: norm,
        platform: ad.platform || 'Facebook',
        country: ad.country || 'EG',
        ads: [ad],
      });
    }
  }

  const results: CompetitorStoreSnapshot[] = [];

  for (const [, bucket] of buckets.entries()) {
    const enriched = bucket.ads.map((ad) => {
      const exactDays = computeExactDaysRunning(ad.start_date, ad.days_running, nowMs);
      const startMs = parseStartMs(ad.start_date, exactDays, nowMs);
      const ageDays = Math.max(0, Math.floor((nowMs - startMs) / 86400000));
      const lastActiveDaysAgo = Math.max(0, ageDays - Math.max(0, exactDays - 1));
      return { ad, exactDays, startMs, ageDays, lastActiveDaysAgo };
    });

    enriched.sort((a, b) => a.startMs - b.startMs);
    const oldest = enriched[0];
    const newest = enriched[enriched.length - 1];
    const totalAds = enriched.length;
    const totalActiveAds = enriched.filter((e) => e.lastActiveDaysAgo <= 30).length;
    const longestRunningAdDays = enriched.reduce((m, e) => Math.max(m, e.exactDays), 0);
    const newAdsLast30Days = enriched.filter((e) => e.ageDays <= 30).length;
    const prev30DaysAds = enriched.filter((e) => e.ageDays > 30 && e.ageDays <= 60).length;

    const spanDays = Math.max(1, Math.round((newest.startMs - oldest.startMs) / 86400000));
    const adFrequencyDays =
      totalAds <= 1 ? Math.max(1, oldest.exactDays) : Math.max(1, Math.round(spanDays / (totalAds - 1)));

    let growthBadge: 'expanding' | 'stopping' | 'stable' = 'stable';
    if (
      (prev30DaysAds > 0 && newAdsLast30Days > prev30DaysAds * 1.5) ||
      (prev30DaysAds === 0 && newAdsLast30Days >= 2)
    ) {
      growthBadge = 'expanding';
    } else if (newAdsLast30Days < prev30DaysAds) {
      growthBadge = 'stopping';
    }

    const lastAdActivityDaysAgo = enriched.reduce(
      (min, e) => Math.min(min, e.lastActiveDaysAgo),
      Infinity
    );
    const status: 'active' | 'paused' = lastAdActivityDaysAgo <= 30 ? 'active' : 'paused';
    const lastAdDate = new Date(nowMs - lastAdActivityDaysAgo * 86400000).toISOString().slice(0, 10);

    const storeLinks = extractStoreLinksFromAds(bucket.ads);
    let domain: string | null = null;
    if (storeLinks[0]?.storeUrl) {
      try {
        domain = new URL(storeLinks[0].storeUrl).hostname.replace(/^www\./i, '');
      } catch {
        domain = storeLinks[0].storeName || null;
      }
    }
    const currency =
      bucket.ads.find((a) => a.currency)?.currency || getArabCountry(bucket.country).currency;

    // Group products inside competitor ads (respect distinct product URL slugs when available)
    const prodMap = new Map<string, typeof enriched>();
    for (const item of enriched) {
      const extracted = extractProductNameFromAd(item.ad);
      let urlSlug = '';
      const itemLink = extractStoreLinksFromAds([item.ad])[0]?.productUrl;
      if (itemLink) {
        try {
          const parsed = new URL(itemLink);
          const segs = parsed.pathname.split('/').filter(Boolean);
          if (segs.length > 0) urlSlug = segs[segs.length - 1].toLowerCase();
        } catch {
          // ignore
        }
      }
      const key = urlSlug
        ? `slug_${urlSlug}`
        : normalizeArabicPageName(extracted.key || extracted.name) || 'منتج عام';
      const list = prodMap.get(key) || [];
      list.push(item);
      prodMap.set(key, list);
    }

    const products: CompetitorProductSummary[] = Array.from(prodMap.entries())
      .map(([key, items]) => {
        const extractedName = extractProductNameFromAd(items[0].ad).name;
        let display = extractedName;
        if (key.startsWith('slug_')) {
          const cleanAdLine = String(items[0].ad.ad_text || '')
            .replace(/https?:\/\/\S+/g, '')
            .replace(/بسعر[\s\S]*$/i, '')
            .replace(/اطلب[\s\S]*$/i, '')
            .replace(/عرض[\s\S]*$/i, '')
            .trim();
          const words = cleanAdLine.split(/\s+/).filter(Boolean).slice(0, 4).join(' ');
          if (words.length >= 4) {
            display = words;
          }
        }
        const prices = items
          .map((e) => resolveAdEffectivePrice(e.ad))
          .filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0);
        const avgPrice =
          prices.length > 0
            ? Math.round(prices.reduce((s, v) => s + v, 0) / prices.length)
            : null;
        const firstSeenDaysAgo = items.reduce((m, e) => Math.max(m, e.ageDays), 0);
        const longestDays = items.reduce((m, e) => Math.max(m, e.exactDays), 0);
        const prodLinks = extractStoreLinksFromAds(items.map((e) => e.ad));
        const evidenceAdUrl =
          items
            .map((e) => getSafeExternalUrl(e.ad.ad_library_url))
            .find((u): u is string => Boolean(u)) || null;

        return {
          key,
          name: display || bucket.pageName,
          price: avgPrice,
          currency: items[0].ad.currency || currency,
          adCount: items.length,
          firstSeenDaysAgo,
          longestRunningDays: longestDays,
          isNewLast14Days: firstSeenDaysAgo <= 14,
          productUrl: prodLinks[0]?.productUrl || null,
          evidenceAdUrl,
        };
      })
      .sort((a, b) => b.adCount - a.adCount || a.firstSeenDaysAgo - b.firstSeenDaysAgo);

    const syncTimestamps = bucket.ads
      .map((a) => parseTimestampMs(a.created_at) ?? parseTimestampMs(a.start_date))
      .filter((t): t is number => t !== null);
    const lastSyncMs =
      syncTimestamps.length > 0 ? Math.max(...syncTimestamps) : newest.startMs;
    const lastApifySyncAt = new Date(lastSyncMs).toISOString();
    const lastApifySyncAgeMinutes = Math.max(0, Math.floor((nowMs - lastSyncMs) / 60000));
    const isDataStaleOver24h = nowMs - lastSyncMs > APIFY_STALE_THRESHOLD_MS;

    results.push({
      id: `comp_${bucket.normalizedName}`,
      pageName: bucket.pageName,
      normalizedName: bucket.normalizedName,
      domain,
      platform: bucket.platform,
      country: bucket.country,
      currency,
      status,
      totalActiveAds,
      totalAds,
      longestRunningAdDays,
      newAdsLast30Days,
      prev30DaysAds,
      adFrequencyDays,
      growthBadge,
      lastAdActivityDaysAgo,
      lastAdDate,
      lastApifySyncAt,
      lastApifySyncAgeMinutes,
      isDataStaleOver24h,
      products,
      productDiversity: products.length,
      sampleAd: enriched[enriched.length - 1].ad,
    });
  }

  return results.sort((a, b) => b.totalActiveAds - a.totalActiveAds || b.longestRunningAdDays - a.longestRunningAdDays);
}

/**
 * Search competitors strictly from public Apify ads by page name, store domain, or product.
 */
export function searchCompetitorStores(
  competitors: CompetitorStoreSnapshot[],
  query: string
): CompetitorStoreSnapshot[] {
  const raw = String(query || '').trim().toLowerCase();
  if (!raw) return competitors;
  const norm = normalizeArabicPageName(raw);

  return competitors.filter((comp) => {
    if (norm && comp.normalizedName.includes(norm)) return true;
    if (comp.domain && comp.domain.toLowerCase().includes(raw)) return true;
    if (
      comp.products.some((p) => {
        const pNorm = normalizeArabicPageName(p.name);
        return (norm && pNorm.includes(norm)) || p.name.toLowerCase().includes(raw);
      })
    ) {
      return true;
    }
    return false;
  });
}

function currencyLabelAr(code: string): string {
  const upper = (code || '').toUpperCase();
  if (upper === 'EGP') return 'جنيه';
  if (upper === 'SAR') return 'ريال';
  if (upper === 'AED') return 'درهم';
  if (upper === 'KWD') return 'دينار';
  return upper || 'عملة';
}

export function buildStoreVsCompetitorComparison(
  myStore: MyStoreSnapshot,
  competitor: CompetitorStoreSnapshot
): StoreVsCompetitorComparison {
  const priceComparisons: ProductPriceComparisonRow[] = [];
  const missingProducts: CompetitorProductSummary[] = [];

  for (const compProd of competitor.products) {
    let bestMatch: SyncedStoreProduct | null = null;
    let bestScore = 0;

    for (const myProd of myStore.products) {
      const score = tokenOverlapScore(myProd.name, compProd.name);
      if (score > bestScore && score >= 0.5) {
        bestScore = score;
        bestMatch = myProd;
      }
    }

    if (bestMatch) {
      if (compProd.price !== null && compProd.price > 0 && bestMatch.price > 0) {
        const diff = Math.round(bestMatch.price - compProd.price);
        const badge: ProductPriceComparisonRow['badge'] =
          diff < 0 ? 'cheaper' : diff > 0 ? 'pricier' : 'equal';
        const winner: ProductPriceComparisonRow['winner'] =
          diff < 0 ? 'mine' : diff > 0 ? 'competitor' : 'tie';
        priceComparisons.push({
          productName: bestMatch.name,
          myPrice: Math.round(bestMatch.price),
          competitorPrice: Math.round(compProd.price),
          currency: bestMatch.currency || myStore.currency,
          difference: diff,
          badge,
          winner,
          evidenceAdUrl: compProd.evidenceAdUrl || getSafeExternalUrl(competitor.sampleAd.ad_library_url),
        });
      }
    } else {
      missingProducts.push(compProd);
    }
  }

  const newCompetitorProducts = missingProducts.filter((p) => p.isNewLast14Days);

  const myActiveAds = myStore.linkedActiveAds ?? 0;
  const myLongestAd = myStore.linkedLongestAdDays ?? 0;
  const myNewAds30d = myStore.linkedNewAds30d ?? 0;
  const myFreqDays = myStore.linkedAdFrequencyDays ?? null;

  const myLastActivityLabel = myStore.lastOrderAt
    ? myStore.lastOrderAt.slice(0, 10)
    : myStore.lastSyncedAt.slice(0, 10);

  const defaultEvidenceUrl = getSafeExternalUrl(competitor.sampleAd.ad_library_url);
  const firstNewEvidenceUrl = newCompetitorProducts[0]?.evidenceAdUrl || defaultEvidenceUrl;

  const metricRows: StoreComparisonMetricRow[] = [
    {
      id: 'total-products',
      section: 'products',
      labelAr: 'إجمالي المنتجات',
      labelEn: 'Total Products',
      myValueDisplay: `${myStore.productsCount}`,
      competitorValueDisplay: `${competitor.productDiversity}`,
      winner:
        myStore.productsCount > competitor.productDiversity
          ? 'mine'
          : myStore.productsCount < competitor.productDiversity
            ? 'competitor'
            : 'tie',
      evidenceAdUrl: defaultEvidenceUrl,
    },
    {
      id: 'new-missing-products',
      section: 'products',
      labelAr: 'منتجات جديدة عند المنافس (آخر 14 يوم)',
      labelEn: 'New Competitor Products (14d)',
      myValueDisplay: `${myStore.products.length} متاح`,
      competitorValueDisplay: `${newCompetitorProducts.length} فرصة جديدة`,
      winner: newCompetitorProducts.length === 0 ? 'mine' : 'competitor',
      evidenceAdUrl: firstNewEvidenceUrl,
    },
    {
      id: 'active-ads',
      section: 'ads',
      labelAr: 'إجمالي الإعلانات النشطة',
      labelEn: 'Total Active Ads',
      myValueDisplay: `${myActiveAds}`,
      competitorValueDisplay: `${competitor.totalActiveAds}`,
      winner:
        myActiveAds > competitor.totalActiveAds
          ? 'mine'
          : myActiveAds < competitor.totalActiveAds
            ? 'competitor'
            : 'tie',
      evidenceAdUrl: defaultEvidenceUrl,
    },
    {
      id: 'longest-ad',
      section: 'ads',
      labelAr: 'أطول إعلان تشغيلاً',
      labelEn: 'Longest Running Ad',
      myValueDisplay: `${myLongestAd} يوم`,
      competitorValueDisplay: `${competitor.longestRunningAdDays} يوم`,
      winner:
        myLongestAd > competitor.longestRunningAdDays
          ? 'mine'
          : myLongestAd < competitor.longestRunningAdDays
            ? 'competitor'
            : 'tie',
      evidenceAdUrl: defaultEvidenceUrl,
    },
    {
      id: 'new-ads-30d',
      section: 'ads',
      labelAr: 'إعلانات جديدة آخر 30 يوم',
      labelEn: 'New Ads (Last 30 Days)',
      myValueDisplay: `${myNewAds30d}`,
      competitorValueDisplay: `${competitor.newAdsLast30Days}`,
      winner:
        myNewAds30d > competitor.newAdsLast30Days
          ? 'mine'
          : myNewAds30d < competitor.newAdsLast30Days
            ? 'competitor'
            : 'tie',
      evidenceAdUrl: defaultEvidenceUrl,
    },
    {
      id: 'ad-frequency',
      section: 'ads',
      labelAr: 'معدل إطلاق الإعلانات',
      labelEn: 'Ads Frequency',
      myValueDisplay: myFreqDays ? `إعلان كل ${myFreqDays} يوم` : 'غير مربوط',
      competitorValueDisplay: competitor.adFrequencyDays
        ? `إعلان كل ${competitor.adFrequencyDays} يوم`
        : '—',
      winner:
        myFreqDays && competitor.adFrequencyDays
          ? myFreqDays < competitor.adFrequencyDays
            ? 'mine'
            : myFreqDays > competitor.adFrequencyDays
              ? 'competitor'
              : 'tie'
          : 'tie',
      evidenceAdUrl: defaultEvidenceUrl,
    },
    {
      id: 'store-status',
      section: 'health',
      labelAr: 'حالة المتجر',
      labelEn: 'Store Status',
      myValueDisplay: myStore.status === 'connected' ? 'نشط ومتصل' : 'متوقف',
      competitorValueDisplay: competitor.status === 'active' ? 'نشط' : 'متوقف مؤقتاً',
      winner:
        myStore.status === 'connected' && competitor.status !== 'active'
          ? 'mine'
          : myStore.status !== 'connected' && competitor.status === 'active'
            ? 'competitor'
            : 'tie',
      evidenceAdUrl: defaultEvidenceUrl,
    },
    {
      id: 'last-activity',
      section: 'health',
      labelAr: 'آخر نشاط (طلب / إعلان)',
      labelEn: 'Last Activity',
      myValueDisplay: myLastActivityLabel,
      competitorValueDisplay: `${competitor.lastAdDate} (منذ ${competitor.lastAdActivityDaysAgo} يوم)`,
      winner: 'tie',
      evidenceAdUrl: defaultEvidenceUrl,
    },
    {
      id: 'diversity',
      section: 'health',
      labelAr: 'تنوع المنتجات',
      labelEn: 'Product Diversity',
      myValueDisplay: `${myStore.productsCount} منتج`,
      competitorValueDisplay: `${competitor.productDiversity} منتج`,
      winner:
        myStore.productsCount > competitor.productDiversity
          ? 'mine'
          : myStore.productsCount < competitor.productDiversity
            ? 'competitor'
            : 'tie',
      evidenceAdUrl: defaultEvidenceUrl,
    },
  ];

  // Generate 3 actionable Arabic insights directly from the real data
  const insights: string[] = [];

  const pricier = priceComparisons.filter((r) => r.difference > 0).sort((a, b) => b.difference - a.difference)[0];
  if (pricier) {
    const unit = currencyLabelAr(pricier.currency);
    insights.push(
      `منافسك أرخص منك بـ ${pricier.difference} ${unit} في "${pricier.productName}" (${pricier.myPrice} مقابل ${pricier.competitorPrice})، خفض سعرك أو ضيف هدية/شحن مجاني.`
    );
  }

  if (newCompetitorProducts.length > 0) {
    const firstNew = newCompetitorProducts[0];
    insights.push(
      `منافسك بدأ يعلن عن منتج جديد "${firstNew.name}" من ${firstNew.firstSeenDaysAgo} يوم ومش موجود عندك — اختبره في متجرك قبل ما ينتشر.`
    );
  }

  if (competitor.adFrequencyDays && (!myFreqDays || competitor.adFrequencyDays < myFreqDays)) {
    insights.push(
      myFreqDays
        ? `انت بتنزل إعلان كل ${myFreqDays} يوم، ومنافسك كل ${competitor.adFrequencyDays} يوم — زود وتيرة اختبار الإعلانات للحفاظ على حصتك.`
        : `منافسك بينزل إعلان جديد كل ${competitor.adFrequencyDays} يوم (${competitor.totalActiveAds} إعلان نشط) — اربط إعلانات صفحتك وزود عدد الإعلانات للمنافسة.`
    );
  }

  if (insights.length < 3 && competitor.growthBadge === 'expanding') {
    insights.push(
      `المنافس "${competitor.pageName}" في حالة توسّع قوي (${competitor.newAdsLast30Days} إعلان جديد آخر 30 يوم) — راقب منتجاته الأطول تشغيلاً (${competitor.longestRunningAdDays} يوم).`
    );
  }

  if (insights.length < 3 && missingProducts.length > 0) {
    const sample = missingProducts
      .slice(0, 2)
      .map((p) => p.name)
      .join('، ');
    insights.push(
      `في ${missingProducts.length} منتجات عند المنافس مش موجودة في متجرك حالياً (مثل: ${sample}) — أضفها لزيادة تنوع متجرك ومعدل التحويل.`
    );
  }

  if (insights.length < 3) {
    insights.push(
      `متوسط أداء متجرك الحالي (${myStore.productsCount} منتج، ${myStore.ordersLast30Days} طلب آخر 30 يوم) — استمر في تتبع "${competitor.pageName}" لاقتناص أي منتج جديد فور إطلاقه.`
    );
  }

  return {
    competitor,
    myStore,
    priceComparisons,
    newCompetitorProducts,
    missingProducts,
    metricRows,
    aiInsightsAr: insights.slice(0, 3),
    dataSourceLog: {
      totalAdsFoundInApify: competitor.totalAds,
      lastSyncIso: competitor.lastApifySyncAt,
      ageMinutes: competitor.lastApifySyncAgeMinutes,
      isStaleOver24h: competitor.isDataStaleOver24h,
    },
  };
}
