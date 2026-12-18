import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Check,
  Copy,
  ExternalLink,
  Flame,
  FolderPlus,
  GitCompare,
  Heart,
  Link2,
  Loader2,
  Package,
  Search,
  Store,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { getArabCountry } from '../../utils/arabCountries';
import { GLOBAL_COUNTRIES } from '../../utils/globalCountries';
import {
  SPY_COMPARE_CREDIT_COST,
  SPY_FULL_ADS_CREDIT_COST,
  SPY_PAGES_LIST_CREDIT_COST,
  SPY_PROFILE_CREDIT_COST,
  aggregateAdsByPage,
  buildAdvertiserComparison,
  searchPageByNameOrUrl,
  searchPagesByProductNiche,
  type AggregatedAdvertiserPage,
  type SpySortBy,
} from '../../utils/advertiserSpy';
import { searchLiveMetaAds, spyBillingClient } from '../../services/apiClient';
import type { FollowedCompetitorDoc, Language, RealAdDoc, UserProfile } from '../../types';

export interface SpyBillingOverrideResult {
  ok: boolean;
  creditsDeducted?: number;
  remainingCredits?: number;
  unlimited?: boolean;
  message?: string;
  error?: string;
}

export interface AdvertiserSpyPanelProps {
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  ads: RealAdDoc[];
  followedCompetitors: FollowedCompetitorDoc[];
  onCreditsUpdated?: (remainingCredits?: number) => void;
  onFollowCompetitor?: (ad: RealAdDoc) => void;
  onBillingOverride?: (params: {
    action: 'list_pages' | 'page_ads' | 'profile' | 'compare';
    targetLabel: string;
    mode: 'check' | 'commit';
  }) => Promise<SpyBillingOverrideResult>;
}

interface FavoriteAdvertiserRecord {
  pageId: string;
  pageName: string;
  platform: 'Facebook' | 'Instagram' | 'TikTok';
  country: string;
  groupName: string;
  alertsEnabled: boolean;
  channels: { whatsapp: boolean; inApp: boolean; email: boolean };
  addedAt: string;
}

const DEFAULT_GROUPS = ['منافسين العناية بالبشرة', 'منافسين العبايات', 'عام'];

