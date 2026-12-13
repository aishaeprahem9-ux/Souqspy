import { GLOBAL_COUNTRY_MAP, getGlobalCountry, getLocalCurrencyForCountry } from './globalCountries';

export const SUPPLIER_SEARCH_CREDIT_COST = 0.25;
export const SUPPLIER_ALL_COUNTRIES_CODE = 'ALL';

export interface SupplierCountryOption {
  code: string;
  flag: string;
  nameAr: string;
  nameEn: string;
  currency: string;
}

export const SUPPLIER_COUNTRY_OPTIONS: readonly SupplierCountryOption[] = [
  { code: 'EG', flag: '🇪🇬', nameAr: 'مصر', nameEn: 'Egypt', currency: 'EGP' },
  { code: 'SA', flag: '🇸🇦', nameAr: 'السعودية', nameEn: 'Saudi Arabia', currency: 'SAR' },
  { code: 'AE', flag: '🇦🇪', nameAr: 'الإمارات', nameEn: 'UAE', currency: 'AED' },
  { code: 'KW', flag: '🇰🇼', nameAr: 'الكويت', nameEn: 'Kuwait', currency: 'KWD' },
  { code: 'QA', flag: '🇶🇦', nameAr: 'قطر', nameEn: 'Qatar', currency: 'QAR' },
  { code: 'BH', flag: '🇧🇭', nameAr: 'البحرين', nameEn: 'Bahrain', currency: 'BHD' },
  { code: 'OM', flag: '🇴🇲', nameAr: 'عمان', nameEn: 'Oman', currency: 'OMR' },
  { code: 'JO', flag: '🇯🇴', nameAr: 'الأردن', nameEn: 'Jordan', currency: 'JOD' },
  { code: 'MA', flag: '🇲🇦', nameAr: 'المغرب', nameEn: 'Morocco', currency: 'MAD' },
  { code: 'DZ', flag: '🇩🇿', nameAr: 'الجزائر', nameEn: 'Algeria', currency: 'DZD' },
  { code: 'IQ', flag: '🇮🇶', nameAr: 'العراق', nameEn: 'Iraq', currency: 'IQD' },
  { code: 'TN', flag: '🇹🇳', nameAr: 'تونس', nameEn: 'Tunisia', currency: 'TND' },
  { code: 'YE', flag: '🇾🇪', nameAr: 'اليمن', nameEn: 'Yemen', currency: 'USD' },
  { code: 'LB', flag: '🇱🇧', nameAr: 'لبنان', nameEn: 'Lebanon', currency: 'USD' },
  { code: 'SY', flag: '🇸🇾', nameAr: 'سوريا', nameEn: 'Syria', currency: 'USD' },
  { code: 'PS', flag: '🇵🇸', nameAr: 'فلسطين', nameEn: 'Palestine', currency: 'USD' },
  { code: 'SD', flag: '🇸🇩', nameAr: 'السودان', nameEn: 'Sudan', currency: 'SDG' },
  { code: 'LY', flag: '🇱🇾', nameAr: 'ليبيا', nameEn: 'Libya', currency: 'LYD' },
  { code: 'MR', flag: '🇲🇷', nameAr: 'موريتانيا', nameEn: 'Mauritania', currency: 'MRU' },
  { code: 'TR', flag: '🇹🇷', nameAr: 'تركيا', nameEn: 'Turkey', currency: 'TRY' },
  { code: 'ALL', flag: '🌍', nameAr: 'كل الدول العربية', nameEn: 'All Arab Countries', currency: 'USD' },
] as const;

export interface DiscoveredSupplier {
  id: string;
  name: string;
  countryCode: string;
  countryNameAr: string;
  countryFlag: string;
  deliveryDays: string;
  moq: string;
  wholesalePriceEstimate: string;
  currency: string;
  whatsappNumber: string | null;
  whatsappUrl: string | null;
  portalUrl: string;
  matchedProductNote: string;
  source: 'google_search' | 'ai_grounded';
}

