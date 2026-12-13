import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PLANS } from './pricing.ts';
import {
  OWNER_CANCEL_FRAUD_NOTE,
  OWNER_WHATSAPP_INTL,
  RECEIPT_APPROVED_MSG,
  RECEIPT_REJECTED_MSG,
  buildOwnerActivationWhatsappUrl,
  buildOwnerCancelPatch,
  evaluateReceiptVerification,
} from './paymentVerification.ts';
import {
  BOT_ESCALATED_REPLY,
  generateSupportBotReply,
  shouldEscalateMessage,
} from './supportBot.ts';

test('supportBot answers FAQ topics dynamically using owner payment methods', () => {
  const methods = [
    {
      id: 'm1',
      name: 'فودافون كاش',
      wallet_number: '01099988877',
      network: '',
      instructions: 'حول المبلغ كامل ثم ارفع الاسكرين',
      active: true,
    },
    {
      id: 'm2',
      name: 'وسيلة متوقفة',
      wallet_number: '01100000000',
      network: '',
      instructions: 'معطلة',
      active: false,
    },
  ];

  const pricingRes = generateSupportBotReply({
    message: 'الأسعار',
    lang: 'ar',
    currency: 'EGP',
    plans: DEFAULT_PLANS,
    paymentMethods: methods,
  });
  assert.equal(pricingRes.escalateToOwner, false);
  assert.match(pricingRes.reply, /900 EGP/);
  assert.match(pricingRes.reply, /2,500 EGP/);
  assert.match(pricingRes.reply, /6,500 EGP/);
  assert.match(pricingRes.reply, /100 رصيد AI/);
  assert.match(pricingRes.reply, /300 رصيد AI/);
  assert.match(pricingRes.reply, /1000 رصيد AI/);

  const plansRes = generateSupportBotReply({
    message: 'الباقات',
    lang: 'ar',
    currency: 'EGP',
    plans: DEFAULT_PLANS,
    paymentMethods: methods,
  });
  assert.equal(plansRes.escalateToOwner, false);
  assert.match(plansRes.reply, /100 كريديت/);
  assert.match(plansRes.reply, /300 كريديت/);
  assert.match(plansRes.reply, /1,000 كريديت/);

  const methodRes = generateSupportBotReply({
    message: 'طريقة الدفع',
    lang: 'ar',
    currency: 'EGP',
    plans: DEFAULT_PLANS,
    paymentMethods: methods,
  });
  assert.equal(methodRes.escalateToOwner, false);
  assert.match(methodRes.reply, /فودافون كاش/);
  assert.match(methodRes.reply, /01099988877/);
  assert.doesNotMatch(methodRes.reply, /وسيلة متوقفة/);

  const findRes = generateSupportBotReply({
    message: 'إزاي ألاقي إعلان',
    lang: 'ar',
    currency: 'EGP',
    plans: DEFAULT_PLANS,
    paymentMethods: methods,
  });
  assert.equal(findRes.escalateToOwner, false);
  assert.match(findRes.reply, /بحث باللهجة/);

  const compareRes = generateSupportBotReply({
    message: 'إزاي أقارن إعلاني',
    lang: 'ar',
    currency: 'EGP',
    plans: DEFAULT_PLANS,
    paymentMethods: methods,
  });
  assert.equal(compareRes.escalateToOwner, false);
  assert.match(compareRes.reply, /متتبع تغيّر الأسعار الحقيقي/);
});

test('supportBot immediately escalates all required keywords to owner WhatsApp 01286616845', () => {
  const keywords = ['دفع', 'فلوس', 'مشكلة', 'شكوى', 'نصب', 'التحويل موصلش', 'عاجل'];
  for (const kw of keywords) {
    assert.equal(shouldEscalateMessage(kw), true, `Expected keyword "${kw}" to escalate`);

    const res = generateSupportBotReply({
      message: `عندي ${kw}`,
      lang: 'ar',
      currency: 'EGP',
      plans: DEFAULT_PLANS,
      paymentMethods: [],
      userName: 'أحمد محمود',
      userId: 'SOUQ-1007',
      userPlan: 'PRO',
      nowIso: '2026-12-08T10:00:00.000Z',
    });

    assert.equal(res.escalateToOwner, true);
    assert.equal(res.reply, BOT_ESCALATED_REPLY);
    assert.ok(res.whatsappUrl?.startsWith(`https://wa.me/${OWNER_WHATSAPP_INTL}?text=`));
    const decoded = decodeURIComponent(res.whatsappUrl!.split('?text=')[1]);
    assert.match(decoded, /أحمد محمود/);
    assert.match(decoded, /SOUQ-1007/);
    assert.match(decoded, /PRO/);
    assert.match(decoded, /2026-12-08T10:00:00\.000Z/);
  }
});

