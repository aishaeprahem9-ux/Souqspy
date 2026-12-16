import {
  CANONICAL_EGP_PRICES,
  computeUsdPriceFromEgp,
  type CurrencyCode,
  type PlanId,
} from './pricing';
import type { PaymentMethodDoc } from '../types';
import { parseTimestampMs } from './userPersistence';

export const OWNER_WHATSAPP_LOCAL = '01286616845';
export const OWNER_WHATSAPP_INTL = '201286616845';

export const OWNER_CANCEL_FRAUD_NOTE = 'تم الإلغاء من المالك - شك في نصب';
export const RECEIPT_APPROVED_MSG = 'تم تفعيل باقتك بنجاح';
export const RECEIPT_REJECTED_MSG =
  'الاسكرين مش واضح أو المبلغ مختلف، ارفع اسكرين أوضح أو كلم خدمة العملاء';
export const DUPLICATE_RECEIPT_MSG =
  'هذا الاسكرين مستخدم من قبل، ممنوع استخدام نفس اسكرين الدفع مرتين';

export const RECEIPT_FRAUD_SUSPECTED_MSG =
  'الاسكرين مرفوضة لعدم التأكد 100% من صحتها — ابعت اسكرين أوضح غير مقصوصة أو فيديو للتأكد من التحويل';

export interface ReceiptAIExtraction {
  is_clear_receipt: boolean;
  sender_name?: string | null;
  extracted_amount: number | null;
  extracted_currency: string | null;
  extracted_datetime_iso: string | null;
  is_recent_transfer: boolean;
  extracted_method: string | null;
  extracted_destination: string | null;
  extracted_network: string | null;
  transaction_reference: string | null;
  is_cropped?: boolean;
  is_pixelated_or_blurry?: boolean;
  has_editing_signs?: boolean;
  suspicion_percent?: number;
  authenticity_confidence?: number;
  analysis_summary_ar: string;
}

export interface ReceiptVerificationOutcome {
  approved: boolean;
  userMessage: string;
  reason: string;
  grantedPlan?: PlanId;
  downgradedFromSelected?: boolean;
  matchedAmount?: number;
  matchedCurrency?: CurrencyCode;
  checks: {
    clearReceipt: boolean;
    amountMatches: boolean;
    timeIsRecent: boolean;
    methodMatches: boolean;
  };
  transferTimeDisplay: string;
}

function normalizeAlnum(value: string | null | undefined): string {
  if (!value) return '';
  // Convert Arabic-Indic digits to ASCII digits first, then keep lowercase alnum
  const normalizedDigits = value
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  return normalizedDigits.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '');
}

function normalizeDigitsOnly(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[^0-9]/g, '');
}

function detectExtractedCurrencyFamily(raw: string | null | undefined): 'EGP' | 'USD' | 'OTHER' | 'UNKNOWN' {
  if (!raw || !raw.trim()) return 'UNKNOWN';
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.includes('$')) return 'USD';
  const norm = normalizeAlnum(trimmed);
  if (!norm) return 'UNKNOWN';
  if (
    ['usd', 'usdt', 'usdc', 'dollar', 'dollars', 'دولار', 'دولارامريكي', 'امريكي'].some((t) =>
      norm.includes(t)
    )
  ) {
    return 'USD';
  }
  if (
    ['egp', 'le', 'eg', 'جم', 'جنيه', 'جنيهمصري', 'مصري', 'ج'].some(
      (t) => norm === t || norm.includes(t)
    )
  ) {
    return 'EGP';
  }
  return 'OTHER';
}

function matchesMethodFamily(extractedMethod: string, selectedMethodName: string): boolean {
  const ext = normalizeAlnum(extractedMethod);
  const sel = normalizeAlnum(selectedMethodName);
  if (!ext || !sel) return false;
  if (ext.includes(sel) || sel.includes(ext)) return true;

  const aliases: Array<string[]> = [
    ['vodafone', 'vodafonecash', 'فودافون', 'فودافونكاش', 'vf', 'vfcash'],
    ['instapay', 'انستاباي', 'انستا', 'ipa'],
    ['usdt', 'tether', 'trc20', 'bep20', 'bsc', 'tron', 'بينانس', 'تيثر'],
    ['mada', 'مدى', 'مدي'],
    ['stcpay', 'stc', 'اسستيسي', 'اسكيسيباي'],
    ['orange', 'اورانج', 'اورنج'],
    ['etisalat', 'اتصالات'],
    ['fawry', 'فوري'],
    ['bank', 'بنك', 'تحويلبنكي', 'iban'],
  ];

  for (const group of aliases) {
    const extInGroup = group.some((token) => ext.includes(token));
    const selInGroup = group.some((token) => sel.includes(token));
    if (extInGroup && selInGroup) return true;
  }

  return false;
}

