import { computeExactDaysRunning, normalizeArabicSearchText } from './adSearchAndError';
import { GLOBAL_COUNTRY_MAP, getGlobalCountry } from './globalCountries';
import type { RealAdDoc } from '../types';

export interface TrendCountryOption {
  code: string;
  flag: string;
  nameAr: string;
  nameEn: string;
}

export const TREND_ALL_COUNTRIES_CODE = 'ALL';
export const MIN_TREND_ADS_REQUIRED = 3;
export const TREND_PREDICTOR_CREDIT_COST = 2;

export const TREND_COUNTRY_OPTIONS: readonly TrendCountryOption[] = [
  { code: 'ALL', flag: '🌍', nameAr: 'كل الدول العربية', nameEn: 'All Arab Countries' },
  { code: 'EG', flag: '🇪🇬', nameAr: 'مصر', nameEn: 'Egypt' },
  { code: 'SA', flag: '🇸🇦', nameAr: 'السعودية', nameEn: 'Saudi Arabia' },
  { code: 'AE', flag: '🇦🇪', nameAr: 'الإمارات', nameEn: 'UAE' },
  { code: 'KW', flag: '🇰🇼', nameAr: 'الكويت', nameEn: 'Kuwait' },
  { code: 'QA', flag: '🇶🇦', nameAr: 'قطر', nameEn: 'Qatar' },
  { code: 'BH', flag: '🇧🇭', nameAr: 'البحرين', nameEn: 'Bahrain' },
  { code: 'OM', flag: '🇴🇲', nameAr: 'عمان', nameEn: 'Oman' },
  { code: 'JO', flag: '🇯🇴', nameAr: 'الأردن', nameEn: 'Jordan' },
  { code: 'MA', flag: '🇲🇦', nameAr: 'المغرب', nameEn: 'Morocco' },
  { code: 'DZ', flag: '🇩🇿', nameAr: 'الجزائر', nameEn: 'Algeria' },
  { code: 'IQ', flag: '🇮🇶', nameAr: 'العراق', nameEn: 'Iraq' },
  { code: 'TN', flag: '🇹🇳', nameAr: 'تونس', nameEn: 'Tunisia' },
  { code: 'YE', flag: '🇾🇪', nameAr: 'اليمن', nameEn: 'Yemen' },
  { code: 'LB', flag: '🇱🇧', nameAr: 'لبنان', nameEn: 'Lebanon' },
  { code: 'SY', flag: '🇸🇾', nameAr: 'سوريا', nameEn: 'Syria' },
  { code: 'PS', flag: '🇵🇸', nameAr: 'فلسطين', nameEn: 'Palestine' },
  { code: 'SD', flag: '🇸🇩', nameAr: 'السودان', nameEn: 'Sudan' },
  { code: 'LY', flag: '🇱🇾', nameAr: 'ليبيا', nameEn: 'Libya' },
  { code: 'MR', flag: '🇲🇷', nameAr: 'موريتانيا', nameEn: 'Mauritania' },
  { code: 'TR', flag: '🇹🇷', nameAr: 'تركيا', nameEn: 'Turkey' },
] as const;

export type TrendPredictionLevel = 'exploding' | 'rising' | 'stable' | 'declining';

export interface ProductTrendForecast {
  rank: number;
  productKey: string;
  productName: string;
  activeAdsCount: number;
  recentAdsUnder7d: number;
  avgDaysRunning: number;
  growthRate: number;
  breakoutIndex: number;
  predictionLabel: '🔥 سينفجر' | '📈 صاعد' | '➡️ مستقر' | '📉 هابط';
  predictionLevel: TrendPredictionLevel;
  platforms: string[];
  countries: string[];
  category: string;
  avgPrice: number | null;
  currency: string;
  sampleAdvertisers: string[];
}

export type RealTrendCalculationResult =
  | {
      status: 'ok';
      countryCode: string;
      countryNameAr: string;
      countryNameEn: string;
      totalAdsAnalyzed: number;
      totalProductsGrouped: number;
      products: ProductTrendForecast[];
      computedAt: string;
    }
  | {
      status: 'insufficient_data';
      countryCode: string;
      countryNameAr: string;
      countryNameEn: string;
      totalAdsFound: number;
      minRequired: number;
      messageAr: string;
      messageEn: string;
      computedAt: string;
    };