test('evaluateReceiptVerification approves only when all 3 criteria pass', () => {
  const nowMs = Date.parse('2026-12-08T12:00:00.000Z');

  const okRes = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 2500,
      extracted_currency: 'EGP',
      extracted_datetime_iso: '2026-12-08T11:30:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'Vodafone Cash',
      extracted_destination: '01099988877',
      extracted_network: null,
      transaction_reference: 'VF-998877',
      analysis_summary_ar: 'تحويل فودافون كاش واضح بمبلغ 2500 جنيه',
    },
    expectedAmount: 2500,
    expectedCurrency: 'EGP',
    expectedAmountEgp: 2500,
    expectedAmountUsd: 50,
    selectedMethod: {
      name: 'فودافون كاش',
      wallet_number: '01099988877',
      network: '',
    },
    nowMs,
  });

  assert.equal(okRes.approved, true);
  assert.equal(okRes.matchedCurrency, 'EGP');
  assert.equal(okRes.matchedAmount, 2500);
  assert.equal(okRes.userMessage, RECEIPT_APPROVED_MSG);

  // Dual-currency: USD transfer matching owner usd_rate (2500 / 50 = 50 USD) approves cleanly
  const usdOkRes = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 50,
      extracted_currency: 'USDT',
      extracted_datetime_iso: '2026-12-08T11:45:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'USDT TRC20',
      extracted_destination: 'TRightWalletAddress999999',
      extracted_network: 'TRC20',
      transaction_reference: 'TX-USD-50',
      analysis_summary_ar: 'تحويل USDT بقيمة 50 دولار',
    },
    expectedAmount: 2500,
    expectedCurrency: 'EGP',
    expectedAmountEgp: 2500,
    expectedAmountUsd: 50,
    selectedMethod: {
      name: 'USDT TRC20',
      wallet_number: 'TRightWalletAddress999999',
      network: 'TRC20',
    },
    nowMs,
  });
  assert.equal(usdOkRes.approved, true);
  assert.equal(usdOkRes.matchedCurrency, 'USD');
  assert.equal(usdOkRes.matchedAmount, 50);

  // Security: 50 EGP must NEVER spoof $50 USD
  const egpSpoofUsd = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 50,
      extracted_currency: 'EGP',
      extracted_datetime_iso: '2026-12-08T11:45:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'Vodafone Cash',
      extracted_destination: '01099988877',
      extracted_network: null,
      transaction_reference: 'VF-SPOOF-50',
      analysis_summary_ar: '50 جنيه مصري فقط',
    },
    expectedAmount: 2500,
    expectedCurrency: 'EGP',
    expectedAmountEgp: 2500,
    expectedAmountUsd: 50,
    selectedMethod: { name: 'فودافون كاش', wallet_number: '01099988877' },
    nowMs,
  });
  assert.equal(egpSpoofUsd.approved, false);

  // Wrong amount rejected
  const wrongAmount = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 1500,
      extracted_currency: 'EGP',
      extracted_datetime_iso: '2026-12-08T11:30:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'Vodafone Cash',
      extracted_destination: '01099988877',
      extracted_network: null,
      transaction_reference: 'VF-1122',
      analysis_summary_ar: 'مبلغ ناقص',
    },
    expectedAmount: 2500,
    expectedCurrency: 'EGP',
    selectedMethod: { name: 'فودافون كاش', wallet_number: '01099988877' },
    nowMs,
  });
  assert.equal(wrongAmount.approved, false);
  assert.equal(wrongAmount.userMessage, RECEIPT_REJECTED_MSG);

  // Old timestamp (> 48h) rejected
  const oldReceipt = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 2500,
      extracted_currency: 'EGP',
      extracted_datetime_iso: '2026-12-01T11:30:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'Vodafone Cash',
      extracted_destination: '01099988877',
      extracted_network: null,
      transaction_reference: 'VF-OLD',
      analysis_summary_ar: 'إيصال قديم',
    },
    expectedAmount: 2500,
    expectedCurrency: 'EGP',
    selectedMethod: { name: 'فودافون كاش', wallet_number: '01099988877' },
    nowMs,
  });
  assert.equal(oldReceipt.approved, false);

  // Wrong destination wallet rejected
  const wrongWallet = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 50,
      extracted_currency: 'USD',
      extracted_datetime_iso: '2026-12-08T11:45:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'USDT',
      extracted_destination: 'TXYZwrongwalletaddress123',
      extracted_network: 'TRC20',
      transaction_reference: 'TX-BAD',
      analysis_summary_ar: 'محفظة مختلفة',
    },
    expectedAmount: 50,
    expectedCurrency: 'USD',
    selectedMethod: {
      name: 'USDT TRC20',
      wallet_number: 'TRightWalletAddress999999',
      network: 'TRC20',
    },
    nowMs,
  });
  assert.equal(wrongWallet.approved, false);

  // Selected PRO (2500) but paid STARTER (900 EGP) -> grants STARTER only, never PRO
  const paidStarterOnPro = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 900,
      extracted_currency: 'EGP',
      extracted_datetime_iso: '2026-12-08T11:35:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'Vodafone Cash',
      extracted_destination: '01099988877',
      extracted_network: null,
      transaction_reference: 'VF-900-DOWN',
      analysis_summary_ar: 'تحويل 900 جنيه',
    },
    selectedPlan: 'PRO',
    ownerUsdRate: 50,
    expectedAmount: 2500,
    expectedCurrency: 'EGP',
    expectedAmountEgp: 2500,
    expectedAmountUsd: 50,
    selectedMethod: { name: 'فودافون كاش', wallet_number: '01099988877' },
    nowMs,
  });
  assert.equal(paidStarterOnPro.approved, true);
  assert.equal(paidStarterOnPro.grantedPlan, 'STARTER');
  assert.equal(paidStarterOnPro.downgradedFromSelected, true);

  // Selected AGENCY (6500) but paid PRO (2500 EGP) -> grants PRO only, never AGENCY
  const paidProOnAgency = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 2500,
      extracted_currency: 'EGP',
      extracted_datetime_iso: '2026-12-08T11:35:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'Vodafone Cash',
      extracted_destination: '01099988877',
      extracted_network: null,
      transaction_reference: 'VF-2500-DOWN',
      analysis_summary_ar: 'تحويل 2500 جنيه',
    },
    selectedPlan: 'AGENCY',
    ownerUsdRate: 50,
    expectedAmount: 6500,
    expectedCurrency: 'EGP',
    expectedAmountEgp: 6500,
    expectedAmountUsd: 130,
    selectedMethod: { name: 'فودافون كاش', wallet_number: '01099988877' },
    nowMs,
  });
  assert.equal(paidProOnAgency.approved, true);
  assert.equal(paidProOnAgency.grantedPlan, 'PRO');
  assert.equal(paidProOnAgency.downgradedFromSelected, true);

  // Selected STARTER (900) must NOT accept mismatched amount 1500
  const mismatchedOnStarter = evaluateReceiptVerification({
    extraction: {
      is_clear_receipt: true,
      extracted_amount: 1500,
      extracted_currency: 'EGP',
      extracted_datetime_iso: '2026-12-08T11:35:00.000Z',
      is_recent_transfer: true,
      extracted_method: 'Vodafone Cash',
      extracted_destination: '01099988877',
      extracted_network: null,
      transaction_reference: 'VF-1500-ERR',
      analysis_summary_ar: 'مبلغ مختلف',
    },
    selectedPlan: 'STARTER',
    ownerUsdRate: 50,
    expectedAmount: 900,
    expectedCurrency: 'EGP',
    expectedAmountEgp: 900,
    expectedAmountUsd: 18,
    selectedMethod: { name: 'فودافون كاش', wallet_number: '01099988877' },
    nowMs,
  });
  assert.equal(mismatchedOnStarter.approved, false);
});

