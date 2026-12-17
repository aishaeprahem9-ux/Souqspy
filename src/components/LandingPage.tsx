import React, { useMemo, useState } from 'react';
import { computeDynamicEgpPrices, FIXED_USD_PLAN_PRICES } from '../utils/fxPricing';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Globe,
  Lock,
  MessageCircle,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ARAB_COUNTRIES } from '../utils/arabCountries';
import { getGlobalCountry, getLocalizedCountryName } from '../utils/globalCountries';
import {
  CANONICAL_EGP_PRICES,
  applyDiscountCode,
  buildWhatsAppSubscribeUrl,
  computeUsdPriceFromEgp,
  formatDualPlanPrice,
  formatUsdBadgeValue,
  type CurrencyCode,
  type PlanId,
  type PlanRecord,
  type StrictDashboardTabId,
} from '../utils/pricing';
import {
  FEATURE_CATALOG,
  getFeatureLockAlert,
  isFeatureUnlockedForUser,
  type FeatureAccessContext,
} from '../utils/smartLock';
import { TEXT_MAP } from '../utils/i18n';
import { getLandingCopy } from '../utils/landingCopy';
import { LanguageSwitcher } from './LanguageSwitcher';
import { GlobalCountrySelect } from './GlobalCountrySelect';
import type { DiscountCodeDoc, Language, PaymentMethodDoc, UserProfile } from '../types';

