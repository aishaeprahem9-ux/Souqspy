import { normalizeArabicSearchText } from './adSearchAndError';
import type { RealAdDoc } from '../types';

export type UniversalCategory =
  | 'Fashion'
  | 'Beauty'
  | 'Home'
  | 'Electronics'
  | 'Health'
  | 'Food'
  | 'Baby'
  | 'Sports'
  | 'Pets'
  | 'Automotive';

export const UNIVERSAL_CATEGORIES: readonly UniversalCategory[] = [
  'Fashion',
  'Beauty',
  'Home',
  'Electronics',
  'Health',
  'Food',
  'Baby',
  'Sports',
  'Pets',
  'Automotive',
] as const;

export const MIN_RELEVANCE_CONFIDENCE = 75;
export const IRRELEVANT_HIDE_THRESHOLD = 3;

interface MultilingualProductGroup {
  id: string;
  category: UniversalCategory;
  terms: string[]; // AR + EN + FR + ES + TR
  rejectTerms?: string[]; // Confusing / service / wrong-product terms unless user typed them
}

export const MULTILINGUAL_PRODUCT_GROUPS: readonly MultilingualProductGroup[] = [
  {
    id: 'jacket',
    category: 'Fashion',
    terms: [
      'جاكيت', 'جاكت', 'معطف', 'بلوزون', 'باركا',
      'jacket', 'coat', 'blazer', 'parka', 'windbreaker', 'bomber',
      'veste', 'manteau', 'blouson', 'anorak',
      'chaqueta', 'abrigo', 'cazadora',
      'ceket', 'mont', 'kaban',
      'jacke', 'giacca', 'jas', 'kurtka', 'куртка',
      'जैकेट', 'জ্যাকেট', 'jaket', 'áo khoác', 'แจ็คเก็ต',
      'ジャケット', '재킷', '夹克', 'جیکٹ', 'ژاکت', 'koti',
    ],
    rejectTerms: ['شاي', 'tea', 'the', 'çay', 'aws', 'cloud', 'software', 'webinar', 'course'],
  },
  {
    id: 'watch',
    category: 'Fashion',
    terms: [
      'ساعة يد', 'ساعه يد', 'ساعة ذكية', 'ساعه ذكيه', 'ساعة سمارت', 'سمارت ووتش',
      'watch', 'wristwatch', 'smartwatch', 'pixel watch', 'apple watch', 'garmin watch', 'bulova watch', 'watch band',
      'montre', 'reloj de pulsera', 'kol saati',
      'armbanduhr', 'orologio da polso', 'horloge', 'zegarek', 'наручные часы',
      'घड़ी', 'হাতঘড়ি', 'jam tangan', 'đồng hồ đeo tay', 'นาฬิกาข้อมือ',
      '腕時計', '손목시계', '手表', 'گھڑی', 'ساعت مچی', 'saa ya mkononi',
    ],
    rejectTerms: [
      'ساعه حائط', 'ساعة حائط', 'حائط', 'wall clock', 'horloge', 'duvar saati',
      'repair', 'تصليح', 'صيانه', 'صيانة', 'reparation', 'réparation', 'tamir',
      'phone case', 'جراب', 'كفر موبايل', 'coque', 'funda', 'telefon kilifi',
    ],
  },
  {
    id: 'ring',
    category: 'Fashion',
    terms: [
      'خاتم', 'خواتم', 'دبله', 'دبلة',
      'ring', 'gold ring', 'silver ring', 'diamond ring', 'engagement ring', 'wedding ring', 'signet ring',
      'bague', 'anillo', 'yuzuk', 'yüzük',
      'anello', 'pierścionek', 'кольцо', 'अंगूठी', 'আংটি', 'cincin', 'nhẫn', 'แหวน',
      '指輪', '반지', '戒指', 'انگوٹھی', 'انگشتر', 'pete',
    ],
    rejectTerms: [
      'ring now', 'ring the bell', 'ring us', 'ring me', 'give us a ring', 'ring back', 'ring in the',
      'doorbell', 'video doorbell', 'boxing ring', 'ring light',
    ],
  },
  {
    id: 'book',
    category: 'Home',
    terms: [
      'كتاب', 'كتب', 'روايه', 'رواية',
      'book', 'hardcover', 'paperback', 'novel', 'textbook', 'bestseller', 'ebook',
      'livre', 'libro', 'kitap',
      'buch', 'boek', 'książka', 'книга', 'किताब', 'বই', 'buku', 'sách', 'หนังสือ',
      '本', '책', '书籍', 'کتاب', 'kitabu',
    ],
    rejectTerms: [
      'book now', 'book a flight', 'book your flight', 'book a hotel', 'book a table',
      'book an appointment', 'book today', 'book online', 'book a call', 'book a trip', 'book tickets', 'book a demo',
    ],
  },
  {
    id: 'coat',
    category: 'Fashion',
    terms: [
      'معطف', 'بالطو', 'جاكيت',
      'coat', 'trench coat', 'winter coat', 'wool coat', 'overcoat',
      'manteau', 'abrigo', 'palto', 'kaban',
    ],
    rejectTerms: ['coating', 'coat of paint', 'sugar coat', 'powder coat', 'clear coat'],
  },
  {
    id: 'glass',
    category: 'Home',
    terms: [
      'نظارة', 'نظاره', 'نظارات', 'كوب', 'اكواب',
      'glasses', 'sunglasses', 'wine glass', 'drinking glass', 'glassware',
      'lunettes', 'verre', 'gafas', 'gozluk', 'gözlük',
    ],
    rejectTerms: ['glass of water', 'glass of wine', 'glass of juice', 'raise a glass', 'stained glass window'],
  },
  {
    id: 'tea',
    category: 'Food',
    terms: [
      'شاي', 'شاي اخضر', 'شاي اسود', 'شاي اعشاب', 'شاي تخسيس',
      'tea', 'green tea', 'black tea', 'herbal tea', 'matcha',
      'thé', 'the vert', 'the noir',
      'té', 'te verde',
      'çay', 'yesil cay', 'yeşil çay',
    ],
    rejectTerms: ['jacket', 'veste', 'جاكيت', 'aws', 'chair', 'watch'],
  },
  {
    id: 'cream',
    category: 'Beauty',
    terms: [
      'كريم', 'كريم تفتيح', 'كريم وجه', 'كريم بشرة', 'مرطب', 'سيروم',
      'cream', 'whitening cream', 'brightening cream', 'face cream', 'moisturizer', 'serum',
      'crème', 'creme', 'creme eclaircissante',
      'crema', 'crema blanqueadora',
      'krem', 'beyazlatici krem', 'beyazlatıcı krem',
    ],
    rejectTerms: [
      'عياده', 'عيادة', 'حجز كشف', 'دكتور جلديه', 'دكتور تجميل', 'clinic', 'consultation',
      'appointment', 'cabinet medical', 'clinica', 'klinik',
    ],
  },
  {
    id: 'chair',
    category: 'Home',
    terms: [
      'كرسي', 'كراسي', 'مقعد', 'فوتيه',
      'chair', 'armchair', 'office chair', 'gaming chair', 'stool',
      'chaise', 'fauteuil',
      'silla', 'sillon',
      'sandalye', 'koltuk',
    ],
    rejectTerms: ['in a chair', 'sitting in a chair', 'wheelchair repair', 'chairman', 'board chair'],
  },
  {
    id: 'shoes',
    category: 'Fashion',
    terms: [
      'حذاء', 'احذيه', 'كوتشي', 'جزمه', 'سنيكرز',
      'shoe', 'shoes', 'sneaker', 'sneakers', 'boot', 'boots',
      'chaussure', 'chaussures', 'baskets',
      'zapato', 'zapatos', 'zapatillas',
      'ayakkabi', 'ayakkabı', 'spor ayakkabi',
    ],
  },
  {
    id: 'bag',
    category: 'Fashion',
    terms: [
      'شنطة', 'شنطه', 'شنط', 'حقيبة', 'حقيبه',
      'bag', 'handbag', 'backpack', 'purse', 'tote',
      'sac', 'sac à main', 'sac a main',
      'bolso', 'mochila',
      'canta', 'çanta',
    ],
  },
  {
    id: 'perfume',
    category: 'Beauty',
    terms: [
      'عطر', 'عطور', 'برفان', 'برفيوم', 'عود', 'مسك',
      'perfume', 'fragrance', 'cologne', 'eau de parfum',
      'parfum', 'parfums',
      'perfume', 'fragancia',
      'parfum', 'parfüm',
    ],
  },
];

