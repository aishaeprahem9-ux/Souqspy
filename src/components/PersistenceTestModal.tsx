import React, { useState } from 'react';
import { RefreshCw, X, CheckCircle2, FilePlus2, Database, Copy, Check } from 'lucide-react';
import { collection, doc, getDocFromServer, getDocsFromServer, query, where } from 'firebase/firestore';
import { auth, db } from '../firebase';
import type { FavoriteDoc, Language, UserProfile } from '../types';

export interface LoginAuditState {
  status: 'found_existing' | 'created_new';
  previousLastLogin: unknown;
  checkedAtIso: string;
}

interface PersistenceTestModalProps {
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  favorites: FavoriteDoc[];
  loginAudit: LoginAuditState | null;
  onClose: () => void;
}

export function formatTimestampValue(val: unknown, lang: Language): string {
  if (!val) {
    return lang === 'ar' ? 'لا يوجد' : 'None';
  }
  try {
    if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
      const d = (val as { toDate: () => Date }).toDate();
      return `${d.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')} (${d.toISOString()})`;
    }
    if (val instanceof Date) {
      return `${val.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')} (${val.toISOString()})`;
    }
    if (typeof val === 'string') {
      const parsed = Date.parse(val);
      if (!Number.isNaN(parsed)) {
        const d = new Date(parsed);
        return `${d.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')} (${d.toISOString()})`;
      }
      return val;
    }
    if (typeof val === 'object' && val !== null && 'seconds' in val) {
      const sec = Number((val as { seconds: number }).seconds);
      if (Number.isFinite(sec)) {
        const d = new Date(sec * 1000);
        return `${d.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')} (${d.toISOString()})`;
      }
    }
  } catch {
    // ignore
  }
  return String(val);
}

