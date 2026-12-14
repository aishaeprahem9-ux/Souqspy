import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  PlugZap,
  RefreshCw,
  Save,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { auth } from '../../firebase';
import type { FxRateSnapshot } from '../../utils/fxPricing';

interface AdminPaymentRow {
  id: string;
  orderId: string;
  uid: string;
  customerName: string;
  customerEmail: string;
  planId: 'STARTER' | 'PRO' | 'AGENCY';
  planNameAr: string;
  amount: number;
  currency: 'EGP' | 'USD';
  method: 'daftarcash_wallet' | 'usdt_trc20' | 'paddle_visa';
  status: 'pending' | 'succeeded' | 'failed' | 'expired';
  txId: string | null;
  fxRateUsed: number;
  createdAt: string;
}

interface DaftarCashSettingsState {
  DAFTARCASH_STORE_KEY: string;
  DAFTARCASH_API_KEY: string;
  DAFTARCASH_BASE_URL: string;
  DAFTARCASH_WEBHOOK_SECRET: string;
  MY_WE_PAY_NUMBER: string;
}

interface AutomatedPaymentsAdminPanelProps {
  onFxUpdated?: (fx: FxRateSnapshot) => void;
}

export const AutomatedPaymentsAdminPanel: React.FC<AutomatedPaymentsAdminPanelProps> = ({
  onFxUpdated,
}) => {
  const [fx, setFx] = useState<FxRateSnapshot | null>(null);
  const [payments, setPayments] = useState<AdminPaymentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshingFx, setRefreshingFx] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // DaftarCash Settings state (editable from Admin, defaults to requested placeholders)
  const [settings, setSettings] = useState<DaftarCashSettingsState>({
    DAFTARCASH_STORE_KEY: 'YOUR_STORE_KEY_HERE',
    DAFTARCASH_API_KEY: 'YOUR_API_KEY_HERE',
    DAFTARCASH_BASE_URL: 'https://daftarcash.com',
    DAFTARCASH_WEBHOOK_SECRET: 'SAME AS STORE KEY IF NO SEPARATE SECRET',
    MY_WE_PAY_NUMBER: '01500000000',
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const [payRes, cfgRes] = await Promise.all([
        fetch('/api/admin/payments', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/daftarcash/settings', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const payData = (await payRes.json()) as {
        ok?: boolean;
        fx?: FxRateSnapshot;
        payments?: AdminPaymentRow[];
        error?: string;
      };
      if (!payRes.ok || !payData.ok) {
        setError(payData.error || 'تعذر تحميل بيانات المدفوعات التلقائية');
        return;
      }
      if (payData.fx) {
        setFx(payData.fx);
        onFxUpdated?.(payData.fx);
      }
      setPayments(Array.isArray(payData.payments) ? payData.payments : []);

      if (cfgRes.ok) {
        const cfgData = (await cfgRes.json()) as {
          ok?: boolean;
          settings?: Partial<DaftarCashSettingsState>;
        };
        if (cfgData.ok && cfgData.settings) {
          setSettings({
            DAFTARCASH_STORE_KEY: cfgData.settings.DAFTARCASH_STORE_KEY || 'YOUR_STORE_KEY_HERE',
            DAFTARCASH_API_KEY: cfgData.settings.DAFTARCASH_API_KEY || 'YOUR_API_KEY_HERE',
            DAFTARCASH_BASE_URL: cfgData.settings.DAFTARCASH_BASE_URL || 'https://daftarcash.com',
            DAFTARCASH_WEBHOOK_SECRET:
              cfgData.settings.DAFTARCASH_WEBHOOK_SECRET || 'SAME AS STORE KEY IF NO SEPARATE SECRET',
            MY_WE_PAY_NUMBER: cfgData.settings.MY_WE_PAY_NUMBER || '01500000000',
          });
        }
      }
    } catch {
      setError('تعذر الاتصال بالخادم');
    } finally {
      setLoading(false);
    }
  }, [onFxUpdated]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setError(null);
    setMessage(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/daftarcash/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settings),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'تعذر حفظ إعدادات DaftarCash');
        return;
      }
      setMessage('تم حفظ إعدادات DaftarCash بنجاح.');
    } catch {
      setError('تعذر حفظ إعدادات DaftarCash');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setTestResult(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/daftarcash/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settings),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      setTestResult({
        ok: Boolean(data.ok),
        text: data.message || (data.ok ? 'الاتصال ناجح بـ DaftarCash' : 'فشل الاتصال بـ DaftarCash'),
      });
    } catch {
      setTestResult({ ok: false, text: 'تعذر اختبار الاتصال بـ DaftarCash' });
    } finally {
      setTestingConn(false);
    }
  };

  const handleRefreshFx = async () => {
    setRefreshingFx(true);
    setError(null);
    setMessage(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/fx/refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { ok?: boolean; fx?: FxRateSnapshot };
      if (data.ok && data.fx) {
        setFx(data.fx);
        onFxUpdated?.(data.fx);
        setMessage(
          data.fx.stale
            ? data.fx.alertMessageAr || 'تعذر تحديث سعر الدولار، تم استخدام آخر سعر'
            : `تم تحديث سعر الدولار بنجاح: 1 USD = ${data.fx.rawApiRate} EGP (المحسوب: ${data.fx.effectiveRate} EGP)`
        );
      }
    } catch {
      setError('تعذر تحديث سعر الدولار، تم استخدام آخر سعر');
    } finally {
      setRefreshingFx(false);
    }
  };

  const handleEmergencyActivate = async (row: AdminPaymentRow) => {
    setMessage(null);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/payments/emergency-activate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          uid: row.uid,
          planId: row.planId,
          orderId: row.orderId,
        }),
      });
      if (!res.ok) {
        setError('تعذر تنفيذ التفعيل الطارئ');
        return;
      }
      setMessage(`تم التفعيل اليدوي الطارئ للطلب ${row.orderId} لمدة 30 يوماً`);
      void loadData();
    } catch {
      setError('تعذر تنفيذ التفعيل الطارئ');
    }
  };

  const handleCancelSubscription = async (row: AdminPaymentRow) => {
    setMessage(null);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/payments/cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ uid: row.uid }),
      });
      if (!res.ok) {
        setError('تعذر إلغاء الاشتراك');
        return;
      }
      setMessage(`تم إلغاء اشتراك المستخدم ${row.customerEmail}`);
      void loadData();
    } catch {
      setError('تعذر إلغاء الاشتراك');
    }
  };

  return (
    <section dir="rtl" className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">
            سعر الدولار اليوم والمدفوعات التلقائية (DaftarCash & USDT TRC20 & Paddle)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            الأسعار بالجنيه المصري الصحيحة (بدون قروش) تتحدث تلقائياً يومياً حسب سعر الدولار.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefreshFx}
            disabled={refreshingFx}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingFx ? 'animate-spin' : ''}`} />
            <span>تحديث سعر الدولار الآن</span>
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            {loading ? '...' : 'تحديث الجدول'}
          </button>
        </div>
      </div>

      {fx?.stale && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{fx.alertMessageAr || 'تعذر تحديث سعر الدولار، تم استخدام آخر سعر'}</span>
        </div>
      )}

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
          {error}
        </div>
      )}

      {fx && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">سعر الدولار (API / المحسوب)</div>
            <div dir="ltr" className="text-lg font-black font-mono text-slate-900 mt-1">
              {fx.rawApiRate} → {fx.effectiveRate} EGP
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Basic ($19)</div>
            <div dir="ltr" className="text-lg font-black font-mono text-emerald-700 mt-1">
              {Math.round(fx.pricesEgp.STARTER).toLocaleString('en-US')} EGP
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Pro ($48)</div>
            <div dir="ltr" className="text-lg font-black font-mono text-emerald-700 mt-1">
              {Math.round(fx.pricesEgp.PRO).toLocaleString('en-US')} EGP
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Agency ($140)</div>
            <div dir="ltr" className="text-lg font-black font-mono text-emerald-700 mt-1">
              {Math.round(fx.pricesEgp.AGENCY).toLocaleString('en-US')} EGP
            </div>
          </div>
        </div>
      )}

      {/* DaftarCash Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="border border-slate-200 bg-slate-50/70 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-extrabold text-slate-900">
              إعدادات بوابة دفتر كاش (DaftarCash Settings) — قابلة للتعديل في أي وقت
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500" dir="ltr">
            Webhook: /api/daftarcash-webhook
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1" dir="ltr">
              DAFTARCASH_STORE_KEY
            </label>
            <input
              type="text"
              dir="ltr"
              value={settings.DAFTARCASH_STORE_KEY}
              onChange={(e) =>
                setSettings((s) => ({ ...s, DAFTARCASH_STORE_KEY: e.target.value }))
              }
              placeholder="YOUR_STORE_KEY_HERE"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1" dir="ltr">
              DAFTARCASH_API_KEY
            </label>
            <input
              type="text"
              dir="ltr"
              value={settings.DAFTARCASH_API_KEY}
              onChange={(e) =>
                setSettings((s) => ({ ...s, DAFTARCASH_API_KEY: e.target.value }))
              }
              placeholder="YOUR_API_KEY_HERE"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1" dir="ltr">
              DAFTARCASH_BASE_URL
            </label>
            <input
              type="url"
              dir="ltr"
              value={settings.DAFTARCASH_BASE_URL}
              onChange={(e) =>
                setSettings((s) => ({ ...s, DAFTARCASH_BASE_URL: e.target.value }))
              }
              placeholder="https://daftarcash.com"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1" dir="ltr">
              DAFTARCASH_WEBHOOK_SECRET
            </label>
            <input
              type="text"
              dir="ltr"
              value={settings.DAFTARCASH_WEBHOOK_SECRET}
              onChange={(e) =>
                setSettings((s) => ({ ...s, DAFTARCASH_WEBHOOK_SECRET: e.target.value }))
              }
              placeholder="SAME AS STORE KEY IF NO SEPARATE SECRET"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1" dir="ltr">
              MY_WE_PAY_NUMBER
            </label>
            <input
              type="tel"
              dir="ltr"
              value={settings.MY_WE_PAY_NUMBER}
              onChange={(e) =>
                setSettings((s) => ({ ...s, MY_WE_PAY_NUMBER: e.target.value }))
              }
              placeholder="01500000000"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingSettings ? 'جاري الحفظ...' : 'حفظ إعدادات DaftarCash'}</span>
          </button>
          <button
            type="button"
            disabled={testingConn}
            onClick={handleTestConnection}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-60"
          >
            <PlugZap className="w-3.5 h-3.5" />
            <span>{testingConn ? 'Testing...' : 'Test DaftarCash Connection'}</span>
          </button>
          {testResult && (
            <span
              className={`text-xs font-bold ${
                testResult.ok ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {testResult.text}
            </span>
          )}
        </div>
      </form>

      {/* Automated Payments Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-2.5 px-3 text-start">الاسم</th>
              <th className="py-2.5 px-3 text-start">الإيميل</th>
              <th className="py-2.5 px-3 text-start">الباقة</th>
              <th className="py-2.5 px-3 text-start">المبلغ</th>
              <th className="py-2.5 px-3 text-start">الطريقة</th>
              <th className="py-2.5 px-3 text-start">TxID</th>
              <th className="py-2.5 px-3 text-start">سعر الدولار</th>
              <th className="py-2.5 px-3 text-start">الحالة</th>
              <th className="py-2.5 px-3 text-start">التاريخ</th>
              <th className="py-2.5 px-3 text-start">طوارئ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payments.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-6 text-center text-slate-500">
                  لا توجد عمليات دفع مسجلة حتى الآن.
                </td>
              </tr>
            ) : (
              payments.map((row) => (
                <tr key={row.orderId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-bold text-slate-900">{row.customerName}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{row.customerEmail}</td>
                  <td className="py-2.5 px-3 font-bold">{row.planNameAr}</td>
                  <td dir="ltr" className="py-2.5 px-3 font-mono font-bold">
                    {row.amount} {row.currency}
                  </td>
                  <td className="py-2.5 px-3">
                    {row.method === 'daftarcash_wallet'
                      ? 'DaftarCash (WE Pay / محافظ)'
                      : row.method === 'paddle_visa'
                        ? 'Paddle Visa'
                        : 'USDT TRC20'}
                  </td>
                  <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-500">
                    {row.txId || '—'}
                  </td>
                  <td dir="ltr" className="py-2.5 px-3 font-mono">
                    {row.fxRateUsed} EGP
                  </td>
                  <td className="py-2.5 px-3 font-bold">
                    {row.status === 'succeeded' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Confirmed
                      </span>
                    ) : row.status === 'expired' || row.status === 'failed' ? (
                      <span className="text-red-700">Failed</span>
                    ) : (
                      <span className="text-amber-700">Pending</span>
                    )}
                  </td>
                  <td dir="ltr" className="py-2.5 px-3 font-mono text-slate-500">
                    {new Date(row.createdAt).toLocaleDateString('en-GB')}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleEmergencyActivate(row)}
                        title="للطوارئ فقط"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 hover:bg-amber-200 font-bold"
                      >
                        <ShieldAlert className="w-3 h-3" />
                        <span>تفعيل يدوي</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelSubscription(row)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-50 text-red-700 hover:bg-red-100 font-bold"
                      >
                        <Ban className="w-3 h-3" />
                        <span>إلغاء اشتراك</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