export function getTrendCountryOption(code: string): TrendCountryOption {
  const clean = String(code || '').trim().toUpperCase();
  if (clean === TREND_ALL_COUNTRIES_CODE) {
    return { code: 'ALL', flag: '🌍', nameAr: 'كل الدول (195+)', nameEn: 'All Countries (195+)' };
  }
  const existing = TREND_COUNTRY_OPTIONS.find((c) => c.code === clean);
  if (existing) return existing;
  if (GLOBAL_COUNTRY_MAP.has(clean)) {
    const gc = getGlobalCountry(clean);
    return {
      code: gc.code,
      flag: gc.flag,
      nameAr: gc.nameAr,
      nameEn: gc.nameEn,
    };
  }
  return TREND_COUNTRY_OPTIONS[0];
}

export function getTrendPredictionStatus(breakoutIndex: number): {
  label: '🔥 سينفجر' | '📈 صاعد' | '➡️ مستقر' | '📉 هابط';
  level: TrendPredictionLevel;
} {
  if (breakoutIndex >= 70) {
    return { label: '🔥 سينفجر', level: 'exploding' };
  }
  if (breakoutIndex >= 50) {
    return { label: '📈 صاعد', level: 'rising' };
  }
  if (breakoutIndex >= 30) {
    return { label: '➡️ مستقر', level: 'stable' };
  }
  return { label: '📉 هابط', level: 'declining' };
}

interface CanonicalProductRule {
  canonicalName: string;
  key: string;
  terms: string[];
}

const CANONICAL_PRODUCT_RULES: CanonicalProductRule[] = [
  {
    canonicalName: 'ساعة ذكية',
    key: 'smartwatch',
    terms: ['سمارت ووتش', 'ساعه ذكيه', 'ساعة ذكية', 'smartwatch', 'smart watch', 'ساعه الترا', 'ساعة الترا'],
  },
  {
    canonicalName: 'ساعة يد',
    key: 'watch',
    terms: ['ساعه يد', 'ساعة يد', 'ساعه رجالي', 'ساعة رجالية', 'ساعه نسائيه', 'ساعة نسائية', 'ساعات فخمه'],
  },
  {
    canonicalName: 'سماعة بلوتوث',
    key: 'earbuds',
    terms: ['سماعه بلوتوث', 'سماعة بلوتوث', 'سماعات بلوتوث', 'ايربودز', 'airpods', 'earbuds', 'سماعه لاسلكيه', 'سماعة لاسلكية', 'هيدفون', 'كيتمان'],
  },
  {
    canonicalName: 'حذاء رياضي',
    key: 'sneakers',
    terms: ['حذاء رياضي', 'كوتشي', 'سنيكرز', 'سبادري', 'حذاء', 'احذيه', 'شوز', 'جزمه', 'صندل', 'sneakers', 'shoes'],
  },
  {
    canonicalName: 'عباية نسائية',
    key: 'abaya',
    terms: ['عبايه', 'عباية', 'عبايات', 'دراعه', 'كندوره', 'قفطان', 'جلابيه', 'جلابه', 'abaya'],
  },
  {
    canonicalName: 'حقيبة نسائية',
    key: 'bag',
    terms: ['شنطه يد', 'شنطة يد', 'شنطه نسائيه', 'حقيبه', 'حقيبة', 'شنطه', 'شنطة', 'شنط', 'باك باك', 'handbag', 'backpack'],
  },
  {
    canonicalName: 'مجفف ومصفف شعر',
    key: 'hair_dryer',
    terms: ['مجفف شعر', 'مجفف الشعر', 'مصفف شعر', 'سيشوار', 'استشوار', 'فرشاه حراريه', 'hair dryer'],
  },
  {
    canonicalName: 'مكواة بخار وشعر',
    key: 'iron',
    terms: ['مكواه بخار', 'مكواة بخار', 'مكواه شعر', 'مكواه', 'مكواة', 'ليسور', 'بيبي ليس'],
  },
  {
    canonicalName: 'هودي شتوي',
    key: 'hoodie',
    terms: ['هودي', 'هوديز', 'سويت شيرت', 'بلوفر', 'كابيشون', 'hoodie', 'sweatshirt'],
  },
  {
    canonicalName: 'عطر وبخور',
    key: 'perfume',
    terms: ['عطر', 'عطور', 'برفان', 'برفيوم', 'بارفان', 'دهن عود', 'بخور', 'مسك', 'perfume'],
  },
  {
    canonicalName: 'فستان سهرة وكاجوال',
    key: 'dress',
    terms: ['فستان', 'فساتين', 'دريس', 'كسوه', 'dress'],
  },
  {
    canonicalName: 'تيشيرت وقميص',
    key: 'tshirt',
    terms: ['تيشيرت', 'تي شيرت', 'تشيرت', 'قميص', 'قمصان', 'بلوزه', 'تريكو', 'tshirt', 't-shirt'],
  },
  {
    canonicalName: 'نظارة شمسية',
    key: 'sunglasses',
    terms: ['نظاره شمسيه', 'نظارة شمسية', 'نظاره شمس', 'نضاره شمس', 'نظاره', 'نظارة', 'نضاره', 'نظارات'],
  },
  {
    canonicalName: 'سيروم وكريم تفتيح البشرة',
    key: 'skincare',
    terms: ['كريم تفتيح', 'تفتيح البشره', 'تبييض البشره', 'سيروم', 'غسول', 'مرطب', 'واقي شمس', 'نضاره البشره', 'skincare'],
  },
  {
    canonicalName: 'مشد وحزام تخسيس',
    key: 'slimming',
    terms: ['حزام تخسيس', 'مشد جسم', 'كورسيه', 'مشد', 'تخسيس', 'نحافه'],
  },
  {
    canonicalName: 'قلاية هوائية بدون زيت',
    key: 'airfryer',
    terms: ['قلايه هوائيه', 'قلاية هوائية', 'قلايه بدون زيت', 'قلاية بدون زيت', 'air fryer'],
  },
  {
    canonicalName: 'مكنسة وممسحة تنظيف',
    key: 'vacuum',
    terms: ['مكنسه كهربائيه', 'مكنسه لاسلكيه', 'ممسحه بخار', 'مكنسه', 'مكنسة', 'ممسحه', 'شطابه'],
  },
  {
    canonicalName: 'جهاز مساج واسترخاء',
    key: 'massager',
    terms: ['جهاز مساج', 'مسدس مساج', 'مدلك', 'مساج', 'massager'],
  },
  {
    canonicalName: 'كاميرا مراقبة ذكية',
    key: 'camera',
    terms: ['كاميرا مراقبه', 'كاميرا مراقبة', 'كاميرا واي فاي', 'كاميرا ذكيه', 'camera'],
  },
];