export const PersistenceTestModal: React.FC<PersistenceTestModalProps> = ({
  lang,
  user,
  isAdmin = false,
  favorites,
  loginAudit,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const [rechecking, setRechecking] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [serverSnapshot, setServerSnapshot] = useState<{
    docExists: boolean;
    serverLastLogin: unknown;
    serverExpiresAt: unknown;
    serverUserId: string | null;
    serverFavoritesCount: number;
    checkedAt: string;
    error?: string;
  } | null>(null);

  const handleCopySouqId = () => {
    const val = user.user_id || user.uid;
    navigator.clipboard?.writeText(val);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleServerRecheck = async () => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    setRechecking(true);
    try {
      const userSnap = await getDocFromServer(doc(db, 'users', user.uid));
      const favsSnap = await getDocsFromServer(
        query(collection(db, 'favorites'), where('userId', '==', user.uid))
      );
      const data = userSnap.exists() ? userSnap.data() : null;
      setServerSnapshot({
        docExists: userSnap.exists(),
        serverLastLogin: data?.last_login ?? null,
        serverExpiresAt: data?.expires_at ?? null,
        serverUserId: (data?.user_id as string) || null,
        serverFavoritesCount: favsSnap.size,
        checkedAt: new Date().toLocaleTimeString(isRtl ? 'ar-EG' : 'en-US'),
      });
    } catch (err) {
      setServerSnapshot({
        docExists: false,
        serverLastLogin: null,
        serverExpiresAt: null,
        serverUserId: null,
        serverFavoritesCount: favorites.length,
        checkedAt: new Date().toLocaleTimeString(isRtl ? 'ar-EG' : 'en-US'),
        error: err instanceof Error ? err.message : 'Server check failed',
      });
    } finally {
      setRechecking(false);
    }
  };

  const isExisting = loginAudit?.status === 'found_existing';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'اختبار حفظ البيانات' : 'Data Persistence Test'}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-emerald-700" />
            <h2 className="text-lg font-extrabold text-slate-900">
              {isRtl ? 'اختبار حفظ البيانات' : 'Data Persistence Verification'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          {/* 1. Fixed Display ID (SOUQ-XXXX) + internal UID */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-500">
                  {isRtl ? 'رقم حسابك الثابت (Display ID):' : 'Your Fixed Account ID:'}
                </div>
                <div className="text-lg font-mono font-extrabold text-emerald-700">
                  {serverSnapshot?.serverUserId || user.user_id || 'جاري التوليد...'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopySouqId}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
              >
                {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ ID' : 'Copy ID'}</span>
              </button>
            </div>
            <div className="text-xs text-slate-600">{user.gmail}</div>
            <div className="text-[11px] font-mono text-slate-400 break-all">
              UID: {user.uid}
            </div>
          </div>

          {/* 2. Found existing vs Created new */}
          <div
            className={`p-3.5 border rounded-xl flex items-start gap-2.5 ${
              isExisting
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {isExisting ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <FilePlus2 className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <div className="font-bold">
                {loginAudit
                  ? isExisting
                    ? isRtl
                      ? 'لقى document قديم محفوظ — فتح نفس الحساب بدون إنشاء حساب جديد'
                      : 'Found existing user document — opened preserved account'
                    : isRtl
                      ? 'لم يجد document قديم — تم إنشاء document جديد لأول مرة'
                      : 'No prior document found — created new user document once'
                  : isRtl
                    ? 'جاري قراءة حالة الدخول...'
                    : 'Reading login audit...'}
              </div>
              <div className="text-xs opacity-80">
                {isRtl
                  ? `الباقة: ${isAdmin ? 'ADMIN (PRO+)' : user.plan} · الرصيد: ${isAdmin || user.ai_unlimited ? '∞ غير محدود' : Number(user.ai_credits || 0).toFixed(2)}`
                  : `Plan: ${isAdmin ? 'ADMIN (PRO+)' : user.plan} · AI Credits: ${isAdmin || user.ai_unlimited ? '∞ Unlimited' : Number(user.ai_credits || 0).toFixed(2)}`}
              </div>
              <div className="text-[11px] font-mono opacity-80">
                expires_at (Timestamp): {formatTimestampValue(serverSnapshot ? serverSnapshot.serverExpiresAt : user.expires_at, lang)}
              </div>
            </div>
          </div>

          {/* 3. Old & New last_login */}
          <div className="grid grid-cols-1 gap-3">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div className="text-xs font-semibold text-slate-500">
                {isRtl ? 'تاريخ last_login القديم (قبل الدخول ده):' : 'Previous last_login (before this sign-in):'}
              </div>
              <div className="font-mono text-xs text-slate-900 break-all">
                {formatTimestampValue(loginAudit?.previousLastLogin, lang)}
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div className="text-xs font-semibold text-slate-500">
                {isRtl ? 'تاريخ last_login الجديد (المسجل دلوقتي):' : 'New last_login (recorded now):'}
              </div>
              <div className="font-mono text-xs text-emerald-800 font-bold break-all">
                {formatTimestampValue(serverSnapshot ? serverSnapshot.serverLastLogin : user.last_login, lang)}
              </div>
            </div>
          </div>

          {/* 4. Favorites count */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                {isRtl ? 'عدد المفضلة المحفوظة في حسابك:' : 'Saved Favorites Count:'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {isRtl ? 'مقروءة مباشرة من قاعدة البيانات' : 'Read directly from database'}
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">
              {serverSnapshot ? serverSnapshot.serverFavoritesCount : favorites.length}
            </div>
          </div>

          {serverSnapshot && (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              {serverSnapshot.error ? (
                <span className="text-red-600">{serverSnapshot.error}</span>
              ) : (
                <span>
                  {isRtl
                    ? `فحص مباشر من السيرفر (${serverSnapshot.checkedAt}): المستند موجود = ${serverSnapshot.docExists ? 'نعم' : 'لا'} · ID = ${serverSnapshot.serverUserId || '-'} · المفضلة = ${serverSnapshot.serverFavoritesCount}`
                    : `Live server check (${serverSnapshot.checkedAt}): Doc exists = ${serverSnapshot.docExists ? 'Yes' : 'No'} · ID = ${serverSnapshot.serverUserId || '-'} · Favorites = ${serverSnapshot.serverFavoritesCount}`}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={handleServerRecheck}
            disabled={rechecking}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rechecking ? 'animate-spin' : ''}`} />
            <span>{rechecking ? (isRtl ? 'جاري الفحص...' : 'Checking...') : isRtl ? 'فحص مباشر من السيرفر الآن' : 'Re-check from Server'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50"
          >
            {isRtl ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