export function evaluateReceiptVerification(params: {
  extraction: ReceiptAIExtraction;
  selectedPlan?: PlanId;
  ownerUsdRate?: number | null;
  expectedAmount: number;
  expectedCurrency: CurrencyCode;
  expectedAmountEgp?: number | null;
  expectedAmountUsd?: number | null;
  selectedMethod: Pick<PaymentMethodDoc, 'name' | 'wallet_number' | 'network'>;
  nowMs?: number;
  maxAgeHours?: number;
}): ReceiptVerificationOutcome {
  const {
    extraction,
    selectedPlan,
    ownerUsdRate,
    expectedAmount,
    expectedCurrency,
    expectedAmountEgp,
    expectedAmountUsd,
    selectedMethod,
    nowMs = Date.now(),
    maxAgeHours = 48,
  } = params;

  const clearReceipt = Boolean(extraction.is_clear_receipt);

  // Check 1: Amount MUST match expected plan price in EGP OR owner-rate USD (currency-aware so 50 EGP never spoof $50)
  const egpTarget =
    typeof expectedAmountEgp === 'number' && Number.isFinite(expectedAmountEgp) && expectedAmountEgp > 0
      ? expectedAmountEgp
      : expectedCurrency === 'EGP'
        ? expectedAmount
        : null;

  const usdTarget =
    typeof expectedAmountUsd === 'number' && Number.isFinite(expectedAmountUsd) && expectedAmountUsd > 0
      ? expectedAmountUsd
      : expectedCurrency === 'USD'
        ? expectedAmount
        : null;

  const extractedAmt = extraction.extracted_amount;
  const extractedCurrencyFamily = detectExtractedCurrencyFamily(extraction.extracted_currency);

  const matchAmountTargets = (
    targetEgp: number | null,
    targetUsd: number | null,
    fallbackAmt: number | null
  ): { matched: boolean; amount?: number; currency?: CurrencyCode } => {
    if (typeof extractedAmt !== 'number' || !Number.isFinite(extractedAmt) || extractedAmt <= 0) {
      return { matched: false };
    }
    const matchesEgp = targetEgp !== null && Math.abs(extractedAmt - targetEgp) <= 0.01;
    const matchesUsd = targetUsd !== null && Math.abs(extractedAmt - targetUsd) <= 0.05;
    const matchesFallback =
      targetEgp === null &&
      targetUsd === null &&
      fallbackAmt !== null &&
      Math.abs(extractedAmt - fallbackAmt) <= 0.01;

    if (extractedCurrencyFamily === 'EGP') {
      return matchesEgp ? { matched: true, amount: targetEgp ?? expectedAmount, currency: 'EGP' } : { matched: false };
    }
    if (extractedCurrencyFamily === 'USD') {
      return matchesUsd ? { matched: true, amount: targetUsd ?? expectedAmount, currency: 'USD' } : { matched: false };
    }
    if (extractedCurrencyFamily === 'UNKNOWN') {
      if (matchesEgp) return { matched: true, amount: targetEgp ?? expectedAmount, currency: 'EGP' };
      if (matchesUsd) return { matched: true, amount: targetUsd ?? expectedAmount, currency: 'USD' };
      if (matchesFallback && fallbackAmt !== null) {
        return { matched: true, amount: fallbackAmt, currency: expectedCurrency };
      }
      return { matched: false };
    }
    if (matchesFallback && fallbackAmt !== null) {
      return { matched: true, amount: fallbackAmt, currency: expectedCurrency };
    }
    return { matched: false };
  };

  let amountMatches = false;
  let matchedAmount: number | undefined;
  let matchedCurrency: CurrencyCode | undefined;
  let grantedPlan: PlanId | undefined = selectedPlan;
  let downgradedFromSelected = false;

  const primaryMatch = matchAmountTargets(egpTarget, usdTarget, expectedAmount);
  if (primaryMatch.matched) {
    amountMatches = true;
    matchedAmount = primaryMatch.amount;
    matchedCurrency = primaryMatch.currency;
  } else if (selectedPlan === 'PRO' || selectedPlan === 'AGENCY') {
    // Strict safety: if user picked PRO/AGENCY but paid a lower canonical tier amount (e.g., 900 or 2500),
    // grant ONLY the lower paid tier and NEVER the unpaid higher tier.
    const lowerCandidates: PlanId[] = selectedPlan === 'AGENCY' ? ['PRO', 'STARTER'] : ['STARTER'];
    for (const candidatePlan of lowerCandidates) {
      const candidateEgp = CANONICAL_EGP_PRICES[candidatePlan];
      const candidateUsd = computeUsdPriceFromEgp(candidateEgp, ownerUsdRate);
      const lowerMatch = matchAmountTargets(candidateEgp, candidateUsd, null);
      if (lowerMatch.matched) {
        amountMatches = true;
        matchedAmount = lowerMatch.amount;
        matchedCurrency = lowerMatch.currency;
        grantedPlan = candidatePlan;
        downgradedFromSelected = true;
        break;
      }
    }
  }

  // Check 2: Transfer timestamp must be recent (not old/reused or far in future)
  let timeIsRecent = Boolean(extraction.is_recent_transfer);
  let transferTimeDisplay = extraction.extracted_datetime_iso?.trim() || 'غير محدد';

  if (extraction.extracted_datetime_iso) {
    const parsedMs = Date.parse(extraction.extracted_datetime_iso);
    if (!Number.isNaN(parsedMs)) {
      const ageMs = nowMs - parsedMs;
      const maxAgeMs = maxAgeHours * 60 * 60 * 1000;
      const maxFutureSkewMs = 2 * 60 * 60 * 1000;
      if (ageMs > maxAgeMs || ageMs < -maxFutureSkewMs) {
        timeIsRecent = false;
      }
      transferTimeDisplay = new Date(parsedMs).toISOString();
    }
  }

  // Check 3: Transfer method / recipient number/wallet / USDT network matches chosen method
  const extractedMethodNorm = normalizeAlnum(extraction.extracted_method);
  const extractedDestNorm = normalizeAlnum(extraction.extracted_destination);
  const extractedDestDigits = normalizeDigitsOnly(extraction.extracted_destination);
  const expectedWalletNorm = normalizeAlnum(selectedMethod.wallet_number);
  const expectedWalletDigits = normalizeDigitsOnly(selectedMethod.wallet_number);

  const methodNameMatches = matchesMethodFamily(
    extraction.extracted_method || '',
    selectedMethod.name || ''
  );

  let walletMatches = true;
  if (expectedWalletNorm.length >= 4) {
    if (extractedDestDigits.length >= 6 && expectedWalletDigits.length >= 6) {
      // Match full digits or last 6+ digits (covers masked accounts like ****123456)
      walletMatches =
        extractedDestDigits.includes(expectedWalletDigits) ||
        expectedWalletDigits.includes(extractedDestDigits) ||
        extractedDestDigits.slice(-6) === expectedWalletDigits.slice(-6);
    } else if (extractedDestNorm.length >= 4) {
      walletMatches =
        extractedDestNorm.includes(expectedWalletNorm) ||
        expectedWalletNorm.includes(extractedDestNorm);
    } else {
      // Destination was not readable at all when a target wallet/number is configured
      walletMatches = false;
    }
  }

  let networkMatches = true;
  const expectedNetworkNorm = normalizeAlnum(selectedMethod.network);
  if (expectedNetworkNorm.length >= 3 && extraction.extracted_network) {
    const extNetNorm = normalizeAlnum(extraction.extracted_network);
    networkMatches =
      extNetNorm.includes(expectedNetworkNorm) ||
      expectedNetworkNorm.includes(extNetNorm);
  }

  // Also allow strong wallet match + method presence if wallet is unique & method wasn't blank
  const methodMatches =
    (methodNameMatches || (expectedWalletNorm.length >= 6 && walletMatches && extractedMethodNorm.length > 0)) &&
    walletMatches &&
    networkMatches;

  const isCropped = Boolean(extraction.is_cropped);
  const isPixelated = Boolean(extraction.is_pixelated_or_blurry);
  const hasEditingSigns = Boolean(extraction.has_editing_signs);
  const suspicionTooHigh =
    typeof extraction.suspicion_percent === 'number' &&
    Number.isFinite(extraction.suspicion_percent) &&
    extraction.suspicion_percent >= 1;
  const confidenceNotPerfect =
    typeof extraction.authenticity_confidence === 'number' &&
    Number.isFinite(extraction.authenticity_confidence) &&
    extraction.authenticity_confidence < 100;
  const forensicPassed =
    !isCropped && !isPixelated && !hasEditingSigns && !suspicionTooHigh && !confidenceNotPerfect;

  const approved = clearReceipt && amountMatches && timeIsRecent && methodMatches && forensicPassed;

  let reason = downgradedFromSelected && selectedPlan && grantedPlan
    ? `downgraded_${selectedPlan}_to_${grantedPlan}`
    : 'approved';
  if (!clearReceipt) {
    reason = 'receipt_unclear';
  } else if (hasEditingSigns) {
    reason = 'editing_signs_detected';
  } else if (isCropped) {
    reason = 'receipt_cropped';
  } else if (isPixelated) {
    reason = 'receipt_pixelated_or_blurry';
  } else if (suspicionTooHigh) {
    reason = `suspicion_threshold_exceeded:${extraction.suspicion_percent}%`;
  } else if (confidenceNotPerfect) {
    reason = `confidence_below_100:${extraction.authenticity_confidence}%`;
  } else if (!amountMatches) {
    reason = `amount_mismatch:${extraction.extracted_amount ?? 'null'}(${extraction.extracted_currency ?? '?'})!=${egpTarget ?? expectedAmount}EGP${usdTarget ? `/${usdTarget}USD` : ''}`;
  } else if (!timeIsRecent) {
    reason = 'transfer_time_not_recent';
  } else if (!methodMatches) {
    reason = !walletMatches
      ? 'destination_wallet_mismatch'
      : !networkMatches
        ? 'network_mismatch'
        : 'payment_method_mismatch';
  }

  const approvedMessage =
    downgradedFromSelected && grantedPlan
      ? grantedPlan === 'STARTER'
        ? 'تم التحقق من تحويل باقة STARTER وتفعيل مميزات باقة البداية فقط'
        : 'تم التحقق من تحويل باقة PRO وتفعيل مميزات الباقة الاحترافية فقط'
      : RECEIPT_APPROVED_MSG;

  const rejectedMessage = !forensicPassed ? RECEIPT_FRAUD_SUSPECTED_MSG : RECEIPT_REJECTED_MSG;

  return {
    approved,
    userMessage: approved ? approvedMessage : rejectedMessage,
    reason,
    ...(approved && grantedPlan ? { grantedPlan, downgradedFromSelected } : {}),
    matchedAmount,
    matchedCurrency,
    checks: {
      clearReceipt,
      amountMatches,
      timeIsRecent,
      methodMatches,
    },
    transferTimeDisplay,
  };
}

