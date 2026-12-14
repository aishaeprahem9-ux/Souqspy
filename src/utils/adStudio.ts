import { ARAB_COUNTRIES, type ArabCountry } from './arabCountries';
import {
  GLOBAL_COUNTRIES,
  getGlobalCountry,
  type GlobalRegionId,
} from './globalCountries';

export const AD_STUDIO_CREDIT_COST = 0.1;

export type AdStudioAudience = 'all' | 'women' | 'men';

export interface CountryDialectSpec {
  countryCode: string;
  countryNameAr: string;
  countryNameEn: string;
  flag: string;
  currencyAr: string;
  currencyCode: string;
  dialectKey: string;
  dialectLabelAr: string;
  dialectAdjectiveAr: string;
  vocabularyMarkers: string[];
  guidancePrompt: string;
  isFushaFallback: boolean;
}

export interface StudioScriptSection {
  key: string;
  label: string;
  text: string;
}

export interface StudioVideoCue {
  sentence: string;
  visual: string;
}

export interface StudioScriptBlock {
  durationSec: 15 | 30 | 60;
  titleAr: string;
  titleEn: string;
  sections: StudioScriptSection[];
  voiceover: string;
  wordCount: number;
  readingSeconds: number;
  altHooks: string[];
  videoCues: StudioVideoCue[];
}

export interface AdStudioOutput {
  productName: string;
  priceText: string;
  targetCountry: string;
  countryNameAr: string;
  dialectKey: string;
  dialectLabelAr: string;
  keyBenefit: string;
  targetAudience: AdStudioAudience;
  scripts: {
    s15: StudioScriptBlock;
    s30: StudioScriptBlock;
    s60: StudioScriptBlock;
  };
  providerUsed: string;
}

export interface AdStudioCountryOption {
  code: string;
  flag: string;
  nameAr: string;
  nameEn: string;
  currencyAr: string;
  currencyCode: string;
  region: GlobalRegionId;
  dialectKey: string;
  dialectLabelAr: string;
}

export interface AdStudioDialectOption {
  key: string;
  labelAr: string;
  labelEn: string;
  isForeign: boolean;
  languageNameEn: string;
}

export const AD_STUDIO_DIALECT_OPTIONS: readonly AdStudioDialectOption[] = [
  { key: 'egyptian', labelAr: 'مصري', labelEn: 'Egyptian', isForeign: false, languageNameEn: 'Egyptian Arabic' },
  { key: 'saudi', labelAr: 'سعودي', labelEn: 'Saudi', isForeign: false, languageNameEn: 'Saudi Arabic' },
  { key: 'gulf', labelAr: 'خليجي', labelEn: 'Gulf', isForeign: false, languageNameEn: 'Gulf Arabic' },
  { key: 'moroccan', labelAr: 'مغربي', labelEn: 'Moroccan', isForeign: false, languageNameEn: 'Moroccan Darija' },
  { key: 'algerian', labelAr: 'جزائري', labelEn: 'Algerian', isForeign: false, languageNameEn: 'Algerian Darija' },
  { key: 'tunisian', labelAr: 'تونسي', labelEn: 'Tunisian', isForeign: false, languageNameEn: 'Tunisian Darija' },
  { key: 'levantine', labelAr: 'شامي', labelEn: 'Levantine', isForeign: false, languageNameEn: 'Levantine Arabic' },
  { key: 'iraqi', labelAr: 'عراقي', labelEn: 'Iraqi', isForeign: false, languageNameEn: 'Iraqi Arabic' },
  { key: 'yemeni', labelAr: 'يمني', labelEn: 'Yemeni', isForeign: false, languageNameEn: 'Yemeni Arabic' },
  { key: 'en_us', labelAr: 'English (US)', labelEn: 'English (US)', isForeign: true, languageNameEn: 'American English (US)' },
  { key: 'en_gb', labelAr: 'English (UK)', labelEn: 'English (UK)', isForeign: true, languageNameEn: 'British English (UK)' },
  { key: 'fr', labelAr: 'French - فرنسي', labelEn: 'French', isForeign: true, languageNameEn: 'French' },
  { key: 'es', labelAr: 'Spanish - إسباني', labelEn: 'Spanish', isForeign: true, languageNameEn: 'Spanish' },
  { key: 'de', labelAr: 'German - ألماني', labelEn: 'German', isForeign: true, languageNameEn: 'German' },
  { key: 'tr', labelAr: 'Turkish - تركي', labelEn: 'Turkish', isForeign: true, languageNameEn: 'Turkish' },
  { key: 'pt', labelAr: 'Portuguese - برتغالي', labelEn: 'Portuguese', isForeign: true, languageNameEn: 'Portuguese' },
  { key: 'it', labelAr: 'Italian - إيطالي', labelEn: 'Italian', isForeign: true, languageNameEn: 'Italian' },
] as const;

const FOREIGN_DIALECT_KEYS = new Set(['en_us', 'en_gb', 'fr', 'es', 'de', 'tr', 'pt', 'it']);