interface PolysemyRule {
  verbBlockPhrases: string[];
  verbAfterRegex?: RegExp;
  blockedAdvertisers?: string[];
  nounBrandsOrModifiers?: string[];
  requireProductSignals: boolean;
}

const POLYSEMY_RULES: Record<string, PolysemyRule> = {
  watch: {
    verbBlockPhrases: [
      'watch now',
      'watch video',
      'watch me',
      'watch this',
      'watch live',
      'watch on',
      'watch and discover',
      'watch ai',
      'watch free',
      'watch here',
      'watch more',
      'watch full',
      'watch the',
      'every watch is',
      'to watch',
      'watch streaming',
      'binge watch',
      'watch episodes',
    ],
    verbAfterRegex: /\bwatch\s+(?:now|video|videos|me|this|live|streaming|on|and|ai|more|free|here|full|it|them|us|your|our|how|what|why|again|later|today|tonight|online)\b/i,
    blockedAdvertisers: [
      'tiktok',
      'paramount+',
      'paramount plus',
      'paramount',
      'netflix',
      'hulu',
      'disney+',
      'google chrome',
      'chrome',
      'youtube',
      'aws',
      'amazon web services',
      'prime video',
      'max',
      'peacock',
    ],
    nounBrandsOrModifiers: [
      'pixel watch', 'apple watch', 'galaxy watch', 'garmin', 'bulova', 'casio', 'seiko', 'rolex',
      'omega', 'fossil', 'citizen', 'tissot', 'smartwatch', 'wristwatch', 'watch band', 'watch strap',
      'mens watch', "men's watch", 'womens watch', "women's watch", 'watch 5', 'watch 6', 'watch 7',
      'watch ultra', 'watch series', 'chronograph', 'automatic watch', 'quartz watch', 'buy watch',
      'shop watch', 'wrist watch', 'ساعة يد', 'ساعه يد', 'ساعة ذكية', 'سمارت ووتش', 'montre',
    ],
    requireProductSignals: true,
  },
  ring: {
    verbBlockPhrases: [
      'ring now',
      'ring the bell',
      'ring us',
      'ring me',
      'give us a ring',
      'ring back',
      'ring in the',
      'boxing ring',
      'ring light',
      'doorbell',
    ],
    verbAfterRegex: /\bring\s+(?:now|us|me|back|the\s+bell|in\s+the)\b/i,
    nounBrandsOrModifiers: [
      'gold ring', 'silver ring', 'diamond ring', 'engagement ring', 'wedding ring',
      'sterling silver', '14k', '18k', 'carat', 'jewelry', 'jewellery', 'ring size', 'signet ring', 'خاتم',
    ],
    requireProductSignals: true,
  },
  book: {
    verbBlockPhrases: [
      'book now',
      'book a flight',
      'book your flight',
      'book a hotel',
      'book a table',
      'book an appointment',
      'book today',
      'book online',
      'book a call',
      'book a trip',
      'book tickets',
      'book a demo',
      'book a room',
      'book early',
    ],
    verbAfterRegex: /\bbook\s+(?:now|a\s+flight|your\s+flight|a\s+hotel|a\s+table|an?\s+appointment|today|online|a\s+call|a\s+trip|tickets|a\s+demo|a\s+room|early|your|my|free)\b/i,
    nounBrandsOrModifiers: [
      'hardcover', 'paperback', 'bestseller', 'author', 'novel', 'edition', 'pages', 'isbn',
      'buy book', 'shop book', 'reading', 'كتاب', 'رواية',
    ],
    requireProductSignals: true,
  },
  coat: {
    verbBlockPhrases: ['coating', 'coat of paint', 'sugar coat', 'powder coat', 'clear coat'],
    nounBrandsOrModifiers: [
      'winter coat', 'wool coat', 'trench coat', 'overcoat', 'fur coat', 'leather coat', 'puffer', 'معطف', 'بالطو',
    ],
    requireProductSignals: false,
  },
  glass: {
    verbBlockPhrases: ['glass of water', 'glass of wine', 'glass of juice', 'raise a glass'],
    nounBrandsOrModifiers: ['wine glass', 'glasses', 'sunglasses', 'glassware', 'tumbler', 'نظارة', 'كوب'],
    requireProductSignals: false,
  },
};

