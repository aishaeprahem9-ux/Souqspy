import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Map as MapIcon,
  Calculator,
  Sparkles,
  TrendingUp,
  DollarSign,
  Store,
  Users,
  Package,
  Bell,
  Bookmark,
  FileText,
  Building2,
  LogOut,
  Shield,
  MessageCircle,
  Globe,
  Copy,
  Check,
} from 'lucide-react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import {
  CANONICAL_EGP_PRICES,
  buildWhatsAppSubscribeUrl,
  type PlanId,
  type PlanRecord,
  type StrictDashboardTabId,
} from '../utils/pricing';
import { getEffectiveAllowedTabs } from '../utils/smartLock';
import { getArabCountry } from '../utils/arabCountries';
import { fetchLiveCreditStatus, type DailyPaidSearchSummary } from '../services/apiClient';
import { mergeAndDedupeAds } from '../utils/adSearchAndError';
import { formatCreditsDecimal } from '../utils/adStudio';
import { AdsIntelligenceModule } from './dashboard/AdsIntelligenceModule';
import { CodCalculatorsModule } from './dashboard/CodCalculatorsModule';
import { CoArenaStudioModule } from './dashboard/CoArenaStudioModule';
import { WorkspaceToolsModule } from './dashboard/WorkspaceToolsModule';
import { AgencyToolsModule } from './dashboard/AgencyToolsModule';
import type { ArabDialect } from '../server/coarena';
import type {
  AIUsageDoc,
  AlertDoc,
  CollectionDoc,
  ConnectedAccountDoc,
  FavoriteDoc,
  FollowedCompetitorDoc,
  LandingPageDoc,
  Language,
  RealAdDoc,
  SubscriptionDoc,
  UserProfile,
} from '../types';

import { LanguageSwitcher } from './LanguageSwitcher';

export type DashboardTabId = StrictDashboardTabId;

interface PaidDashboardProps {
  lang: Language;
  onToggleLang: () => void;
  onChangeLang?: (next: Language) => void;
  user: UserProfile;
  isAdmin: boolean;
  effectivePlan: 'NONE' | PlanId;
  hasUnlimitedCredits: boolean;
  whatsappNumber: string;
  expandAllCountries?: boolean;
  enabledCountries?: string[];
  initialTab?: StrictDashboardTabId | null;
  plans: PlanRecord[];
  ads: RealAdDoc[];
  favorites: FavoriteDoc[];
  collections: CollectionDoc[];
  followedCompetitors: FollowedCompetitorDoc[];
  alerts: AlertDoc[];
  landingPages: LandingPageDoc[];
  connectedAccounts: ConnectedAccountDoc[];
  subscriptions: SubscriptionDoc[];
  userAiUsage: AIUsageDoc[];
  onOpenPersistenceTest: () => void;
  onSignOut: () => void;
  onOpenAdmin: () => void;
  onBackToLanding: () => void;
}

