import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGE_OPTIONS, LOCALES, TEXT_MAP, getLanguageMeta } from './i18n';
import { COPY_BY_LANG, getLandingCopy } from './landingCopy';
import { REGION_LABELS, getLocalizedCountryName } from './globalCountries';
import { getSupportChatUiCopy } from './supportChatI18n';
import { FEATURE_CATALOG } from './smartLock';
import type { Language } from '../types';

const REQUESTED_NON_EN_LANGS: Language[] = [
  'ar',
  'hi',
  'ko',
  'zh',
  'ur',
  'bn',
  'tr',
  'fr',
  'es',
  'pt',
  'id',
  'vi',
  'th',
  'ru',
];

describe('full 22-language i18n completeness & RTL metadata', () => {
  it('covers every LanguageOption in LOCALES, TEXT_MAP, COPY_BY_LANG, and REGION_LABELS', () => {
    const allCodes = LANGUAGE_OPTIONS.map((o) => o.code);
    assert.equal(allCodes.length, 22);

    for (const code of allCodes) {
      assert.ok(LOCALES[code], `Missing LOCALES entry for ${code}`);
      assert.ok(TEXT_MAP[code], `Missing TEXT_MAP entry for ${code}`);
      assert.ok(COPY_BY_LANG[code], `Missing COPY_BY_LANG entry for ${code}`);
      assert.ok(getSupportChatUiCopy(code).buttonLabel.length > 0, `Missing SupportChat label for ${code}`);
      for (const region of Object.keys(REGION_LABELS) as Array<keyof typeof REGION_LABELS>) {
        assert.ok(REGION_LABELS[region][code], `Missing REGION_LABELS.${region}.${code}`);
      }
    }
  });

  it('sets RTL for ar, ur, fa and LTR for all other languages', () => {
    const rtlExpected = new Set<Language>(['ar', 'ur', 'fa']);
    for (const opt of LANGUAGE_OPTIONS) {
      const meta = getLanguageMeta(opt.code);
      assert.equal(meta.dir, rtlExpected.has(opt.code) ? 'rtl' : 'ltr', `Unexpected dir for ${opt.code}`);
    }
  });

  it('translates all LandingCopy, TEXT_MAP, features, and plans for every requested non-English language with zero English leaks', () => {
    const enCopy = getLandingCopy('en');
    const enText = TEXT_MAP.en;

    for (const lang of REQUESTED_NON_EN_LANGS) {
      const copy = getLandingCopy(lang);
      const text = TEXT_MAP[lang];
      const chat = getSupportChatUiCopy(lang);

      assert.notEqual(copy.heroTitle, enCopy.heroTitle, `${lang} heroTitle fell back to English`);
      assert.notEqual(copy.heroDesc, enCopy.heroDesc, `${lang} heroDesc fell back to English`);
      assert.notEqual(copy.ctaExplore, enCopy.ctaExplore, `${lang} ctaExplore fell back to English`);
      assert.notEqual(copy.ctaSubscribe, enCopy.ctaSubscribe, `${lang} ctaSubscribe fell back to English`);
      assert.notEqual(copy.featuresTitle, enCopy.featuresTitle, `${lang} featuresTitle fell back to English`);
      assert.notEqual(copy.pricingTitle, enCopy.pricingTitle, `${lang} pricingTitle fell back to English`);
      assert.notEqual(copy.faqTitle, enCopy.faqTitle, `${lang} faqTitle fell back to English`);
      assert.notEqual(copy.footerPrivacy, enCopy.footerPrivacy, `${lang} footerPrivacy fell back to English`);
      assert.notEqual(copy.footerTerms, enCopy.footerTerms, `${lang} footerTerms fell back to English`);
      assert.notEqual(copy.footerRefund, enCopy.footerRefund, `${lang} footerRefund fell back to English`);
      assert.notEqual(copy.heroBullets[1], enCopy.heroBullets[1], `${lang} proportional credits bullet fell back to English`);

      assert.notEqual(text.navAbout, enText.navAbout, `${lang} navAbout fell back to English`);
      assert.notEqual(text.navHow, enText.navHow, `${lang} navHow fell back to English`);
      assert.notEqual(text.noFreeNotice, enText.noFreeNotice, `${lang} noFreeNotice fell back to English`);
      assert.notEqual(text.subscribeWhatsapp, enText.subscribeWhatsapp, `${lang} subscribeWhatsapp fell back to English`);
      assert.notEqual(chat.buttonLabel, getSupportChatUiCopy('en').buttonLabel, `${lang} Support Chat button fell back to English`);

      for (const feat of FEATURE_CATALOG) {
        const localized = copy.features[feat.id];
        assert.ok(localized?.name && localized?.desc, `Missing feature ${feat.id} in ${lang}`);
        assert.notEqual(localized.name, enCopy.features[feat.id].name, `${lang} feature ${feat.id} name fell back to English`);
        assert.notEqual(localized.desc, enCopy.features[feat.id].desc, `${lang} feature ${feat.id} desc fell back to English`);
      }

      assert.notEqual(copy.planFeatures.STARTER[0], enCopy.planFeatures.STARTER[0], `${lang} planFeatures fell back to English`);
      assert.equal(copy.creditsBadge(2.5).includes('2.50'), true, `${lang} creditsBadge should show 2 decimals`);
    }
  });

  it('does not leak Arabic text into Urdu (RTL) or Persian (RTL)', () => {
    const arCopy = getLandingCopy('ar');
    for (const rtlLang of ['ur', 'fa'] as const) {
      const copy = getLandingCopy(rtlLang);
      assert.notEqual(copy.heroTitle, arCopy.heroTitle);
      assert.notEqual(copy.features.search.name, arCopy.features.search.name);
      assert.notEqual(copy.footerPrivacy, arCopy.footerPrivacy);
    }
    // Country names localize distinctly for Urdu / Korean / Hindi
    const usa = { code: 'US', nameAr: 'الولايات المتحدة', nameEn: 'United States' };
    assert.notEqual(getLocalizedCountryName(usa, 'ko'), 'United States');
    assert.notEqual(getLocalizedCountryName(usa, 'hi'), 'United States');
    assert.notEqual(getLocalizedCountryName(usa, 'ur'), 'United States');
    assert.notEqual(getLocalizedCountryName(usa, 'ur'), usa.nameAr);
  });
});
