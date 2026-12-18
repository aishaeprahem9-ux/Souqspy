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
import { auth, db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import { isRecordOwnedByUser, stampOwnerFields } from '../utils/tenantIsolation';
import { saveAdToUserCollections } from '../services/userWorkspaceStore';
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
  SavedSearchDoc,
  SearchHistoryDoc,
  SubscriptionDoc,
  UserProfile,
} from '../types';

import {
  createT,
  isRtlLanguage,
  type TranslationKey,
} from '../utils/translations';
import { getGlobalCountry, getLocalizedCountryName } from '../utils/globalCountries';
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
  savedSearches?: SavedSearchDoc[];
  searchHistory?: SearchHistoryDoc[];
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
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
  tier: PlanId;
}> = [
  // STARTER (5 exact tools)
  { id: 'search', labelKey: 'nav.dialectSearch', icon: Search, tier: 'STARTER' },
  { id: 'saturation', labelKey: 'nav.saturation', icon: MapIcon, tier: 'STARTER' },
  { id: 'cod-profit', labelKey: 'nav.codCalculator', icon: Calculator, tier: 'STARTER' },
  { id: 'favorites', labelKey: 'nav.favorites', icon: Bookmark, tier: 'STARTER' },
  { id: 'price-tracker', labelKey: 'nav.priceTracker', icon: DollarSign, tier: 'STARTER' },
  // PRO (exact PRO additions)
  { id: 'ai-studio', labelKey: 'nav.aiStudio', icon: Sparkles, tier: 'PRO' },
  { id: 'trend-predictor', labelKey: 'nav.trendPredictor', icon: TrendingUp, tier: 'PRO' },
  { id: 'alerts', labelKey: 'nav.competitorMonitor', icon: Bell, tier: 'PRO' },
  { id: 'influencers', labelKey: 'nav.advertiserSpy', icon: Users, tier: 'PRO' },
  { id: 'suppliers', labelKey: 'nav.supplierFinder', icon: Package, tier: 'PRO' },
  // AGENCY (exact 3 AGENCY additions)
  { id: 'white-label', labelKey: 'agency.whiteLabelTitle', icon: Building2, tier: 'AGENCY' },
  { id: 'team-accounts', labelKey: 'agency.teamTitle', icon: Users, tier: 'AGENCY' },
  { id: 'arabic-pdf', labelKey: 'agency.reportTitle', icon: FileText, tier: 'AGENCY' },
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
  savedSearches = [],
  searchHistory = [],
  followedCompetitors,
  alerts,
  connectedAccounts,
  subscriptions,
  onOpenPersistenceTest,
  onSignOut,
  onOpenAdmin,
  onBackToLanding,
}) => {
  const tr = createT(lang);
  const isRtl = isRtlLanguage(lang);
  const [activeTab, setActiveTab] = useState<DashboardTabId>(initialTab || 'search');
  const [dialect, setDialect] = useState<ArabDialect>(user.dialect || 'egyptian');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState(false);
  const [liveCredits, setLiveCredits] = useState<number | null>(null);
  const [dailyPaidSearches, setDailyPaidSearches] = useState<DailyPaidSearchSummary | null>(null);
  const [sessionLiveAds, setSessionLiveAds] = useState<RealAdDoc[]>([]);

  useEffect(() => {
    setSessionLiveAds([]);
    setLiveCredits(null);
    setDailyPaidSearches(null);
    setDialect(user.dialect || 'egyptian');
  }, [user.uid]);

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

  const countryObj = getGlobalCountry(user.country);
  const proPlan = plans.find((p) => p.id === 'PRO');
  const upgradeWaUrl = buildWhatsAppSubscribeUrl({
    whatsappNumber,
    userName: user.name,
    userGmail: user.gmail,
    planName: 'PRO',
    priceText: `${proPlan?.prices.EGP || CANONICAL_EGP_PRICES.PRO} EGP`,
    countryName: getLocalizedCountryName(countryObj, lang),
  });

  const handleSaveFavorite = async (ad: RealAdDoc) => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    const defaultColName = tr('spy.defaultGroupWinners');
    const safeMediaUrl =
      ad.media_url && ad.media_url.startsWith('https://') ? ad.media_url : null;
    try {
      await saveAdToUserCollections({
        uid: user.uid,
        collectionName: defaultColName,
        existingCollectionNames: collections.map((c) => c.name),
        ad: {
          id: ad.id,
          advertiser_name: ad.advertiser_name,
          ad_text: ad.ad_text.slice(0, 1800),
          media_url: safeMediaUrl,
          media_type: ad.media_type,
          country: ad.country,
          platform: ad.platform,
          ad_library_url: ad.ad_library_url,
          price: ad.price,
          currency: ad.currency,
        },
      });
      setToastMsg(tr('common.saved'));
      setTimeout(() => setToastMsg(null), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'favorites');
    }
  };

  const handleFollowCompetitor = async (ad: RealAdDoc) => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    const alreadyFollowed = followedCompetitors.some(
      (fc) => fc.competitor_name.toLowerCase() === ad.advertiser_name.toLowerCase()
    );
    if (alreadyFollowed) {
      setToastMsg(tr('common.saved'));
      setTimeout(() => setToastMsg(null), 2000);
      return;
    }
    try {
      await addDoc(
        collection(db, 'followed_competitors'),
        stampOwnerFields(
          {
            competitor_name: ad.advertiser_name.slice(0, 200),
            country: ad.country,
            platform: ad.platform,
            created_at: serverTimestamp(),
          },
          user.uid
        )
      );
      setToastMsg(`${tr('monitor.addBtn')}: ${ad.advertiser_name}`);
      setTimeout(() => setToastMsg(null), 2500);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'followed_competitors');
    }
  };

  const handleUpdatePrice = async (ad: RealAdDoc, newPrice: number) => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    if (!isRecordOwnedByUser(ad, user.uid)) return;
    try {
      await updateDoc(doc(db, 'ads', ad.id), {
        previous_price: ad.price ?? newPrice,
        price: newPrice,
      });
      setToastMsg(
        ad.price && newPrice < ad.price
          ? tr('search.priceDroppedNotice', { prev: ad.price, curr: newPrice })
          : tr('common.saved')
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
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col lg:flex-row">
      {/* Sidebar Navigation — Strictly Shows Only Current Tier Tools */}
      <aside className="lg:w-64 shrink-0 bg-white border-b lg:border-b-0 lg:border-e border-slate-200 flex flex-col print:hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <button type="button" onClick={onBackToLanding} className="text-xl font-extrabold text-slate-900 truncate">
            {whiteLabelBrand || tr('common.appName')}
          </button>
          <span className="text-xs font-mono font-bold text-emerald-700 shrink-0">
            {isAdmin ? `${tr('nav.adminPanel')} · ∞` : effectivePlan}
          </span>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto flex-1" aria-label={tr('nav.toolsMenu')}>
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
                  <span>{tr(item.labelKey)}</span>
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
              <span>{tr('nav.adminPanel')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50"
          >
            <LogOut className="w-4 h-4" />
            <span>{tr('nav.signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div className="text-sm font-bold text-slate-900">
            {tr(activeNav.labelKey)}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              <label htmlFor="workspace-dialect" className="text-slate-500">
                {tr('nav.dialectLabel')}:
              </label>
              <select
                id="workspace-dialect"
                value={dialect}
                onChange={(e) => void handleDialectChange(e.target.value as ArabDialect)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800"
              >
                <option value="egyptian">{tr('dialect.egyptian')}</option>
                <option value="gulf">{tr('dialect.gulf')}</option>
                <option value="moroccan">{tr('dialect.moroccan')}</option>
                <option value="levantine">{tr('dialect.levantine')}</option>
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
                title={tr('common.copy')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800 hover:bg-slate-200"
              >
                <span>{user.user_id}</span>
                {copiedUserId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
              </button>
            )}

            <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums">
              {tr('nav.aiCredits')}:{' '}
              <span className={unlimitedAi || displayedCredits > 0 ? 'font-bold text-emerald-700' : 'font-bold text-red-600'}>
                {unlimitedAi ? `∞ ${tr('common.unlimited')}` : formatCreditsDecimal(displayedCredits)}
              </span>
            </div>

            {effectivePlan === 'STARTER' && !unlimitedAi && dailyPaidSearches && dailyPaidSearches.limit !== null && (
              <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums text-slate-700">
                {tr('search.dailyStarterLimit')}: {dailyPaidSearches.used}/{dailyPaidSearches.limit}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenPersistenceTest}
              className="px-3 py-1.5 text-xs font-bold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
            >
              {tr('nav.testPersistence')}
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
                <span>{lang.toUpperCase()}</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="lg:hidden px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg"
              >
                {tr('nav.adminPanel')}
              </button>
            )}
          </div>
        </header>

        <main className="p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* AI Credits Exhausted Notice */}
          {!unlimitedAi && displayedCredits <= 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <p className="text-sm font-bold text-amber-900">
                {tr('nav.creditExhausted')}
              </p>
              <a
                href={upgradeWaUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{tr('nav.renewViaWhatsapp')}</span>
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
              savedSearches={savedSearches}
              searchHistory={searchHistory}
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
            activeTab === 'arabic-pdf') && (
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
