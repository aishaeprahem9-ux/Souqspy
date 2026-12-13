import {
  GLOBAL_FX_PER_USD,
  getGlobalCountry,
  getLocalCurrencyForCountry,
} from './globalCountries';

export interface CodCountryDefault {
  countryCode: string;
  currency: string;
  shippingCost: number;
  returnRatePercent: number;
  fxPerUsd: number;
  codAvailable: boolean;
  codFeeLocal: number;
  gatewayFeePercent: number; // Stripe / PayPal %
  gatewayFeeFixedLocal: number; // Stripe / PayPal fixed fee
}

export const COD_COUNTRY_DEFAULTS: Record<string, CodCountryDefault> = {
  EG: { countryCode: 'EG', currency: 'EGP', shippingCost: 60, returnRatePercent: 30, fxPerUsd: 48, codAvailable: true, codFeeLocal: 15, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 15 },
  SA: { countryCode: 'SA', currency: 'SAR', shippingCost: 25, returnRatePercent: 15, fxPerUsd: 3.75, codAvailable: true, codFeeLocal: 10, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 1.5 },
  AE: { countryCode: 'AE', currency: 'AED', shippingCost: 20, returnRatePercent: 12, fxPerUsd: 3.67, codAvailable: true, codFeeLocal: 10, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 1.5 },
  MA: { countryCode: 'MA', currency: 'MAD', shippingCost: 30, returnRatePercent: 40, fxPerUsd: 10, codAvailable: true, codFeeLocal: 10, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 3 },
  DZ: { countryCode: 'DZ', currency: 'DZD', shippingCost: 400, returnRatePercent: 35, fxPerUsd: 135, codAvailable: true, codFeeLocal: 100, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 40 },
  TN: { countryCode: 'TN', currency: 'TND', shippingCost: 8, returnRatePercent: 30, fxPerUsd: 3.1, codAvailable: true, codFeeLocal: 2, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 1 },
  JO: { countryCode: 'JO', currency: 'JOD', shippingCost: 3, returnRatePercent: 20, fxPerUsd: 0.71, codAvailable: true, codFeeLocal: 1, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 0.25 },
  IQ: { countryCode: 'IQ', currency: 'IQD', shippingCost: 5000, returnRatePercent: 25, fxPerUsd: 1310, codAvailable: true, codFeeLocal: 1000, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 400 },
  KW: { countryCode: 'KW', currency: 'KWD', shippingCost: 2, returnRatePercent: 15, fxPerUsd: 0.31, codAvailable: true, codFeeLocal: 0.5, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 0.1 },
  QA: { countryCode: 'QA', currency: 'QAR', shippingCost: 20, returnRatePercent: 15, fxPerUsd: 3.64, codAvailable: true, codFeeLocal: 10, gatewayFeePercent: 2.9, gatewayFeeFixedLocal: 1.5 },
};

// Countries where COD is commonly supported (Arab League + selected emerging markets)
const COD_SUPPORTED_EXTRA = new Set([
  'BH', 'OM', 'YE', 'LB', 'SY', 'PS', 'SD', 'LY', 'MR', 'SO', 'DJ', 'KM',
  'IN', 'PK', 'BD', 'ID', 'PH', 'VN', 'TH', 'NG', 'KE', 'GH', 'RO', 'BG', 'PL', 'HU', 'CZ', 'GR', 'IT', 'ES', 'TR',
]);

export const COD_UNAVAILABLE_MSG_AR = 'COD غير متاح في هذه الدولة، الربح محسوب على الدفع المسبق';
export const COD_UNAVAILABLE_MSG_EN = 'COD is not available in this country; profit is calculated for Prepaid orders.';