const NAV_ITEMS: Array<{
  id: DashboardTabId;
  ar: string;
  en: string;
  icon: React.ComponentType<{ className?: string }>;
  tier: PlanId;
}> = [
  // STARTER (5 exact tools)
  { id: 'search', ar: 'بحث إعلانات عالمي (195+ دولة)', en: 'Global Ad Search (195+ Countries)', icon: Search, tier: 'STARTER' },
  { id: 'saturation', ar: 'خريطة التشبع', en: 'Saturation Map', icon: MapIcon, tier: 'STARTER' },
  { id: 'cod-profit', ar: 'حاسبة ربح COD الدقيقة', en: 'COD Profit Calculator', icon: Calculator, tier: 'STARTER' },
  { id: 'favorites', ar: 'المفضلة ومجموعات الإعلانات', en: 'Favorites & Collections', icon: Bookmark, tier: 'STARTER' },
  { id: 'price-tracker', ar: 'متتبع تغيّر الأسعار الحقيقي', en: 'Real Price Tracker', icon: DollarSign, tier: 'STARTER' },
  // PRO (exact PRO additions)
  { id: 'ai-studio', ar: 'استوديو الإعلانات (15/30/60ث)', en: 'AI Ad Studio (15/30/60s)', icon: Sparkles, tier: 'PRO' },
  { id: 'trend-predictor', ar: 'توقع التريند (14 يوم)', en: 'Trend Predictor (14d)', icon: TrendingUp, tier: 'PRO' },
  { id: 'alerts', ar: 'تنبيهات واتساب ومراقبة 20 منافس', en: 'WhatsApp Alerts (20 Comp.)', icon: Bell, tier: 'PRO' },
  { id: 'influencers', ar: 'جاسوس المعلنين والمنافسين', en: 'Advertiser & Competitor Spy', icon: Users, tier: 'PRO' },
  { id: 'suppliers', ar: 'مكتشف الموردين', en: 'Supplier Finder', icon: Package, tier: 'PRO' },
  // AGENCY (exact 4 AGENCY additions)
  { id: 'white-label', ar: 'وضع White Label باسم وكالتك', en: 'White Label Mode', icon: Building2, tier: 'AGENCY' },
  { id: 'team-accounts', ar: '10 حسابات فرعية للفريق', en: '10 Team Sub-Accounts', icon: Users, tier: 'AGENCY' },
  { id: 'arabic-pdf', ar: 'تقارير PDF احترافية بالعربية', en: 'Arabic PDF Reports', icon: FileText, tier: 'AGENCY' },
  { id: 'multi-store', ar: 'إدارة المتاجر المتعددة', en: 'Multi-Store Manager', icon: Store, tier: 'AGENCY' },
];

