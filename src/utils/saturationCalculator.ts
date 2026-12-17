import {
  computeSaturationStatus,
  type SaturationLevel,
} from './arabCountries';
import {
  GLOBAL_COUNTRIES,
  GLOBAL_COUNTRY_MAP,
  getGlobalCountry,
  type GlobalCountry,
} from './globalCountries';
import { normalizeArabicSearchText } from './adSearchAndError';

export const DEFAULT_SATURATION_COUNTRY_CODES = [
  'EG',
  'SA',
  'AE',
  'KW',
  'QA',
  'JO',
  'MA',
  'DZ',
  'TN',
  'IQ',
  'OM',
] as const;

// Exported list kept for backward compatibility (defaults at top)
export const SATURATION_MAP_COUNTRY_CODES = DEFAULT_SATURATION_COUNTRY_CODES;

export type SaturationCountryCode = string;

export const SATURATION_MAX_ADS_PER_COUNTRY = 5000 as const; // Unlimited per country (batched 50/page)
export const SATURATION_ADS_PER_CREDIT = 50 as const;
export const SATURATION_MIN_CREDITS_PER_COUNTRY = 0.02 as const;
export const MAX_CREDITS_PER_COUNTRY = 1 as const; // Initial batch: max 50 ads = 1.00 credit

export const ERROR_SELECT_ONE_COUNTRY_AR = 'اختار دولة واحدة على الأقل';
export const ERROR_SELECT_ONE_COUNTRY_EN = 'Select at least one country';
export const ERROR_INSUFFICIENT_CREDITS_AR = 'رصيدك مش كفاية';
export const ERROR_INSUFFICIENT_CREDITS_EN = 'Your credit balance is insufficient';

export function getSaturationMapCountries(): GlobalCountry[] {
  return [...GLOBAL_COUNTRIES];
}

export function getAllSaturationCountryCodes(): string[] {
  return GLOBAL_COUNTRIES.map((c) => c.code);
}

export function isSaturationCountryCode(code: string): boolean {
  return GLOBAL_COUNTRY_MAP.has(String(code || '').trim().toUpperCase());
}

export function normalizeSelectedSaturationCountries(countries: readonly string[] | unknown): string[] {
  if (!Array.isArray(countries)) return [];
  const chosen = new Set<string>();
  const ordered: string[] = [];
  for (const item of countries) {
    if (typeof item !== 'string') continue;
    const upper = item.trim().toUpperCase();
    if (GLOBAL_COUNTRY_MAP.has(upper) && !chosen.has(upper)) {
      chosen.add(upper);
      ordered.push(upper);
    }
  }
  return ordered;
}

export function sortSaturationCountryCodes(countries: readonly string[]): string[] {
  return [...normalizeSelectedSaturationCountries(countries)].sort();
}

export function calculateCountrySaturationCredits(adCount: number): number {
  if (typeof adCount !== 'number' || !Number.isFinite(adCount) || adCount <= 0) {
    return 0;
  }
  const wholeAds = Math.floor(adCount);
  if (wholeAds <= 0) return 0;
  return Math.max(
    SATURATION_MIN_CREDITS_PER_COUNTRY,
    Math.round((wholeAds / SATURATION_ADS_PER_CREDIT) * 100) / 100
  );
}

export function calculateMaxPossibleSaturationCredits(selectedCountries: readonly string[]): number {
  const clean = normalizeSelectedSaturationCountries(selectedCountries);
  return clean.length * MAX_CREDITS_PER_COUNTRY;
}

export function computeSaturationPercent(
  adCount: number,
  referenceAdsPerCountry = 50
): number {
  if (typeof adCount !== 'number' || !Number.isFinite(adCount) || adCount <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((adCount / Math.max(1, referenceAdsPerCountry)) * 100));
}

export interface SaturationCountryBreakdownItem {
  countryCode: string;
  countryNameAr: string;
  countryNameEn: string;
  adCount: number;
  creditsUsed: number;
  saturationPercent: number;
  level: SaturationLevel;
  labelAr: string;
  labelEn: string;
}

export function calculateTotalSaturationCredits(
  items: ReadonlyArray<{ countryCode: string; adCount: number }>
): {
  totalAds: number;
  totalCredits: number;
  breakdown: SaturationCountryBreakdownItem[];
} {
  let totalAds = 0;
  let totalCredits = 0;
  const seen = new Set<string>();
  const breakdown: SaturationCountryBreakdownItem[] = [];

  for (const item of items) {
    const code = String(item.countryCode || '').trim().toUpperCase();
    if (!GLOBAL_COUNTRY_MAP.has(code) || seen.has(code)) continue;
    seen.add(code);

    const safeAds =
      typeof item.adCount === 'number' && Number.isFinite(item.adCount) && item.adCount > 0
        ? Math.floor(item.adCount)
        : 0;
    const creditsUsed = calculateCountrySaturationCredits(safeAds);
    const status = computeSaturationStatus(code, safeAds);
    const globalCountry = getGlobalCountry(code);

    totalAds += safeAds;
    totalCredits = Math.round((totalCredits + creditsUsed) * 100) / 100;
    breakdown.push({
      countryCode: globalCountry.code,
      countryNameAr: globalCountry.nameAr,
      countryNameEn: globalCountry.nameEn,
      adCount: safeAds,
      creditsUsed,
      saturationPercent: computeSaturationPercent(safeAds),
      level: status.level,
      labelAr: status.labelAr,
      labelEn: status.labelEn,
    });
  }

  return {
    totalAds,
    totalCredits,
    breakdown,
  };
}

