import type { Language, RealAdDoc } from '../types';
import { getCategoryLabel, getDialectLabel, getVideoFormatLabel, t } from './translations';

export const FRIENDLY_LOAD_ERROR_AR = 'في مشكلة في تحميل النتائج، جرب تاني';
export const EMPTY_NO_RESULTS_AR = 'لا توجد نتائج مطابقة لهذا البحث حالياً، جرب كلمة مفتاحية أوسع';
export const EMPTY_NO_RESULTS_EN = 'No matching results found for this search right now, try a broader keyword.';

export function getFriendlyLoadError(lang: Language | string): string {
  return t(lang, 'error.loadError');
}

export function getEmptyNoResults(lang: Language | string): string {
  return t(lang, 'error.noResults');
}

const ARABIC_TO_ASCII_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function normalizeDigitsToAscii(input: string): string {
  return String(input || '').replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_TO_ASCII_DIGITS[ch] ?? ch);
}

export function normalizeArabicSearchText(input: string): string {
  return normalizeDigitsToAscii(input)
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip harakat & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scrubTimeDurationPhrases(normalizedText: string): string {
  return normalizedText
    .replace(/(?:^|[^\p{L}\p{N}])\d+\s*(?:ساعه|ساعات)(?=$|[^\p{L}\p{N}])/gu, ' ')
    .replace(
      /(?:^|[^\p{L}\p{N}])(?:لمده|خلال|لحد|حتي|تصل الي|يدوم|تدوم|بحد اقصي|في|بعد|قبل|كل|نحو|حوالي|من|اقل من)\s+(?:\d+\s+|تلت\s+|ثلث\s+|ربع\s+|نص\s+|نصف\s+)?(?:ساعه|ساعات|ساعتين)(?=$|[^\p{L}\p{N}])/gu,
      ' '
    )
    .replace(
      /(?:^|[^\p{L}\p{N}])(?:من|الي|حتي|علي مدار|مدار|طوال|باسرع|خلال|طول)\s+(?:ال)?(?:ساعه|ساعات)(?:\s+\d{1,2})?(?=$|[^\p{L}\p{N}])/gu,
      ' '
    )
    .replace(
      /(?:^|[^\p{L}\p{N}])(?:ال)?ساعه\s+\d{1,2}(?::\d{2})?(?:\s*(?:صباحا|مساء|الصبح|بليل|بالليل|ص|م|pm|am))?(?=$|[^\p{L}\p{N}])/gu,
      ' '
    )
    .replace(/(?:^|[^\p{L}\p{N}])(?:تلت|ثلث|ربع|نص|نصف|بضع|عده|عديد|لعده)\s+(?:ساعه|ساعات)(?=$|[^\p{L}\p{N}])/gu, ' ')
    .replace(/(?:^|[^\p{L}\p{N}])(?:لساعه|لساعات|بساعه|بساعات)(?=$|[^\p{L}\p{N}])/gu, ' ')
    .replace(/(?:^|[^\p{L}\p{N}])(?:ميدان|شارع|دوار|حي|منطقه|امام|بجوار)\s+(?:ال)?ساعه(?=$|[^\p{L}\p{N}])/gu, ' ')
    .replace(
      /(?:^|[^\p{L}\p{N}])(?:ساعه|ساعات)\s+(?:واحده|كامله|متواصله|في اليوم|يوميا|طويله|قليله|عديده|محدوده|العمل|الدوام|التوصيل|النوم|الصباح|الانتظار|التدريب|المذاكره|الفحص|الانتهاء|الاستجابه|اجابه|القيام|الليل|الفجر|الصلاه|التمرير|المتعه|اللعب|المشاهده|التشغيل|البطاريه|الشحن|الاستخدام|الاستعمال)(?=$|[^\p{L}\p{N}])/gu,
      ' '
    )
    .replace(
      /(?:^|[^\p{L}\p{N}])(?:قضاء|اقضي|تقضي|تستغرق|استمتع|بضع|عشرات|مئات)\s+(?:ال)?(?:ساعه|ساعات)(?=$|[^\p{L}\p{N}])/gu,
      ' '
    )
    .replace(
      /(?:^|[^\p{L}\p{N}])(?:كيلو\s*واط|كيلووات|واط|وات|ميجاواط|kwh|wh)\s*(?:\/|\s|-)?\s*(?:ال)?(?:ساعه|ساعات)(?=$|[^\p{L}\p{N}])/gu,
      ' '
    )
    .replace(/(?:^|[^\p{L}\p{N}])(?:ساعتين|ثلاث ساعات|اربع ساعات|خمس ساعات|ست ساعات|عشر ساعات)(?=$|[^\p{L}\p{N}])/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CATALOG_BOILERPLATE_MARKERS = [
  'تشكيلتنا',
  'الازياء والاحذيه',
  'والمزيد من',
  'اكتشف ما يحبه الجميع',
  'اكتشفوا تشكيلتنا',
  'تسوقي تشكيلتنا',
];

const UNRELATED_PRODUCT_NOUNS = [
  'بنطلون',
  'بناطيل',
  'طاوله',
  'تيشيرت',
  'جاكيت',
  'جاكت',
  'فستان',
  'فساتين',
  'قميص',
  'سروال',
  'بيجامه',
  'شورت',
  'كنزه',
  'بلوزه',
  'مرتبه',
  'دراجه',
];

function isMismatchedCatalogTitle(adText: string, terms: string[]): boolean {
  if (!adText.includes(' — ')) return false;
  const segments = adText
    .split(' — ')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^(?:https?:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,})/i.test(s));
  if (segments.length < 2) return false;

  const firstNorm = normalizeArabicSearchText(segments[0]);
  const looksLikeCatalogBoilerplate = CATALOG_BOILERPLATE_MARKERS.some((marker) => firstNorm.includes(marker));
  if (!looksLikeCatalogBoilerplate) return false;

  // Check if any product-specific segment (excluding the boilerplate header) matches our search terms
  const productSegments = segments.slice(1);
  const productMatchesQuery = productSegments.some((seg) => {
    const normSeg = normalizeArabicSearchText(seg);
    return terms.some((t) => matchesSingleTermAtBoundary(normSeg, t));
  });
  if (productMatchesQuery) return false;

  // If the product segment explicitly names a different non-matching product (e.g. بنطلون / طاوله), reject it
  const productMentionsOtherItem = productSegments.some((seg) => {
    const normSeg = normalizeArabicSearchText(seg);
    return UNRELATED_PRODUCT_NOUNS.some((noun) => normSeg.includes(noun));
  });
  return productMentionsOtherItem;
}

function matchesSingleTermAtBoundary(haystack: string, rawTerm: string): boolean {
  const normTerm = normalizeArabicSearchText(rawTerm);
  if (!normTerm) return true;
  const strippedNormTerm = normTerm.startsWith('ال') && normTerm.length > 3 ? normTerm.slice(2) : normTerm;

  const isWatchTerm =
    normTerm === 'ساعه' ||
    normTerm === 'ساعات' ||
    strippedNormTerm === 'ساعه' ||
    strippedNormTerm === 'ساعات' ||
    normTerm.startsWith('ساعه ') ||
    normTerm.startsWith('ساعات ') ||
    strippedNormTerm.startsWith('ساعه ') ||
    strippedNormTerm.startsWith('ساعات ') ||
    normTerm === 'ووتش' ||
    normTerm === 'سمارت ووتش' ||
    normTerm === 'watch' ||
    normTerm === 'smartwatch';

  const targetHay = isWatchTerm ? scrubTimeDurationPhrases(haystack) : haystack;
  if (!targetHay) return false;

  const candidateTerms = [normTerm];
  if (normTerm.startsWith('ال') && normTerm.length > 3) {
    candidateTerms.push(normTerm.slice(2));
  }

  for (const term of candidateTerms) {
    // ASCII / English term (e.g. shoes, watch, bag)
    if (/^[a-z0-9\s-]+$/.test(term)) {
      const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(term)}(?:s|es)?(?=$|[^a-z0-9])`, 'i');
      if (pattern.test(targetHay)) return true;
      continue;
    }

    // For watch terms, restrict prefixes to optional و + ال (exclude ب/ل/ك to prevent بساعة/لساعات time matches)
    const prefixGroup = isWatchTerm ? '(?:و?(?:ال)?)?' : '(?:[وفبكل]?(?:ال)?)?';

    // Multi-word Arabic phrase (exact phrase OR all significant tokens present at word boundary)
    if (term.includes(' ')) {
      const pattern = new RegExp(
        `(?:^|[^\\p{L}\\p{N}])${prefixGroup}${escapeRegex(term)}(?=$|[^\\p{L}\\p{N}])`,
        'u'
      );
      if (pattern.test(targetHay)) return true;

      const uniqueTokens = Array.from(
        new Set(
          term
            .split(' ')
            .map((t) => (t.startsWith('ال') && t.length > 3 ? t.slice(2) : t))
            .filter((t) => t.length >= 2 && !/^(?:في|من|علي|عن|الي|مع|ل|ب)$/.test(t))
        )
      );
      if (
        uniqueTokens.length >= 2 &&
        uniqueTokens.every((tok) => {
          const tokSuffix = tok.length >= 4 && !isWatchTerm ? '(?:ات|ه|تين)?' : '';
          const tokPattern = new RegExp(
            `(?:^|[^\\p{L}\\p{N}])(?:[وفبكل]?(?:ال)?)?${escapeRegex(tok)}${tokSuffix}(?=$|[^\\p{L}\\p{N}])`,
            'u'
          );
          return tokPattern.test(targetHay);
        })
      ) {
        return true;
      }
      continue;
    }

    // Single Arabic term: allow proclitics + optional "ال" and optional feminine/plural ending if length >= 4
    const suffix = term.length >= 4 && !isWatchTerm ? '(?:ات|ه|تين)?' : '';
    const pattern = new RegExp(
      `(?:^|[^\\p{L}\\p{N}])${prefixGroup}${escapeRegex(term)}${suffix}(?=$|[^\\p{L}\\p{N}])`,
      'u'
    );
    if (pattern.test(targetHay)) return true;
  }

  return false;
}

/**
 * Strictly checks ONLY inside ad_text (which combines bodyText + title + linkDescription).
 * Never matches advertiser_name or category so unrelated products from the same store are always rejected.
 */
export function doesAdTextMatchKeyword(adText: string, terms: string[]): boolean {
  if (!terms || terms.length === 0) return true;
  if (isMismatchedCatalogTitle(adText, terms)) return false;
  const hay = normalizeArabicSearchText(adText);
  if (!hay) return false;
  return terms.some((term) => matchesSingleTermAtBoundary(hay, term));
}

export function matchesNormalizedSearchTerms(
  ad: Pick<RealAdDoc, 'ad_text'>,
  terms: string[]
): boolean {
  return doesAdTextMatchKeyword(ad.ad_text, terms);
}

const CURRENCY_TOKEN_PATTERN =
  '(?:SAR|AED|EGP|KWD|QAR|BHD|OMR|MAD|DZD|TND|JOD|IQD|LYD|USD|EUR|ر\\.?\\s*س|ج\\.?\\s*م|د\\.?\\s*إ|د\\.?\\s*م|د\\.?\\s*ك|ر\\.?\\s*ق|د\\.?\\s*ب|ر\\.?\\s*ع|أ\\.?\\s*د|د\\.?\\s*ت|ريال(?:\\s+سعودي|\\s+قطري|\\s+عماني)?|درهم(?:\\s+اماراتي|\\s+إماراتي|\\s+مغربي)?|جنيه(?:\\s+مصري)?|جنية|دينار(?:\\s+كويتي|\\s+اردني|\\s+أردني|\\s+بحريني|\\s+جزائري|\\s+تونسي|\\s+عراقي)?|شيكل|\\$|£|€)';

function mapTokenToCurrencyCode(token: string): string {
  const norm = normalizeArabicSearchText(token).replace(/[\s.]/g, '');
  if (norm === 'sar' || norm === 'رس' || norm.startsWith('ريالسعودي') || norm === 'ريال') return 'SAR';
  if (norm === 'aed' || norm === 'دإ' || norm === 'دا' || norm.includes('درهماماراتي')) return 'AED';
  if (norm === 'mad' || norm === 'دم' || norm.includes('درهممغربي')) return 'MAD';
  if (norm === 'درهم') return 'AED';
  if (norm === 'egp' || norm === 'جم' || norm.startsWith('جنيه') || norm.startsWith('جنية')) return 'EGP';
  if (norm === 'kwd' || norm === 'دك' || norm.includes('كويتي')) return 'KWD';
  if (norm === 'qar' || norm === 'رق' || norm.includes('قطري')) return 'QAR';
  if (norm === 'bhd' || norm === 'دب' || norm.includes('بحريني')) return 'BHD';
  if (norm === 'omr' || norm === 'رع' || norm.includes('عماني')) return 'OMR';
  if (norm === 'jod' || norm === 'اد' || norm.includes('اردني')) return 'JOD';
  if (norm === 'dzd' || norm.includes('جزائري')) return 'DZD';
  if (norm === 'tnd' || norm === 'دت' || norm.includes('تونسي')) return 'TND';
  if (norm === 'iqd' || norm.includes('عراقي')) return 'IQD';
  if (norm === 'usd' || norm === '$') return 'USD';
  if (norm === 'eur' || norm === '€') return 'EUR';
  return norm.toUpperCase();
}

export function extractSmartProductPrice(text: string, preferredCurrency?: string): number | null {
  if (!text || typeof text !== 'string') return null;

  // Normalize digits and clean thousands commas like 1,250 or 1٬250
  const cleanText = normalizeDigitsToAscii(text)
    .replace(/(\d)[,٬](\d{3})\b/g, '$1$2')
    .replace(/\u200f|\u200e/g, '');

  type PriceCandidate = {
    value: number;
    index: number;
    currency: string | null;
    score: number;
    isShippingOrThreshold: boolean;
  };

  const candidates: PriceCandidate[] = [];
  const seenSpans = new Set<string>();

  const pushCandidate = (rawNum: string, rawCurr: string | null, matchIndex: number, matchEnd: number) => {
    const value = Number(rawNum);
    if (!Number.isFinite(value) || value < 5 || value > 100000) return;

    const spanKey = `${matchIndex}:${value}`;
    if (seenSpans.has(spanKey)) return;
    seenSpans.add(spanKey);

    const beforeRaw = cleanText.slice(Math.max(0, matchIndex - 42), matchIndex);
    const afterRaw = cleanText.slice(matchEnd, Math.min(cleanText.length, matchEnd + 36));
    const before = normalizeArabicSearchText(beforeRaw);
    const after = normalizeArabicSearchText(afterRaw);

    // 1. Disqualify shipping/delivery fees, free-shipping thresholds, installments, or discount savings
    const beforeImmediate = before.slice(-26);
    const shippingBefore =
      /(?:^|\s)(?:شحن|الشحن|توصيل|التوصيل|مصاريف|رسوم|تكلفه الشحن|تكلفه التوصيل|shipping|delivery|اكثر من|فوق|تجاوز|للطلبات فوق|orders over|الحد الادني|بقسط|قسط|شهريا|وفر|توفير)\s*(?:ب|بـ|من|الي|هو|:|-)?\s*$/.test(
        beforeImmediate
      );
    const shippingAfter = /^\s*(?:للشحن|للتوصيل|مصاريف شحن|رسوم شحن|رسوم توصيل|شحن فقط|توصيل فقط|shipping|delivery fee)/.test(
      after
    );
    const percentageLike = /^\s*%/.test(after);
    const isShippingOrThreshold = shippingBefore || shippingAfter || percentageLike;

    // 2. Old / crossed-out price penalty
    const isOldPrice =
      /(?:بدلا من|بدل من|كان|السعر القديم|السعر الاصلي|قبل الخصم|عوض|was|instead of|before)\s*(?:ب|بـ|:|-)?\s*$/.test(
        beforeImmediate
      ) || /~~/.test(beforeRaw.slice(-4));

    // 3. Explicit active offer / product price boost
    const isActiveOfferPrice =
      /(?:السعر|سعر|بسعر|سعره|بـ|فقط ب|الان|بعد الخصم|سعر العرض|عرض اليوم|price|now|only)\s*(?:ب|بـ|هو|:|-)?\s*$/.test(
        beforeImmediate
      ) || /^\s*(?:فقط|الان|بدلا من|شامل الضريبه|شامل الشحن|والشحن مجاني)/.test(after);

    const currency = rawCurr ? mapTokenToCurrencyCode(rawCurr) : null;
    let score = currency ? 20 : 5;
    if (isShippingOrThreshold) score -= 120;
    if (isOldPrice) score -= 35;
    if (isActiveOfferPrice) score += 35;
    if (preferredCurrency && currency && currency === preferredCurrency.toUpperCase()) {
      score += 15;
    }

    candidates.push({
      value,
      index: matchIndex,
      currency,
      score,
      isShippingOrThreshold,
    });
  };

  // Pattern A: Currency BEFORE number (e.g. SAR229, SAR 229, EGP 450, ر.س 229, $49)
  const prefixCurrRegex = new RegExp(
    `(${CURRENCY_TOKEN_PATTERN})\\s*[:\\-]?\\s*(\\d{1,6}(?:\\.\\d{1,2})?)\\b`,
    'gi'
  );
  for (const m of cleanText.matchAll(prefixCurrRegex)) {
    const start = m.index ?? 0;
    // Ensure currency token isn't glued inside a longer English word like "BASE229"
    if (start > 0 && /[a-zA-Z0-9]/.test(cleanText[start - 1])) continue;
    pushCandidate(m[2], m[1], start, start + m[0].length);
  }

  // Pattern B: Number BEFORE currency (e.g. 229 SAR, 229 ريال, 450 جنيه)
  const suffixCurrRegex = new RegExp(
    `\\b(\\d{1,6}(?:\\.\\d{1,2})?)\\s*(${CURRENCY_TOKEN_PATTERN})(?=$|[^\\p{L}\\p{N}])`,
    'giu'
  );
  for (const m of cleanText.matchAll(suffixCurrRegex)) {
    const start = m.index ?? 0;
    pushCandidate(m[1], m[2], start, start + m[0].length);
  }

  // Pattern C fallback (no explicit currency token): e.g. "السعر 229 فقط" or "بسعر 350"
  if (candidates.filter((c) => !c.isShippingOrThreshold).length === 0) {
    const labelPriceRegex = /(?:السعر|بسعر|سعر المنتج|سعر العرض|فقط\s*بـ?)\s*[:\-]?\s*(\d{2,5}(?:\.\d{1,2})?)\b/gi;
    for (const m of cleanText.matchAll(labelPriceRegex)) {
      const start = m.index ?? 0;
      pushCandidate(m[1], null, start, start + m[0].length);
    }
  }

  const valid = candidates.filter((c) => !c.isShippingOrThreshold && c.score > -50);
  if (valid.length === 0) return null;

  valid.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.index - b.index; // Earlier product/offer price wins ties (e.g. SAR229 before 299)
  });

  return valid[0].value;
}

export function computeExactDaysRunning(
  startDate?: string | number | null,
  fallbackDays?: number,
  nowMs: number = Date.now()
): number {
  let parsedMs = NaN;
  if (typeof startDate === 'number' && Number.isFinite(startDate) && startDate > 0) {
    parsedMs = startDate < 10_000_000_000 ? startDate * 1000 : startDate;
  } else if (typeof startDate === 'string' && startDate.trim()) {
    const trimmed = startDate.trim();
    if (/^\d{9,13}$/.test(trimmed)) {
      const num = Number(trimmed);
      parsedMs = num < 10_000_000_000 ? num * 1000 : num;
    } else {
      parsedMs = Date.parse(trimmed);
    }
  }

  if (Number.isFinite(parsedMs)) {
    const diffDays = Math.floor((nowMs - parsedMs) / (1000 * 60 * 60 * 24));
    return Math.max(1, diffDays);
  }

  if (typeof fallbackDays === 'number' && Number.isFinite(fallbackDays) && fallbackDays > 0) {
    return Math.max(1, Math.floor(fallbackDays));
  }

  return 1;
}

export function detectStrictCodInText(adText: string): boolean {
  if (!adText || typeof adText !== 'string') return false;
  const norm = normalizeArabicSearchText(adText);
  if (!norm) return false;
  return (
    norm.includes('الدفع عند الاستلام') ||
    norm.includes('دفع عند الاستلام') ||
    norm.includes('الدفع عند التوصيل') ||
    norm.includes('دفع عند التوصيل') ||
    norm.includes('الدفع وقت الاستلام') ||
    norm.includes('كاش عند الاستلام') ||
    norm.includes('عند الاستلام') ||
    norm.includes('سلم واستلم') ||
    norm.includes('الخلاص عند') ||
    norm.includes('cash on delivery') ||
    /\bcod\b/i.test(norm)
  );
}

export function resolveAdEffectiveCod(ad: Pick<RealAdDoc, 'ad_text' | 'cod_detected'>): boolean {
  const cleanText = String(ad.ad_text || '').trim();
  if (cleanText && cleanText !== 'إعلان بدون نص وصفي') {
    return detectStrictCodInText(cleanText);
  }
  return Boolean(ad.cod_detected);
}

export function resolveAdEffectivePrice(
  ad: Pick<RealAdDoc, 'ad_text' | 'price' | 'previous_price' | 'currency'>
): number | null {
  // Preserve manually logged Price Tracker updates when previous_price was recorded
  if (ad.previous_price != null && ad.price != null && ad.price > 0) {
    return ad.price;
  }
  const smart = extractSmartProductPrice(ad.ad_text, ad.currency);
  if (smart != null) return smart;
  return ad.price ?? null;
}

export function buildAdIdentityKey(ad: Pick<RealAdDoc, 'advertiser_name' | 'ad_library_url' | 'ad_text'>): string {
  const url = String(ad.ad_library_url || '').trim();
  if (url && url.includes('?id=')) {
    return url;
  }
  const name = normalizeArabicSearchText(ad.advertiser_name || '').slice(0, 60);
  const text = normalizeArabicSearchText(ad.ad_text || '').slice(0, 80);
  return `${name}::${text}::${url}`;
}

export function mergeAndDedupeAds(liveAds: RealAdDoc[], storedAds: RealAdDoc[]): RealAdDoc[] {
  const merged: RealAdDoc[] = [];
  const seen = new Set<string>();

  for (const ad of liveAds) {
    const key = buildAdIdentityKey(ad);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(ad);
    }
  }
  for (const ad of storedAds) {
    const key = buildAdIdentityKey(ad);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(ad);
    }
  }
  return merged;
}

export interface AdFilterOptions {
  activeSubTab: 'search' | 'saturation' | 'price-tracker' | 'influencers';
  terms: string[];
  country: string;
  platformFilter: 'all' | 'Facebook' | 'Instagram' | 'TikTok';
  daysFilter: number;
  codFilter: 'all' | 'yes' | 'no';
  categoryFilter: string;
  dialectFilter: string;
  videoTypeFilter: string;
  minPrice: string;
  maxPrice: string;
  sortBy: 'most_running' | 'newest' | 'price_low';
  nowMs?: number;
  liveSearchKeys?: Set<string> | null;
  liveSearchQuery?: string;
  liveSearchCountry?: string;
  currentQuery?: string;
}

export function filterAndSortAds(ads: RealAdDoc[], options: AdFilterOptions): RealAdDoc[] {
  const {
    activeSubTab,
    terms,
    country,
    platformFilter,
    daysFilter,
    codFilter,
    categoryFilter,
    dialectFilter,
    videoTypeFilter,
    minPrice,
    maxPrice,
    sortBy,
    nowMs = Date.now(),
  } = options;

  const minVal = minPrice !== '' && Number.isFinite(Number(minPrice)) ? Number(minPrice) : null;
  const maxVal = maxPrice !== '' && Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : null;
  const upperCountry = country ? country.trim().toUpperCase() : '';

  return ads
    .map((ad) => {
      const effectivePrice = resolveAdEffectivePrice(ad);
      const effectiveDays = computeExactDaysRunning(ad.start_date, ad.days_running, nowMs);
      const effectiveCod = resolveAdEffectiveCod(ad);
      if (
        effectivePrice === ad.price &&
        effectiveDays === ad.days_running &&
        effectiveCod === ad.cod_detected
      ) {
        return ad;
      }
      return {
        ...ad,
        price: effectivePrice,
        days_running: effectiveDays,
        cod_detected: effectiveCod,
      };
    })
    .filter((ad) => {
      if (activeSubTab === 'price-tracker' && (ad.price == null || ad.price <= 0)) {
        return false;
      }

      // 1. Strict keyword + dialect synonym matching ONLY inside ad_text (no store/category bypass)
      if (terms.length > 0 && !doesAdTextMatchKeyword(ad.ad_text, terms)) {
        return false;
      }

      // 2. Strictly enforce selected country (100% AND)
      if (upperCountry && ad.country.toUpperCase() !== upperCountry) {
        return false;
      }

      // 3. Strictly enforce platform
      if (platformFilter !== 'all' && ad.platform !== platformFilter) return false;

      // 4. Strictly enforce duration ceiling (e.g. 7 => ONLY 1..7 days; hide 8+ days)
      if (daysFilter > 0 && (ad.days_running < 1 || ad.days_running > daysFilter)) return false;

      // 5. Strictly enforce COD (no "free shipping" false positives)
      if (codFilter === 'yes' && !ad.cod_detected) return false;
      if (codFilter === 'no' && ad.cod_detected) return false;

      // 6. Strictly enforce category
      if (categoryFilter !== 'all' && ad.category !== categoryFilter) return false;

      // 7. Strictly enforce dialect
      if (dialectFilter !== 'all' && ad.dialect !== dialectFilter) return false;

      // 8. Strictly enforce creative format (UGC, Static, Review, Unboxing, Animation)
      if (videoTypeFilter !== 'all' && ad.video_type !== videoTypeFilter) return false;

      // 9. Strictly enforce min/max price boundaries
      if (minVal !== null && (ad.price == null || ad.price < minVal)) return false;
      if (maxVal !== null && (ad.price == null || ad.price > maxVal)) return false;

      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'most_running') return b.days_running - a.days_running;
      if (sortBy === 'price_low') return (a.price ?? 999999) - (b.price ?? 999999);
      return (b.start_date || '').localeCompare(a.start_date || '');
    });
}

export type FilterDiagnosticBlockerKey =
  | 'price'
  | 'category'
  | 'cod'
  | 'platform'
  | 'days'
  | 'dialect'
  | 'videoType';

export interface FilterDiagnosticBlocker {
  key: FilterDiagnosticBlockerKey;
  labelAr: string;
  labelEn: string;
  countIfRemoved: number;
}

export interface HiddenFilterDiagnosis {
  keywordAndCountryMatches: number;
  crossCountryKeywordMatches: number;
  blockers: FilterDiagnosticBlocker[];
}

export function diagnoseHiddenFilters(ads: RealAdDoc[], options: AdFilterOptions): HiddenFilterDiagnosis {
  const upperCountry = options.country ? options.country.trim().toUpperCase() : '';
  const keywordOnlyAds = ads.filter((ad) =>
    options.terms.length === 0 ? true : doesAdTextMatchKeyword(ad.ad_text, options.terms)
  );
  const keywordAndCountryAds = keywordOnlyAds.filter((ad) =>
    upperCountry ? ad.country.toUpperCase() === upperCountry : true
  );
  const crossCountryKeywordMatches = Math.max(0, keywordOnlyAds.length - keywordAndCountryAds.length);

  const blockers: FilterDiagnosticBlocker[] = [];

  const checks: Array<{
    active: boolean;
    key: FilterDiagnosticBlockerKey;
    labelAr: string;
    labelEn: string;
    patch: Partial<AdFilterOptions>;
  }> = [
    {
      active: Boolean(options.minPrice || options.maxPrice),
      key: 'price',
      labelAr: `فلتر السعر (${options.minPrice || '0'} - ${options.maxPrice || '∞'})`,
      labelEn: `Price filter (${options.minPrice || '0'} - ${options.maxPrice || '∞'})`,
      patch: { minPrice: '', maxPrice: '' },
    },
    {
      active: options.categoryFilter !== 'all',
      key: 'category',
      labelAr: `فلتر التصنيف (${options.categoryFilter})`,
      labelEn: `Category (${options.categoryFilter})`,
      patch: { categoryFilter: 'all' },
    },
    {
      active: options.codFilter !== 'all',
      key: 'cod',
      labelAr: `فلتر الدفع عند الاستلام (COD)`,
      labelEn: `COD filter`,
      patch: { codFilter: 'all' },
    },
    {
      active: options.platformFilter !== 'all',
      key: 'platform',
      labelAr: `فلتر المنصة (${options.platformFilter})`,
      labelEn: `Platform (${options.platformFilter})`,
      patch: { platformFilter: 'all' },
    },
    {
      active: options.daysFilter > 0,
      key: 'days',
      labelAr: `فلتر مدة التشغيل (1 - ${options.daysFilter} يوم)`,
      labelEn: `Duration (1 - ${options.daysFilter}d)`,
      patch: { daysFilter: 0 },
    },
    {
      active: options.dialectFilter !== 'all',
      key: 'dialect',
      labelAr: `فلتر اللهجة (${options.dialectFilter})`,
      labelEn: `Dialect (${options.dialectFilter})`,
      patch: { dialectFilter: 'all' },
    },
    {
      active: options.videoTypeFilter !== 'all',
      key: 'videoType',
      labelAr: `فلتر نوع الإعلان (${options.videoTypeFilter})`,
      labelEn: `Format (${options.videoTypeFilter})`,
      patch: { videoTypeFilter: 'all' },
    },
  ];

  // Pass 1: Single filter whose removal alone reveals matching ads
  for (const chk of checks) {
    if (!chk.active) continue;
    const withoutOne = filterAndSortAds(ads, { ...options, ...chk.patch });
    if (withoutOne.length > 0) {
      blockers.push({
        key: chk.key,
        labelAr: chk.labelAr,
        labelEn: chk.labelEn,
        countIfRemoved: withoutOne.length,
      });
    }
  }

  // Pass 2: If 2+ active filters simultaneously conflict so removing any single one still yields 0,
  // flag every active filter that individually eliminates results from keywordAndCountryAds.
  if (blockers.length === 0 && keywordAndCountryAds.length > 0) {
    const baselineOptions: AdFilterOptions = {
      ...options,
      platformFilter: 'all',
      daysFilter: 0,
      codFilter: 'all',
      categoryFilter: 'all',
      dialectFilter: 'all',
      videoTypeFilter: 'all',
      minPrice: '',
      maxPrice: '',
    };
    const baselinePass = filterAndSortAds(keywordAndCountryAds, baselineOptions);

    for (const chk of checks) {
      if (!chk.active) continue;
      const singleActiveOptions: AdFilterOptions = {
        ...baselineOptions,
        ...(chk.key === 'price' ? { minPrice: options.minPrice, maxPrice: options.maxPrice } : {}),
        ...(chk.key === 'category' ? { categoryFilter: options.categoryFilter } : {}),
        ...(chk.key === 'cod' ? { codFilter: options.codFilter } : {}),
        ...(chk.key === 'platform' ? { platformFilter: options.platformFilter } : {}),
        ...(chk.key === 'days' ? { daysFilter: options.daysFilter } : {}),
        ...(chk.key === 'dialect' ? { dialectFilter: options.dialectFilter } : {}),
        ...(chk.key === 'videoType' ? { videoTypeFilter: options.videoTypeFilter } : {}),
      };
      const withOnlyThisFilter = filterAndSortAds(keywordAndCountryAds, singleActiveOptions);
      if (withOnlyThisFilter.length < baselinePass.length) {
        blockers.push({
          key: chk.key,
          labelAr: chk.labelAr,
          labelEn: chk.labelEn,
          countIfRemoved: 0,
        });
      }
    }
  }

  return {
    keywordAndCountryMatches: keywordAndCountryAds.length,
    crossCountryKeywordMatches,
    blockers,
  };
}

export function getBlockerLabel(
  blocker: FilterDiagnosticBlocker,
  options: Pick<AdFilterOptions, 'minPrice' | 'maxPrice' | 'categoryFilter' | 'platformFilter' | 'daysFilter' | 'dialectFilter' | 'videoTypeFilter'>,
  lang: Language | string
): string {
  switch (blocker.key) {
    case 'price':
      return t(lang, 'filters.blockerPrice', {
        min: options.minPrice || '0',
        max: options.maxPrice || '∞',
      });
    case 'category':
      return t(lang, 'filters.blockerCategory', {
        value: getCategoryLabel(lang, options.categoryFilter),
      });
    case 'cod':
      return t(lang, 'filters.blockerCod');
    case 'platform':
      return t(lang, 'filters.blockerPlatform', { value: options.platformFilter });
    case 'days':
      return t(lang, 'filters.blockerDays', { days: options.daysFilter });
    case 'dialect':
      return t(lang, 'filters.blockerDialect', {
        value: getDialectLabel(lang, options.dialectFilter),
      });
    case 'videoType':
      return t(lang, 'filters.blockerVideoType', {
        value: getVideoFormatLabel(lang, options.videoTypeFilter),
      });
  }
}

export function buildAccurateSearchFeedback(params: {
  isRtl: boolean;
  lang?: Language;
  displayedCount: number;
  rawReturnedCount: number;
  fromCache?: boolean;
  staleFallback?: boolean;
  creditsDeducted?: number;
  serverMessage?: string;
  hiddenByFilters?: HiddenFilterDiagnosis | null;
  filterOptions?: Pick<AdFilterOptions, 'minPrice' | 'maxPrice' | 'categoryFilter' | 'platformFilter' | 'daysFilter' | 'dialectFilter' | 'videoTypeFilter'>;
}): string {
  const {
    isRtl,
    lang,
    displayedCount,
    rawReturnedCount,
    fromCache,
    staleFallback,
    creditsDeducted = 0,
    hiddenByFilters,
    filterOptions,
  } = params;

  const effectiveLang: Language | string = lang ?? (isRtl ? 'ar' : 'en');
  const formattedDeducted = (Math.round((Number(creditsDeducted) || 0) * 100) / 100).toFixed(2);
  const costNote = fromCache
    ? t(effectiveLang, 'search.fromCacheCost')
    : rawReturnedCount === 0
      ? t(effectiveLang, 'search.zeroCredits')
      : t(effectiveLang, 'search.costLabel', { cost: formattedDeducted });

  if (displayedCount === 0) {
    if (hiddenByFilters && hiddenByFilters.keywordAndCountryMatches > 0) {
      const blockerText =
        hiddenByFilters.blockers.length > 0
          ? hiddenByFilters.blockers
              .map((b) =>
                filterOptions
                  ? getBlockerLabel(b, filterOptions, effectiveLang)
                  : isRtlLanguageFallback(effectiveLang)
                    ? b.labelAr
                    : b.labelEn
              )
              .join(' · ')
          : t(effectiveLang, 'search.combinationFilters');
      return t(effectiveLang, 'search.hiddenByFilters', {
        message: getEmptyNoResults(effectiveLang),
        count: hiddenByFilters.keywordAndCountryMatches,
        blockers: blockerText,
      });
    }
    return t(effectiveLang, 'search.showingZero', {
      message: getEmptyNoResults(effectiveLang),
      costNote,
    });
  }

  if (staleFallback) {
    return t(effectiveLang, 'search.showingSaved', { shown: displayedCount });
  }

  return t(effectiveLang, 'search.showingOnly', {
    shown: displayedCount,
    costNote,
  });
}

function isRtlLanguageFallback(lang: string): boolean {
  return lang === 'ar' || lang === 'ur' || lang === 'fa';
}

export function parseSafeJsonText<T>(rawText: string): {
  data: T | null;
  isHtmlOrInvalid: boolean;
} {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { data: null, isHtmlOrInvalid: true };
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('<!doctype') || lower.startsWith('<html') || lower.startsWith('<')) {
    return { data: null, isHtmlOrInvalid: true };
  }
  try {
    return { data: JSON.parse(trimmed) as T, isHtmlOrInvalid: false };
  } catch {
    return { data: null, isHtmlOrInvalid: true };
  }
}

const PRESERVED_ARABIC_BUSINESS_SNIPPETS = [
  'رصيدك خلص',
  'رصيدك الحالي',
  'الحد اليومي',
  'اشترك عبر واتساب',
  'باقتك خلصت',
  'إيقاف حسابك',
  'تسجيل الدخول',
  'هذه الدولة غير مفعلة',
  'أدخل اسم المنتج',
  'أدخل كلمة بحث',
  'لا توجد نتائج مطابقة',
  'لا توجد إعلانات حقيقية محفوظة',
  'الاسكرين',
  'حجم الصورة',
  'الملف فارغ',
];

export function sanitizeUserErrorMessage(
  errOrMessage: unknown,
  fallback: string = FRIENDLY_LOAD_ERROR_AR
): string {
  const raw =
    errOrMessage instanceof Error
      ? errOrMessage.message
      : typeof errOrMessage === 'string'
        ? errOrMessage
        : '';
  const msg = raw.trim();
  if (!msg) return fallback;

  const lower = msg.toLowerCase();
  if (
    lower.includes('unexpected token') ||
    lower.includes('<!doctype') ||
    lower.includes('<html') ||
    lower.includes('not valid json') ||
    lower.includes('syntaxerror') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('aborterror') ||
    lower.includes('timeout') ||
    lower.includes('econn') ||
    lower.includes('enotfound') ||
    lower.startsWith('http ') ||
    /^error:/i.test(msg)
  ) {
    return fallback;
  }

  if (PRESERVED_ARABIC_BUSINESS_SNIPPETS.some((snippet) => msg.includes(snippet))) {
    return msg;
  }

  const hasArabic = /[\u0600-\u06FF]/.test(msg);
  if (!hasArabic) {
    return fallback;
  }
  return msg;
}