export const PaidDashboard: React.FC<PaidDashboardProps> = ({
  lang,
  onToggleLang,
  onChangeLang,
  user,
  isAdmin,
  effectivePlan,
  hasUnlimitedCredits,
  whatsappNumber,
  expandAllCountries = false,
  enabledCountries,
  initialTab = null,
  plans,
  ads,
  favorites,
  collections,
  followedCompetitors,
  alerts,
  connectedAccounts,
  subscriptions,
  onOpenPersistenceTest,
  onSignOut,
  onOpenAdmin,
  onBackToLanding,
}) => {
  const isRtl = lang === 'ar';
  const [activeTab, setActiveTab] = useState<DashboardTabId>(initialTab || 'search');
  const [dialect, setDialect] = useState<ArabDialect>(user.dialect || 'egyptian');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState(false);
  const [liveCredits, setLiveCredits] = useState<number | null>(null);
  const [dailyPaidSearches, setDailyPaidSearches] = useState<DailyPaidSearchSummary | null>(null);
  const [sessionLiveAds, setSessionLiveAds] = useState<RealAdDoc[]>([]);

  const mergedAds = useMemo(() => mergeAndDedupeAds(sessionLiveAds, ads), [sessionLiveAds, ads]);

  const allowedTabs = useMemo(
    () =>
      getEffectiveAllowedTabs({
        effectivePlan,
        isPaidActive: isAdmin || effectivePlan !== 'NONE',
        isAdmin,
        isSuspended: Boolean(user.suspended),
        unlockedFeatures: user.unlocked_features,
        lockedFeatures: user.locked_features,
      }),
    [effectivePlan, isAdmin, user.suspended, user.unlocked_features, user.locked_features]
  );

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => allowedTabs.includes(item.id)),
    [allowedTabs]
  );

  useEffect(() => {
    if (initialTab && allowedTabs.includes(initialTab)) {
      setActiveTab(initialTab);
    }
  }, [initialTab, allowedTabs]);

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeTab)) {
      setActiveTab(allowedTabs[0]);
    }
  }, [allowedTabs, activeTab]);

  useEffect(() => {
    let active = true;
    void fetchLiveCreditStatus({ user, isAdmin }).then((status) => {
      if (!active || !status) return;
      if (!status.unlimited) {
        setLiveCredits(status.remainingCredits);
      }
      setDailyPaidSearches(status.dailyPaidSearches);
    });
    return () => {
      active = false;
    };
  }, [user.uid, user.ai_credits, effectivePlan, isAdmin]);

  const activeNav = visibleNavItems.find((n) => n.id === activeTab) || visibleNavItems[0] || NAV_ITEMS[0];
  const hasProAccess =
    isAdmin ||
    effectivePlan === 'PRO' ||
    effectivePlan === 'AGENCY' ||
    allowedTabs.includes('alerts');
  const hasAgencyAccess =
    isAdmin ||
    effectivePlan === 'AGENCY' ||
    allowedTabs.includes('white-label');
  const unlimitedAi = isAdmin || hasUnlimitedCredits || Boolean(user.ai_unlimited);
  const displayedCredits = liveCredits !== null ? liveCredits : user.ai_credits;

  const handleCreditsUpdated = (nextCredits?: number, nextDaily?: DailyPaidSearchSummary | null) => {
    if (typeof nextCredits === 'number' && Number.isFinite(nextCredits)) {
      setLiveCredits(nextCredits);
    }
    if (nextDaily !== undefined) {
      setDailyPaidSearches(nextDaily);
    }
  };

  const whiteLabelBrand = useMemo(() => {
    if (!hasAgencyAccess) return null;
    return connectedAccounts.find((acc) => acc.platform === 'WhiteLabel:Brand')?.account_name || null;
  }, [connectedAccounts, hasAgencyAccess]);

  const countryObj = getArabCountry(user.country);
  const proPlan = plans.find((p) => p.id === 'PRO');
  const upgradeWaUrl = buildWhatsAppSubscribeUrl({
    whatsappNumber,
    userName: user.name,
    userGmail: user.gmail,
    planName: 'PRO',
    priceText: `${proPlan?.prices.EGP || CANONICAL_EGP_PRICES.PRO} EGP`,
    countryName: isRtl ? countryObj.nameAr : countryObj.nameEn,
  });

  const handleSaveFavorite = async (ad: RealAdDoc) => {
    const defaultColName = isRtl ? 'المنتجات الرابحة' : 'Winning Products';
    const safeMediaUrl =
      ad.media_url && ad.media_url.startsWith('https://') ? ad.media_url : null;
    try {
      if (!collections.some((c) => c.name === defaultColName)) {
        await addDoc(collection(db, 'collections'), {
          uid: user.uid,
          name: defaultColName,
          created_at: serverTimestamp(),
        });
      }
      await addDoc(collection(db, 'favorites'), {
        uid: user.uid,
        collection_name: defaultColName,
        ad_id: ad.id,
        advertiser_name: ad.advertiser_name.slice(0, 200),
        ad_text: ad.ad_text.slice(0, 1800),
        media_url: safeMediaUrl,
        country: ad.country,
        ad_library_url: ad.ad_library_url,
        is_shared: false,
        created_at: serverTimestamp(),
      });
      setToastMsg(isRtl ? 'تم حفظ الإعلان في المفضلة' : 'Saved to Favorites');
      setTimeout(() => setToastMsg(null), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'favorites');
    }
  };

  const handleFollowCompetitor = async (ad: RealAdDoc) => {
    const alreadyFollowed = followedCompetitors.some(
      (fc) => fc.competitor_name.toLowerCase() === ad.advertiser_name.toLowerCase()
    );
    if (alreadyFollowed) {
      setToastMsg(isRtl ? 'المنافس مسجل بالفعل في قائمة المتابعة' : 'Competitor already followed');
      setTimeout(() => setToastMsg(null), 2000);
      return;
    }
    try {
      await addDoc(collection(db, 'followed_competitors'), {
        uid: user.uid,
        competitor_name: ad.advertiser_name.slice(0, 200),
        country: ad.country,
        platform: ad.platform,
        created_at: serverTimestamp(),
      });
      setToastMsg(isRtl ? `تمت متابعة المنافس ${ad.advertiser_name}` : `Followed ${ad.advertiser_name}`);
      setTimeout(() => setToastMsg(null), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'followed_competitors');
    }
  };

  const handleUpdatePrice = async (ad: RealAdDoc, newPrice: number) => {
    try {
      await updateDoc(doc(db, 'ads', ad.id), {
        previous_price: ad.price ?? newPrice,
        price: newPrice,
      });
      setToastMsg(
        ad.price && newPrice < ad.price
          ? `نزل السعر من ${ad.price} لـ ${newPrice}`
          : isRtl
            ? 'تم تحديث السعر في متتبع الأسعار'
            : 'Price updated'
      );
      setTimeout(() => setToastMsg(null), 3000);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `ads/${ad.id}`);
    }
  };

  const handleDialectChange = async (nextDialect: ArabDialect) => {
    setDialect(nextDialect);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        dialect: nextDialect,
        updated_at: serverTimestamp(),
      });
    } catch {
      // non-fatal if admin previewing
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col lg:flex-row">
      {/* Sidebar Navigation — Strictly Shows Only Current Tier Tools */}
      <aside className="lg:w-64 shrink-0 bg-white border-b lg:border-b-0 lg:border-e border-slate-200 flex flex-col print:hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <button type="button" onClick={onBackToLanding} className="text-xl font-extrabold text-slate-900 truncate">
            {whiteLabelBrand || 'SouqSpy'}
          </button>
          <span className="text-xs font-mono font-bold text-emerald-700 shrink-0">
            {isAdmin ? 'ADMIN · ∞' : effectivePlan}
          </span>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto flex-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{isRtl ? item.ar : item.en}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2 hidden lg:block">
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
            >
              <Shield className="w-4 h-4" />
              <span>{isRtl ? 'لوحة الإدارة' : 'Admin Dashboard'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50"
          >
            <LogOut className="w-4 h-4" />
            <span>{isRtl ? 'تسجيل الخروج' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div className="text-sm font-bold text-slate-900">
            {isRtl ? activeNav.ar : activeNav.en}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              <label htmlFor="workspace-dialect" className="text-slate-500">
                {isRtl ? 'اللهجة:' : 'Dialect:'}
              </label>
              <select
                id="workspace-dialect"
                value={dialect}
                onChange={(e) => void handleDialectChange(e.target.value as ArabDialect)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800"
              >
                <option value="egyptian">{isRtl ? 'مصري' : 'Egyptian'}</option>
                <option value="gulf">{isRtl ? 'خليجي' : 'Gulf'}</option>
                <option value="moroccan">{isRtl ? 'دارجة مغربية' : 'Moroccan Darija'}</option>
                <option value="levantine">{isRtl ? 'شامي' : 'Levantine'}</option>
              </select>
            </div>

            {user.user_id && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(user.user_id || '');
                  setCopiedUserId(true);
                  setTimeout(() => setCopiedUserId(false), 1800);
                }}
                title={isRtl ? 'نسخ رقم العضوية' : 'Copy Membership ID'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800 hover:bg-slate-200"
              >
                <span>{user.user_id}</span>
                {copiedUserId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
              </button>
            )}

            <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums">
              {isRtl ? 'الرصيد:' : 'AI Credits:'}{' '}
              <span className={unlimitedAi || displayedCredits > 0 ? 'font-bold text-emerald-700' : 'font-bold text-red-600'}>
                {unlimitedAi ? (isRtl ? '∞ غير محدود' : '∞ Unlimited') : formatCreditsDecimal(displayedCredits)}
              </span>
            </div>

            {effectivePlan === 'STARTER' && !unlimitedAi && dailyPaidSearches && dailyPaidSearches.limit !== null && (
              <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums text-slate-700">
                {isRtl
                  ? `البحث اليومي: ${dailyPaidSearches.used}/${dailyPaidSearches.limit}`
                  : `Daily Paid: ${dailyPaidSearches.used}/${dailyPaidSearches.limit}`}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenPersistenceTest}
              className="px-3 py-1.5 text-xs font-bold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
            >
              {isRtl ? 'اختبار حفظ البيانات' : 'Test Persistence'}
            </button>

            {onChangeLang ? (
              <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
            ) : (
              <button
                type="button"
                onClick={onToggleLang}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{isRtl ? 'EN' : 'AR'}</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="lg:hidden px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg"
              >
                Admin
              </button>
            )}
          </div>
        </header>

        <main className="p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* AI Credits Exhausted Notice */}
          {!unlimitedAi && displayedCredits <= 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <p className="text-sm font-bold text-amber-900">
                رصيدك خلص، جدد باقتك عبر واتساب
              </p>
              <a
                href={upgradeWaUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{isRtl ? 'جدد عبر واتساب' : 'Renew via WhatsApp'}</span>
              </a>
            </div>
          )}

          {toastMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm font-semibold text-emerald-800 print:hidden">
              {toastMsg}
            </div>
          )}

          {(activeTab === 'search' ||
            activeTab === 'saturation' ||
            activeTab === 'price-tracker' ||
            activeTab === 'influencers') && (
            <AdsIntelligenceModule
              activeSubTab={activeTab}
              lang={lang}
              user={user}
              isAdmin={isAdmin}
              hasUnlimitedCredits={unlimitedAi}
              liveCredits={liveCredits}
              expandAllCountries={expandAllCountries}
              enabledCountries={enabledCountries}
              ads={mergedAds}
              followedCompetitors={followedCompetitors}
              dailyPaidSearches={dailyPaidSearches}
              onCreditsUpdated={handleCreditsUpdated}
              onAdsLoaded={(newAds) => setSessionLiveAds((prev) => mergeAndDedupeAds(newAds, prev))}
              onSaveFavorite={handleSaveFavorite}
              onFollowCompetitor={hasProAccess ? handleFollowCompetitor : undefined}
              onUpdatePrice={handleUpdatePrice}
            />
          )}

          {(activeTab === 'cod-profit' || activeTab === 'suppliers') && (
            <CodCalculatorsModule
              activeSubTab={activeTab}
              lang={lang}
              user={user}
              isAdmin={isAdmin}
              hasUnlimitedCredits={unlimitedAi}
              liveCredits={liveCredits}
              onCreditsUpdated={(next) => handleCreditsUpdated(next)}
            />
          )}

          {(activeTab === 'ai-studio' || activeTab === 'trend-predictor') && (
            <CoArenaStudioModule
              activeSubTab={activeTab}
              lang={lang}
              user={user}
              isAdmin={isAdmin}
              hasUnlimitedCredits={unlimitedAi}
              liveCredits={liveCredits}
              collections={collections}
              onCreditsUpdated={(next) => handleCreditsUpdated(next)}
              dialect={dialect}
              ads={mergedAds}
            />
          )}

          {(activeTab === 'alerts' || activeTab === 'favorites') && (
            <WorkspaceToolsModule
              activeSubTab={activeTab}
              lang={lang}
              user={user}
              isAdmin={isAdmin}
              effectivePlan={effectivePlan}
              hasUnlimitedCredits={unlimitedAi}
              liveCredits={liveCredits}
              onCreditsUpdated={(next) => handleCreditsUpdated(next)}
              whatsappNumber={whatsappNumber}
              ads={mergedAds}
              connectedAccounts={connectedAccounts}
              alerts={alerts}
              favorites={favorites}
              collections={collections}
              followedCompetitors={followedCompetitors}
            />
          )}

          {(activeTab === 'white-label' ||
            activeTab === 'team-accounts' ||
            activeTab === 'arabic-pdf' ||
            activeTab === 'multi-store') && (
            <AgencyToolsModule
              activeSubTab={activeTab}
              lang={lang}
              user={user}
              isAdmin={isAdmin}
              hasUnlimitedCredits={unlimitedAi}
              liveCredits={liveCredits}
              onCreditsUpdated={(next) => handleCreditsUpdated(next)}
              connectedAccounts={connectedAccounts}
              favorites={favorites}
              alerts={alerts}
              ads={mergedAds}
              followedCompetitors={followedCompetitors}
              subscriptions={subscriptions}
            />
          )}
        </main>
      </div>
    </div>
  );
};