export interface SaturationPreCheckResult {
  allowed: boolean;
  code?: 'NO_COUNTRY_SELECTED' | 'INSUFFICIENT_CREDITS';
  reasonAr?: string;
  reasonEn?: string;
  selectedCount: number;
  maxCost: number;
}

export function validateSaturationPreCheck(params: {
  selectedCountries: readonly string[];
  currentCredits: number;
  unlimited?: boolean;
}): SaturationPreCheckResult {
  const clean = normalizeSelectedSaturationCountries(params.selectedCountries);
  const maxCost = calculateMaxPossibleSaturationCredits(clean);

  if (clean.length === 0) {
    return {
      allowed: false,
      code: 'NO_COUNTRY_SELECTED',
      reasonAr: ERROR_SELECT_ONE_COUNTRY_AR,
      reasonEn: ERROR_SELECT_ONE_COUNTRY_EN,
      selectedCount: 0,
      maxCost: 0,
    };
  }

  const safeBalance =
    typeof params.currentCredits === 'number' && Number.isFinite(params.currentCredits)
      ? Math.max(0, params.currentCredits)
      : 0;

  if (!params.unlimited && safeBalance < maxCost) {
    return {
      allowed: false,
      code: 'INSUFFICIENT_CREDITS',
      reasonAr: ERROR_INSUFFICIENT_CREDITS_AR,
      reasonEn: ERROR_INSUFFICIENT_CREDITS_EN,
      selectedCount: clean.length,
      maxCost,
    };
  }

  return {
    allowed: true,
    selectedCount: clean.length,
    maxCost,
  };
}

export function buildSaturationCompoundCacheKey(
  product: string,
  selectedCountries: readonly string[]
): string {
  const normProduct = normalizeArabicSearchText(product);
  const sortedCodes = sortSaturationCountryCodes(selectedCountries);
  return `sat_calc:v2:${normProduct}:${sortedCodes.join(',')}`;
}

export function formatSelectionCostPreviewAr(selectedCount: number): string {
  const safeCount = Math.max(0, Math.floor(selectedCount));
  const initialCost = safeCount * MAX_CREDITS_PER_COUNTRY;
  return `اخترت ${safeCount} دول - ادفع فقط على قد ما تشوف: 1 كريديت = 50 إعلان (مثلاً 25 إعلان = 0.5 كريديت · الحد الأقصى للدفعة الأولى ${initialCost} كريديت)`;
}

export function formatPreScanSummaryAr(params: {
  selectedCount: number;
  currentCredits: number;
  unlimited?: boolean;
}): string {
  const safeCount = Math.max(0, Math.floor(params.selectedCount));
  const initialCost = safeCount * MAX_CREDITS_PER_COUNTRY;
  const balanceText = params.unlimited
    ? '∞ (غير محدود)'
    : (Math.round((Number(params.currentCredits) || 0) * 100) / 100).toFixed(2);
  return `اخترت ${safeCount} دول - إعلانات غير محدودة (50 إعلان = 1.00 كريديت بخصم تناسبي حتى 0.02 حد أدنى) - الحد الأقصى الأولي ${initialCost} كريديت - رصيدك الحالي ${balanceText}`;
}

export function formatPostScanBreakdownAr(
  breakdown: ReadonlyArray<{ countryNameAr: string; adCount: number; creditsUsed: number }>
): string {
  return breakdown
    .map((item) => `${item.countryNameAr}: ظهر ${item.adCount} إعلان - ${item.creditsUsed.toFixed(2)} كريديت`)
    .join('، ');
}

export function formatPostScanTotalAr(params: {
  totalAds: number;
  totalCredits: number;
  newBalance: number;
  unlimited?: boolean;
}): string {
  const balanceText = params.unlimited
    ? '∞ (غير محدود)'
    : (Math.round((Number(params.newBalance) || 0) * 100) / 100).toFixed(2);
  const totalDeductedText = (Math.round((Number(params.totalCredits) || 0) * 100) / 100).toFixed(2);
  return `الإجمالي: ظهر ${params.totalAds} إعلان - تم خصم ${totalDeductedText} كريديت - رصيدك الجديد ${balanceText}`;
}

export function formatSaturationCreditLogAr(params: {
  product: string;
  countryCodes: readonly string[];
  totalAds: number;
  totalCredits: number;
}): string {
  const cleanProduct = params.product.trim();
  const names = normalizeSelectedSaturationCountries(params.countryCodes).map(
    (code) => getGlobalCountry(code).nameAr
  );
  return `تشبع - ${cleanProduct} - الدول: ${names.join('، ')} - ${params.totalAds} إعلان - خصم ${params.totalCredits} كريديت`;
}
