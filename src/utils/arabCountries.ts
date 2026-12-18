import type { Language } from '../types';
import { t } from './translations';

const ARAB_REGION_DISPLAY_CACHE = new Map<string, Intl.DisplayNames | null>();

function resolveCountryDisplayName(
  country: { code: string; nameAr: string; nameEn: string },
  lang: string
): string {
  if (lang === 'ar') return country.nameAr;
  if (lang === 'en') return country.nameEn;
  const normalizedLang = lang === 'zh' ? 'zh-CN' : lang;
  try {
    let formatter = ARAB_REGION_DISPLAY_CACHE.get(normalizedLang);
    if (formatter === undefined) {
      formatter =
        typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
          ? new Intl.DisplayNames([normalizedLang], { type: 'region' })
          : null;
      ARAB_REGION_DISPLAY_CACHE.set(normalizedLang, formatter);
    }
    const localized = formatter?.of(country.code.toUpperCase());
    if (localized && localized.toUpperCase() !== country.code.toUpperCase()) {
      return localized;
    }
  } catch {
    // Fallback to English name
  }
  return country.nameEn;
}

export interface ArabCountry {
  code: string;
  flag: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  dialect: 'egyptian' | 'gulf' | 'moroccan' | 'levantine';
}

export const ARAB_COUNTRIES: readonly ArabCountry[] = [
  { code: 'EG', flag: '🇪🇬', nameAr: 'مصر', nameEn: 'Egypt', currency: 'EGP', dialect: 'egyptian' },
  { code: 'SA', flag: '🇸🇦', nameAr: 'السعودية', nameEn: 'Saudi Arabia', currency: 'SAR', dialect: 'gulf' },
  { code: 'AE', flag: '🇦🇪', nameAr: 'الإمارات', nameEn: 'UAE', currency: 'AED', dialect: 'gulf' },
  { code: 'KW', flag: '🇰🇼', nameAr: 'الكويت', nameEn: 'Kuwait', currency: 'KWD', dialect: 'gulf' },
  { code: 'QA', flag: '🇶🇦', nameAr: 'قطر', nameEn: 'Qatar', currency: 'QAR', dialect: 'gulf' },
  { code: 'BH', flag: '🇧🇭', nameAr: 'البحرين', nameEn: 'Bahrain', currency: 'BHD', dialect: 'gulf' },
  { code: 'OM', flag: '🇴🇲', nameAr: 'عُمان', nameEn: 'Oman', currency: 'OMR', dialect: 'gulf' },
  { code: 'MA', flag: '🇲🇦', nameAr: 'المغرب', nameEn: 'Morocco', currency: 'MAD', dialect: 'moroccan' },
  { code: 'DZ', flag: '🇩🇿', nameAr: 'الجزائر', nameEn: 'Algeria', currency: 'DZD', dialect: 'moroccan' },
  { code: 'TN', flag: '🇹🇳', nameAr: 'تونس', nameEn: 'Tunisia', currency: 'TND', dialect: 'moroccan' },
  { code: 'LY', flag: '🇱🇾', nameAr: 'ليبيا', nameEn: 'Libya', currency: 'USD', dialect: 'egyptian' },
  { code: 'JO', flag: '🇯🇴', nameAr: 'الأردن', nameEn: 'Jordan', currency: 'JOD', dialect: 'levantine' },
  { code: 'IQ', flag: '🇮🇶', nameAr: 'العراق', nameEn: 'Iraq', currency: 'IQD', dialect: 'gulf' },
  { code: 'LB', flag: '🇱🇧', nameAr: 'لبنان', nameEn: 'Lebanon', currency: 'USD', dialect: 'levantine' },
  { code: 'SY', flag: '🇸🇾', nameAr: 'سوريا', nameEn: 'Syria', currency: 'USD', dialect: 'levantine' },
  { code: 'PS', flag: '🇵🇸', nameAr: 'فلسطين', nameEn: 'Palestine', currency: 'USD', dialect: 'levantine' },
  { code: 'SD', flag: '🇸🇩', nameAr: 'السودان', nameEn: 'Sudan', currency: 'USD', dialect: 'egyptian' },
  { code: 'YE', flag: '🇾🇪', nameAr: 'اليمن', nameEn: 'Yemen', currency: 'USD', dialect: 'gulf' },
  { code: 'MR', flag: '🇲🇷', nameAr: 'موريتانيا', nameEn: 'Mauritania', currency: 'USD', dialect: 'moroccan' },
  { code: 'SO', flag: '🇸🇴', nameAr: 'الصومال', nameEn: 'Somalia', currency: 'USD', dialect: 'gulf' },
  { code: 'DJ', flag: '🇩🇯', nameAr: 'جيبوتي', nameEn: 'Djibouti', currency: 'USD', dialect: 'gulf' },
  { code: 'KM', flag: '🇰🇲', nameAr: 'جزر القمر', nameEn: 'Comoros', currency: 'USD', dialect: 'gulf' },
] as const;

