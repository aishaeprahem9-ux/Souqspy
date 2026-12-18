import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bookmark,
  Check,
  ExternalLink,
  Info,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import { handleFirestoreError, OperationType } from '../../utils/firestoreErrors';
import { stampOwnerFields } from '../../utils/tenantIsolation';
import { saveAdToUserCollections } from '../../services/userWorkspaceStore';
import { ARAB_COUNTRIES, getArabCountry } from '../../utils/arabCountries';
import { mergeAndDedupeAds } from '../../utils/adSearchAndError';
import {
  authorizeCompetitorFollowClient,
  commitCompetitorFollowClient,
  fetchRealAdsForTrendPredictor,
  searchLiveMetaAds,
} from '../../services/apiClient';
import {
  COMPETITOR_FOLLOW_CREDIT_COST,
  MAX_COMPETITORS_LIMIT,
  WHATSAPP_ALERTS_ACCOUNT_PLATFORM,
  countRealAdsForTrackedCompetitor,
  formatCompetitorCredit,
  isCompetitorAlreadyTracked,
  normalizeCompetitorName,
  searchCompetitorPages,
  validateWhatsAppAlertPhone,
  type CompetitorSearchPage,
} from '../../utils/competitorMonitor';
import type {
  AlertDoc,
  ConnectedAccountDoc,
  FollowedCompetitorDoc,
  Language,
  RealAdDoc,
  UserProfile,
} from '../../types';

export interface CompetitorMonitorPanelProps {
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  ads?: RealAdDoc[];
  alerts: AlertDoc[];
  followedCompetitors: FollowedCompetitorDoc[];
  connectedAccounts?: ConnectedAccountDoc[];
  onCreditsUpdated?: (nextCredits?: number) => void;
  onFollowActionOverride?: (params: {
    competitorName: string;
    country: string;
    adCount: number;
  }) => Promise<{
    ok: boolean;
    message?: string;
    error?: string;
    remainingCredits?: number;
    unlimited?: boolean;
  }>;
  onUnfollowActionOverride?: (alert: AlertDoc) => Promise<void>;
  onSavePhoneActionOverride?: (phone: string) => Promise<void>;
}

const PHONE_STORAGE_PREFIX = 'souqspy_wa_alerts_phone_';
const COMPETITOR_CHECK_ADS_CREDIT_COST = 0.1;

