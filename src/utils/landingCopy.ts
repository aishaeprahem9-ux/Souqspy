import type { Language } from '../types';
import type { LandingCopy } from './landingCopyTypes';
import { CORE_LANDING_COPY, type CoreLandingLang } from './landingCopyCore';
import { ASIA_LANDING_COPY, type AsiaLandingLang } from './landingCopyAsia';
import { EURO_AFRICA_LANDING_COPY, type EuroAfricaLandingLang } from './landingCopyEuroAfrica';

export type { LandingCopy, CoreLandingLang };

export const COPY_BY_LANG: Record<Language, LandingCopy> = {
  ...CORE_LANDING_COPY,
  ...ASIA_LANDING_COPY,
  ...EURO_AFRICA_LANDING_COPY,
};

export function getLandingCopy(lang: Language): LandingCopy {
  if (lang in COPY_BY_LANG) {
    return COPY_BY_LANG[lang];
  }
  return COPY_BY_LANG.en;
}