export function getCodCountryDefaults(countryCode: string): CodCountryDefault {
  const upper = String(countryCode || 'EG').trim().toUpperCase();
  if (COD_COUNTRY_DEFAULTS[upper]) return COD_COUNTRY_DEFAULTS[upper];

  const global = getGlobalCountry(upper);
  const currency = getLocalCurrencyForCountry(upper);
  const fxPerUsd = GLOBAL_FX_PER_USD[currency] || 1;
  const codAvailable = Boolean(global.isArab || COD_SUPPORTED_EXTRA.has(upper));

  // Sensible region-based shipping estimates in USD converted to local currency
  const baseShippingUsd =
    global.region === 'north_america' ? 6.5 :
    global.region === 'europe' ? 5.5 :
    global.region === 'oceania' ? 7.5 :
    global.region === 'south_america' ? 6.0 :
    global.region === 'asia' ? 4.5 :
    5.0;

  return {
    countryCode: upper,
    currency,
    shippingCost: Number((baseShippingUsd * fxPerUsd).toFixed(2)),
    returnRatePercent: codAvailable ? 22 : 3,
    fxPerUsd,
    codAvailable,
    codFeeLocal: codAvailable ? Number((1.5 * fxPerUsd).toFixed(2)) : 0,
    gatewayFeePercent: 2.9,
    gatewayFeeFixedLocal: Number((0.3 * fxPerUsd).toFixed(2)),
  };
}

export interface CodProfitInput {
  sellingPrice: number;
  supplierCost: number;
  shippingCost: number;
  returnRatePercent: number;
  cpa?: number;
  codFee?: number;
}

export interface CodProfitOutput {
  deliveryRate: number;
  deliveredOrdersPer100: number;
  returnedOrdersPer100: number;
  revenuePer100Orders: number;
  totalCostPer100Orders: number;
  profitPerOrder: number;
  profitPer100Orders: number;
  breakEvenPrice: number;
  marginPercent: number;
}

export function calculateCodProfit(input: CodProfitInput): CodProfitOutput {
  const sellingPrice = Math.max(0, input.sellingPrice);
  const supplierCost = Math.max(0, input.supplierCost);
  const shippingCost = Math.max(0, input.shippingCost);
  const returnRate = Math.min(99, Math.max(0, input.returnRatePercent)) / 100;
  const cpa = Math.max(0, input.cpa || 0);
  const codFee = Math.max(0, input.codFee || 0);

  const deliveryRate = 1 - returnRate;
  const deliveredOrdersPer100 = Math.round(deliveryRate * 100);
  const returnedOrdersPer100 = 100 - deliveredOrdersPer100;

  const revenuePer100Orders = Number((deliveredOrdersPer100 * sellingPrice).toFixed(2));
  const totalCostPer100Orders = Number(
    (deliveredOrdersPer100 * (supplierCost + codFee) + 100 * shippingCost + 100 * cpa).toFixed(2)
  );
  const profitPer100Orders = Number((revenuePer100Orders - totalCostPer100Orders).toFixed(2));
  const profitPerOrder = Number((profitPer100Orders / 100).toFixed(2));

  const breakEvenPrice =
    deliveryRate > 0
      ? Number((supplierCost + codFee + (shippingCost + cpa) / deliveryRate).toFixed(2))
      : 0;

  const marginPercent =
    revenuePer100Orders > 0
      ? Number(((profitPer100Orders / revenuePer100Orders) * 100).toFixed(1))
      : 0;

  return {
    deliveryRate: Number((deliveryRate * 100).toFixed(1)),
    deliveredOrdersPer100,
    returnedOrdersPer100,
    revenuePer100Orders,
    totalCostPer100Orders,
    profitPerOrder,
    profitPer100Orders,
    breakEvenPrice,
    marginPercent,
  };
}

export interface PrepaidProfitInput {
  sellingPrice: number;
  supplierCost: number;
  shippingCost: number;
  cpa?: number;
  gatewayFeePercent?: number;
  gatewayFeeFixed?: number;
  refundRatePercent?: number;
}

export interface PrepaidProfitOutput {
  gatewayFeePerOrder: number;
  profitPerOrder: number;
  profitPer100Orders: number;
  marginPercent: number;
  breakEvenPrice: number;
}