const DIALECT_OVERRIDE_CONFIG: Record<string, Omit<DialectCountryConfig, 'currencyAr'>> = {
  egyptian: {
    dialectKey: 'egyptian',
    dialectLabelAr: 'مصري',
    dialectAdjectiveAr: 'اللهجة المصرية العامية',
    vocabularyMarkers: ['دلوقتي', 'عشان', 'كده', 'بجد', 'يا سيدي', 'لحد باب البيت', 'أصلي'],
    guidancePrompt: 'استخدم اللهجة المصرية العامية التسويقية الصميمة (مثل: دلوقتي، عشان، بجد، تحفة، لحد باب البيت، الدفع عند الاستلام، مش هتندم).',
  },
  saudi: {
    dialectKey: 'saudi',
    dialectLabelAr: 'سعودي',
    dialectAdjectiveAr: 'اللهجة السعودية',
    vocabularyMarkers: ['وش رايك', 'يا طويل العمر', 'الحين', 'أبشر', 'مره', 'فخامة', 'لباب بيتك'],
    guidancePrompt: 'استخدم اللهجة السعودية البيضاء/النجدية التسويقية المقنعة (مثل: وش رايك، الحين، مرة رهيب، يوصلك لباب بيتك، الدفع عند الاستلام).',
  },
  gulf: {
    dialectKey: 'gulf',
    dialectLabelAr: 'خليجي',
    dialectAdjectiveAr: 'اللهجة الخليجية',
    vocabularyMarkers: ['يا هلا', 'وايد', 'الحين', 'زين', 'فخامة', 'خوش', 'الدفع عند الاستلام'],
    guidancePrompt: 'استخدم اللهجة الخليجية الراقية والقريبة من المتسوق الخليجي (مثل: وايد حلو، الحين، يستاهل، توصيل سريع لباب البيت، الدفع عند الاستلام).',
  },
  moroccan: {
    dialectKey: 'moroccan',
    dialectLabelAr: 'مغربي',
    dialectAdjectiveAr: 'الدارجة المغربية',
    vocabularyMarkers: ['خويا', 'أختي', 'دابا', 'زوين بزاف', 'فابور', 'حتى للدار'],
    guidancePrompt: 'استخدم الدارجة المغربية الواضحة لإعلانات الدفع عند الاستلام (مثل: خويا/أختي، دابا، زوين بزاف، كاليتي واعرة، التوصيل حتى لباب الدار).',
  },
  algerian: {
    dialectKey: 'algerian',
    dialectLabelAr: 'جزائري',
    dialectAdjectiveAr: 'الدارجة الجزائرية',
    vocabularyMarkers: ['خويا', 'خاوتي', 'درك', 'هايل بزاف', 'التوصيل لباب الدار'],
    guidancePrompt: 'استخدم الدارجة الجزائرية المفهومة في التجارة الإلكترونية (مثل: خويا/أختي، درك، هايل بزاف، كاليتي شابة، توصيل لباب الدار).',
  },
  tunisian: {
    dialectKey: 'tunisian',
    dialectLabelAr: 'تونسي',
    dialectAdjectiveAr: 'الدارجة التونسية',
    vocabularyMarkers: ['توا', 'مزيان برشا', 'طيارة', 'الخلاص عند التوصيل'],
    guidancePrompt: 'استخدم الدارجة التونسية السلسة (مثل: توا، مزيان برشا، حاجة طيارة، الخلاص عند التوصيل لباب الدار).',
  },
  levantine: {
    dialectKey: 'levantine',
    dialectLabelAr: 'شامي',
    dialectAdjectiveAr: 'اللهجة الشامية',
    vocabularyMarkers: ['كيفكم', 'هلق', 'هسا', 'كتير حلو', 'إشي مرتب', 'الدفع عند الاستلام'],
    guidancePrompt: 'استخدم اللهجة الشامية القريبة والواضحة (مثل: كيفكم، هلق، كتير مرتب وعملي، التوصيل لعندك والدفع عند الاستلام).',
  },
  iraqi: {
    dialectKey: 'iraqi',
    dialectLabelAr: 'عراقي',
    dialectAdjectiveAr: 'اللهجة العراقية',
    vocabularyMarkers: ['شلونكم', 'هسة', 'كلش حلو', 'يخبل', 'الدفع عند الاستلام'],
    guidancePrompt: 'استخدم اللهجة العراقية التسويقية القريبة (مثل: شلونكم، هسة، كلش عملي ويخبل، توصيل لكل المحافظات والدفع عند الاستلام).',
  },
  yemeni: {
    dialectKey: 'yemeni',
    dialectLabelAr: 'يمني',
    dialectAdjectiveAr: 'اللهجة اليمنية',
    vocabularyMarkers: ['حياكم', 'ذلحين', 'حالي', 'جودة عالية', 'الدفع عند الاستلام'],
    guidancePrompt: 'استخدم اللهجة اليمنية الودودة والمفهومة (مثل: حياكم، ذلحين، جودة ممتازة، التوصيل لباب بيتك والدفع عند الاستلام).',
  },
  en_us: {
    dialectKey: 'en_us',
    dialectLabelAr: 'English (US)',
    dialectAdjectiveAr: 'American English (US)',
    vocabularyMarkers: ['right now', 'game-changer', 'fast shipping', 'money-back guarantee', 'limited offer'],
    guidancePrompt: 'Write EVERYTHING (all sections, hooks, voiceover, and visual cues) STRICTLY in natural, high-converting American English (US) tailored for TikTok/Reels/Meta UGC ads.',
  },
  en_gb: {
    dialectKey: 'en_gb',
    dialectLabelAr: 'English (UK)',
    dialectAdjectiveAr: 'British English (UK)',
    vocabularyMarkers: ['brilliant', 'straight to your door', 'UK delivery', 'limited stock', 'proper quality'],
    guidancePrompt: 'Write EVERYTHING (all sections, hooks, voiceover, and visual cues) STRICTLY in natural, high-converting British English (UK) tailored for TikTok/Reels/Meta UGC ads.',
  },
  fr: {
    dialectKey: 'fr',
    dialectLabelAr: 'French - فرنسي',
    dialectAdjectiveAr: 'French (Français)',
    vocabularyMarkers: ['incroyable', 'livraison rapide', 'offre limitée', 'qualité premium', 'commandez maintenant'],
    guidancePrompt: 'Écrivez TOUT le contenu (sections, hooks, voix off et indications visuelles) STRICTEMENT en français naturel et persuasif adapté aux publicités UGC TikTok/Reels/Meta.',
  },
  es: {
    dialectKey: 'es',
    dialectLabelAr: 'Spanish - إسباني',
    dialectAdjectiveAr: 'Spanish (Español)',
    vocabularyMarkers: ['ahora mismo', 'envío rápido', 'oferta limitada', 'calidad increíble', 'pide el tuyo'],
    guidancePrompt: 'Escribe TODO el contenido (secciones, hooks, voz en off e indicaciones visuales) ESTRICTAMENTE en español natural y persuasivo para anuncios UGC en TikTok/Reels/Meta.',
  },
  de: {
    dialectKey: 'de',
    dialectLabelAr: 'German - ألماني',
    dialectAdjectiveAr: 'German (Deutsch)',
    vocabularyMarkers: ['jetzt entdecken', 'schneller Versand', 'limitiertes Angebot', 'Top-Qualität', 'sofort bestellen'],
    guidancePrompt: 'Schreibe ALLES (Abschnitte, Hooks, Voiceover und visuelle Hinweise) STRIKT auf natürlichem, verkaufsstarkem Deutsch für TikTok/Reels/Meta UGC-Anzeigen.',
  },
  tr: {
    dialectKey: 'tr',
    dialectLabelAr: 'Turkish - تركي',
    dialectAdjectiveAr: 'Turkish (Türkçe)',
    vocabularyMarkers: ['hemen keşfet', 'hızlı kargo', 'sınırlı stok', 'yüksek kalite', 'şimdi sipariş ver'],
    guidancePrompt: 'TÜM içeriği (bölümler, hooklar, seslendirme ve görsel öneriler) KESİNLİKLE doğal ve yüksek dönüşümlü Türkçe olarak TikTok/Reels/Meta UGC reklamları için yaz.',
  },
  pt: {
    dialectKey: 'pt',
    dialectLabelAr: 'Portuguese - برتغالي',
    dialectAdjectiveAr: 'Portuguese (Português)',
    vocabularyMarkers: ['agora mesmo', 'entrega rápida', 'oferta limitada', 'qualidade incrível', 'peça já'],
    guidancePrompt: 'Escreva TODO o conteúdo (seções, hooks, locução e sugestões visuais) ESTRITAMENTE em português natural e persuasivo para anúncios UGC no TikTok/Reels/Meta.',
  },
  it: {
    dialectKey: 'it',
    dialectLabelAr: 'Italian - إيطالي',
    dialectAdjectiveAr: 'Italian (Italiano)',
    vocabularyMarkers: ['subito', 'spedizione veloce', 'offerta limitata', 'qualità top', 'ordina ora'],
    guidancePrompt: 'Scrivi TUTTO il contenuto (sezioni, hook, voce fuori campo e suggerimenti visivi) STRICTAMENTE in italiano naturale e persuasivo per inserzioni UGC su TikTok/Reels/Meta.',
  },
};

