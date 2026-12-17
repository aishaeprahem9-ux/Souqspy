import React, { useMemo, useState } from 'react';
import { Search, AlertCircle, TrendingDown } from 'lucide-react';
import {
  ALL_ARAB_COUNTRY_CODES,
  expandDialectSynonyms,
  getActiveArabCountries,
  getArabCountry,
  isCountryActiveForScraping,
  resolveEnabledCountries,
} from '../../utils/arabCountries';
import {
  searchLiveMetaAds,
  type DailyPaidSearchSummary,
} from '../../services/apiClient';
import {
  buildAccurateSearchFeedback,
  buildAdIdentityKey,
  computeExactDaysRunning,
  diagnoseHiddenFilters,
  EMPTY_NO_RESULTS_AR,
  EMPTY_NO_RESULTS_EN,
  filterAndSortAds,
  FRIENDLY_LOAD_ERROR_AR,
  resolveAdEffectivePrice,
  sanitizeUserErrorMessage,
  type FilterDiagnosticBlockerKey,
} from '../../utils/adSearchAndError';
import { AdCard } from '../AdCard';
import { GlobalCountrySelect } from '../GlobalCountrySelect';
import { getAutoDisplayCurrency, type DisplayCurrency } from '../../utils/globalCountries';
import {
  evaluateAdRelevance,
  isAdBlockedAsIrrelevant,
  loadIrrelevantFeedback,
  recordIrrelevantFeedback,
} from '../../utils/relevanceEngine';
import { getLocale } from '../../utils/i18n';
import { SaturationCalculatorPanel } from './SaturationCalculatorPanel';
import { AdvertiserSpyPanel } from './AdvertiserSpyPanel';
import type { FollowedCompetitorDoc, Language, RealAdDoc, UserProfile } from '../../types';

interface AdsIntelligenceModuleProps {
  activeSubTab: 'search' | 'saturation' | 'price-tracker' | 'influencers';
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  expandAllCountries?: boolean;
  enabledCountries?: string[];
  ads: RealAdDoc[];
  followedCompetitors: FollowedCompetitorDoc[];
  dailyPaidSearches?: DailyPaidSearchSummary | null;
  onCreditsUpdated?: (remainingCredits?: number, dailyPaidSearches?: DailyPaidSearchSummary | null) => void;
  onAdsLoaded?: (newAds: RealAdDoc[]) => void;
  onSaveFavorite: (ad: RealAdDoc) => void;
  onFollowCompetitor?: (ad: RealAdDoc) => void;
  onUpdatePrice: (ad: RealAdDoc, newPrice: number) => void;
}

