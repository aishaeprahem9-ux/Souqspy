import type { Language } from '../types';
import {
  EN_TRANSLATIONS,
  getIntlLocale,
  isRtlLanguage,
  type TranslationKey,
} from './translationKeys';
import { AR_TRANSLATIONS } from './translationsAr';
import { BN_TRANSLATIONS } from './translationsBn';
import { DE_TRANSLATIONS } from './translationsDe';
import { ES_TRANSLATIONS } from './translationsEs';
import { FA_TRANSLATIONS } from './translationsFa';
import { FR_TRANSLATIONS } from './translationsFr';
import { HI_TRANSLATIONS } from './translationsHi';
import { ID_TRANSLATIONS } from './translationsId';
import { IT_TRANSLATIONS } from './translationsIt';
import { JA_TRANSLATIONS } from './translationsJa';
import { KO_TRANSLATIONS } from './translationsKo';
import { NL_TRANSLATIONS } from './translationsNl';
import { PL_TRANSLATIONS } from './translationsPl';
import { PT_TRANSLATIONS } from './translationsPt';
import { RU_TRANSLATIONS } from './translationsRu';
import { SW_TRANSLATIONS } from './translationsSw';
import { TH_TRANSLATIONS } from './translationsTh';
import { TR_TRANSLATIONS } from './translationsTr';
import { UR_TRANSLATIONS } from './translationsUr';
import { VI_TRANSLATIONS } from './translationsVi';
import { ZH_TRANSLATIONS } from './translationsZh';

export { EN_TRANSLATIONS, getIntlLocale, isRtlLanguage };
export type { TranslationKey };

export const TRANSLATIONS: Record<Language, Record<TranslationKey, string>> = {
  ar: AR_TRANSLATIONS,
  en: EN_TRANSLATIONS,
  fr: FR_TRANSLATIONS,
  es: ES_TRANSLATIONS,
  pt: PT_TRANSLATIONS,
  tr: TR_TRANSLATIONS,
  de: DE_TRANSLATIONS,
  it: IT_TRANSLATIONS,
  nl: NL_TRANSLATIONS,
  pl: PL_TRANSLATIONS,
  ru: RU_TRANSLATIONS,
  hi: HI_TRANSLATIONS,
  bn: BN_TRANSLATIONS,
  id: ID_TRANSLATIONS,
  vi: VI_TRANSLATIONS,
  th: TH_TRANSLATIONS,
  ja: JA_TRANSLATIONS,
  ko: KO_TRANSLATIONS,
  zh: ZH_TRANSLATIONS,
  ur: UR_TRANSLATIONS,
  fa: FA_TRANSLATIONS,
  sw: SW_TRANSLATIONS,
};

export function resolveLanguage(lang: Language | string | undefined | null): Language {
  if (lang && lang in TRANSLATIONS) {
    return lang as Language;
  }
  return 'en';
}

export function t(
  lang: Language | string | undefined | null,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const safeLang = resolveLanguage(lang);
  const dict = TRANSLATIONS[safeLang] ?? EN_TRANSLATIONS;
  let template = dict[key] ?? EN_TRANSLATIONS[key] ?? key;

  if (vars) {
    for (const [varKey, varVal] of Object.entries(vars)) {
      template = template.replace(new RegExp(`\\{${varKey}\\}`, 'g'), String(varVal));
    }
  }
  return template;
}

export function createT(lang: Language | string | undefined | null) {
  return (key: TranslationKey, vars?: Record<string, string | number>): string =>
    t(lang, key, vars);
}

const CATEGORY_KEY_MAP: Record<string, TranslationKey> = {
  Beauty: 'filters.catBeauty',
  Health: 'filters.catHealth',
  Home: 'filters.catHome',
  Gadgets: 'filters.catGadgets',
  Fashion: 'filters.catFashion',
  Kids: 'filters.catKids',
  Pets: 'filters.catPets',
};

export function getCategoryLabel(lang: Language | string, category: string): string {
  const key = CATEGORY_KEY_MAP[category];
  return key ? t(lang, key) : category;
}

const VIDEO_FORMAT_KEY_MAP: Record<string, TranslationKey> = {
  UGC: 'filters.fmtUgc',
  Animation: 'filters.fmtAnimation',
  Review: 'filters.fmtReview',
  Unboxing: 'filters.fmtUnboxing',
  Static: 'filters.fmtStatic',
};

export function getVideoFormatLabel(lang: Language | string, format: string): string {
  const key = VIDEO_FORMAT_KEY_MAP[format];
  return key ? t(lang, key) : format;
}

const DIALECT_KEY_MAP: Record<string, TranslationKey> = {
  egyptian: 'dialect.egyptian',
  gulf: 'dialect.gulf',
  saudi: 'dialect.saudi',
  moroccan: 'dialect.moroccan',
  algerian: 'dialect.algerian',
  tunisian: 'dialect.tunisian',
  levantine: 'dialect.levantine',
  iraqi: 'dialect.iraqi',
  yemeni: 'dialect.yemeni',
  msa: 'dialect.msa',
  en_us: 'dialect.en_us',
  en_gb: 'dialect.en_gb',
  fr: 'dialect.fr',
  es: 'dialect.es',
  de: 'dialect.de',
  tr: 'dialect.tr',
  pt: 'dialect.pt',
  it: 'dialect.it',
};

export function getDialectLabel(lang: Language | string, dialect: string): string {
  const key = DIALECT_KEY_MAP[dialect];
  return key ? t(lang, key) : dialect;
}

export function getAudienceLabel(lang: Language | string, audience: 'all' | 'women' | 'men' | string): string {
  if (audience === 'women') return t(lang, 'studio.audienceWomen');
  if (audience === 'men') return t(lang, 'studio.audienceMen');
  return t(lang, 'studio.audienceAll');
}

export function formatRelativeAge(lang: Language | string, minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 1) {
    return t(lang, 'common.justNow');
  }
  if (minutes < 60) {
    return t(lang, 'common.minutesAgo', { count: Math.round(minutes) });
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return t(lang, 'common.hoursAgo', { count: hours });
  }
  const days = Math.round(hours / 24);
  return t(lang, 'common.daysAgo', { count: days });
}

export default TRANSLATIONS;
