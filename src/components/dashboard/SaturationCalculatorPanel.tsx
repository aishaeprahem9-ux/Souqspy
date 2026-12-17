import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  Clock,
  History,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  computeSaturationStatus,
  expandDialectSynonyms,
  getArabCountry,
  sortSaturationResults,
  summarizeSmartSaturation,
} from '../../utils/arabCountries';
import {
  DEFAULT_SATURATION_COUNTRY_CODES,
  SATURATION_MAX_ADS_PER_COUNTRY,
  calculateCountrySaturationCredits,
  calculateMaxPossibleSaturationCredits,
  computeSaturationPercent,
  formatPostScanBreakdownAr,
  formatPostScanTotalAr,
  formatPreScanSummaryAr,
  formatSelectionCostPreviewAr,
  getAllSaturationCountryCodes,
  getSaturationMapCountries,
  normalizeSelectedSaturationCountries,
  validateSaturationPreCheck,
} from '../../utils/saturationCalculator';
import {
  getGlobalCountriesGrouped,
  getGlobalCountry,
  getRegionLabel,
  type GlobalRegionId,
} from '../../utils/globalCountries';
import {
  discoverLiveProductSynonyms,
  fetchCreditLogs,
  finalizeSaturationCalculatorScan,
  scanSaturationCountryStep,
  startSaturationCalculatorScan,
  type ClientCreditLogEntry,
  type SaturationBreakdownClientItem,
} from '../../services/apiClient';
import { FRIENDLY_LOAD_ERROR_AR, sanitizeUserErrorMessage } from '../../utils/adSearchAndError';
import type { ArabDialect } from '../../server/coarena';
import type { Language, RealAdDoc, UserProfile } from '../../types';

interface SaturationCalculatorPanelProps {
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  query: string;
  onQueryChange: (nextQuery: string) => void;
  dialectFilter: string;
  onDialectFilterChange: (nextDialect: string) => void;
  fallbackCountry: string;
  onCreditsUpdated?: (remainingCredits?: number) => void;
  onAdsLoaded?: (newAds: RealAdDoc[]) => void;
}

type CountryCellState = {
  status: 'idle' | 'loading' | 'retrying' | 'done' | 'error';
  adCount: number | null;
  creditsCost?: number;
  saturationPercent?: number;
};

interface CompletedSaturationSummary {
  product: string;
  fromCache: boolean;
  cachedAt: number | null;
  ageHours: number;
  selectedCountries: string[];
  breakdown: SaturationBreakdownClientItem[];
  totalAds: number;
  creditsDeducted: number;
  newBalance: number;
  unlimited: boolean;
}