const PRODUCT_PRICE_REGEX = /(?:\$|€|£|\bUSD\b|\bEUR\b|\bGBP\b|\bEGP\b|\bSAR\b|\bAED\b|\bMAD\b|جنيه|ريال|درهم|\d+\s*%?\s*off\b|خصم\s*\d+)/i;
const PRODUCT_CTA_REGEX = /\b(?:shop now|buy now|order now|add to cart|free shipping|limited stock|get yours|available now|on sale)\b|اطلب الان|اطلب الآن|اشتري الان|اشتري الآن|تسوق الان|تسوق الآن|شحن مجاني|الدفع عند الاستلام/i;

function countProductSignals(
  ad: Pick<RealAdDoc, 'ad_text' | 'advertiser_name' | 'category'> & { price?: number | null; media_url?: string | null },
  rule: PolysemyRule | null,
  normWindow: string
): number {
  let signals = 0;
  // 1. Price signal
  if ((typeof ad.price === 'number' && ad.price > 0) || PRODUCT_PRICE_REGEX.test(ad.ad_text)) {
    signals += 1;
  }
  // 2. Shop / Buy / Order CTA or store URL
  if (PRODUCT_CTA_REGEX.test(ad.ad_text) || /\/products?\//i.test(ad.ad_text) || /myshopify/i.test(ad.ad_text)) {
    signals += 1;
  }
  // 3. Explicit product brand or noun modifier
  if (
    rule?.nounBrandsOrModifiers?.some((m) => containsWholeTerm(normWindow, m))
  ) {
    signals += 1;
  }
  // 4. Physical product media image/video present
  if (typeof ad.media_url === 'string' && ad.media_url.trim().startsWith('http')) {
    signals += 1;
  }
  return signals;
}