export function calculatePrepaidProfit(input: PrepaidProfitInput): PrepaidProfitOutput {
  const sellingPrice = Math.max(0, input.sellingPrice);
  const supplierCost = Math.max(0, input.supplierCost);
  const shippingCost = Math.max(0, input.shippingCost);
  const cpa = Math.max(0, input.cpa || 0);
  const feePct = Math.max(0, input.gatewayFeePercent ?? 2.9) / 100;
  const feeFixed = Math.max(0, input.gatewayFeeFixed ?? 0.3);
  const refundRate = Math.min(95, Math.max(0, input.refundRatePercent ?? 3)) / 100;

  const gatewayFeePerOrder = Number((sellingPrice * feePct + feeFixed).toFixed(2));
  const netRevenuePerOrder = sellingPrice * (1 - refundRate);
  const totalCostPerOrder = supplierCost + shippingCost + cpa + gatewayFeePerOrder;
  const profitPerOrder = Number((netRevenuePerOrder - totalCostPerOrder).toFixed(2));
  const profitPer100Orders = Number((profitPerOrder * 100).toFixed(2));
  const marginPercent =
    sellingPrice > 0 ? Number(((profitPerOrder / sellingPrice) * 100).toFixed(1)) : 0;
  const denom = 1 - refundRate - feePct;
  const breakEvenPrice =
    denom > 0 ? Number(((supplierCost + shippingCost + cpa + feeFixed) / denom).toFixed(2)) : 0;

  return {
    gatewayFeePerOrder,
    profitPerOrder,
    profitPer100Orders,
    marginPercent,
    breakEvenPrice,
  };
}

export interface CountryComparisonRow {
  countryCode: string;
  currency: string;
  profitPerOrderLocal: number;
  profitPerOrderUsd: number;
  returnRatePercent: number;
  shippingCostLocal: number;
}

export function compareCountriesForCod(
  sellingPriceUsd: number,
  supplierCostUsd: number,
  cpaUsd: number
): CountryComparisonRow[] {
  return Object.values(COD_COUNTRY_DEFAULTS)
    .map((def) => {
      const sellingLocal = sellingPriceUsd * def.fxPerUsd;
      const supplierLocal = supplierCostUsd * def.fxPerUsd;
      const cpaLocal = cpaUsd * def.fxPerUsd;
      const res = calculateCodProfit({
        sellingPrice: sellingLocal,
        supplierCost: supplierLocal,
        shippingCost: def.shippingCost,
        returnRatePercent: def.returnRatePercent,
        cpa: cpaLocal,
      });
      return {
        countryCode: def.countryCode,
        currency: def.currency,
        profitPerOrderLocal: res.profitPerOrder,
        profitPerOrderUsd: Number((res.profitPerOrder / def.fxPerUsd).toFixed(2)),
        returnRatePercent: def.returnRatePercent,
        shippingCostLocal: def.shippingCost,
      };
    })
    .sort((a, b) => b.profitPerOrderUsd - a.profitPerOrderUsd);
}

export interface CampaignInput {
  dailyBudget: number;
  cpm: number;
  ctrPercent: number;
  conversionRatePercent: number;
  profitBeforeAdPerOrder: number;
}

export interface CampaignOutput {
  impressionsPerDay: number;
  clicksPerDay: number;
  ordersPerDay: number;
  costPerOrder: number;
  netProfitPerDay: number;
  netProfitPerMonth: number;
}

export function calculateCampaignMetrics(input: CampaignInput): CampaignOutput {
  const dailyBudget = Math.max(0, input.dailyBudget);
  const cpm = Math.max(0.01, input.cpm);
  const ctr = Math.max(0, input.ctrPercent) / 100;
  const cvr = Math.max(0, input.conversionRatePercent) / 100;

  const impressionsPerDay = Math.round((dailyBudget / cpm) * 1000);
  const clicksPerDay = Number((impressionsPerDay * ctr).toFixed(1));
  const ordersPerDay = Number((clicksPerDay * cvr).toFixed(2));
  const costPerOrder = ordersPerDay > 0 ? Number((dailyBudget / ordersPerDay).toFixed(2)) : 0;
  const netProfitPerDay = Number(
    (ordersPerDay * input.profitBeforeAdPerOrder - dailyBudget).toFixed(2)
  );
  const netProfitPerMonth = Number((netProfitPerDay * 30).toFixed(2));

  return {
    impressionsPerDay,
    clicksPerDay,
    ordersPerDay,
    costPerOrder,
    netProfitPerDay,
    netProfitPerMonth,
  };
}