export const AdsIntelligenceModule: React.FC<AdsIntelligenceModuleProps> = ({
  activeSubTab,
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits,
  expandAllCountries = false,
  enabledCountries,
  ads,
  followedCompetitors,
  dailyPaidSearches,
  onCreditsUpdated,
  onAdsLoaded,
  onSaveFavorite,
  onFollowCompetitor,
  onUpdatePrice,
}) => {
  const isRtl = lang === 'ar';
  const locale = getLocale(lang);
  const resolvedCountryCodes = useMemo(
    () => resolveEnabledCountries(enabledCountries, expandAllCountries),
    [enabledCountries, expandAllCountries]
  );
  const activeCountries = useMemo(
    () => getActiveArabCountries(resolvedCountryCodes),
    [resolvedCountryCodes]
  );
  const all22Active = resolvedCountryCodes.length === ALL_ARAB_COUNTRY_CODES.length;
  const initialCountry = isCountryActiveForScraping(user.country || 'EG', resolvedCountryCodes)
    ? user.country || 'EG'
    : activeCountries[0]?.code || 'EG';
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState(initialCountry);
  const [displayCurrencyMode, setDisplayCurrencyMode] = useState<'AUTO' | DisplayCurrency>('AUTO');
  const effectiveDisplayCurrency: DisplayCurrency =
    displayCurrencyMode === 'AUTO' ? getAutoDisplayCurrency(country) : displayCurrencyMode;
  const [irrelevantFeedbackMap, setIrrelevantFeedbackMap] = useState(() => loadIrrelevantFeedback());
  const [visibleCount, setVisibleCount] = useState(50);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [platformFilter, setPlatformFilter] = useState<'all' | 'Facebook' | 'Instagram' | 'TikTok'>('all');
  const [daysFilter, setDaysFilter] = useState<number>(0);
  const [codFilter, setCodFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dialectFilter, setDialectFilter] = useState<string>('all');
  const [videoTypeFilter, setVideoTypeFilter] = useState<string>('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState<'most_running' | 'newest' | 'price_low'>('most_running');

  const [searching, setSearching] = useState(false);
  const [lastSearchSummary, setLastSearchSummary] = useState<{
    rawReturnedCount: number;
    fromCache: boolean;
    staleFallback: boolean;
    creditsDeducted: number;
    serverMessage?: string;
    query: string;
    country: string;
    adKeys: Set<string>;
  } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastSearchCachedAt, setLastSearchCachedAt] = useState<number | null>(null);

  const effectiveDialect = useMemo(
    () => (dialectFilter !== 'all' ? dialectFilter : getArabCountry(country).dialect),
    [dialectFilter, country]
  );

  const synonyms = useMemo(() => expandDialectSynonyms(query, effectiveDialect), [query, effectiveDialect]);

  const resetFilters = () => {
    setPlatformFilter('all');
    setDaysFilter(0);
    setCodFilter('all');
    setCategoryFilter('all');
    setDialectFilter('all');
    setVideoTypeFilter('all');
    setMinPrice('');
    setMaxPrice('');
  };

  const clearSingleFilter = (key: FilterDiagnosticBlockerKey) => {
    if (key === 'price') {
      setMinPrice('');
      setMaxPrice('');
    } else if (key === 'category') {
      setCategoryFilter('all');
    } else if (key === 'cod') {
      setCodFilter('all');
    } else if (key === 'platform') {
      setPlatformFilter('all');
    } else if (key === 'days') {
      setDaysFilter(0);
    } else if (key === 'dialect') {
      setDialectFilter('all');
    } else if (key === 'videoType') {
      setVideoTypeFilter('all');
    }
  };

  const handleLiveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    setLastSearchSummary(null);
    if (!query.trim()) return;

    setSearching(true);
    try {
      const searchTerm = query.trim();
      const res = await searchLiveMetaAds({
        user,
        isAdmin,
        query: searchTerm,
        country,
        platform: platformFilter === 'all' ? undefined : platformFilter,
        category: categoryFilter === 'all' ? undefined : categoryFilter,
        dialect: effectiveDialect,
        synonyms,
      });

      if (res.error) {
        onCreditsUpdated?.(res.remainingCredits, res.dailyPaidSearches);
        setSearchError(sanitizeUserErrorMessage(res.error, FRIENDLY_LOAD_ERROR_AR));
      } else {
        onCreditsUpdated?.(res.remainingCredits, res.dailyPaidSearches);
        if (typeof res.cachedAt === 'number') {
          setLastSearchCachedAt(res.cachedAt);
        }

        const mappedDocs: RealAdDoc[] = res.ads.map((ad, index) => ({
          ...ad,
          id: `live_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
          previous_price: null,
          is_top10: false,
          top10_region: '',
          fetched_by: user.uid,
        }));

        if (mappedDocs.length > 0) {
          onAdsLoaded?.(mappedDocs);
        }

        const adKeys = new Set(mappedDocs.map((ad) => buildAdIdentityKey(ad)));
        setVisibleCount(50);
        setLoadMoreError(null);
        setLastSearchSummary({
          rawReturnedCount: mappedDocs.length,
          fromCache: Boolean(res.fromCache),
          staleFallback: Boolean(res.staleFallback),
          creditsDeducted: res.creditsDeducted ?? 0,
          serverMessage: res.message,
          query: query.trim(),
          country,
          adKeys,
        });
      }
    } catch (err) {
      setSearchError(sanitizeUserErrorMessage(err, FRIENDLY_LOAD_ERROR_AR));
    } finally {
      setSearching(false);
    }
  };

  const filterOptions = useMemo(
    () => ({
      activeSubTab: (activeSubTab === 'saturation' || activeSubTab === 'influencers' ? 'search' : activeSubTab) as
        | 'search'
        | 'price-tracker',
      terms: synonyms,
      country,
      platformFilter,
      daysFilter,
      codFilter,
      categoryFilter,
      dialectFilter,
      videoTypeFilter,
      minPrice,
      maxPrice,
      sortBy,
    }),
    [
      activeSubTab,
      synonyms,
      country,
      platformFilter,
      daysFilter,
      codFilter,
      categoryFilter,
      dialectFilter,
      videoTypeFilter,
      minPrice,
      maxPrice,
      sortBy,
    ]
  );

  const filteredAdsRaw = useMemo(() => filterAndSortAds(ads, filterOptions), [ads, filterOptions]);

  const activeRelevanceQuery = query.trim();
  const { filteredAds, relevanceByAdId } = useMemo(() => {
    const scores = new Map<string, number>();
    if (!activeRelevanceQuery) {
      return { filteredAds: filteredAdsRaw, relevanceByAdId: scores };
    }
    const kept: RealAdDoc[] = [];
    for (const ad of filteredAdsRaw) {
      if (isAdBlockedAsIrrelevant(ad.id, activeRelevanceQuery, irrelevantFeedbackMap)) continue;
      const rel = evaluateAdRelevance(ad, activeRelevanceQuery);
      if (!rel.relevant) continue;
      scores.set(ad.id, rel.confidence);
      kept.push(ad);
    }
    return { filteredAds: kept, relevanceByAdId: scores };
  }, [filteredAdsRaw, activeRelevanceQuery, irrelevantFeedbackMap]);

  const hiddenFilterDiagnosis = useMemo(
    () => (filteredAds.length === 0 ? diagnoseHiddenFilters(ads, filterOptions) : null),
    [ads, filterOptions, filteredAds.length]
  );

  const searchFeedback = useMemo(() => {
    if (!lastSearchSummary) return null;
    return buildAccurateSearchFeedback({
      isRtl,
      displayedCount: filteredAds.length,
      rawReturnedCount: lastSearchSummary.rawReturnedCount,
      fromCache: lastSearchSummary.fromCache,
      staleFallback: lastSearchSummary.staleFallback,
      creditsDeducted: lastSearchSummary.creditsDeducted,
      serverMessage: lastSearchSummary.serverMessage,
      hiddenByFilters: hiddenFilterDiagnosis,
    });
  }, [lastSearchSummary, filteredAds.length, isRtl, hiddenFilterDiagnosis]);

  if (activeSubTab === 'saturation') {
    return (
      <SaturationCalculatorPanel
        lang={lang}
        user={user}
        isAdmin={isAdmin}
        hasUnlimitedCredits={hasUnlimitedCredits}
        liveCredits={liveCredits}
        query={query}
        onQueryChange={setQuery}
        dialectFilter={dialectFilter}
        onDialectFilterChange={setDialectFilter}
        fallbackCountry={country}
        onCreditsUpdated={(next) => onCreditsUpdated?.(next)}
        onAdsLoaded={onAdsLoaded}
      />
    );
  }

  if (activeSubTab === 'influencers') {
    return (
      <AdvertiserSpyPanel
        lang={lang}
        user={user}
        isAdmin={isAdmin}
        hasUnlimitedCredits={hasUnlimitedCredits}
        liveCredits={liveCredits}
        ads={ads}
        followedCompetitors={followedCompetitors}
        onCreditsUpdated={(next) => onCreditsUpdated?.(next)}
        onFollowCompetitor={onFollowCompetitor}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Live Search & Dialect Expansion Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold text-slate-900">
            {activeSubTab === 'price-tracker'
              ? isRtl
                ? 'متتبع تغيّر الأسعار الحقيقي'
                : 'Real Price Tracker'
              : isRtl
                ? 'بحث إعلانات حقيقي في 195+ دولة · ادفع على قد ما تشوف: 1 كريديت = 50 إعلان'
                : locale.search.titleGlobal}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-mono font-semibold text-emerald-700">
              {isRtl ? 'ادفع على قد ما تشوف: 1 كريديت = 50 إعلان (مثلاً 25 إعلان = 0.5 كريديت)' : locale.search.creditsNote}
            </span>
            {dailyPaidSearches && dailyPaidSearches.limit !== null && (
              <span className="font-mono font-bold text-slate-800">
                · {isRtl
                  ? `الحد اليومي (STARTER): ${dailyPaidSearches.used}/${dailyPaidSearches.limit}`
                  : `Daily Starter Limit: ${dailyPaidSearches.used}/${dailyPaidSearches.limit}`}
              </span>
            )}
            <label className="inline-flex items-center gap-1.5 ms-2">
              <span className="font-bold text-slate-700">{locale.search.displayCurrency}:</span>
              <select
                data-testid="display-currency-select"
                value={displayCurrencyMode}
                onChange={(e) => setDisplayCurrencyMode(e.target.value as 'AUTO' | DisplayCurrency)}
                className="px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-800"
              >
                <option value="AUTO">{locale.search.currencyAuto} ({getAutoDisplayCurrency(country)})</option>
                <option value="EGP">EGP</option>
                <option value="USD">USD (1=48 EGP)</option>
                <option value="EUR">EUR (1=52 EGP)</option>
              </select>
            </label>
          </div>
        </div>

        <form onSubmit={handleLiveSearch} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={locale.nav.searchPlaceholder}
              className="w-full px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-4">
            <GlobalCountrySelect
              value={country}
              onChange={setCountry}
              lang={lang}
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={searching}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              <Search className="w-4 h-4" />
              <span>{searching ? locale.search.searching : locale.search.searchBtn}</span>
            </button>
          </div>
        </form>

        {synonyms.length > 1 && (
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {isRtl ? 'مرادفات اللهجات المربوطة تلقائياً: ' : 'Mapped Dialect Synonyms: '}
            </span>
            {synonyms.join(' · ')}
          </div>
        )}

        {/* Real Filters Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-3 border-t border-slate-100">
          <select value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value as typeof platformFilter)} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{isRtl ? 'كل المنصات' : 'All Platforms'}</option>
            <option value="Facebook">Facebook</option>
            <option value="Instagram">Instagram</option>
            <option value="TikTok">TikTok</option>
          </select>

          <select value={daysFilter} onChange={(e) => setDaysFilter(Number(e.target.value))} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value={0}>{isRtl ? 'أي مدة تشغيل' : 'Any Duration'}</option>
            <option value={7}>{isRtl ? '1 - 7 أيام' : '1 - 7 days'}</option>
            <option value={14}>{isRtl ? '1 - 14 يوم' : '1 - 14 days'}</option>
            <option value={30}>{isRtl ? '1 - 30 يوم' : '1 - 30 days'}</option>
            <option value={60}>{isRtl ? '1 - 60 يوم' : '1 - 60 days'}</option>
          </select>

          <select value={codFilter} onChange={(e) => setCodFilter(e.target.value as typeof codFilter)} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{isRtl ? 'COD: الكل' : 'COD: All'}</option>
            <option value="yes">{isRtl ? 'COD: نعم' : 'COD: Yes'}</option>
            <option value="no">{isRtl ? 'COD: لا' : 'COD: No'}</option>
          </select>

          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{isRtl ? 'كل التصنيفات' : 'All Categories'}</option>
            <option value="Beauty">Beauty</option>
            <option value="Health">Health</option>
            <option value="Home">Home</option>
            <option value="Gadgets">Gadgets</option>
            <option value="Fashion">Fashion</option>
            <option value="Kids">Kids</option>
            <option value="Pets">Pets</option>
          </select>

          <select value={dialectFilter} onChange={(e) => setDialectFilter(e.target.value)} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{isRtl ? 'كل اللهجات' : 'All Dialects'}</option>
            <option value="egyptian">{isRtl ? 'مصري' : 'Egyptian'}</option>
            <option value="gulf">{isRtl ? 'خليجي' : 'Gulf'}</option>
            <option value="moroccan">{isRtl ? 'مغربي' : 'Moroccan'}</option>
            <option value="levantine">{isRtl ? 'شامي' : 'Levantine'}</option>
          </select>

          <select value={videoTypeFilter} onChange={(e) => setVideoTypeFilter(e.target.value)} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{isRtl ? 'كل الأنواع' : 'All Formats'}</option>
            <option value="UGC">UGC</option>
            <option value="Animation">Animation</option>
            <option value="Review">Review</option>
            <option value="Unboxing">Unboxing</option>
            <option value="Static">Static</option>
          </select>

          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="most_running">{isRtl ? 'الأكثر تشغيلاً' : 'Most Running'}</option>
            <option value="newest">{isRtl ? 'الأحدث' : 'Newest'}</option>
            <option value="price_low">{isRtl ? 'الأقل سعراً' : 'Lowest Price'}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">{isRtl ? 'نطاق السعر:' : 'Price Range:'}</span>
          <input type="number" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="Min" className="w-24 px-2 py-1 border border-slate-200 rounded" />
          <input type="number" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Max" className="w-24 px-2 py-1 border border-slate-200 rounded" />
        </div>

        {searchError && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{searchError}</span>
          </div>
        )}

        {lastSearchCachedAt !== null && (
          <p className="text-xs text-slate-500">
            {isRtl
              ? `آخر تحديث: من ${Math.max(0, Math.floor((Date.now() - lastSearchCachedAt) / 3600000))} ساعة`
              : `Last updated: ${Math.max(0, Math.floor((Date.now() - lastSearchCachedAt) / 3600000))}h ago`}
          </p>
        )}

        {searchFeedback && (
          <div
            className={`p-3 rounded-lg text-sm border ${
              filteredAds.length === 0
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {searchFeedback}
          </div>
        )}
      </div>

      {/* Results Grid (STRICTLY REAL ADS ONLY) */}
      {filteredAds.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <p className="text-base font-bold text-slate-800">
            {activeSubTab === 'price-tracker'
              ? isRtl
                ? 'لا توجد إعلانات بأسعار مسجلة حالياً.'
                : 'No ads with tracked prices yet.'
              : isRtl
                ? EMPTY_NO_RESULTS_AR
                : EMPTY_NO_RESULTS_EN}
          </p>

          {hiddenFilterDiagnosis && hiddenFilterDiagnosis.keywordAndCountryMatches > 0 && (
            <div className="max-w-xl mx-auto p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2.5">
              <p className="font-semibold">
                {isRtl
                  ? `توجد ${hiddenFilterDiagnosis.keywordAndCountryMatches} نتائج مطابقة للكلمة في الدولة المختارة، لكنها مخفية بسبب الفلاتر التالية:`
                  : `${hiddenFilterDiagnosis.keywordAndCountryMatches} matching ads exist in this country, hidden by these active filters:`}
              </p>
              {hiddenFilterDiagnosis.blockers.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {hiddenFilterDiagnosis.blockers.map((blocker) => (
                    <button
                      key={blocker.key}
                      type="button"
                      onClick={() => clearSingleFilter(blocker.key)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 text-amber-900 font-bold rounded-lg hover:bg-amber-100"
                    >
                      <span>{isRtl ? `إلغاء ${blocker.labelAr}` : `Clear ${blocker.labelEn}`}</span>
                      {blocker.countIfRemoved > 0 && (
                        <span className="font-mono text-emerald-700">({blocker.countIfRemoved})</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {hiddenFilterDiagnosis &&
            hiddenFilterDiagnosis.keywordAndCountryMatches === 0 &&
            hiddenFilterDiagnosis.crossCountryKeywordMatches > 0 && (
              <p className="text-xs text-slate-600">
                {isRtl
                  ? `توجد ${hiddenFilterDiagnosis.crossCountryKeywordMatches} نتائج لهذه الكلمة في دول عربية أخرى — غيّر الدولة من القائمة أعلاه لعرضها.`
                  : `${hiddenFilterDiagnosis.crossCountryKeywordMatches} results exist in other Arab countries — switch country above to view them.`}
              </p>
            )}

          <p className="text-xs text-slate-500">
            {isRtl
              ? 'SouqSpy لا يعرض أي إعلانات وهمية أو تجريبية أبداً.'
              : 'SouqSpy never displays fake or placeholder ads.'}
          </p>
          {(platformFilter !== 'all' ||
            daysFilter > 0 ||
            codFilter !== 'all' ||
            categoryFilter !== 'all' ||
            dialectFilter !== 'all' ||
            videoTypeFilter !== 'all' ||
            minPrice ||
            maxPrice) && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              {isRtl ? 'إعادة ضبط الفلاتر' : 'Reset Filters'}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Counter & Cache Badge */}
          <div
            data-testid="ads-pagination-summary"
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800"
          >
            <span>
              {(() => {
                const shown = Math.min(visibleCount, filteredAds.length);
                const cost =
                  lastSearchSummary?.fromCache || shown <= 0
                    ? 0
                    : Math.max(0.02, Math.round((shown / 50) * 100) / 100);
                const costFormatted = cost.toFixed(2);
                return isRtl
                  ? `تم عرض ${shown} إعلان · التكلفة: ${costFormatted} كريديت · عرضت ${shown} من ${filteredAds.length} إعلان متاح`
                  : `Showing ${shown} of ${filteredAds.length} ads · Cost: ${costFormatted} credits`;
              })()}
            </span>
            {lastSearchSummary?.fromCache && (
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                {isRtl ? 'من الكاش - مجاني' : 'From Cache - Free'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAds.slice(0, visibleCount).map((ad) => {
              const effectivePrice = resolveAdEffectivePrice(ad);
              return (
                <div key={ad.id} className="space-y-2">
                  <AdCard
                    ad={ad}
                    lang={lang}
                    displayCurrency={effectiveDisplayCurrency}
                    relevanceConfidence={relevanceByAdId.get(ad.id) ?? null}
                    onMarkIrrelevant={
                      activeRelevanceQuery
                        ? (targetAd) => {
                            const res = recordIrrelevantFeedback(
                              targetAd.id,
                              activeRelevanceQuery,
                              user.uid
                            );
                            setIrrelevantFeedbackMap({ ...res.map });
                          }
                        : undefined
                    }
                    onSaveFavorite={onSaveFavorite}
                    onFollowCompetitor={onFollowCompetitor}
                    isFollowed={followedCompetitors.some(
                      (fc) => fc.competitor_name.toLowerCase() === ad.advertiser_name.toLowerCase()
                    )}
                    onUpdatePrice={onUpdatePrice}
                  />
                  {activeSubTab === 'price-tracker' &&
                    ad.previous_price &&
                    effectivePrice &&
                    ad.previous_price > effectivePrice && (
                      <div className="text-xs font-bold text-emerald-700 flex items-center gap-1 px-2">
                        <TrendingDown className="w-3.5 h-3.5" />
                        <span>{`نزل السعر من ${ad.previous_price} لـ ${effectivePrice}`}</span>
                      </div>
                    )}
                </div>
              );
            })}
          </div>

          {/* Unlimited Load More (up to 50 per batch, proportional cost) */}
          {visibleCount < filteredAds.length && (() => {
            const nextBatchCount = Math.min(50, Math.max(0, filteredAds.length - visibleCount));
            const nextBatchCost =
              lastSearchSummary?.fromCache || isAdmin || hasUnlimitedCredits || user.ai_unlimited
                ? 0
                : Math.max(0.02, Math.round((nextBatchCount / 50) * 100) / 100);
            const balanceVal = (Math.round(Number(liveCredits ?? user.ai_credits ?? 0) * 100) / 100).toFixed(2);
            const nextBatchCostText = nextBatchCost.toFixed(2);
            return (
              <div className="flex flex-col items-center gap-2 pt-2">
                {!isAdmin && !hasUnlimitedCredits && !user.ai_unlimited && !lastSearchSummary?.fromCache && (
                  <p className="text-xs text-slate-600 font-semibold">
                    {isRtl
                      ? `سيتم خصم ${nextBatchCostText} كريديت لعرض ${nextBatchCount} إعلان إضافي. رصيدك: ${balanceVal}`
                      : `${nextBatchCostText} credits will be deducted to load ${nextBatchCount} more ads. Balance: ${balanceVal}`}
                  </p>
                )}
                {loadMoreError && (
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    <span>{loadMoreError}</span>
                    <a
                      href="#pricing"
                      className="px-2.5 py-1 rounded bg-red-700 text-white hover:bg-red-800"
                    >
                      {isRtl ? 'اشحن رصيد' : 'Top Up Credits'}
                    </a>
                  </div>
                )}
                <button
                  type="button"
                  data-testid="load-more-ads-btn"
                  onClick={() => {
                    const balance = liveCredits ?? user.ai_credits ?? 0;
                    const isFree =
                      Boolean(isAdmin || hasUnlimitedCredits || user.ai_unlimited || lastSearchSummary?.fromCache);
                    if (!isFree && balance < 0.02) {
                      setLoadMoreError(
                        isRtl ? 'رصيدك خلص، اشحن عشان تكمل' : 'You are out of credits. Top up to continue.'
                      );
                      return;
                    }
                    setLoadMoreError(null);
                    setVisibleCount((prev) => prev + 50);
                  }}
                  className="px-5 py-2.5 text-sm font-bold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                >
                  {lastSearchSummary?.fromCache || isAdmin || hasUnlimitedCredits || user.ai_unlimited
                    ? isRtl
                      ? `عرض ${nextBatchCount} إعلان إضافي (مجاني)`
                      : `Load ${nextBatchCount} More Ads (Free)`
                    : isRtl
                      ? `عرض ${nextBatchCount} إعلان إضافي - ${nextBatchCostText} كريديت`
                      : `Load ${nextBatchCount} More Ads - ${nextBatchCostText} Credits`}
                </button>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
