import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISPLAY_FX_RATES_EGP,
  GLOBAL_COUNTRIES,
  convertDisplayAmount,
  getAutoDisplayCurrency,
  getGlobalCountriesGrouped,
  isValidIsoCountryCode,
  searchGlobalCountries,
} from './globalCountries';
import { LANGUAGE_OPTIONS, getLocale } from './i18n';

test('includes 195+ global countries with 22 Arab countries pinned at top as popular_arab', () => {
  assert.ok(GLOBAL_COUNTRIES.length >= 195, `Expected >= 195 countries, got ${GLOBAL_COUNTRIES.length}`);

  const grouped = getGlobalCountriesGrouped();
  assert.equal(grouped[0].region, 'popular_arab');
  assert.equal(grouped[0].countries.length, 22);

  for (const code of ['US', 'GB', 'FR', 'DE', 'BR', 'TR', 'IN', 'ID', 'NG', 'MX', 'ES', 'IT', 'CA', 'AU', 'CN']) {
    assert.equal(isValidIsoCountryCode(code), true, `Missing required country ${code}`);
  }
});

test('searches global countries by ISO code, English name, and Arabic name', () => {
  assert.ok(searchGlobalCountries('US').some((c) => c.code === 'US'));
  assert.ok(searchGlobalCountries('france').some((c) => c.code === 'FR'));
  assert.ok(searchGlobalCountries('البرازيل').some((c) => c.code === 'BR'));
  assert.ok(searchGlobalCountries('TR').some((c) => c.code === 'TR'));
});

test('converts display prices accurately using 1 USD = 48 EGP and 1 EUR = 52 EGP', () => {
  assert.equal(DISPLAY_FX_RATES_EGP.USD, 48);
  assert.equal(DISPLAY_FX_RATES_EGP.EUR, 52);

  assert.equal(convertDisplayAmount(1, 'USD', 'EGP'), 48);
  assert.equal(convertDisplayAmount(1, 'EUR', 'EGP'), 52);
  assert.equal(convertDisplayAmount(480, 'EGP', 'USD'), 10);
  assert.equal(convertDisplayAmount(520, 'EGP', 'EUR'), 10);

  assert.equal(getAutoDisplayCurrency('EG'), 'EGP');
  assert.equal(getAutoDisplayCurrency('SA'), 'EGP');
  assert.equal(getAutoDisplayCurrency('US'), 'USD');
  assert.equal(getAutoDisplayCurrency('FR'), 'EUR');
});

test('loads all 22 locale dictionaries with RTL for Arabic/Urdu/Persian', () => {
  assert.equal(LANGUAGE_OPTIONS.length, 22);
  for (const opt of LANGUAGE_OPTIONS) {
    const loc = getLocale(opt.code);
    assert.ok(loc.brand.length > 0);
    assert.ok(loc.search.titleGlobal.length > 0);
    assert.ok(loc.adCard.saveFavorite.length > 0);
    assert.equal(opt.dir, ['ar', 'ur', 'fa'].includes(opt.code) ? 'rtl' : 'ltr');
  }
});