export function getSupplierCountryOption(code: string): SupplierCountryOption {
  const upper = String(code || '').trim().toUpperCase();
  if (upper === SUPPLIER_ALL_COUNTRIES_CODE) {
    return { code: 'ALL', flag: '🌍', nameAr: 'كل الدول (195+)', nameEn: 'All Countries (195+)', currency: 'USD' };
  }
  const existing = SUPPLIER_COUNTRY_OPTIONS.find((c) => c.code === upper);
  if (existing) return existing;
  if (GLOBAL_COUNTRY_MAP.has(upper)) {
    const gc = getGlobalCountry(upper);
    return {
      code: gc.code,
      flag: gc.flag,
      nameAr: gc.nameAr,
      nameEn: gc.nameEn,
      currency: getLocalCurrencyForCountry(gc.code),
    };
  }
  return SUPPLIER_COUNTRY_OPTIONS[0];
}

export function getEstimatedShippingDaysToCountry(countryCode: string): number {
  const upper = String(countryCode || '').trim().toUpperCase();
  const exactDays: Record<string, number> = {
    US: 7,
    CA: 8,
    GB: 7,
    FR: 8,
    DE: 8,
    ES: 9,
    IT: 9,
    NL: 7,
    BE: 8,
    PL: 9,
    AU: 9,
    NZ: 10,
    JP: 6,
    KR: 5,
    CN: 3,
    SG: 5,
    MY: 6,
    ID: 7,
    TH: 6,
    VN: 6,
    IN: 10,
    AE: 8,
    SA: 9,
    KW: 10,
    QA: 10,
    EG: 12,
    MA: 13,
    DZ: 14,
    TN: 13,
    TR: 9,
    BR: 14,
    MX: 10,
    AR: 16,
    CL: 14,
    CO: 15,
    ZA: 14,
    NG: 15,
    KE: 14,
  };
  if (exactDays[upper]) return exactDays[upper];
  const gc = getGlobalCountry(upper);
  if (gc.region === 'europe' || gc.region === 'north_america') return 9;
  if (gc.region === 'asia' || gc.region === 'oceania') return 8;
  if (gc.region === 'middle_east' || gc.region === 'popular_arab') return 11;
  return 14;
}

export interface GlobalSupplierPlatformLink {
  id: 'aliexpress' | 'alibaba' | 'cj' | 'zendrop';
  name: string;
  url: string;
  shippingDays: number;
}

export function buildGlobalSupplierPlatforms(
  productName: string,
  countryCode: string
): GlobalSupplierPlatformLink[] {
  const q = encodeURIComponent(String(productName || 'trending product').trim());
  const days = getEstimatedShippingDaysToCountry(countryCode);
  return [
    {
      id: 'aliexpress',
      name: 'AliExpress',
      url: `https://www.aliexpress.com/wholesale?SearchText=${q}`,
      shippingDays: Math.max(5, days),
    },
    {
      id: 'alibaba',
      name: 'Alibaba',
      url: `https://www.alibaba.com/trade/search?SearchText=${q}`,
      shippingDays: Math.max(7, days + 2),
    },
    {
      id: 'cj',
      name: 'CJ Dropshipping',
      url: `https://cjdropshipping.com/list/wholesale-${q}.html`,
      shippingDays: Math.max(4, days - 1),
    },
    {
      id: 'zendrop',
      name: 'Zendrop',
      url: `https://www.zendrop.com/search?q=${q}`,
      shippingDays: Math.max(5, days - 1),
    },
  ];
}

