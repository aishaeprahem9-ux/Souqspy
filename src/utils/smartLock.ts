import {
  getAllowedTabsForPlan,
  type PlanId,
  type StrictDashboardTabId,
} from './pricing';

export type FeatureId =
  | 'search'
  | 'saturation'
  | 'cod-profit'
  | 'favorites'
  | 'price-tracker'
  | 'ai-studio'
  | 'trend-predictor'
  | 'alerts'
  | 'influencers-suppliers'
  | 'white-label'
  | 'team-accounts'
  | 'arabic-pdf'
  | 'multi-store';

export interface FeatureCatalogItem {
  id: FeatureId;
  dashboardTabId: StrictDashboardTabId;
  relatedTabs: StrictDashboardTabId[];
  tier: PlanId;
  nameAr: string;
  nameEn: string;
  expandDescAr: string;
  expandDescEn: string;
}

export const FEATURE_CATALOG: readonly FeatureCatalogItem[] = [
  // STARTER (5)
  {
    id: 'search',
    dashboardTabId: 'search',
    relatedTabs: ['search'],
    tier: 'STARTER',
    nameAr: 'بحث إعلانات عالمي في 195+ دولة حول العالم',
    nameEn: 'Global Ad Search Across 195+ Countries',
    expandDescAr:
      'بتدور بيها في مكتبة الإعلانات العلنية لفيسبوك وانستجرام وتيك توك في أكثر من 195 دولة حول العالم وتعرف مين بيبيع المنتج دلوقتي.',
    expandDescEn:
      'Search live public ad libraries across 195+ countries worldwide to see who is actively selling each product right now.',
  },
  {
    id: 'saturation',
    dashboardTabId: 'saturation',
    relatedTabs: ['saturation'],
    tier: 'STARTER',
    nameAr: 'خريطة التشبع (أخضر / أصفر / أحمر)',
    nameEn: 'Saturation Map (Green / Yellow / Red)',
    expandDescAr:
      'بتوريك المنتج ده مشبع ولا لسه جديد، أخضر يعني فرصة، أصفر يعني زحمة متوسطة، وأحمر يعني ناس كتير بتبيعه.',
    expandDescEn:
      'Shows whether a product is untapped or crowded: green means opportunity, yellow means medium, and red means saturated.',
  },
  {
    id: 'cod-profit',
    dashboardTabId: 'cod-profit',
    relatedTabs: ['cod-profit'],
    tier: 'STARTER',
    nameAr: 'حاسبة ربح COD الدقيقة لكل دولة',
    nameEn: 'Accurate COD Profit Calculator per Country',
    expandDescAr:
      'بتحسبلك صافي ربحك الحقيقي من كل أوردر دفع عند الاستلام بعد سعر البضاعة والشحن وتكلفة الإعلان ونسبة المرتجع.',
    expandDescEn:
      'Calculates true COD net profit per order after product cost, shipping, ad spend, and delivery return rates.',
  },
  {
    id: 'favorites',
    dashboardTabId: 'favorites',
    relatedTabs: ['favorites'],
    tier: 'STARTER',
    nameAr: 'المفضلة ومجموعات الإعلانات',
    nameEn: 'Favorites & Ad Collections',
    expandDescAr:
      'بتحفظ بيها الإعلانات والمنتجات اللي عجبتك جوه مجموعات منظمة حسب النيتش أو الدولة عشان ترجعلها بسرعة.',
    expandDescEn:
      'Save ads you want to track into organized collections by niche or country so you can revisit them anytime.',
  },
  {
    id: 'price-tracker',
    dashboardTabId: 'price-tracker',
    relatedTabs: ['price-tracker'],
    tier: 'STARTER',
    nameAr: 'متتبع تغيّر الأسعار الحقيقي',
    nameEn: 'Real Price Tracker',
    expandDescAr:
      'بيتابعلك أسعار المنافسين على إعلاناتهم الحقيقية وينبهك لو أي معلن غيّر أو نزل سعر البيع بتاعه.',
    expandDescEn:
      'Monitors real pricing on competitor ads and highlights whenever an advertiser raises or drops their offer price.',
  },

  // PRO (4)
  {
    id: 'ai-studio',
    dashboardTabId: 'ai-studio',
    relatedTabs: ['ai-studio'],
    tier: 'PRO',
    nameAr: 'استوديو الإعلانات (سكربتات 15/30/60 ثانية)',
    nameEn: 'AI Ad Studio (15s/30s/60s Scripts)',
    expandDescAr:
      'بيكتبلك سكربت فيديو إعلاني كامل 15 أو 30 أو 60 ثانية باللهجة اللي تختارها عشان تصور وتطلق إعلانك بسرعة.',
    expandDescEn:
      'Writes complete 15s, 30s, and 60s ad video scripts tailored to your target Arabic dialect ready for filming.',
  },
  {
    id: 'trend-predictor',
    dashboardTabId: 'trend-predictor',
    relatedTabs: ['trend-predictor'],
    tier: 'PRO',
    nameAr: 'توقع التريند (مؤشر الانفجار خلال 14 يوم)',
    nameEn: 'Trend Predictor (14-Day Breakout Score)',
    expandDescAr:
      'توقع بالذكاء الاصطناعي مبني على بيانات الإعلانات الحقيقية يوريك هل المنتج ممكن يزيد الطلب عليه خلال 14 يوم.',
    expandDescEn:
      'AI forecast built on real ad signals estimating whether product demand is likely to rise over the next 14 days.',
  },
  {
    id: 'alerts',
    dashboardTabId: 'alerts',
    relatedTabs: ['alerts'],
    tier: 'PRO',
    nameAr: 'تنبيهات واتساب ومراقبة 20 منافس',
    nameEn: 'WhatsApp Alerts & Track 20 Competitors',
    expandDescAr:
      'بتراقب حتى 20 متجر ومنافس في وقت واحد وتستقبل تنبيهات على واتساب أول ما ينزلوا إعلانات جديدة.',
    expandDescEn:
      'Watch up to 20 competitor advertisers and get WhatsApp alerts whenever they launch new campaigns.',
  },
  {
    id: 'influencers-suppliers',
    dashboardTabId: 'influencers',
    relatedTabs: ['influencers', 'suppliers'],
    tier: 'PRO',
    nameAr: 'جاسوس المعلنين والمنافسين ومكتشف الموردين',
    nameEn: 'Advertiser & Competitor Spy & Supplier Finder',
    expandDescAr:
      'بيطلعلك المعلنين والمؤثرين اللي شغالين على نفس المنتج حالياً مع اقتراحات لموردين بالذكاء الاصطناعي.',
    expandDescEn:
      'Surfaces creators and advertisers promoting the same product along with AI-assisted supplier suggestions.',
  },

  // AGENCY (4)
  {
    id: 'white-label',
    dashboardTabId: 'white-label',
    relatedTabs: ['white-label'],
    tier: 'AGENCY',
    nameAr: 'وضع White Label باسم وكالتك',
    nameEn: 'White Label Agency Mode',
    expandDescAr:
      'بيخليك تعرض المنصة والتقارير باسم وكالتك التجاري بدل اسم سوق سباي لما تشتغل مع عملائك.',
    expandDescEn:
      'Rebrands the workspace and exported client deliverables under your agency name instead of SouqSpy.',
  },
  {
    id: 'team-accounts',
    dashboardTabId: 'team-accounts',
    relatedTabs: ['team-accounts'],
    tier: 'AGENCY',
    nameAr: '10 حسابات فرعية للفريق',
    nameEn: '10 Team Sub-Accounts',
    expandDescAr:
      'تقدر تفتح لحد 10 حسابات فرعية للميديا بايرز وفريق البحث عندك يشتغلوا معاك تحت نفس باقة الوكالة.',
    expandDescEn:
      'Add up to 10 sub-accounts for your media buyers and research staff under one agency subscription.',
  },
  {
    id: 'arabic-pdf',
    dashboardTabId: 'arabic-pdf',
    relatedTabs: ['arabic-pdf'],
    tier: 'AGENCY',
    nameAr: 'تقارير PDF احترافية باللغة العربية',
    nameEn: 'Professional Arabic PDF Reports',
    expandDescAr:
      'بيجهزلك تقرير PDF عربي منظم فيه تحليل المنتجات والمنافسين باسم وكالتك جاهز تبعته لعميلك.',
    expandDescEn:
      'Exports formatted Arabic PDF client reports containing product and competitor findings under your brand.',
  },
  {
    id: 'multi-store',
    dashboardTabId: 'multi-store',
    relatedTabs: ['multi-store'],
    tier: 'AGENCY',
    nameAr: 'إدارة المتاجر المتعددة',
    nameEn: 'Multi-Store Manager',
    expandDescAr:
      'تربط وتتابع متاجر عملائك المتعددة على سلة وزد وشوبيفاي ومنافسين كل متجر من لوحة تحكم واحدة.',
    expandDescEn:
      'Organize multiple Salla, Zid, and Shopify client stores and track their market niches from one view.',
  },
] as const;