export function buildOwnerActivationAlertMessage(params: {
  screenshotUrl: string;
  userName: string;
  userId: string;
  plan: PlanId;
  amount: number;
  currency: CurrencyCode;
  methodName: string;
  transferTime: string;
}): string {
  return [
    'تفعيل باقة تلقائي في SouqSpy:',
    `- الاسم: ${params.userName}`,
    `- رقم العضوية: ${params.userId || 'SOUQ-NEW'}`,
    `- الباقة: ${params.plan}`,
    `- المبلغ: ${params.amount} ${params.currency}`,
    `- وسيلة الدفع: ${params.methodName}`,
    `- وقت التحويل: ${params.transferTime}`,
    `- اسكرين التحويل: ${params.screenshotUrl}`,
  ].join('\n');
}

export function buildOwnerActivationWhatsappUrl(params: {
  screenshotUrl: string;
  userName: string;
  userId: string;
  plan: PlanId;
  amount: number;
  currency: CurrencyCode;
  methodName: string;
  transferTime: string;
}): string {
  const msg = buildOwnerActivationAlertMessage(params);
  return `https://wa.me/${OWNER_WHATSAPP_INTL}?text=${encodeURIComponent(msg)}`;
}

export function buildOwnerCancelPatch(nowValue: unknown): {
  plan: 'NONE';
  expires_at: null;
  ai_credits: 0;
  ai_unlimited: false;
  suspended: true;
  note: string;
  updated_at: unknown;
} {
  return {
    plan: 'NONE',
    expires_at: null,
    ai_credits: 0,
    ai_unlimited: false,
    suspended: true,
    note: OWNER_CANCEL_FRAUD_NOTE,
    updated_at: nowValue,
  };
}

export const RECEIPT_RETENTION_DAYS = 30;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function getReceiptRetentionStatus(params: {
  uploadedAt: unknown;
  createdAt?: unknown;
  nowMs?: number;
}): {
  canDelete: boolean;
  daysElapsed: number;
  remainingDays: number;
  uploadedAtIso: string;
} {
  const { uploadedAt, createdAt, nowMs = Date.now() } = params;
  const tsMs = parseTimestampMs(uploadedAt) ?? parseTimestampMs(createdAt);
  if (tsMs === null) {
    return {
      canDelete: false,
      daysElapsed: 0,
      remainingDays: RECEIPT_RETENTION_DAYS,
      uploadedAtIso: '',
    };
  }
  const diffMs = Math.max(0, nowMs - tsMs);
  const daysElapsed = Math.floor(diffMs / ONE_DAY_MS);
  const remainingDays = Math.max(0, RECEIPT_RETENTION_DAYS - daysElapsed);
  return {
    canDelete: daysElapsed >= RECEIPT_RETENTION_DAYS,
    daysElapsed,
    remainingDays,
    uploadedAtIso: new Date(tsMs).toISOString(),
  };
}