const CATEGORY_KEYWORDS: Record<UniversalCategory, string[]> = {
  Fashion: [
    'jacket', 'veste', 'manteau', 'blouson', 'coat', 'جاكيت', 'جاكت', 'معطف', 'chaqueta', 'ceket', 'mont',
    'dress', 'فستان', 'shirt', 'قميص', 'تيشيرت', 'pants', 'بنطلون', 'jeans', 'جينز', 'abaya', 'عباية',
    'shoe', 'shoes', 'sneaker', 'حذاء', 'كوتشي', 'hoodie', 'هودي', 'bag', 'شنطة', 'watch', 'montre', 'ساعة يد', 'ساعه يد',
    'ring', 'خاتم', 'jewelry', 'gold ring', 'silver ring', 'diamond ring',
  ],
  Beauty: [
    'cream', 'crème', 'creme', 'crema', 'krem', 'كريم', 'serum', 'سيروم', 'perfume', 'parfum', 'عطر',
    'makeup', 'مكياج', 'lipstick', 'skincare', 'بشرة', 'شعر', 'hair', 'shampoo', 'شامبو', 'تفتيح', 'whitening',
  ],
  Home: [
    'chair', 'chaise', 'silla', 'sandalye', 'كرسي', 'table', 'طاولة', 'sofa', 'كنبة', 'lamp', 'مصباح',
    'kitchen', 'مطبخ', 'blender', 'خلاط', 'cleaner', 'مكنسة', 'bed', 'سرير', 'pillow', 'مخدة', 'desk', 'مكتب',
    'book', 'hardcover', 'paperback', 'novel', 'كتاب', 'glasses', 'glassware',
  ],
  Electronics: [
    'phone', 'iphone', 'mobile', 'موبايل', 'هاتف', 'laptop', 'لابتوب', 'headphone', 'earbuds', 'airpods', 'سماعة',
    'charger', 'شاحن', 'cable', 'كابل', 'camera', 'كاميرا', 'speaker', 'سبيكر', 'aws', 'cloud', 'software', 'app',
    'phone case', 'جراب', 'كفر',
  ],
  Health: [
    'clinic', 'عيادة', 'عياده', 'doctor', 'دكتور', 'hospital', 'مستشفى', 'medicine', 'دواء', 'supplement', 'فيتامين',
    'vitamin', 'therapy', 'علاج', 'consultation', 'كشف', 'كبسولات', 'pain', 'ألم',
  ],
  Food: [
    'tea', 'thé', 'té', 'çay', 'شاي', 'coffee', 'قهوة', 'honey', 'عسل', 'chocolate', 'شوكولاتة', 'snack',
    'organic', 'matcha', 'ماتشا', 'مشروب', 'food', 'طعام', 'spice', 'توابل',
  ],
  Baby: ['baby', 'بيبي', 'طفل', 'رضيع', 'stroller', 'عربية اطفال', 'diaper', 'حفاضات', 'bebe', 'bebé'],
  Sports: ['gym', 'جيم', 'fitness', 'لياقة', 'yoga', 'يوجا', 'protein', 'بروتين', 'sports', 'رياضة', 'dumbbell'],
  Pets: ['dog', 'cat', 'كلب', 'قطة', 'pet', 'حيوان أليف', 'collar', 'طوق', 'litter'],
  Automotive: ['car', 'سيارة', 'عربية', 'tire', 'إطار', 'dashcam', 'كاميرا سيارة', 'oil', 'زيت سيارة', 'auto'],
};

