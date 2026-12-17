import { formatCurrencyPrice, type CurrencyCode, type PlanRecord } from './pricing';
import { OWNER_WHATSAPP_INTL } from './paymentVerification';
import type { Language, PaymentMethodDoc } from '../types';

export const BOT_ESCALATED_REPLY = 'تم تحويل شكوتك للمالك، وهيرد عليك بسرعة';

export const ESCALATION_TRIGGER_KEYWORDS = [
  'دفع',
  'فلوس',
  'مشكلة',
  'مشكله',
  'شكوى',
  'شكوي',
  'نصب',
  'التحويل موصلش',
  'موصلش',
  'عاجل',
] as const;

export interface SupportChatReply {
  reply: string;
  escalateToOwner: boolean;
  whatsappUrl?: string;
  whatsappMessage?: string;
}

const INFO_PAYMENT_METHOD_PATTERNS = [
  'طريقة الدفع',
  'طرق الدفع',
  'وسائل الدفع',
  'وسيلة الدفع',
  'payment method',
  'payment methods',
  'how to pay',
];

const NON_INFO_ESCALATION_KEYWORDS = [
  'فلوس',
  'مشكلة',
  'مشكله',
  'شكوى',
  'شكوي',
  'نصب',
  'التحويل موصلش',
  'موصلش',
  'عاجل',
];

export function shouldEscalateMessage(rawMessage: string): boolean {
  const normalized = rawMessage.trim().toLowerCase();
  if (!normalized) return false;

  if (NON_INFO_ESCALATION_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return true;
  }

  if (normalized.includes('دفع')) {
    const isPurePaymentMethodQuestion =
      INFO_PAYMENT_METHOD_PATTERNS.some((p) => normalized.includes(p)) &&
      normalized.length <= 40;
    return !isPurePaymentMethodQuestion;
  }

  return false;
}

export function buildOwnerComplaintMessage(params: {
  userName: string;
  userId: string;
  plan: string;
  complaintText: string;
  timeIso: string;
}): string {
  return [
    'تنبيه شكوى عميل - SouqSpy:',
    `- اسم العميل: ${params.userName}`,
    `- رقم العضوية: ${params.userId}`,
    `- الباقة: ${params.plan}`,
    `- نص الشكوى: ${params.complaintText}`,
    `- الوقت: ${params.timeIso}`,
  ].join('\n');
}

export function buildOwnerComplaintWhatsappUrl(params: {
  userName: string;
  userId: string;
  plan: string;
  complaintText: string;
  timeIso: string;
}): string {
  const text = buildOwnerComplaintMessage(params);
  return `https://wa.me/${OWNER_WHATSAPP_INTL}?text=${encodeURIComponent(text)}`;
}