const PLAN_RANK: Record<'NONE' | PlanId, number> = {
  NONE: 0,
  STARTER: 1,
  PRO: 2,
  AGENCY: 3,
};

export interface FeatureAccessContext {
  effectivePlan: 'NONE' | PlanId;
  isPaidActive: boolean;
  isAdmin: boolean;
  isSuspended?: boolean;
  unlockedFeatures?: readonly string[];
  lockedFeatures?: readonly string[];
}

export function isFeatureUnlockedForUser(
  feature: Pick<FeatureCatalogItem, 'id' | 'dashboardTabId' | 'relatedTabs' | 'tier'>,
  ctx: FeatureAccessContext
): boolean {
  if (ctx.isAdmin) return true;
  if (ctx.isSuspended) return false;

  const locked = new Set(ctx.lockedFeatures || []);
  if (
    locked.has(feature.id) ||
    locked.has(feature.dashboardTabId) ||
    feature.relatedTabs.some((tab) => locked.has(tab))
  ) {
    return false;
  }

  const unlocked = new Set(ctx.unlockedFeatures || []);
  if (
    unlocked.has(feature.id) ||
    unlocked.has(feature.dashboardTabId) ||
    feature.relatedTabs.some((tab) => unlocked.has(tab))
  ) {
    return true;
  }

  if (!ctx.isPaidActive || ctx.effectivePlan === 'NONE') {
    return false;
  }

  return PLAN_RANK[ctx.effectivePlan] >= PLAN_RANK[feature.tier];
}