interface LandingPageProps {
  lang: Language;
  onToggleLang: () => void;
  onChangeLang?: (next: Language) => void;
  user: UserProfile | null;
  isAdmin: boolean;
  isPaidActive: boolean;
  effectivePlan: 'NONE' | PlanId;
  onGoogleLogin: () => void;
  authLoading: boolean;
  authError: string | null;
  plans: PlanRecord[];
  usdRate: number | null;
  paymentMethods?: PaymentMethodDoc[];
  whatsappNumber: string;
  selectedCurrency: CurrencyCode;
  onSelectCurrency: (c: CurrencyCode) => void;
  selectedCountry: string;
  onSelectCountry: (code: string) => void;
  onOpenDashboard: (tab?: StrictDashboardTabId) => void;
  onOpenSubscribe: (plan?: PlanId) => void;
  onOpenAdmin: () => void;
  onOpenPersistenceTest: () => void;
  onNavigateLegal?: (page: 'privacy' | 'terms' | 'refund') => void;
  discountCodes: DiscountCodeDoc[];
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  onToggleLang,
  onChangeLang,
  user,
  isAdmin,
  isPaidActive,
  effectivePlan,
  onGoogleLogin,
  authLoading,
  authError,
  plans,
  usdRate,
  paymentMethods = [],
  whatsappNumber,
  selectedCurrency,
  onSelectCurrency,
  selectedCountry,
  onSelectCountry,
  onOpenDashboard,
  onOpenSubscribe,
  onOpenAdmin,
  onOpenPersistenceTest,
  onNavigateLegal,
  discountCodes,
}) => {
  const t = TEXT_MAP[lang];
  const copy = getLandingCopy(lang);
  const isRtl = ['ar', 'ur', 'fa'].includes(lang);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<DiscountCodeDoc | null>(null);
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [expandedFeatureIds, setExpandedFeatureIds] = useState<Record<string, boolean>>({});
  const [activeLockFeature, setActiveLockFeature] = useState<(typeof FEATURE_CATALOG)[number] | null>(null);

  const countryObj = getGlobalCountry(selectedCountry);
  const enabledPlans = plans.filter((p) => p.enabled);
  const primaryCurrency: 'EGP' | 'USD' = selectedCurrency === 'USD' ? 'USD' : 'EGP';

  const featureCtx: FeatureAccessContext = useMemo(
    () => ({
      effectivePlan,
      isPaidActive,
      isAdmin,
      isSuspended: Boolean(user?.suspended),
      unlockedFeatures: user?.unlocked_features,
      lockedFeatures: user?.locked_features,
    }),
    [effectivePlan, isPaidActive, isAdmin, user?.suspended, user?.unlocked_features, user?.locked_features]
  );

  const hasAnyDashboardAccess = useMemo(
    () => FEATURE_CATALOG.some((feat) => isFeatureUnlockedForUser(feat, featureCtx)),
    [featureCtx]
  );

  const toggleFeatureExpand = (featureId: string) => {
    setExpandedFeatureIds((prev) => ({
      ...prev,
      [featureId]: !prev[featureId],
    }));
  };

  const handleFeatureCardClick = (feat: (typeof FEATURE_CATALOG)[number]) => {
    const res = getFeatureLockAlert(feat, featureCtx);
    if (res.unlocked) {
      onOpenDashboard(res.dashboardTabId);
      return;
    }
    setActiveLockFeature(feat);
  };

  const localizedLockDialog = useMemo(() => {
    if (!activeLockFeature) return null;
    const alert = getFeatureLockAlert(activeLockFeature, featureCtx);
    if (alert.unlocked) return null;
    const activeTier = featureCtx.isPaidActive ? featureCtx.effectivePlan : 'NONE';
    let message = copy.lockMessages.visitorAgencyMsg;
    let ctaLabel = copy.lockMessages.visitorAgencyCta;
    if (featureCtx.isSuspended) {
      message = copy.lockMessages.suspendedMsg;
      ctaLabel = copy.lockMessages.suspendedCta;
    } else if (activeTier === 'STARTER' && activeLockFeature.tier === 'PRO') {
      message = copy.lockMessages.starterProMsg;
      ctaLabel = copy.lockMessages.starterProCta;
    } else if ((activeTier === 'STARTER' || activeTier === 'PRO') && activeLockFeature.tier === 'AGENCY') {
      message = copy.lockMessages.upgradeAgencyMsg;
      ctaLabel = copy.lockMessages.upgradeAgencyCta;
    } else if (activeLockFeature.tier === 'STARTER') {
      message = copy.lockMessages.visitorStarterMsg;
      ctaLabel = copy.lockMessages.visitorStarterCta;
    } else if (activeLockFeature.tier === 'PRO') {
      message = copy.lockMessages.visitorProMsg;
      ctaLabel = copy.lockMessages.visitorProCta;
    }
    return {
      title: copy.features[activeLockFeature.id]?.name || activeLockFeature.nameEn,
      message,
      ctaLabel,
      subscribeUrl: alert.subscribeUrl,
      targetPlan: alert.targetPlan,
    };
  }, [activeLockFeature, featureCtx, copy]);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    const match = discountCodes.find((d) => d.code.toUpperCase() === code) || null;
    const testRes = applyDiscountCode(1000, match);
    if (testRes.valid && match) {
      setAppliedPromo(match);
      setPromoFeedback(copy.promoApplied(match.discount_percent, match.code));
    } else {
      setAppliedPromo(null);
      setPromoFeedback(copy.promoInvalid);
    }
  };

  const heroBullets = copy.heroBullets;
  const aboutBullets = copy.aboutBullets;
  const howSteps = copy.howSteps;
  const targetAudience = copy.audience;
  const faqItems = copy.faqItems;

  const primaryActionButton = user ? (
    <div className="flex items-center gap-2">
      {hasAnyDashboardAccess ? (
        <button
          type="button"
          onClick={() => onOpenDashboard()}
          className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
        >
          {t.goToDashboard}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onOpenSubscribe()}
          className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
        >
          {copy.ctaSubscribe}
        </button>
      )}
      {isAdmin && (
        <button
          type="button"
          onClick={onOpenAdmin}
          className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          {t.goToAdmin}
        </button>
      )}
    </div>
  ) : (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => onOpenSubscribe()}
        className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
      >
        {copy.ctaSubscribe}
      </button>
      <button
        type="button"
        onClick={onGoogleLogin}
        disabled={authLoading}
        className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
      >
        {authLoading ? t.loading : t.signInGoogle}
      </button>
    </div>
  );

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 sm:gap-8">
          <a href="#top" className="text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {copy.brand}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {t.navFeatures}
            </a>
            <a href="#about" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {t.navAbout}
            </a>
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {t.navHow}
            </a>
            <a href="#pricing" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {t.navPricing}
            </a>
          </nav>

          <div className="shrink-0 flex items-center gap-2">
            {user?.user_id && (
              <span className="hidden sm:inline-block px-2.5 py-1.5 text-xs font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                {user.user_id}
              </span>
            )}
            {user && (
              <button
                type="button"
                onClick={onOpenPersistenceTest}
                className="hidden lg:inline-block px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                {copy.testPersistence}
              </button>
            )}
            {primaryActionButton}
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-12">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200 mb-8 sm:mb-10">
            <p className="text-xs sm:text-sm font-extrabold text-emerald-800">
              {copy.heroTopTag}
            </p>

            <div className="flex items-center gap-3">
              <label htmlFor="hero-country" className="sr-only">
                {t.countryLabel}
              </label>
              <GlobalCountrySelect
                value={selectedCountry}
                onChange={onSelectCountry}
                lang={lang}
                className="min-w-[190px]"
              />

              {onChangeLang ? (
                <LanguageSwitcher lang={lang} onChange={onChangeLang} compact />
              ) : (
                <button
                  type="button"
                  onClick={onToggleLang}
                  aria-label={copy.footerToggleLang}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Globe className="w-4 h-4 text-slate-500" />
                  <span>{copy.footerToggleLang}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-sm font-bold text-emerald-700">
                  {copy.heroEyebrow}
                </p>
                <h1 className="text-2xl sm:text-4xl lg:text-[40px] font-extrabold text-slate-900 leading-snug sm:leading-tight">
                  {copy.heroTitle}
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                  {copy.heroDesc}
                </p>

                <ul className="space-y-2 pt-1">
                  {heroBullets.map((bullet, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm font-semibold text-slate-800">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 pt-1">
                  <span className="font-semibold text-slate-800">
                    {copy.heroGlobalBadge}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {copy.heroLiveBadge}
                  </span>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                  <a
                    href="#features"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{copy.ctaExplore}</span>
                    {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                  </a>

                  <button
                    type="button"
                    onClick={() => onOpenSubscribe()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-bold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{copy.ctaSubscribe}</span>
                  </button>

                  {!user && (
                    <button
                      type="button"
                      onClick={onGoogleLogin}
                      disabled={authLoading}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3.5 text-sm font-bold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      <span>{authLoading ? t.loading : t.signInGoogle}</span>
                    </button>
                  )}
                </div>

                {authError && (
                  <p role="alert" className="text-sm text-red-600 font-medium">
                    {authError}
                  </p>
                )}

                <p className="text-xs text-slate-600 leading-relaxed">
                  {t.noFreeNotice}
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[260px] sm:min-h-[360px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src="/src/assets/images/hero_souqspy_desk_1796662857095.jpg"
                  alt={copy.heroImgAlt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-column summary strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-10 pt-8 border-t border-slate-200">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">{copy.statCountriesNum}</div>
              <div className="text-sm text-slate-600 mt-1">
                {copy.statCountriesLabel}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {copy.statAdsTitle}
              </div>
              <div className="text-sm text-slate-600 mt-1 leading-relaxed">
                {copy.statAdsDesc}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">{copy.statLangsNum}</div>
              <div className="text-sm text-slate-600 mt-1">
                {copy.statLangsLabel}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700">{FEATURE_CATALOG.length}</div>
              <div className="text-sm text-slate-600 mt-1">
                {copy.statToolsLabel}
              </div>
            </div>
          </div>
        </section>

        {/* Interactive All-Tools Grid (13 Features Visible to Everyone + Smart Lock + ▼ 2-Line Description) */}
        <section id="features" className="max-w-7xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center mb-10">
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                {copy.featuresTitle}
              </h2>
              <p className="text-slate-600 leading-relaxed">
                {copy.featuresSubtitle}
              </p>
            </div>
            <div className="lg:col-span-5">
              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src="/src/assets/images/creator_ugc_studio_1796662857225.jpg"
                  alt={copy.studioImgAlt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURE_CATALOG.map((feat, idx) => {
              const unlocked = isFeatureUnlockedForUser(feat, featureCtx);
              const isExpanded = Boolean(expandedFeatureIds[feat.id]);
              return (
                <div
                  key={feat.id}
                  className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                    unlocked ? 'border-emerald-200' : 'border-slate-200'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono tabular-nums font-bold text-emerald-700">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-mono font-bold text-slate-700">
                        {copy.planNames[feat.tier] || feat.tier}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                      {copy.features[feat.id]?.name || feat.nameEn}
                    </h3>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => handleFeatureCardClick(feat)}
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold rounded-lg transition-colors ${
                        unlocked
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {unlocked ? (
                        <>
                          <span>{copy.openTool}</span>
                          {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                        </>
                      ) : (
                        <>
                          <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                          <span>{copy.tryFeature}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleFeatureExpand(feat.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors"
                    >
                      <span>{copy.explainFeature}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {isExpanded && (
                      <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3 line-clamp-3">
                        {copy.features[feat.id]?.desc || feat.expandDescEn}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 1: يعني إيه سوق سباي؟ */}
        <section id="about" className="max-w-7xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                {copy.aboutTitle}
              </h2>
              <p className="text-base text-slate-700 font-semibold leading-relaxed">
                {copy.aboutLead}
              </p>
              <p className="text-sm text-slate-600 leading-relaxed">
                {copy.aboutSub}
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {aboutBullets.map((item, idx) => (
                <div key={idx} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="text-sm font-semibold text-slate-800 leading-relaxed">{item}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 2: ازاي بيشتغل؟ 3 خطوات */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="max-w-2xl mb-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {copy.howTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {howSteps.map((step) => (
              <div key={step.num} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <div className="text-sm font-mono font-bold text-emerald-700">{step.num}</div>
                <h3 className="text-lg font-extrabold text-slate-900">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 4: لمين سوق سباي؟ */}
        <section id="audience" className="max-w-7xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="max-w-2xl mb-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {copy.audienceTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {targetAudience.map((aud, idx) => (
              <div key={idx} className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                <h3 className="text-base font-extrabold text-slate-900">{aud.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{aud.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 5: الباقات (Live from Admin Firestore Plans) */}
        <section id="pricing" className="max-w-7xl mx-auto px-6 py-16 border-t border-slate-200">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                {copy.pricingTitle}
              </h2>
              <p className="text-slate-600 mt-2">
                {copy.pricingSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-700">{t.currencyLabel}</span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                  <button
                    type="button"
                    onClick={() => onSelectCurrency('EGP')}
                    className={`px-3 py-1.5 text-xs font-mono font-bold rounded-md transition-colors ${
                      primaryCurrency === 'EGP' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    EGP
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCurrency('USD')}
                    className={`px-3 py-1.5 text-xs font-mono font-bold rounded-md transition-colors ${
                      primaryCurrency === 'USD' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    USD
                  </button>
                </div>
              </div>

              <form onSubmit={handleApplyPromo} className="flex items-center gap-2">
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder={copy.promoPlaceholder}
                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg w-32"
                />
                <button
                  type="submit"
                  className="px-3 py-2 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {copy.promoApply}
                </button>
              </form>
            </div>
          </div>

          {promoFeedback && (
            <p className="mb-6 text-sm font-medium text-emerald-700">{promoFeedback}</p>
          )}

          <p className="mb-4 text-xs font-semibold text-emerald-700">
            {primaryCurrency === 'EGP' ? copy.egpDailyNote : copy.usdFixedNote}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {enabledPlans.map((plan) => {
              const dynamic = computeDynamicEgpPrices(usdRate && usdRate > 0 ? Math.max(10, usdRate - 2) : 49);
              const rawEgp = dynamic.pricesEgp[plan.id];
              const discountRes = appliedPromo ? applyDiscountCode(rawEgp, appliedPromo) : null;
              const finalEgp = discountRes?.valid ? discountRes.finalAmount : rawEgp;
              const finalUsd = FIXED_USD_PLAN_PRICES[plan.id];
              const dualText = formatDualPlanPrice(finalEgp, usdRate, primaryCurrency);
              const isPro = plan.id === 'PRO';
              const localizedPlanName = copy.planNames[plan.id] || plan.name_en;
              const whatsappHref = buildWhatsAppSubscribeUrl({
                whatsappNumber,
                userName: user?.name,
                userGmail: user?.gmail,
                planName: `${localizedPlanName}${appliedPromo ? ` (${appliedPromo.code})` : ''}`,
                priceText: dualText,
                countryName: getLocalizedCountryName(countryObj, lang),
              });

              return (
                <div
                  key={plan.id}
                  className={`bg-white rounded-xl p-6 flex flex-col justify-between border ${
                    isPro ? 'border-emerald-600 ring-1 ring-emerald-600' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-2 gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-700">{plan.id}</span>
                        {isPro && (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-600 text-white rounded-full">
                            {copy.mostPopular}
                          </span>
                        )}
                      </div>
                      <span>
                        {copy.creditsBadge(plan.ai_credits)}
                      </span>
                    </div>
                    <h3 className="text-xl font-extrabold text-slate-900">
                      {copy.planNames[plan.id] || plan.name_en}
                    </h3>

                    <div className="mt-4 pb-5 border-b border-slate-200 space-y-1">
                      <div className="flex items-baseline gap-2">
                        <span dir="ltr" className="text-3xl font-extrabold font-mono tabular-nums text-slate-900 inline-block">
                          {primaryCurrency === 'USD'
                            ? `${formatUsdBadgeValue(finalUsd)} USD`
                            : `${finalEgp.toLocaleString('en-US')} EGP`}
                        </span>
                        <span className="text-sm text-slate-500">{copy.perMonth}</span>
                        {discountRes?.valid && (
                          <span dir="ltr" className="text-xs line-through font-mono text-slate-400 inline-block">
                            {rawEgp.toLocaleString('en-US')} EGP
                          </span>
                        )}
                      </div>
                      <div dir="ltr" className="text-xs font-mono text-slate-500 inline-block">{dualText}</div>
                    </div>

                    <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                      {(copy.planFeatures[plan.id] || plan.features_en).map((feat, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-8 space-y-2">
                    <button
                      type="button"
                      onClick={() => onOpenSubscribe(plan.id)}
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-bold rounded-lg transition-colors whitespace-nowrap ${
                        isPro
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      <span>{copy.subscribeToPlan(copy.planNames[plan.id] || plan.id)}</span>
                    </button>

                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{t.subscribeWhatsapp}</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          {paymentMethods.some((m) => m.active) && (
            <div className="mt-8 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-base font-bold text-slate-900">
                {copy.paymentMethodsTitle}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {paymentMethods
                  .filter((m) => m.active)
                  .map((m) => (
                    <div key={m.id} className="border border-slate-200 rounded-lg p-3.5 text-sm space-y-1 bg-slate-50/70">
                      <div className="flex items-center justify-between gap-2 font-bold text-slate-900">
                        <span>{m.name}</span>
                        {m.network && (
                          <span className="px-2 py-0.5 text-[11px] font-mono bg-slate-900 text-white rounded">
                            {m.network}
                          </span>
                        )}
                      </div>
                      {m.wallet_number && (
                        <div className="font-mono text-xs text-emerald-800 break-all" dir="ltr">
                          {m.wallet_number}
                        </div>
                      )}
                      {m.instructions && <p className="text-xs text-slate-600">{m.instructions}</p>}
                    </div>
                  ))}
              </div>
            </div>
          )}
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-6 py-16 border-t border-slate-200">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-8">
            {copy.faqTitle}
          </h2>
          <div className="space-y-3">
            {faqItems.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-5 py-4 flex items-center justify-between text-start font-bold text-slate-900 hover:bg-slate-50 transition-colors"
                  >
                    <span>{item.q}</span>
                    <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Dismissible In-Page Smart Lock Alert Dialog */}
      {localizedLockDialog && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setActiveLockFeature(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="smart-lock-title"
            className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <h3 id="smart-lock-title" className="text-base font-extrabold text-slate-900">
                  {localizedLockDialog.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label={copy.lockCloseAria}
                onClick={() => setActiveLockFeature(null)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm font-semibold text-slate-700 leading-relaxed">
              {localizedLockDialog.message}
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveLockFeature(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                {copy.closeLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target =
                    localizedLockDialog.subscribeUrl === '/subscribe'
                      ? undefined
                      : localizedLockDialog.targetPlan;
                  setActiveLockFeature(null);
                  onOpenSubscribe(target);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
              >
                {localizedLockDialog.ctaLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer: 22 Countries */}
      <footer className="bg-white border-t border-slate-200 py-12">
        <div className="max-w-7xl mx-auto px-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <span>{copy.footerTitle}</span>
            </div>
            <button
              type="button"
              onClick={onToggleLang}
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              {copy.footerToggleLang}
            </button>
          </div>

          <div className="text-xs text-slate-600 leading-loose">
            <span className="font-semibold text-slate-800">
              {copy.footerGlobalNote}
            </span>
            {ARAB_COUNTRIES.map((c, idx) => (
              <span key={c.code}>
                {c.flag} {getLocalizedCountryName(c, lang)}
                {idx < ARAB_COUNTRIES.length - 1 ? ' · ' : ''}
              </span>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-3">
            <span>© {new Date().getFullYear()} {copy.footerRights}</span>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigateLegal?.('privacy')}
                className="hover:text-slate-900 font-semibold"
              >
                {copy.footerPrivacy}
              </button>
              <button
                type="button"
                onClick={() => onNavigateLegal?.('terms')}
                className="hover:text-slate-900 font-semibold"
              >
                {copy.footerTerms}
              </button>
              <button
                type="button"
                onClick={() => onNavigateLegal?.('refund')}
                className="hover:text-slate-900 font-semibold"
              >
                {copy.footerRefund}
              </button>
            </div>
            <span>{copy.footerRealData}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