export const ARAB_COUNTRIES_TOTAL = ARAB_COUNTRIES.length;
export const ALL_ARAB_COUNTRY_CODES: string[] = ARAB_COUNTRIES.map((c) => c.code);
const COUNTRY_SET = new Set(ALL_ARAB_COUNTRY_CODES);

export const INITIAL_ACTIVE_COUNTRY_CODES = [
  'EG',
  'SA',
  'AE',
  'KW',
  'QA',
  'BH',
  'OM',
  'MA',
  'DZ',
  'JO',
  'IQ',
] as const;
const INITIAL_COUNTRY_SET = new Set<string>(INITIAL_ACTIVE_COUNTRY_CODES);

export function isArabCountryCode(code: string): boolean {
  return COUNTRY_SET.has(code.trim().toUpperCase());
}

export function resolveEnabledCountries(
  enabledCountries?: unknown,
  expandAllLegacy = false
): string[] {
  if (Array.isArray(enabledCountries)) {
    const clean = new Set<string>();
    for (const item of enabledCountries) {
      if (typeof item === 'string') {
        const upper = item.trim().toUpperCase();
        if (COUNTRY_SET.has(upper)) clean.add(upper);
      }
    }
    return ARAB_COUNTRIES.map((c) => c.code).filter((code) => clean.has(code));
  }
  if (expandAllLegacy) {
    return [...ALL_ARAB_COUNTRY_CODES];
  }
  return [...INITIAL_ACTIVE_COUNTRY_CODES];
}

export function isCountryActiveForScraping(
  code: string,
  enabledOrExpand: boolean | readonly string[] = false
): boolean {
  const upper = code.trim().toUpperCase();
  if (!COUNTRY_SET.has(upper)) return false;
  if (Array.isArray(enabledOrExpand)) {
    return enabledOrExpand.some((c) => String(c).trim().toUpperCase() === upper);
  }
  if (enabledOrExpand) return true;
  return INITIAL_COUNTRY_SET.has(upper);
}

export function getActiveArabCountries(
  enabledOrExpand: boolean | readonly string[] = false
): ArabCountry[] {
  if (Array.isArray(enabledOrExpand)) {
    const activeSet = new Set(enabledOrExpand.map((c) => String(c).trim().toUpperCase()));
    return ARAB_COUNTRIES.filter((c) => activeSet.has(c.code));
  }
  if (enabledOrExpand) return [...ARAB_COUNTRIES];
  return ARAB_COUNTRIES.filter((c) => INITIAL_COUNTRY_SET.has(c.code));
}

export function getArabCountry(code: string): ArabCountry {
  return ARAB_COUNTRIES.find((c) => c.code === code.toUpperCase()) || ARAB_COUNTRIES[0];
}

export function detectDialectFromCountry(code: string): 'egyptian' | 'gulf' | 'moroccan' | 'levantine' {
  return getArabCountry(code).dialect;
}

export type SynonymGroupEntry = {
  base: string[];
  egyptian?: string[];
  gulf?: string[];
  moroccan?: string[];
  levantine?: string[];
};

