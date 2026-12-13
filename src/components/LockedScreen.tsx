import React, { useEffect, useState } from 'react';
import {
  Lock,
  MessageCircle,
  Upload,
  Check,
  Clock,
  LogOut,
  Copy,
  AlertTriangle,
  Sparkles,
  Wallet,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import {
  Timestamp,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  computeFileSha256,
  syncUpstashCredits,
  uploadPaymentReceiptToCloudinary,
  verifyPaymentReceiptWithAI,
} from '../services/apiClient';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import { getArabCountry } from '../utils/arabCountries';
import { formatDisplayDate } from '../utils/userPersistence';
import {
  DUPLICATE_RECEIPT_MSG,
  OWNER_CANCEL_FRAUD_NOTE,
  RECEIPT_APPROVED_MSG,
  RECEIPT_REJECTED_MSG,
} from '../utils/paymentVerification';
import {
  CANONICAL_AI_CREDITS,
  CANONICAL_EGP_PRICES,
  buildWhatsAppSubscribeUrl,
  computeUsdPriceFromEgp,
  formatCurrencyPrice,
  formatDualPlanPrice,
  formatUsdBadgeValue,
  type CurrencyCode,
  type PlanId,
  type PlanRecord,
} from '../utils/pricing';
import type {
  AlertDoc,
  CollectionDoc,
  FavoriteDoc,
  FollowedCompetitorDoc,
  Language,
  PaymentManualDoc,
  PaymentMethodDoc,
  SubscriptionDoc,
  UserProfile,
} from '../types';

interface LockedScreenProps {
  lang: Language;
  user: UserProfile | null;
  initialPlan?: PlanId | null;
  isExpired: boolean;
  isSuspended: boolean;
  plans: PlanRecord[];
  usdRate: number | null;
  paymentMethods: PaymentMethodDoc[];
  whatsappNumber: string;
  selectedCurrency: CurrencyCode;
  onSelectCurrency: (c: CurrencyCode) => void;
  payments: PaymentManualDoc[];
  favorites: FavoriteDoc[];
  collections: CollectionDoc[];
  followedCompetitors: FollowedCompetitorDoc[];
  alerts: AlertDoc[];
  subscriptions: SubscriptionDoc[];
  onGoogleLogin?: () => void;
  authLoading?: boolean;
  onOpenPersistenceTest: () => void;
  onPlanActivated?: (message: string) => void;
  onSignOut: () => void;
  onBackToLanding: () => void;
}

export const LockedScreen: React.FC<LockedScreenProps> = ({
  lang,
  user,
  initialPlan = null,
  isExpired,
  isSuspended,
  plans,
  usdRate,
  paymentMethods,
  whatsappNumber,
  selectedCurrency,
  onSelectCurrency,
  payments,
  favorites,
  collections,
  followedCompetitors,
  alerts,
  subscriptions,
  onGoogleLogin,
  authLoading = false,
  onOpenPersistenceTest,
  onPlanActivated,
  onSignOut,
  onBackToLanding,
}) => {
  const isRtl = lang === 'ar';
  const countryObj = getArabCountry(user?.country || 'EG');
  const enabledPlans = plans.filter((p) => p.enabled);
  const activeMethods = paymentMethods.filter((m) => m.active);
  const isCancelledForFraud =
    Boolean(user) && isSuspended && Boolean(user?.note && user.note.includes(OWNER_CANCEL_FRAUD_NOTE));

  const primaryCurrency: 'EGP' | 'USD' = selectedCurrency === 'USD' ? 'USD' : 'EGP';

  const [proofPlan, setProofPlan] = useState<PlanId>(initialPlan || 'PRO');
  const [selectedMethodId, setSelectedMethodId] = useState<string>(activeMethods[0]?.id || '');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [ownerWaAlertUrl, setOwnerWaAlertUrl] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState(false);
  const [copiedWalletId, setCopiedWalletId] = useState<string | null>(null);

  useEffect(() => {
    if (initialPlan === 'STARTER' || initialPlan === 'PRO' || initialPlan === 'AGENCY') {
      setProofPlan(initialPlan);
    }
  }, [initialPlan]);

  useEffect(() => {
    if (activeMethods.length === 0) {
      setSelectedMethodId('');
      return;
    }
    if (!activeMethods.some((m) => m.id === selectedMethodId)) {
      setSelectedMethodId(activeMethods[0].id);
    }
  }, [activeMethods, selectedMethodId]);

  const selectedMethod = activeMethods.find((m) => m.id === selectedMethodId) || activeMethods[0] || null;
  const selectedPlanObj = enabledPlans.find((p) => p.id === proofPlan) || enabledPlans[0];
  const proofEgpAmount = CANONICAL_EGP_PRICES[proofPlan];
  const proofUsdAmount = computeUsdPriceFromEgp(proofEgpAmount, usdRate);
  const proofAmount = primaryCurrency === 'USD' && proofUsdAmount !== null ? proofUsdAmount : proofEgpAmount;
  const proofDualLabel = formatDualPlanPrice(proofEgpAmount, usdRate, primaryCurrency);

  const handleCopyUserId = () => {
    if (!user?.user_id) return;
    navigator.clipboard?.writeText(user.user_id);
    setCopiedUserId(true);
    setTimeout(() => setCopiedUserId(false), 1800);
  };

  const handleCopyWallet = (methodId: string, walletText: string) => {
    if (!walletText) return;
    navigator.clipboard?.writeText(walletText);
    setCopiedWalletId(methodId);
    setTimeout(() => setCopiedWalletId(null), 1800);
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitMessage(null);
    setOwnerWaAlertUrl(null);

    if (!user) {
      setSubmitError(
        isRtl
          ? 'يرجى تسجيل الدخول بحساب Google أولاً لرفع اسكرين التحويل وتفعيل باقتك.'
          : 'Please sign in with Google first to upload your payment screenshot.'
      );
      return;
    }

    if (isSuspended) {
      setSubmitError(
        isCancelledForFraud
          ? OWNER_CANCEL_FRAUD_NOTE
          : isRtl
            ? 'حسابك موقوف حالياً، تواصل مع المالك أو خدمة العملاء'
            : 'Your account is currently suspended.'
      );
      return;
    }

    if (!selectedMethod) {
      setSubmitError(
        isRtl
          ? 'لم يقم المالك بإضافة وسيلة دفع نشطة بعد، تواصل مع خدمة العملاء'
          : 'No active payment methods configured yet.'
      );
      return;
    }

    if (!proofFile) {
      setSubmitError(isRtl ? 'يرجى اختيار صورة إيصال الدفع أولاً' : 'Please upload a payment receipt screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      const receiptHash = await computeFileSha256(proofFile);

      // 1. Check duplicate receipt SHA-256 hash in Firestore BEFORE uploading/activating
      const existingHashSnap = await getDoc(doc(db, 'payment_receipt_hashes', receiptHash));
      if (existingHashSnap.exists()) {
        setSubmitError(DUPLICATE_RECEIPT_MSG);
        return;
      }

      // 2. Auto-compress and upload screenshot exclusively to Cloudinary (souqspy/payments/SOUQ-XXXX_YYYY-MM-DD_HH-MM-SS)
      const uploaded = await uploadPaymentReceiptToCloudinary({
        file: proofFile,
        userId: user.user_id || 'SOUQ-USER',
      });
      const uploadedAtTs = Timestamp.fromDate(new Date(uploaded.uploaded_at));

      // 3. Server-side AI receipt verification directly from Cloudinary URL (amount in EGP or owner USD, recency, method/wallet, anti-duplicate lock)
      const aiRes = await verifyPaymentReceiptWithAI({
        receiptHash,
        cloudinaryUrl: uploaded.cloudinary_url,
        publicId: uploaded.public_id,
        uploadedAt: uploaded.uploaded_at,
        plan: proofPlan,
        currency: primaryCurrency === 'USD' && proofUsdAmount !== null ? 'USD' : 'EGP',
        expectedAmount: proofAmount,
        selectedMethod: {
          id: selectedMethod.id,
          name: selectedMethod.name,
          wallet_number: selectedMethod.wallet_number || '',
          network: selectedMethod.network || '',
        },
        userName: user.name,
        userId: user.user_id || user.uid,
      });

      const randomSuffix = Math.random().toString(36).slice(2, 7);
      const paymentId = `pay_${Date.now()}_${randomSuffix}`;
      const subId = `sub_${Date.now()}_${randomSuffix}`;
      const txReference = (aiRes.extraction?.transaction_reference || '').slice(0, 128);
      const transferTime = (aiRes.transferTimeDisplay || new Date().toISOString()).slice(0, 64);
      const aiReason = (aiRes.extraction?.analysis_summary_ar || aiRes.reason || '').slice(0, 290);
      const recordedAmount =
        typeof aiRes.matchedAmount === 'number' && aiRes.matchedAmount > 0 ? aiRes.matchedAmount : proofEgpAmount;
      const recordedCurrency: CurrencyCode =
        aiRes.matchedCurrency === 'USD' ? 'USD' : 'EGP';

      if (aiRes.approved) {
        const grantedPlan: PlanId = aiRes.grantedPlan || proofPlan;
        const planCredits = CANONICAL_AI_CREDITS[grantedPlan];
        const expiresTs = Timestamp.fromMillis(Date.now() + 30 * 24 * 60 * 60 * 1000);
        const activationNotes = aiRes.downgradedFromSelected
          ? `AI Auto-Activated (${grantedPlan} paid vs ${proofPlan} selected) | ${user.user_id || '-'} | ${user.country}`
          : `AI Auto-Activated | ${user.user_id || '-'} | ${user.country}`;

        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'payment_receipt_hashes', receiptHash), {
            hash: receiptHash,
            status: 'approved',
            created_at: serverTimestamp(),
          });
          batch.set(doc(db, 'payments_manual', paymentId), {
            uid: user.uid,
            user_id: (user.user_id || 'SOUQ-USER').slice(0, 32),
            user_name: (user.name || 'User').slice(0, 120),
            gmail: user.gmail,
            plan: grantedPlan,
            amount: recordedAmount,
            currency: recordedCurrency,
            method: selectedMethod.name.slice(0, 80),
            method_id: selectedMethod.id.slice(0, 128),
            wallet_snapshot: (selectedMethod.wallet_number || '').slice(0, 160),
            network_snapshot: (selectedMethod.network || '').slice(0, 40),
            cloudinary_url: uploaded.cloudinary_url,
            public_id: uploaded.public_id,
            uploaded_at: uploadedAtTs,
            screenshot_url: uploaded.cloudinary_url,
            receipt_hash: receiptHash,
            transfer_time: transferTime,
            tx_reference: txReference,
            ai_verified: true,
            ai_reason: aiReason || 'AI Verified',
            status: 'approved',
            notes: activationNotes,
            created_at: serverTimestamp(),
          });
          batch.set(doc(db, 'subscriptions', subId), {
            uid: user.uid,
            gmail: user.gmail,
            plan: grantedPlan,
            amount: recordedAmount,
            currency: recordedCurrency,
            duration_days: 30,
            starts_at: serverTimestamp(),
            expires_at: expiresTs,
            status: 'active',
            payment_id: paymentId,
            created_at: serverTimestamp(),
          });
          batch.update(doc(db, 'users', user.uid), {
            plan: grantedPlan,
            expires_at: expiresTs,
            ai_credits: Number(user.ai_credits || 0) + planCredits,
            suspended: false,
            last_payment_id: paymentId,
            last_receipt_hash: receiptHash,
            updated_at: serverTimestamp(),
          });
          await batch.commit();
          void syncUpstashCredits({ mode: 'receipt_activation', receiptHash });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'payments_manual/batch_activate');
        }

        const successMsg = aiRes.userMessage || RECEIPT_APPROVED_MSG;
        setProofFile(null);
        setSubmitMessage(successMsg);
        if (aiRes.ownerWhatsappUrl) {
          setOwnerWaAlertUrl(aiRes.ownerWhatsappUrl);
        }
        onPlanActivated?.(successMsg);
        return;
      }

      // Rejected by AI (or duplicate detected on server)
      if (!aiRes.duplicate) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'payment_receipt_hashes', receiptHash), {
            hash: receiptHash,
            status: 'rejected',
            created_at: serverTimestamp(),
          });
          batch.set(doc(db, 'payments_manual', paymentId), {
            uid: user.uid,
            user_id: (user.user_id || 'SOUQ-USER').slice(0, 32),
            user_name: (user.name || 'User').slice(0, 120),
            gmail: user.gmail,
            plan: proofPlan,
            amount: recordedAmount,
            currency: recordedCurrency,
            method: selectedMethod.name.slice(0, 80),
            method_id: selectedMethod.id.slice(0, 128),
            wallet_snapshot: (selectedMethod.wallet_number || '').slice(0, 160),
            network_snapshot: (selectedMethod.network || '').slice(0, 40),
            cloudinary_url: uploaded.cloudinary_url,
            public_id: uploaded.public_id,
            uploaded_at: uploadedAtTs,
            screenshot_url: uploaded.cloudinary_url,
            receipt_hash: receiptHash,
            transfer_time: transferTime,
            tx_reference: txReference,
            ai_verified: false,
            ai_reason: aiReason || 'Rejected by AI verification',
            status: 'rejected',
            notes: `AI Rejected (${aiRes.reason})`,
            created_at: serverTimestamp(),
          });
          await batch.commit();
        } catch {
          // Non-fatal if duplicate hash lock raced
        }
      }

      setSubmitError(aiRes.duplicate ? DUPLICATE_RECEIPT_MSG : RECEIPT_REJECTED_MSG);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isTechnical = /unexpected token|<!doctype|<html|syntaxerror|failed to fetch|networkerror|http \d+/i.test(msg);
      setSubmitError(
        !isTechnical && /[\u0600-\u06FF]/.test(msg) ? msg : 'في مشكلة في تحميل النتائج، جرب تاني'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 whitespace-nowrap"
            >
              {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
              <span>{isRtl ? 'رجوع للرئيسية' : 'Back to Home'}</span>
            </button>
            <button
              type="button"
              onClick={onBackToLanding}
              className="text-xl font-extrabold text-slate-900 whitespace-nowrap"
            >
              {isRtl ? 'سوق سباي' : 'SouqSpy'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            {user ? (
              <>
                {user.user_id && (
                  <button
                    type="button"
                    onClick={handleCopyUserId}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-lg font-mono text-xs font-bold text-slate-900 hover:bg-slate-200"
                    title={isRtl ? 'نسخ رقم الحساب' : 'Copy Account ID'}
                  >
                    <span>{user.user_id}</span>
                    {copiedUserId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
                  </button>
                )}
                <span className="text-slate-600 hidden sm:inline">{user.gmail}</span>
                <button
                  type="button"
                  onClick={onOpenPersistenceTest}
                  className="px-3 py-1.5 text-xs font-bold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
                >
                  {isRtl ? 'اختبار حفظ البيانات' : 'Test Persistence'}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{isRtl ? 'خروج' : 'Sign Out'}</span>
                </button>
              </>
            ) : (
              onGoogleLogin && (
                <button
                  type="button"
                  onClick={onGoogleLogin}
                  disabled={authLoading}
                  className="px-4 py-2 text-sm font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap disabled:opacity-60"
                >
                  {authLoading
                    ? isRtl ? 'جاري الدخول...' : 'Signing in...'
                    : isRtl ? 'دخول بحساب Google' : 'Sign in with Google'}
                </button>
              )
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10 space-y-10">
        {/* Subscription / Checkout Banner */}
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center mx-auto border ${
              isCancelledForFraud
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-amber-50 border-amber-200 text-amber-700'
            }`}
          >
            {isCancelledForFraud ? <AlertTriangle className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            {isCancelledForFraud
              ? OWNER_CANCEL_FRAUD_NOTE
              : isSuspended
                ? isRtl
                  ? 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب'
                  : 'Your account is suspended — contact support via WhatsApp'
                : isExpired
                  ? isRtl
                    ? 'باقتك خلصت، جدد اشتراكك الآن'
                    : 'Your plan has expired — renew your subscription'
                  : isRtl
                    ? 'اشترك وفعل باقتك تلقائياً بعد رفع اسكرين التحويل'
                    : 'Subscribe & auto-activate by uploading your payment receipt'}
          </h1>
          <p className="text-slate-600 max-w-2xl mx-auto text-sm leading-relaxed">
            {!user
              ? isRtl
                ? 'اختر الباقة المناسبة ووسيلة الدفع المتاحة، وسجل دخول بحساب Google لرفع اسكرين التحويل وتفعيل باقتك فوراً.'
                : 'Select your plan and payment method, then sign in with Google to upload your transfer screenshot for instant AI activation.'
              : isSuspended
                ? isRtl
                  ? `مرحباً ${user.name} (${user.user_id || user.gmail}). تم تعليق صلاحية الوصول حالياً من لوحة الإدارة. كل بياناتك وإعلاناتك المحفوظة محفوظة بأمان.`
                  : `Hello ${user.name} (${user.user_id || user.gmail}). Account access is currently suspended by admin.`
                : isExpired
                  ? isRtl
                    ? `مرحباً ${user.name} (${user.user_id || user.gmail}). باقتك السابقة (${user.plan}) انتهت صلاحيتها بتاريخ ${formatDisplayDate(user.expires_at, 'ar')}. كل بياناتك وإعلاناتك المحفوظة ومجموعاتك موجودة بأمان كما هي.`
                    : `Welcome back ${user.name} (${user.user_id || user.gmail}). Your previous plan (${user.plan}) expired on ${formatDisplayDate(user.expires_at, 'en')}. All your saved data is safely preserved.`
                  : isRtl
                    ? `مرحباً ${user.name} (${user.user_id || user.gmail}). اختر الباقة ووسيلة الدفع، حوّل المبلغ، وارفع اسكرين التحويل للتفعيل الفوري.`
                    : `Welcome ${user.name} (${user.user_id || user.gmail}). Select a plan and active payment method, transfer, and upload your screenshot for AI verification.`}
          </p>

          {user &&
            (isExpired ||
              isSuspended ||
              favorites.length > 0 ||
              collections.length > 0 ||
              followedCompetitors.length > 0 ||
              alerts.length > 0 ||
              subscriptions.length > 0) && (
            <div className="max-w-4xl mx-auto bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-6 gap-3 text-center">
              <div>
                <div className="text-xs text-slate-500">{isRtl ? 'رقم الحساب' : 'Account ID'}</div>
                <div className="text-sm font-extrabold font-mono text-emerald-700 mt-0.5">{user.user_id || '-'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{isRtl ? 'الباقة المسجلة' : 'Saved Plan'}</div>
                <div className="text-sm font-extrabold font-mono text-slate-900 mt-0.5">{user.plan}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{isRtl ? 'رصيد AI المتبقي' : 'AI Credits'}</div>
                <div className="text-sm font-extrabold font-mono text-slate-900 mt-0.5">
                  {user.ai_unlimited ? '∞' : user.ai_credits}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{isRtl ? 'المفضلة' : 'Favorites'}</div>
                <div className="text-sm font-extrabold font-mono text-slate-900 mt-0.5">{favorites.length}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{isRtl ? 'المجموعات' : 'Collections'}</div>
                <div className="text-sm font-extrabold font-mono text-slate-900 mt-0.5">{collections.length}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{isRtl ? 'منافسين وتنبيهات' : 'Tracked Shops'}</div>
                <div className="text-sm font-extrabold font-mono text-slate-900 mt-0.5">
                  {followedCompetitors.length + alerts.length}
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <span className="text-sm font-medium text-slate-700">
              {isRtl ? 'العملة:' : 'Currency:'}
            </span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => onSelectCurrency('EGP')}
                className={`px-3 py-1 text-xs font-mono font-bold rounded-md transition-colors ${
                  primaryCurrency === 'EGP' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-200'
                }`}
              >
                EGP
              </button>
              <button
                type="button"
                onClick={() => onSelectCurrency('USD')}
                className={`px-3 py-1 text-xs font-mono font-bold rounded-md transition-colors ${
                  primaryCurrency === 'USD' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-200'
                }`}
              >
                USD
              </button>
            </div>
            <span className="text-xs text-slate-500 font-mono">
              {usdRate
                ? isRtl
                  ? `سعر الدولار اليوم: ${usdRate} EGP`
                  : `Today's rate: 1 USD = ${usdRate} EGP`
                : isRtl
                  ? 'الدولار: $ ... (يحدده المالك)'
                  : 'USD: $ ... (set by owner)'}
            </span>
          </div>
        </section>

        {/* Paid Plans Only */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {enabledPlans.map((plan) => {
            const egpPrice = CANONICAL_EGP_PRICES[plan.id];
            const usdPrice = computeUsdPriceFromEgp(egpPrice, usdRate);
            const dualPriceText = formatDualPlanPrice(egpPrice, usdRate, primaryCurrency);
            const waUrl = buildWhatsAppSubscribeUrl({
              whatsappNumber,
              userName: user?.name,
              userGmail: user?.gmail,
              planName: plan.id,
              priceText: dualPriceText,
              countryName: isRtl ? countryObj.nameAr : countryObj.nameEn,
            });
            return (
              <div
                key={plan.id}
                className={`bg-white border rounded-xl p-6 flex flex-col justify-between ${
                  proofPlan === plan.id ? 'border-emerald-600 ring-1 ring-emerald-600' : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span className="font-mono font-bold text-slate-800">{plan.id}</span>
                    <span>{plan.ai_credits} AI Credits</span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">{isRtl ? plan.name_ar : plan.name_en}</h2>
                  <div className="mt-3 pb-4 border-b border-slate-100 space-y-1">
                    <div dir="ltr" className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 inline-block">
                      {primaryCurrency === 'USD'
                        ? `${formatUsdBadgeValue(usdPrice)} USD`
                        : `${egpPrice.toLocaleString('en-US')} EGP`}
                    </div>
                    <div>
                      <span dir="ltr" className="text-xs font-mono text-slate-500 inline-block">
                        {dualPriceText}
                      </span>
                    </div>
                  </div>
                  <ul className="mt-4 space-y-2 text-sm text-slate-600">
                    {(isRtl ? plan.features_ar : plan.features_en).map((f, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 space-y-2">
                  <button
                    type="button"
                    onClick={() => setProofPlan(plan.id)}
                    className={`w-full px-4 py-2.5 text-sm font-bold rounded-lg transition-colors ${
                      proofPlan === plan.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {proofPlan === plan.id
                      ? isRtl
                        ? 'الباقة المختارة للدفع'
                        : 'Selected Plan'
                      : isRtl
                        ? 'اختر هذه الباقة للدفع'
                        : 'Select Plan for Payment'}
                  </button>
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'استفسار عبر واتساب' : 'WhatsApp Inquiry'}</span>
                  </a>
                </div>
              </div>
            );
          })}
        </section>

        {/* AI Payment Proof Upload + Dynamic Owner Payment Methods */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-600" />
                <span>{isRtl ? 'تأكيد الدفع والتفعيل الفوري بالذكاء الاصطناعي' : 'AI Receipt Verification & Instant Activation'}</span>
              </h2>
            </div>

            {activeMethods.length === 0 ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
                {isRtl
                  ? 'لم يقم المالك بإضافة وسائل دفع نشطة حتى الآن من لوحة التحكم. استخدم خدمة العملاء بالأسفل أو تواصل عبر واتساب.'
                  : 'No active payment methods configured by the owner yet. Please contact customer support below.'}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs font-bold text-slate-700">
                  {isRtl ? 'وسائل الدفع المتاحة (اختر واحدة وحوّل عليها):' : 'Available Payment Methods (choose one to transfer):'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeMethods.map((m) => {
                    const isSelected = selectedMethod?.id === m.id;
                    return (
                      <div
                        key={m.id}
                        onClick={() => setSelectedMethodId(m.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') setSelectedMethodId(m.id);
                        }}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-colors space-y-1.5 ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50/40 ring-1 ring-emerald-600'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                            <Wallet className="w-4 h-4 text-emerald-600" />
                            <span>{m.name}</span>
                          </span>
                          {m.network && (
                            <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-slate-900 text-white rounded">
                              {m.network}
                            </span>
                          )}
                        </div>
                        {m.wallet_number && (
                          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                            <span className="font-mono text-xs font-bold text-slate-900 break-all" dir="ltr">
                              {m.wallet_number}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyWallet(m.id, m.wallet_number);
                              }}
                              className="p-1 text-slate-600 hover:text-emerald-700 shrink-0"
                              title={isRtl ? 'نسخ الرقم / العنوان' : 'Copy'}
                            >
                              {copiedWalletId === m.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                        {m.instructions && (
                          <p className="text-xs text-slate-600 leading-relaxed">{m.instructions}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

              {!user ? (
                <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-center">
                  <p className="text-sm font-bold text-slate-900">
                    {isRtl
                      ? 'سجل دخول بحساب Google لرفع اسكرين التحويل وتفعيل باقتك فوراً'
                      : 'Sign in with Google to upload your payment receipt and activate immediately'}
                  </p>
                  {onGoogleLogin && (
                    <button
                      type="button"
                      onClick={onGoogleLogin}
                      disabled={authLoading}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
                    >
                      <span>
                        {authLoading
                          ? isRtl ? 'جاري تسجيل الدخول...' : 'Signing in...'
                          : isRtl ? 'دخول بحساب Google للمتابعة ورفع الإيصال' : 'Sign in with Google to Upload Receipt'}
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmitProof} className="space-y-4 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="proof-plan" className="block text-sm font-medium text-slate-700 mb-1">
                        {isRtl ? 'الباقة المطلوبة' : 'Selected Plan'}
                      </label>
                      <select
                        id="proof-plan"
                        value={proofPlan}
                        onChange={(e) => setProofPlan(e.target.value as PlanId)}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                      >
                        {enabledPlans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.id} — {formatDualPlanPrice(CANONICAL_EGP_PRICES[p.id], usdRate, 'EGP')}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="proof-method" className="block text-sm font-medium text-slate-700 mb-1">
                        {isRtl ? 'وسيلة الدفع المستخدمة' : 'Selected Method'}
                      </label>
                      <select
                        id="proof-method"
                        value={selectedMethod?.id || ''}
                        onChange={(e) => setSelectedMethodId(e.target.value)}
                        disabled={activeMethods.length === 0}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg disabled:bg-slate-100"
                      >
                        {activeMethods.length === 0 ? (
                          <option value="">{isRtl ? 'لا توجد وسائل مضافة' : 'No methods'}</option>
                        ) : (
                          activeMethods.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                              {m.network ? ` (${m.network})` : ''}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="proof-file" className="block text-sm font-medium text-slate-700 mb-1">
                      {isRtl ? 'صورة اسكرين التحويل' : 'Receipt Screenshot'}
                    </label>
                    <input
                      id="proof-file"
                      type="file"
                      accept="image/*"
                      onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                      className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
                    />
                    <p className="text-xs text-slate-500 mt-1">
                      {isRtl
                        ? `تأكد أن الاسكرين يوضح المبلغ المطابق (${proofDualLabel}) وتاريخ التحويل واسم/رقم المحفظة. ممنوع استخدام نفس الاسكرين مرتين.`
                        : `Ensure the screenshot clearly shows ${proofDualLabel}, timestamp, and wallet/method. Duplicate receipts are blocked.`}
                    </p>
                  </div>

                  {submitError && (
                    <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 font-semibold">
                      {submitError}
                    </div>
                  )}
                  {submitMessage && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 font-semibold space-y-2">
                      <p>{submitMessage}</p>
                      {ownerWaAlertUrl && (
                        <a
                          href={ownerWaAlertUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs underline text-emerald-900"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'إشعار المالك بالتفعيل' : 'Owner Alert Details'}</span>
                        </a>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || activeMethods.length === 0 || isSuspended}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    <span>
                      {submitting
                        ? isRtl
                          ? 'جاري الفحص بالذكاء الاصطناعي والتفعيل...'
                          : 'AI Verifying Receipt...'
                        : isRtl
                          ? 'فحص الإيصال وتفعيل الباقة فوراً'
                          : 'Verify & Activate Plan Instantly'}
                    </span>
                  </button>
                </form>
              )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-lg font-bold text-slate-900 mb-4">
              {isRtl ? 'حالة طلبات الدفع الخاصة بك' : 'Your Payment Requests'}
            </h2>
            {payments.length === 0 ? (
              <p className="text-sm text-slate-500">
                {isRtl ? 'لا توجد إيصالات مرسلة حتى الآن.' : 'No receipts submitted yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {payments.map((pay) => (
                  <div key={pay.id} className="border border-slate-200 rounded-lg p-3 text-sm space-y-1.5">
                    <div className="flex items-center justify-between font-semibold">
                      <span>{pay.plan} · {pay.method}{pay.network_snapshot ? ` (${pay.network_snapshot})` : ''}</span>
                      <span className="font-mono tabular-nums">{formatCurrencyPrice(pay.amount, pay.currency)}</span>
                    </div>
                    {pay.transfer_time && (
                      <div className="text-xs text-slate-500">
                        {isRtl ? 'وقت التحويل:' : 'Transfer time:'} <span className="font-mono">{pay.transfer_time}</span>
                      </div>
                    )}
                    {pay.ai_reason && (
                      <div className="text-xs text-slate-600">{pay.ai_reason}</div>
                    )}
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        {pay.status === 'pending'
                          ? isRtl ? 'قيد المراجعة' : 'Pending'
                          : pay.status === 'approved'
                            ? isRtl ? 'تم القبول والتفعيل' : 'Approved'
                            : isRtl ? 'مرفوض' : 'Rejected'}
                      </span>
                      <a href={pay.cloudinary_url || pay.screenshot_url} target="_blank" rel="noreferrer" className="text-emerald-700 hover:underline">
                        {isRtl ? 'عرض الإيصال' : 'View Receipt'}
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
