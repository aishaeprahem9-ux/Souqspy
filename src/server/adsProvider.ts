import {
  detectDialectFromCountry,
  expandDialectSynonyms,
  isArabCountryCode,
} from '../utils/arabCountries';
import { getGlobalCountry, isValidIsoCountryCode } from '../utils/globalCountries';
import {
  computeExactDaysRunning,
  detectStrictCodInText,
  doesAdTextMatchKeyword,
  extractSmartProductPrice,
  normalizeArabicSearchText,
} from '../utils/adSearchAndError';

export const PRIMARY_APIFY_ACTOR = 'automation-lab/facebook-ads-library' as const;
export const PRIMARY_APIFY_ACTOR_SLUG = 'automation-lab~facebook-ads-library' as const;
export const BACKUP_APIFY_ACTOR = 'harshmaur/facebook-ads-library-scraper' as const;
export const BACKUP_APIFY_ACTOR_SLUG = 'harshmaur~facebook-ads-library-scraper' as const;
export const FORBIDDEN_EXPENSIVE_ACTOR = 'apify/facebook-ads-scraper' as const;
export const ADS_BATCH_SIZE = 50 as const;
export const MAX_ADS_PER_SEARCH = 5000 as const; // Unlimited paginated ads (50 per batch)

export function normalizeAdSearchLimit(
  requestedLimit?: number,
  maxCap: number = MAX_ADS_PER_SEARCH
): number {
  const safeCap = Math.max(1, Math.floor(maxCap));
  if (typeof requestedLimit !== 'number' || !Number.isFinite(requestedLimit)) {
    return safeCap;
  }
  return Math.min(safeCap, Math.max(1, Math.floor(requestedLimit)));
}

export const APIFY_ACTOR_PRICING = {
  primary: {
    actor: PRIMARY_APIFY_ACTOR,
    starterPer1kUsd: 0.5,
    freePer1kUsd: 0.575,
    builtInProxy: true,
  },
  backup: {
    actor: BACKUP_APIFY_ACTOR,
    starterPer1kUsd: 0.5,
    builtInProxy: true,
  },
} as const;

export interface RealAdRecord {
  advertiser_name: string;
  ad_text: string;
  media_url: string | null;
  media_type: 'image' | 'video';
  country: string;
  platform: 'Facebook' | 'Instagram' | 'TikTok';
  start_date: string;
  days_running: number;
  ad_library_url: string;
  price: number | null;
  currency: string;
  cod_detected: boolean;
  category: string;
  dialect: string;
  video_type: 'UGC' | 'Animation' | 'Review' | 'Unboxing' | 'Static';
  source: 'apify';
}

export interface SearchRealAdsResult {
  ads: RealAdRecord[];
  source: 'apify';
  actorUsed: string;
  primaryStopped: boolean;
  backupUsed: boolean;
  providerErrors: string[];
}