function loadFavStorage(uid: string): FavoriteAdvertiserRecord[] {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`souqspy_fav_adv_${cleanUid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFavStorage(uid: string, list: FavoriteAdvertiserRecord[]) {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`souqspy_fav_adv_${cleanUid}`, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

function loadGroupsStorage(uid: string): string[] {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid || typeof window === 'undefined') return DEFAULT_GROUPS;
  try {
    const raw = window.localStorage.getItem(`souqspy_adv_groups_${cleanUid}`);
    if (!raw) return DEFAULT_GROUPS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_GROUPS;
  } catch {
    return DEFAULT_GROUPS;
  }
}

function saveGroupsStorage(uid: string, groups: string[]) {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`souqspy_adv_groups_${cleanUid}`, JSON.stringify(groups));
  } catch {
    // ignore storage quota errors
  }
}

function formatStatusBadge(status: AggregatedAdvertiserPage['status'], isRtl: boolean) {
  if (status === 'active') {
    return {
      text: isRtl ? 'نشط الآن' : 'Active Now',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (status === 'paused') {
    return {
      text: isRtl ? 'متوقف مؤقتاً' : 'Paused',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    text: isRtl ? 'متوقف' : 'Stopped',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  };
}

function formatGrowthLabel(growth: AggregatedAdvertiserPage['growth'], isRtl: boolean) {
  if (growth === 'increasing') {
    return { text: isRtl ? 'متصاعد' : 'Increasing', cls: 'text-emerald-700', Icon: TrendingUp };
  }
  if (growth === 'decreasing') {
    return { text: isRtl ? 'متراجع' : 'Decreasing', cls: 'text-red-600', Icon: TrendingDown };
  }
  return { text: isRtl ? 'مستقر' : 'Stable', cls: 'text-slate-600', Icon: null };
}

function PageAvatar({ page }: { page: AggregatedAdvertiserPage }) {
  const initial = (page.pageName.trim()[0] || 'M').toUpperCase();
  if (page.avatarUrl) {
    return (
      <img
        src={page.avatarUrl}
        alt={page.pageName}
        className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
      />
    );
  }
  return (
    <div className="w-10 h-10 rounded-full bg-slate-900 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
      {initial}
    </div>
  );
}

export const AdvertiserSpyPanel: React.FC<AdvertiserSpyPanelProps> = ({
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  ads,
  followedCompetitors,
  onCreditsUpdated,
  onFollowCompetitor,
  onBillingOverride,
}) => {
  const isRtl = lang === 'ar';
  const unlimitedUser = isAdmin || hasUnlimitedCredits || Boolean(user.ai_unlimited);
  const displayedCredits = liveCredits !== null ? liveCredits : user.ai_credits;

  const [liveAds, setLiveAds] = useState<RealAdDoc[]>([]);
  const [liveSearching, setLiveSearching] = useState(false);

  const mergedAds = useMemo(() => {
    if (liveAds.length === 0) return ads;
    const seen = new Set<string>();
    const out: RealAdDoc[] = [];
    for (const item of [...liveAds, ...ads]) {
      const key = `${item.advertiser_name}|${item.ad_library_url || ''}|${(item.ad_text || '').slice(0, 60)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    return out;
  }, [liveAds, ads]);

  const allPages = useMemo(() => aggregateAdsByPage(mergedAds), [mergedAds]);

  // View mode & dual search state
  const [searchTab, setSearchTab] = useState<'page' | 'niche' | 'favorites'>('niche');
  const [pageQuery, setPageQuery] = useState('');
  const [submittedPageQuery, setSubmittedPageQuery] = useState('');

  const [nicheQuery, setNicheQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('ALL');
  const [platformFilter, setPlatformFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<SpySortBy>('most_ads');

  // Compare & Profile state
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [profileShowAllAds, setProfileShowAllAds] = useState(false);
  const [unlockedProfileIds, setUnlockedProfileIds] = useState<Set<string>>(() => new Set());

  // Feedback banner & copy state
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);

  // Favorites & Competitor Groups
  const [favoritesList, setFavoritesList] = useState<FavoriteAdvertiserRecord[]>(() =>
    loadFavStorage(user.uid)
  );
  const [groups, setGroups] = useState<string[]>(() => loadGroupsStorage(user.uid));
  const [activeGroupFilter, setActiveGroupFilter] = useState<string>('ALL');
  const [newGroupName, setNewGroupName] = useState('');

  useEffect(() => {
    setLiveAds([]);
    setSelectedCompareIds([]);
    setShowCompareModal(false);
    setActiveProfileId(null);
    setUnlockedProfileIds(new Set());
    setBanner(null);
    setFavoritesList(loadFavStorage(user.uid));
    setGroups(loadGroupsStorage(user.uid));
    setActiveGroupFilter('ALL');
  }, [user.uid]);

  useEffect(() => {
    saveFavStorage(user.uid, favoritesList);
  }, [user.uid, favoritesList]);

  useEffect(() => {
    saveGroupsStorage(user.uid, groups);
  }, [user.uid, groups]);

  const callBilling = (params: {
    action: 'list_pages' | 'page_ads' | 'profile' | 'compare';
    targetLabel: string;
    mode: 'check' | 'commit';
  }): Promise<SpyBillingOverrideResult> => {
    if (onBillingOverride) {
      return onBillingOverride(params);
    }
    return spyBillingClient({
      user,
      isAdmin,
      action: params.action,
      targetLabel: params.targetLabel,
      mode: params.mode,
    });
  };

  const runIndependentApifySearch = async (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (!clean || liveSearching) return;
    setLiveSearching(true);
    setBanner(null);
    const targetCountry = countryFilter === 'ALL' ? user.country || 'EG' : countryFilter;
    try {
      const res = await searchLiveMetaAds({
        user,
        isAdmin,
        query: clean,
        country: targetCountry,
        limit: 30,
      });
      if (res.error) {
        setBanner({ type: 'error', text: res.error });
        return;
      }
      const mapped: RealAdDoc[] = res.ads.map((ad, idx) => ({
        id: `spy_live_${Date.now()}_${idx}`,
        advertiser_name: ad.advertiser_name,
        ad_text: ad.ad_text,
        media_url: ad.media_url,
        media_type: ad.media_type,
        country: ad.country,
        platform: ad.platform,
        start_date: ad.start_date,
        days_running: ad.days_running,
        ad_library_url: ad.ad_library_url,
        price: ad.price,
        previous_price: null,
        currency: ad.currency,
        cod_detected: ad.cod_detected,
        category: ad.category,
        dialect: ad.dialect,
        video_type: ad.video_type,
        is_top10: false,
        top10_region: '',
        source: 'apify',
        userId: user.uid,
        ownerId: user.uid,
        fetched_by: user.uid,
      }));
      if (mapped.length > 0) {
        setLiveAds((prev) => [...mapped, ...prev]);
        setBanner({
          type: 'success',
          text: isRtl
            ? `تم جلب ${mapped.length} إعلان حقيقي من مكتبة إعلانات Meta لـ "${clean}".`
            : `Fetched ${mapped.length} live Meta ads for "${clean}".`,
        });
      } else {
        setBanner({
          type: 'info',
          text: isRtl
            ? `لم يتم العثور على إعلانات نشطة لـ "${clean}" على Meta الآن.`
            : `No active Meta ads found for "${clean}" right now.`,
        });
      }
      if (typeof res.remainingCredits === 'number' && !unlimitedUser) {
        onCreditsUpdated?.(res.remainingCredits);
      }
    } finally {
      setLiveSearching(false);
    }
  };

  const chargeAndProceed = async (
    action: 'profile' | 'page_ads' | 'compare' | 'list_pages',
    targetLabel: string,
    onSuccess: () => void
  ) => {
    setBillingBusy(true);
    setBanner(null);
    try {
      const checkRes = await callBilling({ action, targetLabel, mode: 'commit' });
      if (!checkRes.ok) {
        setBanner({
          type: 'error',
          text: checkRes.error || (isRtl ? 'رصيدك مش كفاية' : 'Insufficient credits'),
        });
        return;
      }
      if (!checkRes.unlimited && typeof checkRes.remainingCredits === 'number') {
        onCreditsUpdated?.(checkRes.remainingCredits);
      }
      if (checkRes.message) {
        setBanner({ type: 'success', text: checkRes.message });
      }
      onSuccess();
    } finally {
      setBillingBusy(false);
    }
  };

  const handleOpenProfile = async (page: AggregatedAdvertiserPage, openAdsTab = false) => {
    if (unlockedProfileIds.has(page.id) && !openAdsTab) {
      setActiveProfileId(page.id);
      setProfileShowAllAds(openAdsTab);
      return;
    }
    await chargeAndProceed(
      openAdsTab ? 'page_ads' : 'profile',
      page.pageName,
      () => {
        setUnlockedProfileIds((prev) => {
          const next = new Set(prev);
          next.add(page.id);
          return next;
        });
        setActiveProfileId(page.id);
        setProfileShowAllAds(openAdsTab);
      }
    );
  };

  const handleOpenCompare = async () => {
    if (selectedCompareIds.length < 2) {
      setBanner({
        type: 'info',
        text: isRtl ? 'اختر معلنين (2 على الأقل) للمقارنة' : 'Select at least 2 advertisers to compare',
      });
      return;
    }
    await chargeAndProceed(
      'compare',
      `${selectedCompareIds.length} صفحات`,
      () => {
        setShowCompareModal(true);
      }
    );
  };

  const toggleCompare = (pageId: string) => {
    setSelectedCompareIds((prev) =>
      prev.includes(pageId) ? prev.filter((id) => id !== pageId) : [...prev, pageId]
    );
  };

  const toggleFavorite = (page: AggregatedAdvertiserPage) => {
    setFavoritesList((prev) => {
      const exists = prev.some((f) => f.pageId === page.id);
      if (exists) {
        setBanner({ type: 'info', text: isRtl ? `تم إزالة "${page.pageName}" من المفضلة` : 'Removed from favorites' });
        return prev.filter((f) => f.pageId !== page.id);
      }
      const nextGroup = activeGroupFilter !== 'ALL' ? activeGroupFilter : groups[0] || 'عام';
      setBanner({
        type: 'success',
        text: isRtl
          ? `تمت إضافة "${page.pageName}" للمفضلة (${nextGroup})`
          : `Added "${page.pageName}" to favorites`,
      });
      return [
        {
          pageId: page.id,
          pageName: page.pageName,
          platform: page.platform,
          country: page.country,
          groupName: nextGroup,
          alertsEnabled: true,
          channels: { whatsapp: true, inApp: true, email: true },
          addedAt: new Date().toISOString(),
        },
        ...prev,
      ];
    });
  };

  const updateFavoriteGroup = (pageId: string, groupName: string) => {
    setFavoritesList((prev) =>
      prev.map((f) => (f.pageId === pageId ? { ...f, groupName } : f))
    );
  };

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim().slice(0, 60);
    if (!trimmed) return;
    if (!groups.includes(trimmed)) {
      setGroups((prev) => [...prev, trimmed]);
    }
    setActiveGroupFilter(trimmed);
    setNewGroupName('');
  };

  const handleCopyLink = (page: AggregatedAdvertiserPage) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(page.pageUrl).catch(() => {});
    }
    setCopiedId(page.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const isTracked = (page: AggregatedAdvertiserPage) =>
    followedCompetitors.some(
      (fc) => fc.competitor_name.toLowerCase() === page.pageName.toLowerCase()
    );

  const isFav = (pageId: string) => favoritesList.some((f) => f.pageId === pageId);

  // Derived lists
  const pageSearchResult = useMemo(
    () => searchPageByNameOrUrl(allPages, submittedPageQuery),
    [allPages, submittedPageQuery]
  );

  const nichePages = useMemo(
    () =>
      searchPagesByProductNiche(allPages, {
        query: nicheQuery,
        country: countryFilter,
        platform: platformFilter,
        status: statusFilter,
        sortBy,
      }).slice(0, 30),
    [allPages, nicheQuery, countryFilter, platformFilter, statusFilter, sortBy]
  );

  const favoritePages = useMemo(() => {
    const filteredFavs =
      activeGroupFilter === 'ALL'
        ? favoritesList
        : favoritesList.filter((f) => f.groupName === activeGroupFilter);
    return filteredFavs.map((fav) => ({
      fav,
      page: allPages.find((p) => p.id === fav.pageId) || null,
    }));
  }, [favoritesList, activeGroupFilter, allPages]);

  const activeProfilePage = useMemo(
    () => (activeProfileId ? allPages.find((p) => p.id === activeProfileId) || null : null),
    [activeProfileId, allPages]
  );

  const comparedPages = useMemo(
    () => allPages.filter((p) => selectedCompareIds.includes(p.id)),
    [allPages, selectedCompareIds]
  );

  const comparisonRows = useMemo(
    () => buildAdvertiserComparison(comparedPages),
    [comparedPages]
  );

  // === DEDICATED ADVERTISER PROFILE VIEW ===
  if (activeProfilePage) {
    const c = getArabCountry(activeProfilePage.country);
    const statusBadge = formatStatusBadge(activeProfilePage.status, isRtl);
    const act = activeProfilePage.activity;
    const maxMonth = Math.max(1, act.thisMonthCount, act.lastMonthCount);

    return (
      <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'} data-testid="spy-profile-view">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveProfileId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900"
            >
              <ArrowRight className="w-4 h-4" />
              <span>{isRtl ? 'رجوع لقائمة المعلنين' : 'Back to Advertisers'}</span>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => toggleFavorite(activeProfilePage)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border ${
                  isFav(activeProfilePage.id)
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${isFav(activeProfilePage.id) ? 'fill-red-600 text-red-600' : ''}`} />
                <span>{isRtl ? (isFav(activeProfilePage.id) ? 'في المفضلة' : 'إضافة للمفضلة') : 'Favorite'}</span>
              </button>
              <button
                type="button"
                onClick={() => onFollowCompetitor?.(activeProfilePage.newestAd)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{isTracked(activeProfilePage) ? (isRtl ? 'متابَع' : 'Tracked') : isRtl ? 'تتبع الصفحة' : 'Track Page'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopyLink(activeProfilePage)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-white text-slate-700"
              >
                {copiedId === activeProfilePage.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{isRtl ? 'نسخ الرابط' : 'Copy Link'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-start gap-4">
            <PageAvatar page={activeProfilePage} />
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold text-slate-900">{activeProfilePage.pageName}</h2>
                {activeProfilePage.verified && (
                  <BadgeCheck className="w-5 h-5 text-sky-600 shrink-0" />
                )}
                <span className={`px-2 py-0.5 text-xs font-bold rounded border ${statusBadge.cls}`}>
                  {statusBadge.text}
                </span>
                {act.isExpanding && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-extrabold rounded bg-orange-50 border border-orange-200 text-orange-700">
                    <Flame className="w-3.5 h-3.5" />
                    <span>توسّع 🔥 (EXPANDING)</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span>{c.flag} {isRtl ? c.nameAr : c.nameEn}</span>
                <span>• المنصات: {activeProfilePage.platforms.join(' · ')}</span>
                <span>• أول ظهور: {activeProfilePage.firstSeenDate}</span>
                <span>• آخر نشاط: {activeProfilePage.lastActiveDate}</span>
              </div>
            </div>
          </div>

          {/* Activity Analysis KPIs + Chart */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{isRtl ? 'إعلانات جديدة (7 أيام)' : 'New Ads (7d)'}</div>
              <div className="text-xl font-extrabold font-mono text-slate-900 mt-1">{act.newLast7Days}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{isRtl ? 'إعلانات جديدة (30 يوم)' : 'New Ads (30d)'}</div>
              <div className="text-xl font-extrabold font-mono text-emerald-700 mt-1">{act.newLast30Days}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{isRtl ? 'إعلانات متوقفة' : 'Stopped Ads'}</div>
              <div className="text-xl font-extrabold font-mono text-slate-700 mt-1">{act.stoppedAds}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-500">{isRtl ? 'معدل الإضافة' : 'Ads / Week'}</div>
              <div className="text-xl font-extrabold font-mono text-slate-900 mt-1">{act.adsPerWeek}/أسبوع</div>
            </div>
          </div>

          {/* Simple Activity Comparison Chart */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>{isRtl ? 'مقارنة النشاط الإعلاني: هذا الشهر مقابل الشهر الماضي' : 'Activity: This Month vs Last Month'}</span>
              <span className="font-mono text-emerald-700">
                {act.growthPercent >= 0 ? `+${act.growthPercent}%` : `${act.growthPercent}%`}
              </span>
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 text-slate-600">{isRtl ? 'هذا الشهر' : 'This Month'}</span>
                <div className="flex-1 bg-slate-200 rounded-full h-3 overflow-hidden">
                  <div
                    className="bg-emerald-600 h-full rounded-full"
                    style={{ width: `${Math.max(4, Math.round((act.thisMonthCount / maxMonth) * 100))}%` }}
                  />
                </div>
                <span className="w-8 text-end font-mono font-bold text-slate-900">{act.thisMonthCount}</span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="w-24 text-slate-600">{isRtl ? 'الشهر الماضي' : 'Last Month'}</span>
                <div className="flex-1 bg-slate-200 rounded-full h-3 overflow-hidden">
                  <div
                    className="bg-slate-500 h-full rounded-full"
                    style={{ width: `${Math.max(4, Math.round((act.lastMonthCount / maxMonth) * 100))}%` }}
                  />
                </div>
                <span className="w-8 text-end font-mono font-bold text-slate-900">{act.lastMonthCount}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Product Analysis Inside Profile */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-emerald-600" />
            <h3 className="text-lg font-extrabold text-slate-900">
              {isRtl ? `تحليل المنتجات المجمّعة (${activeProfilePage.productGroups.length})` : `Grouped Product Analysis (${activeProfilePage.productGroups.length})`}
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeProfilePage.productGroups.map((pg) => (
              <div key={pg.key} className="p-4 border border-slate-200 rounded-xl space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="font-bold text-slate-900 text-sm">{pg.productName}</div>
                  {pg.badge === 'WINNER' && (
                    <span className="px-2 py-0.5 text-[11px] font-extrabold bg-emerald-50 border border-emerald-200 text-emerald-700 rounded">
                      WINNER PRODUCT
                    </span>
                  )}
                  {pg.badge === 'NEW_TEST' && (
                    <span className="px-2 py-0.5 text-[11px] font-extrabold bg-sky-50 border border-sky-200 text-sky-700 rounded">
                      NEW TEST
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>عدد الإعلانات: <strong className="font-mono text-slate-900">{pg.adCount}</strong></span>
                  <span>أطول مدة: <strong className="font-mono text-emerald-700">{pg.longestDays}d</strong></span>
                  {pg.avgPrice !== null && (
                    <span>متوسط السعر: <strong className="font-mono text-slate-900">{pg.avgPrice} {pg.currency}</strong></span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Store Analysis */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-emerald-600" />
            <h3 className="text-lg font-extrabold text-slate-900">
              {isRtl ? 'تحليل المتجر والروابط المستخرجة' : 'Extracted Store Analysis'}
            </h3>
          </div>
          {activeProfilePage.storeLinks.length === 0 ? (
            <p className="text-sm text-slate-500">
              {isRtl
                ? 'لم يتم العثور على رابط متجر مباشر داخل نصوص إعلانات هذه الصفحة.'
                : 'No direct store links were found inside this advertiser’s ad copy.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeProfilePage.storeLinks.map((st, idx) => (
                <div key={`${st.productUrl}_${idx}`} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>{st.storeName}</span>
                    </div>
                    <div className="text-xs text-slate-500 truncate max-w-md" dir="ltr">{st.productUrl}</div>
                    {st.adPrice !== null && (
                      <div className="text-xs text-emerald-700 font-bold">
                        {isRtl ? `السعر في الإعلان: ${st.adPrice} ${st.currency}` : `Ad Price: ${st.adPrice} ${st.currency}`}
                      </div>
                    )}
                  </div>
                  <a
                    href={st.storeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'زيارة المتجر' : 'Visit Store'}</span>
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* All Discovered Ads of This Advertiser */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-extrabold text-slate-900">
              {isRtl ? `كل الإعلانات المكتشفة للصفحة (${activeProfilePage.ads.length})` : `All Discovered Ads (${activeProfilePage.ads.length})`}
            </h3>
            <span className="text-xs text-slate-500">
              {isRtl
                ? `الأقدم: ${activeProfilePage.oldestAd.start_date} · الأحدث: ${activeProfilePage.newestAd.start_date}`
                : `Oldest: ${activeProfilePage.oldestAd.start_date} · Newest: ${activeProfilePage.newestAd.start_date}`}
            </span>
          </div>
          <div className="divide-y divide-slate-200">
            {(profileShowAllAds ? activeProfilePage.ads : activeProfilePage.ads.slice(0, 6)).map((ad) => (
              <div key={ad.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-[200px]">
                  <p className="text-sm text-slate-800 line-clamp-2">{ad.ad_text}</p>
                  <div className="flex flex-wrap gap-3 text-xs text-slate-500 font-mono">
                    <span>{ad.platform}</span>
                    <span>{ad.start_date}</span>
                    <span className="text-emerald-700 font-bold">{ad.days_running}d</span>
                    {ad.price != null && <span>{ad.price} {ad.currency || c.currency}</span>}
                  </div>
                </div>
                <a
                  href={ad.ad_library_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline shrink-0"
                >
                  <span>{isRtl ? 'مكتبة الإعلانات' : 'Ad Library'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const renderPageRowActions = (page: AggregatedAdvertiserPage, compact = false) => {
    const tracked = isTracked(page);
    const fav = isFav(page.id);
    return (
      <div className={`flex flex-wrap items-center gap-1.5 ${compact ? 'pt-2 border-t border-slate-100' : 'justify-end'}`}>
        <button
          type="button"
          data-testid={`spy-view-ads-${page.id}`}
          disabled={billingBusy}
          onClick={() => handleOpenProfile(page, true)}
          className="px-2.5 py-1.5 bg-slate-900 text-white text-[11px] font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
        >
          {isRtl ? 'عرض كل الإعلانات' : 'View All Ads'}
        </button>
        <button
          type="button"
          onClick={() => onFollowCompetitor?.(page.newestAd)}
          className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg border ${
            tracked
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          {tracked ? (isRtl ? 'متابَع' : 'Tracked') : isRtl ? 'تتبع الصفحة' : 'Track Page'}
        </button>
        <button
          type="button"
          aria-label={isRtl ? 'نسخ رابط الصفحة' : 'Copy Page Link'}
          onClick={() => handleCopyLink(page)}
          className="p-1.5 border border-slate-200 rounded-lg bg-white text-slate-600 hover:text-slate-900"
        >
          {copiedId === page.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          aria-label={isRtl ? 'إضافة للمفضلة' : 'Add to Favorites'}
          onClick={() => toggleFavorite(page)}
          className={`p-1.5 border rounded-lg ${
            fav ? 'bg-red-50 border-red-200 text-red-600' : 'bg-white border-slate-200 text-slate-500 hover:text-red-600'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${fav ? 'fill-red-600 text-red-600' : ''}`} />
        </button>
      </div>
    );
  };

  const renderPagesCollection = (pagesToShow: AggregatedAdvertiserPage[]) => {
    if (pagesToShow.length === 0) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          {liveSearching ? (
            <div className="flex items-center justify-center gap-2 text-sm font-bold text-slate-700">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              <span>{isRtl ? 'جارٍ البحث على Meta الآن...' : 'Searching Meta Ad Library now...'}</span>
            </div>
          ) : (
            <>
              <p className="text-sm text-slate-600 font-semibold">
                {isRtl
                  ? 'اكتب اسم منتج أو صفحة واضغط زر البحث لجلب الإعلانات الحقيقية مباشرة.'
                  : 'Enter a product or page name and click Search to fetch real ads directly.'}
              </p>
              {nicheQuery.trim() && (
                <button
                  type="button"
                  onClick={() => void runIndependentApifySearch(nicheQuery)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'جلب إعلانات الآن (1 كريديت)' : 'Fetch Ads Now (1 cr)'}</span>
                </button>
              )}
            </>
          )}
        </div>
      );
    }

    return (
      <>
        {/* Desktop Grouped Pages Table */}
        <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 text-xs">
              <tr>
                <th className="py-3 px-3 text-center w-10">مقارنة</th>
                <th className="py-3 px-3 text-start font-bold">{isRtl ? 'الصفحة / المعلن' : 'Page / Advertiser'}</th>
                <th className="py-3 px-3 text-start font-bold">{isRtl ? 'المنصة / الدولة' : 'Platform / Country'}</th>
                <th className="py-3 px-3 text-center font-bold">{isRtl ? 'نشطة / 12 شهر' : 'Active / 12m'}</th>
                <th className="py-3 px-3 text-center font-bold">{isRtl ? 'أطول إعلان' : 'Longest'}</th>
                <th className="py-3 px-3 text-center font-bold">{isRtl ? 'أول / آخر نشاط' : 'First / Last'}</th>
                <th className="py-3 px-3 text-center font-bold">{isRtl ? 'الاستمرارية' : 'Consistency'}</th>
                <th className="py-3 px-3 text-center font-bold">{isRtl ? 'الحالة والنمو' : 'Status & Growth'}</th>
                <th className="py-3 px-3 text-end font-bold">{isRtl ? 'إجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pagesToShow.map((page) => {
                const c = getArabCountry(page.country);
                const statusBadge = formatStatusBadge(page.status, isRtl);
                const growthInfo = formatGrowthLabel(page.growth, isRtl);
                const GrowthIcon = growthInfo.Icon;
                return (
                  <tr key={page.id} data-testid="spy-page-row" className="hover:bg-slate-50">
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={selectedCompareIds.includes(page.id)}
                        onChange={() => toggleCompare(page.id)}
                        aria-label={`Compare ${page.pageName}`}
                        className="w-4 h-4 accent-slate-900"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <PageAvatar page={page} />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => handleOpenProfile(page, false)}
                            className="font-extrabold text-slate-900 hover:text-emerald-700 flex items-center gap-1 text-start"
                          >
                            <span className="truncate max-w-[160px]">{page.pageName}</span>
                            {page.verified && <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />}
                          </button>
                          {page.activity.isExpanding && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-orange-700">
                              <Flame className="w-3 h-3" />
                              EXPANDING 🔥
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700">
                      <div className="font-bold">{page.platform}</div>
                      <div className="text-slate-500">{c.flag} {isRtl ? c.nameAr : c.nameEn}</div>
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs">
                      <span className="font-extrabold text-slate-900">{page.totalActiveAds}</span>
                      <span className="text-slate-400"> / {page.totalAdsLast12Months}</span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-bold text-emerald-700 text-xs">
                      {page.longestRunningDays}d
                    </td>
                    <td className="py-3 px-3 text-center text-[11px] text-slate-600">
                      <div className="font-mono">{page.firstSeenDate}</div>
                      <div className="text-slate-500">
                        {page.lastActiveDaysAgo === 0
                          ? isRtl ? 'اليوم' : 'Today'
                          : isRtl ? `منذ ${page.lastActiveDaysAgo} يوم` : `${page.lastActiveDaysAgo}d ago`}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center text-[11px] text-slate-600">
                      {isRtl ? `كل ${page.consistencyDays} يوم` : `Every ${page.consistencyDays}d`}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="flex flex-col items-center gap-1">
                        <span className={`px-2 py-0.5 text-[11px] font-bold rounded border ${statusBadge.cls}`}>
                          {statusBadge.text}
                        </span>
                        <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${growthInfo.cls}`}>
                          {GrowthIcon && <GrowthIcon className="w-3 h-3" />}
                          {growthInfo.text}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3">{renderPageRowActions(page)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards (NO horizontal scroll) */}
        <div className="md:hidden space-y-3">
          {pagesToShow.map((page) => {
            const c = getArabCountry(page.country);
            const statusBadge = formatStatusBadge(page.status, isRtl);
            return (
              <div key={page.id} data-testid="spy-page-card" className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedCompareIds.includes(page.id)}
                      onChange={() => toggleCompare(page.id)}
                      aria-label={`Compare ${page.pageName}`}
                      className="w-4 h-4 accent-slate-900 shrink-0"
                    />
                    <PageAvatar page={page} />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => handleOpenProfile(page, false)}
                        className="font-extrabold text-sm text-slate-900 flex items-center gap-1 text-start"
                      >
                        <span className="truncate">{page.pageName}</span>
                        {page.verified && <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        {page.platform} · {c.flag} {isRtl ? c.nameAr : c.nameEn}
                      </div>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 text-[10px] font-bold rounded border shrink-0 ${statusBadge.cls}`}>
                    {statusBadge.text}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 border border-slate-100 rounded-lg p-2 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500">{isRtl ? 'الإعلانات' : 'Total Ads'}</div>
                    <div className="font-mono font-bold text-slate-900">{page.totalAds}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">{isRtl ? 'أطول مدة' : 'Longest'}</div>
                    <div className="font-mono font-bold text-emerald-700">{page.longestRunningDays}d</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">{isRtl ? 'آخر نشاط' : 'Last Active'}</div>
                    <div className="font-bold text-slate-800">
                      {page.lastActiveDaysAgo === 0 ? 'اليوم' : `${page.lastActiveDaysAgo}d`}
                    </div>
                  </div>
                </div>

                {renderPageRowActions(page, true)}
              </div>
            );
          })}
        </div>
      </>
    );
  };

  return (
    <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {isRtl ? 'جاسوس المعلنين والمنافسين' : 'Advertiser & Competitor Spy'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {isRtl
                  ? 'اعرف منافسك بيبيع ايه، وبيصرف كام، وبيوسع ولا بيوقف'
                  : 'See what your competitors sell, how long ads run, and whether they are scaling or pausing.'}
              </p>
            </div>
          </div>

          <div data-testid="spy-credit-badge" className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800">
            {unlimitedUser
              ? 'الرصيد: ∞ (ADMIN)'
              : isRtl
                ? `الرصيد: ${displayedCredits} كريديت`
                : `Credits: ${displayedCredits}`}
          </div>
        </div>

        {/* Dual Search Tabs + Favorites */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            data-testid="spy-tab-page"
            onClick={() => setSearchTab('page')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg ${
              searchTab === 'page' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {isRtl ? 'البحث باسم الصفحة / الرابط (1 كريديت)' : 'Search by Page (1 cr)'}
          </button>
          <button
            type="button"
            data-testid="spy-tab-niche"
            onClick={() => setSearchTab('niche')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg ${
              searchTab === 'niche' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {isRtl ? 'البحث بالمنتج / النيتش' : 'Search by Product / Niche'}
          </button>
          <button
            type="button"
            data-testid="spy-tab-favorites"
            onClick={() => setSearchTab('favorites')}
            className={`px-3.5 py-2 text-xs font-bold rounded-lg inline-flex items-center gap-1.5 ${
              searchTab === 'favorites' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Heart className="w-3.5 h-3.5" />
            <span>{isRtl ? `المفضلة والمتابَعون (${favoritesList.length})` : `Favorites (${favoritesList.length})`}</span>
          </button>
        </div>

        {/* Tab 1: Search by Page / URL */}
        {searchTab === 'page' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmittedPageQuery(pageQuery);
              void runIndependentApifySearch(pageQuery);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              data-testid="spy-page-search-input"
              value={pageQuery}
              onChange={(e) => setPageQuery(e.target.value)}
              placeholder={
                isRtl
                  ? 'اكتب اسم الصفحة أو الصق رابط الصفحة أو المنتج... مثال: Skin care'
                  : 'Write page name, URL, or product... e.g. Skin care'
              }
              className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={liveSearching || !pageQuery.trim()}
              data-testid="spy-page-search-btn"
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {liveSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>
                {liveSearching
                  ? isRtl
                    ? 'جارٍ البحث...'
                    : 'Searching...'
                  : isRtl
                    ? 'بحث عن الصفحة (1 كريديت)'
                    : 'Search Page (1 cr)'}
              </span>
            </button>
          </form>
        )}

        {/* Tab 2: Search by Product / Niche */}
        {searchTab === 'niche' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                data-testid="spy-niche-search-input"
                value={nicheQuery}
                onChange={(e) => setNicheQuery(e.target.value)}
                placeholder={isRtl ? 'اكتب المنتج... مثال: عناية بالبشرة، عباية، ساعات' : 'Write product... e.g. skincare, abaya, watches'}
                className="sm:col-span-4 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <select value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} className="sm:col-span-2 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg">
                <option value="ALL">{isRtl ? 'كل الدول (195+)' : 'All Countries (195+)'}</option>
                {GLOBAL_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.flag} {isRtl ? c.nameAr : c.nameEn}</option>
                ))}
              </select>
              <select value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value)} className="sm:col-span-2 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg">
                <option value="ALL">{isRtl ? 'كل المنصات' : 'All Platforms'}</option>
                <option value="Instagram">Instagram</option>
                <option value="TikTok">TikTok</option>
                <option value="Facebook">Facebook</option>
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:col-span-2 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg">
                <option value="ALL">{isRtl ? 'كل الحالات' : 'All Status'}</option>
                <option value="active">{isRtl ? 'نشط الآن' : 'Active Now'}</option>
                <option value="paused">{isRtl ? 'متوقف مؤقتاً' : 'Paused'}</option>
                <option value="stopped">{isRtl ? 'متوقف' : 'Stopped'}</option>
              </select>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SpySortBy)} className="sm:col-span-2 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg">
                <option value="most_ads">{isRtl ? 'الأكثر إعلانات' : 'Most Ads'}</option>
                <option value="longest_running">{isRtl ? 'الأطول تشغيلاً' : 'Longest Running'}</option>
                <option value="most_recent">{isRtl ? 'الأحدث' : 'Most Recent'}</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                {isRtl
                  ? 'الأسعار: 1 كريديت لكل 30 صفحة. البحث عن صفحة واحدة = 1 كريديت. فتح الملف أو الإعلانات الكاملة = 1 كريديت. المقارنة = 1 كريديت'
                  : `Pricing: ${SPY_PAGES_LIST_CREDIT_COST} cr / 30 pages · Single page search = 1 cr · Profile / Full Ads = ${SPY_FULL_ADS_CREDIT_COST} cr · Compare = ${SPY_COMPARE_CREDIT_COST} cr`}
              </span>
              {selectedCompareIds.length >= 1 && (
                <button
                  type="button"
                  data-testid="spy-compare-btn"
                  disabled={billingBusy}
                  onClick={handleOpenCompare}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  <span>{isRtl ? `مقارنة (${selectedCompareIds.length}) - 1 كريديت` : `Compare (${selectedCompareIds.length}) - 1 cr`}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {banner && (
          <div
            data-testid="spy-feedback-banner"
            className={`text-sm font-bold rounded-lg p-3 border ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : banner.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {banner.text}
          </div>
        )}
      </div>

      {/* Results Content */}
      {searchTab === 'page' && (
        liveSearching ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 flex items-center justify-center gap-2 text-sm font-bold text-slate-700">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
            <span>{isRtl ? 'جارٍ البحث على Meta الآن...' : 'Searching Meta now...'}</span>
          </div>
        ) : !submittedPageQuery.trim() ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            {isRtl
              ? 'اكتب اسم أي صفحة أو منتج فوق واضغط «بحث عن الصفحة (1 كريديت)» لجلب الإعلانات الحقيقية مباشرة.'
              : 'Enter a page name, URL, or product above and click Search (1 credit) to fetch real ads directly.'}
          </div>
        ) : pageSearchResult.exactMatches.length === 0 ? (
          <div data-testid="spy-page-not-found" className="bg-amber-50 border border-amber-200 rounded-xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-base font-extrabold text-amber-950">
                {isRtl
                  ? `لم يتم العثور على إعلانات مطابقة تماماً لـ "${submittedPageQuery.trim()}" على Meta الآن`
                  : `No exact active Meta ads found for "${submittedPageQuery.trim()}"`}
              </div>
              <button
                type="button"
                data-testid="spy-fetch-similar-ads-btn"
                disabled={liveSearching}
                onClick={() => void runIndependentApifySearch(submittedPageQuery.trim())}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{isRtl ? 'جلب إعلانات مشابهة' : 'Fetch Similar Ads'}</span>
              </button>
            </div>
            {pageSearchResult.similarPages.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-amber-900">{isRtl ? 'صفحات مشابهة:' : 'Similar pages:'}</div>
                <div className="flex flex-wrap gap-2">
                  {pageSearchResult.similarPages.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        setPageQuery(sp.pageName);
                        setSubmittedPageQuery(sp.pageName);
                        void runIndependentApifySearch(sp.pageName);
                      }}
                      className="px-3 py-1.5 bg-white border border-amber-300 text-amber-900 text-xs font-bold rounded-lg hover:bg-amber-100"
                    >
                      {sp.pageName} ({sp.platform})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          renderPagesCollection(pageSearchResult.exactMatches)
        )
      )}

      {searchTab === 'niche' && renderPagesCollection(nichePages)}

      {searchTab === 'favorites' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveGroupFilter('ALL')}
                className={`px-3 py-1 text-xs font-bold rounded-lg border ${
                  activeGroupFilter === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                {isRtl ? 'الكل' : 'All'}
              </button>
              {groups.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setActiveGroupFilter(g)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg border ${
                    activeGroupFilter === g ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>

            <form onSubmit={handleCreateGroup} className="flex gap-2">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder={isRtl ? 'اسم مجموعة جديدة...' : 'New group name...'}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg">
                <FolderPlus className="w-3.5 h-3.5" />
                <span>{isRtl ? 'إنشاء' : 'Add'}</span>
              </button>
            </form>
          </div>

          {favoritePages.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">
              {isRtl ? 'لم تقم بإضافة أي معلن إلى المفضلة في هذه المجموعة بعد.' : 'No favorite advertisers in this group yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {favoritePages.map(({ fav, page }) => (
                <div key={fav.pageId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{fav.pageName}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {fav.platform} · {getArabCountry(fav.country).flag} {getArabCountry(fav.country).nameAr} · تنبيهات: واتساب + داخل التطبيق + بريد إلكتروني
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={fav.groupName}
                      onChange={(e) => updateFavoriteGroup(fav.pageId, e.target.value)}
                      className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      {groups.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                    {page && (
                      <button
                        type="button"
                        onClick={() => handleOpenProfile(page, false)}
                        className="px-3 py-1 text-xs font-bold bg-slate-900 text-white rounded-lg"
                      >
                        {isRtl ? 'فتح الملف' : 'Open Profile'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Comparison Modal */}
      {showCompareModal && comparedPages.length >= 2 && (
        <div
          data-testid="spy-compare-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] overflow-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {isRtl ? 'مقارنة المعلنين والمنافسين' : 'Compare Advertisers'}
              </h3>
              <button
                type="button"
                aria-label="Close comparison"
                onClick={() => setShowCompareModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5 text-slate-600" />
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 text-start font-bold text-slate-700">{isRtl ? 'المعيار' : 'Metric'}</th>
                    {comparedPages.map((p) => (
                      <th key={p.id} className="py-3 px-4 text-center font-extrabold text-slate-900">
                        {p.pageName}
                        <div className="text-[11px] font-normal text-slate-500">{p.platform}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {comparisonRows.map((row) => (
                    <tr key={row.key}>
                      <td className="py-3 px-4 font-bold text-slate-700">{isRtl ? row.labelAr : row.labelEn}</td>
                      {row.values.map((val) => (
                        <td
                          key={val.pageId}
                          className={`py-3 px-4 text-center font-mono font-bold ${
                            val.isWinner ? 'bg-emerald-50 text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          {val.formatted}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