test('owner cancellation patch zeros credits, closes plan, suspends user, and sets exact fraud note', () => {
  const patch = buildOwnerCancelPatch('SERVER_TS');
  assert.equal(patch.plan, 'NONE');
  assert.equal(patch.expires_at, null);
  assert.equal(patch.ai_credits, 0);
  assert.equal(patch.ai_unlimited, false);
  assert.equal(patch.suspended, true);
  assert.equal(patch.note, OWNER_CANCEL_FRAUD_NOTE);

  const waUrl = buildOwnerActivationWhatsappUrl({
    screenshotUrl: 'https://res.cloudinary.com/demo/image/upload/souqspy/payments/rec1.jpg',
    userName: 'عمرو علي',
    userId: 'SOUQ-1012',
    plan: 'PRO',
    amount: 2500,
    currency: 'EGP',
    methodName: 'انستاباي',
    transferTime: '2026-12-08T11:50:00.000Z',
  });
  assert.ok(waUrl.startsWith(`https://wa.me/${OWNER_WHATSAPP_INTL}?text=`));
  const decoded = decodeURIComponent(waUrl.split('?text=')[1]);
  assert.match(decoded, /SOUQ-1012/);
  assert.match(decoded, /عمرو علي/);
  assert.match(decoded, /2500 EGP/);
  assert.match(decoded, /rec1\.jpg/);
});

test('getReceiptRetentionStatus enforces 30-day minimum before owner screenshot deletion', async () => {
  const { getReceiptRetentionStatus } = await import('./paymentVerification.ts');
  const nowMs = Date.parse('2026-12-08T12:00:00.000Z');
  const dayMs = 24 * 60 * 60 * 1000;

  const tenDaysAgo = getReceiptRetentionStatus({
    uploadedAt: nowMs - 10 * dayMs,
    nowMs,
  });
  assert.equal(tenDaysAgo.canDelete, false);
  assert.equal(tenDaysAgo.daysElapsed, 10);
  assert.equal(tenDaysAgo.remainingDays, 20);

  const thirtyDaysAgo = getReceiptRetentionStatus({
    uploadedAt: { toMillis: () => nowMs - 30 * dayMs },
    nowMs,
  });
  assert.equal(thirtyDaysAgo.canDelete, true);
  assert.equal(thirtyDaysAgo.daysElapsed, 30);
  assert.equal(thirtyDaysAgo.remainingDays, 0);
});
