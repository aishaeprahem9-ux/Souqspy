import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Clock,
  Globe,
  Info,
  Loader2,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { formatCreditsDecimal } from '../../utils/adStudio';
import {
  TREND_ALL_COUNTRIES_CODE,
  TREND_PREDICTOR_CREDIT_COST,
  getTrendCountryOption,
  type ProductTrendForecast,
  type RealTrendCalculationResult,
} from '../../utils/trendPredictor';
import { calculateTrendForecastClient } from '../../services/apiClient';
import { GlobalCountrySelect } from '../GlobalCountrySelect';
import type { Language, RealAdDoc, UserProfile } from '../../types';

interface TrendPredictorPanelProps {
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  ads: RealAdDoc[];
  onCreditsUpdated?: (remainingCredits?: number) => void;
  initialCountry?: string;
  initialResult?: RealTrendCalculationResult | null;
  onCalculateOverride?: (country: string) => Promise<{
    ok: boolean;
    result?: RealTrendCalculationResult;
    creditsDeducted?: number;
    remainingCredits?: number;
    unlimited?: boolean;
    error?: string;
  }>;
}

function getPredictionBadgeStyle(level: ProductTrendForecast['predictionLevel']): string {
  switch (level) {
    case 'exploding':
      return 'bg-orange-50 text-orange-800 border-orange-200';
    case 'rising':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'stable':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'declining':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function getScoreBarStyle(level: ProductTrendForecast['predictionLevel']): string {
  switch (level) {
    case 'exploding':
      return 'bg-orange-500';
    case 'rising':
      return 'bg-emerald-600';
    case 'stable':
      return 'bg-sky-500';
    case 'declining':
    default:
      return 'bg-slate-400';
  }
}

export const TrendPredictorPanel: React.FC<TrendPredictorPanelProps> = ({
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  ads,
  onCreditsUpdated,
  initialCountry,
  initialResult = null,
  onCalculateOverride,
}) => {
  const isRtl = lang === 'ar';
  const unlimited = Boolean(isAdmin || hasUnlimitedCredits || user.ai_unlimited);
  const currentBalance =
    typeof liveCredits === 'number' && Number.isFinite(liveCredits)
      ? liveCredits
      : Math.max(0, Number(user.ai_credits) || 0);
  const balanceAfterCost = Math.max(0, Math.round((currentBalance - TREND_PREDICTOR_CREDIT_COST) * 100) / 100);

  const defaultCountry = useMemo(() => {
    if (initialCountry) return getTrendCountryOption(initialCountry).code;
    return user.country ? getTrendCountryOption(user.country).code : 'ALL';
  }, [initialCountry, user.country]);

  const [selectedCountry, setSelectedCountry] = useState<string>(defaultCountry);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<RealTrendCalculationResult | null>(initialResult);
  const [deductionNote, setDeductionNote] = useState<string | null>(null);

  const selectedCountryOption = useMemo(
    () => getTrendCountryOption(selectedCountry),
    [selectedCountry]
  );

  // Instant live count from currently synced ads so user sees real database coverage before/during query
  const localSyncedCount = useMemo(() => {
    if (selectedCountry === TREND_ALL_COUNTRIES_CODE) return ads.length;
    return ads.filter((a) => String(a.country || '').toUpperCase() === selectedCountry).length;
  }, [ads, selectedCountry]);

  const handleCountryChange = (nextCode: string) => {
    setSelectedCountry(nextCode);
    setResult(null);
    setErrorMsg(null);
    setDeductionNote(null);
  };

  const executeCalculation = async (countryOverride?: string) => {
    if (loading) return;
    const targetCountry = countryOverride || selectedCountry;
    setLoading(true);
    setErrorMsg(null);
    setDeductionNote(null);

    const res = onCalculateOverride
      ? await onCalculateOverride(targetCountry)
      : await calculateTrendForecastClient({
          user,
          isAdmin,
          country: targetCountry,
          cachedAds: ads,
        });

    setLoading(false);

    if (!res.ok || !res.result) {
      const errText = 'error' in res ? res.error : undefined;
      setErrorMsg(
        errText ||
          (isRtl ? 'تعذر إتمام حساب التريند الآن، حاول مرة أخرى.' : 'Unable to calculate trend forecast right now.')
      );
      return;
    }

    setResult(res.result);

    if (res.result.status === 'insufficient_data') {
      setDeductionNote(null);
      return;
    }

    if (!res.unlimited && typeof res.remainingCredits === 'number') {
      onCreditsUpdated?.(res.remainingCredits);
      setDeductionNote(
        isRtl
          ? `تم خصم ${formatCreditsDecimal(res.creditsDeducted ?? TREND_PREDICTOR_CREDIT_COST)} كريديت · رصيدك المتبقي: ${formatCreditsDecimal(res.remainingCredits)} كريديت`
          : `Deducted ${formatCreditsDecimal(res.creditsDeducted ?? TREND_PREDICTOR_CREDIT_COST)} credits · Remaining: ${formatCreditsDecimal(res.remainingCredits)}`
      );
    } else if (res.unlimited) {
      setDeductionNote(
        isRtl ? 'حساب مفتوح (∞) — بدون خصم رصيد' : 'Unlimited account (∞) — 0 credits deducted'
      );
    }
  };

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Control Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              {isRtl
                ? 'توقع التريند (مؤشر الانفجار خلال 14 يوم)'
                : 'Trend Predictor (14-Day Breakout Score)'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isRtl
                ? 'تحليل إحصائي حقيقي من قاعدة بيانات الإعلانات الفعلية (تجميع حسب المنتج + نسبة النمو + مدة التشغيل).'
                : 'Real mathematical forecast calculated strictly from stored live ads (grouped by product, growth rate & runtime).'}
            </p>
          </div>

          <div className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-0.5 tabular-nums">
            <div className="font-bold text-slate-900">
              {isRtl
                ? `التكلفة: ${TREND_PREDICTOR_CREDIT_COST} كريديت`
                : `Cost: ${TREND_PREDICTOR_CREDIT_COST} credits`}
            </div>
            <div>
              {unlimited
                ? isRtl
                  ? 'رصيدك: ∞ غير محدود'
                  : 'Balance: ∞ Unlimited'
                : isRtl
                  ? `رصيدك: ${formatCreditsDecimal(currentBalance)} ← بعد الحساب: ${formatCreditsDecimal(balanceAfterCost)}`
                  : `Balance: ${formatCreditsDecimal(currentBalance)} → After: ${formatCreditsDecimal(balanceAfterCost)}`}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="trend-country-select"
            className="block text-sm font-bold text-slate-800"
          >
            {isRtl ? 'اختر الدولة اللي عايز تعرف تريندها:' : 'Choose the country to analyze:'}
          </label>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-3 items-stretch">
            <GlobalCountrySelect
              value={selectedCountry === TREND_ALL_COUNTRIES_CODE ? (user.country || 'US') : selectedCountry}
              onChange={(code) => handleCountryChange(code)}
              lang={lang}
            />
            <button
              type="button"
              onClick={() => handleCountryChange(TREND_ALL_COUNTRIES_CODE)}
              className={`px-3.5 py-2.5 text-xs font-bold rounded-lg border transition-colors ${
                selectedCountry === TREND_ALL_COUNTRIES_CODE
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {isRtl ? '🌍 كل الدول (195+)' : '🌍 Global (195+)'}
            </button>

            <button
              type="button"
              onClick={() => void executeCalculation()}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 text-white text-sm font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-60 transition-colors shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isRtl ? 'جاري الحساب من قاعدة البيانات...' : 'Calculating...'}</span>
                </>
              ) : (
                <>
                  <TrendingUp className="w-4 h-4" />
                  <span>
                    {isRtl
                      ? 'حساب مؤشر الانفجار خلال 14 يوم'
                      : 'Calculate 14-Day Breakout Score'}
                  </span>
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-slate-500">
            {isRtl
              ? `إعلانات متزامنة حالياً في الجلسة لـ ${selectedCountryOption.nameAr}: ${localSyncedCount} إعلان (سيتم فحص قاعدة البيانات كاملة عند الضغط على حساب · لا خصم إذا كانت الإعلانات غير كافية)`
              : `Currently synced ads for ${selectedCountryOption.nameEn}: ${localSyncedCount} (full database is queried on calculate · 0 credits if insufficient data)`}
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void executeCalculation()}
              className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-red-200 rounded-md text-xs font-bold text-red-700 hover:bg-red-100 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isRtl ? 'حاول تاني' : 'Retry'}</span>
            </button>
          </div>
        )}

        {deductionNote && (
          <div className="px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-800">
            {deductionNote}
          </div>
        )}
      </div>

      {/* Insufficient Data Friendly State (NO Red Error, 0 Credits Deducted) */}
      {result && result.status === 'insufficient_data' && (
        <div
          data-testid="trend-insufficient-data"
          className="bg-amber-50 border border-amber-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <h3 className="text-base font-extrabold text-amber-950">
                {isRtl ? result.messageAr : result.messageEn}
              </h3>
              <p className="text-xs text-amber-800 tabular-nums">
                {isRtl
                  ? `عدد الإعلانات الموجودة فعلاً في قاعدة البيانات لـ ${result.countryNameAr}: ${result.totalAdsFound} إعلان · الحد الأدنى المطلوب للتحليل: ${result.minRequired} إعلانات · الخصم: 0 كريديت`
                  : `Actual ads in database for ${result.countryNameEn}: ${result.totalAdsFound} · Minimum required: ${result.minRequired} · Deducted: 0 credits`}
              </p>
            </div>
          </div>

          {selectedCountry !== TREND_ALL_COUNTRIES_CODE && (
            <button
              type="button"
              onClick={() => {
                setSelectedCountry(TREND_ALL_COUNTRIES_CODE);
                void executeCalculation(TREND_ALL_COUNTRIES_CODE);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-amber-900 text-white text-xs font-bold rounded-lg hover:bg-amber-950 transition-colors"
            >
              <Globe className="w-4 h-4" />
              <span>{isRtl ? 'احسب على كل الدول العربية الآن' : 'Calculate Across All Arab Countries'}</span>
            </button>
          )}
        </div>
      )}

      {/* Real Computed Top 10 Products Result */}
      {result && result.status === 'ok' && (
        <div
          data-testid="trend-results-section"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          {/* Summary Header */}
          <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {isRtl
                    ? `أفضل ${result.products.length} منتجات في ${result.countryNameAr}`
                    : `Top ${result.products.length} Products in ${result.countryNameEn}`}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {isRtl
                    ? `تم فحص ${result.totalAdsAnalyzed} إعلان حقيقي وتجميعها في ${result.totalProductsGrouped} منتج`
                    : `Analyzed ${result.totalAdsAnalyzed} real ads grouped into ${result.totalProductsGrouped} products`}
                </p>
              </div>
            </div>

            <div className="text-[11px] font-mono text-slate-500 tabular-nums">
              {isRtl ? 'المعادلة: (الإعلانات×0.4) + (النمو×0.4) + (المدة×0.2)' : 'Score: (Ads×0.4) + (Growth×0.4) + (Days×0.2)'}
            </div>
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4 text-start font-bold">#</th>
                  <th className="py-3 px-4 text-start font-bold">{isRtl ? 'المنتج' : 'Product'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isRtl ? 'الإعلانات النشطة' : 'Active Ads'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isRtl ? 'متوسط المدة' : 'Avg Days'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isRtl ? 'نسبة النمو (<7 أيام)' : 'Growth (<7d)'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isRtl ? 'مؤشر الانفجار' : 'Breakout Index'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isRtl ? 'التوقع' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.products.map((item) => (
                  <tr key={item.productKey} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-500 tabular-nums">
                      {item.rank}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{item.productName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {item.platforms.join(' · ')}
                        {item.avgPrice !== null ? ` · ~${item.avgPrice} ${item.currency}` : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">
                      <div className="font-bold text-slate-900">{item.activeAdsCount}</div>
                      <div className="text-[11px] text-slate-500">
                        {isRtl ? `${item.recentAdsUnder7d} جديدة` : `${item.recentAdsUnder7d} new`}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-slate-700 font-semibold">
                      {item.avgDaysRunning} {isRtl ? 'يوم' : 'd'}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums font-bold text-emerald-700">
                      {item.growthRate}%
                    </td>
                    <td className="py-3.5 px-4 min-w-[140px]">
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className="font-mono font-extrabold text-slate-900 w-8">
                          {item.breakoutIndex}
                        </span>
                        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${getScoreBarStyle(item.predictionLevel)}`}
                            style={{ width: `${Math.max(4, item.breakoutIndex)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 text-xs font-bold border rounded-md whitespace-nowrap ${getPredictionBadgeStyle(item.predictionLevel)}`}
                      >
                        {item.predictionLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-slate-200">
            {result.products.map((item) => (
              <div key={item.productKey} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500">#{item.rank}</div>
                    <h4 className="font-bold text-slate-900 text-sm">{item.productName}</h4>
                    <p className="text-xs text-slate-500">
                      {item.platforms.join(' · ')}
                      {item.avgPrice !== null ? ` · ~${item.avgPrice} ${item.currency}` : ''}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center px-2.5 py-1 text-xs font-bold border rounded-md shrink-0 ${getPredictionBadgeStyle(item.predictionLevel)}`}
                  >
                    {item.predictionLabel}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-600 font-semibold">
                      {isRtl ? 'مؤشر الانفجار' : 'Breakout Index'}
                    </span>
                    <span className="font-mono font-extrabold text-slate-900" dir="ltr">
                      {item.breakoutIndex} / 100
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${getScoreBarStyle(item.predictionLevel)}`}
                      style={{ width: `${Math.max(4, item.breakoutIndex)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2 text-xs tabular-nums">
                  <div>
                    <div className="text-slate-500">{isRtl ? 'إعلانات نشطة' : 'Ads'}</div>
                    <div className="font-bold text-slate-900">{item.activeAdsCount}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 flex items-center justify-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{isRtl ? 'متوسط المدة' : 'Avg Days'}</span>
                    </div>
                    <div className="font-bold text-slate-900">{item.avgDaysRunning} {isRtl ? 'يوم' : 'd'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">{isRtl ? 'النمو' : 'Growth'}</div>
                    <div className="font-bold text-emerald-700">{item.growthRate}%</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