export function getEffectiveAllowedTabs(ctx: FeatureAccessContext): StrictDashboardTabId[] {
  if (ctx.isAdmin) {
    return getAllowedTabsForPlan('AGENCY', true);
  }
  if (ctx.isSuspended) {
    return [];
  }

  const allowed = new Set<StrictDashboardTabId>(
    ctx.isPaidActive ? getAllowedTabsForPlan(ctx.effectivePlan, false) : []
  );

  const unlocked = ctx.unlockedFeatures || [];
  for (const item of FEATURE_CATALOG) {
    const explicitlyUnlocked =
      unlocked.includes(item.id) ||
      unlocked.includes(item.dashboardTabId) ||
      item.relatedTabs.some((tab) => unlocked.includes(tab));
    if (explicitlyUnlocked) {
      for (const tab of item.relatedTabs) {
        allowed.add(tab);
      }
    }
  }

  const locked = ctx.lockedFeatures || [];
  for (const item of FEATURE_CATALOG) {
    const explicitlyLocked =
      locked.includes(item.id) ||
      locked.includes(item.dashboardTabId) ||
      item.relatedTabs.some((tab) => locked.includes(tab));
    if (explicitlyLocked) {
      for (const tab of item.relatedTabs) {
        allowed.delete(tab);
      }
    }
  }

  for (const rawId of unlocked) {
    if (!locked.includes(rawId)) {
      const validTab = FEATURE_CATALOG.flatMap((f) => f.relatedTabs).find((t) => t === rawId);
      if (validTab) allowed.add(validTab);
    }
  }
  for (const rawId of locked) {
    allowed.delete(rawId as StrictDashboardTabId);
  }

  const masterOrder = getAllowedTabsForPlan('AGENCY', true);
  return masterOrder.filter((tab) => allowed.has(tab));
}

export interface SmartLockAlertResult {
  unlocked: boolean;
  dashboardTabId: StrictDashboardTabId;
  targetPlan: PlanId;
  subscribeUrl: string;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  ctaLabelAr: string;
  ctaLabelEn: string;
}

