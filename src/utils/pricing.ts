export const SUPPORTED_CURRENCIES = [
  'EGP',
  'USD',
  'SAR',
  'AED',
  'MAD',
  'DZD',
  'TND',
  'KWD',
  'QAR',
  'BHD',
  'OMR',
  'JOD',
  'IQD',
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export type PlanId = 'STARTER' | 'PRO' | 'AGENCY';

export interface PlanRecord {
  id: PlanId;
  name_ar: string;
  name_en: string;
  enabled: boolean;
  ai_credits: number;
  prices: Record<CurrencyCode, number>;
  features_ar: string[];
  features_en: string[];
}

export const CANONICAL_EGP_PRICES: Record<PlanId, number> = {
  STARTER: 900,
  PRO: 2500,
  AGENCY: 6500,
};

export const CANONICAL_AI_CREDITS: Record<PlanId, number> = {
  STARTER: 100,
  PRO: 300,
  AGENCY: 1000,
};

export const CANONICAL_PLAN_FEATURES: Record<
  PlanId,
  { ar: [string, string, string, string, string]; en: [string, string, string, string, string] }
> = {
  STARTER: {
    ar: [
      'بحث إعلانات عالمي في 195+ دولة حول العالم',
      'خريطة التشبع (أخضر / أصفر / أحمر)',
      'حاسبة ربح COD الدقيقة لكل دولة',
      'المفضلة ومجموعات الإعلانات',
      'متتبع تغيّر الأسعار الحقيقي',
    ],
    en: [
      'Global Ad Search across 195+ countries worldwide',
      'Saturation Map (Green / Yellow / Red)',
      'Accurate COD Profit Calculator per country',
      'Favorites & Ad Collections',
      'Real Price Tracker',
    ],
  },
  PRO: {
    ar: [
      'كل مميزات باقة البداية',
      'استوديو الإعلانات (سكربتات 15/30/60 ثانية)',
      'توقع التريند (مؤشر الانفجار خلال 14 يوم)',
      'تنبيهات واتساب ومراقبة 20 منافس',
      'جاسوس المعلنين والمنافسين ومكتشف الموردين',
    ],
    en: [
      'Everything in Starter',
      'AI Ad Studio (15s/30s/60s scripts)',
      'Trend Predictor (14-day breakout score)',
      'WhatsApp Alerts & Track 20 Competitors',
      'Advertiser & Competitor Spy & Supplier Finder',
    ],
  },
  AGENCY: {
    ar: [
      'كل مميزات الباقة الاحترافية',
      'وضع White Label باسم وكالتك',
      '10 حسابات فرعية للفريق',
      'تقارير PDF احترافية باللغة العربية',
      'إدارة المتاجر المتعددة',
    ],
    en: [
      'Everything in Pro',
      'White Label Agency Mode',
      '10 Team Sub-Accounts',
      'Professional Arabic PDF Reports',
      'Multi-Store Manager',
    ],
  },
};

export const DEFAULT_PLANS: PlanRecord[] = [
  {
    id: 'STARTER',
    name_ar: 'البداية (Starter)',
    name_en: 'Starter',
    enabled: true,
    ai_credits: CANONICAL_AI_CREDITS.STARTER,
    prices: {
      EGP: CANONICAL_EGP_PRICES.STARTER,
      USD: 0,
      SAR: 0,
      AED: 0,
      MAD: 0,
      DZD: 0,
      TND: 0,
      KWD: 0,
      QAR: 0,
      BHD: 0,
      OMR: 0,
      JOD: 0,
      IQD: 0,
    },
    features_ar: [...CANONICAL_PLAN_FEATURES.STARTER.ar],
    features_en: [...CANONICAL_PLAN_FEATURES.STARTER.en],
  },
  {
    id: 'PRO',
    name_ar: 'الاحترافية (Pro)',
    name_en: 'Pro',
    enabled: true,
    ai_credits: CANONICAL_AI_CREDITS.PRO,
    prices: {
      EGP: CANONICAL_EGP_PRICES.PRO,
      USD: 0,
      SAR: 0,
      AED: 0,
      MAD: 0,
      DZD: 0,
      TND: 0,
      KWD: 0,
      QAR: 0,
      BHD: 0,
      OMR: 0,
      JOD: 0,
      IQD: 0,
    },
    features_ar: [...CANONICAL_PLAN_FEATURES.PRO.ar],
    features_en: [...CANONICAL_PLAN_FEATURES.PRO.en],
  },
  {
    id: 'AGENCY',
    name_ar: 'الوكالات (Agency)',
    name_en: 'Agency',
    enabled: true,
    ai_credits: CANONICAL_AI_CREDITS.AGENCY,
    prices: {
      EGP: CANONICAL_EGP_PRICES.AGENCY,
      USD: 0,
      SAR: 0,
      AED: 0,
      MAD: 0,
      DZD: 0,
      TND: 0,
      KWD: 0,
      QAR: 0,
      BHD: 0,
      OMR: 0,
      JOD: 0,
      IQD: 0,
    },
    features_ar: [...CANONICAL_PLAN_FEATURES.AGENCY.ar],
    features_en: [...CANONICAL_PLAN_FEATURES.AGENCY.en],
  },
];

export type StrictDashboardTabId =
  | 'search'
  | 'saturation'
  | 'cod-profit'
  | 'favorites'
  | 'price-tracker'
  | 'ai-studio'
  | 'trend-predictor'
  | 'alerts'
  | 'influencers'
  | 'suppliers'
  | 'white-label'
  | 'team-accounts'
  | 'arabic-pdf'
  | 'multi-store';

export const STRICT_PLAN_TABS: Record<PlanId, StrictDashboardTabId[]> = {
  STARTER: ['search', 'saturation', 'cod-profit', 'favorites', 'price-tracker'],
  PRO: [
    'search',
    'saturation',
    'cod-profit',
    'favorites',
    'price-tracker',
    'ai-studio',
    'trend-predictor',
    'alerts',
    'influencers',
    'suppliers',
  ],
  AGENCY: [
    'search',
    'saturation',
    'cod-profit',
    'favorites',
    'price-tracker',
    'ai-studio',
    'trend-predictor',
    'alerts',
    'influencers',
    'suppliers',
    'white-label',
    'team-accounts',
    'arabic-pdf',
    'multi-store',
  ],
};

export function getAllowedTabsForPlan(
  effectivePlan: 'NONE' | PlanId,
  isAdmin: boolean
): StrictDashboardTabId[] {
  if (isAdmin || effectivePlan === 'AGENCY') {
    return STRICT_PLAN_TABS.AGENCY;
  }
  if (effectivePlan === 'PRO') {
    return STRICT_PLAN_TABS.PRO;
  }
  if (effectivePlan === 'STARTER') {
    return STRICT_PLAN_TABS.STARTER;
  }
  return [];
}

export function isTabAllowedForPlan(
  tabId: StrictDashboardTabId,
  effectivePlan: 'NONE' | PlanId,
  isAdmin: boolean
): boolean {
  return getAllowedTabsForPlan(effectivePlan, isAdmin).includes(tabId);
}

export function computeUsdPriceFromEgp(
  egpPrice: number,
  usdRate: number | null | undefined
): number | null {
  if (
    typeof egpPrice !== 'number' ||
    !Number.isFinite(egpPrice) ||
    egpPrice <= 0 ||
    typeof usdRate !== 'number' ||
    !Number.isFinite(usdRate) ||
    usdRate <= 0
  ) {
    return null;
  }
  return Number((egpPrice / usdRate).toFixed(2));
}

export function formatUsdBadgeValue(usdAmount: number | null): string {
  if (usdAmount === null) return '$ ...';
  const formatted = Number.isInteger(usdAmount)
    ? usdAmount.toLocaleString('en-US')
    : usdAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `$${formatted}`;
}

export function formatDualPlanPrice(
  egpPrice: number,
  usdRate: number | null | undefined,
  primaryCurrency: 'EGP' | 'USD' = 'EGP'
): string {
  const egpPart = `${egpPrice.toLocaleString('en-US')} EGP`;
  const usdAmount = computeUsdPriceFromEgp(egpPrice, usdRate);
  const usdPart = formatUsdBadgeValue(usdAmount);
  return primaryCurrency === 'USD' ? `${usdPart} USD / ${egpPart}` : `${egpPart} / ${usdPart}`;
}

export function normalizeStrictPlanRecord(
  plan: Partial<PlanRecord> & { id: PlanId },
  usdRate?: number | null
): PlanRecord {
  const base = DEFAULT_PLANS.find((d) => d.id === plan.id) ?? DEFAULT_PLANS[0];
  const egpPrice = CANONICAL_EGP_PRICES[plan.id];
  const usdPrice = computeUsdPriceFromEgp(egpPrice, usdRate) ?? 0;

  return {
    id: plan.id,
    name_ar: plan.name_ar || base.name_ar,
    name_en: plan.name_en || base.name_en,
    enabled: plan.enabled ?? true,
    ai_credits: CANONICAL_AI_CREDITS[plan.id],
    prices: {
      ...base.prices,
      ...(plan.prices || {}),
      EGP: egpPrice,
      USD: usdPrice,
    },
    features_ar: [...CANONICAL_PLAN_FEATURES[plan.id].ar],
    features_en: [...CANONICAL_PLAN_FEATURES[plan.id].en],
  };
}

export function formatCurrencyPrice(amount: number, currency: CurrencyCode): string {
  if (currency === 'USD') {
    return `$${amount.toLocaleString('en-US')} USD`;
  }
  return `${amount.toLocaleString('en-US')} ${currency}`;
}

export function buildWhatsAppSubscribeUrl(params: {
  whatsappNumber: string;
  userName?: string;
  userGmail?: string;
  planName: string;
  priceText: string;
  countryName: string;
}): string {
  const cleanNumber = params.whatsappNumber.replace(/[^0-9]/g, '') || '201000000000';
  const name = params.userName?.trim() || 'عميل سوق سباي';
  const gmail = params.userGmail?.trim() || 'غير مسجل بعد';
  const message = `أهلاً، الاسم: ${name}، البريد: ${gmail}، أريد الاشتراك في باقة ${params.planName} بسعر ${params.priceText}، من ${params.countryName}`;
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(message)}`;
}

export interface DiscountValidationInput {
  code: string;
  discount_percent: number;
  expires_at: string;
  max_uses: number;
  used_count: number;
  active: boolean;
}

export function applyDiscountCode(
  baseAmount: number,
  discount: DiscountValidationInput | null,
  nowMs = Date.now()
): { valid: boolean; finalAmount: number; savedAmount: number; reason?: string } {
  if (!discount) {
    return { valid: false, finalAmount: baseAmount, savedAmount: 0, reason: 'كود الخصم غير موجود' };
  }
  if (!discount.active) {
    return { valid: false, finalAmount: baseAmount, savedAmount: 0, reason: 'كود الخصم غير مفعل' };
  }
  if (discount.used_count >= discount.max_uses) {
    return { valid: false, finalAmount: baseAmount, savedAmount: 0, reason: 'تم استهلاك الحد الأقصى للكود' };
  }
  const expMs = Date.parse(discount.expires_at);
  if (!Number.isNaN(expMs) && expMs < nowMs) {
    return { valid: false, finalAmount: baseAmount, savedAmount: 0, reason: 'انتهت صلاحية كود الخصم' };
  }
  const pct = Math.min(100, Math.max(1, discount.discount_percent));
  const savedAmount = Number(((baseAmount * pct) / 100).toFixed(2));
  const finalAmount = Math.max(0, Number((baseAmount - savedAmount).toFixed(2)));
  return { valid: true, finalAmount, savedAmount };
}