export function roundSupplierCredits(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

export function formatSupplierCredit(value: number): string {
  const rounded = roundSupplierCredits(value);
  const hundredths = Math.round(rounded * 100);
  if (hundredths % 10 !== 0) {
    return rounded.toFixed(2);
  }
  return rounded.toFixed(1);
}

export function buildSupplierSearchSuccessMessage(params: {
  isAdminOrUnlimited: boolean;
  remainingCredits: number;
}): string {
  if (params.isAdminOrUnlimited) {
    return `أنت ADMIN - هذه العملية مجانية لك - لو كنت مستخدم عادي كانت هتكلف ${SUPPLIER_SEARCH_CREDIT_COST} كريديت`;
  }
  return `تم الخصم ${SUPPLIER_SEARCH_CREDIT_COST} - رصيدك الحالي: ${formatSupplierCredit(params.remainingCredits)}`;
}

export function buildInsufficientSupplierCreditMessage(currentBalance: number): string {
  return `رصيدك مش كفاية، اشحن عشان تدور على مورد - محتاج ${SUPPLIER_SEARCH_CREDIT_COST} ورصيدك ${formatSupplierCredit(currentBalance)}`;
}

export function buildNoSupplierMessageAr(countryCode: string): string {
  const country = getSupplierCountryOption(countryCode);
  return `مفيش مورد للمنتج ده في ${country.nameAr}، جرب: 1) غيّر الدولة 2) جرّب مورد عام: علي بابا`;
}

export function buildAlibabaFallbackUrl(productName: string): string {
  const q = String(productName || '').trim() || 'wholesale product';
  return `https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(q)}`;
}

/**
 * Validates that a WhatsApp number is plausibly real and NOT a dummy/placeholder pattern
 * (e.g. rejects 201000000001, 966500000001, 861300000000, 12345678, etc.).
 */
export function isPlausibleRealWhatsAppPhone(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return null;
  if (cleaned.startsWith('00')) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  if (!/^\d{9,15}$/.test(cleaned)) return null;
  // Reject repeated digits (e.g. 00000, 11111, 99999)
  if (/(\d)\1{4,}/.test(cleaned)) return null;
  // Reject obvious placeholder sequences
  if (
    cleaned.includes('123456') ||
    cleaned.includes('654321') ||
    cleaned.includes('012345') ||
    cleaned.includes('987654')
  ) {
    return null;
  }
  // Reject country code followed by mostly zeros (e.g. 201000000001)
  const nonZeroCount = cleaned.replace(/0/g, '').length;
  if (nonZeroCount < 5) return null;

  return cleaned;
}

export function buildSupplierWhatsAppUrl(
  phoneDigits: string | null,
  supplierName: string,
  productName: string
): string | null {
  if (!phoneDigits) return null;
  const text = `السلام عليكم، أستفسر عن سعر الجملة وأقل كمية (MOQ) لمنتج "${productName.trim()}" من ${supplierName.trim()}`;
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;
}

export function sanitizeSupplierPortalUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!url.hostname || !url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeCountryMatch(rawCode: string | undefined, requestedCode: string): SupplierCountryOption | null {
  const upperReq = String(requestedCode || SUPPLIER_ALL_COUNTRIES_CODE).trim().toUpperCase();
  const upperRaw = String(rawCode || '').trim().toUpperCase();

  if (upperReq === SUPPLIER_ALL_COUNTRIES_CODE) {
    return (
      SUPPLIER_COUNTRY_OPTIONS.find((c) => c.code === upperRaw) ||
      SUPPLIER_COUNTRY_OPTIONS.find((c) => c.code === 'EG')!
    );
  }

  const reqCountry = getSupplierCountryOption(upperReq);
  if (!upperRaw || upperRaw === upperReq) {
    return reqCountry;
  }

  // Strictly drop suppliers explicitly tagged for a DIFFERENT country
  const matchedOther = SUPPLIER_COUNTRY_OPTIONS.find((c) => c.code === upperRaw);
  if (matchedOther && matchedOther.code !== upperReq) {
    return null;
  }

  return reqCountry;
}

function extractJsonArrayOrObject(rawText: string): unknown {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const startObj = candidate.indexOf('{');
    const endObj = candidate.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      try {
        return JSON.parse(candidate.slice(startObj, endObj + 1));
      } catch {
        // fall through
      }
    }
    const startArr = candidate.indexOf('[');
    const endArr = candidate.lastIndexOf(']');
    if (startArr !== -1 && endArr > startArr) {
      try {
        return JSON.parse(candidate.slice(startArr, endArr + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export interface GroundingLinkItem {
  uri: string;
  title?: string;
}

export function parseSupplierSearchResponse(params: {
  rawText: string;
  productName: string;
  countryCode: string;
  groundingLinks?: GroundingLinkItem[];
  source?: 'google_search' | 'ai_grounded';
}): DiscoveredSupplier[] {
  const {
    rawText,
    productName,
    countryCode,
    groundingLinks = [],
    source = 'google_search',
  } = params;

  const parsed = extractJsonArrayOrObject(rawText);
  if (!parsed || typeof parsed !== 'object') return [];

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { suppliers?: unknown[] }).suppliers)
      ? (parsed as { suppliers: unknown[] }).suppliers
      : [];

  const validGroundLinks = groundingLinks
    .map((g) => ({
      uri: sanitizeSupplierPortalUrl(g.uri),
      title: String(g.title || '').toLowerCase(),
    }))
    .filter((g): g is { uri: string; title: string } => Boolean(g.uri));

  const seenNames = new Set<string>();
  const results: DiscoveredSupplier[] = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 140) : '';
    if (!name) continue;

    const dedupeKey = name.toLowerCase().replace(/\s+/g, ' ');
    if (seenNames.has(dedupeKey)) continue;

    const matchedCountry = normalizeCountryMatch(
      typeof obj.countryCode === 'string' ? obj.countryCode : undefined,
      countryCode
    );
    if (!matchedCountry) continue;

    let portalUrl = sanitizeSupplierPortalUrl(
      typeof obj.portalUrl === 'string'
        ? obj.portalUrl
        : typeof obj.url === 'string'
          ? obj.url
          : typeof obj.website === 'string'
            ? obj.website
            : typeof obj.link === 'string'
              ? obj.link
              : typeof obj.portal_url === 'string'
                ? obj.portal_url
                : undefined
    );
    if (!portalUrl && validGroundLinks.length > 0) {
      const nameLower = name.toLowerCase();
      const matchingChunk =
        validGroundLinks.find((g) => g.title && nameLower.split(' ').some((w) => w.length > 2 && g.title.includes(w))) ||
        validGroundLinks[i % validGroundLinks.length];
      portalUrl = matchingChunk?.uri || null;
    }
    if (!portalUrl) continue;

    const deliveryDays =
      typeof obj.deliveryDays === 'string' && obj.deliveryDays.trim()
        ? obj.deliveryDays.trim().slice(0, 80)
        : typeof obj.delivery_days === 'string' && obj.delivery_days.trim()
          ? obj.delivery_days.trim().slice(0, 80)
          : '2 - 5 أيام';
    const moq =
      typeof obj.moq === 'string' && obj.moq.trim()
        ? obj.moq.trim().slice(0, 80)
        : typeof obj.min_order === 'string' && obj.min_order.trim()
          ? obj.min_order.trim().slice(0, 80)
          : '10 قطع';
    const rawPrice =
      typeof obj.wholesalePriceEstimate === 'string'
        ? obj.wholesalePriceEstimate
        : typeof obj.wholesale_price === 'string'
          ? obj.wholesale_price
          : typeof obj.wholesalePrice === 'string'
            ? obj.wholesalePrice
            : typeof obj.price === 'string'
              ? obj.price
              : '';
    const wholesalePriceEstimate = rawPrice.trim()
      ? rawPrice.trim().slice(0, 100)
      : 'حسب الكمية (تواصل مع المورد)';

    const rawPhone =
      typeof obj.whatsappNumber === 'string'
        ? obj.whatsappNumber
        : typeof obj.whatsapp === 'string'
          ? obj.whatsapp
          : '';
    const realDigits = isPlausibleRealWhatsAppPhone(rawPhone);

    const matchedProductNote =
      typeof obj.matchedProductNote === 'string' && obj.matchedProductNote.trim()
        ? obj.matchedProductNote.trim().slice(0, 220)
        : `توريد جملة لمنتج ${productName} في ${matchedCountry.nameAr}`;

    const currency =
      typeof obj.currency === 'string' && obj.currency.trim()
        ? obj.currency.trim().toUpperCase().slice(0, 10)
        : matchedCountry.currency;

    seenNames.add(dedupeKey);
    results.push({
      id: `sup_${matchedCountry.code}_${results.length + 1}`,
      name,
      countryCode: matchedCountry.code,
      countryNameAr: matchedCountry.nameAr,
      countryFlag: matchedCountry.flag,
      deliveryDays,
      moq,
      wholesalePriceEstimate,
      currency,
      whatsappNumber: realDigits ? `+${realDigits}` : null,
      whatsappUrl: buildSupplierWhatsAppUrl(realDigits, name, productName),
      portalUrl,
      matchedProductNote,
      source,
    });
  }

  return results;
}