export const SaturationCalculatorPanel: React.FC<SaturationCalculatorPanelProps> = ({
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits,
  query,
  onQueryChange,
  dialectFilter,
  onDialectFilterChange,
  fallbackCountry,
  onCreditsUpdated,
  onAdsLoaded,
}) => {
  const isRtl = lang === 'ar';
  const unlimited = Boolean(isAdmin || hasUnlimitedCredits || user.ai_unlimited);
  const currentBalance =
    typeof liveCredits === 'number' && Number.isFinite(liveCredits)
      ? liveCredits
      : Math.max(0, Number(user.ai_credits) || 0);

  const saturationCountries = useMemo(() => getSaturationMapCountries(), []);
  const groupedCountries = useMemo(() => getGlobalCountriesGrouped(), []);
  const [countrySearch, setCountrySearch] = useState('');
  const [selectedCountries, setSelectedCountries] = useState<string[]>([
    ...DEFAULT_SATURATION_COUNTRY_CODES,
  ]);
  const [displayedCountries, setDisplayedCountries] = useState<string[]>([
    ...DEFAULT_SATURATION_COUNTRY_CODES,
  ]);

  const [countryStates, setCountryStates] = useState<Record<string, CountryCellState>>({});
  const [scanning, setScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [appliedSynonyms, setAppliedSynonyms] = useState<string[]>([]);
  const [completedSummary, setCompletedSummary] = useState<CompletedSaturationSummary | null>(null);
  const [creditLogs, setCreditLogs] = useState<ClientCreditLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const loadLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const logs = await fetchCreditLogs({ user, limit: 30 });
      setCreditLogs(logs);
    } finally {
      setLogsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const maxPossibleCost = useMemo(
    () => calculateMaxPossibleSaturationCredits(selectedCountries),
    [selectedCountries]
  );

  const preCheck = useMemo(
    () =>
      validateSaturationPreCheck({
        selectedCountries,
        currentCredits: currentBalance,
        unlimited,
      }),
    [selectedCountries, currentBalance, unlimited]
  );

  const toggleCountry = (code: string) => {
    setErrorMsg(null);
    setSelectedCountries((prev) => {
      const has = prev.includes(code);
      const next = has ? prev.filter((c) => c !== code) : [...prev, code];
      return normalizeSelectedSaturationCountries(next);
    });
  };

  const handleSelectAll = () => {
    setErrorMsg(null);
    setSelectedCountries(getAllSaturationCountryCodes());
  };

  const handleSelectRegion = (region: GlobalRegionId) => {
    setErrorMsg(null);
    const regionCodes = saturationCountries
      .filter((c) => c.region === region)
      .map((c) => c.code);
    setSelectedCountries((prev) => {
      const allSelected = regionCodes.every((code) => prev.includes(code));
      if (allSelected) {
        return prev.filter((code) => !regionCodes.includes(code));
      }
      return normalizeSelectedSaturationCountries([...prev, ...regionCodes]);
    });
  };

  const handleClearAll = () => {
    setErrorMsg(null);
    setSelectedCountries([]);
  };

  const filteredCountryGroups = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return groupedCountries;
    return groupedCountries
      .map((g) => ({
        region: g.region,
        countries: g.countries.filter(
          (c) =>
            c.code.toLowerCase().includes(q) ||
            c.nameEn.toLowerCase().includes(q) ||
            c.nameAr.includes(countrySearch.trim())
        ),
      }))
      .filter((g) => g.countries.length > 0);
  }, [groupedCountries, countrySearch]);

  const runManualSaturationScan = async (options?: { forceRefresh?: boolean }) => {
    const forceRefresh = Boolean(options?.forceRefresh);
    const cleanProduct = query.trim();

    // 1. Validate product & selected countries BEFORE touching network
    const orderedSelected = normalizeSelectedSaturationCountries(selectedCountries);
    if (orderedSelected.length === 0) {
      setErrorMsg(isRtl ? 'اختار دولة واحدة على الأقل' : 'Select at least one country');
      return;
    }

    if (!cleanProduct) {
      setErrorMsg(isRtl ? 'اكتب اسم المنتج أولاً' : 'Enter a product name first');
      return;
    }

    setErrorMsg(null);

    // Note: if user forces refresh OR we don't know if cache exists yet, start endpoint checks compound cache first!
    // Client-side pre-check ONLY blocks immediately when forceRefresh is true and balance < maxCost
    // (or let /start check cache first so a cached query returns 0 credits even with low balance!).
    if (forceRefresh && !preCheck.allowed) {
      setErrorMsg(isRtl ? preCheck.reasonAr || 'رصيدك مش كفاية' : preCheck.reasonEn || 'Insufficient credits');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    setCompletedSummary(null);
    setScanning(true);
    setDisplayedCountries(orderedSelected);

    const loadingMap: Record<string, CountryCellState> = {};
    for (const code of orderedSelected) {
      loadingMap[code] = { status: 'loading', adCount: null };
    }
    setCountryStates(loadingMap);

    const hasArabicText = /[\u0600-\u06FF]/.test(cleanProduct);
    const preferredDialect: ArabDialect =
      dialectFilter !== 'all' &&
      ['egyptian', 'gulf', 'moroccan', 'levantine'].includes(dialectFilter)
        ? (dialectFilter as ArabDialect)
        : (getArabCountry(fallbackCountry).dialect as ArabDialect);

    const dictSynonyms = hasArabicText
      ? expandDialectSynonyms(cleanProduct, preferredDialect)
      : [];
    setAppliedSynonyms(dictSynonyms);

    const aiSynonyms = hasArabicText
      ? await discoverLiveProductSynonyms({
          query: cleanProduct,
          dialect: preferredDialect,
          signal,
        }).catch(() => [])
      : [];
    if (signal.aborted) return;

    const mergedSynonyms = Array.from(new Set([cleanProduct, ...dictSynonyms, ...aiSynonyms]));
    setAppliedSynonyms(mergedSynonyms);

    try {
      const startRes = await startSaturationCalculatorScan({
        user,
        isAdmin,
        query: cleanProduct,
        selectedCountries: orderedSelected,
        dialect: dialectFilter,
        synonyms: mergedSynonyms,
        forceRefresh,
        signal,
      });
      if (signal.aborted) return;

      if (!startRes.ok) {
        if (typeof startRes.remainingCredits === 'number') {
          onCreditsUpdated?.(startRes.remainingCredits);
        }
        setErrorMsg(startRes.error || FRIENDLY_LOAD_ERROR_AR);
        setCountryStates({});
        setScanning(false);
        return;
      }

      // Compound Cache Hit -> 0 credits, immediate display!
      if (startRes.fromCache) {
        const nextStates: Record<string, CountryCellState> = {};
        for (const item of startRes.breakdown) {
          nextStates[item.countryCode] = {
            status: 'done',
            adCount: item.adCount,
            creditsCost: item.creditsUsed,
            saturationPercent: item.saturationPercent,
          };
        }
        setCountryStates(nextStates);
        setDisplayedCountries(startRes.selectedCountries);
        setCompletedSummary({
          product: startRes.product,
          fromCache: true,
          cachedAt: startRes.cachedAt,
          ageHours: startRes.ageHours,
          selectedCountries: startRes.selectedCountries,
          breakdown: startRes.breakdown,
          totalAds: startRes.totalAds,
          creditsDeducted: 0,
          newBalance: startRes.remainingCredits,
          unlimited: startRes.unlimited,
        });
        if (!startRes.unlimited) {
          onCreditsUpdated?.(startRes.remainingCredits);
        }
        setScanning(false);
        return;
      }

      // Live Scan across ONLY selectedCountries (max 50 ads per country)
      const queue = [...startRes.selectedCountries];
      const concurrency = Math.min(4, Math.max(1, queue.length));

      const worker = async () => {
        while (queue.length > 0) {
          if (signal.aborted) return;
          const code = queue.shift();
          if (!code) return;

          try {
            let res = await scanSaturationCountryStep({
              user,
              isAdmin,
              scanId: startRes.scanId,
              country: code,
              signal,
            });
            if (signal.aborted) return;

            if (!res.verified && res.retryable) {
              setCountryStates((prev) => ({
                ...prev,
                [code]: { status: 'retrying', adCount: null },
              }));
              await new Promise((r) => setTimeout(r, 800));
              if (signal.aborted) return;
              res = await scanSaturationCountryStep({
                user,
                isAdmin,
                scanId: startRes.scanId,
                country: code,
                signal,
              });
              if (signal.aborted) return;
            }

            if (res.verified) {
              setCountryStates((prev) => ({
                ...prev,
                [code]: {
                  status: 'done',
                  adCount: res.adCount,
                  creditsCost: res.creditsCost,
                  saturationPercent: res.saturationPercent,
                },
              }));
              if (res.ads.length > 0) {
                const mappedDocs: RealAdDoc[] = res.ads.map((ad, idx) => ({
                  ...ad,
                  id: `sat_${Date.now()}_${code}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
                  previous_price: null,
                  is_top10: false,
                  top10_region: '',
                  fetched_by: user.uid,
                }));
                onAdsLoaded?.(mappedDocs);
              }
            } else {
              setCountryStates((prev) => ({
                ...prev,
                [code]: { status: 'error', adCount: null },
              }));
            }
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') return;
            setCountryStates((prev) => ({
              ...prev,
              [code]: { status: 'error', adCount: null },
            }));
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      if (signal.aborted) return;

      const finalRes = await finalizeSaturationCalculatorScan({
        user,
        isAdmin,
        scanId: startRes.scanId,
        signal,
      });
      if (signal.aborted) return;

      if (!finalRes.ok) {
        setErrorMsg(sanitizeUserErrorMessage(finalRes.error, FRIENDLY_LOAD_ERROR_AR));
        if (typeof finalRes.remainingCredits === 'number') {
          onCreditsUpdated?.(finalRes.remainingCredits);
        }
        setScanning(false);
        return;
      }

      if (!finalRes.unlimited && typeof finalRes.remainingCredits === 'number') {
        onCreditsUpdated?.(finalRes.remainingCredits);
      }

      if (finalRes.creditLogEntry) {
        setCreditLogs((prev) => [
          finalRes.creditLogEntry!,
          ...prev.filter((item) => item.id !== finalRes.creditLogEntry!.id),
        ]);
      } else {
        void loadLogs();
      }

      setCompletedSummary({
        product: finalRes.product || cleanProduct,
        fromCache: false,
        cachedAt: finalRes.cachedAt ?? Date.now(),
        ageHours: 0,
        selectedCountries: finalRes.selectedCountries || startRes.selectedCountries,
        breakdown: finalRes.breakdown || [],
        totalAds: finalRes.totalAds ?? 0,
        creditsDeducted: finalRes.creditsDeducted ?? 0,
        newBalance: finalRes.remainingCredits ?? currentBalance,
        unlimited: Boolean(finalRes.unlimited),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(sanitizeUserErrorMessage(err, FRIENDLY_LOAD_ERROR_AR));
    } finally {
      if (!signal.aborted) {
        setScanning(false);
      }
    }
  };

  const verifiedResults = useMemo(() => {
    const out = [];
    for (const code of displayedCountries) {
      const cell = countryStates[code];
      if (cell && cell.status === 'done' && typeof cell.adCount === 'number') {
        const base = computeSaturationStatus(code, cell.adCount);
        const globalInfo = getGlobalCountry(code);
        out.push({
          ...base,
          countryNameAr: globalInfo.nameAr || base.countryNameAr,
          countryNameEn: globalInfo.nameEn || base.countryNameEn,
        });
      }
    }
    return sortSaturationResults(out);
  }, [displayedCountries, countryStates]);

  const sortedCards = useMemo(() => {
    const verifiedByCode = new Map(verifiedResults.map((item) => [item.countryCode, item]));
    const doneCards = verifiedResults.map((item) => ({
      country: getGlobalCountry(item.countryCode),
      status: 'done' as const,
      result: item,
      cell: countryStates[item.countryCode],
    }));
    const otherCards = displayedCountries
      .filter((code) => !verifiedByCode.has(code))
      .map((code) => ({
        country: getGlobalCountry(code),
        status: countryStates[code]?.status || ('idle' as const),
        result: null,
        cell: countryStates[code],
      }));
    return [...doneCards, ...otherCards];
  }, [verifiedResults, displayedCountries, countryStates]);

  const smartSummary = useMemo(
    () =>
      summarizeSmartSaturation({
        product: completedSummary?.product || query,
        results: verifiedResults,
        totalCountries: displayedCountries.length,
        isScanning: scanning,
        isRtl,
      }),
    [completedSummary?.product, query, verifiedResults, displayedCountries.length, scanning, isRtl]
  );

  const selectionPreviewLine = isRtl
    ? formatSelectionCostPreviewAr(selectedCountries.length)
    : `Selected ${selectedCountries.length} countries - Pay only for what you see: 1 credit = 50 ads, e.g. 25 ads = 0.5 credit (Max initial: ${maxPossibleCost.toFixed(2)} credits)`;

  const preScanSummaryLine = isRtl
    ? formatPreScanSummaryAr({
        selectedCount: selectedCountries.length,
        currentCredits: currentBalance,
        unlimited,
      })
    : `Selected ${selectedCountries.length} countries - Up to 50 ads/country (proportional: ads/50, min 0.02) - Max cost ${maxPossibleCost.toFixed(2)} credits - Current balance ${unlimited ? '∞' : Number(currentBalance || 0).toFixed(2)}`;

  const cacheAgeHoursDisplay =
    completedSummary?.cachedAt != null
      ? Math.max(0, Math.floor((Date.now() - completedSummary.cachedAt) / (60 * 60 * 1000)))
      : completedSummary?.ageHours ?? 0;

  return (
    <div className="space-y-6">
      {/* Main Control & Calculator Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              {isRtl
                ? `خريطة التشبع وحاسبة الكريديت (${saturationCountries.length} دولة عالمية)`
                : `Saturation Map & Credit Calculator (${saturationCountries.length} Global Countries)`}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {isRtl
                ? 'خريطة التشبع · ادفع على قد ما تشوف: 1 كريديت = 50 إعلان (مثلاً 25 إعلان = 0.5 كريديت) — اختر الدول واضغط "احسب التشبع".'
                : 'Saturation Map · Pay only for what you see: 1 credit = 50 ads, e.g. 25 ads = 0.5 credit — Select countries and click Calculate Saturation.'}
            </p>
          </div>
          {scanning && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                {isRtl
                  ? `جاري الفحص... (${verifiedResults.length}/${displayedCountries.length})`
                  : `Scanning... (${verifiedResults.length}/${displayedCountries.length})`}
              </span>
            </span>
          )}
        </div>

        {/* Product & Dialect Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runManualSaturationScan({ forceRefresh: false });
          }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="saturation-product-input" className="sr-only">
              {isRtl ? 'اسم المنتج' : 'Product name'}
            </label>
            <input
              id="saturation-product-input"
              type="text"
              value={query}
              onChange={(e) => {
                onQueryChange(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={
                isRtl
                  ? 'اكتب اسم المنتج: ساعة، عباية، هودي، شنطة، سماعة بلوتوث، مجفف شعر...'
                  : 'Type any product: watch, abaya, hoodie, bag, earbuds...'
              }
              className="flex-1 min-w-[240px] px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            />
            <label htmlFor="saturation-dialect-select" className="sr-only">
              {isRtl ? 'اللهجة' : 'Dialect'}
            </label>
            <select
              id="saturation-dialect-select"
              value={dialectFilter}
              onChange={(e) => onDialectFilterChange(e.target.value)}
              className="px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="all">{isRtl ? 'كل اللهجات تلقائياً' : 'Auto Dialect per Country'}</option>
              <option value="egyptian">{isRtl ? 'مصري' : 'Egyptian'}</option>
              <option value="gulf">{isRtl ? 'خليجي / سعودي' : 'Gulf / Saudi'}</option>
              <option value="moroccan">{isRtl ? 'مغربي' : 'Moroccan'}</option>
              <option value="levantine">{isRtl ? 'شامي' : 'Levantine'}</option>
            </select>
          </div>

          {/* Global 195+ Country Selector */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                {isRtl
                  ? `اختر الدول المراد فحصها (${saturationCountries.length} دولة عالمية — محدد: ${selectedCountries.length}):`
                  : `Select Countries to Scan (${saturationCountries.length} Global Markets — Selected: ${selectedCountries.length}):`}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="saturation-select-all-btn"
                  onClick={handleSelectAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {isRtl
                      ? `اختيار الكل - ${saturationCountries.length} دولة`
                      : `Select All - ${saturationCountries.length}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100"
                >
                  <Square className="w-3.5 h-3.5 text-slate-500" />
                  <span>{isRtl ? 'مسح الكل' : 'Clear All'}</span>
                </button>
              </div>
            </div>

            {/* Search + Region quick-select buttons */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  data-testid="saturation-country-search"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder={
                    isRtl
                      ? 'ابحث عن دولة بالاسم أو الكود (US, FR, BR, EG)...'
                      : 'Search country by name or code (US, FR, BR, EG)...'
                  }
                  className="w-full ps-8 pe-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {groupedCountries.map((g) => (
                <button
                  key={g.region}
                  type="button"
                  data-testid={`saturation-region-${g.region}`}
                  onClick={() => handleSelectRegion(g.region)}
                  className="px-2.5 py-1 text-[11px] font-bold bg-white border border-slate-200 text-slate-700 rounded-lg hover:border-emerald-400 hover:bg-emerald-50 transition-colors"
                >
                  + {getRegionLabel(g.region, lang)} ({g.countries.length})
                </button>
              ))}
            </div>

            <div className="max-h-72 overflow-y-auto space-y-3 pe-1">
              {filteredCountryGroups.map((group) => (
                <div key={group.region} className="space-y-1.5">
                  <div className="text-[11px] font-extrabold text-slate-600 sticky top-0 bg-slate-50/95 py-1">
                    {getRegionLabel(group.region, lang)} ({group.countries.length})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                    {group.countries.map((c) => {
                      const checked = selectedCountries.includes(c.code);
                      return (
                        <label
                          key={c.code}
                          data-testid={`saturation-country-${c.code}`}
                          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                            checked
                              ? 'bg-emerald-50 border-emerald-400 text-slate-900'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCountry(c.code)}
                            className="w-3.5 h-3.5 accent-emerald-600 rounded shrink-0"
                          />
                          <span className="truncate">
                            {c.flag} {isRtl ? c.nameAr : c.nameEn}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Pre-Scan Cost Summary & Validation Box ABOVE Button */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
            <div className="text-sm font-extrabold text-slate-900" data-testid="saturation-cost-preview">
              {selectionPreviewLine}
            </div>
            <div className="text-xs font-semibold text-slate-700" data-testid="saturation-prescan-summary">
              {preScanSummaryLine}
            </div>

            {selectedCountries.length === 0 && !errorMsg && (
              <div
                role="status"
                className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
              >
                {isRtl ? 'اختار دولة واحدة على الأقل' : 'Select at least one country'}
              </div>
            )}

            {selectedCountries.length > 0 && !unlimited && currentBalance < maxPossibleCost && (
              <div
                role="alert"
                className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {isRtl
                  ? `رصيدك مش كفاية (المطلوب حتى ${maxPossibleCost} كريديت، ورصيدك الحالي ${currentBalance})`
                  : `Insufficient credits (up to ${maxPossibleCost} needed, balance is ${currentBalance})`}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={scanning}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {scanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>
                {scanning
                  ? isRtl
                    ? 'جاري حساب التشبع...'
                    : 'Calculating...'
                  : isRtl
                    ? 'احسب التشبع'
                    : 'Calculate Saturation'}
              </span>
            </button>
          </div>
        </form>

        {query.trim() && appliedSynonyms.length > 0 && (
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {isRtl ? 'المرادفات الذكية المطبقة على البحث: ' : 'Smart Applied Synonyms: '}
            </span>
            {appliedSynonyms.join(' · ')}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm font-bold text-red-700 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Compound Cache Banner */}
        {completedSummary?.fromCache && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-emerald-900">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {isRtl
                  ? `نتيجة محفوظة (خصم 0 كريديت) · آخر تحديث: من ${cacheAgeHoursDisplay} ساعة`
                  : `Cached result (0 credits deducted) · Last updated: ${cacheAgeHoursDisplay}h ago`}
              </span>
            </div>
            <button
              type="button"
              disabled={scanning}
              onClick={() => void runManualSaturationScan({ forceRefresh: true })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-800 rounded-lg hover:bg-emerald-100"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تحديث جديد' : 'Fresh Update'}</span>
            </button>
          </div>
        )}

        {/* Post-Scan Detailed Breakdown + Total Summary */}
        {completedSummary && (
          <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2">
            <div className="text-xs font-bold text-slate-800 leading-relaxed">
              {isRtl
                ? formatPostScanBreakdownAr(completedSummary.breakdown)
                : completedSummary.breakdown
                    .map((b) => `${b.countryNameEn}: ${b.adCount} ads - ${Number(b.creditsUsed).toFixed(2)} credits`)
                    .join(', ')}
            </div>
            <div className="text-sm font-extrabold text-emerald-900">
              {isRtl
                ? formatPostScanTotalAr({
                    totalAds: completedSummary.totalAds,
                    totalCredits: completedSummary.creditsDeducted,
                    newBalance: completedSummary.newBalance,
                    unlimited: completedSummary.unlimited,
                  })
                : `Total: ${completedSummary.totalAds} ads - Deducted ${Number(completedSummary.creditsDeducted).toFixed(2)} credits - New balance ${completedSummary.unlimited ? '∞' : Number(completedSummary.newBalance).toFixed(2)}`}
            </div>
          </div>
        )}

        {/* Smart Summary Headline */}
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
          <div className="font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{smartSummary.headline}</span>
          </div>
          {smartSummary.recommendation && (
            <p className="text-sm font-semibold text-emerald-800">
              {isRtl ? 'توصية ذكية: ' : 'Smart Recommendation: '}
              {smartSummary.recommendation}
            </p>
          )}
        </div>
      </div>

      {/* Selected Countries Cards ONLY */}
      {displayedCountries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {sortedCards.map(({ country: c, status, result, cell }) => {
            const isGolden =
              !scanning && result !== null && smartSummary.goldenCountryCode === c.code;

            if (status === 'done' && result) {
              const satPercent =
                typeof cell?.saturationPercent === 'number'
                  ? cell.saturationPercent
                  : computeSaturationPercent(result.adCount);
              const creditsForCountry =
                typeof cell?.creditsCost === 'number'
                  ? cell.creditsCost
                  : calculateCountrySaturationCredits(result.adCount);

              const colorClass =
                result.level === 'opportunity'
                  ? 'border-emerald-300 bg-emerald-50/50 text-emerald-900'
                  : result.level === 'crowded'
                    ? 'border-amber-300 bg-amber-50/50 text-amber-900'
                    : 'border-red-300 bg-red-50/50 text-red-900';

              const dotColor =
                result.level === 'opportunity'
                  ? 'bg-emerald-600'
                  : result.level === 'crowded'
                    ? 'bg-amber-500'
                    : 'bg-red-600';

              return (
                <div key={c.code} className={`border rounded-xl p-4 space-y-2.5 ${colorClass}`}>
                  <div className="flex items-center justify-between text-sm font-bold text-slate-900 gap-2">
                    <span className="truncate">
                      {c.flag} {isRtl ? c.nameAr : c.nameEn}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums shrink-0">
                      <span className={`w-2.5 h-2.5 rounded-full ${dotColor}`} aria-hidden="true" />
                      <span>{result.adCount}</span>
                    </span>
                  </div>

                  {/* Saturation Percentage Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-mono font-bold">
                      <span>{isRtl ? `نسبة التشبع: ${satPercent}%` : `Saturation: ${satPercent}%`}</span>
                      <span>
                        {isRtl
                          ? `${Number(creditsForCountry).toFixed(2)} كريديت`
                          : `${Number(creditsForCountry).toFixed(2)} cr`}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-white/80 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${dotColor}`}
                        style={{ width: `${satPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span>{isRtl ? result.labelAr : result.labelEn}</span>
                    {isGolden && (
                      <span className="text-emerald-800 font-extrabold">
                        {isRtl ? '★ الفرصة الذهبية' : '★ Golden'}
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            if (status === 'loading') {
              return (
                <div key={c.code} className="border border-slate-200 rounded-xl p-4 bg-white space-y-2">
                  <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                    <span>
                      {c.flag} {isRtl ? c.nameAr : c.nameEn}
                    </span>
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  </div>
                  <div className="text-xs font-semibold text-slate-600">
                    {isRtl ? 'جاري الفحص (إعلانات غير محدودة)...' : 'Scanning (unlimited ads)...'}
                  </div>
                </div>
              );
            }

            if (status === 'retrying') {
              return (
                <div
                  key={c.code}
                  className="border border-amber-200 rounded-xl p-4 bg-amber-50/30 space-y-2"
                >
                  <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                    <span>
                      {c.flag} {isRtl ? c.nameAr : c.nameEn}
                    </span>
                    <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                  </div>
                  <div className="text-xs font-semibold text-amber-800">
                    {isRtl ? 'جاري المحاولة...' : 'Retrying...'}
                  </div>
                </div>
              );
            }

            if (status === 'error') {
              return (
                <div
                  key={c.code}
                  className="border border-red-200 rounded-xl p-4 bg-red-50/40 space-y-2"
                >
                  <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                    <span>
                      {c.flag} {isRtl ? c.nameAr : c.nameEn}
                    </span>
                    <span className="font-mono text-red-600">!</span>
                  </div>
                  <div className="text-xs font-semibold text-red-700">
                    {isRtl ? 'تعذر الفحص لهذه الدولة (0 كريديت)' : 'Country scan failed (0 credits)'}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={c.code}
                className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-2"
              >
                <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                  <span>
                    {c.flag} {isRtl ? c.nameAr : c.nameEn}
                  </span>
                  <span className="font-mono text-slate-400">—</span>
                </div>
                <div className="text-xs text-slate-500">
                  {isRtl ? 'اضغط "احسب التشبع" للفحص' : 'Click Calculate Saturation'}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Credit Log (سجل الكريديت) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-700" />
            <h3 className="text-base font-extrabold text-slate-900">
              {isRtl ? 'سجل الكريديت' : 'Credit Log'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={logsLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
            <span>{isRtl ? 'تحديث السجل' : 'Refresh Log'}</span>
          </button>
        </div>

        {creditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">
            {isRtl
              ? 'لا توجد عمليات مسجلة بعد. ستظهر هنا تفاصيل كل عملية تشبع أو بحث وعدد الكريديت المخصوم.'
              : 'No credit transactions logged yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {creditLogs.map((entry) => (
              <li
                key={entry.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="font-semibold text-slate-800">{entry.message}</span>
                <span className="font-mono text-slate-500 tabular-nums shrink-0">
                  {new Date(entry.createdAt).toLocaleString(isRtl ? 'ar-EG' : 'en-US')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