const DIALECT_SYNONYM_GROUPS: SynonymGroupEntry[] = [
  {
    base: ['حذاء', 'احذية', 'حذاء رياضي', 'shoes', 'sneakers'],
    egyptian: ['كوتشي', 'جزمة', 'جزم', 'شبشب', 'شوز'],
    gulf: ['شوز', 'شوزات', 'سنيكرز', 'سنيكر', 'صندل', 'صنادل', 'بوط', 'بوت', 'سليبر', 'كعب'],
    moroccan: ['سبادري', 'صباط', 'سنيكرز', 'صندل'],
    levantine: ['كندرة', 'جزمة', 'بوط', 'شوز', 'صندل'],
  },
  {
    base: ['ساعة', 'ساعات', 'سمارت ووتش', 'ساعة يد', 'ساعة ذكية', 'ووتش', 'watch', 'smartwatch'],
    egyptian: ['ساعة سمارت', 'ساعة رجالي', 'ساعة حريمي'],
    gulf: ['ساعة نسائية', 'ساعة رجالية', 'ساعات فخمة'],
    moroccan: ['مكانة يد', 'ساعة يد', 'سمارت ووتش'],
    levantine: ['ساعة يد', 'سمارت ووتش'],
  },
  {
    base: ['شنطة', 'شنط', 'حقيبة', 'حقائب', 'bag', 'handbag', 'backpack'],
    egyptian: ['شنطة يد', 'شنطة ضهر', 'شنطة كروس', 'محفظة'],
    gulf: ['باج', 'باق', 'باك باك', 'توت باج', 'شنطة نسائية'],
    moroccan: ['ساك', 'صاك', 'محفظة'],
    levantine: ['جزدان', 'شنطة يد', 'حقيبة ظهر'],
  },
  {
    base: ['مجفف شعر', 'مجفف الشعر', 'سيشوار', 'استشوار', 'hair dryer'],
    egyptian: ['سيشوار', 'فرشاة سيشوار', 'مصفف شعر'],
    gulf: ['استشوار', 'سيشوار', 'مصفف شعر', 'فرشاة حرارية'],
    moroccan: ['سيشوار', 'مجفف شعر', 'ليسور'],
    levantine: ['سيشوار', 'استشوار', 'مصفف شعر'],
  },
  {
    base: ['مكواة', 'مكواه', 'مكوى', 'مكوة'],
    egyptian: ['بيبي ليس', 'سيشوار', 'مكواة بخار', 'كاوية'],
    gulf: ['استشوار', 'سيشوار', 'كاوية', 'ليسور', 'فرشاة حرارية'],
    moroccan: ['ليسور', 'سيشوار', 'كاوية'],
    levantine: ['سيشوار', 'ليسور', 'كاوية'],
  },
  {
    base: ['عباية', 'عبايات'],
    egyptian: ['جلابية', 'جلابيات', 'اسدال', 'عباية استقبال', 'ثوب'],
    gulf: ['دراعة', 'كندورة', 'عباية خليجية', 'عباية سوداء', 'abaya'],
    moroccan: ['قفطان', 'جلابة', 'عباية', 'تكشيطة'],
    levantine: ['عباية', 'عبايات', 'جلابية', 'جلباب'],
  },
  {
    base: ['هودي', 'هوديز', 'سويت شيرت', 'hoodie', 'sweatshirt'],
    egyptian: ['هودي اوفر سايز', 'سويت شيرت', 'بلوفر'],
    gulf: ['بلوفر', 'سويت شيرت', 'هودي شتوي', 'كنزة'],
    moroccan: ['كابيشون', 'سويت', 'تريكو شتوي'],
    levantine: ['كنزة', 'سويت شيرت', 'بلوفر', 'هودي'],
  },
  {
    base: ['عطر', 'عطور', 'perfume'],
    egyptian: ['برفان', 'برفيوم', 'تستر', 'مسك'],
    gulf: ['عود', 'مسك', 'بخور', 'دهن عود', 'برفيوم'],
    moroccan: ['بارفان', 'برفان', 'مسك'],
    levantine: ['برفان', 'بارفان', 'عود'],
  },
  {
    base: ['بنطلون', 'بناطيل', 'بنطال', 'جينز'],
    egyptian: ['بنطلون رياضي', 'شروال', 'سويت بانتس'],
    gulf: ['بنطلون', 'ليقنز', 'جينز', 'تراوزر'],
    moroccan: ['سروال', 'جينز'],
    levantine: ['بنطلون', 'سروال', 'جينز'],
  },
  {
    base: ['فستان', 'فساتين', 'دريس', 'dress'],
    egyptian: ['دريس', 'فستان سهرة', 'فستان كاجوال'],
    gulf: ['فستان سهرة', 'فستان ناعم', 'دريس'],
    moroccan: ['كسوة', 'فستان', 'دريس'],
    levantine: ['فستان', 'فساتين'],
  },
  {
    base: ['تيشيرت', 'تي شيرت', 'قميص', 'قمصان', 'tshirt', 't-shirt'],
    egyptian: ['تشيرت', 'بلوزة', 'سويتر'],
    gulf: ['تيشيرت', 'بلوزة', 'توب', 'جاكيت'],
    moroccan: ['تريكو', 'قميجة', 'تيشيرت'],
    levantine: ['بلوزة', 'كنزة', 'تيشيرت'],
  },
  {
    base: ['نظارة', 'نظارات', 'نظارة شمسية'],
    egyptian: ['نضارة', 'نضارات', 'نضارة شمس'],
    gulf: ['نظارة شمس', 'نظارة طبية', 'نضارة'],
    moroccan: ['نظاظر', 'نظارة'],
    levantine: ['عوينات', 'نظارة'],
  },
  {
    base: ['سماعة بلوتوث', 'سماعات بلوتوث', 'ايربودز', 'سماعة لاسلكية', 'earbuds', 'airpods'],
    egyptian: ['هيدفون', 'سماعة ايربودز', 'سماعة اذن', 'بودز'],
    gulf: ['سماعات لاسلكية', 'سماعة بلوتوث', 'هيدفون', 'ايربودز'],
    moroccan: ['كيتمان', 'ليزيات', 'ايربودز', 'سماعة بلوتوث'],
    levantine: ['سماعات بلوتوث', 'ايربودز', 'سماعة لاسلكية'],
  },
  {
    base: ['سماعة', 'سماعات', 'هيدفون', 'headphones', 'speaker'],
    egyptian: ['ايربودز', 'سماعة اذن', 'هيدفون', 'مكبر صوت'],
    gulf: ['سماعة اذن', 'سماعات لاسلكية', 'اسبيكر'],
    moroccan: ['كيتمان', 'ليزيات', 'سماعة'],
    levantine: ['سماعات', 'ايربودز'],
  },
  {
    base: ['تخسيس', 'نحافة', 'دايت', 'حرق دهون'],
    egyptian: ['كورسيه', 'مشد', 'حزام تخسيس'],
    gulf: ['مشد جسم', 'كورسيه', 'حزام'],
    moroccan: ['تخسيس', 'مشد', 'حزام'],
    levantine: ['مشد', 'نحافة', 'تخسيس'],
  },
  {
    base: ['تنظيف', 'منظف', 'مكنسة'],
    egyptian: ['ممسحة', 'فرشاة', 'مكنسة كهربائية'],
    gulf: ['ممسحة بخار', 'فرشاة تنظيف', 'مكنسة لاسلكية'],
    moroccan: ['شطابة', 'مكنسة', 'ممسحة'],
    levantine: ['مكنسة', 'ممسحة', 'فرشاة'],
  },
  {
    base: ['كريم تفتيح', 'تفتيح البشرة', 'كريم تبييض', 'سيروم تفتيح', 'brightening cream'],
    egyptian: ['تفتيح الوجه', 'كريم تفتيح', 'نضارة البشرة'],
    gulf: ['تبييض البشرة', 'سيروم نضارة', 'كريم تفتيح'],
    moroccan: ['تصفية البشرة', 'كريم تفتيح', 'تبييض الوجه'],
    levantine: ['كريم تفتيح', 'تفتيح البشرة', 'كريم نضارة'],
  },
  {
    base: ['العناية بالبشرة', 'سيروم', 'نضارة', 'غسول', 'مرطب', 'skincare'],
    egyptian: ['غسول', 'مرطب', 'واقي شمس'],
    gulf: ['واقي شمس', 'مرطب', 'سيروم وجه'],
    moroccan: ['واقي شمس', 'كريم وجه', 'سيروم'],
    levantine: ['كريم بشرة', 'سيروم', 'غسول'],
  },
  {
    base: ['مطبخ', 'خلاط', 'قلاية'],
    egyptian: ['قلاية هوائية', 'حلة', 'كبة'],
    gulf: ['قلاية بدون زيت', 'عصارة', 'مقلاة'],
    moroccan: ['طاجين', 'خلاط', 'مقلاة'],
    levantine: ['طنجرة', 'قلاية', 'خلاط'],
  },
];