const PROMO_STOP_PATTERNS: RegExp[] = [
  /https?:\/\/\S+/gi,
  /www\.\S+/gi,
  /#[\p{L}\p{N}_]+/gu,
  /@[\p{L}\p{N}_.]+/gu,
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,
  /\b(?:whatsapp|wa\.me|dm|order now|buy now|free shipping|cod|cash on delivery)\b/gi,
  /(?:اطلب الان|اطلب الآن|اطلبها الان|احجز الان|تسوق الان|توصيل مجاني|شحن مجاني|الدفع عند الاستلام|دفع عند الاستلام|سلم واستلم|لفتره محدوده|لفترة محدودة|عرض خاص|عرض اليوم|خصم\s*\d*%?|بخصم\s*\d*%?|فقط\s*بـ?\s*\d+|بسعر\s*\d+|السعر\s*\d+)/gi,
  /\b\d+(?:\.\d+)?\s*(?:sar|aed|egp|kwd|qar|bhd|omr|mad|dzd|tnd|jod|iqd|try|usd|eur|ريال|جنيه|درهم|دينار|ليرة|ليره)\b/gi,
];

const GENERIC_LEADING_PHRASES = new Set([
  'عرض',
  'عروض',
  'تخفيض',
  'تخفيضات',
  'خصم',
  'حصريا',
  'حصري',
  'جديد',
  'وصل',
  'متوفر',
  'تشكيله',
  'تشكيلة',
  'اكتشف',
  'اكتشفوا',
  'تسوق',
  'تسوقوا',
  'تسوقي',
  'احصل',
  'احصلوا',
  'افضل',
  'أفضل',
  'اقوي',
  'أقوى',
]);