export function generateSupportBotReply(params: {
  message: string;
  lang: Language;
  currency: CurrencyCode;
  plans: PlanRecord[];
  paymentMethods: PaymentMethodDoc[];
  userName?: string;
  userId?: string;
  userPlan?: string;
  nowIso?: string;
}): SupportChatReply {
  const {
    message,
    lang,
    currency,
    plans,
    paymentMethods,
    userName = 'زائر الموقع',
    userId = 'غير مسجل بعد',
    userPlan = 'NONE',
    nowIso = new Date().toISOString(),
  } = params;

  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();

  // 1. Strict instant escalation for urgent/complaint/payment-issue keywords
  if (shouldEscalateMessage(trimmed)) {
    const whatsappMessage = buildOwnerComplaintMessage({
      userName,
      userId,
      plan: userPlan,
      complaintText: trimmed,
      timeIso: nowIso,
    });
    const whatsappUrl = `https://wa.me/${OWNER_WHATSAPP_INTL}?text=${encodeURIComponent(whatsappMessage)}`;
    return {
      reply: BOT_ESCALATED_REPLY,
      escalateToOwner: true,
      whatsappUrl,
      whatsappMessage,
    };
  }

  const enabledPlans = plans.filter((p) => p.enabled);
  const activeMethods = paymentMethods.filter((m) => m.active);

  // 2. Payment methods question (reads dynamically from owner's Firestore payment_methods)
  if (INFO_PAYMENT_METHOD_PATTERNS.some((p) => lower.includes(p)) || lower.includes('دفع')) {
    if (activeMethods.length === 0) {
      return {
        escalateToOwner: false,
        reply:
          lang === 'ar'
            ? 'وسائل الدفع يتم ضبطها حالياً من لوحة تحكم المالك. عند ظهور الوسائل في صفحة الاشتراك، اختر الوسيلة المناسبة وارفع اسكرين التحويل للمراجعة والتفعيل الفوري بالذكاء الاصطناعي.'
            : 'Payment methods are managed from the owner panel. Once listed on the checkout page, transfer and upload your receipt for automatic AI verification.',
      };
    }

    const lines = activeMethods.map((m) => {
      const net = m.network ? ` (${m.network})` : '';
      const wallet = m.wallet_number ? ` — ${m.wallet_number}` : '';
      const instr = m.instructions ? ` | ${m.instructions}` : '';
      return `• ${m.name}${net}${wallet}${instr}`;
    });

    return {
      escalateToOwner: false,
      reply:
        lang === 'ar'
          ? `وسائل الدفع المتاحة حالياً:\n${lines.join('\n')}\n\nبعد التحويل بنفس سعر الباقة، ارفع اسكرين التحويل من صفحة الاشتراك ليتم التحقق وتفعيل الباقة فوراً.`
          : `Active payment methods:\n${lines.join('\n')}\n\nAfter transferring the exact plan price, upload your receipt screenshot on the subscription page for instant AI verification.`,
    };
  }

  // 3. Pricing question
  if (
    lower.includes('اسعار') ||
    lower.includes('الأسعار') ||
    lower.includes('سعر') ||
    lower.includes('بكام') ||
    lower.includes('price')
  ) {
    const priceLines = enabledPlans.map((p) => {
      const val = p.prices[currency] ?? p.prices.EGP;
      const usdVal = p.prices.USD > 0 ? ` / $${p.prices.USD} USD` : '';
      return `• ${p.id} (${p.name_ar}): ${p.prices.EGP.toLocaleString('en-US')} EGP${usdVal} (${p.ai_credits} رصيد AI)${currency !== 'EGP' && currency !== 'USD' ? ` — ${formatCurrencyPrice(val, currency)}` : ''}`;
    });
    return {
      escalateToOwner: false,
      reply:
        lang === 'ar'
          ? `أسعار الباقات:\n${priceLines.join('\n')}`
          : `Current plan prices:\n${priceLines.join('\n')}`,
    };
  }

  // 4. Plans & features question
  if (
    lower.includes('باقات') ||
    lower.includes('باقة') ||
    lower.includes('مميزات') ||
    lower.includes('plan')
  ) {
    return {
      escalateToOwner: false,
      reply:
        lang === 'ar'
          ? 'تتوفر 3 باقات مدفوعة فقط بدون باقة مجانية:\n• STARTER (900 EGP - 100 كريديت): بحث إعلانات حقيقي في 195+ دولة (ادفع فقط على قد ما تشوف: 1 كريديت = 50 إعلان، مثلاً 25 إعلان = 0.5 كريديت والبحث من الكاش مجاني)، خريطة التشبع، حاسبة الأرباح العالمية، المفضلة ومجموعات الإعلانات، متتبع تغيّر الأسعار.\n• PRO (2,500 EGP - 300 كريديت وبحوث يومية غير محدودة): كل مميزات البداية + استوديو الإعلانات + توقع التريند + تنبيهات واتساب وإيميل وتيليجرام ومراقبة 20 منافس + جاسوس المعلنين والمنافسين ومكتشف الموردين.\n• AGENCY (6,500 EGP - 1,000 كريديت وبحوث يومية غير محدودة): كل مميزات PRO + وضع White Label + 10 حسابات فرعية للفريق + تقارير PDF + إدارة المتاجر المتعددة.\n\nالخصم التناسبي العادل: الكاش = 0.00 كريديت | 1 كريديت = 50 إعلان (الحد الأدنى 0.02 كريديت للبحث مثلاً 25 إعلان = 0.50 و 5 إعلانات = 0.10 و إعلان واحد = 0.02).'
          : 'SouqSpy offers 3 paid plans: STARTER (900 EGP / 100 AI credits, cache free), PRO (2,500 EGP / 300 AI credits, unlimited daily searches), and AGENCY (6,500 EGP / 1,000 AI credits, unlimited daily searches + White Label & 10 team seats). Fair deduction: Cache/0 ads = 0, Unlimited ads: every 50 ads = 1 credit, Heavy AI tools = 2 credits.',
    };
  }

  // 5. How to compare / inspect ads
  if (
    lower.includes('أقارن') ||
    lower.includes('اقارن') ||
    lower.includes('مقارن') ||
    lower.includes('إعلاني') ||
    lower.includes('اعلاني') ||
    lower.includes('compare')
  ) {
    return {
      escalateToOwner: false,
      reply:
        lang === 'ar'
          ? 'لمقارنة الأسعار والإعلانات في سوقك:\n1. استخدم تبويب "بحث إعلانات حقيقي في 22 دولة عربية" واستعرض إعلانات المنافسين.\n2. تابع تغيرات الأسعار في تبويب "متتبع تغيّر الأسعار الحقيقي" أو أنشئ سكريبت أقوى من "استوديو الإعلانات" (PRO).'
          : 'To compare ads in your market, search real ads across 22 Arab countries, monitor prices in Real Price Tracker, or generate stronger scripts in AI Ad Studio (PRO).',
    };
  }

  // 6. How to find an ad
  if (
    lower.includes('ألاقي') ||
    lower.includes('الاقي') ||
    lower.includes('ابحث') ||
    lower.includes('إعلان') ||
    lower.includes('اعلان') ||
    lower.includes('find ad')
  ) {
    return {
      escalateToOwner: false,
      reply:
        lang === 'ar'
          ? 'لإيجاد إعلان بسهولة:\n1. افتح تبويب "1. بحث باللهجة" من لوحة التحكم.\n2. اختر الدولة من 22 دولة عربية واكتب اسم المنتج بلهجتك (مثلاً: مكواة أو ليسور).\n3. هيظهرلك الإعلانات الحقيقية مع خريطة التشبع (أخضر فرصة / أصفر زحمة / أحمر مشبع).'
          : 'To find ads: open Tab "1. Dialect Search", select any of the 22 Arab countries, and type the product name in your dialect to see real ads and market saturation.',
    };
  }

  // 7. Default helpful guide listing available topics
  return {
    escalateToOwner: false,
    reply:
      lang === 'ar'
        ? 'أهلاً بك في خدمة عملاء SouqSpy! أقدر أساعدك في:\n• الأسعار\n• الباقات\n• طريقة الدفع\n• إزاي ألاقي إعلان\n• إزاي أقارن إعلاني\n\nولو عندك أي استفسار عاجل أو مشكلة في التحويل اكتبها هنا وهتتحول فوراً للمالك.'
        : 'Welcome to SouqSpy Support! Ask about pricing, plans, payment methods, finding ads, or comparing your ad. Any urgent or payment issue is escalated straight to the owner.',
  };
}
