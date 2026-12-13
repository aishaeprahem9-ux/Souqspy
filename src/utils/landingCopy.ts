import type { Language } from '../types';
import type { PlanId } from './pricing';

export type CoreLandingLang = 'ar' | 'en' | 'fr' | 'es' | 'pt' | 'tr';

export interface LandingCopy {
  brand: string;
  heroTopTag: string;
  heroEyebrow: string;
  heroTitle: string;
  heroDesc: string;
  heroBullets: string[];
  heroGlobalBadge: string;
  heroLiveBadge: string;
  ctaExplore: string;
  ctaSubscribe: string;
  statCountriesNum: string;
  statCountriesLabel: string;
  statAdsTitle: string;
  statAdsDesc: string;
  statLangsNum: string;
  statLangsLabel: string;
  statToolsLabel: string;
  featuresTitle: string;
  featuresSubtitle: string;
  openTool: string;
  tryFeature: string;
  explainFeature: string;
  aboutTitle: string;
  aboutLead: string;
  aboutSub: string;
  aboutBullets: string[];
  howTitle: string;
  howSteps: Array<{ num: string; title: string; desc: string }>;
  audienceTitle: string;
  audience: Array<{ title: string; desc: string }>;
  pricingTitle: string;
  pricingSubtitle: string;
  promoPlaceholder: string;
  promoApply: string;
  promoInvalid: string;
  promoApplied: (pct: number, code: string) => string;
  perMonth: string;
  mostPopular: string;
  planNames: Record<PlanId, string>;
  subscribeToPlan: (planLabel: string) => string;
  paymentMethodsTitle: string;
  faqTitle: string;
  faqItems: Array<{ q: string; a: string }>;
  closeLabel: string;
  footerTitle: string;
  footerGlobalNote: string;
  footerRights: string;
  footerRealData: string;
  testPersistence: string;
  creditsBadge: (credits: number) => string;
}

