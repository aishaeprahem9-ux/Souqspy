import React, { useMemo, useState } from 'react';
import {
  COD_UNAVAILABLE_MSG_AR,
  COD_UNAVAILABLE_MSG_EN,
  calculateCodProfit,
  calculatePrepaidProfit,
  compareCountriesForCod,
  getCodCountryDefaults,
} from '../../utils/codProfit';
import { getGlobalCountry } from '../../utils/globalCountries';
import { GlobalCountrySelect } from '../GlobalCountrySelect';
import { SupplierFinderPanel } from './SupplierFinderPanel';
import type { Language, UserProfile } from '../../types';

interface CodCalculatorsModuleProps {
  activeSubTab: 'cod-profit' | 'suppliers';
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  onCreditsUpdated?: (nextCredits?: number) => void;
}

export const CodCalculatorsModule: React.FC<CodCalculatorsModuleProps> = ({
  activeSubTab,
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  onCreditsUpdated,
}) => {
  const isRtl = lang === 'ar' || lang === 'ur' || lang === 'fa';

  const [codCountry, setCodCountry] = useState(user.country || 'EG');
  const initialDef = useMemo(() => getCodCountryDefaults(user.country || 'EG'), [user.country]);
  const [sellingPrice, setSellingPrice] = useState(Math.round(35 * initialDef.fxPerUsd));
  const [supplierCost, setSupplierCost] = useState(Math.round(10 * initialDef.fxPerUsd));
  const [shippingCost, setShippingCost] = useState(initialDef.shippingCost);
  const [returnRate, setReturnRate] = useState(initialDef.returnRatePercent);
  const [cpa, setCpa] = useState(Math.round(5 * initialDef.fxPerUsd));
  const [gatewayFeePct, setGatewayFeePct] = useState(initialDef.gatewayFeePercent);

  const activeDef = useMemo(() => getCodCountryDefaults(codCountry), [codCountry]);

  const codResult = useMemo(
    () =>
      calculateCodProfit({
        sellingPrice,
        supplierCost,
        shippingCost,
        returnRatePercent: returnRate,
        cpa,
        codFee: activeDef.codFeeLocal,
      }),
    [sellingPrice, supplierCost, shippingCost, returnRate, cpa, activeDef.codFeeLocal]
  );

  const prepaidResult = useMemo(
    () =>
      calculatePrepaidProfit({
        sellingPrice,
        supplierCost,
        shippingCost,
        cpa,
        gatewayFeePercent: gatewayFeePct,
        gatewayFeeFixed: activeDef.gatewayFeeFixedLocal,
        refundRatePercent: activeDef.codAvailable ? 3 : returnRate,
      }),
    [sellingPrice, supplierCost, shippingCost, cpa, gatewayFeePct, activeDef.gatewayFeeFixedLocal, activeDef.codAvailable, returnRate]
  );

  const countryComparison = useMemo(() => compareCountriesForCod(35, 10, 5), []);

  const handleCountryChange = (code: string) => {
    setCodCountry(code);
    const def = getCodCountryDefaults(code);
    setShippingCost(def.shippingCost);
    setReturnRate(def.returnRatePercent);
    setGatewayFeePct(def.gatewayFeePercent);
    setSellingPrice(Math.round(35 * def.fxPerUsd * 100) / 100);
    setSupplierCost(Math.round(10 * def.fxPerUsd * 100) / 100);
    setCpa(Math.round(5 * def.fxPerUsd * 100) / 100);
  };

  if (activeSubTab === 'cod-profit') {
    const activeCountry = getGlobalCountry(codCountry);
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {lang === 'ar'
                  ? 'حاسبة الأرباح العالمية (COD & Prepaid — 195+ دولة)'
                  : 'Global Profit Calculator (COD & Prepaid — 195+ Countries)'}
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                {lang === 'ar'
                  ? 'احسب صافي الربح للدفع عند الاستلام (COD) والدفع المسبق (Stripe / PayPal) لجميع دول العالم.'
                  : 'Real net margin math for COD and Prepaid (Stripe / PayPal fees) across all 195+ countries.'}
              </p>
            </div>
            <div className="w-64">
              <GlobalCountrySelect value={codCountry} onChange={handleCountryChange} lang={lang} />
            </div>
          </div>

          {!activeDef.codAvailable && (
            <div
              data-testid="cod-unavailable-notice"
              className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold"
            >
              {lang === 'ar' ? COD_UNAVAILABLE_MSG_AR : COD_UNAVAILABLE_MSG_EN}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {isRtl ? `سعر البيع (${activeDef.currency})` : `Selling Price (${activeDef.currency})`}
              </label>
              <input
                type="number"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {isRtl ? `تكلفة المورد (${activeDef.currency})` : `Supplier Cost (${activeDef.currency})`}
              </label>
              <input
                type="number"
                value={supplierCost}
                onChange={(e) => setSupplierCost(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {isRtl ? `الشحن (${activeDef.currency})` : `Shipping (${activeDef.currency})`}
              </label>
              <input
                type="number"
                value={shippingCost}
                onChange={(e) => setShippingCost(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {isRtl ? 'نسبة المرتجع (%)' : 'Return Rate (%)'}
              </label>
              <input
                type="number"
                value={returnRate}
                onChange={(e) => setReturnRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {isRtl ? `الإعلان CPA (${activeDef.currency})` : `Ad CPA (${activeDef.currency})`}
              </label>
              <input
                type="number"
                value={cpa}
                onChange={(e) => setCpa(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                {isRtl ? 'رسوم Stripe/PayPal (%)' : 'Stripe/PayPal Fee (%)'}
              </label>
              <input
                type="number"
                step="0.1"
                value={gatewayFeePct}
                onChange={(e) => setGatewayFeePct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Prepaid Profit Card (Always available globally) */}
            <div
              data-testid="prepaid-profit-card"
              className="p-5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2"
            >
              <div className="text-xs font-extrabold text-emerald-800">
                {lang === 'ar'
                  ? `💳 ربح الدفع المسبق (Prepaid — ${activeCountry.flag} ${activeCountry.nameAr})`
                  : `💳 Prepaid Profit (${activeCountry.flag} ${activeCountry.nameEn})`}
              </div>
              <div className="text-3xl font-extrabold font-mono text-emerald-900">
                {prepaidResult.profitPerOrder.toLocaleString('en-US')} {activeDef.currency}
              </div>
              <div className="text-xs text-slate-700 font-semibold flex flex-wrap gap-3">
                <span>
                  {isRtl ? 'الهامش:' : 'Margin:'} {prepaidResult.marginPercent}%
                </span>
                <span>
                  {isRtl ? 'رسوم البوابة:' : 'Gateway Fee:'} {prepaidResult.gatewayFeePerOrder} {activeDef.currency}
                </span>
                <span>
                  {isRtl ? 'التعادل:' : 'Break-even:'} {prepaidResult.breakEvenPrice} {activeDef.currency}
                </span>
              </div>
            </div>

            {/* COD Profit Card */}
            <div
              data-testid="cod-profit-card"
              className={`p-5 rounded-xl border space-y-2 ${
                activeDef.codAvailable
                  ? 'bg-slate-50 border-slate-200'
                  : 'bg-slate-100/70 border-slate-200 opacity-75'
              }`}
            >
              <div className="text-xs font-extrabold text-slate-800">
                {lang === 'ar'
                  ? `🚚 ربح الدفع عند الاستلام (COD)`
                  : `🚚 Cash on Delivery (COD) Profit`}
              </div>
              {activeDef.codAvailable ? (
                <>
                  <div className="text-3xl font-extrabold font-mono text-slate-900">
                    {codResult.profitPerOrder.toLocaleString('en-US')} {activeDef.currency}
                  </div>
                  <div className="text-xs text-slate-700 font-semibold flex flex-wrap gap-3">
                    <span>{isRtl ? 'الهامش:' : 'Margin:'} {codResult.marginPercent}%</span>
                    <span>{isRtl ? 'نسبة التسليم:' : 'Delivery:'} {codResult.deliveryRate}%</span>
                    <span>{isRtl ? 'التعادل:' : 'Break-even:'} {codResult.breakEvenPrice} {activeDef.currency}</span>
                  </div>
                </>
              ) : (
                <div className="text-sm font-bold text-slate-600 pt-2">
                  {lang === 'ar' ? COD_UNAVAILABLE_MSG_AR : COD_UNAVAILABLE_MSG_EN}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Regional Comparison Table */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-extrabold text-slate-900">
            {isRtl ? 'مقارنة الربحية عبر الأسواق الرئيسية (COD Benchmark)' : 'Key Markets COD Benchmark'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-xs">
                  <th className="text-start py-2 px-3">{isRtl ? 'الدولة' : 'Country'}</th>
                  <th className="text-start py-2 px-3">{isRtl ? 'الشحن' : 'Shipping'}</th>
                  <th className="text-start py-2 px-3">{isRtl ? 'المرتجع' : 'Return %'}</th>
                  <th className="text-start py-2 px-3">{isRtl ? 'ربح الطلب ($)' : 'Profit / Order ($)'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {countryComparison.map((row) => {
                  const c = getGlobalCountry(row.countryCode);
                  return (
                    <tr key={row.countryCode} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-bold text-slate-900">
                        {c.flag} {isRtl ? c.nameAr : c.nameEn}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        {row.shippingCostLocal} {row.currency}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">{row.returnRatePercent}%</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">
                        ${row.profitPerOrderUsd}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <SupplierFinderPanel
      lang={lang}
      user={user}
      isAdmin={isAdmin}
      hasUnlimitedCredits={hasUnlimitedCredits}
      liveCredits={liveCredits}
      onCreditsUpdated={onCreditsUpdated}
    />
  );
};
