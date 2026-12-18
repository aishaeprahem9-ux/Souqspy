import React, { useEffect, useMemo, useState } from 'react';
import { Search, AlertCircle, TrendingDown, Bookmark, History, Trash2 } from 'lucide-react';
import { auth } from '../../firebase';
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
  deleteSavedSearchFromFirestore,
  deleteSearchHistoryFromFirestore,
  recordSearchHistoryToFirestore,
  saveUserSearchToFirestore,
} from '../../services/userWorkspaceStore';
import {
  buildAccurateSearchFeedback,
  buildAdIdentityKey,
  diagnoseHiddenFilters,
  filterAndSortAds,
  getBlockerLabel,
  getEmptyNoResults,
  getFriendlyLoadError,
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
import {
  createT,
  getCategoryLabel,
  getDialectLabel,
  getVideoFormatLabel,
} from '../../utils/translations';
import { SaturationCalculatorPanel } from './SaturationCalculatorPanel';
import { AdvertiserSpyPanel } from './AdvertiserSpyPanel';
import type {
  FollowedCompetitorDoc,
  Language,
  RealAdDoc,
  SavedSearchDoc,
  SearchHistoryDoc,
  UserProfile,
} from '../../types';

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
  savedSearches?: SavedSearchDoc[];
  searchHistory?: SearchHistoryDoc[];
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
  savedSearches = [],
  searchHistory = [],
  dailyPaidSearches,
  onCreditsUpdated,
  onAdsLoaded,
  onSaveFavorite,
  onFollowCompetitor,
  onUpdatePrice,
}) => {
  const tr = createT(lang);
  const locale = getLocale(lang);
  const resolvedCountryCodes = useMemo(
    () => resolveEnabledCountries(enabledCountries, expandAllCountries),
    [enabledCountries, expandAllCountries]
  );
  const activeCountries = useMemo(
    () => getActiveArabCountries(resolvedCountryCodes),
    [resolvedCountryCodes]
  );
  const initialCountry = isCountryActiveForScraping(user.country || 'EG', resolvedCountryCodes)
    ? user.country || 'EG'
    : activeCountries[0]?.code || 'EG';
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState(initialCountry);
  const [displayCurrencyMode, setDisplayCurrencyMode] = useState<'AUTO' | DisplayCurrency>('AUTO');
  const effectiveDisplayCurrency: DisplayCurrency =
    displayCurrencyMode === 'AUTO' ? getAutoDisplayCurrency(country) : displayCurrencyMode;
  const [irrelevantFeedbackMap, setIrrelevantFeedbackMap] = useState(() => loadIrrelevantFeedback(user.uid));
  const [visibleCount, setVisibleCount] = useState(50);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [savingSearch, setSavingSearch] = useState(false);
  const [savedSearchNotice, setSavedSearchNotice] = useState<string | null>(null);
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

  useEffect(() => {
    setSearchError(null);
    setLastSearchSummary(null);
    setLastSearchCachedAt(null);
    setLoadMoreError(null);
    setSavedSearchNotice(null);
    setIrrelevantFeedbackMap(loadIrrelevantFeedback(user.uid));
  }, [user.uid]);

  const handleSaveCurrentSearch = async () => {
    const cleanQuery = query.trim();
    if (!cleanQuery || !auth.currentUser || auth.currentUser.uid !== user.uid || savingSearch) return;
    setSavingSearch(true);
    setSavedSearchNotice(null);
    try {
      await saveUserSearchToFirestore({
        uid: user.uid,
        title: `${cleanQuery} (${country})`,
        query: cleanQuery,
        country,
        platform: platformFilter === 'all' ? 'ALL' : platformFilter,
        category: categoryFilter === 'all' ? 'ALL' : categoryFilter,
        dialect: dialectFilter === 'all' ? effectiveDialect : dialectFilter,
      });
      setSavedSearchNotice(tr('common.saved'));
      setTimeout(() => setSavedSearchNotice(null), 2000);
    } catch {
      // ignore non-fatal save errors
    } finally {
      setSavingSearch(false);
    }
  };

  const handleLiveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    setLastSearchSummary(null);
    if (!query.trim()) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
      setSearchError(getFriendlyLoadError(lang));
      return;
    }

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
        setSearchError(sanitizeUserErrorMessage(res.error, getFriendlyLoadError(lang)));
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
          userId: user.uid,
          ownerId: user.uid,
          fetched_by: user.uid,
        }));

        if (mappedDocs.length > 0) {
          onAdsLoaded?.(mappedDocs);
        }

        void recordSearchHistoryToFirestore({
          uid: user.uid,
          query: searchTerm,
          country,
          platform: platformFilter === 'all' ? 'ALL' : platformFilter,
          category: categoryFilter === 'all' ? 'ALL' : categoryFilter,
          dialect: effectiveDialect,
          resultsCount: mappedDocs.length,
        }).catch(() => {});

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
      setSearchError(sanitizeUserErrorMessage(err, getFriendlyLoadError(lang)));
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
      isRtl: lang === 'ar',
      lang,
      displayedCount: filteredAds.length,
      rawReturnedCount: lastSearchSummary.rawReturnedCount,
      fromCache: lastSearchSummary.fromCache,
      staleFallback: lastSearchSummary.staleFallback,
      creditsDeducted: lastSearchSummary.creditsDeducted,
      serverMessage: lastSearchSummary.serverMessage,
      hiddenByFilters: hiddenFilterDiagnosis,
      filterOptions,
    });
  }, [lastSearchSummary, filteredAds.length, lang, hiddenFilterDiagnosis, filterOptions]);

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
              ? tr('nav.priceTracker')
              : tr('search.realSearchTitle')}
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-mono font-semibold text-emerald-700">
              {tr('search.creditsRateNotice')}
            </span>
            {dailyPaidSearches && dailyPaidSearches.limit !== null && (
              <span className="font-mono font-bold text-slate-800">
                · {tr('search.dailyStarterLimit')}: {dailyPaidSearches.used}/{dailyPaidSearches.limit}
              </span>
            )}
            <label className="inline-flex items-center gap-1.5 ms-2">
              <span className="font-bold text-slate-700">{tr('common.currency')}:</span>
              <select
                data-testid="display-currency-select"
                value={displayCurrencyMode}
                onChange={(e) => setDisplayCurrencyMode(e.target.value as 'AUTO' | DisplayCurrency)}
                className="px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-800"
              >
                <option value="AUTO">{locale.search.currencyAuto} ({getAutoDisplayCurrency(country)})</option>
                <option value="EGP">EGP</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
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
              placeholder={tr('search.keywordPlaceholder')}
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

          <div className="md:col-span-2 flex items-center gap-1.5">
            <button
              type="submit"
              disabled={searching}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              <Search className="w-4 h-4" />
              <span>{searching ? tr('common.searching') : tr('common.search')}</span>
            </button>
            {activeSubTab === 'search' && query.trim() && (
              <button
                type="button"
                disabled={savingSearch}
                onClick={() => void handleSaveCurrentSearch()}
                title={lang === 'ar' ? 'حفظ البحث في حسابك' : 'Save search'}
                className="px-3 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
              >
                <Bookmark className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>

        {savedSearchNotice && (
          <p className="text-xs font-bold text-emerald-700">{savedSearchNotice}</p>
        )}

        {activeSubTab === 'search' && (savedSearches.length > 0 || searchHistory.length > 0) && (
          <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
            {savedSearches.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                  <Bookmark className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{lang === 'ar' ? 'عمليات البحث المحفوظة:' : 'Saved Searches:'}</span>
                </span>
                {savedSearches.slice(0, 8).map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 border border-emerald-200 rounded-md text-emerald-900"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(item.query);
                        if (item.country) setCountry(item.country);
                      }}
                      className="font-semibold hover:underline"
                    >
                      {item.title || item.query}
                    </button>
                    <button
                      type="button"
                      aria-label={lang === 'ar' ? 'حذف البحث المحفوظ' : 'Delete saved search'}
                      onClick={() => {
                        if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
                        void deleteSavedSearchFromFirestore({ uid: user.uid, searchId: item.id });
                      }}
                      className="text-emerald-700 hover:text-red-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {searchHistory.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-bold text-slate-600">
                  <History className="w-3.5 h-3.5 text-slate-500" />
                  <span>{lang === 'ar' ? 'سجل البحث:' : 'Search History:'}</span>
                </span>
                {searchHistory.slice(0, 8).map((entry) => (
                  <span
                    key={entry.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-md text-slate-700"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(entry.query);
                        if (entry.country) setCountry(entry.country);
                      }}
                      className="hover:underline"
                    >
                      {entry.query} ({entry.country})
                    </button>
                    <button
                      type="button"
                      aria-label={lang === 'ar' ? 'حذف من السجل' : 'Delete search history item'}
                      onClick={() => {
                        if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
                        void deleteSearchHistoryFromFirestore({ uid: user.uid, historyId: entry.id });
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {synonyms.length > 1 && (
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {tr('search.mappedSynonyms')}{' '}
            </span>
            {synonyms.join(' · ')}
          </div>
        )}

        {/* Real Filters Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-3 border-t border-slate-100">
          <select value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value as typeof platformFilter)} aria-label={tr('filters.allPlatforms')} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{tr('filters.allPlatforms')}</option>
            <option value="Facebook">Facebook</option>
            <option value="Instagram">Instagram</option>
            <option value="TikTok">TikTok</option>
          </select>

          <select value={daysFilter} onChange={(e) => setDaysFilter(Number(e.target.value))} aria-label={tr('filters.anyDuration')} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value={0}>{tr('filters.anyDuration')}</option>
            <option value={7}>{tr('filters.days1_7')}</option>
            <option value={14}>{tr('filters.days1_14')}</option>
            <option value={30}>{tr('filters.days1_30')}</option>
            <option value={60}>{tr('filters.days1_60')}</option>
          </select>

          <select value={codFilter} onChange={(e) => setCodFilter(e.target.value as typeof codFilter)} aria-label={tr('filters.codAll')} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{tr('filters.codAll')}</option>
            <option value="yes">{tr('filters.codYes')}</option>
            <option value="no">{tr('filters.codNo')}</option>
          </select>

          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label={tr('filters.allCategories')} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{tr('filters.allCategories')}</option>
            <option value="Beauty">{getCategoryLabel(lang, 'Beauty')}</option>
            <option value="Health">{getCategoryLabel(lang, 'Health')}</option>
            <option value="Home">{getCategoryLabel(lang, 'Home')}</option>
            <option value="Gadgets">{getCategoryLabel(lang, 'Gadgets')}</option>
            <option value="Fashion">{getCategoryLabel(lang, 'Fashion')}</option>
            <option value="Kids">{getCategoryLabel(lang, 'Kids')}</option>
            <option value="Pets">{getCategoryLabel(lang, 'Pets')}</option>
          </select>

          <select value={dialectFilter} onChange={(e) => setDialectFilter(e.target.value)} aria-label={tr('filters.allDialects')} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{tr('filters.allDialects')}</option>
            <option value="egyptian">{getDialectLabel(lang, 'egyptian')}</option>
            <option value="gulf">{getDialectLabel(lang, 'gulf')}</option>
            <option value="moroccan">{getDialectLabel(lang, 'moroccan')}</option>
            <option value="levantine">{getDialectLabel(lang, 'levantine')}</option>
          </select>

          <select value={videoTypeFilter} onChange={(e) => setVideoTypeFilter(e.target.value)} aria-label={tr('filters.allFormats')} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="all">{tr('filters.allFormats')}</option>
            <option value="UGC">{getVideoFormatLabel(lang, 'UGC')}</option>
            <option value="Animation">{getVideoFormatLabel(lang, 'Animation')}</option>
            <option value="Review">{getVideoFormatLabel(lang, 'Review')}</option>
            <option value="Unboxing">{getVideoFormatLabel(lang, 'Unboxing')}</option>
            <option value="Static">{getVideoFormatLabel(lang, 'Static')}</option>
          </select>

          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} aria-label={tr('filters.mostRunning')} className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg">
            <option value="most_running">{tr('filters.mostRunning')}</option>
            <option value="newest">{tr('filters.newest')}</option>
            <option value="price_low">{tr('filters.lowestPrice')}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">{tr('filters.priceRange')}</span>
          <input
            type="number"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            placeholder={tr('filters.minPrice')}
            className="w-24 px-2 py-1 border border-slate-200 rounded"
          />
          <input
            type="number"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder={tr('filters.maxPrice')}
            className="w-24 px-2 py-1 border border-slate-200 rounded"
          />
        </div>

        {searchError && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{searchError}</span>
          </div>
        )}

        {lastSearchCachedAt !== null && (
          <p className="text-xs text-slate-500">
            {tr('search.lastUpdated')}:{' '}
            {tr('common.hoursAgo', {
              count: Math.max(0, Math.floor((Date.now() - lastSearchCachedAt) / 3600000)),
            })}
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
              ? tr('search.noSavedAdsYet')
              : getEmptyNoResults(lang)}
          </p>

          {hiddenFilterDiagnosis && hiddenFilterDiagnosis.keywordAndCountryMatches > 0 && (
            <div className="max-w-xl mx-auto p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2.5">
              <p className="font-semibold">
                {tr('search.hiddenByFilters', {
                  message: getEmptyNoResults(lang),
                  count: hiddenFilterDiagnosis.keywordAndCountryMatches,
                  blockers: '',
                }).replace(/\s*\)\s*$/, '')}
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
                      <span>{tr('filters.clearFilter', { label: getBlockerLabel(blocker, filterOptions, lang) })}</span>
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
                {tr('search.noSavedAdsYet')} ({hiddenFilterDiagnosis.crossCountryKeywordMatches})
              </p>
            )}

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
              {tr('common.resetFilters')}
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
                return tr('search.showingXofYAds', {
                  shown,
                  total: filteredAds.length,
                  cost: costFormatted,
                });
              })()}
            </span>
            {lastSearchSummary?.fromCache && (
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                {tr('search.fromCacheFree')}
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
                        <span>
                          {tr('search.priceDroppedNotice', {
                            prev: ad.previous_price,
                            curr: effectivePrice,
                          })}
                        </span>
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
                    {tr('search.costLabel', { cost: nextBatchCostText })} · {tr('nav.aiCredits')}: {balanceVal}
                  </p>
                )}
                {loadMoreError && (
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    <span>{loadMoreError}</span>
                    <a
                      href="#pricing"
                      className="px-2.5 py-1 rounded bg-red-700 text-white hover:bg-red-800"
                    >
                      {tr('search.topUpCredits')}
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
                      setLoadMoreError(tr('nav.creditExhausted'));
                      return;
                    }
                    setLoadMoreError(null);
                    setVisibleCount((prev) => prev + 50);
                  }}
                  className="px-5 py-2.5 text-sm font-bold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                >
                  {tr('search.loadMoreAds', { count: nextBatchCount })}
                  {lastSearchSummary?.fromCache || isAdmin || hasUnlimitedCredits || user.ai_unlimited
                    ? ''
                    : ` · ${nextBatchCostText} ${tr('common.credits')}`}
                </button>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