const GLOBAL_CURRENCY_DISPLAY: Record<string, string> = {
  EUR: 'يورو €',
  USD: 'دولار $',
  GBP: 'باوند £',
  TRY: 'ليرة تركية ₺',
  BRL: 'ريال برازيلي R$',
  CAD: 'دولار كندي CA$',
  AUD: 'دولار أسترالي A$',
  NZD: 'دولار نيوزيلندي NZ$',
  CHF: 'فرنك سويسري CHF',
  JPY: 'ين ياباني ¥',
  CNY: 'يوان صيني ¥',
  INR: 'روبية هندية ₹',
  MXN: 'بيزو مكسيكي MX$',
  SEK: 'كرونة سويدية kr',
  NOK: 'كرونة نرويجية kr',
  PLN: 'زلوتي بولندي zł',
};

const FRANCOPHONE_CODES = new Set([
  'FR', 'BE', 'LU', 'MC', 'CH', 'SN', 'CI', 'CM', 'CD', 'CG', 'GA', 'GN', 'ML', 'NE', 'BF', 'TG', 'BJ', 'TD', 'MG', 'BI', 'RW', 'HT', 'GF',
]);
const SPANISH_CODES = new Set([
  'ES', 'MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'GT', 'CU', 'BO', 'DO', 'HN', 'PY', 'SV', 'NI', 'CR', 'PA', 'UY', 'PR',
]);
const PORTUGUESE_CODES = new Set(['PT', 'BR', 'AO', 'MZ', 'CV', 'GW', 'ST', 'TL']);
const GERMAN_CODES = new Set(['DE', 'AT', 'LI']);
const ITALIAN_CODES = new Set(['IT', 'SM', 'VA']);
const TURKISH_CODES = new Set(['TR']);
const BRITISH_ENGLISH_CODES = new Set(['GB', 'IE', 'AU', 'NZ', 'ZA', 'SG', 'HK', 'MT', 'CY', 'IN', 'PK', 'NG', 'KE', 'GH']);

export function resolveCurrencyLabelAr(currencyCode: string): string {
  const upper = String(currencyCode || 'USD').trim().toUpperCase();
  return GLOBAL_CURRENCY_DISPLAY[upper] || upper;
}

export function inferDefaultDialectKeyForCountry(countryCode: string): string {
  const upper = String(countryCode || '').trim().toUpperCase();
  if (upper === 'EG' || upper === 'SD' || upper === 'LY') return 'egyptian';
  if (upper === 'SA') return 'saudi';
  if (['AE', 'KW', 'QA', 'BH', 'OM'].includes(upper)) return 'gulf';
  if (upper === 'MA' || upper === 'MR') return 'moroccan';
  if (upper === 'DZ') return 'algerian';
  if (upper === 'TN') return 'tunisian';
  if (['JO', 'LB', 'SY', 'PS'].includes(upper)) return 'levantine';
  if (upper === 'IQ') return 'iraqi';
  if (upper === 'YE') return 'yemeni';
  if (FRANCOPHONE_CODES.has(upper)) return 'fr';
  if (SPANISH_CODES.has(upper)) return 'es';
  if (PORTUGUESE_CODES.has(upper)) return 'pt';
  if (GERMAN_CODES.has(upper)) return 'de';
  if (ITALIAN_CODES.has(upper)) return 'it';
  if (TURKISH_CODES.has(upper)) return 'tr';
  if (BRITISH_ENGLISH_CODES.has(upper)) return 'en_gb';
  return 'en_us';
}

interface DialectCountryConfig {
  currencyAr: string;
  dialectKey: string;
  dialectLabelAr: string;
  dialectAdjectiveAr: string;
  vocabularyMarkers: string[];
  guidancePrompt: string;
}