export function getFeatureLockAlert(
  feature: FeatureCatalogItem,
  ctx: FeatureAccessContext
): SmartLockAlertResult {
  if (isFeatureUnlockedForUser(feature, ctx)) {
    return {
      unlocked: true,
      dashboardTabId: feature.dashboardTabId,
      targetPlan: feature.tier,
      subscribeUrl: `/subscribe?plan=${feature.tier}`,
      titleAr: feature.nameAr,
      titleEn: feature.nameEn,
      messageAr: '',
      messageEn: '',
      ctaLabelAr: '',
      ctaLabelEn: '',
    };
  }

  if (ctx.isSuspended) {
    return {
      unlocked: false,
      dashboardTabId: feature.dashboardTabId,
      targetPlan: feature.tier,
      subscribeUrl: `/subscribe?plan=${feature.tier}`,
      titleAr: feature.nameAr,
      titleEn: feature.nameEn,
      messageAr: 'حسابك موقوف حالياً، تواصل مع الإدارة أو شوف الباقات',
      messageEn: 'Your account is currently suspended. Contact support or view plans.',
      ctaLabelAr: 'شوف الأسعار',
      ctaLabelEn: 'View Pricing',
    };
  }

  const activeTier = ctx.isPaidActive ? ctx.effectivePlan : 'NONE';

  // Active STARTER clicking PRO feature
  if (activeTier === 'STARTER' && feature.tier === 'PRO') {
    return {
      unlocked: false,
      dashboardTabId: feature.dashboardTabId,
      targetPlan: 'PRO',
      subscribeUrl: '/subscribe?plan=PRO',
      titleAr: feature.nameAr,
      titleEn: feature.nameEn,
      messageAr: 'انت في باقة البداية، اعمل ترقية لـ PRO عشان تفتح الميزة دي',
      messageEn: 'You are on the Starter plan. Upgrade to PRO to unlock this feature.',
      ctaLabelAr: 'اشترك في PRO',
      ctaLabelEn: 'Upgrade to PRO',
    };
  }

  // Active STARTER or PRO clicking AGENCY feature
  if ((activeTier === 'STARTER' || activeTier === 'PRO') && feature.tier === 'AGENCY') {
    return {
      unlocked: false,
      dashboardTabId: feature.dashboardTabId,
      targetPlan: 'AGENCY',
      subscribeUrl: '/subscribe?plan=AGENCY',
      titleAr: feature.nameAr,
      titleEn: feature.nameEn,
      messageAr: 'اعمل ترقية لـ AGENCY عشان تفتح الميزة دي',
      messageEn: 'Upgrade to AGENCY to unlock this feature.',
      ctaLabelAr: 'اشترك في AGENCY',
      ctaLabelEn: 'Upgrade to AGENCY',
    };
  }

  // Visitor / unsubscribed (NONE) clicking STARTER feature
  if (feature.tier === 'STARTER') {
    return {
      unlocked: false,
      dashboardTabId: feature.dashboardTabId,
      targetPlan: 'STARTER',
      subscribeUrl: '/subscribe',
      titleAr: feature.nameAr,
      titleEn: feature.nameEn,
      messageAr: 'عشان تفتح الميزة دي، اشترك في أي باقة من التلات باقات',
      messageEn: 'Subscribe to any of the three plans to unlock this feature.',
      ctaLabelAr: 'شوف الأسعار',
      ctaLabelEn: 'View Pricing',
    };
  }

  // Visitor / unsubscribed (NONE) clicking PRO feature
  if (feature.tier === 'PRO') {
    return {
      unlocked: false,
      dashboardTabId: feature.dashboardTabId,
      targetPlan: 'PRO',
      subscribeUrl: '/subscribe?plan=PRO',
      titleAr: feature.nameAr,
      titleEn: feature.nameEn,
      messageAr: 'الميزة دي في باقة الاحترافية PRO - 2,500، اشترك فيها عشان تفتحها',
      messageEn: 'This feature is in PRO (2,500 EGP). Subscribe to PRO to unlock it.',
      ctaLabelAr: 'اشترك في PRO',
      ctaLabelEn: 'Subscribe to PRO',
    };
  }

  // Visitor / unsubscribed (NONE) clicking AGENCY feature
  return {
    unlocked: false,
    dashboardTabId: feature.dashboardTabId,
    targetPlan: 'AGENCY',
    subscribeUrl: '/subscribe?plan=AGENCY',
    titleAr: feature.nameAr,
    titleEn: feature.nameEn,
    messageAr: 'الميزة دي في باقة الوكالات AGENCY - 6,500، اشترك فيها عشان تفتحها',
    messageEn: 'This feature is in AGENCY (6,500 EGP). Subscribe to AGENCY to unlock it.',
    ctaLabelAr: 'اشترك في AGENCY',
    ctaLabelEn: 'Subscribe to AGENCY',
  };
}
