import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Globe,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatCreditsDecimal } from '../../utils/adStudio';
import {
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

interface CountryForecastEntry {
  countryCode: string;
  ok: boolean;
  result?: RealTrendCalculationResult;
  creditsDeducted: number;
  error?: string;
}

const QUICK_COUNTRY_CODES = ['EG', 'SA', 'AE', 'KW', 'QA', 'MA', 'DZ', 'JO', 'IQ', 'OM'] as const;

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

  const defaultCountryCode = useMemo(() => {
    const raw = initialCountry || user.country || 'EG';
    const opt = getTrendCountryOption(raw);
    return opt.code === 'ALL' ? 'EG' : opt.code;
  }, [initialCountry, user.country]);

  const [selectedCountries, setSelectedCountries] = useState<string[]>([defaultCountryCode]);
  const [pickerCountry, setPickerCountry] = useState<string>(defaultCountryCode);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deductionNote, setDeductionNote] = useState<string | null>(null);
  const [results, setResults] = useState<CountryForecastEntry[]>(() =>
    initialResult
      ? [
          {
            countryCode:
              initialResult.countryCode === 'ALL' ? defaultCountryCode : initialResult.countryCode,
            ok: true,
            result: initialResult,
            creditsDeducted: 0,
          },
        ]
      : []
  );

  const totalCost = selectedCountries.length * TREND_PREDICTOR_CREDIT_COST;
  const hasEnoughBalance = unlimited || currentBalance >= totalCost;
  const balanceAfterCost = Math.max(0, Math.round((currentBalance - totalCost) * 100) / 100);

  const addCountry = (code: string) => {
    const upper = String(code || '').trim().toUpperCase();
    if (!upper || upper === 'ALL') return;
    setSelectedCountries((prev) => (prev.includes(upper) ? prev : [...prev, upper]));
    setConfirmOpen(false);
    setErrorMsg(null);
  };

  const removeCountry = (code: string) => {
    setSelectedCountries((prev) => prev.filter((c) => c !== code));
    setConfirmOpen(false);
    setErrorMsg(null);
  };

  const toggleCountry = (code: string) => {
    const upper = String(code || '').trim().toUpperCase();
    if (!upper || upper === 'ALL') return;
    setSelectedCountries((prev) =>
      prev.includes(upper) ? prev.filter((c) => c !== upper) : [...prev, upper]
    );
    setConfirmOpen(false);
    setErrorMsg(null);
  };

  const handleRequestRun = () => {
    setErrorMsg(null);
    if (selectedCountries.length === 0) {
      setErrorMsg(
        isRtl ? 'اختر دولة واحدة على الأقل قبل التوليد.' : 'Please select at least one country.'
      );
      return;
    }
    if (!hasEnoughBalance) {
      setErrorMsg(
        isRtl
          ? `رصيدك الحالي (${formatCreditsDecimal(currentBalance)}) غير كافٍ لتوقع التريند لـ ${selectedCountries.length} دول (${totalCost} كريديت مطلوبة). جدد باقتك عبر واتساب.`
          : `Insufficient balance (${formatCreditsDecimal(currentBalance)}). Required: ${totalCost} credits for ${selectedCountries.length} countries.`
      );
      return;
    }
    setConfirmOpen(true);
  };

  const executeConfirmedCalculation = async () => {
    if (loading || selectedCountries.length === 0) return;
    setConfirmOpen(false);
    setLoading(true);
    setErrorMsg(null);
    setDeductionNote(null);
    setResults([]);

    const collected: CountryForecastEntry[] = [];
    let totalDeducted = 0;
    let latestRemaining: number | undefined;

    for (let i = 0; i < selectedCountries.length; i += 1) {
      const code = selectedCountries[i];
      const opt = getTrendCountryOption(code);
      setProgressText(
        isRtl
          ? `جاري تحليل تريند ${opt.flag} ${opt.nameAr} (${i + 1} من ${selectedCountries.length})...`
          : `Analyzing ${opt.flag} ${opt.nameEn} (${i + 1}/${selectedCountries.length})...`
      );

      const res = onCalculateOverride
        ? await onCalculateOverride(code)
        : await calculateTrendForecastClient({
            user,
            isAdmin,
            country: code,
            cachedAds: ads,
          });

      if (!res.ok || !res.result) {
        collected.push({
          countryCode: code,
          ok: false,
          creditsDeducted: 0,
          error:
            ('error' in res && res.error) ||
            (isRtl
              ? `تعذر حساب التريند لدولة ${opt.nameAr}`
              : `Unable to calculate trend for ${opt.nameEn}`),
        });
      } else {
        const deducted = res.creditsDeducted ?? 0;
        totalDeducted += deducted;
        if (typeof res.remainingCredits === 'number') {
          latestRemaining = res.remainingCredits;
        }
        collected.push({
          countryCode: code,
          ok: true,
          result: res.result,
          creditsDeducted: deducted,
        });
      }
      setResults([...collected]);
    }

    setLoading(false);
    setProgressText(null);

    if (typeof latestRemaining === 'number' && !unlimited) {
      onCreditsUpdated?.(latestRemaining);
      setDeductionNote(
        isRtl
          ? `تم تحليل ${collected.length} دول منفصلة · إجمالي الكريديت المخصوم: ${formatCreditsDecimal(totalDeducted)} كريديت · المتبقي: ${formatCreditsDecimal(latestRemaining)} كريديت`
          : `Analyzed ${collected.length} countries separately · Deducted: ${formatCreditsDecimal(totalDeducted)} credits · Remaining: ${formatCreditsDecimal(latestRemaining)}`
      );
    } else if (unlimited) {
      setDeductionNote(
        isRtl
          ? `تم تحليل ${collected.length} دول منفصلة · حساب مفتوح (∞) بدون خصم رصيد`
          : `Analyzed ${collected.length} countries separately · Unlimited account (∞)`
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
                ? 'توقع التريند لكل دولة على حدة'
                : 'Per-Country Trend Predictor'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isRtl
                ? `كل دولة يتم تحليلها بتوقع تريند منفصل تماماً عن الباقي · التكلفة: ${TREND_PREDICTOR_CREDIT_COST} كريديت لكل دولة.`
                : `Each selected country gets its own separate trend forecast · Cost: ${TREND_PREDICTOR_CREDIT_COST} credits per country.`}
            </p>
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1 tabular-nums">
            <div className="font-extrabold text-slate-900">
              {isRtl
                ? `${selectedCountries.length} ${selectedCountries.length === 1 ? 'دولة' : 'دول'} × ${TREND_PREDICTOR_CREDIT_COST} = ${totalCost} كريديت`
                : `${selectedCountries.length} × ${TREND_PREDICTOR_CREDIT_COST} = ${totalCost} credits`}
            </div>
            <div>
              {unlimited
                ? isRtl
                  ? 'رصيدك: ∞ غير محدود'
                  : 'Balance: ∞ Unlimited'
                : isRtl
                  ? `رصيدك: ${formatCreditsDecimal(currentBalance)} ← بعد التوليد: ${formatCreditsDecimal(balanceAfterCost)}`
                  : `Balance: ${formatCreditsDecimal(currentBalance)} → After: ${formatCreditsDecimal(balanceAfterCost)}`}
            </div>
          </div>
        </div>

        {/* Add Country Picker */}
        <div className="space-y-3">
          <label className="block text-sm font-bold text-slate-800">
            {isRtl
              ? 'اختر دولة أو أكثر (كل دولة لها توقع تريند منفصل بـ 10 كريديت):'
              : 'Select one or more countries (10 credits per country):'}
          </label>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-3 items-stretch">
            <GlobalCountrySelect
              value={pickerCountry}
              onChange={(code) => {
                setPickerCountry(code);
                addCountry(code);
              }}
              lang={lang}
            />
            <button
              type="button"
              onClick={() => addCountry(pickerCountry)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-slate-100 text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{isRtl ? 'إضافة الدولة' : 'Add Country'}</span>
            </button>
            <button
              type="button"
              onClick={handleRequestRun}
              disabled={loading || selectedCountries.length === 0}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 text-white text-sm font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-60 transition-colors shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isRtl ? 'جاري التحليل...' : 'Analyzing...'}</span>
                </>
              ) : (
                <>
                  <TrendingUp className="w-4 h-4" />
                  <span>
                    {isRtl
                      ? `احسب التريند (${totalCost} كريديت)`
                      : `Predict (${totalCost} credits)`}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Quick toggle pills */}
          <div className="flex flex-wrap gap-2 pt-1">
            {QUICK_COUNTRY_CODES.map((code) => {
              const opt = getTrendCountryOption(code);
              const active = selectedCountries.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleCountry(code)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg border transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.flag} {isRtl ? opt.nameAr : opt.nameEn}
                </button>
              );
            })}
          </div>

          {/* Selected countries chips */}
          {selectedCountries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <span className="text-xs font-bold text-slate-600">
                {isRtl ? 'الدول المختارة:' : 'Selected:'}
              </span>
              {selectedCountries.map((code) => {
                const opt = getTrendCountryOption(code);
                return (
                  <span
                    key={code}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-slate-800"
                  >
                    <span>
                      {opt.flag} {isRtl ? opt.nameAr : opt.nameEn}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCountry(code)}
                      className="text-slate-500 hover:text-red-600"
                      aria-label={isRtl ? 'إزالة' : 'Remove'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* Mandatory Confirmation Box before deduction */}
        {confirmOpen && (
          <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-300 space-y-3">
            <div className="flex items-start gap-2.5 text-amber-950">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <div className="font-extrabold">
                  {isRtl
                    ? 'تأكيد خصم الكريديت قبل التوليد'
                    : 'Confirm Credit Deduction Before Running'}
                </div>
                <p className="text-xs sm:text-sm font-bold">
                  {isRtl
                    ? `سيتم إنشاء توقع تريند منفصل لكل دولة: ${selectedCountries.length} دول × ${TREND_PREDICTOR_CREDIT_COST} = ${totalCost} كريديت سيتم خصمها.`
                    : `${selectedCountries.length} countries × ${TREND_PREDICTOR_CREDIT_COST} = ${totalCost} credits will be deducted.`}
                </p>
                {!unlimited && (
                  <p className="text-xs text-amber-900">
                    {isRtl
                      ? `رصيدك الحالي: ${formatCreditsDecimal(currentBalance)} · الرصيد المتبقي بعد التنفيذ: ${formatCreditsDecimal(balanceAfterCost)} كريديت (لا يُخصم أي كريديت لأي دولة بياناتها غير كافية).`
                      : `Current balance: ${formatCreditsDecimal(currentBalance)} · After run: ${formatCreditsDecimal(balanceAfterCost)} (0 charged for insufficient-data countries).`}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void executeConfirmedCalculation()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isRtl
                    ? `موافق، اخصم ${totalCost} كريديت وابدأ`
                    : `Confirm & Deduct ${totalCost} Credits`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </div>
        )}

        {progressText && (
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{progressText}</span>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-bold">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {deductionNote && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{deductionNote}</span>
          </div>
        )}
      </div>

      {/* Separate Trend Forecast Card Per Country */}
      {results.map((entry) => {
        const opt = getTrendCountryOption(entry.countryCode);
        const res = entry.result;

        return (
          <div
            key={entry.countryCode}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {opt.flag} {isRtl ? `توقع تريند ${opt.nameAr}` : `${opt.nameEn} Trend Forecast`}
                  </h3>
                  {res && (
                    <p className="text-xs text-slate-500">
                      {res.status === 'ok'
                        ? isRtl
                          ? `تم تحليل ${res.totalAdsAnalyzed} إعلان حقيقي · ${res.totalProductsGrouped} منتج`
                          : `Analyzed ${res.totalAdsAnalyzed} live ads · ${res.totalProductsGrouped} products`
                        : isRtl
                          ? `البيانات غير كافية (${res.totalAdsFound} من ${res.minRequired} إعلانات مطلوبة)`
                          : `Insufficient data (${res.totalAdsFound}/${res.minRequired} ads)`}
                    </p>
                  )}
                </div>
              </div>
              <span className="px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-mono font-bold text-slate-800">
                {entry.creditsDeducted > 0
                  ? `-${formatCreditsDecimal(entry.creditsDeducted)} كريديت`
                  : '0 كريديت'}
              </span>
            </div>

            {!entry.ok ? (
              <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-bold flex items-center justify-between gap-3">
                <span>{entry.error}</span>
                <button
                  type="button"
                  onClick={() => handleRequestRun()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-bold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إعادة' : 'Retry'}</span>
                </button>
              </div>
            ) : res?.status === 'insufficient_data' ? (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold">
                {isRtl ? res.messageAr : res.messageEn}
              </div>
            ) : res?.status === 'ok' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {res.products.map((item) => (
                  <div
                    key={`${entry.countryCode}-${item.productKey}`}
                    className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-mono text-slate-500">#{item.rank}</div>
                        <div className="font-extrabold text-slate-900">{item.productName}</div>
                      </div>
                      <span
                        className={`px-2 py-1 text-xs font-bold rounded-lg border whitespace-nowrap ${getPredictionBadgeStyle(
                          item.predictionLevel
                        )}`}
                      >
                        {item.predictionLabel}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                        <span>{isRtl ? 'مؤشر الانفجار (14 يوم)' : '14-Day Breakout'}</span>
                        <span className="font-mono">{item.breakoutIndex}/100</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${getScoreBarStyle(item.predictionLevel)}`}
                          style={{ width: `${Math.min(100, Math.max(0, item.breakoutIndex))}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-1">
                      <div className="bg-white border border-slate-200 rounded-lg p-2">
                        <div className="text-[11px] text-slate-500">
                          {isRtl ? 'إعلانات نشطة' : 'Active Ads'}
                        </div>
                        <div className="font-mono font-bold text-slate-900">
                          {item.activeAdsCount}
                        </div>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-lg p-2">
                        <div className="text-[11px] text-slate-500">
                          {isRtl ? 'نسبة النمو' : 'Growth Rate'}
                        </div>
                        <div className="font-mono font-bold text-slate-900">
                          {item.growthRate >= 0 ? `+${item.growthRate}%` : `${item.growthRate}%`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {isRtl
                          ? `متوسط ${item.avgDaysRunning} يوم`
                          : `Avg ${item.avgDaysRunning}d`}
                      </span>
                      {item.avgPrice !== null && (
                        <span className="font-mono font-bold text-slate-700">
                          {item.avgPrice} {item.currency}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};
