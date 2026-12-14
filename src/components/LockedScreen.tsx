import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { auth } from '../firebase';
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

interface UsdtInvoice {
  orderId: string;
  amountUsd: number;
  payAmount: number;
  payAddress: string;
  qrCodeUrl: string;
  expiresAt: string;
}

type CheckoutStatus = 'idle' | 'pending' | 'confirmed' | 'failed';

export const LockedScreen: React.FC<LockedScreenProps> = ({
  lang,
  user,
  initialPlan = null,
  isExpired,
  isSuspended,
  plans,
  usdRate,
  fxSnapshot = null,
  selectedCurrency,
  onSelectCurrency,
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
  onNavigateLegal,
}) => {
  const isRtl = lang === 'ar';
  const enabledPlans = plans.filter((p) => p.enabled);

  const [selectedPlan, setSelectedPlan] = useState<PlanId>(initialPlan || 'PRO');
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerEmail, setCustomerEmail] = useState(user?.gmail || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [txReference, setTxReference] = useState('');
  const [daftarCashLoading, setDaftarCashLoading] = useState(false);
  const [usdtLoading, setUsdtLoading] = useState(false);
  const [wePayNumber, setWePayNumber] = useState('01500000000');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [checkoutStatus, setCheckoutStatus] = useState<CheckoutStatus>('idle');
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState<string | null>(null);
  const [usdtInvoice, setUsdtInvoice] = useState<UsdtInvoice | null>(null);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [copiedWePay, setCopiedWePay] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const liveRate = fxSnapshot?.rawApiRate || usdRate || 49;
  const computed = computeDynamicEgpPrices(liveRate);
  const pricesEgp = fxSnapshot?.pricesEgp || computed.pricesEgp;
  const effectiveRate = fxSnapshot?.effectiveRate || computed.effectiveRate;

  // Whole EGP only, no piasters
  const selectedPlanEgp = Math.round(pricesEgp[selectedPlan]);
  const selectedPlanUsd = FIXED_USD_PLAN_PRICES[selectedPlan];
  const isEgyptianView = selectedCurrency === 'EGP';

  useEffect(() => {
    fetch('/api/public/payment-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; wePayNumber?: string } | null) => {
        if (data?.ok && data.wePayNumber) {
          setWePayNumber(data.wePayNumber);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialPlan === 'STARTER' || initialPlan === 'PRO' || initialPlan === 'AGENCY') {
      setSelectedPlan(initialPlan);
    }
  }, [initialPlan]);

  useEffect(() => {
    if (user?.name && !customerName) setCustomerName(user.name);
    if (user?.gmail && !customerEmail) setCustomerEmail(user.gmail);
  }, [user?.name, user?.gmail, customerName, customerEmail]);

  // Poll active order (DaftarCash or USDT) until confirmed/failed
  useEffect(() => {
    if (!activeOrderId || checkoutStatus !== 'pending') return;
    let cancelled = false;
    const poll = setInterval(async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token || cancelled) return;
        const res = await fetch(`/api/payments/status/${encodeURIComponent(activeOrderId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; payment?: { status?: string } };
        const st = data.payment?.status;
        if (st === 'succeeded') {
          const msg = isRtl
            ? 'تم تأكيد الدفع (Payment Confirmed) وتفعيل اشتراكك لمدة 30 يوماً!'
            : 'Payment Confirmed — your 30-day subscription is now active!';
          setCheckoutStatus('confirmed');
          setPaymentSuccess(msg);
          setUsdtInvoice(null);
          onPlanActivated?.(msg);
        } else if (st === 'failed' || st === 'expired') {
          setCheckoutStatus('failed');
          setPaymentError(
            st === 'expired' ? 'انتهت مهلة الدفع، اطلب عنوان جديد' : 'فشل تأكيد الدفع — Payment Failed'
          );
        }
      } catch {
        // Silent retry
      }
    }, 6000);
    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, [activeOrderId, checkoutStatus, isRtl, onPlanActivated]);

  // 15-minute countdown for USDT TRC20 invoice
  useEffect(() => {
    if (!usdtInvoice) {
      setRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.floor((Date.parse(usdtInvoice.expiresAt) - Date.now()) / 1000));
      setRemainingSeconds(diff);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [usdtInvoice]);

  const formatCountdown = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handlePayWithDaftarCash = async () => {
    setPaymentError(null);
    setPaymentSuccess(null);

    if (!user) {
      setPaymentError(isRtl ? 'يرجى تسجيل الدخول بحساب Google أولاً' : 'Please sign in with Google first');
      return;
    }

    setDaftarCashLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setPaymentError(isRtl ? 'يرجى إعادة تسجيل الدخول' : 'Please sign in again');
        return;
      }
      const res = await fetch('/api/payments/daftarcash/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: selectedPlan,
          customerName: customerName.trim() || user.name,
          customerEmail: customerEmail.trim() || user.gmail,
          customerPhone: customerPhone.trim(),
          txReference: txReference.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        orderId?: string;
        redirectUrl?: string;
        wePayNumber?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setCheckoutStatus('failed');
        setPaymentError(data.error || 'تعذر بدء عملية الدفع عبر DaftarCash، حاول تاني');
        return;
      }

      if (data.orderId) setActiveOrderId(data.orderId);
      if (data.wePayNumber) setWePayNumber(data.wePayNumber);
      setCheckoutStatus('pending');
      setPaymentSuccess(
        isRtl
          ? `تم إنشاء الطلب (${data.orderId}) بمبلغ ${selectedPlanEgp} جنيه مصري. جاري توجيهك إلى دفتر كاش لإتمام التأكيد التلقائي.`
          : `Order ${data.orderId} created for ${selectedPlanEgp} EGP. Redirecting to DaftarCash.`
      );

      if (data.redirectUrl) {
        window.location.href = data.redirectUrl;
      }
    } catch {
      setCheckoutStatus('failed');
      setPaymentError('تعذر الاتصال بخادم الدفع، حاول تاني');
    } finally {
      setDaftarCashLoading(false);
    }
  };

  const handlePayWithUsdt = async () => {
    setPaymentError(null);
    setPaymentSuccess(null);
    setUsdtInvoice(null);

    if (!user) {
      setPaymentError(isRtl ? 'يرجى تسجيل الدخول بحساب Google أولاً' : 'Please sign in with Google first');
      return;
    }

    setUsdtLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setPaymentError(isRtl ? 'يرجى إعادة تسجيل الدخول' : 'Please sign in again');
        return;
      }
      const res = await fetch('/api/payments/nowpayments/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: selectedPlan,
          customerName: customerName.trim() || user.name,
          customerEmail: customerEmail.trim() || user.gmail,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        orderId?: string;
        amountUsd?: number;
        payAmount?: number;
        payAddress?: string;
        qrCodeUrl?: string;
        expiresAt?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.payAddress) {
        setCheckoutStatus('failed');
        setPaymentError(data.error || 'تعذر إنشاء عنوان الدفع، حاول تاني');
        return;
      }
      setActiveOrderId(data.orderId || null);
      setCheckoutStatus('pending');
      setUsdtInvoice({
        orderId: data.orderId || '',
        amountUsd: data.amountUsd || selectedPlanUsd,
        payAmount: data.payAmount || selectedPlanUsd,
        payAddress: data.payAddress,
        qrCodeUrl: data.qrCodeUrl || '',
        expiresAt: data.expiresAt || new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      });
    } catch {
      setCheckoutStatus('failed');
      setPaymentError('تعذر إنشاء عنوان الدفع، حاول تاني');
    } finally {
      setUsdtLoading(false);
    }
  };

  const handlePayWithPaddleVisa = () => {
    setPaymentError(null);
    setPaymentSuccess(
      isRtl
        ? `الدفع الدولي ببطاقة Visa عبر Paddle لباقة ${selectedPlan} ($${selectedPlanUsd} USD) — سيتم فتح نافذة Paddle بمجرد ربط حساب التاجر الدولي.`
        : `International Visa checkout via Paddle for ${selectedPlan} ($${selectedPlanUsd} USD).`
    );
  };

  const usdtExpired = Boolean(usdtInvoice) && remainingSeconds <= 0;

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
                ? 'اشتراكك انتهى، جدد'
                : isRtl
                  ? 'اشترك وفعل باقتك تلقائياً عبر دفتر كاش (DaftarCash)'
                  : 'Subscribe & Auto-Activate with DaftarCash'}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl mx-auto">
            {isExpired && user?.expires_at
              ? isRtl
                ? `انتهت صلاحية اشتراكك السابق بتاريخ ${formatDisplayDate(user.expires_at, 'ar')}. اختر باقتك لتفعيل 30 يوماً جديدة فوراً.`
                : `Your previous plan expired on ${formatDisplayDate(user.expires_at, 'en')}. Renew for 30 days.`
              : isRtl
                ? 'ادفع بسهولة من مصر عبر WE Pay / فودافون كاش / أورنج كاش / اتصالات كاش / إنستاباي عن طريق منصة دفتر كاش (DaftarCash)، أو بعملة USDT TRC20، أو دولياً عبر Visa (Paddle).'
                : 'Pay from Egypt via WE Pay, Vodafone Cash, Orange Cash, Etisalat Cash, or InstaPay through DaftarCash, or use USDT TRC20 or international Visa (Paddle).'}
          </p>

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
            {isEgyptianView && (
              <span className="text-xs font-semibold text-emerald-700">
                السعر يتحدث يوميا حسب سعر الدولار
              </span>
            )}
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
                      1 USD = {effectiveRate} EGP (Whole EGP · no piasters)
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

        {/* Checkout Status Banner */}
        {checkoutStatus !== 'idle' && (
          <div
            className={`p-4 rounded-xl border text-sm font-bold flex flex-wrap items-center justify-between gap-2 ${
              checkoutStatus === 'confirmed'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : checkoutStatus === 'failed'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <span>
              {checkoutStatus === 'confirmed'
                ? 'Payment Confirmed — تم تأكيد الدفع وتفعيل باقتك'
                : checkoutStatus === 'failed'
                  ? 'Payment Failed — فشل تأكيد الدفع، حاول مرة أخرى'
                  : 'Pending — في انتظار تأكيد التحويل عبر DaftarCash / الشبكة'}
            </span>
            {activeOrderId && <span className="font-mono text-xs">{activeOrderId}</span>}
          </div>
        )}

        {/* 3 Payment Options */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Option 1: DaftarCash (WE Pay / Vodafone Cash / Orange Cash / Etisalat Cash / InstaPay) */}
          <div className="bg-white border-2 border-emerald-600 rounded-2xl p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-emerald-600" />
                  <h2 className="text-base font-extrabold text-slate-900">
                    {isRtl ? 'محافظ مصر وإنستاباي (DaftarCash)' : 'Egyptian Wallets & InstaPay (DaftarCash)'}
                  </h2>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
                  {selectedPlanEgp.toLocaleString('en-US')} EGP
                </span>
              </div>

              <p className="text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                حوّل المبلغ بالضبط ثم أدخل الرقم المرجعي للعملية.
                <br />
                <span dir="ltr" className="font-medium text-slate-600 block mt-1">
                  Transfer the exact amount, then enter transaction reference.
                </span>
              </p>

              <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs">
                <div>
                  <div className="font-bold text-emerald-800">WE Pay Number</div>
                  <div dir="ltr" className="font-mono font-black text-slate-900">
                    {wePayNumber}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(wePayNumber);
                    setCopiedWePay(true);
                    setTimeout(() => setCopiedWePay(false), 1800);
                  }}
                  className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded"
                >
                  {copiedWePay ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>

              <div className="space-y-2.5">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={isRtl ? 'الاسم الكامل / Username' : 'Full Name / Username'}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                <input
                  type="tel"
                  dir="ltr"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder={isRtl ? 'رقم المحفظة المحوّل منها (اختياري)' : 'Sender wallet phone (optional)'}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={txReference}
                  onChange={(e) => setTxReference(e.target.value)}
                  placeholder={isRtl ? 'الرقم المرجعي للعملية (اختياري)' : 'Transaction reference (optional)'}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={daftarCashLoading || isSuspended}
              onClick={handlePayWithDaftarCash}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition disabled:opacity-60"
            >
              {daftarCashLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Smartphone className="w-4 h-4" />}
              <span>Pay with Wallet - WE Pay / Vodafone Cash / InstaPay</span>
            </button>
          </div>

          {/* Option 2: USDT TRC20 */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-slate-800" />
                  <h2 className="text-base font-extrabold text-slate-900">USDT TRC20</h2>
                </div>
                <span className="text-xs font-mono font-bold text-slate-900 bg-slate-100 px-2.5 py-1 rounded">
                  ${selectedPlanUsd} USD
                </span>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold leading-relaxed">
                ابعت على شبكة TRC20 بس، لو بعت على شبكة تانية الفلوس هتضيع
              </div>

              {usdtInvoice && !usdtExpired ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Clock className="w-3.5 h-3.5" />
                      <span dir="ltr" className="font-mono">{formatCountdown(remainingSeconds)}</span>
                    </span>
                    <span dir="ltr" className="font-mono">{usdtInvoice.payAmount} USDT</span>
                  </div>
                  {usdtInvoice.qrCodeUrl && (
                    <div className="flex justify-center p-2 bg-white border border-slate-200 rounded-xl">
                      <img src={usdtInvoice.qrCodeUrl} alt="USDT TRC20 QR Code" className="w-36 h-36 object-contain" />
                    </div>
                  )}
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    <span dir="ltr" className="text-[11px] font-mono font-bold text-slate-900 break-all flex-1">
                      {usdtInvoice.payAddress}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(usdtInvoice.payAddress);
                        setCopiedAddr(true);
                        setTimeout(() => setCopiedAddr(false), 1800);
                      }}
                      className="p-1 text-slate-600 hover:text-emerald-700 shrink-0"
                    >
                      {copiedAddr ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              ) : usdtExpired ? (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-center space-y-2">
                  <p className="text-xs font-bold text-red-700">انتهت مهلة الدفع، اطلب عنوان جديد</p>
                  <button
                    type="button"
                    onClick={handlePayWithUsdt}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{isRtl ? 'طلب عنوان جديد' : 'New Address'}</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isRtl
                    ? 'Transfer the exact amount, then enter transaction reference. يمكنك الدفع بالعملة الرقمية USDT عبر شبكة TRC20 مع QR وعد تنازلي 15 دقيقة.'
                    : 'Pay securely with USDT on TRC20 network using a unique address and QR code.'}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={usdtLoading || isSuspended}
              onClick={handlePayWithUsdt}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition disabled:opacity-60"
            >
              {usdtLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
              <span>Pay with USDT TRC20</span>
            </button>
          </div>

          {/* Option 3: Paddle Visa International */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-indigo-600" />
                  <h2 className="text-base font-extrabold text-slate-900">Visa / Mastercard (Paddle)</h2>
                </div>
                <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded">
                  ${selectedPlanUsd} USD
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isRtl
                  ? 'مخصص للمشتركين من خارج مصر عبر بطاقات Visa وMastercard الدولية من خلال منصة Paddle.'
                  : 'For international subscribers paying by Visa or Mastercard via Paddle.'}
              </p>
            </div>

            <button
              type="button"
              disabled={isSuspended}
              onClick={handlePayWithPaddleVisa}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition disabled:opacity-60"
            >
              <CreditCard className="w-4 h-4" />
              <span>Pay with Visa - International</span>
            </button>
          </div>
        </section>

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

        {/* Legal links footer */}
        <footer className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>{isRtl ? 'مدفوعات مؤمنة ومشفرة — SouqSpy' : 'Secured Payments — SouqSpy'}</span>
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