const NON_ECOMMERCE_NOISE_TERMS = [
  'aws',
  'amazon web services',
  'cloud computing',
  'devops',
  'kubernetes',
  'terraform',
  'saas platform',
  'webinar',
  'free masterclass',
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeText(text: string): string {
  return normalizeArabicSearchText(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip Latin accents (crème -> creme, thé -> the)
    .replace(/ç/g, 'c')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .toLowerCase();
}

function containsWholeTerm(haystackNorm: string, rawTerm: string): boolean {
  const t = normalizeText(rawTerm);
  if (!t) return false;
  if (/^[a-z0-9\s-]+$/.test(t)) {
    const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(t)}(?:s|es)?(?=$|[^a-z0-9])`, 'i');
    return rx.test(haystackNorm);
  }
  const rx = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:[وفبكل]?(?:ال)?)?${escapeRegExp(t)}(?:ات|ه|ين)?(?=$|[^\\p{L}\\p{N}])`, 'u');
  return rx.test(haystackNorm);
}

/**
 * Extracts the ad headline/title + safe leading window enforcing the Anti-Story-Trap Rule:
 * - Long story ads (> 1000 chars): ONLY check Title + First 200 chars. IGNORE rest of story.
 * - Normal ads: check Title + First 150 chars (reject matches appearing ONLY after 500 chars).
 */
export function extractTitleAndSafeWindow(adText: string): {
  title: string;
  safeWindow: string;
  isLongStory: boolean;
} {
  const raw = String(adText || '').trim();
  const isLongStory = raw.length > 1000;
  const parts = raw.split(/\s*[—|\n]\s*/).filter(Boolean);
  const title = (parts[0] || raw.slice(0, 120)).trim();
  const maxChars = isLongStory ? 200 : 150;
  const headSlice = raw.slice(0, maxChars);
  const safeWindow = `${title} ${headSlice}`.trim();
  return { title, safeWindow, isLongStory };
}

export function findProductGroupForQuery(query: string): MultilingualProductGroup | null {
  const normQ = normalizeText(query);
  if (!normQ) return null;
  for (const group of MULTILINGUAL_PRODUCT_GROUPS) {
    if (group.terms.some((t) => containsWholeTerm(normQ, t))) {
      return group;
    }
  }
  return null;
}

export function expandMultilingualSynonyms(query: string): string[] {
  const clean = query.trim();
  if (!clean) return [];
  const group = findProductGroupForQuery(clean);
  if (!group) return [clean];
  if (group.id === 'watch') {
    const productOnlyTerms = group.terms.filter((t) => normalizeText(t) !== 'watch');
    return Array.from(new Set(productOnlyTerms));
  }
  return Array.from(new Set([clean, ...group.terms]));
}

export function detectRealCategoryFromText(text: string): UniversalCategory | null {
  const norm = normalizeText(text);
  if (!norm) return null;
  let bestCat: UniversalCategory | null = null;
  let bestScore = 0;

  for (const cat of UNIVERSAL_CATEGORIES) {
    let score = 0;
    for (const kw of CATEGORY_KEYWORDS[cat]) {
      if (containsWholeTerm(norm, kw)) {
        score += kw.includes(' ') ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }
  return bestScore > 0 ? bestCat : null;
}

export interface AdRelevanceResult {
  relevant: boolean;
  confidence: number; // 0-100
  detectedCategory: UniversalCategory | null;
  reason: string;
}

export function evaluateAdRelevance(
  ad: Pick<RealAdDoc, 'ad_text' | 'advertiser_name' | 'category'> & { price?: number | null; media_url?: string | null },
  rawQuery: string,
  requiredCategory?: UniversalCategory | null
): AdRelevanceResult {
  const query = String(rawQuery || '').trim();
  if (!query) {
    return {
      relevant: true,
      confidence: 100,
      detectedCategory: detectRealCategoryFromText(ad.ad_text),
      reason: 'no_query',
    };
  }

  const { title, safeWindow } = extractTitleAndSafeWindow(ad.ad_text);
  const normTitle = normalizeText(title);
  const normWindow = normalizeText(safeWindow);
  const normQuery = normalizeText(query);

  // 1. Reject obvious non-ecommerce noise (e.g., AWS, webinars) unless user explicitly searched it
  if (
    NON_ECOMMERCE_NOISE_TERMS.some(
      (noise) => containsWholeTerm(normWindow, noise) && !containsWholeTerm(normQuery, noise)
    )
  ) {
    return {
      relevant: false,
      confidence: 10,
      detectedCategory: 'Electronics',
      reason: 'non_ecommerce_noise',
    };
  }

  const group = findProductGroupForQuery(query);
  const searchTerms = group ? group.terms : [query];
  const matchedInTitle = searchTerms.some((t) => containsWholeTerm(normTitle, t));
  const matchedInWindow = matchedInTitle || searchTerms.some((t) => containsWholeTerm(normWindow, t));

  // 2. Title-First & Anti-Story-Trap: If NOT in title or first 150-200 chars -> REJECT!
  if (!matchedInWindow) {
    return {
      relevant: false,
      confidence: 15,
      detectedCategory: detectRealCategoryFromText(safeWindow),
      reason: 'missing_in_title_or_first_200_chars',
    };
  }

  // 2.5. Polysemy / Noun-vs-Verb Disambiguation (e.g. watch, ring, book, coat, glass)
  const polyRule = group ? POLYSEMY_RULES[group.id] ?? null : null;
  if (polyRule) {
    const normAdvertiser = normalizeText(ad.advertiser_name || '');
    if (
      polyRule.blockedAdvertisers?.some(
        (adv) => normAdvertiser.includes(normalizeText(adv)) && !containsWholeTerm(normQuery, adv)
      )
    ) {
      return {
        relevant: false,
        confidence: 5,
        detectedCategory: detectRealCategoryFromText(safeWindow),
        reason: 'blocked_non_product_advertiser',
      };
    }

    const hitVerbPhrase = polyRule.verbBlockPhrases.find(
      (vp) => containsWholeTerm(normWindow, vp) && !containsWholeTerm(normQuery, vp)
    );
    if (hitVerbPhrase) {
      return {
        relevant: false,
        confidence: 10,
        detectedCategory: detectRealCategoryFromText(safeWindow),
        reason: `verb_phrase_blocked:${hitVerbPhrase}`,
      };
    }

    if (polyRule.verbAfterRegex && polyRule.verbAfterRegex.test(safeWindow)) {
      return {
        relevant: false,
        confidence: 10,
        detectedCategory: detectRealCategoryFromText(safeWindow),
        reason: 'verb_usage_detected',
      };
    }

    if (polyRule.requireProductSignals) {
      const signals = countProductSignals(ad, polyRule, normWindow);
      if (signals < 2) {
        return {
          relevant: false,
          confidence: 35,
          detectedCategory: detectRealCategoryFromText(safeWindow),
          reason: `insufficient_product_signals:${signals}`,
        };
      }
    }
  }

  // 3. Reject confusing/wrong-product terms (e.g., wall clock, repair, clinic) unless user wrote them
  if (group?.rejectTerms) {
    const hitReject = group.rejectTerms.find(
      (rt) => containsWholeTerm(normWindow, rt) && !containsWholeTerm(normQuery, rt)
    );
    if (hitReject) {
      return {
        relevant: false,
        confidence: 20,
        detectedCategory: detectRealCategoryFromText(safeWindow),
        reason: `rejected_context:${hitReject}`,
      };
    }
  }

  // 4. Category Lock: Detect REAL category from title/head (never trust Apify category)
  const detectedCategory = detectRealCategoryFromText(safeWindow);
  const expectedCategory = requiredCategory || group?.category || null;
  if (expectedCategory && detectedCategory && detectedCategory !== expectedCategory) {
    return {
      relevant: false,
      confidence: 25,
      detectedCategory,
      reason: `category_mismatch:${detectedCategory}!=${expectedCategory}`,
    };
  }

  // 5. Additional qualifier check for multi-word queries (e.g. "كريم تفتيح" must include whitening/تفتيح in the ad itself)
  const queryWords = normQuery.split(/\s+/).filter((w) => w.length >= 3);
  if (queryWords.length >= 2) {
    const matchesAllOrQualifier = queryWords.every((w) => {
      if (containsWholeTerm(normWindow, w)) return true;
      // Only allow direct synonym match for the noun itself when matched inside normWindow
      if (group && containsWholeTerm(normWindow, group.id)) {
        return false;
      }
      return false;
    });
    if (!matchesAllOrQualifier) {
      return {
        relevant: false,
        confidence: 45,
        detectedCategory,
        reason: 'missing_qualifier_word',
      };
    }
  }

  // Compute deterministic confidence score
  let confidence = matchedInTitle ? 92 : 82;
  if (expectedCategory && detectedCategory === expectedCategory) confidence = Math.min(99, confidence + 4);
  if (queryWords.length >= 2 && matchedInTitle) confidence = Math.min(99, confidence + 2);

  return {
    relevant: confidence >= MIN_RELEVANCE_CONFIDENCE,
    confidence,
    detectedCategory,
    reason: matchedInTitle ? 'title_match' : 'head_window_match',
  };
}

// =========================================================================
// User Feedback Loop: [غير مرتبط] — Auto-hide after 3 votes per ad+keyword
// =========================================================================
const IRRELEVANT_STORAGE_KEY_PREFIX = 'souqspy_irrelevant_feedback_v1_';

export type IrrelevantFeedbackMap = Record<string, string[]>; // key: `${normKeyword}::${adId}` -> userId[]

export function getIrrelevantFeedbackStorageKey(userId?: string | null): string | null {
  const clean = typeof userId === 'string' ? userId.trim() : '';
  return clean ? `${IRRELEVANT_STORAGE_KEY_PREFIX}${clean}` : null;
}

function buildFeedbackKey(adId: string, keyword: string): string {
  return `${normalizeText(keyword)}::${adId}`;
}

export function loadIrrelevantFeedback(userId?: string | null): IrrelevantFeedbackMap {
  try {
    const key = getIrrelevantFeedbackStorageKey(userId);
    if (!key || typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as IrrelevantFeedbackMap) : {};
  } catch {
    return {};
  }
}

export function recordIrrelevantFeedback(
  adId: string,
  keyword: string,
  userId: string
): { count: number; autoHidden: boolean; map: IrrelevantFeedbackMap } {
  const cleanUid = typeof userId === 'string' ? userId.trim() : '';
  const storageKey = getIrrelevantFeedbackStorageKey(cleanUid);
  if (!cleanUid || !storageKey) {
    return { count: 0, autoHidden: false, map: {} };
  }
  const map = loadIrrelevantFeedback(cleanUid);
  const key = buildFeedbackKey(adId, keyword);
  const prev = new Set(map[key] || []);
  prev.add(cleanUid);
  const next = Array.from(prev);
  map[key] = next;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageKey, JSON.stringify(map));
    }
  } catch {
    // ignore storage errors
  }
  return { count: next.length, autoHidden: next.length >= IRRELEVANT_HIDE_THRESHOLD, map };
}

export function isAdBlockedAsIrrelevant(
  adId: string,
  keyword: string,
  feedbackMap: IrrelevantFeedbackMap = {}
): boolean {
  if (!adId || !keyword) return false;
  const key = buildFeedbackKey(adId, keyword);
  const voters = feedbackMap[key] || [];
  return voters.length >= IRRELEVANT_HIDE_THRESHOLD;
}