const COPY_BY_LANG: Record<CoreLandingLang, LandingCopy> = {
  ar: {
    brand: 'سوق سباي',
    heroTopTag: 'منصة ذكاء إعلانات المنافسين العالمية',
    heroEyebrow: 'للميديا باير وأصحاب التجارة الإلكترونية',
    heroTitle: 'اكتشف الفرص التجارية قبل منافسيك.',
    heroDesc:
      'سوق سباي يحلل إعلانات المنافسين الحقيقية في أكثر من 195 دولة حول العالم، ويكشف لك المنتجات الرابحة، الأسعار، تشبّع السوق، وربحك الصافي قبل ما تصرف جنيه واحد.',
    heroBullets: [
      'حلل إعلانات أي منافس من مكتبة الإعلانات الحقيقية مع الدليل',
      'إعلانات غير محدودة · كل 50 إعلان = 1 كريديت فقط',
      'احسب ربح COD والدفع المسبق لأي دولة في العالم',
    ],
    heroGlobalBadge: 'منصة عالمية — أكثر من 195 دولة',
    heroLiveBadge: 'إعلانات حقيقية من Apify فقط بدون أي بيانات وهمية',
    ctaExplore: 'استكشف الـ 13 أداة',
    ctaSubscribe: 'اشترك الآن',
    statCountriesNum: '195+',
    statCountriesLabel: 'دولة مدعومة حول العالم',
    statAdsTitle: 'بلا حدود',
    statAdsDesc: 'كل 50 إعلان = 1 كريديت · الكاش مجاني تماماً',
    statLangsNum: '22',
    statLangsLabel: 'لغة عالمية ولهجة محلية',
    statToolsLabel: 'أداة ذكية عبر 3 باقات',
    featuresTitle: 'كل أدوات سوق سباي الـ 13 في مكان واحد',
    featuresSubtitle:
      'تصفح جميع أدوات المنصة الـ 13، واضغط على «شرح الميزة» تحت أي أداة لمعرفة تفاصيلها، أو افتحها مباشرة.',
    openTool: 'فتح الأداة الآن',
    tryFeature: 'افتح الميزة / اشترك',
    explainFeature: 'شرح الميزة',
    aboutTitle: 'ما هو سوق سباي؟',
    aboutLead: 'سوق سباي منصة استخبارات سوقية للتجار والميديا باير في مصر والعالم.',
    aboutSub: 'بدل التخمين وحرق الميزانية الإعلانية، سوق سباي يكشف لك:',
    aboutBullets: [
      'المنتجات التي تحقق مبيعات فعلية في سوقك الآن',
      'المنافسين الحقيقيين، أسعارهم، وروابط إعلاناتهم الأصلية',
      'درجة تشبّع السوق في أي دولة أو عدة دول معاً',
      'صافي الربح لكل أوردر بعد الشحن والمرتجع ورسوم الدفع',
      'موردين عالميين (AliExpress / Alibaba / CJ / Zendrop)',
      'توقعات الترند للـ 14 يوماً القادمة في بلدك المستهدف',
    ],
    howTitle: 'كيف يعمل سوق سباي؟ 3 خطوات فقط',
    howSteps: [
      {
        num: '01',
        title: 'ابحث عن أي منتج أو منافس',
        desc: 'اكتب اسم المنتج بأي لغة واختر أي دولة من 195+ دولة مع فلترة ذكية تمنع النتائج غير المرتبطة.',
      },
      {
        num: '02',
        title: 'شاهد الإعلانات الحقيقية',
        desc: 'تصفح دفعات غير محدودة (50 إعلان = 1 كريديت) مع نسبة التطابق ورابط الإعلان الأصلي.',
      },
      {
        num: '03',
        title: 'احسب ربحك وأطلق حملتك',
        desc: 'قارن الأسعار، اعرف المورد ومدة الشحن، واحسب ربحك الصافي قبل ما تشتري بضاعة.',
      },
    ],
    audienceTitle: 'لمن صُمم سوق سباي؟',
    audience: [
      {
        title: 'تجار الدفع عند الاستلام (COD)',
        desc: 'اعرف هامش ربحك الحقيقي بعد نسب المرتجع وتكاليف الشحن لكل دولة عربية وعالمية.',
      },
      {
        title: 'أصحاب متاجر سلة وزد وشوبيفاي',
        desc: 'راقب أسعار المنافسين واكتشف المنتجات الصاعدة قبل تشبّع السوق.',
      },
      {
        title: 'الميديا باير ووكالات التسويق',
        desc: 'اجمع بيانات حقيقية لعملائك وصدّر تقارير PDF احترافية بلغة العميل.',
      },
      {
        title: 'البائعون الجدد والمبتدئون',
        desc: 'ابدأ بمنتج مطلوب ومدعوم ببيانات فعلية بدل الاعتماد على التخمين.',
      },
    ],
    pricingTitle: 'الباقات والأسعار',
    pricingSubtitle:
      'اختر باقتك واضغط اشترك الآن — يتم التفعيل فوراً بعد التحويل ورفع إيصال الدفع.',
    promoPlaceholder: 'كود الخصم',
    promoApply: 'تطبيق',
    promoInvalid: 'كود غير صالح',
    promoApplied: (pct, code) => `تم تفعيل خصم ${pct}% بالكود ${code}`,
    perMonth: '/ شهر',
    mostPopular: 'الأكثر شيوعاً',
    planNames: {
      STARTER: 'البداية',
      PRO: 'الاحترافية',
      AGENCY: 'الوكالات',
    },
    subscribeToPlan: (planLabel) => `اشترك في ${planLabel}`,
    paymentMethodsTitle: 'وسائل الدفع المتاحة (محدّثة من المالك):',
    faqTitle: 'الأسئلة الشائعة',
    faqItems: [
      {
        q: 'هل الإعلانات في سوق سباي حقيقية؟',
        a: 'نعم 100%. جميع الإعلانات تُجلب مباشرة من مكتبة الإعلانات العلنية عبر Apify مع رابط الإعلان الأصلي للتحقق، ولا توجد أي بيانات وهمية.',
      },
      {
        q: 'كيف يعمل نظام الكريديت الجديد؟',
        a: 'التسعير شفاف وبلا حد أقصى للإعلانات: كل 50 إعلان يتم عرضهم = 1 كريديت فقط. وإذا كانت النتائج من الكاش فهي مجانية (0 كريديت).',
      },
      {
        q: 'هل يوجد حد أقصى لعدد الإعلانات في البحث أو خريطة التشبّع؟',
        a: 'لا يوجد حد أقصى. يمكنك تحميل المزيد من الإعلانات على دفعات متتالية (50 إعلان في كل دفعة) طالما لديك رصيد كريديت.',
      },
      {
        q: 'ما الدول المدعومة في المنصة؟',
        a: 'جميع الأدوات تعمل في أكثر من 195 دولة حول العالم (أمريكا، أوروبا، آسيا، أمريكا اللاتينية، أفريقيا، وأوقيانوسيا) مع وضع الـ 22 دولة عربية في أعلى القائمة.',
      },
      {
        q: 'كيف يتم حساب ربح الدول التي لا تدعم الدفع عند الاستلام (COD)؟',
        a: 'عند اختيار دولة مثل أمريكا أو أوروبا، يعرض النظام ربح الدفع المسبق (Prepaid) بعد رسوم Stripe/PayPal والشحن تلقائياً.',
      },
      {
        q: 'كيف تتم مقارنة المنافسين؟',
        a: 'تعتمد المقارنة حصرياً على إعلانات Apify الحقيقية المسجلة للمنافس مع عرض مصدر البيانات ورابط الإعلان الأصلي وتاريخ التحديث.',
      },
      {
        q: 'ما اللغات المدعومة في الواجهة والتقارير؟',
        a: 'تدعم المنصة 22 لغة عالمية مع تبديل فوري بين RTL وLTR واكتشاف تلقائي للغة المتصفح في أول زيارة.',
      },
      {
        q: 'كيف يتم الدفع وتفعيل الاشتراك؟',
        a: 'اضغط اشترك الآن لاختيار باقتك، حوّل عبر وسيلة الدفع المتاحة (فودافون كاش، إنستاباي، أو USDT)، وارفع إيصال التحويل للتفعيل الفوري.',
      },
    ],
    closeLabel: 'إغلاق',
    footerTitle: 'سوق سباي | SouqSpy',
    footerGlobalNote: 'منصة عالمية — أكثر من 195 دولة مدعومة (الدول العربية الـ 22 في الأعلى): ',
    footerRights: 'سوق سباي — جميع الحقوق محفوظة',
    footerRealData: 'بيانات Apify حقيقية فقط · بدون بيانات وهمية · بدون حدود للإعلانات',
    testPersistence: 'اختبار حفظ البيانات',
    creditsBadge: (credits) => `${credits} كريديت`,
  },

  en: {
    brand: 'SouqSpy',
    heroTopTag: 'Global Competitor Ad Intelligence Platform',
    heroEyebrow: 'For Media Buyers & E-Commerce Merchants',
    heroTitle: 'Discover winning market opportunities before your competitors.',
    heroDesc:
      'SouqSpy analyzes real competitor ads across 195+ countries worldwide — uncovering winning products, pricing, market saturation, and net profit before you spend a dollar.',
    heroBullets: [
      'Inspect real Apify ads with original Ad Library proof links',
      'Unlimited ads · Every 50 ads shown = 1 credit only',
      'Calculate COD & Prepaid profit margins for any country',
    ],
    heroGlobalBadge: 'Global Platform — 195+ Countries',
    heroLiveBadge: 'Real Apify ad data only — zero fake stats',
    ctaExplore: 'Explore All 13 Tools',
    ctaSubscribe: 'Subscribe Now',
    statCountriesNum: '195+',
    statCountriesLabel: 'Supported countries worldwide',
    statAdsTitle: 'Unlimited',
    statAdsDesc: '50 ads = 1 credit · Cached results are free',
    statLangsNum: '22',
    statLangsLabel: 'Languages & local dialects',
    statToolsLabel: 'Smart tools across 3 plans',
    featuresTitle: 'All 13 SouqSpy Tools in One Workspace',
    featuresSubtitle:
      'Browse all 13 platform tools, expand any card to read how it works, or click to launch.',
    openTool: 'Open Tool',
    tryFeature: 'Open Feature / Subscribe',
    explainFeature: 'How it works',
    aboutTitle: 'What is SouqSpy?',
    aboutLead: 'SouqSpy is a real-time competitive intelligence platform built for global and MENA online sellers.',
    aboutSub: 'Stop guessing and burning ad budget. SouqSpy shows you:',
    aboutBullets: [
      'Products actively driving sales in your market right now',
      'Real competitors, live prices, and verified original ad links',
      'Market saturation levels across any single or combined countries',
      'True net profit per order after shipping, returns, and fees',
      'Global suppliers (AliExpress / Alibaba / CJ / Zendrop)',
      '14-day trend forecasts tailored to your target country',
    ],
    howTitle: 'How It Works — 3 Simple Steps',
    howSteps: [
      {
        num: '01',
        title: 'Search any product or competitor',
        desc: 'Type keywords in any language across 195+ countries with strict noun-vs-verb relevance filtering.',
      },
      {
        num: '02',
        title: 'Inspect real live ads',
        desc: 'Load unlimited batches (50 ads = 1 credit) with match score badges and original Ad Library links.',
      },
      {
        num: '03',
        title: 'Calculate profit & launch',
        desc: 'Compare prices, estimate supplier shipping times, and validate margins before buying stock.',
      },
    ],
    audienceTitle: 'Who Is SouqSpy For?',
    audience: [
      {
        title: 'COD E-Commerce Sellers',
        desc: 'Know your real profit margin after return rates and shipping fees in every market.',
      },
      {
        title: 'Shopify, Salla & Zid Store Owners',
        desc: 'Track competitor pricing and enter rising niches before they saturate.',
      },
      {
        title: 'Media Buyers & Agencies',
        desc: 'Gather verified real-ad proof and export multilingual PDF client reports.',
      },
      {
        title: 'New Online Sellers',
        desc: 'Launch your first product backed by real market data instead of guesswork.',
      },
    ],
    pricingTitle: 'Plans & Pricing',
    pricingSubtitle:
      'Pick your plan and click Subscribe — instant activation upon receipt verification.',
    promoPlaceholder: 'Promo code',
    promoApply: 'Apply',
    promoInvalid: 'Invalid code',
    promoApplied: (pct, code) => `Applied ${pct}% discount (${code})`,
    perMonth: '/ month',
    mostPopular: 'Most Popular',
    planNames: {
      STARTER: 'Starter',
      PRO: 'Pro',
      AGENCY: 'Agency',
    },
    subscribeToPlan: (planLabel) => `Subscribe to ${planLabel}`,
    paymentMethodsTitle: 'Available Payment Methods:',
    faqTitle: 'Frequently Asked Questions',
    faqItems: [
      {
        q: 'Are the ads in SouqSpy real?',
        a: 'Yes, 100%. Every ad is fetched from public Ad Libraries via Apify with a direct link to verify the original ad. Zero mock data.',
      },
      {
        q: 'How does the credit system work?',
        a: 'Simple and uncapped: every 50 ads shown equals 1 credit. Cached searches cost 0 credits.',
      },
      {
        q: 'Is there any max ad limit?',
        a: 'No caps. You can load unlimited additional batches of 50 ads in Search and Saturation Map whenever you have credits.',
      },
      {
        q: 'Which countries are supported?',
        a: 'All 195+ countries worldwide across every tool, with the 22 Arab countries pinned at the top.',
      },
      {
        q: 'What about countries where COD is unavailable?',
        a: 'For markets like the US and Europe, the calculator automatically computes Prepaid profit with Stripe/PayPal fees and shipping.',
      },
      {
        q: 'How does competitor comparison work?',
        a: 'Comparisons use only real Apify ads stored for that competitor, showing freshness timestamp and original ad links.',
      },
      {
        q: 'Which languages are supported?',
        a: 'SouqSpy supports 22 global languages with instant RTL/LTR switching and automatic browser language detection.',
      },
      {
        q: 'How do payment and activation work?',
        a: 'Click Subscribe Now, transfer via any active payment method, and upload your receipt screenshot for instant verification.',
      },
    ],
    closeLabel: 'Close',
    footerTitle: 'SouqSpy',
    footerGlobalNote: 'Global Platform — 195+ Countries Supported (22 Arab Countries on top): ',
    footerRights: 'SouqSpy — All rights reserved',
    footerRealData: 'Real Apify Data Only · Zero Mock Ads · Unlimited Batches',
    testPersistence: 'Test Persistence',
    creditsBadge: (credits) => `${credits} AI Credits`,
  },

  fr: {
    brand: 'SouqSpy',
    heroTopTag: 'Plateforme mondiale d’intelligence publicitaire',
    heroEyebrow: 'Pour Media Buyers & E-Commerçants',
    heroTitle: 'Découvrez les opportunités avant vos concurrents.',
    heroDesc:
      'SouqSpy analyse les vraies publicités concurrentes dans plus de 195 pays pour révéler les produits gagnants, prix, saturation et profit net.',
    heroBullets: [
      'Analysez de vraies publicités Apify avec liens originaux',
      'Publicités illimitées · 50 publicités = 1 crédit',
      'Calculateur de profit COD et prépayé pour 195+ pays',
    ],
    heroGlobalBadge: 'Plateforme mondiale — 195+ pays',
    heroLiveBadge: 'Données Apify réelles uniquement',
    ctaExplore: 'Explorer les 13 outils',
    ctaSubscribe: 'S’abonner',
    statCountriesNum: '195+',
    statCountriesLabel: 'Pays pris en charge',
    statAdsTitle: 'Illimité',
    statAdsDesc: '50 pubs = 1 crédit · Cache gratuit',
    statLangsNum: '22',
    statLangsLabel: 'Langues disponibles',
    statToolsLabel: 'Outils répartis sur 3 offres',
    featuresTitle: 'Les 13 outils SouqSpy au même endroit',
    featuresSubtitle:
      'Parcourez les 13 outils, cliquez pour lire les détails ou lancez directement.',
    openTool: 'Ouvrir l’outil',
    tryFeature: 'Ouvrir / S’abonner',
    explainFeature: 'Explication',
    aboutTitle: 'Qu’est-ce que SouqSpy ?',
    aboutLead: 'Une plateforme d’analyse concurrentielle pour les vendeurs en ligne du monde entier.',
    aboutSub: 'Arrêtez de deviner. SouqSpy vous montre :',
    aboutBullets: [
      'Les produits qui se vendent réellement maintenant',
      'Les vrais concurrents, prix et liens publicitaires',
      'La saturation du marché dans n’importe quel pays',
      'Le profit net après livraison, retours et frais',
      'Fournisseurs mondiaux (AliExpress / Alibaba / CJ / Zendrop)',
      'Prévisions de tendances sur 14 jours',
    ],
    howTitle: 'Comment ça marche — 3 étapes',
    howSteps: [
      { num: '01', title: 'Recherchez un produit', desc: 'Tapez un mot-clé dans n’importe quelle langue sur 195+ pays.' },
      { num: '02', title: 'Voir les vraies pubs', desc: 'Chargez des lots illimités de 50 annonces avec preuves originales.' },
      { num: '03', title: 'Calculez et lancez', desc: 'Validez vos marges et délais fournisseurs avant d’acheter.' },
    ],
    audienceTitle: 'À qui s’adresse SouqSpy ?',
    audience: [
      { title: 'Vendeurs COD', desc: 'Maîtrisez vos marges réelles après retours et livraison.' },
      { title: 'Boutiques Shopify / Salla / Zid', desc: 'Surveillez les prix concurrents avant saturation.' },
      { title: 'Media Buyers & Agences', desc: 'Exportez des rapports PDF multilingues avec preuves réelles.' },
      { title: 'Débutants e-commerce', desc: 'Démarrez avec des données réelles plutôt qu’au hasard.' },
    ],
    pricingTitle: 'Tarifs et forfaits',
    pricingSubtitle: 'Choisissez votre forfait et activez-le rapidement après vérification.',
    promoPlaceholder: 'Code promo',
    promoApply: 'Appliquer',
    promoInvalid: 'Code invalide',
    promoApplied: (pct, code) => `Remise de ${pct}% appliquée (${code})`,
    perMonth: '/ mois',
    mostPopular: 'Le plus populaire',
    planNames: {
      STARTER: 'Débutant',
      PRO: 'Pro',
      AGENCY: 'Agence',
    },
    subscribeToPlan: (planLabel) => `Choisir ${planLabel}`,
    paymentMethodsTitle: 'Modes de paiement disponibles :',
    faqTitle: 'Questions fréquentes',
    faqItems: [
      { q: 'Les publicités sont-elles réelles ?', a: 'Oui, 100% issues de bibliothèques publiques via Apify avec liens directs.' },
      { q: 'Comment fonctionnent les crédits ?', a: '50 publicités affichées = 1 crédit. Les résultats en cache sont gratuits.' },
      { q: 'Y a-t-il une limite d’annonces ?', a: 'Non, vous pouvez charger des lots illimités de 50 annonces.' },
      { q: 'Quels pays sont inclus ?', a: 'Plus de 195 pays, avec les 22 pays arabes en tête.' },
      { q: 'Et si le COD n’existe pas dans un pays ?', a: 'Le calculateur affiche automatiquement le profit prépayé (Stripe/PayPal).' },
      { q: 'Comment fonctionne la comparaison ?', a: 'Uniquement sur de vraies annonces Apify avec horodatage et lien source.' },
      { q: 'Quelles langues sont supportées ?', a: '22 langues avec détection automatique du navigateur.' },
      { q: 'Comment activer mon compte ?', a: 'Cliquez sur S’abonner, payez puis importez la preuve de paiement.' },
    ],
    closeLabel: 'Fermer',
    footerTitle: 'SouqSpy',
    footerGlobalNote: 'Plateforme mondiale — 195+ pays pris en charge : ',
    footerRights: 'SouqSpy — Tous droits réservés',
    footerRealData: 'Données Apify réelles uniquement · Sans limites',
    testPersistence: 'Test Persistance',
    creditsBadge: (credits) => `${credits} Crédits IA`,
  },

  es: {
    brand: 'SouqSpy',
    heroTopTag: 'Plataforma global de inteligencia publicitaria',
    heroEyebrow: 'Para Media Buyers y E-Commerce',
    heroTitle: 'Descubre oportunidades antes que tu competencia.',
    heroDesc:
      'SouqSpy analiza anuncios reales de competidores en más de 195 países para mostrar productos ganadores, precios, saturación y ganancia neta.',
    heroBullets: [
      'Analiza anuncios reales de Apify con enlaces originales',
      'Anuncios ilimitados · 50 anuncios = 1 crédito',
      'Calculadora de ganancias COD y prepago para 195+ países',
    ],
    heroGlobalBadge: 'Plataforma global — 195+ países',
    heroLiveBadge: 'Solo datos reales de Apify',
    ctaExplore: 'Explorar 13 herramientas',
    ctaSubscribe: 'Suscribirse ahora',
    statCountriesNum: '195+',
    statCountriesLabel: 'Países compatibles',
    statAdsTitle: 'Ilimitado',
    statAdsDesc: '50 anuncios = 1 crédito · Caché gratis',
    statLangsNum: '22',
    statLangsLabel: 'Idiomas disponibles',
    statToolsLabel: 'Herramientas en 3 planes',
    featuresTitle: 'Las 13 herramientas de SouqSpy en un solo lugar',
    featuresSubtitle:
      'Explora las 13 herramientas, revisa su explicación o ábrelas directamente.',
    openTool: 'Abrir herramienta',
    tryFeature: 'Abrir / Suscribirse',
    explainFeature: 'Explicación',
    aboutTitle: '¿Qué es SouqSpy?',
    aboutLead: 'Plataforma de inteligencia competitiva para vendedores online en todo el mundo.',
    aboutSub: 'Deja de adivinar. SouqSpy te muestra:',
    aboutBullets: [
      'Productos que realmente se están vendiendo hoy',
      'Competidores reales, precios y enlaces originales',
      'Saturación del mercado en uno o varios países',
      'Ganancia neta tras envíos, devoluciones y comisiones',
      'Proveedores globales (AliExpress / Alibaba / CJ / Zendrop)',
      'Predicción de tendencias a 14 días',
    ],
    howTitle: '¿Cómo funciona? 3 pasos',
    howSteps: [
      { num: '01', title: 'Busca cualquier producto', desc: 'Escribe palabras clave en cualquier idioma en 195+ países.' },
      { num: '02', title: 'Revisa anuncios reales', desc: 'Carga lotes ilimitados de 50 anuncios con enlace original.' },
      { num: '03', title: 'Calcula y lanza', desc: 'Valida tus márgenes y tiempos de envío antes de invertir.' },
    ],
    audienceTitle: '¿Para quién es SouqSpy?',
    audience: [
      { title: 'Vendedores COD', desc: 'Calcula ganancias reales descontando devoluciones y envíos.' },
      { title: 'Tiendas Shopify / Salla / Zid', desc: 'Monitorea precios de la competencia en tiempo real.' },
      { title: 'Media Buyers y Agencias', desc: 'Exporta informes PDF multilingües con pruebas reales.' },
      { title: 'Vendedores nuevos', desc: 'Empieza con productos validados por datos reales.' },
    ],
    pricingTitle: 'Planes y precios',
    pricingSubtitle: 'Elige tu plan y actívalo rápidamente tras verificar el pago.',
    promoPlaceholder: 'Código promo',
    promoApply: 'Aplicar',
    promoInvalid: 'Código inválido',
    promoApplied: (pct, code) => `Descuento del ${pct}% aplicado (${code})`,
    perMonth: '/ mes',
    mostPopular: 'Más popular',
    planNames: {
      STARTER: 'Inicio',
      PRO: 'Pro',
      AGENCY: 'Agencia',
    },
    subscribeToPlan: (planLabel) => `Suscribirse a ${planLabel}`,
    paymentMethodsTitle: 'Métodos de pago disponibles:',
    faqTitle: 'Preguntas frecuentes',
    faqItems: [
      { q: '¿Los anuncios son reales?', a: 'Sí, 100% obtenidos de bibliotecas públicas vía Apify con enlaces de prueba.' },
      { q: '¿Cómo funcionan los créditos?', a: 'Cada 50 anuncios mostrados = 1 crédito. La caché es gratis.' },
      { q: '¿Existe algún límite de anuncios?', a: 'No, puedes cargar lotes ilimitados de 50 anuncios.' },
      { q: '¿Qué países están soportados?', a: 'Más de 195 países en todas las herramientas.' },
      { q: '¿Qué pasa si un país no tiene COD?', a: 'Mostramos automáticamente la ganancia prepago con comisiones Stripe/PayPal.' },
      { q: '¿Cómo funciona la comparación?', a: 'Solo con datos reales de Apify y enlace al anuncio original.' },
      { q: '¿Qué idiomas soporta?', a: '22 idiomas con detección automática del navegador.' },
      { q: '¿Cómo activo mi plan?', a: 'Pulsa Suscribirse, transfiere y sube tu comprobante de pago.' },
    ],
    closeLabel: 'Cerrar',
    footerTitle: 'SouqSpy',
    footerGlobalNote: 'Plataforma global — 195+ países compatibles: ',
    footerRights: 'SouqSpy — Todos los derechos reservados',
    footerRealData: 'Solo datos reales de Apify · Sin límites',
    testPersistence: 'Probar Persistencia',
    creditsBadge: (credits) => `${credits} Créditos IA`,
  },

  pt: {
    brand: 'SouqSpy',
    heroTopTag: 'Plataforma global de inteligência publicitária',
    heroEyebrow: 'Para Media Buyers e E-Commerce',
    heroTitle: 'Descubra oportunidades antes dos seus concorrentes.',
    heroDesc:
      'O SouqSpy analisa anúncios reais de concorrentes em mais de 195 países para revelar produtos vencedores, preços, saturação e lucro líquido.',
    heroBullets: [
      'Analise anúncios reais da Apify com links originais',
      'Anúncios ilimitados · 50 anúncios = 1 crédito',
      'Calculadora de lucro COD e pré-pago para 195+ países',
    ],
    heroGlobalBadge: 'Plataforma global — 195+ países',
    heroLiveBadge: 'Apenas dados reais da Apify',
    ctaExplore: 'Explorar 13 ferramentas',
    ctaSubscribe: 'Assinar agora',
    statCountriesNum: '195+',
    statCountriesLabel: 'Países suportados',
    statAdsTitle: 'Ilimitado',
    statAdsDesc: '50 anúncios = 1 crédito · Cache grátis',
    statLangsNum: '22',
    statLangsLabel: 'Idiomas disponíveis',
    statToolsLabel: 'Ferramentas em 3 planos',
    featuresTitle: 'Todas as 13 ferramentas do SouqSpy em um só lugar',
    featuresSubtitle:
      'Navegue pelas 13 ferramentas, veja a explicação ou abra diretamente.',
    openTool: 'Abrir ferramenta',
    tryFeature: 'Abrir / Assinar',
    explainFeature: 'Explicação',
    aboutTitle: 'O que é o SouqSpy?',
    aboutLead: 'Plataforma de inteligência competitiva para vendedores online no mundo todo.',
    aboutSub: 'Pare de adivinhar. O SouqSpy mostra:',
    aboutBullets: [
      'Produtos que realmente estão vendendo agora',
      'Concorrentes reais, preços e links originais',
      'Saturação de mercado em um ou vários países',
      'Lucro líquido após frete, devoluções e taxas',
      'Fornecedores globais (AliExpress / Alibaba / CJ / Zendrop)',
      'Previsão de tendências para 14 dias',
    ],
    howTitle: 'Como funciona — 3 passos',
    howSteps: [
      { num: '01', title: 'Pesquise um produto', desc: 'Digite palavras-chave em qualquer idioma em 195+ países.' },
      { num: '02', title: 'Veja anúncios reais', desc: 'Carregue lotes ilimitados de 50 anúncios com link original.' },
      { num: '03', title: 'Calcule e lance', desc: 'Valide suas margens e prazos de entrega antes de investir.' },
    ],
    audienceTitle: 'Para quem é o SouqSpy?',
    audience: [
      { title: 'Vendedores COD', desc: 'Saiba sua margem real após devoluções e frete.' },
      { title: 'Lojas Shopify / Salla / Zid', desc: 'Acompanhe preços dos concorrentes antes da saturação.' },
      { title: 'Media Buyers e Agências', desc: 'Exporte relatórios PDF multilíngues com provas reais.' },
      { title: 'Iniciantes', desc: 'Comece com produtos validados por dados reais.' },
    ],
    pricingTitle: 'Planos e preços',
    pricingSubtitle: 'Escolha seu plano e ative rapidamente após confirmar o pagamento.',
    promoPlaceholder: 'Cupom',
    promoApply: 'Aplicar',
    promoInvalid: 'Cupom inválido',
    promoApplied: (pct, code) => `Desconto de ${pct}% aplicado (${code})`,
    perMonth: '/ mês',
    mostPopular: 'Mais popular',
    planNames: {
      STARTER: 'Início',
      PRO: 'Pro',
      AGENCY: 'Agência',
    },
    subscribeToPlan: (planLabel) => `Assinar ${planLabel}`,
    paymentMethodsTitle: 'Formas de pagamento disponíveis:',
    faqTitle: 'Perguntas frequentes',
    faqItems: [
      { q: 'Os anúncios são reais?', a: 'Sim, 100% vindos de bibliotecas públicas via Apify com links de prova.' },
      { q: 'Como funcionam os créditos?', a: 'Cada 50 anúncios exibidos = 1 crédito. Cache é gratuito.' },
      { q: 'Há limite de anúncios?', a: 'Não, carregue lotes ilimitados de 50 anúncios.' },
      { q: 'Quais países são suportados?', a: 'Mais de 195 países em todas as ferramentas.' },
      { q: 'E se o país não aceitar COD?', a: 'Mostramos automaticamente o lucro pré-pago com taxas Stripe/PayPal.' },
      { q: 'Como funciona a comparação?', a: 'Somente com anúncios reais da Apify e link original.' },
      { q: 'Quais idiomas são suportados?', a: '22 idiomas com detecção automática do navegador.' },
      { q: 'Como ativo minha conta?', a: 'Clique em Assinar, transfira e envie o comprovante.' },
    ],
    closeLabel: 'Fechar',
    footerTitle: 'SouqSpy',
    footerGlobalNote: 'Plataforma global — 195+ países suportados: ',
    footerRights: 'SouqSpy — Todos os direitos reservados',
    footerRealData: 'Apenas dados reais da Apify · Sem limites',
    testPersistence: 'Testar Persistência',
    creditsBadge: (credits) => `${credits} Créditos IA`,
  },

  tr: {
    brand: 'SouqSpy',
    heroTopTag: 'Küresel Rakip Reklam İstihbarat Platformu',
    heroEyebrow: 'Media Buyer ve E-Ticaret Satıcıları İçin',
    heroTitle: 'Pazar fırsatlarını rakiplerinizden önce keşfedin.',
    heroDesc:
      'SouqSpy, 195+ ülkedeki gerçek rakip reklamlarını analiz ederek kazanan ürünleri, fiyatları, pazar doygunluğunu ve net kârı ortaya çıkarır.',
    heroBullets: [
      'Gerçek Apify reklamlarını orijinal bağlantılarla inceleyin',
      'Sınırsız reklam · 50 reklam = 1 kredi',
      '195+ ülke için COD ve ön ödemeli kâr hesaplayıcı',
    ],
    heroGlobalBadge: 'Küresel Platform — 195+ Ülke',
    heroLiveBadge: 'Yalnızca gerçek Apify reklam verileri',
    ctaExplore: '13 Aracı Keşfet',
    ctaSubscribe: 'Şimdi Abone Ol',
    statCountriesNum: '195+',
    statCountriesLabel: 'Desteklenen ülke',
    statAdsTitle: 'Sınırsız',
    statAdsDesc: '50 reklam = 1 kredi · Önbellek ücretsiz',
    statLangsNum: '22',
    statLangsLabel: 'Desteklenen dil',
    statToolsLabel: '3 planda akıllı araç',
    featuresTitle: 'Tüm 13 SouqSpy Aracı Tek Yerde',
    featuresSubtitle:
      '13 aracı inceleyin, detaylarını görün veya hemen açın.',
    openTool: 'Aracı Aç',
    tryFeature: 'Aç / Abone Ol',
    explainFeature: 'Açıklama',
    aboutTitle: 'SouqSpy Nedir?',
    aboutLead: 'Dünya çapındaki çevrimiçi satıcılar için rekabet istihbaratı platformu.',
    aboutSub: 'Tahmin etmeyi bırakın. SouqSpy size şunları gösterir:',
    aboutBullets: [
      'Şu anda gerçekten satan ürünler',
      'Gerçek rakipler, fiyatlar ve orijinal reklam bağlantıları',
      'Tek veya çoklu ülkelerde pazar doygunluğu',
      'Kargo, iade ve komisyon sonrası net kâr',
      'Küresel tedarikçiler (AliExpress / Alibaba / CJ / Zendrop)',
      '14 günlük trend tahminleri',
    ],
    howTitle: 'Nasıl Çalışır? 3 Adım',
    howSteps: [
      { num: '01', title: 'Bir ürün arayın', desc: '195+ ülkede herhangi bir dilde anahtar kelime yazın.' },
      { num: '02', title: 'Gerçek reklamları görün', desc: 'Orijinal bağlantılı sınırsız 50’lik gruplar halinde yükleyin.' },
      { num: '03', title: 'Hesaplayın ve başlayın', desc: 'Stok almadan önce kâr marjını ve teslimat süresini doğrulayın.' },
    ],
    audienceTitle: 'SouqSpy Kimler İçin?',
    audience: [
      { title: 'COD Satıcıları', desc: 'İade ve kargo sonrası gerçek kâr marjınızı bilin.' },
      { title: 'Shopify / Salla / Zid Mağazaları', desc: 'Rakip fiyatlarını doygunluktan önce izleyin.' },
      { title: 'Media Buyer ve Ajanslar', desc: 'Gerçek kanıtlarla çok dilli PDF raporları oluşturun.' },
      { title: 'Yeni Satıcılar', desc: 'Tahmin yerine gerçek verilerle ilk ürününüzü seçin.' },
    ],
    pricingTitle: 'Planlar ve Fiyatlar',
    pricingSubtitle: 'Planınızı seçin ve ödeme onayı sonrası hemen aktif edin.',
    promoPlaceholder: 'İndirim kodu',
    promoApply: 'Uygula',
    promoInvalid: 'Geçersiz kod',
    promoApplied: (pct, code) => `%${pct} indirim uygulandı (${code})`,
    perMonth: '/ ay',
    mostPopular: 'En Popüler',
    planNames: {
      STARTER: 'Başlangıç',
      PRO: 'Pro',
      AGENCY: 'Ajans',
    },
    subscribeToPlan: (planLabel) => `${planLabel} Planına Abone Ol`,
    paymentMethodsTitle: 'Mevcut Ödeme Yöntemleri:',
    faqTitle: 'Sıkça Sorulan Sorular',
    faqItems: [
      { q: 'Reklamlar gerçek mi?', a: 'Evet, %100 Apify üzerinden halka açık reklam kütüphanelerinden alınır.' },
      { q: 'Kredi sistemi nasıl çalışır?', a: 'Gösterilen her 50 reklam = 1 kredi. Önbellekten sonuçlar ücretsizdir.' },
      { q: 'Reklam sınırı var mı?', a: 'Hayır, sınırsız 50’lik gruplar halinde yükleyebilirsiniz.' },
      { q: 'Hangi ülkeler destekleniyor?', a: 'Tüm araçlarda 195+ ülke desteklenmektedir.' },
      { q: 'COD olmayan ülkelerde ne olur?', a: 'Stripe/PayPal ücretleri dahil ön ödemeli kâr otomatik hesaplanır.' },
      { q: 'Rakip karşılaştırması nasıl yapılır?', a: 'Yalnızca gerçek Apify reklamları ve orijinal kaynak bağlantıları kullanılır.' },
      { q: 'Hangi diller destekleniyor?', a: 'Otomatik tarayıcı dili algılama ile 22 dil.' },
      { q: 'Abonelik nasıl aktif olur?', a: 'Abone Ol’a tıklayın, ödeme yapın ve dekontu yükleyin.' },
    ],
    closeLabel: 'Kapat',
    footerTitle: 'SouqSpy',
    footerGlobalNote: 'Küresel Platform — 195+ ülke desteklenir: ',
    footerRights: 'SouqSpy — Tüm hakları saklıdır',
    footerRealData: 'Yalnızca Gerçek Apify Verileri · Sınırsız',
    testPersistence: 'Kalıcılık Testi',
    creditsBadge: (credits) => `${credits} AI Kredi`,
  },
};

export function getLandingCopy(lang: Language): LandingCopy {
  if (lang in COPY_BY_LANG) {
    return COPY_BY_LANG[lang as CoreLandingLang];
  }
  return COPY_BY_LANG.en;
}