function quickNormalizeArabic(input: string): string {
  return input
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function generateArabicMorphVariants(query: string): string[] {
  const clean = query.trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  const out = new Set<string>([clean]);
  const words = clean.split(' ').filter(Boolean);

  if (words.length === 1) {
    const w = words[0];
    if (w.startsWith('ال') && w.length > 4) {
      out.add(w.slice(2));
    } else if (!w.startsWith('ال') && /^[\u0600-\u06FF]+$/.test(w) && w.length >= 3) {
      out.add(`ال${w}`);
    }
    if (w.endsWith('ة') && w.length >= 4) {
      out.add(`${w.slice(0, -1)}ات`);
      out.add(`${w.slice(0, -1)}ه`);
    } else if (w.endsWith('ات') && w.length >= 5) {
      out.add(`${w.slice(0, -2)}ة`);
    }
  } else {
    // 2+ word product phrases: add pluralized head word & definite-article variations
    const first = words[0];
    const rest = words.slice(1).join(' ');
    if (first.endsWith('ة') && first.length >= 4) {
      out.add(`${first.slice(0, -1)}ات ${rest}`);
    }
    if (!words[1]?.startsWith('ال') && /^[\u0600-\u06FF]+$/.test(words[1] || '')) {
      out.add(`${first} ال${words.slice(1).join(' ')}`);
    }
  }

  return Array.from(out);
}

function findMatchingSynonymGroups(query: string): SynonymGroupEntry[] {
  const normQuery = quickNormalizeArabic(query);
  if (!normQuery) return [];
  const strippedQuery = normQuery.startsWith('ال') && normQuery.length > 3 ? normQuery.slice(2) : normQuery;
  const queryTokens = new Set(
    normQuery
      .split(' ')
      .filter(Boolean)
      .flatMap((t) => (t.startsWith('ال') && t.length > 3 ? [t, t.slice(2)] : [t]))
  );

  const exactPhraseMatches: SynonymGroupEntry[] = [];
  const partialMatches: SynonymGroupEntry[] = [];

  for (const group of DIALECT_SYNONYM_GROUPS) {
    const allWords = [
      ...group.base,
      ...(group.egyptian || []),
      ...(group.gulf || []),
      ...(group.moroccan || []),
      ...(group.levantine || []),
    ];

    let isExact = false;
    let isPartial = false;

    for (const word of allWords) {
      const nw = quickNormalizeArabic(word);
      if (!nw) continue;
      const strippedWord = nw.startsWith('ال') && nw.length > 3 ? nw.slice(2) : nw;
      if (nw === normQuery || strippedWord === strippedQuery) {
        isExact = true;
        break;
      }
      if (
        queryTokens.has(nw) ||
        queryTokens.has(strippedWord) ||
        (nw.includes(' ') && ` ${normQuery} `.includes(` ${nw} `))
      ) {
        isPartial = true;
      }
    }

    if (isExact) exactPhraseMatches.push(group);
    else if (isPartial) partialMatches.push(group);
  }

  return exactPhraseMatches.length > 0 ? exactPhraseMatches : partialMatches;
}

export function hasKnownSynonymGroup(query: string): boolean {
  return findMatchingSynonymGroups(query).length > 0;
}

export function expandDialectSynonyms(query: string, preferredDialect?: string): string[] {
  const normalized = query.trim();
  if (!normalized) return [];
  const results = new Set<string>([normalized]);

  const dialectOrder: Array<'egyptian' | 'gulf' | 'moroccan' | 'levantine'> = [
    'egyptian',
    'gulf',
    'moroccan',
    'levantine',
  ];
  const prioritized =
    preferredDialect && dialectOrder.includes(preferredDialect as 'egyptian' | 'gulf' | 'moroccan' | 'levantine')
      ? [
          preferredDialect as 'egyptian' | 'gulf' | 'moroccan' | 'levantine',
          ...dialectOrder.filter((d) => d !== preferredDialect),
        ]
      : dialectOrder;

  const matchedGroups = findMatchingSynonymGroups(normalized);
  for (const group of matchedGroups) {
    for (const word of group.base) results.add(word);
    for (const d of prioritized) {
      for (const word of group[d] || []) {
        results.add(word);
      }
    }
  }

  for (const variant of generateArabicMorphVariants(normalized)) {
    results.add(variant);
  }

  return Array.from(results);
}

export type SaturationLevel = 'opportunity' | 'crowded' | 'saturated';

export interface SaturationResult {
  countryCode: string;
  countryNameAr: string;
  countryNameEn: string;
  adCount: number;
  level: SaturationLevel;
  labelAr: string;
  labelEn: string;
}

export function computeSaturationStatus(countryCode: string, adCount: number): SaturationResult {
  const upper = String(countryCode || '').trim().toUpperCase();
  const arabMatch = ARAB_COUNTRIES.find((c) => c.code === upper);
  const country = arabMatch || {
    code: upper || 'EG',
    nameAr: upper || 'EG',
    nameEn: upper || 'EG',
  };
  if (adCount < 10) {
    return {
      countryCode: country.code,
      countryNameAr: country.nameAr,
      countryNameEn: country.nameEn,
      adCount,
      level: 'opportunity',
      labelAr: 'فرصة',
      labelEn: 'Opportunity',
    };
  }
  if (adCount <= 30) {
    return {
      countryCode: country.code,
      countryNameAr: country.nameAr,
      countryNameEn: country.nameEn,
      adCount,
      level: 'crowded',
      labelAr: 'مزدحم',
      labelEn: 'Crowded',
    };
  }
  return {
    countryCode: country.code,
    countryNameAr: country.nameAr,
    countryNameEn: country.nameEn,
    adCount,
    level: 'saturated',
    labelAr: 'مشبع',
    labelEn: 'Saturated',
  };
}

export function sortSaturationResults(results: SaturationResult[]): SaturationResult[] {
  return [...results].sort((a, b) => a.adCount - b.adCount);
}

export function summarizeSaturationHeadline(results: SaturationResult[], lang: Language | string = 'ar'): string {
  const sorted = sortSaturationResults(results);
  const saturated = [...sorted].reverse().find((r) => r.level === 'saturated');
  const opportunity =
    sorted.find((r) => r.level === 'opportunity' && r.adCount > 0) ||
    sorted.find((r) => r.level === 'opportunity');
  const resolveName = (r: SaturationResult) =>
    resolveCountryDisplayName(
      { code: r.countryCode, nameAr: r.countryNameAr, nameEn: r.countryNameEn },
      lang
    );

  if (saturated && opportunity) {
    return t(lang, 'saturation.saturatedInOppIn', {
      saturated: resolveName(saturated),
      opportunity: resolveName(opportunity),
    });
  }
  if (opportunity) {
    return t(lang, 'saturation.goldenOpportunity', {
      country: resolveName(opportunity),
      count: opportunity.adCount,
    });
  }
  if (saturated) {
    return t(lang, 'saturation.marketSaturatedIn', {
      country: resolveName(saturated),
    });
  }
  return t(lang, 'saturation.selectCountriesPrompt');
}

export function summarizeSmartSaturation(params: {
  product: string;
  results: SaturationResult[];
  totalCountries?: number;
  isScanning?: boolean;
  isRtl?: boolean;
  lang?: Language;
}): {
  headline: string;
  recommendation: string | null;
  goldenCountryCode: string | null;
} {
  const { product, results, totalCountries = results.length, isScanning = false, isRtl = true, lang } = params;
  const effectiveLang: Language | string = lang ?? (isRtl ? 'ar' : 'en');
  const cleanProduct = product.trim();
  const resolveName = (r: SaturationResult) =>
    resolveCountryDisplayName(
      { code: r.countryCode, nameAr: r.countryNameAr, nameEn: r.countryNameEn },
      effectiveLang
    );

  if (results.length === 0) {
    if (isScanning && cleanProduct) {
      return {
        headline: t(effectiveLang, 'saturation.calculatingLive', {
          product: cleanProduct,
          count: totalCountries,
        }),
        recommendation: null,
        goldenCountryCode: null,
      };
    }
    return {
      headline: t(effectiveLang, 'saturation.typeAnyProduct'),
      recommendation: null,
      goldenCountryCode: null,
    };
  }

  const sorted = sortSaturationResults(results);
  const lowest = sorted[0];
  const busiest = sorted[sorted.length - 1];
  const lowestName = resolveName(lowest);
  const busiestName = busiest ? resolveName(busiest) : '';

  if (isScanning) {
    return {
      headline: t(effectiveLang, 'saturation.calculatingProgress', {
        done: results.length,
        total: totalCountries,
        country: lowestName,
        count: lowest.adCount,
      }),
      recommendation: null,
      goldenCountryCode: null,
    };
  }

  // Scan finished with verified results:
  if (lowest.adCount >= 30 && busiest && busiest.adCount >= 30) {
    return {
      headline: t(effectiveLang, 'saturation.highCompetitionAll', { count: lowest.adCount }),
      recommendation: t(effectiveLang, 'saturation.highCompetitionRec', { product: cleanProduct }),
      goldenCountryCode: null,
    };
  }

  const goldenCountryCode = lowest.countryCode;
  const goldenHeadline = t(effectiveLang, 'saturation.goldenOpportunity', {
    country: lowestName,
    count: lowest.adCount,
  });

  if (busiest && busiest.countryCode !== lowest.countryCode && busiest.adCount > lowest.adCount) {
    if (busiest.level === 'saturated') {
      return {
        headline: goldenHeadline,
        recommendation: t(effectiveLang, 'saturation.saturatedTryOther', {
          busiest: busiestName,
          product: cleanProduct,
          bCount: busiest.adCount,
          lowest: lowestName,
          lCount: lowest.adCount,
        }),
        goldenCountryCode,
      };
    }
    if (busiest.level === 'crowded' || busiest.adCount >= 10) {
      return {
        headline: goldenHeadline,
        recommendation: t(effectiveLang, 'saturation.crowdedTryOther', {
          busiest: busiestName,
          product: cleanProduct,
          bCount: busiest.adCount,
          lowest: lowestName,
          lCount: lowest.adCount,
        }),
        goldenCountryCode,
      };
    }
    return {
      headline: goldenHeadline,
      recommendation: t(effectiveLang, 'saturation.lowestCompetitionVs', {
        lowest: lowestName,
        lCount: lowest.adCount,
        busiest: busiestName,
        bCount: busiest.adCount,
      }),
      goldenCountryCode,
    };
  }

  return {
    headline: goldenHeadline,
    recommendation: null,
    goldenCountryCode,
  };
}

