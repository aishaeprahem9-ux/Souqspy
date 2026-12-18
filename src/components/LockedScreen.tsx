import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Send,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { stampOwnerFields } from '../utils/tenantIsolation';
import {
  FIXED_USD_PLAN_PRICES,
  computeDynamicEgpPrices,
  type FxRateSnapshot,
} from '../utils/fxPricing';
import { formatDisplayDate } from '../utils/userPersistence';
import {
  type CurrencyCode,
  type PlanId,
  type PlanRecord,
} from '../utils/pricing';
import {
  compressReceiptImageBeforeUpload,
  uploadPaymentReceiptToCloudinary,
} from '../services/apiClient';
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
  fxSnapshot?: FxRateSnapshot | null;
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
  onNavigateLegal?: (page: 'privacy' | 'terms' | 'refund') => void;
}

export const LockedScreen: React.FC<LockedScreenProps> = ({
  lang,
  user,
  initialPlan = null,
  isExpired,
  isSuspended,
  plans,
  usdRate,
  fxSnapshot = null,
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
  onSignOut,
  onBackToLanding,
  onNavigateLegal,
}) => {
  const isRtl = lang === 'ar';
  const enabledPlans = plans.filter((p) => p.enabled);

  // Strictly display ONLY active payment methods added by the admin — live synced via Firestore
  const activeMethods = useMemo(
    () => paymentMethods.filter((m) => Boolean(m.active)),
    [paymentMethods]
  );

  const [selectedPlan, setSelectedPlan] = useState<PlanId>(initialPlan || 'PRO');
  const [selectedMethodId, setSelectedMethodId] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [senderName, setSenderName] = useState(user?.name || '');
  const [txReference, setTxReference] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState<string | null>(null);

  // Keep selected method always valid when admin adds/deletes/disables methods live
  useEffect(() => {
    if (activeMethods.length === 0) {
      setSelectedMethodId('');
      return;
    }
    if (!activeMethods.some((m) => m.id === selectedMethodId)) {
      setSelectedMethodId(activeMethods[0].id);
    }
  }, [activeMethods, selectedMethodId]);

  useEffect(() => {
    if (initialPlan === 'STARTER' || initialPlan === 'PRO' || initialPlan === 'AGENCY') {
      setSelectedPlan(initialPlan);
    }
  }, [initialPlan]);

  useEffect(() => {
    if (user?.name && !senderName) {
      setSenderName(user.name);
    }
  }, [user?.name, senderName]);

  const activeMethod = useMemo(
    () => activeMethods.find((m) => m.id === selectedMethodId) || null,
    [activeMethods, selectedMethodId]
  );

  const liveRate = fxSnapshot?.rawApiRate || usdRate || 49;
  const computed = computeDynamicEgpPrices(liveRate);
  const pricesEgp = fxSnapshot?.pricesEgp || computed.pricesEgp;
  const effectiveRate = fxSnapshot?.effectiveRate || computed.effectiveRate;

  const selectedPlanEgp = Math.round(pricesEgp[selectedPlan]);
  const selectedPlanUsd = FIXED_USD_PLAN_PRICES[selectedPlan];
  const isEgyptianView = selectedCurrency === 'EGP';
  const displayAmount = isEgyptianView ? selectedPlanEgp : selectedPlanUsd;
  const displayCurrency: CurrencyCode = isEgyptianView ? 'EGP' : 'USD';

  const handleCopy = (id: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const cleanWhatsapp = whatsappNumber.replace(/[^\d]/g, '') || '201286616845';
  const buildWhatsappUrl = () => {
    const lines = [
      'مرحباً، أريد تفعيل اشتراكي في SouqSpy (دفع يدوي)',
      `الباقة: ${selectedPlan}`,
      activeMethod ? `طريقة الدفع: ${activeMethod.name}` : '',
      activeMethod?.wallet_number ? `الرقم/الحساب المحوّل إليه: ${activeMethod.wallet_number}` : '',
      `المبلغ: ${displayAmount} ${displayCurrency}`,
      senderName.trim() ? `اسم المرسل: ${senderName.trim()}` : '',
      user?.gmail ? `الإيميل: ${user.gmail}` : '',
      user?.user_id ? `User ID: ${user.user_id}` : '',
      txReference.trim() ? `رقم العملية: ${txReference.trim()}` : '',
    ].filter(Boolean);
    return `https://wa.me/${cleanWhatsapp}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const handleSubmitManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError(null);
    setPaymentSuccess(null);

    if (!user || !auth.currentUser || auth.currentUser.uid !== user.uid) {
      setPaymentError(
        isRtl ? 'يرجى تسجيل الدخول بحساب Google أولاً' : 'Please sign in with Google first'
      );
      return;
    }

    if (!activeMethod) {
      setPaymentError(
        isRtl
          ? 'لا توجد وسيلة دفع مضافة حالياً. تواصل معنا عبر واتساب.'
          : 'No active payment method available. Please contact us on WhatsApp.'
      );
      return;
    }

    if (!txReference.trim() && !screenshotFile) {
      setPaymentError(
        isRtl
          ? 'أدخل رقم العملية أو ارفع صورة إيصال التحويل كاملة وواضحة.'
          : 'Please enter the transaction reference or upload the full receipt screenshot.'
      );
      return;
    }

    setSubmitting(true);
    try {
      let screenshotUrl = '';
      let publicId = '';

      if (screenshotFile) {
        try {
          const compressed = await compressReceiptImageBeforeUpload(screenshotFile);
          const uploaded = await uploadPaymentReceiptToCloudinary({
            file: compressed,
            userId: user.user_id || user.uid,
          });
          if (uploaded?.cloudinary_url) {
            screenshotUrl = uploaded.cloudinary_url;
            publicId = uploaded.public_id || '';
          }
        } catch {
          // Keep manual request flow alive even if image storage isn't configured
        }
      }

      await addDoc(
        collection(db, 'payments_manual'),
        stampOwnerFields(
          {
            user_id: user.user_id || '',
            user_name: senderName.trim() || user.name || '',
            gmail: user.gmail,
            plan: selectedPlan,
            amount: displayAmount,
            currency: displayCurrency,
            method: activeMethod.name,
            method_id: activeMethod.id,
            wallet_snapshot: activeMethod.wallet_number,
            network_snapshot: activeMethod.network || '',
            screenshot_url: screenshotUrl,
            cloudinary_url: screenshotUrl,
            public_id: publicId,
            transfer_time: txReference.trim(),
            status: 'pending',
            created_at: serverTimestamp(),
          },
          user.uid
        )
      );

      setPaymentSuccess(
        isRtl
          ? 'تم إرسال طلب الدفع اليدوي بنجاح! سيتم مراجعته بدقة وتفعيل اشتراكك بعد التأكد 100% من صحة التحويل.'
          : 'Manual payment request submitted! We will review and activate your plan after verification.'
      );
      setTxReference('');
      setScreenshotFile(null);
    } catch (err) {
      setPaymentError(
        err instanceof Error && err.message
          ? err.message
          : isRtl
            ? 'تعذر إرسال طلب الدفع، حاول مرة أخرى أو تواصل معنا عبر واتساب.'
            : 'Could not submit payment request. Please try again or contact us on WhatsApp.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const pendingCount = payments.filter((p) => p.status === 'pending').length;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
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
              SouqSpy
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            {user ? (
              <>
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

      <main className="max-w-6xl mx-auto px-6 py-10 space-y-8">
        {/* Banner */}
        <section className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            {isSuspended ? <AlertTriangle className="w-6 h-6 text-red-600" /> : <Lock className="w-6 h-6" />}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            {isSuspended
              ? isRtl
                ? 'تم إيقاف حسابك مؤقتاً، تواصل مع الدعم'
                : 'Your account is currently suspended'
              : isExpired
                ? isRtl ? 'اشتراكك انتهى، جدد باقتك' : 'Your subscription expired — renew'
                : isRtl
                  ? 'اشترك عبر الدفع اليدوي المباشر'
                  : 'Subscribe via Direct Manual Payment'}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl mx-auto">
            {isExpired && user?.expires_at
              ? isRtl
                ? `انتهت صلاحية اشتراكك السابق بتاريخ ${formatDisplayDate(user.expires_at, 'ar')}. اختر وسيلة الدفع المتاحة بالأسفل وأرسل الإيصال للتفعيل.`
                : `Your previous plan expired on ${formatDisplayDate(user.expires_at, 'en')}. Choose an available method below.`
              : isRtl
                ? 'اختر باقتك وحوّل المبلغ يدوياً باستخدام أي من وسائل الدفع المتاحة أدناه، ثم أرفق صورة الإيصال كاملة وغير مقصوصة أو تواصل معنا عبر واتساب.'
                : 'Choose your plan and transfer manually using any available method below, then upload the full uncropped receipt.'}
          </p>

          {pendingCount > 0 && (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
              <AlertTriangle className="w-4 h-4" />
              <span>
                {isRtl
                  ? `لديك ${pendingCount} طلب دفع يدوي قيد المراجعة`
                  : `You have ${pendingCount} manual payment request(s) pending review`}
              </span>
            </div>
          )}

          {user && (favorites.length > 0 || collections.length > 0 || followedCompetitors.length > 0 || alerts.length > 0 || subscriptions.length > 0) && (
            <div className="max-w-3xl mx-auto bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
              <div>
                <div className="text-slate-500">{isRtl ? 'المفضلة' : 'Favorites'}</div>
                <div className="font-mono font-bold text-slate-900 text-sm">{favorites.length}</div>
              </div>
              <div>
                <div className="text-slate-500">{isRtl ? 'المجموعات' : 'Collections'}</div>
                <div className="font-mono font-bold text-slate-900 text-sm">{collections.length}</div>
              </div>
              <div>
                <div className="text-slate-500">{isRtl ? 'المنافسون' : 'Competitors'}</div>
                <div className="font-mono font-bold text-slate-900 text-sm">{followedCompetitors.length}</div>
              </div>
              <div>
                <div className="text-slate-500">{isRtl ? 'التنبيهات' : 'Alerts'}</div>
                <div className="font-mono font-bold text-slate-900 text-sm">{alerts.length}</div>
              </div>
            </div>
          )}

          {/* Currency Switch */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => onSelectCurrency('EGP')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors ${
                  isEgyptianView ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-200'
                }`}
              >
                {isRtl ? 'مصر (جنيه مصري)' : 'Egypt (EGP)'}
              </button>
              <button
                type="button"
                onClick={() => onSelectCurrency('USD')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-md transition-colors ${
                  !isEgyptianView ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-200'
                }`}
              >
                {isRtl ? 'خارج مصر (USD)' : 'International (USD)'}
              </button>
            </div>
          </div>
        </section>

        {/* Plans */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {enabledPlans.map((plan) => {
            const egpVal = Math.round(pricesEgp[plan.id]);
            const usdVal = FIXED_USD_PLAN_PRICES[plan.id];
            const active = selectedPlan === plan.id;
            return (
              <div
                key={plan.id}
                onClick={() => setSelectedPlan(plan.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedPlan(plan.id);
                }}
                className={`bg-white border rounded-2xl p-6 cursor-pointer transition flex flex-col justify-between ${
                  active ? 'border-emerald-600 ring-2 ring-emerald-500/20' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span className="font-bold text-slate-800">{isRtl ? plan.name_ar : plan.name_en}</span>
                    <span className="font-mono">{isRtl ? '30 يوماً' : '30 days'}</span>
                  </div>
                  <div className="mt-2 pb-4 border-b border-slate-100">
                    <div dir="ltr" className="text-3xl font-black font-mono text-slate-900 inline-block">
                      ${usdVal} · {egpVal.toLocaleString('en-US')} EGP
                    </div>
                    <div className="text-xs text-slate-500 mt-1 font-mono" dir="ltr">
                      1 USD = {effectiveRate} EGP
                    </div>
                  </div>
                  <ul className="mt-4 space-y-2.5 text-sm text-slate-700">
                    {(isRtl ? plan.features_ar : plan.features_en).map((f, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedPlan(plan.id)}
                  className={`mt-6 w-full py-2.5 rounded-lg text-sm font-bold transition ${
                    active ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {active
                    ? isRtl ? 'الباقة المختارة' : 'Selected Plan'
                    : isRtl ? 'اختيار هذه الباقة' : 'Select Plan'}
                </button>
              </div>
            );
          })}
        </section>

        {/* Dynamic Admin-Managed Payment Methods ONLY */}
        {activeMethods.length > 0 ? (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {activeMethods.map((method) => {
              const active = selectedMethodId === method.id;
              return (
                <div
                  key={method.id}
                  onClick={() => setSelectedMethodId(method.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedMethodId(method.id);
                  }}
                  className={`bg-white rounded-2xl p-6 space-y-4 cursor-pointer transition flex flex-col justify-between border-2 ${
                    active ? 'border-emerald-600 ring-2 ring-emerald-500/15' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Wallet className="w-5 h-5 text-emerald-600 shrink-0" />
                        <h2 className="text-base font-extrabold text-slate-900">
                          {method.name}
                        </h2>
                      </div>
                      {method.network && (
                        <span className="text-[11px] font-mono font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                          {method.network}
                        </span>
                      )}
                    </div>

                    {method.wallet_number && (
                      <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                        <span dir="ltr" className="text-xs font-mono font-bold text-slate-900 break-all flex-1">
                          {method.wallet_number}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopy(method.id, method.wallet_number);
                          }}
                          className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded shrink-0"
                          aria-label={isRtl ? 'نسخ' : 'Copy'}
                        >
                          {copiedId === method.id ? (
                            <Check className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    )}

                    {method.instructions && (
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {method.instructions}
                      </p>
                    )}
                  </div>

                  <div
                    className={`text-center py-2 rounded-lg text-xs font-bold ${
                      active ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {active
                      ? isRtl ? 'الوسيلة المختارة' : 'Selected Method'
                      : isRtl ? 'اختيار هذه الوسيلة' : 'Select Method'}
                  </div>
                </div>
              );
            })}
          </section>
        ) : (
          <section className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center space-y-3">
            <AlertTriangle className="w-6 h-6 text-amber-700 mx-auto" />
            <h3 className="text-base font-extrabold text-amber-950">
              {isRtl
                ? 'لا توجد وسائل دفع مضافة حالياً'
                : 'No payment methods are currently listed'}
            </h3>
            <p className="text-xs text-amber-900">
              {isRtl
                ? 'سيقوم الأدمن بإضافة وسائل الدفع من لوحة الإدارة. يمكنك التواصل معنا مباشرة عبر واتساب لإتمام الاشتراك.'
                : 'Contact us directly on WhatsApp to complete your manual subscription.'}
            </p>
            <a
              href={buildWhatsappUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{isRtl ? 'تواصل عبر واتساب' : 'Contact on WhatsApp'}</span>
            </a>
          </section>
        )}

        {/* Manual Confirmation Form */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                {isRtl ? 'تأكيد التحويل اليدوي' : 'Confirm Manual Transfer'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {isRtl
                  ? `الباقة: ${selectedPlan}${activeMethod ? ` — الوسيلة: ${activeMethod.name}` : ''} — المبلغ: ${displayAmount} ${displayCurrency}`
                  : `Plan: ${selectedPlan}${activeMethod ? ` — Method: ${activeMethod.name}` : ''} — Amount: ${displayAmount} ${displayCurrency}`}
              </p>
            </div>
            <a
              href={buildWhatsappUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{isRtl ? 'إرسال الإيصال عبر واتساب' : 'Send via WhatsApp'}</span>
            </a>
          </div>

          <form onSubmit={handleSubmitManualPayment} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isRtl ? 'اسم المرسل كما في التحويل' : 'Sender Name on Receipt'}
                </label>
                <input
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder={isRtl ? 'مثال: أحمد محمد علي' : 'Full sender name'}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isRtl ? 'رقم العملية / TXID' : 'Transaction Reference / TXID'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={txReference}
                  onChange={(e) => setTxReference(e.target.value)}
                  placeholder="Reference / TXID"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isRtl ? 'صورة إيصال التحويل كاملة وواضحة' : 'Full Clear Receipt Screenshot'}
                </label>
                <label className="flex items-center gap-2 px-3.5 py-2.5 text-sm border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate text-slate-600 text-xs">
                    {screenshotFile
                      ? screenshotFile.name
                      : isRtl ? 'اضغط لاختيار صورة الإيصال' : 'Click to attach screenshot'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>

            <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 font-semibold">
              {isRtl
                ? '⚠️ لن يُقبل أي اسكرين مقصوص أو غير واضح أو معدّل — ارفع اسكرين كامل يظهر فيه اسم المرسل، المبلغ، رقم العملية، والتاريخ والوقت.'
                : '⚠️ Cropped, blurry, or edited screenshots are automatically rejected. Upload the full receipt showing sender name, amount, reference, date, and time.'}
            </p>

            <button
              type="submit"
              disabled={submitting || isSuspended || !activeMethod}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{isRtl ? 'إرسال طلب التفعيل اليدوي' : 'Submit Manual Payment Request'}</span>
            </button>
          </form>

          {(paymentError || paymentSuccess) && (
            <div
              role={paymentError ? 'alert' : 'status'}
              className={`p-4 rounded-xl border text-sm font-bold text-center ${
                paymentError
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {paymentError || paymentSuccess}
            </div>
          )}
        </section>

        {/* Legal links footer */}
        <footer className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>{isRtl ? 'دفع يدوي مباشر — SouqSpy' : 'Direct Manual Payment — SouqSpy'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => onNavigateLegal?.('privacy')} className="hover:text-slate-900 font-semibold">
              {isRtl ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </button>
            <button type="button" onClick={() => onNavigateLegal?.('terms')} className="hover:text-slate-900 font-semibold">
              {isRtl ? 'الشروط والأحكام' : 'Terms & Conditions'}
            </button>
            <button type="button" onClick={() => onNavigateLegal?.('refund')} className="hover:text-slate-900 font-semibold">
              {isRtl ? 'سياسة الاسترداد' : 'Refund Policy'}
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
};