export function extractProductNameFromAd(
  ad: Pick<RealAdDoc, 'ad_text' | 'advertiser_name' | 'category'> & { product_name?: string }
): { key: string; name: string } {
  const explicit = typeof ad.product_name === 'string' ? ad.product_name.trim() : '';
  if (explicit && explicit.length >= 2) {
    const norm = normalizeArabicSearchText(explicit);
    return { key: norm || explicit.toLowerCase(), name: explicit.slice(0, 60) };
  }

  const rawText = String(ad.ad_text || '').trim();
  const normText = normalizeArabicSearchText(rawText);

  if (normText && normText !== normalizeArabicSearchText('إعلان بدون نص وصفي')) {
    // 1. Check canonical product matches inside ad_text (matching longest/most-specific rules first)
    for (const rule of CANONICAL_PRODUCT_RULES) {
      for (const term of rule.terms) {
        const normTerm = normalizeArabicSearchText(term);
        if (!normTerm) continue;
        const regex = new RegExp(`(?:^|[^\\p{L}\\p{N}])${normTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`, 'u');
        if (regex.test(normText)) {
          return { key: rule.key, name: rule.canonicalName };
        }
      }
    }

    // 2. Otherwise extract clean product headline from the first meaningful segment of ad_text
    let cleaned = rawText.split(/[\n—|•]/)[0] || rawText;
    for (const pat of PROMO_STOP_PATTERNS) {
      cleaned = cleaned.replace(pat, ' ');
    }
    cleaned = cleaned.replace(/[!?؟:؛"()[\]{}«»*_~`<>\\/+=-]+/g, ' ').replace(/\s+/g, ' ').trim();

    const words = cleaned
      .split(' ')
      .map((w) => w.trim())
      .filter((w) => w.length >= 2);

    while (words.length > 2 && GENERIC_LEADING_PHRASES.has(normalizeArabicSearchText(words[0]))) {
      words.shift();
    }

    if (words.length > 0) {
      const candidate = words.slice(0, 4).join(' ').trim();
      if (candidate.length >= 3) {
        const keyNorm = normalizeArabicSearchText(candidate)
          .split(' ')
          .slice(0, 3)
          .join('_');
        return { key: `text:${keyNorm || candidate.toLowerCase()}`, name: candidate.slice(0, 60) };
      }
    }
  }

  const cleanAdvertiser = String(ad.advertiser_name || '').trim();
  const cleanCategory = String(ad.category || '').trim();
  const fallbackLabel =
    cleanAdvertiser && cleanAdvertiser !== 'Meta Advertiser'
      ? cleanAdvertiser.slice(0, 48)
      : cleanCategory
        ? `منتجات ${cleanCategory}`
        : 'منتج متنوع';
  const fallbackKey = normalizeArabicSearchText(fallbackLabel).replace(/\s+/g, '_') || 'misc';
  return { key: `adv:${fallbackKey}`, name: fallbackLabel };
}

export interface CalculateTrendOptions {
  nowMs?: number;
  minRequiredAds?: number;
  topLimit?: number;
}

export function calculateRealTrendForecast(
  allAds: Array<RealAdDoc & { product_name?: string }>,
  selectedCountry: string,
  options: CalculateTrendOptions = {}
): RealTrendCalculationResult {
  const nowMs = options.nowMs ?? Date.now();
  const minRequired = options.minRequiredAds ?? MIN_TREND_ADS_REQUIRED;
  const topLimit = options.topLimit ?? 10;

  const countryInfo = getTrendCountryOption(selectedCountry);
  const countryCode = countryInfo.code;
  const isAllCountries = countryCode === TREND_ALL_COUNTRIES_CODE;

  // Step أ & ب: Strict country filtering (or ALL ads across database if 'ALL')
  const filteredAds = (Array.isArray(allAds) ? allAds : []).filter((ad) => {
    if (!ad) return false;
    if (isAllCountries) return true;
    return String(ad.country || '').trim().toUpperCase() === countryCode;
  });

  // Step 3: Insufficient data -> NEVER error; return friendly Arabic count message (0 credits deducted)
  if (filteredAds.length < minRequired) {
    return {
      status: 'insufficient_data',
      countryCode,
      countryNameAr: countryInfo.nameAr,
      countryNameEn: countryInfo.nameEn,
      totalAdsFound: filteredAds.length,
      minRequired,
      messageAr: `مفيش إعلانات كفاية في الدولة دي (لقيت ${filteredAds.length} إعلان بس)، جرب دولة تانية أو اختار كل الدول`,
      messageEn: `Not enough ads in ${countryInfo.nameEn} (found only ${filteredAds.length} ads). Try another country or choose All Arab Countries.`,
      computedAt: new Date(nowMs).toISOString(),
    };
  }

  // Step ج: Group By Product
  interface ProductGroupAcc {
    productKey: string;
    productName: string;
    nameFreq: Map<string, number>;
    daysList: number[];
    recentUnder7d: number;
    platforms: Set<string>;
    countries: Set<string>;
    categoryFreq: Map<string, number>;
    prices: number[];
    currencyFreq: Map<string, number>;
    advertisers: Set<string>;
  }

  const groups = new Map<string, ProductGroupAcc>();

  for (const ad of filteredAds) {
    const extracted = extractProductNameFromAd(ad);
    const exactDays = computeExactDaysRunning(ad.start_date, ad.days_running, nowMs);

    let group = groups.get(extracted.key);
    if (!group) {
      group = {
        productKey: extracted.key,
        productName: extracted.name,
        nameFreq: new Map(),
        daysList: [],
        recentUnder7d: 0,
        platforms: new Set(),
        countries: new Set(),
        categoryFreq: new Map(),
        prices: [],
        currencyFreq: new Map(),
        advertisers: new Set(),
      };
      groups.set(extracted.key, group);
    }

    group.nameFreq.set(extracted.name, (group.nameFreq.get(extracted.name) || 0) + 1);
    group.daysList.push(exactDays);
    if (exactDays < 7) {
      group.recentUnder7d += 1;
    }
    if (ad.platform) group.platforms.add(ad.platform);
    if (ad.country) group.countries.add(String(ad.country).toUpperCase());
    if (ad.category) {
      group.categoryFreq.set(ad.category, (group.categoryFreq.get(ad.category) || 0) + 1);
    }
    if (typeof ad.price === 'number' && Number.isFinite(ad.price) && ad.price > 0) {
      group.prices.push(ad.price);
    }
    if (ad.currency) {
      group.currencyFreq.set(ad.currency, (group.currencyFreq.get(ad.currency) || 0) + 1);
    }
    if (ad.advertiser_name) {
      group.advertisers.add(ad.advertiser_name);
    }
  }

  const pickTopMapKey = (map: Map<string, number>, fallback: string): string => {
    let bestKey = fallback;
    let bestCount = -1;
    for (const [k, v] of map.entries()) {
      if (v > bestCount) {
        bestCount = v;
        bestKey = k;
      }
    }
    return bestKey;
  };

  // Step د: Compute exact metrics & Breakout Index per product
  const scored: ProductTrendForecast[] = [];

  for (const group of groups.values()) {
    const activeAdsCount = group.daysList.length;
    const totalDays = group.daysList.reduce((acc, d) => acc + d, 0);
    const avgDaysRunning = Math.round((totalDays / activeAdsCount) * 10) / 10;
    const growthRate = Math.round(((group.recentUnder7d / activeAdsCount) * 100) * 10) / 10;

    // Exact formula: (adsCount * 0.4) + (growthRate * 0.4) + (avgDaysRunning * 0.2), clamped to 0..100
    const rawIndex = activeAdsCount * 0.4 + growthRate * 0.4 + avgDaysRunning * 0.2;
    const breakoutIndex = Math.min(100, Math.max(0, Math.round(rawIndex)));

    const statusObj = getTrendPredictionStatus(breakoutIndex);
    const avgPrice =
      group.prices.length > 0
        ? Math.round((group.prices.reduce((a, b) => a + b, 0) / group.prices.length) * 100) / 100
        : null;

    scored.push({
      rank: 0,
      productKey: group.productKey,
      productName: pickTopMapKey(group.nameFreq, group.productName),
      activeAdsCount,
      recentAdsUnder7d: group.recentUnder7d,
      avgDaysRunning,
      growthRate,
      breakoutIndex,
      predictionLabel: statusObj.label,
      predictionLevel: statusObj.level,
      platforms: Array.from(group.platforms),
      countries: Array.from(group.countries),
      category: pickTopMapKey(group.categoryFreq, 'E-Commerce'),
      avgPrice,
      currency: pickTopMapKey(group.currencyFreq, 'USD'),
      sampleAdvertisers: Array.from(group.advertisers).slice(0, 3),
    });
  }

  // Step هـ: Sort descending by Breakout Index (tie-break by activeAdsCount -> growthRate -> avgDaysRunning) and take Top 10
  scored.sort((a, b) => {
    if (b.breakoutIndex !== a.breakoutIndex) return b.breakoutIndex - a.breakoutIndex;
    if (b.activeAdsCount !== a.activeAdsCount) return b.activeAdsCount - a.activeAdsCount;
    if (b.growthRate !== a.growthRate) return b.growthRate - a.growthRate;
    return b.avgDaysRunning - a.avgDaysRunning;
  });

  const topProducts = scored.slice(0, topLimit).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));

  return {
    status: 'ok',
    countryCode,
    countryNameAr: countryInfo.nameAr,
    countryNameEn: countryInfo.nameEn,
    totalAdsAnalyzed: filteredAds.length,
    totalProductsGrouped: scored.length,
    products: topProducts,
    computedAt: new Date(nowMs).toISOString(),
  };
}