export const CompetitorMonitorPanel: React.FC<CompetitorMonitorPanelProps> = ({
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  ads = [],
  alerts,
  followedCompetitors,
  connectedAccounts = [],
  onCreditsUpdated,
  onFollowActionOverride,
  onUnfollowActionOverride,
  onSavePhoneActionOverride,
}) => {
  const isRtl = lang === 'ar';
  const unlimitedUser = isAdmin || hasUnlimitedCredits || Boolean(user.ai_unlimited);
  const displayedCredits = liveCredits !== null ? liveCredits : user.ai_credits;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState<string>('ALL');
  const [dbAds, setDbAds] = useState<RealAdDoc[]>([]);
  const [extraLiveAds, setExtraLiveAds] = useState<RealAdDoc[]>([]);
  const [loadingDbAds, setLoadingDbAds] = useState(false);
  const [liveSearching, setLiveSearching] = useState(false);

  const [followingName, setFollowingName] = useState<string | null>(null);
  const [unfollowingId, setUnfollowingId] = useState<string | null>(null);
  const [checkingAlertId, setCheckingAlertId] = useState<string | null>(null);
  const [liveCheckedCounts, setLiveCheckedCounts] = useState<Record<string, number>>({});
  const [failedCheckAlert, setFailedCheckAlert] = useState<AlertDoc | null>(null);
  const [favoritedAdIds, setFavoritedAdIds] = useState<Set<string>>(() => new Set());
  const [savingFavAdId, setSavingFavAdId] = useState<string | null>(null);
  const [checkModalState, setCheckModalState] = useState<{
    alert: AlertDoc;
    ads: RealAdDoc[];
    creditsDeductedText: string;
    checkedAtLabel: string;
  } | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // WhatsApp notification phone persistence
  const existingPhoneDoc = useMemo(
    () =>
      connectedAccounts.find(
        (acc) => acc.platform === WHATSAPP_ALERTS_ACCOUNT_PLATFORM
      ) || null,
    [connectedAccounts]
  );

  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneFeedback, setPhoneFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setDbAds([]);
    setExtraLiveAds([]);
    setLiveCheckedCounts({});
    setFavoritedAdIds(new Set());
    setFailedCheckAlert(null);
    setCheckModalState(null);
    setFeedbackBanner(null);

    const savedFromFirestore = existingPhoneDoc?.account_name?.trim() || '';
    let savedFromStorage = '';
    try {
      savedFromStorage = user.uid
        ? window.localStorage.getItem(`${PHONE_STORAGE_PREFIX}${user.uid}`) || ''
        : '';
    } catch {
      savedFromStorage = '';
    }
    const resolved = savedFromFirestore || savedFromStorage;
    setWaPhoneInput(resolved);
  }, [existingPhoneDoc, user.uid]);

  useEffect(() => {
    if (!auth.currentUser || onFollowActionOverride) return;
    let active = true;
    setLoadingDbAds(true);
    void fetchRealAdsForTrendPredictor('ALL')
      .then((rows) => {
        if (active && rows.length > 0) {
          setDbAds(rows);
        }
      })
      .finally(() => {
        if (active) setLoadingDbAds(false);
      });
    return () => {
      active = false;
    };
  }, [user.uid, onFollowActionOverride]);

  const allRealAds = useMemo(
    () => mergeAndDedupeAds(ads, mergeAndDedupeAds(dbAds, extraLiveAds)),
    [ads, dbAds, extraLiveAds]
  );

  const searchResult = useMemo(
    () => searchCompetitorPages(allRealAds, searchQuery, selectedCountry),
    [allRealAds, searchQuery, selectedCountry]
  );

  const atCompetitorLimit = alerts.length >= MAX_COMPETITORS_LIMIT;

  const handleSaveWhatsAppPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateWhatsAppAlertPhone(waPhoneInput);
    if (!validation.valid) {
      setPhoneFeedback({
        type: 'error',
        text: validation.errorAr || 'أدخل رقم واتساب صحيح',
      });
      return;
    }

    setSavingPhone(true);
    setPhoneFeedback(null);

    try {
      if (onSavePhoneActionOverride) {
        await onSavePhoneActionOverride(validation.cleaned);
      } else {
        try {
          window.localStorage.setItem(`${PHONE_STORAGE_PREFIX}${user.uid}`, validation.cleaned);
        } catch {
          // ignore localStorage restriction
        }
        if (auth.currentUser && auth.currentUser.uid === user.uid) {
          if (existingPhoneDoc) {
            await updateDoc(doc(db, 'connected_accounts', existingPhoneDoc.id), {
              account_name: validation.cleaned,
              country: user.country || 'EG',
            });
          } else {
            await addDoc(
              collection(db, 'connected_accounts'),
              stampOwnerFields(
                {
                  platform: WHATSAPP_ALERTS_ACCOUNT_PLATFORM,
                  account_name: validation.cleaned,
                  country: user.country || 'EG',
                  created_at: serverTimestamp(),
                },
                user.uid
              )
            );
          }
        }
      }

      setWaPhoneInput(validation.cleaned);
      setPhoneFeedback({
        type: 'success',
        text: isRtl
          ? `تم حفظ الرقم (${validation.cleaned}) — التنبيه هيظهر هنا في الموقع دلوقتي عند رصد أي إعلانات جديدة.`
          : `Saved (${validation.cleaned}) — alerts will appear here inside the dashboard right now.`,
      });
    } catch (err) {
      if (!onSavePhoneActionOverride) {
        handleFirestoreError(err, OperationType.WRITE, 'connected_accounts');
      }
      setPhoneFeedback({
        type: 'error',
        text: isRtl ? 'تعذر حفظ رقم الواتساب، حاول مرة أخرى.' : 'Could not save WhatsApp number.',
      });
    } finally {
      setSavingPhone(false);
    }
  };

  const handleLiveMetaSearch = async () => {
    const clean = searchQuery.trim();
    if (!clean || liveSearching) return;
    setLiveSearching(true);
    setFeedbackBanner(null);

    const targetCountry = selectedCountry === 'ALL' ? user.country || 'EG' : selectedCountry;
    try {
      const res = await searchLiveMetaAds({
        user,
        isAdmin,
        query: clean,
        country: targetCountry,
        limit: 15,
      });
      if (res.error) {
        setFeedbackBanner({ type: 'error', text: res.error });
      } else {
        const mapped: RealAdDoc[] = res.ads.map((ad, idx) => ({
          id: `live_${Date.now()}_${idx}`,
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
          setExtraLiveAds((prev) => mergeAndDedupeAds(prev, mapped));
        }
        if (typeof res.remainingCredits === 'number' && !unlimitedUser) {
          onCreditsUpdated?.(res.remainingCredits);
        }
        setFeedbackBanner({
          type: mapped.length > 0 ? 'success' : 'info',
          text:
            mapped.length > 0
              ? `تم فحص Meta لـ "${clean}" وظهرت ${mapped.length} نتيجة حقيقية.`
              : 'لم يتم العثور على إعلانات نشطة لهذه الصفحة على Meta الآن',
        });
      }
    } finally {
      setLiveSearching(false);
    }
  };

  const handleFollowPage = async (
    rawName: string,
    pageCountry?: string,
    knownAdCount?: number
  ) => {
    const cleanName = rawName.trim().slice(0, 200);
    if (!cleanName || followingName) return;

    if (alerts.length >= MAX_COMPETITORS_LIMIT) {
      setFeedbackBanner({
        type: 'error',
        text: `وصلت للحد الأقصى ${MAX_COMPETITORS_LIMIT} منافس`,
      });
      return;
    }

    if (isCompetitorAlreadyTracked(alerts, cleanName)) {
      setFeedbackBanner({
        type: 'info',
        text: 'هذا المنافس مضاف بالفعل في قائمة المراقبة',
      });
      return;
    }

    const targetCountry =
      String(pageCountry || selectedCountry || user.country || 'EG')
        .trim()
        .toUpperCase()
        .slice(0, 10) || 'EG';

    const realMatchInfo = countRealAdsForTrackedCompetitor(
      allRealAds,
      cleanName,
      targetCountry
    );
    const resolvedAdCount =
      typeof knownAdCount === 'number' ? Math.max(knownAdCount, realMatchInfo.count) : realMatchInfo.count;

    setFollowingName(cleanName);
    setFeedbackBanner(null);

    try {
      if (onFollowActionOverride) {
        const res = await onFollowActionOverride({
          competitorName: cleanName,
          country: targetCountry,
          adCount: resolvedAdCount,
        });
        if (!res.ok) {
          setFeedbackBanner({
            type: 'error',
            text: res.error || 'تعذر إضافة المنافس، لم يتم خصم أي كريديت',
          });
          return;
        }
        if (typeof res.remainingCredits === 'number' && !res.unlimited) {
          onCreditsUpdated?.(res.remainingCredits);
        }
        setFeedbackBanner({
          type: 'success',
          text: res.message || `تمت الإضافة - اتخصم ${COMPETITOR_FOLLOW_CREDIT_COST}`,
        });
        setSearchQuery('');
        return;
      }

      // 1. Pre-check limit & balance (0.2 credits) before touching Firestore
      const preCheck = await authorizeCompetitorFollowClient({
        user,
        isAdmin,
        competitorName: cleanName,
        currentCount: alerts.length,
        existingNames: alerts.map((a) => a.competitor_name),
      });

      if (!preCheck.ok) {
        setFeedbackBanner({
          type: 'error',
          text: preCheck.error,
        });
        return;
      }

      // 2. Persist competitor into Firestore alerts (+ followed_competitors) BEFORE charging
      if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
        setFeedbackBanner({
          type: 'error',
          text: 'يرجى تسجيل الدخول بحساب Google أولاً',
        });
        return;
      }
      let createdAlertRefId: string | null = null;
      let createdFollowedRefId: string | null = null;
      try {
        const alertDocRef = await addDoc(
          collection(db, 'alerts'),
          stampOwnerFields(
            {
              competitor_name: cleanName,
              country: targetCountry,
              last_ad_count: resolvedAdCount,
              new_ads_found: 0,
              created_at: serverTimestamp(),
              updated_at: serverTimestamp(),
            },
            user.uid
          )
        );
        createdAlertRefId = alertDocRef.id;

        const alreadyFollowed = followedCompetitors.some(
          (fc) => normalizeCompetitorName(fc.competitor_name) === normalizeCompetitorName(cleanName)
        );
        if (!alreadyFollowed) {
          const fcRef = await addDoc(
            collection(db, 'followed_competitors'),
            stampOwnerFields(
              {
                competitor_name: cleanName,
                country: targetCountry,
                platform: 'Facebook',
                created_at: serverTimestamp(),
              },
              user.uid
            )
          );
          createdFollowedRefId = fcRef.id;
        }
      } catch (fsErr) {
        if (createdAlertRefId) {
          await deleteDoc(doc(db, 'alerts', createdAlertRefId)).catch(() => {});
        }
        if (createdFollowedRefId) {
          await deleteDoc(doc(db, 'followed_competitors', createdFollowedRefId)).catch(() => {});
        }
        handleFirestoreError(fsErr, OperationType.CREATE, 'alerts');
        setFeedbackBanner({
          type: 'error',
          text: 'تعذر حفظ المنافس في قاعدة البيانات، لم يتم خصم أي كريديت',
        });
        return;
      }

      // 3. Deduct 0.2 credits (0 for Admin/unlimited) only after Firestore write succeeded
      const commitRes = await commitCompetitorFollowClient({
        user,
        isAdmin,
        competitorName: cleanName,
        country: targetCountry,
        currentCount: alerts.length,
        adCount: resolvedAdCount,
      });

      if (!commitRes.ok) {
        // Atomic rollback if credit charge failed (e.g. concurrent spend depleted balance)
        if (createdAlertRefId) {
          await deleteDoc(doc(db, 'alerts', createdAlertRefId)).catch(() => {});
        }
        if (createdFollowedRefId) {
          await deleteDoc(doc(db, 'followed_competitors', createdFollowedRefId)).catch(() => {});
        }
        setFeedbackBanner({
          type: 'error',
          text: commitRes.error,
        });
        return;
      }

      if (!commitRes.unlimited) {
        onCreditsUpdated?.(commitRes.remainingCredits);
      }

      setFeedbackBanner({
        type: 'success',
        text: commitRes.message,
      });
      setSearchQuery('');
    } finally {
      setFollowingName(null);
    }
  };

  const handleUnfollow = async (alert: AlertDoc) => {
    if (unfollowingId) return;
    setUnfollowingId(alert.id);
    setFeedbackBanner(null);
    try {
      if (onUnfollowActionOverride) {
        await onUnfollowActionOverride(alert);
      } else {
        await deleteDoc(doc(db, 'alerts', alert.id));
        const normTarget = normalizeCompetitorName(alert.competitor_name);
        const matchingFollowed = followedCompetitors.filter(
          (fc) => normalizeCompetitorName(fc.competitor_name) === normTarget
        );
        await Promise.allSettled(
          matchingFollowed.map((fc) => deleteDoc(doc(db, 'followed_competitors', fc.id)))
        );
      }
      setFeedbackBanner({
        type: 'info',
        text: isRtl
          ? `تم إلغاء مراقبة "${alert.competitor_name}" (بدون أي خصم أو استرجاع كريديت).`
          : `Unfollowed "${alert.competitor_name}" for free (0 credits deducted/refunded).`,
      });
    } catch (err) {
      if (!onUnfollowActionOverride) {
        handleFirestoreError(err, OperationType.DELETE, `alerts/${alert.id}`);
      }
      setFeedbackBanner({
        type: 'error',
        text: isRtl ? 'تعذر إلغاء المراقبة، حاول مرة أخرى.' : 'Failed to unfollow competitor.',
      });
    } finally {
      setUnfollowingId(null);
    }
  };

  const handleAddModalAdToFavorites = async (ad: RealAdDoc) => {
    if (favoritedAdIds.has(ad.id) || savingFavAdId === ad.id) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    setSavingFavAdId(ad.id);
    try {
      await saveAdToUserCollections({
        uid: user.uid,
        collectionName: 'منافسين مراقبين',
        ad: {
          id: ad.id,
          advertiser_name: ad.advertiser_name,
          ad_text: (ad.ad_text || '').slice(0, 1000),
          media_url: ad.media_url || null,
          media_type: ad.media_type || 'image',
          country: ad.country || 'EG',
          platform: ad.platform || 'Facebook',
          ad_library_url: ad.ad_library_url || 'https://www.facebook.com/ads/library/',
          price: typeof ad.price === 'number' ? ad.price : null,
          currency: ad.currency || 'EGP',
        },
      });
      setFavoritedAdIds((prev) => {
        const next = new Set(prev);
        next.add(ad.id);
        return next;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'favorites');
    } finally {
      setSavingFavAdId(null);
    }
  };

  const handleCheckCompetitorAds = async (alert: AlertDoc) => {
    if (checkingAlertId === alert.id) return;
    setFeedbackBanner(null);
    setFailedCheckAlert(null);

    // 1) Check credits BEFORE calling API
    if (!unlimitedUser && displayedCredits < COMPETITOR_CHECK_ADS_CREDIT_COST) {
      setFeedbackBanner({
        type: 'error',
        text: 'رصيدك غير كافي للفحص - اشحن كريديت',
      });
      return;
    }

    setCheckingAlertId(alert.id);
    const searchCountry =
      alert.country && alert.country.toUpperCase() !== 'ALL'
        ? alert.country.toUpperCase()
        : user.country || 'EG';

    try {
      const res = await searchLiveMetaAds({
        user,
        isAdmin,
        query: alert.competitor_name,
        country: searchCountry,
        limit: 30,
      });

      // If API fails, DO NOT deduct credit
      if (res.error) {
        setFailedCheckAlert(alert);
        setFeedbackBanner({
          type: 'error',
          text: 'فشل الفحص، لم يتم خصم كريديت - حاول تاني',
        });
        return;
      }

      const mapped: RealAdDoc[] = res.ads.map((ad, idx) => ({
        id: `check_${Date.now()}_${idx}`,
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
        fetched_by: user.uid,
      }));

      if (mapped.length > 0) {
        setExtraLiveAds((prev) => mergeAndDedupeAds(prev, mapped));
      }

      const resolvedCount = mapped.length;
      const diff = Math.max(0, resolvedCount - (alert.last_ad_count || 0));

      // Update live counts immediately in UI without refresh
      setLiveCheckedCounts((prev) => ({
        ...prev,
        [alert.id]: resolvedCount,
      }));

      if (auth.currentUser && !onFollowActionOverride) {
        try {
          await updateDoc(doc(db, 'alerts', alert.id), {
            last_ad_count: resolvedCount,
            new_ads_found: diff,
            updated_at: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `alerts/${alert.id}`);
        }
      }

      // Deduct 0.1 credit on successful check (even if 0 ads returned)
      let nextCredits = displayedCredits;
      if (!unlimitedUser) {
        const base =
          typeof res.remainingCredits === 'number' ? res.remainingCredits : displayedCredits;
        const alreadyDeducted =
          typeof res.creditsDeducted === 'number' && res.creditsDeducted > 0;
        nextCredits = alreadyDeducted
          ? Math.max(0, Math.round(base * 100) / 100)
          : Math.max(0, Math.round((base - COMPETITOR_CHECK_ADS_CREDIT_COST) * 100) / 100);
        onCreditsUpdated?.(nextCredits);
      }

      const deductionMsg = unlimitedUser
        ? `تم فحص ${alert.competitor_name} (ADMIN ∞)`
        : `تم خصم 0.1 كريديت - رصيدك المتبقي: ${nextCredits}`;

      setFeedbackBanner({
        type: 'success',
        text: deductionMsg,
      });

      setCheckModalState({
        alert,
        ads: mapped,
        creditsDeductedText: deductionMsg,
        checkedAtLabel: 'اليوم',
      });
    } catch {
      setFailedCheckAlert(alert);
      setFeedbackBanner({
        type: 'error',
        text: 'فشل الفحص، لم يتم خصم كريديت - حاول تاني',
      });
    } finally {
      setCheckingAlertId(null);
    }
  };

  const renderPageRow = (page: CompetitorSearchPage) => {
    const alreadyTracked = isCompetitorAlreadyTracked(alerts, page.pageName);
    const primaryCountry = page.countries[0] || selectedCountry || user.country || 'EG';
    const isBusy = followingName === page.pageName;

    return (
      <div
        key={page.pageKey}
        data-testid="competitor-search-result"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-900 text-sm">{page.pageName}</span>
            <span className="inline-flex items-center px-2 py-0.5 text-xs font-bold rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
              {page.adCount} {isRtl ? 'إعلان حقيقي' : 'real ads'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              {page.countries
                .map((code) => {
                  const c = getArabCountry(code);
                  return `${c.flag} ${isRtl ? c.nameAr : c.nameEn}`;
                })
                .join(' · ')}
            </span>
            {page.platforms.length > 0 && <span>· {page.platforms.join(' / ')}</span>}
          </div>
          {page.sampleAdText && (
            <p className="text-xs text-slate-600 line-clamp-1">{page.sampleAdText}</p>
          )}
        </div>

        <div className="flex flex-col items-start sm:items-end shrink-0 gap-1">
          {alreadyTracked ? (
            <span className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg">
              <Check className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تتم المراقبة' : 'Monitoring'}</span>
            </span>
          ) : (
            <>
              <button
                type="button"
                disabled={atCompetitorLimit || isBusy}
                onClick={() => handleFollowPage(page.pageName, primaryCountry, page.adCount)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>
                  {isRtl
                    ? `+ مراقبة - ${COMPETITOR_FOLLOW_CREDIT_COST} كريديت`
                    : `+ Monitor - ${COMPETITOR_FOLLOW_CREDIT_COST} credit`}
                </span>
              </button>
              <span className="text-[11px] text-slate-500">
                {isRtl
                  ? `كل منافس بتضيفه هيكلفك ${COMPETITOR_FOLLOW_CREDIT_COST} كريديت`
                  : `Each competitor added costs ${COMPETITOR_FOLLOW_CREDIT_COST} credits`}
              </span>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header + WhatsApp Alert Phone Settings */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {isRtl ? 'تنبيهات واتساب ومراقبة 20 منافس' : 'WhatsApp Alerts & 20-Competitor Monitor'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isRtl
                  ? 'ابحث عن أي اسم صفحة أو متجر من بيانات الإعلانات الحقيقية أو أضف يدوياً.'
                  : 'Search any advertiser page from real ad search data or add manually.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              data-testid="competitor-credit-badge"
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
            >
              {unlimitedUser
                ? isRtl
                  ? 'الرصيد: ∞ (ADMIN)'
                  : 'Credits: ∞ (ADMIN)'
                : isRtl
                  ? `الرصيد: ${formatCompetitorCredit(displayedCredits)} كريديت`
                  : `Credits: ${formatCompetitorCredit(displayedCredits)}`}
            </div>
            <div
              data-testid="competitor-limit-badge"
              className={`px-3 py-1.5 border rounded-lg text-xs font-mono font-bold ${
                atCompetitorLimit
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              {alerts.length} / {MAX_COMPETITORS_LIMIT}
            </div>
          </div>
        </div>

        {/* WhatsApp Phone Input */}
        <form
          onSubmit={handleSaveWhatsAppPhone}
          className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="competitor-wa-phone"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900"
            >
              <Phone className="w-4 h-4 text-emerald-600" />
              <span>{isRtl ? 'رقم واتساب للتنبيهات' : 'WhatsApp Number for Alerts'}</span>
            </label>
            <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1">
              {isRtl ? 'التنبيه هيظهر هنا في الموقع دلوقتي' : 'Alerts appear here inside the app right now'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="competitor-wa-phone"
              type="tel"
              dir="ltr"
              value={waPhoneInput}
              onChange={(e) => setWaPhoneInput(e.target.value)}
              placeholder="+201012345678"
              className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
            <button
              type="submit"
              disabled={savingPhone}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-sm font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingPhone ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>{isRtl ? 'حفظ الرقم' : 'Save Number'}</span>
            </button>
          </div>

          <p className="text-xs text-slate-600 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>
              {isRtl
                ? 'نحفظ رقمك لإعداد تنبيهات الواتساب المستقبلية؛ وحتى تفعيل الربط الخارجي، التنبيه هيظهر هنا في الموقع دلوقتي.'
                : 'Your number is saved for future WhatsApp webhook delivery; right now alerts appear inside this dashboard.'}
            </span>
          </p>

          {phoneFeedback && (
            <div
              className={`text-xs font-semibold rounded-lg px-3 py-2 border ${
                phoneFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {phoneFeedback.text}
            </div>
          )}
        </form>
      </div>

      {/* Dynamic Competitor Search & Follow */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-700" />
            <span>{isRtl ? 'بحث عن صفحات المنافسين (من قاعدة بيانات الإعلانات الحقيقية)' : 'Search Competitor Pages'}</span>
          </h3>
          {loadingDbAds && (
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{isRtl ? 'جاري تحميل صفحات الإعلانات...' : 'Loading ad pages...'}</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7 relative">
            <input
              data-testid="competitor-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isRtl
                  ? 'اكتب اسم الصفحة أو المتجر (مثال: كوكو، حرق، أو أي اسم صفحة)...'
                  : 'Type any page or store name...'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <select
            aria-label={isRtl ? 'الدولة' : 'Country'}
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            className="md:col-span-3 px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">{isRtl ? '🌍 كل الدول' : '🌍 All Countries'}</option>
            {ARAB_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {isRtl ? c.nameAr : c.nameEn}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!searchQuery.trim() || liveSearching}
            onClick={handleLiveMetaSearch}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold border border-slate-300 bg-slate-50 text-slate-800 rounded-lg hover:bg-slate-100 disabled:opacity-50"
          >
            {liveSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{liveSearching ? (isRtl ? 'جارٍ البحث...' : 'Searching...') : isRtl ? 'فحص Meta' : 'Live Meta'}</span>
          </button>
        </div>

        {atCompetitorLimit && (
          <div
            data-testid="competitor-limit-warning"
            className="flex items-center gap-2 text-sm font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{`وصلت للحد الأقصى ${MAX_COMPETITORS_LIMIT} منافس`}</span>
          </div>
        )}

        {feedbackBanner && (
          <div
            data-testid="competitor-feedback-banner"
            className={`text-sm font-bold rounded-lg p-3 border ${
              feedbackBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : feedbackBanner.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            {feedbackBanner.text}
          </div>
        )}

        {/* Matched Results OR Not Found + Close Suggestions + Manual Add */}
        {liveSearching ? (
          <div
            data-testid="competitor-meta-loading"
            className="p-6 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-center gap-2.5 text-sm font-bold text-slate-700"
          >
            <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
            <span>{isRtl ? 'جارٍ البحث على Meta الآن...' : 'Searching Meta right now...'}</span>
          </div>
        ) : searchResult.matches.length > 0 ? (
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-600">
              {searchQuery.trim()
                ? isRtl
                  ? `النتائج المطابقة لـ "${searchQuery.trim()}" (${searchResult.matches.length})`
                  : `Matching pages (${searchResult.matches.length})`
                : isRtl
                  ? `صفحات منافسين حقيقية من قاعدة الإعلانات (${searchResult.totalPagesScanned} صفحة متاحة)`
                  : `Real pages from ads database (${searchResult.totalPagesScanned} available)`}
            </div>
            <div className="space-y-2.5">{searchResult.matches.map((page) => renderPageRow(page))}</div>
          </div>
        ) : searchQuery.trim() ? (
          <div className="space-y-4">
            <div
              data-testid="competitor-not-found"
              className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-extrabold text-amber-900">
                  {isRtl
                    ? 'لم يتم العثور على إعلانات نشطة لهذه الصفحة على Meta الآن'
                    : `No active Meta ads found for "${searchQuery.trim()}" right now`}
                </div>
                <button
                  type="button"
                  onClick={handleLiveMetaSearch}
                  disabled={liveSearching}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'فحص Meta الآن' : 'Scan Meta Now'}</span>
                </button>
              </div>

              {/* Manual Add */}
              <div className="p-3 bg-white border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    <span>{isRtl ? 'إضافة يدوية' : 'Manual Add'}: {searchQuery.trim()}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isRtl
                      ? 'أضف الصفحة للمراقبة يدوياً وسيتم رصد إعلاناتها تلقائياً عند الفحص.'
                      : 'Add this page manually to track its ads.'}
                  </p>
                </div>

                <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid="manual-add-competitor-btn"
                    disabled={atCompetitorLimit || followingName === searchQuery.trim()}
                    onClick={() =>
                      handleFollowPage(
                        searchQuery.trim(),
                        selectedCountry === 'ALL' ? user.country || 'EG' : selectedCountry,
                        0
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
                  >
                    {followingName === searchQuery.trim() ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isRtl
                        ? `إضافة يدوية (+ مراقبة - ${COMPETITOR_FOLLOW_CREDIT_COST} كريديت)`
                        : `Manual Add (+ Monitor - ${COMPETITOR_FOLLOW_CREDIT_COST} credit)`}
                    </span>
                  </button>
                  <span className="text-[11px] text-slate-500">
                    {isRtl
                      ? `كل منافس بتضيفه هيكلفك ${COMPETITOR_FOLLOW_CREDIT_COST} كريديت`
                      : `Each competitor added costs ${COMPETITOR_FOLLOW_CREDIT_COST} credits`}
                  </span>
                </div>
              </div>
            </div>

            {searchResult.suggestions.length > 0 && (
              <div data-testid="competitor-suggestions" className="space-y-2.5">
                <div className="text-xs font-extrabold text-slate-700">
                  {isRtl ? 'اقتراحات قريبة من قاعدة بيانات الإعلانات:' : 'Close suggestions:'}
                </div>
                <div className="space-y-2">
                  {searchResult.suggestions.map((page) => renderPageRow(page))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl">
            {isRtl
              ? 'اكتب اسم أي صفحة أو متجر فوق، أو اعمل بحث في صفحة الإعلانات لتظهر هنا فوراً.'
              : 'Type any page name above or run an ad search to discover competitors here.'}
          </div>
        )}
      </div>

      {/* Tracked Competitors List */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-t-xl">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-extrabold text-slate-900">
              {isRtl
                ? `المنافسون المراقبون (${alerts.length} / ${MAX_COMPETITORS_LIMIT})`
                : `Tracked Competitors (${alerts.length} / ${MAX_COMPETITORS_LIMIT})`}
            </h3>
            <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-amber-50 text-amber-800 border border-amber-200">
              {isRtl ? 'كل فحص بـ 0.1 كريديت' : '0.1 credit per check'}
            </span>
          </div>
          <span className="text-xs text-slate-500">
            {isRtl
              ? 'إلغاء المراقبة لا يسترجع الكريديت'
              : 'Unfollowing does not refund credits'}
          </span>
        </div>

        {failedCheckAlert && (
          <div className="p-3.5 bg-red-50 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-red-700">
            <span>فشل الفحص، لم يتم خصم كريديت - حاول تاني</span>
            <button
              type="button"
              onClick={() => handleCheckCompetitorAds(failedCheckAlert)}
              className="px-3 py-1 bg-red-600 text-white rounded-md hover:bg-red-700"
            >
              حاول تاني
            </button>
          </div>
        )}

        {alerts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {isRtl ? 'لم تضف أي منافس للمراقبة بعد.' : 'No competitors tracked yet.'}
          </div>
        ) : (
          alerts.map((al) => {
            const isAll = !al.country || al.country.toUpperCase() === 'ALL';
            const countryMeta = !isAll ? getArabCountry(al.country) : null;
            const liveDbCount = countRealAdsForTrackedCompetitor(
              allRealAds,
              al.competitor_name,
              al.country
            ).count;
            const hasLiveOverride = Object.prototype.hasOwnProperty.call(liveCheckedCounts, al.id);
            const realAdCount = hasLiveOverride
              ? liveCheckedCounts[al.id]
              : Math.max(liveDbCount, al.last_ad_count || 0);
            const isCheckingThis = checkingAlertId === al.id;

            return (
              <div
                key={al.id}
                data-testid="tracked-competitor-row"
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{al.competitor_name}</span>
                    <span className="px-2 py-0.5 text-xs font-bold rounded bg-slate-100 text-slate-800 border border-slate-200">
                      {realAdCount} {isRtl ? 'إعلان حقيقي' : 'real ads'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {countryMeta
                      ? `${countryMeta.flag} ${isRtl ? countryMeta.nameAr : countryMeta.nameEn}`
                      : isRtl
                        ? '🌍 كل الدول'
                        : '🌍 All Countries'}{' '}
                    · {isRtl ? `آخر فحص: ${realAdCount} إعلان` : `Last check: ${realAdCount} ads`} ·{' '}
                    {al.new_ads_found} {isRtl ? 'جديد' : 'new'}
                  </div>
                  {al.new_ads_found > 0 && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1 mt-1">
                      <Bell className="w-3.5 h-3.5" />
                      <span>
                        {isRtl
                          ? `تنبيه: تم رصد ${al.new_ads_found} إعلان جديد — التنبيه هيظهر هنا في الموقع دلوقتي`
                          : `Alert: ${al.new_ads_found} new ads — displayed here in the app`}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid={`check-live-ads-btn-${al.id}`}
                    onClick={() => handleCheckCompetitorAds(al)}
                    disabled={isCheckingThis}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
                  >
                    {isCheckingThis ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{isRtl ? 'جارٍ الفحص...' : 'Checking...'}</span>
                      </>
                    ) : (
                      <span>
                        {isRtl
                          ? 'فحص الإعلانات الحقيقية (0.1 كريديت)'
                          : 'Check Live Ads (0.1 cr)'}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnfollow(al)}
                    disabled={unfollowingId === al.id}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-red-200 text-red-700 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إلغاء المراقبة' : 'Unfollow'}</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Real Competitor Ads Modal */}
      {checkModalState && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => setCheckModalState(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            data-testid="competitor-real-ads-modal"
            className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  {`إعلانات ${checkModalState.alert.competitor_name} الحقيقية`}
                </h3>
                <p className="text-xs font-bold text-emerald-700 mt-1">
                  {checkModalState.creditsDeductedText}
                </p>
              </div>
              <button
                type="button"
                aria-label={isRtl ? 'إغلاق' : 'Close'}
                onClick={() => setCheckModalState(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {checkModalState.ads.length === 0 ? (
                <div className="text-center py-10 px-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3">
                  <p className="text-sm font-extrabold text-amber-900">
                    لا توجد إعلانات نشطة لهذه الصفحة على Meta الآن - تم خصم 0.1 كريديت - آخر فحص: {checkModalState.checkedAtLabel}
                  </p>
                  <button
                    type="button"
                    onClick={() => setCheckModalState(null)}
                    className="px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                  >
                    إغلاق
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {checkModalState.ads.map((ad) => {
                    const isFav = favoritedAdIds.has(ad.id);
                    const ext = ad as RealAdDoc & {
                      likes?: number;
                      comments?: number;
                      shares?: number;
                    };
                    return (
                      <div
                        key={ad.id}
                        className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col"
                      >
                        {ad.media_url ? (
                          ad.media_type === 'video' ? (
                            <video
                              src={ad.media_url}
                              controls
                              className="w-full h-44 object-cover bg-slate-900"
                            />
                          ) : (
                            <img
                              src={ad.media_url}
                              alt={ad.advertiser_name}
                              className="w-full h-44 object-cover bg-slate-100"
                            />
                          )
                        ) : (
                          <div className="w-full h-24 bg-slate-100 flex items-center justify-center text-xs text-slate-400">
                            بدون وسائط
                          </div>
                        )}

                        <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                          <div className="space-y-2">
                            <p className="text-xs text-slate-800 leading-relaxed line-clamp-4">
                              {ad.ad_text || '—'}
                            </p>
                            <div className="text-[11px] text-slate-500 flex flex-wrap gap-2">
                              <span>تاريخ البداية: {ad.start_date || 'غير متوفر'}</span>
                            </div>
                            <div className="flex flex-wrap gap-3 text-[11px] font-bold text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5">
                              <span>لايكات: {typeof ext.likes === 'number' ? ext.likes : '—'}</span>
                              <span>كومنتات: {typeof ext.comments === 'number' ? ext.comments : '—'}</span>
                              <span>شير: {typeof ext.shares === 'number' ? ext.shares : '—'}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => handleAddModalAdToFavorites(ad)}
                              disabled={savingFavAdId === ad.id}
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors ${
                                isFav
                                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                                  : 'bg-white border-slate-300 text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${
                                  isFav ? 'fill-amber-500 text-amber-500' : 'text-amber-500'
                                }`}
                              />
                              <span>{isFav ? 'محفوظ في المفضلة ✓' : 'إضافة للمفضلة'}</span>
                            </button>

                            {ad.ad_library_url && (
                              <a
                                href={ad.ad_library_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 flex items-center justify-end bg-slate-50">
              <button
                type="button"
                onClick={() => setCheckModalState(null)}
                className="px-5 py-2 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