const COUNTRY_DIALECT_CONFIG: Record<string, DialectCountryConfig> = {
  EG: {
    currencyAr: 'جنيه',
    dialectKey: 'egyptian',
    dialectLabelAr: 'مصرية',
    dialectAdjectiveAr: 'اللهجة المصرية العامية',
    vocabularyMarkers: ['دلوقتي', 'عشان', 'كده', 'بجد', 'يا سيدي', 'لحد باب البيت', 'جنيه', 'أصلي'],
    guidancePrompt:
      'استخدم اللهجة المصرية العامية التسويقية الصميمة (مثل: دلوقتي، عشان، بجد، تحفة، لحد باب البيت، الدفع عند الاستلام، مش هتندم). ممنوع استخدام مفردات خليجية أو مغربية.',
  },
  SA: {
    currencyAr: 'ريال',
    dialectKey: 'saudi',
    dialectLabelAr: 'سعودية',
    dialectAdjectiveAr: 'اللهجة السعودية',
    vocabularyMarkers: ['وش رايك', 'يا طويل العمر', 'الحين', 'أبشر', 'مره', 'فخامة', 'ريال', 'لباب بيتك'],
    guidancePrompt:
      'استخدم اللهجة السعودية البيضاء/النجدية التسويقية المقنعة (مثل: وش رايك، الحين، مرة رهيب، يا طويل العمر، يوصلك لباب بيتك، الدفع عند الاستلام، لا يفوتك العرض). ممنوع استخدام اللهجة المصرية أو المغربية.',
  },
  AE: {
    currencyAr: 'درهم',
    dialectKey: 'emirati',
    dialectLabelAr: 'إماراتية',
    dialectAdjectiveAr: 'اللهجة الإماراتية',
    vocabularyMarkers: ['يا هلا', 'وايد', 'الحين', 'زين', 'فخامة', 'درهم', 'الدفع عند الاستلام', 'توصيل سريع'],
    guidancePrompt:
      'استخدم اللهجة الإماراتية الراقية والقريبة من المتسوق في دبي وأبوظبي (مثل: وايد حلو، الحين، يستاهل، ما يتفوت، توصيل سريع لباب البيت، الدفع عند الاستلام). ممنوع استخدام مفردات مصرية أو مغربية.',
  },
  KW: {
    currencyAr: 'دينار',
    dialectKey: 'kuwaiti',
    dialectLabelAr: 'كويتية',
    dialectAdjectiveAr: 'اللهجة الكويتية',
    vocabularyMarkers: ['شلونكم', 'وايد', 'الحين', 'صج', 'خوش', 'دينار', 'الدفع عند الاستلام', 'حياكم'],
    guidancePrompt:
      'استخدم اللهجة الكويتية التسويقية الجذابة (مثل: شلونكم، صج عجيب، وايد عملي، خوش عرض، الحين، توصيل نفس اليوم، الدفع عند الاستلام). ممنوع استخدام اللهجة المصرية أو المغربية.',
  },
  QA: {
    currencyAr: 'ريال',
    dialectKey: 'qatari',
    dialectLabelAr: 'قطرية',
    dialectAdjectiveAr: 'اللهجة القطرية',
    vocabularyMarkers: ['حياكم', 'الحين', 'وايد', 'خوش', 'ريال', 'توصيل سريع', 'عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة القطرية الخليجية الأصيلة والمقنعة (مثل: حياكم، الحين، وايد ممتاز، خوش اختيار، الدفع عند الاستلام).',
  },
  BH: {
    currencyAr: 'دينار',
    dialectKey: 'bahraini',
    dialectLabelAr: 'بحرينية',
    dialectAdjectiveAr: 'اللهجة البحرينية',
    vocabularyMarkers: ['شلونكم', 'واجد', 'الحين', 'صدق', 'دينار', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة البحرينية القريبة والواضحة (مثل: شلونكم، واجد حلو، صدق عملي، الحين، الدفع عند الاستلام).',
  },
  OM: {
    currencyAr: 'ريال',
    dialectKey: 'omani',
    dialectLabelAr: 'عمانية',
    dialectAdjectiveAr: 'اللهجة العمانية',
    vocabularyMarkers: ['حياكم الله', 'واجد', 'الحين', 'زين', 'ريال', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة العمانية المهذبة والواضحة للمتسوق العماني (مثل: حياكم الله، واجد عملي، الحين، الدفع عند الاستلام).',
  },
  JO: {
    currencyAr: 'دينار',
    dialectKey: 'jordanian',
    dialectLabelAr: 'أردنية',
    dialectAdjectiveAr: 'اللهجة الأردنية',
    vocabularyMarkers: ['كيفكم', 'هسا', 'إشي مرتب', 'عن جد', 'دينار', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة الأردنية التسويقية العملية (مثل: كيفكم، هسا، إشي مرتب وفخم، عن جد يستاهل، التوصيل لعندك والدفع عند الاستلام).',
  },
  MA: {
    currencyAr: 'درهم',
    dialectKey: 'moroccan',
    dialectLabelAr: 'مغربية',
    dialectAdjectiveAr: 'الدارجة المغربية',
    vocabularyMarkers: ['خويا', 'أختي', 'دابا', 'زوين بزاف', 'فابور', 'درهم', 'حتى للدار'],
    guidancePrompt:
      'استخدم الدارجة المغربية الواضحة لإعلانات الدفع عند الاستلام (مثل: خويا/أختي، دابا، زوين بزاف، كاليتي واعرة، التوصيل فابور حتى لباب الدار، تخلص حتى تشدها في يديك). ممنوع اللهجة المصرية أو الخليجية.',
  },
  DZ: {
    currencyAr: 'دينار',
    dialectKey: 'algerian',
    dialectLabelAr: 'جزائرية',
    dialectAdjectiveAr: 'الدارجة الجزائرية',
    vocabularyMarkers: ['خويا', 'خاوتي', 'درك', 'هايل بزاف', 'دينار', 'التوصيل لباب الدار'],
    guidancePrompt:
      'استخدم الدارجة الجزائرية المفهومة في التجارة الإلكترونية (مثل: خويا/أختي، درك، هايل بزاف، كاليتي شابة، توصيل لباب الدار والدفع عند الاستلام).',
  },
  TN: {
    currencyAr: 'دينار',
    dialectKey: 'tunisian',
    dialectLabelAr: 'تونسية',
    dialectAdjectiveAr: 'الدارجة التونسية',
    vocabularyMarkers: ['توا', 'مزيان برشا', 'طيارة', 'دينار', 'الخلاص عند التوصيل'],
    guidancePrompt:
      'استخدم الدارجة التونسية السلسة (مثل: توا، مزيان برشا، حاجة طيارة، الخلاص عند التوصيل لباب الدار).',
  },
  IQ: {
    currencyAr: 'دينار',
    dialectKey: 'iraqi',
    dialectLabelAr: 'عراقية',
    dialectAdjectiveAr: 'اللهجة العراقية',
    vocabularyMarkers: ['شلونكم', 'هسة', 'كلش حلو', 'يخبل', 'دينار', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة العراقية التسويقية القريبة (مثل: شلونكم، هسة، كلش عملي ويخبل، توصيل لكل المحافظات والدفع عند الاستلام).',
  },
  YE: {
    currencyAr: 'ريال',
    dialectKey: 'yemeni',
    dialectLabelAr: 'يمنية',
    dialectAdjectiveAr: 'اللهجة اليمنية',
    vocabularyMarkers: ['حياكم', 'ذلحين', 'حالي', 'جودة عالية', 'ريال', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة اليمنية الودودة والمفهومة (مثل: حياكم، ذلحين، جودة ممتازة، التوصيل لباب بيتك والدفع عند الاستلام).',
  },
  LB: {
    currencyAr: 'دولار',
    dialectKey: 'lebanese',
    dialectLabelAr: 'لبنانية',
    dialectAdjectiveAr: 'اللهجة اللبنانية',
    vocabularyMarkers: ['كيفكن', 'هلق', 'كتير حلو', 'مرتب', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة اللبنانية الجذابة والأنيقة (مثل: كيفكن، هلق، كتير عملي ومرتب، التوصيل لعندكن والدفع عند الاستلام).',
  },
  SY: {
    currencyAr: 'ليرة',
    dialectKey: 'syrian',
    dialectLabelAr: 'سورية',
    dialectAdjectiveAr: 'اللهجة السورية',
    vocabularyMarkers: ['كيفكن', 'هلق', 'كتير حلو', 'ظريف', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة السورية الشامية اللطيفة والواضحة (مثل: كيفكن، هلق، كتير مرتب وعملي، الدفع عند الاستلام).',
  },
  PS: {
    currencyAr: 'شيكل',
    dialectKey: 'palestinian',
    dialectLabelAr: 'فلسطينية',
    dialectAdjectiveAr: 'اللهجة الفلسطينية',
    vocabularyMarkers: ['يسعد أوقاتكم', 'هلقيت', 'إشي فخم', 'توصيل لباب البيت', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة الفلسطينية الواضحة والقريبة (مثل: يسعد أوقاتكم، هلقيت، إشي فخم وعملي، التوصيل لباب البيت والدفع عند الاستلام).',
  },
  SD: {
    currencyAr: 'جنيه',
    dialectKey: 'sudanese',
    dialectLabelAr: 'سودانية',
    dialectAdjectiveAr: 'اللهجة السودانية',
    vocabularyMarkers: ['حبابكم', 'هسي', 'سمح شديد', 'جنيه', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة السودانية الدافئة والمفهومة (مثل: حبابكم، هسي، سمح شديد وعملي، التوصيل لباب البيت والدفع عند الاستلام).',
  },
  LY: {
    currencyAr: 'دينار',
    dialectKey: 'libyan',
    dialectLabelAr: 'ليبية',
    dialectAdjectiveAr: 'اللهجة الليبية',
    vocabularyMarkers: ['أهلاً بيكم', 'توا', 'سمح واجد', 'دينار', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة الليبية الواضحة (مثل: أهلاً بيكم، توا، سمح واجد، التوصيل لباب الحوش والدفع عند الاستلام).',
  },
  MR: {
    currencyAr: 'أوقية',
    dialectKey: 'mauritanian',
    dialectLabelAr: 'موريتانية',
    dialectAdjectiveAr: 'اللهجة الحسانية الموريتانية',
    vocabularyMarkers: ['مرحبتي', 'ذرك', 'زين ياسر', 'أوقية', 'الدفع عند الاستلام'],
    guidancePrompt:
      'استخدم اللهجة الحسانية الموريتانية المبسطة والمفهومة (مثل: مرحبتي بيكم، ذرك، زين ياسر وعملي، الدفع عند الاستلام).',
  },
};

const FUSHA_FALLBACK: DialectCountryConfig = {
  currencyAr: 'دولار',
  dialectKey: 'fusha_simple',
  dialectLabelAr: 'فصحى مبسطة',
  dialectAdjectiveAr: 'العربية الفصحى المبسطة',
  vocabularyMarkers: ['الآن', 'جودة عالية', 'مباشرة إلى باب منزلك', 'الدفع عند الاستلام'],
  guidancePrompt:
    'استخدم اللغة العربية الفصحى المبسطة والحديثة الواضحة والجاذبة لإعلانات التجارة الإلكترونية والدفع عند الاستلام.',
};

const COUNTRY_NAME_TO_CODE: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const c of ARAB_COUNTRIES) {
    map[c.code.toUpperCase()] = c.code;
    map[c.nameAr.trim()] = c.code;
    map[c.nameEn.trim().toLowerCase()] = c.code;
  }
  map['مصر'] = 'EG';
  map['السعودية'] = 'SA';
  map['الإمارات'] = 'AE';
  map['الامارات'] = 'AE';
  map['الكويت'] = 'KW';
  map['قطر'] = 'QA';
  map['البحرين'] = 'BH';
  map['عمان'] = 'OM';
  map['عُمان'] = 'OM';
  map['الأردن'] = 'JO';
  map['الاردن'] = 'JO';
  map['المغرب'] = 'MA';
  map['الجزائر'] = 'DZ';
  map['تونس'] = 'TN';
  map['العراق'] = 'IQ';
  map['اليمن'] = 'YE';
  map['لبنان'] = 'LB';
  map['سوريا'] = 'SY';
  map['فلسطين'] = 'PS';
  map['السودان'] = 'SD';
  map['ليبيا'] = 'LY';
  map['موريتانيا'] = 'MR';
  return map;
})();

export function getAdStudioCountryOptions(): AdStudioCountryOption[] {
  return GLOBAL_COUNTRIES.map((c) => {
    const arabCfg = COUNTRY_DIALECT_CONFIG[c.code];
    const defaultDialectKey = inferDefaultDialectKeyForCountry(c.code);
    const overrideCfg = DIALECT_OVERRIDE_CONFIG[defaultDialectKey];
    return {
      code: c.code,
      flag: c.flag,
      nameAr: c.nameAr,
      nameEn: c.nameEn,
      currencyAr: arabCfg?.currencyAr || resolveCurrencyLabelAr(c.currency),
      currencyCode: c.currency,
      region: c.region,
      dialectKey: arabCfg?.dialectKey || defaultDialectKey,
      dialectLabelAr: arabCfg?.dialectLabelAr || overrideCfg?.dialectLabelAr || 'English (US)',
    };
  });
}

export function resolveCountryDialectSpec(
  countryInput: string,
  dialectOverride?: string
): CountryDialectSpec {
  const trimmed = String(countryInput || '').trim();
  const upperTrim = trimmed.toUpperCase();
  const mappedCode =
    COUNTRY_NAME_TO_CODE[upperTrim] ||
    COUNTRY_NAME_TO_CODE[trimmed] ||
    COUNTRY_NAME_TO_CODE[trimmed.toLowerCase()] ||
    (GLOBAL_COUNTRIES.some((c) => c.code === upperTrim) ? upperTrim : upperTrim);

  const arabCountry = ARAB_COUNTRIES.find((c) => c.code === mappedCode);
  const globalCountry = GLOBAL_COUNTRIES.find(
    (c) =>
      c.code === mappedCode ||
      c.nameAr === trimmed ||
      c.nameEn.toLowerCase() === trimmed.toLowerCase()
  );
  const effectiveCode = globalCountry?.code || arabCountry?.code || mappedCode;
  const resolvedGlobal = globalCountry || (effectiveCode ? getGlobalCountry(effectiveCode) : null);
  const arabDialectCfg = COUNTRY_DIALECT_CONFIG[effectiveCode];
  const cleanOverride = String(dialectOverride || '').trim().toLowerCase();
  const overrideCfg = cleanOverride ? DIALECT_OVERRIDE_CONFIG[cleanOverride] : undefined;

  const COUNTRY_CURRENCY_OVERRIDE: Record<string, string> = {
    GB: 'GBP',
    UK: 'GBP',
    TR: 'TRY',
    BR: 'BRL',
    CA: 'CAD',
    AU: 'AUD',
    NZ: 'NZD',
    CH: 'CHF',
    JP: 'JPY',
    CN: 'CNY',
    IN: 'INR',
    MX: 'MXN',
    SE: 'SEK',
    NO: 'NOK',
    PL: 'PLN',
  };
  const currencyCode =
    COUNTRY_CURRENCY_OVERRIDE[effectiveCode] ||
    arabCountry?.currency ||
    resolvedGlobal?.currency ||
    'USD';
  const currencyAr = arabDialectCfg?.currencyAr || resolveCurrencyLabelAr(currencyCode);

  if (globalCountry || arabCountry) {
    const baseKey = arabDialectCfg?.dialectKey || inferDefaultDialectKeyForCountry(effectiveCode);
    const chosenCfg =
      overrideCfg ||
      arabDialectCfg ||
      DIALECT_OVERRIDE_CONFIG[baseKey] ||
      DIALECT_OVERRIDE_CONFIG.en_us;

    return {
      countryCode: effectiveCode,
      countryNameAr: arabCountry?.nameAr || resolvedGlobal?.nameAr || effectiveCode,
      countryNameEn: arabCountry?.nameEn || resolvedGlobal?.nameEn || effectiveCode,
      flag: arabCountry?.flag || resolvedGlobal?.flag || '🌍',
      currencyAr,
      currencyCode,
      dialectKey: chosenCfg.dialectKey,
      dialectLabelAr: chosenCfg.dialectLabelAr,
      dialectAdjectiveAr: chosenCfg.dialectAdjectiveAr,
      vocabularyMarkers: chosenCfg.vocabularyMarkers,
      guidancePrompt: chosenCfg.guidancePrompt,
      isFushaFallback: !arabDialectCfg && !FOREIGN_DIALECT_KEYS.has(chosenCfg.dialectKey),
    };
  }

  const fallbackCfg = overrideCfg || FUSHA_FALLBACK;
  return {
    countryCode: 'OTHER',
    countryNameAr: trimmed && upperTrim !== 'OTHER' ? trimmed : 'السوق العالمي',
    countryNameEn: 'Global Market',
    flag: '🌍',
    currencyAr: resolveCurrencyLabelAr('USD'),
    currencyCode: 'USD',
    dialectKey: fallbackCfg.dialectKey,
    dialectLabelAr: fallbackCfg.dialectLabelAr,
    dialectAdjectiveAr: fallbackCfg.dialectAdjectiveAr,
    vocabularyMarkers: fallbackCfg.vocabularyMarkers,
    guidancePrompt: fallbackCfg.guidancePrompt,
    isFushaFallback: !overrideCfg,
  };
}

export function roundStudioCredits(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

export function formatCreditsDecimal(value: number): string {
  const rounded = roundStudioCredits(value);
  return rounded.toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
    useGrouping: false,
  });
}

export function computeBalanceAfterStudio(currentCredits: number): number {
  return roundStudioCredits(Math.max(0, roundStudioCredits(currentCredits) - AD_STUDIO_CREDIT_COST));
}

export function formatStudioPreCostBanner(currentCredits: number, unlimited = false): string {
  if (unlimited) {
    return 'هذه التوليدة مجانية لحسابك (رصيد غير محدود ∞)';
  }
  const current = roundStudioCredits(currentCredits);
  const after = computeBalanceAfterStudio(current);
  return `هذه التوليدة هتكلف ${AD_STUDIO_CREDIT_COST} كريديت - رصيدك الحالي ${formatCreditsDecimal(current)} - رصيدك بعد التوليد ${formatCreditsDecimal(after)}`;
}

export function formatStudioPostDeductionBanner(newBalance: number, unlimited = false): string {
  if (unlimited) {
    return 'تم توليد 3 سكربتات بنجاح (رصيد غير محدود ∞)';
  }
  return `تم خصم ${AD_STUDIO_CREDIT_COST} كريديت - رصيدك الجديد ${formatCreditsDecimal(newBalance)}`;
}

export function formatStudioDialectHeader(dialectLabelAr: string): string {
  return `اللهجة المستخدمة: ${dialectLabelAr} (على حسب الدولة المستهدفة)`;
}

export function formatStudioCreditLogMessage(productName: string, countryNameAr: string): string {
  const cleanProduct = productName.trim() || 'منتج';
  const cleanCountry = countryNameAr.trim() || 'السوق العربي';
  return `استوديو - ${cleanProduct} - ${cleanCountry} - خصم ${AD_STUDIO_CREDIT_COST} كريديت`;
}

export function resolveEffectivePriceText(rawPrice: string, spec: CountryDialectSpec): string {
  const trimmed = String(rawPrice || '').trim();
  if (!trimmed) {
    return `السعر حسب العرض (${spec.currencyAr})`;
  }
  // If user entered only digits (e.g. "300"), attach the country currency cleanly
  if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) {
    return `${trimmed} ${spec.currencyAr}`;
  }
  return trimmed;
}

export function countScriptWords(text: string): number {
  const cleaned = String(text || '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function sanitizeScriptLanguageText(text: string): string {
  let out = String(text || '');
  if (!out) return '';
  // Fix specific French phrasing glitch ("En enfin" -> "Enfin")
  out = out.replace(/\bEn\s+enfin\b/gi, (match) => (match[0] === 'E' ? 'Enfin' : 'enfin'));
  // Remove accidental consecutive duplicate words across Latin & Arabic scripts (e.g. "the the", "le le", "enfin enfin", "من من")
  out = out.replace(/\b([\p{L}]{2,})\s+\1\b/giu, '$1');
  // Normalize stray repeated spaces
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

export function estimateReadingSeconds(wordCount: number, durationSec: 15 | 30 | 60): number {
  if (wordCount <= 0) return 0;
  // ~2.35 words/sec matches exact UGC ad pacing: 35 words ≈ 15s, 70 words ≈ 30s, 140 words ≈ 60s
  const estimated = Math.round(wordCount / 2.35);
  return Math.min(durationSec, Math.max(1, estimated));
}

export function buildAdStudioPrompts(params: {
  productName: string;
  priceText: string;
  targetCountry: string;
  dialectOverride?: string;
  keyBenefit?: string;
  targetAudience?: AdStudioAudience;
}): {
  spec: CountryDialectSpec;
  effectivePrice: string;
  systemPrompt: string;
  userPrompt: string;
} {
  const spec = resolveCountryDialectSpec(params.targetCountry, params.dialectOverride);
  const productName = params.productName.trim();
  const effectivePrice = resolveEffectivePriceText(params.priceText, spec);
  const keyBenefit = (params.keyBenefit || '').trim();
  const audience = params.targetAudience || 'all';
  const isForeignLang = FOREIGN_DIALECT_KEYS.has(spec.dialectKey);
  const audienceLabel = isForeignLang
    ? audience === 'women'
      ? 'Women only'
      : audience === 'men'
        ? 'Men only'
        : 'General audience (men & women)'
    : audience === 'women'
      ? 'النساء فقط (خاطب المرأة بصيغة المؤنث المناسبة للدولة)'
      : audience === 'men'
        ? 'الرجال فقط (خاطب الرجل بصيغة المذكر المناسبة للدولة)'
        : 'الجمهور العام (نساء ورجال)';

  const systemPrompt = isForeignLang
    ? [
        `You are an elite short-form e-commerce video ad scriptwriter & director specializing in ${spec.countryNameEn} (${spec.currencyCode}).`,
        `CRITICAL: Write ALL ad copy, sections, hooks, voiceover scripts, and visual cues STRICTLY in ${spec.dialectAdjectiveAr}. Do NOT write in Arabic.`,
        spec.guidancePrompt,
        `Market vocabulary cues: ${spec.vocabularyMarkers.join(', ')}.`,
        `Return 100% valid JSON ONLY with no markdown fences or extra text.`,
      ].join('\n')
    : [
        `أنت مخرج ومؤلف إعلانات فيديو قصيرة محترف متخصص في التجارة الإلكترونية والدفع عند الاستلام (COD) في ${spec.countryNameAr}.`,
        `يجب كتابة جميع النصوص والهوكات والتعليق الصوتي حصرياً بـ ${spec.dialectAdjectiveAr} (${spec.dialectLabelAr}).`,
        spec.guidancePrompt,
        `مفردات وأسلوب مميز للدولة المستهدفة: ${spec.vocabularyMarkers.join('، ')}.`,
        `أعد المخرجات بصيغة JSON صالحة 100% فقط بدون أي نص خارج JSON أو تعليقات إضافية.`,
      ].join('\n');

  const userPrompt = isForeignLang
    ? `Create 3 complete, distinct video ad scripts (15s, 30s, 60s) STRICTLY in ${spec.dialectAdjectiveAr} for this product:
- Product / Idea: "${productName}"
- Exact Price & Currency (must appear verbatim in every script & voiceover): "${effectivePrice}"
- Target Market: ${spec.countryNameEn}
- Mandatory Language: ${spec.dialectAdjectiveAr} (NO Arabic words!)
- Key Benefit: ${keyBenefit || `Main practical benefits of "${productName}"`}
- Target Audience: ${audienceLabel}

Strict Rules:
1. Every sentence must talk specifically about "${productName}".
2. Write ALL text strictly in ${spec.dialectAdjectiveAr} from start to finish. NEVER repeat words back-to-back or write awkward phrases like "En enfin" (write "Enfin").
3. Mention "${effectivePrice}" verbatim in every script and voiceover.
4. EXACT voiceover word counts (strictly enforced):
   - s15 voiceover: STRICTLY 30-35 words (must fit within 15 seconds)
   - s30 voiceover: STRICTLY 60-70 words (must fit within 30 seconds)
   - s60 voiceover: STRICTLY 130-140 words (must fit within 60 seconds)
5. Return JSON strictly matching the schema {"s15":{"sections":{"hook","showcase","price","cta"},"voiceover","altHooks":[3],"videoCues":[{"sentence","visual"}]},"s30":{"sections":{"hook","problem","solution","offer","proof","price","cta"},"voiceover","altHooks":[3],"videoCues":[...]},"s60":{"sections":{"hook","story","problem","solution","features","offer","proof","price","cta"},"voiceover","altHooks":[3],"videoCues":[...]}}.`
    : `أنشئ 3 سكربتات فيديو إعلانية كاملة ومخصصة لهذا المنتج تحديداً:
- المنتج أو الفكرة: "${productName}"
- السعر والعملة الدقيقة (يجب ذكرها نصياً داخل كل سكربت بدون تغيير): "${effectivePrice}"
- الدولة المستهدفة: ${spec.countryNameAr}
- اللهجة الإلزامية: ${spec.dialectLabelAr} (${spec.dialectAdjectiveAr})
- الميزة الأساسية: ${keyBenefit || `أبرز المميزات الواقعية والعملية لمنتج "${productName}"`}
- الجمهور المستهدف: ${audienceLabel}

شروط صارمة:
1. كل جملة في السكربتات الثلاثة يجب أن تتكلم عن "${productName}" نفسه ومشاكله واستخدامه الفعلي (لا تكتب قالباً عاماً يصلح لأي منتج).
2. التزم بـ ${spec.dialectLabelAr} فقط من أول كلمة لآخر كلمة.
3. اذكر السعر "${effectivePrice}" بوضوح داخل كل سكربت وداخل نص التعليق الصوتي (voiceover).
4. أعد JSON مطابق تماماً لهذا الهيكل:
{
  "s15": {
    "sections": {
      "hook": "Hook خطير في أول ثانيتين يوقف السكرول عن ${productName}",
      "showcase": "عرض سريع وذكي لمنتج ${productName} وميزته",
      "price": "ذكر السعر ${effectivePrice} بوضوح وجاذبية",
      "cta": "دعوة سريعة للطلب والدفع عند الاستلام"
    },
    "voiceover": "نص التعليق الصوتي المتصل للسكربت كامل (30-35 كلمة بالضبط) بـ ${spec.dialectLabelAr} ويحتوي على ${effectivePrice}",
    "altHooks": ["هوك بديل 1", "هوك بديل 2", "هوك بديل 3"],
    "videoCues": [
      {"sentence": "الجملة الأولى من التعليق الصوتي", "visual": "وصف اللقطة المصاحبة لها في الفيديو"},
      {"sentence": "الجملة الثانية", "visual": "وصف اللقطة المصاحبة"},
      {"sentence": "الجملة الثالثة", "visual": "وصف اللقطة المصاحبة"}
    ]
  },
  "s30": {
    "sections": {
      "hook": "Hook قوي يلفت انتباه الجمهور المستهدف",
      "problem": "المشكلة اليومية الحقيقية اللي بيحلها ${productName}",
      "solution": "كيف يحل ${productName} المشكلة فوراً",
      "offer": "تفاصيل العرض والميزة التنافسية",
      "proof": "إثبات اجتماعي أو تجربة حقيقية مقنعة",
      "price": "السعر ${effectivePrice} مع طمأنة الدفع عند الاستلام",
      "cta": "دعوة واضحة للطلب الآن"
    },
    "voiceover": "نص التعليق الصوتي المتصل الكامل لمدة 30 ثانية (60-70 كلمة بالضبط) بـ ${spec.dialectLabelAr} ويحتوي على ${effectivePrice}",
    "altHooks": ["هوك بديل 1", "هوك بديل 2", "هوك بديل 3"],
    "videoCues": [
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"},
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"},
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"},
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"}
    ]
  },
  "s60": {
    "sections": {
      "hook": "Hook قصصي أو صادم في أول ثانيتين",
      "story": "قصة واقعية قصيرة لمستخدم في ${spec.countryNameAr}",
      "problem": "المعاناة قبل استخدام ${productName}",
      "solution": "اكتشاف ${productName} وتجربته",
      "features": "شرح تفصيلي لـ 3 مميزات عملية في ${productName}",
      "offer": "العرض الحالي والتوصيل السريع",
      "proof": "نتيجة واضحة وتقييمات العملاء",
      "price": "ذكر السعر ${effectivePrice} مع الدفع عند الاستلام",
      "cta": "دعوة قوية للطلب قبل نفاذ الكمية"
    },
    "voiceover": "نص التعليق الصوتي المتصل الكامل لمدة 60 ثانية (130-140 كلمة بالضبط) بـ ${spec.dialectLabelAr} ويحتوي على ${effectivePrice}",
    "altHooks": ["هوك بديل 1", "هوك بديل 2", "هوك بديل 3"],
    "videoCues": [
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"},
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"},
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"},
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"},
      {"sentence": "جملة من التعليق الصوتي", "visual": "ما يظهر في الفيديو"}
    ]
  }
}`;

  return { spec, effectivePrice, systemPrompt, userPrompt };
}

function extractJsonObject(rawContent: string): Record<string, unknown> {
  const cleaned = String(rawContent || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  if (!cleaned) {
    throw new Error('EMPTY_AI_RESPONSE');
  }

  try {
    const direct = JSON.parse(cleaned) as unknown;
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>;
    }
  } catch {
    // extract substring below
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = cleaned.slice(firstBrace, lastBrace + 1);
    const parsed = JSON.parse(sliced) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  }

  throw new Error('INVALID_STUDIO_JSON');
}

function asNonEmptyString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function ensureVerbatimPrice(text: string, effectivePrice: string, spec: CountryDialectSpec): string {
  const clean = text.trim();
  if (!clean) return `السعر ${effectivePrice} مع الدفع عند الاستلام في ${spec.countryNameAr}.`;
  if (!effectivePrice || effectivePrice.startsWith('السعر حسب العرض')) return clean;
  if (clean.includes(effectivePrice)) return clean;

  // Check if numeric part exists without full suffix
  const numMatch = effectivePrice.match(/\d+(?:[.,]\d+)?/);
  if (numMatch && clean.includes(numMatch[0])) {
    return `${clean} (${effectivePrice})`;
  }
  return `${clean} — فقط بـ ${effectivePrice}`;
}

function normalizeAltHooks(raw: unknown, fallbackHook: string): string[] {
  const hooks: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const s = asNonEmptyString(item);
      if (s && !hooks.includes(s)) hooks.push(s);
      if (hooks.length >= 3) break;
    }
  }
  const suffixes = [
    fallbackHook || 'شوف النتيجة بنفسك قبل ما تطلب',
    'لو لسه ما جربتش المنتج ده، شوف الفيديو ده للآخر',
    'عرض محدود لفترة قصيرة مع الدفع عند الاستلام',
  ];
  let idx = 0;
  while (hooks.length < 3) {
    const candidate = suffixes[idx] || `فكرة Hook إضافية ${hooks.length + 1}`;
    if (!hooks.includes(candidate)) hooks.push(candidate);
    idx += 1;
  }
  return hooks.slice(0, 3);
}

function normalizeVideoCues(
  raw: unknown,
  voiceover: string,
  productName: string
): StudioVideoCue[] {
  const cues: StudioVideoCue[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const sentence = asNonEmptyString(obj.sentence ?? obj.line ?? obj.text);
        const visual = asNonEmptyString(obj.visual ?? obj.scene ?? obj.shot);
        if (sentence && visual) {
          cues.push({ sentence, visual });
        }
      }
    }
  }

  if (cues.length >= 2) {
    return cues;
  }

  const splitSentences = voiceover
    .split(/[.!؟\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);

  return (splitSentences.length > 0 ? splitSentences : [voiceover])
    .slice(0, 6)
    .map((sentence, idx) => ({
      sentence,
      visual:
        idx === 0
          ? `لقطة قريبة وجذابة للمنتج (${productName}) بحركة سريعة تلفت الانتباه`
          : idx === splitSentences.length - 1
            ? `لقطة السعر مع شارة الدفع عند الاستلام وسهم للطلب`
            : `استعراض عملي لاستخدام ${productName} وإبراز تفاصيل الجودة`,
    }));
}

function buildSectionSchema(
  durationSec: 15 | 30 | 60,
  rawSections: Record<string, unknown>,
  effectivePrice: string,
  spec: CountryDialectSpec
): StudioScriptSection[] {
  const specsMap: Record<15 | 30 | 60, Array<{ key: string; label: string }>> = {
    15: [
      { key: 'hook', label: 'Hook (أول ثانيتين)' },
      { key: 'showcase', label: 'عرض المنتج' },
      { key: 'price', label: 'السعر' },
      { key: 'cta', label: 'CTA (دعوة للطلب)' },
    ],
    30: [
      { key: 'hook', label: 'Hook' },
      { key: 'problem', label: 'المشكلة' },
      { key: 'solution', label: 'الحل' },
      { key: 'offer', label: 'العرض' },
      { key: 'proof', label: 'الإثبات' },
      { key: 'price', label: 'السعر' },
      { key: 'cta', label: 'CTA (دعوة للطلب)' },
    ],
    60: [
      { key: 'hook', label: 'Hook' },
      { key: 'story', label: 'القصة' },
      { key: 'problem', label: 'المشكلة' },
      { key: 'solution', label: 'الحل' },
      { key: 'features', label: 'المميزات' },
      { key: 'offer', label: 'العرض' },
      { key: 'proof', label: 'الإثبات' },
      { key: 'price', label: 'السعر' },
      { key: 'cta', label: 'CTA (دعوة للطلب)' },
    ],
  };

  return specsMap[durationSec].map(({ key, label }) => {
    const rawVal = asNonEmptyString(rawSections[key]);
    if (key === 'price') {
      return {
        key,
        label,
        text: ensureVerbatimPrice(rawVal, effectivePrice, spec),
      };
    }
    return {
      key,
      label,
      text: rawVal || `${label} مخصص للمنتج بـ ${spec.dialectLabelAr}`,
    };
  });
}

function parseSingleScriptBlock(
  durationSec: 15 | 30 | 60,
  rawBlock: unknown,
  productName: string,
  effectivePrice: string,
  spec: CountryDialectSpec
): StudioScriptBlock {
  if (!rawBlock || typeof rawBlock !== 'object' || Array.isArray(rawBlock)) {
    throw new Error(`MISSING_SCRIPT_${durationSec}`);
  }
  const obj = rawBlock as Record<string, unknown>;
  const rawSections =
    obj.sections && typeof obj.sections === 'object' && !Array.isArray(obj.sections)
      ? (obj.sections as Record<string, unknown>)
      : obj;

  const sections = buildSectionSchema(durationSec, rawSections, effectivePrice, spec).map((s) => ({
    ...s,
    text: sanitizeScriptLanguageText(s.text),
  }));
  const rawVoiceover = sanitizeScriptLanguageText(asNonEmptyString(obj.voiceover));
  const assembledFromSections = sections.map((s) => s.text).filter(Boolean).join(' ');
  const baseVoiceover = rawVoiceover || assembledFromSections;
  if (!baseVoiceover || baseVoiceover.length < 15) {
    throw new Error(`EMPTY_VOICEOVER_${durationSec}`);
  }

  const voiceover = sanitizeScriptLanguageText(ensureVerbatimPrice(baseVoiceover, effectivePrice, spec));
  const wordCount = countScriptWords(voiceover);
  const readingSeconds = estimateReadingSeconds(wordCount, durationSec);
  const altHooks = normalizeAltHooks(obj.altHooks, sections[0]?.text || '').map(sanitizeScriptLanguageText);
  const videoCues = normalizeVideoCues(obj.videoCues, voiceover, productName).map((cue) => ({
    ...cue,
    sentence: sanitizeScriptLanguageText(cue.sentence),
  }));

  return {
    durationSec,
    titleAr: `سكربت ${durationSec} ثانية`,
    titleEn: `${durationSec}s Video Script`,
    sections,
    voiceover,
    wordCount,
    readingSeconds,
    altHooks,
    videoCues,
  };
}

export function parseAndValidateAdStudioResult(params: {
  rawContent: string;
  productName: string;
  priceText: string;
  targetCountry: string;
  dialectOverride?: string;
  keyBenefit?: string;
  targetAudience?: AdStudioAudience;
  providerUsed?: string;
}): AdStudioOutput {
  const spec = resolveCountryDialectSpec(params.targetCountry, params.dialectOverride);
  const productName = params.productName.trim();
  const effectivePrice = resolveEffectivePriceText(params.priceText, spec);
  const parsed = extractJsonObject(params.rawContent);

  const s15 = parseSingleScriptBlock(15, parsed.s15 ?? parsed['15s'], productName, effectivePrice, spec);
  const s30 = parseSingleScriptBlock(30, parsed.s30 ?? parsed['30s'], productName, effectivePrice, spec);
  const s60 = parseSingleScriptBlock(60, parsed.s60 ?? parsed['60s'], productName, effectivePrice, spec);

  // Verify the 3 scripts are genuinely distinct (not duplicated template)
  if (s15.voiceover === s30.voiceover && s30.voiceover === s60.voiceover) {
    throw new Error('DUPLICATE_STUDIO_SCRIPTS');
  }

  return {
    productName,
    priceText: effectivePrice,
    targetCountry: spec.countryCode,
    countryNameAr: spec.countryNameAr,
    dialectKey: spec.dialectKey,
    dialectLabelAr: spec.dialectLabelAr,
    keyBenefit: (params.keyBenefit || '').trim(),
    targetAudience: params.targetAudience || 'all',
    scripts: { s15, s30, s60 },
    providerUsed: params.providerUsed || 'AI',
  };
}

export function formatSingleScriptForClipboard(
  script: StudioScriptBlock,
  output: Pick<AdStudioOutput, 'productName' | 'priceText' | 'countryNameAr' | 'dialectLabelAr'>
): string {
  const lines: string[] = [
    `=== ${script.titleAr} | ${output.productName} (${output.priceText}) ===`,
    `الدولة: ${output.countryNameAr} | اللهجة: ${output.dialectLabelAr}`,
    `عدد الكلمات: ${script.wordCount} كلمة | مدة القراءة التقريبية: ~${script.readingSeconds} ثانية`,
    '',
    '--- هيكل السكربت ---',
    ...script.sections.map((s) => `• ${s.label}: ${s.text}`),
    '',
    '--- نص التعليق الصوتي ---',
    script.voiceover,
    '',
    '--- 3 اقتراحات للـ Hook البديل ---',
    ...script.altHooks.map((h, i) => `${i + 1}. ${h}`),
    '',
    '--- اقتراح للفيديو (جملة بجملة) ---',
    ...script.videoCues.map((c, i) => `${i + 1}. الجملة: "${c.sentence}"\n   المشهد: ${c.visual}`),
  ];
  return lines.join('\n');
}

export function formatAdStudioOutputForFavorite(output: AdStudioOutput): string {
  const summary = [
    `استوديو الإعلانات | ${output.productName} | ${output.priceText} | ${output.countryNameAr} (${output.dialectLabelAr})`,
    '',
    `[15 ثانية] ${output.scripts.s15.voiceover}`,
    '',
    `[30 ثانية] ${output.scripts.s30.voiceover}`,
    '',
    `[60 ثانية] ${output.scripts.s60.voiceover}`,
  ].join('\n');
  // Firestore rule enforces favorites.ad_text <= 2000 chars
  return summary.slice(0, 1950);
}
