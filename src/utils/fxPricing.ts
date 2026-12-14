export const FIXED_USD_PLAN_PRICES = {
  STARTER: 19,
  PRO: 48,
  AGENCY: 140,
} as const;

export const FX_SAFETY_MARGIN_EGP = 2 as const;
export const EGP_ROUNDING_STEP = 10 as const;

export type BillingPlanKey = 'STARTER' | 'PRO' | 'AGENCY';

export interface DynamicEgpPrices {
  STARTER: number;
  PRO: number;
  AGENCY: number;
}

export interface FxRateSnapshot {
  rawApiRate: number;
  effectiveRate: number;
  marginEgp: number;
  pricesEgp: DynamicEgpPrices;
  pricesUsd: typeof FIXED_USD_PLAN_PRICES;
  sourceUrl: string;
  updatedAt: string;
  stale: boolean;
  alertMessageAr: string | null;
}

/**
 * Adds 2 EGP volatility buffer to the raw USD->EGP rate and rounds each plan price
 * to the nearest 10 EGP (e.g., 19 * 51 = 969 -> 970).
 */
export function computeEffectiveUsdToEgp(rawApiRate: number, marginEgp: number = FX_SAFETY_MARGIN_EGP): number {
  const safeRaw = typeof rawApiRate === 'number' && Number.isFinite(rawApiRate) && rawApiRate > 0 ? rawApiRate : 49;
  return Math.round((safeRaw + marginEgp) * 100) / 100;
}

export function roundToNearestTenEgp(amount: number): number {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  return Math.round(amount / EGP_ROUNDING_STEP) * EGP_ROUNDING_STEP;
}

export function computeDynamicEgpPrices(rawApiRate: number): {
  effectiveRate: number;
  pricesEgp: DynamicEgpPrices;
} {
  const effectiveRate = computeEffectiveUsdToEgp(rawApiRate);
  return {
    effectiveRate,
    pricesEgp: {
      STARTER: roundToNearestTenEgp(FIXED_USD_PLAN_PRICES.STARTER * effectiveRate),
      PRO: roundToNearestTenEgp(FIXED_USD_PLAN_PRICES.PRO * effectiveRate),
      AGENCY: roundToNearestTenEgp(FIXED_USD_PLAN_PRICES.AGENCY * effectiveRate),
    },
  };
}

export function getPlanDisplayNameAr(planId: BillingPlanKey): string {
  switch (planId) {
    case 'STARTER':
      return 'الباقة الأساسية (Basic)';
    case 'PRO':
      return 'الباقة برو (Pro)';
    case 'AGENCY':
      return 'باقة وكالة (Agency)';
  }
}

export function getPlanDisplayNameEn(planId: BillingPlanKey): string {
  switch (planId) {
    case 'STARTER':
      return 'Basic';
    case 'PRO':
      return 'Pro';
    case 'AGENCY':
      return 'Agency';
  }
}

export function resolvePlanFromUsdAmount(usdAmount: number): BillingPlanKey | null {
  const rounded = Math.round(usdAmount);
  if (rounded === FIXED_USD_PLAN_PRICES.STARTER) return 'STARTER';
  if (rounded === FIXED_USD_PLAN_PRICES.PRO) return 'PRO';
  if (rounded === FIXED_USD_PLAN_PRICES.AGENCY) return 'AGENCY';
  return null;
}

export function computeExtendedExpiryIso(currentExpiryIso: string | null | undefined, daysToAdd = 30, nowMs = Date.now()): string {
  const existingMs = currentExpiryIso ? Date.parse(currentExpiryIso) : NaN;
  const baseMs = Number.isFinite(existingMs) && existingMs > nowMs ? existingMs : nowMs;
  return new Date(baseMs + daysToAdd * 24 * 60 * 60 * 1000).toISOString();
}