function formatStartDateIso(rawDate: unknown): string {
  if (typeof rawDate === 'number' && Number.isFinite(rawDate) && rawDate > 0) {
    const ms = rawDate < 10_000_000_000 ? rawDate * 1000 : rawDate;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const str = String(rawDate || '').trim();
  if (/^\d{9,13}$/.test(str)) {
    const num = Number(str);
    const ms = num < 10_000_000_000 ? num * 1000 : num;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return str.slice(0, 10) || new Date().toISOString().slice(0, 10);
}

function normalizePlatform(raw: unknown): 'Facebook' | 'Instagram' | 'TikTok' {
  const str = String(raw || '').toLowerCase();
  if (str.includes('tiktok')) return 'TikTok';
  if (str.includes('instagram')) return 'Instagram';
  return 'Facebook';
}

function normalizeCategory(text: string): string {
  if (/عباية|عبايات|ملابس|حذاء|أحذية|احذية|كوتشي|شوز|سنيكرز|جزمة|صندل|سبادري|بوط|سليبر|شبشب|شباشب|نعال|كنادر|كعب|لوفر|شنطة|شنط|حقيبة|حقائب|باج|باق|فستان|بنطلون|بناطيل|قميص|تيشيرت|جاكيت|جاكت|fashion|shoes|sneakers|handbag|\bbag\b/i.test(text)) {
    return 'Fashion';
  }
  if (/ساعة|ساعات|ووتش|سمارت ووتش|سماعة|ايربودز|شاحن|جهاز|ذكي|باور بانك|gadget|smartwatch|watch/i.test(text)) {
    return 'Gadgets';
  }
  if (/بشرة|كريم|شعر|تجميل|عطر|عطور|برفان|بارفان|مسك|عود|سيروم|مكواة|سيشوار|ليسور|beauty|skin|perfume/i.test(text)) {
    return 'Beauty';
  }
  if (/صحة|ركبة|ظهر|مشد|كورسيه|فيتامين|تخسيس|نحافة|health/i.test(text)) {
    return 'Health';
  }
  if (/مطبخ|منزل|تنظيف|غرفة|بيت|طاولة|ديكور|مكنسة|ممسحة|قلاية|خلاط|home/i.test(text)) {
    return 'Home';
  }
  if (/طفل|أطفال|لعبة|ألعاب|بيبي|kids/i.test(text)) {
    return 'Kids';
  }
  if (/قطط|كلاب|حيوان|pets/i.test(text)) {
    return 'Pets';
  }
  return 'Gadgets';
}

export function normalizeRawAd(
  raw: Record<string, unknown>,
  country: string
): RealAdRecord | null {
  const upperTarget = country.trim().toUpperCase();
  const isGlobalFallback = upperTarget === 'ALL';
  if (!isGlobalFallback && typeof raw.country === 'string' && raw.country.trim().length === 2) {
    if (raw.country.trim().toUpperCase() !== upperTarget) {
      return null;
    }
  }
  const reachedCountries = Array.isArray(raw.adReachedCountries)
    ? raw.adReachedCountries
    : Array.isArray(raw.reachedCountries)
      ? raw.reachedCountries
      : null;
  if (!isGlobalFallback && reachedCountries && reachedCountries.length > 0) {
    const matchesTarget = reachedCountries.some((c) => {
      const code = String(c || '').trim().toUpperCase();
      return code === 'ALL' || code === upperTarget;
    });
    if (!matchesTarget) return null;
  }

  const advertiserName = String(
    raw.pageName ||
      raw.page_name ||
      raw.advertiser_name ||
      raw.advertiserName ||
      (raw.pageInfo && typeof raw.pageInfo === 'object'
        ? (raw.pageInfo as Record<string, unknown>).name || ''
        : '')
  ).trim();
  const snapshot = (raw.snapshot && typeof raw.snapshot === 'object' ? raw.snapshot : {}) as Record<string, unknown>;
  const bodyObj = (snapshot.body && typeof snapshot.body === 'object' ? snapshot.body : {}) as Record<string, unknown>;
  const cards = Array.isArray(snapshot.cards) ? (snapshot.cards as Array<Record<string, unknown>>) : [];
  const images = Array.isArray(snapshot.images) ? (snapshot.images as Array<Record<string, unknown>>) : [];
  const videos = Array.isArray(snapshot.videos) ? (snapshot.videos as Array<Record<string, unknown>>) : [];

  const bodyText = String(
    raw.bodyText ||
      bodyObj.text ||
      (typeof snapshot.body === 'string' ? snapshot.body : '') ||
      raw.ad_text ||
      raw.adText ||
      raw.ad_creative_body ||
      raw.body ||
      raw.text ||
      cards[0]?.body ||
      ''
  ).trim();

  const titleText = String(
    raw.title ||
      snapshot.title ||
      cards[0]?.title ||
      raw.headline ||
      ''
  ).trim();

  const descText = String(
    raw.linkDescription ||
      snapshot.link_description ||
      cards[0]?.link_description ||
      raw.linkCaption ||
      ''
  ).trim();

  const textParts: string[] = [];
  for (const part of [bodyText, titleText, descText]) {
    if (part && !textParts.some((existing) => existing.includes(part))) {
      textParts.push(part);
    }
  }
  const adText = textParts.join(' — ').trim();

  if (!advertiserName && !adText) return null;

  const rawVideoUrls = Array.isArray(raw.videoUrls) ? raw.videoUrls : [];
  const rawImageUrls = Array.isArray(raw.imageUrls) ? raw.imageUrls : [];
  const rawVideoPreviewUrls = Array.isArray(raw.videoPreviewUrls) ? raw.videoPreviewUrls : [];

  const videoUrl = String(
    rawVideoUrls[0] ||
      videos[0]?.video_hd_url ||
      videos[0]?.video_sd_url ||
      cards[0]?.video_hd_url ||
      cards[0]?.video_sd_url ||
      raw.video_url ||
      raw.videoUrl ||
      ''
  ).trim();
  const imageUrl = String(
    rawImageUrls[0] ||
      rawVideoPreviewUrls[0] ||
      images[0]?.original_image_url ||
      images[0]?.resized_image_url ||
      cards[0]?.original_image_url ||
      cards[0]?.resized_image_url ||
      raw.image_url ||
      raw.imageUrl ||
      raw.media_url ||
      raw.mediaUrl ||
      ''
  ).trim();

  const mediaUrl = videoUrl || imageUrl || null;
  const mediaType: 'image' | 'video' = videoUrl ? 'video' : 'image';

  const rawStartDateInput =
    raw.startDate ??
    raw.start_date_formatted ??
    raw.start_date ??
    raw.ad_delivery_start_time ??
    raw.startDateFormatted ??
    null;
  const startDate = formatStartDateIso(rawStartDateInput);
  const daysRunning = computeExactDaysRunning(
    startDate,
    typeof raw.days_running === 'number' ? raw.days_running : undefined
  );

  const adArchiveId = String(raw.adArchiveId || raw.ad_archive_id || raw.id || '').trim();
  const adLibraryUrl = String(
    raw.adLibraryUrl ||
      raw.ad_library_url ||
      raw.url ||
      (adArchiveId
        ? `https://www.facebook.com/ads/library/?id=${encodeURIComponent(adArchiveId)}`
        : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${upperTarget}`)
  );

  const platforms = Array.isArray(raw.platforms)
    ? raw.platforms.join(',')
    : Array.isArray(raw.publisher_platform)
      ? raw.publisher_platform.join(',')
      : Array.isArray(raw.publisherPlatform)
        ? raw.publisherPlatform.join(',')
        : raw.platform;

  const effectiveCountryForMeta = isGlobalFallback ? 'US' : upperTarget;
  const countryCurrency = getGlobalCountry(effectiveCountryForMeta).currency;

  return {
    advertiser_name: advertiserName || 'Meta Advertiser',
    ad_text: adText || 'إعلان بدون نص وصفي',
    media_url: mediaUrl,
    media_type: mediaType,
    country: upperTarget,
    platform: normalizePlatform(platforms),
    start_date: startDate,
    days_running: daysRunning,
    ad_library_url: adLibraryUrl,
    price: extractSmartProductPrice(adText, countryCurrency),
    currency: countryCurrency,
    cod_detected: detectStrictCodInText(adText),
    category: normalizeCategory(adText),
    dialect: detectDialectFromCountry(upperTarget),
    video_type: mediaType === 'video' ? 'UGC' : 'Static',
    source: 'apify',
  };
}

function dedupeAndFilterRelevantAds(
  items: RealAdRecord[],
  country: string,
  matchTerms: string[],
  limit: number,
  maxCap: number = MAX_ADS_PER_SEARCH
): RealAdRecord[] {
  const safeLimit = normalizeAdSearchLimit(limit, maxCap);
  const seen = new Set<string>();
  const filtered: RealAdRecord[] = [];
  const upperCountry = country.toUpperCase();
  const isGlobalFallback = upperCountry === 'ALL';

  for (const ad of items) {
    if (!isGlobalFallback && ad.country.toUpperCase() !== upperCountry) continue;
    if (matchTerms.length > 0 && !doesAdTextMatchKeyword(ad.ad_text, matchTerms)) {
      continue;
    }
    const textNoUrls = normalizeArabicSearchText(
      ad.ad_text.replace(/\s*—\s*(?:https?:\/\/|www\.)?\S+\.\S+$/i, '')
    );
    const key = `${normalizeArabicSearchText(ad.advertiser_name)}::${textNoUrls.slice(0, 140)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    filtered.push(ad);
    if (filtered.length >= safeLimit) break;
  }

  return filtered;
}

async function runApifyActor(params: {
  actorSlug: string;
  actorDisplayName: string;
  apifyApiKey: string;
  payload: Record<string, unknown>;
  country: string;
  matchTerms: string[];
  limit: number;
  maxCap?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<RealAdRecord[]> {
  const {
    actorSlug,
    actorDisplayName,
    apifyApiKey,
    payload,
    country,
    matchTerms,
    limit,
    maxCap = MAX_ADS_PER_SEARCH,
    timeoutMs = 55000,
    fetchImpl = fetch,
  } = params;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = `https://api.apify.com/v2/acts/${actorSlug}/run-sync-get-dataset-items?token=${encodeURIComponent(
      apifyApiKey.trim()
    )}&timeout=50`;

    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`${actorDisplayName} HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`);
    }

    const rawItems = (await res.json()) as unknown;
    if (!Array.isArray(rawItems)) {
      throw new Error(`${actorDisplayName} returned non-array payload`);
    }

    const normalized = (rawItems as Array<Record<string, unknown>>)
      .map((item) => normalizeRawAd(item, country))
      .filter((item): item is RealAdRecord => item !== null);

    return dedupeAndFilterRelevantAds(normalized, country, matchTerms, limit, maxCap);
  } finally {
    clearTimeout(timer);
  }
}

export function getFallbackCountriesForMarket(countryCode: string): string[] {
  const upper = String(countryCode || '').trim().toUpperCase();
  const region = upper && upper !== 'ALL' ? getGlobalCountry(upper).region : 'north_america';
  let candidates: string[];
  switch (region) {
    case 'popular_arab':
    case 'middle_east':
      candidates = ['AE', 'SA', 'EG', 'US', 'ALL'];
      break;
    case 'europe':
      candidates = ['GB', 'DE', 'FR', 'US', 'ALL'];
      break;
    case 'north_america':
      candidates = ['US', 'CA', 'GB', 'ALL'];
      break;
    case 'south_america':
      candidates = ['BR', 'MX', 'US', 'ALL'];
      break;
    case 'asia':
      candidates = ['SG', 'IN', 'GB', 'US', 'ALL'];
      break;
    case 'africa':
      candidates = ['ZA', 'NG', 'EG', 'US', 'ALL'];
      break;
    case 'oceania':
      candidates = ['AU', 'NZ', 'US', 'ALL'];
      break;
    default:
      candidates = ['US', 'GB', 'ALL'];
      break;
  }
  return Array.from(new Set(candidates.filter((c) => c !== upper)));
}

export async function searchRealAds(params: {
  query: string;
  country: string;
  platform?: string;
  category?: string;
  dialect?: string;
  synonyms?: string[];
  limit?: number;
  maxCap?: number;
  allowSaturationCountries?: boolean;
  allowAllCountry?: boolean;
  expandAllCountries?: boolean;
  enabledCountries?: readonly string[];
  apifyApiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<SearchRealAdsResult> {
  const {
    query,
    country,
    dialect,
    synonyms,
    limit,
    maxCap = MAX_ADS_PER_SEARCH,
    allowSaturationCountries = false,
    allowAllCountry = false,
    expandAllCountries = false,
    enabledCountries,
    apifyApiKey,
    fetchImpl = fetch,
  } = params;
  const effectiveCap = Math.max(1, Math.min(50, Math.floor(maxCap)));
  const effectiveLimit = normalizeAdSearchLimit(limit, effectiveCap);

  const upperCountry = country.trim().toUpperCase();
  const isAllCountry = allowAllCountry && upperCountry === 'ALL';
  if (!isAllCountry && !isValidIsoCountryCode(upperCountry)) {
    throw new Error('INVALID_COUNTRY_CODE');
  }
  void allowSaturationCountries;
  void expandAllCountries;
  void enabledCountries;

  if (!apifyApiKey || !apifyApiKey.trim()) {
    throw new Error('APIFY_API_KEY_NOT_CONFIGURED');
  }

  const cleanKey = apifyApiKey.trim();
  const hasArabicQuery = /[\u0600-\u06FF]/.test(query);
  const shouldUseArabicDialect = !isAllCountry && (isArabCountryCode(upperCountry) || hasArabicQuery);
  const preferredDialect =
    dialect && dialect !== 'all'
      ? dialect
      : isArabCountryCode(upperCountry)
        ? detectDialectFromCountry(upperCountry)
        : 'egyptian';
  const matchTerms = Array.from(
    new Set(
      [
        query.trim(),
        ...(Array.isArray(synonyms) ? synonyms : []),
        ...(shouldUseArabicDialect ? expandDialectSynonyms(query, preferredDialect) : []),
      ].filter(Boolean)
    )
  );
  // Query up to 3 top terms with maxAds strictly <= effectiveLimit (50 saturation)
  const apifyQueries = matchTerms.slice(0, 3);
  const adLibrarySearchUrl = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${encodeURIComponent(
    upperCountry
  )}&q=${encodeURIComponent(query)}&search_type=keyword_unordered&media_type=all`;

  const providerErrors: string[] = [];
  let primaryStopped = false;

  // 1. Primary Actor: automation-lab/facebook-ads-library (built-in proxy, $0.50/1k Starter | $0.575/1k Free)
  try {
    const primaryAds = await runApifyActor({
      actorSlug: PRIMARY_APIFY_ACTOR_SLUG,
      actorDisplayName: PRIMARY_APIFY_ACTOR,
      apifyApiKey: cleanKey,
      payload: {
        searchQueries: apifyQueries,
        country: upperCountry,
        activeStatus: 'active',
        maxAds: effectiveLimit,
      },
      country: upperCountry,
      matchTerms,
      limit: effectiveLimit,
      maxCap: effectiveCap,
      fetchImpl,
    });

    return {
      ads: primaryAds,
      source: 'apify',
      actorUsed: PRIMARY_APIFY_ACTOR,
      primaryStopped: false,
      backupUsed: false,
      providerErrors,
    };
  } catch (err) {
    primaryStopped = true;
    providerErrors.push(err instanceof Error ? err.message : String(err));
  }

  // 2. Auto-Failover Backup Actor: harshmaur/facebook-ads-library-scraper ($0.50/1k)
  try {
    const backupAds = await runApifyActor({
      actorSlug: BACKUP_APIFY_ACTOR_SLUG,
      actorDisplayName: BACKUP_APIFY_ACTOR,
      apifyApiKey: cleanKey,
      payload: {
        urls: [{ url: adLibrarySearchUrl }],
        count: effectiveLimit,
        limitPerSource: effectiveLimit,
      },
      country: upperCountry,
      matchTerms,
      limit: effectiveLimit,
      maxCap: effectiveCap,
      fetchImpl,
    });

    return {
      ads: backupAds,
      source: 'apify',
      actorUsed: BACKUP_APIFY_ACTOR,
      primaryStopped,
      backupUsed: true,
      providerErrors,
    };
  } catch (err) {
    providerErrors.push(err instanceof Error ? err.message : String(err));
  }

  const error = new Error(providerErrors.join(' | '));
  (error as Error & { primaryStopped?: boolean }).primaryStopped = primaryStopped;
  throw error;
}
