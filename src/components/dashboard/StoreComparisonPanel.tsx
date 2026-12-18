import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  Flame,
  Lightbulb,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Store,
  Trash2,
  TrendingDown,
  X,
} from 'lucide-react';
import { addDoc, collection, getDocs, limit, query, serverTimestamp, where } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import { filterRecordsByOwner, stampOwnerFields } from '../../utils/tenantIsolation';
import {
  MAX_COMPARED_COMPETITORS,
  buildCompetitorStoresFromAds,
  buildStoreVsCompetitorComparison,
  formatApifyAgeAr,
  searchCompetitorStores,
  type CompetitorStoreSnapshot,
  type MyStoreSnapshot,
  type StorePlatformId,
} from '../../utils/storeComparison';
import {
  MANUAL_SAVED_SUCCESS_AR,
  computeStoreTotals,
  readStoresFromStorage,
  writeStoresToStorage,
} from '../../utils/manualStores';
import { UniversalStoreConnectSection } from './UniversalStoreConnectSection';
import type { FollowedCompetitorDoc, Language, RealAdDoc, UserProfile } from '../../types';

export interface StoreComparisonPanelProps {
  lang: Language;
  user: UserProfile;
  ads: RealAdDoc[];
  followedCompetitors: FollowedCompetitorDoc[];
  initialMyStoreOverride?: MyStoreSnapshot | null;
  onTrackCompetitorOverride?: (competitor: CompetitorStoreSnapshot) => void;
}

const PLATFORM_LABELS: Record<StorePlatformId, string> = {
  shopify: 'Shopify',
  salla: 'سلة (Salla)',
  zid: 'زد (Zid)',
  woocommerce: 'WooCommerce',
  expandcart: 'ExpandCart',
  youcan: 'YouCan',
  ecomz: 'Ecomz',
  magento: 'Magento',
  opencart: 'OpenCart',
  custom: 'Custom Store',
  other: 'متجر يدوي',
};

export const StoreComparisonPanel: React.FC<StoreComparisonPanelProps> = ({
  lang,
  user,
  ads,
  followedCompetitors,
  initialMyStoreOverride,
  onTrackCompetitorOverride,
}) => {
  const isRtl = lang === 'ar';

  const [customStores, setCustomStores] = useState<MyStoreSnapshot[]>(() => {
    const saved = readStoresFromStorage(user.uid);
    if (initialMyStoreOverride && !saved.some((s) => s.storeId === initialMyStoreOverride.storeId)) {
      return [initialMyStoreOverride, ...saved];
    }
    return saved;
  });

  const [activeStoreId, setActiveStoreId] = useState<string | null>(
    () =>
      initialMyStoreOverride?.storeId ||
      readStoresFromStorage(user.uid)[0]?.storeId ||
      null
  );
  const [editingStore, setEditingStore] = useState<MyStoreSnapshot | null>(null);
  const [viewingStoreId, setViewingStoreId] = useState<string | null>(null);
  const [pendingDeleteStore, setPendingDeleteStore] = useState<MyStoreSnapshot | null>(null);

  const allMyStores = customStores;

  const myStore = useMemo(
    () => allMyStores.find((s) => s.storeId === activeStoreId) || allMyStores[0] || null,
    [allMyStores, activeStoreId]
  );

  const viewingStore = useMemo(
    () => allMyStores.find((s) => s.storeId === viewingStoreId) || null,
    [allMyStores, viewingStoreId]
  );

  const saveCustomStores = useCallback(
    (next: MyStoreSnapshot[]) => {
      setCustomStores(next);
      writeStoresToStorage(user.uid, next);
    },
    [user.uid]
  );

  const upsertStore = useCallback(
    (st: MyStoreSnapshot) => {
      setCustomStores((prev) => {
        const exists = prev.some((c) => c.storeId === st.storeId);
        const next = exists
          ? prev.map((c) => (c.storeId === st.storeId ? st : c))
          : [...prev, st];
        writeStoresToStorage(user.uid, next);
        return next;
      });
      setActiveStoreId(st.storeId);
    },
    [user.uid]
  );

  const handleConfirmDeleteStore = () => {
    if (!pendingDeleteStore) return;
    const targetId = pendingDeleteStore.storeId;
    const targetName = pendingDeleteStore.storeName;
    const next = customStores.filter((c) => c.storeId !== targetId);
    saveCustomStores(next);
    if (activeStoreId === targetId) {
      setActiveStoreId(next[0]?.storeId || null);
    }
    if (viewingStoreId === targetId) {
      setViewingStoreId(null);
    }
    setPendingDeleteStore(null);
    setBanner({
      type: 'info',
      text: isRtl ? `تم حذف المتجر "${targetName}" نهائياً.` : `Store "${targetName}" deleted.`,
    });
  };

  const handleDeleteProductFromStore = (storeId: string, productId: string) => {
    const next = customStores.map((st) => {
      if (st.storeId !== storeId) return st;
      const updatedProducts = st.products.filter((p) => p.id !== productId);
      return {
        ...st,
        products: updatedProducts,
        productsCount: updatedProducts.length,
        lastSyncedAt: new Date().toISOString(),
      };
    });
    saveCustomStores(next);
    setBanner({
      type: 'info',
      text: isRtl ? 'تم حذف المنتج من المتجر.' : 'Product removed from store.',
    });
  };

  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  // Add / Edit Manual Store Modal
  const [showConnectModal, setShowConnectModal] = useState(false);

  // Competitor Comparison Selection (up to 3)
  const [showCompetitorPicker, setShowCompetitorPicker] = useState(false);
  const [competitorQuery, setCompetitorQuery] = useState('');
  const [selectedCompetitorIds, setSelectedCompetitorIds] = useState<string[]>([]);
  const [activeCompetitorId, setActiveCompetitorId] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);
  const [liveApifyAds, setLiveApifyAds] = useState<RealAdDoc[] | null>(null);
  const [syncingApify, setSyncingApify] = useState(false);

  useEffect(() => {
    const saved = readStoresFromStorage(user.uid);
    const merged =
      initialMyStoreOverride && !saved.some((s) => s.storeId === initialMyStoreOverride.storeId)
        ? [initialMyStoreOverride, ...saved]
        : saved;
    setCustomStores(merged);
    setActiveStoreId(initialMyStoreOverride?.storeId || saved[0]?.storeId || null);
    setViewingStoreId(null);
    setEditingStore(null);
    setPendingDeleteStore(null);
    setLiveApifyAds(null);
    setSelectedCompetitorIds([]);
    setActiveCompetitorId(null);
    setBanner(null);
  }, [user.uid, initialMyStoreOverride]);

  const effectiveAds = liveApifyAds ?? ads;
  const allCompetitors = useMemo(
    () => buildCompetitorStoresFromAds(effectiveAds),
    [effectiveAds]
  );

  const handleSyncApifyAds = useCallback(async () => {
    if (syncingApify) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    setSyncingApify(true);
    setBanner(null);
    try {
      const snap = await getDocs(
        query(collection(db, 'ads'), where('userId', '==', auth.currentUser.uid), limit(120))
      );
      const fresh = filterRecordsByOwner(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RealAdDoc, 'id'>),
        })),
        auth.currentUser.uid
      );
      setLiveApifyAds(fresh);
      if (fresh.length === 0) {
        setBanner({
          type: 'error',
          text: 'لا توجد بيانات حقيقية لهذا المنافس حالياً، جرب منافس تاني',
        });
      } else {
        setBanner({
          type: 'success',
          text: isRtl
            ? `تم تحديث الإعلانات الحقيقية (${fresh.length} إعلان).`
            : `Refreshed real ads (${fresh.length} ads).`,
        });
      }
    } catch {
      setBanner({
        type: 'error',
        text: isRtl
          ? 'تعذر تحديث البيانات الحقيقية من قاعدة البيانات حالياً. لن يتم توليد بيانات وهمية.'
          : 'Failed to refresh real data from database. No fake data will be generated.',
      });
    } finally {
      setSyncingApify(false);
    }
  }, [syncingApify, isRtl, user.uid]);

  const filteredCompetitors = useMemo(
    () => searchCompetitorStores(allCompetitors, competitorQuery),
    [allCompetitors, competitorQuery]
  );

  const selectedCompetitors = useMemo(
    () =>
      selectedCompetitorIds
        .map((id) => allCompetitors.find((c) => c.id === id))
        .filter((c): c is CompetitorStoreSnapshot => Boolean(c)),
    [allCompetitors, selectedCompetitorIds]
  );

  const activeCompetitor = useMemo(
    () =>
      selectedCompetitors.find((c) => c.id === activeCompetitorId) ||
      selectedCompetitors[0] ||
      null,
    [selectedCompetitors, activeCompetitorId]
  );

  const comparison = useMemo(() => {
    if (!myStore || !activeCompetitor) return null;
    return buildStoreVsCompetitorComparison(myStore, activeCompetitor);
  }, [myStore, activeCompetitor]);

  const handleToggleCompetitor = (comp: CompetitorStoreSnapshot) => {
    if (selectedCompetitorIds.includes(comp.id)) {
      const next = selectedCompetitorIds.filter((id) => id !== comp.id);
      setSelectedCompetitorIds(next);
      if (activeCompetitorId === comp.id) setActiveCompetitorId(next[0] || null);
      return;
    }
    if (selectedCompetitorIds.length >= MAX_COMPARED_COMPETITORS) {
      setBanner({
        type: 'error',
        text: isRtl
          ? `يمكنك مقارنة ما يصل إلى ${MAX_COMPARED_COMPETITORS} منافسين في نفس الوقت.`
          : `You can compare up to ${MAX_COMPARED_COMPETITORS} competitors at once.`,
      });
      return;
    }
    const next = [...selectedCompetitorIds, comp.id];
    setSelectedCompetitorIds(next);
    setActiveCompetitorId(comp.id);
    setShowCompetitorPicker(false);
  };

  const isCompetitorTracked = (comp: CompetitorStoreSnapshot) =>
    followedCompetitors.some(
      (f) => f.competitor_name.trim().toLowerCase() === comp.pageName.trim().toLowerCase()
    );

  const handleTrackCompetitor = async (comp: CompetitorStoreSnapshot) => {
    if (onTrackCompetitorOverride) {
      onTrackCompetitorOverride(comp);
      setBanner({
        type: 'success',
        text: isRtl
          ? `تم إضافة "${comp.pageName}" للتتبع — سيصلك تنبيه عند إطلاق أي منتج أو إعلان جديد.`
          : `Tracking "${comp.pageName}" for new products and ads.`,
      });
      return;
    }
    if (isCompetitorTracked(comp)) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    setTrackingId(comp.id);
    try {
      await addDoc(
        collection(db, 'followed_competitors'),
        stampOwnerFields(
          {
            competitor_name: comp.pageName.slice(0, 120),
            platform: comp.platform,
            country: comp.country,
            created_at: serverTimestamp(),
          },
          user.uid
        )
      );
      setBanner({
        type: 'success',
        text: isRtl
          ? `تم تفعيل تتبع "${comp.pageName}" بنجاح.`
          : `Started tracking "${comp.pageName}".`,
      });
    } catch {
      setBanner({
        type: 'error',
        text: isRtl ? 'تعذر حفظ تتبع المنافس، حاول مرة أخرى.' : 'Failed to track competitor.',
      });
    } finally {
      setTrackingId(null);
    }
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Store className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {isRtl ? 'متجري ومقارنة المنافسين' : 'My Store vs Competitor Stores'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {isRtl
                  ? 'اربط متجرك الحقيقي بخصوصية كاملة وقارن منتجاتك وأسعارك وإعلاناتك مع حتى 3 متاجر منافسة.'
                  : 'Privately connect your real store and compare products, pricing, and ads against up to 3 competitors.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="open-connect-store-btn"
              onClick={() => {
                setEditingStore(null);
                setShowConnectModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 text-white text-xs sm:text-sm font-bold rounded-lg hover:bg-emerald-700"
            >
              <Plus className="w-4 h-4" />
              <span>{isRtl ? '+ إضافة متجر' : '+ Add Store'}</span>
            </button>

            <button
              type="button"
              data-testid="open-compare-competitor-btn"
              onClick={() => setShowCompetitorPicker(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-900 text-white text-xs sm:text-sm font-bold rounded-lg hover:bg-slate-800"
            >
              <Search className="w-4 h-4" />
              <span>
                {isRtl
                  ? `+ قارن بمنافس (${selectedCompetitors.length}/${MAX_COMPARED_COMPETITORS})`
                  : `+ Compare Competitor (${selectedCompetitors.length}/${MAX_COMPARED_COMPETITORS})`}
              </span>
            </button>
          </div>
        </div>

        {/* Privacy Notice */}
        <div className="mt-4 flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>
            {isRtl
              ? 'بيانات متجرك (الطلبات والإيرادات) خاصة بك وحدك ولا يراها أي مستخدم أو منافس. بيانات المنافسين تُجمع فقط من الإعلانات العامة.'
              : 'Your private orders and revenue are strictly owner-only. Competitor metrics come solely from public ads.'}
          </span>
        </div>

        {banner && (
          <div
            data-testid="stores-banner"
            className={`mt-4 flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm font-bold ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : banner.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="text-current opacity-70">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Multiple Store Switcher */}
      {allMyStores.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-600">
            {isRtl ? `متاجري (${allMyStores.length}):` : `My Stores (${allMyStores.length}):`}
          </span>
          {allMyStores.map((st) => (
            <button
              key={st.storeId}
              type="button"
              onClick={() => setActiveStoreId(st.storeId)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg border ${
                myStore?.storeId === st.storeId
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {st.storeName} ({st.platformLabel || PLATFORM_LABELS[st.platform]})
            </button>
          ))}
        </div>
      )}

      {/* Always-visible inline Manual / CSV Add section */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
              {isRtl ? 'إضافة متجر ومنتجات (يدوي / CSV)' : 'Add Store & Products (Manual / CSV)'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isRtl
                ? 'أضف منتجاتك يدوياً أو الصق صفوف CSV / Excel — يتم الحفظ فوراً وبشكل دائم.'
                : 'Add products manually or paste CSV / Excel rows — saved immediately and persistently.'}
            </p>
          </div>
        </div>
        <UniversalStoreConnectSection
          isRtl={isRtl}
          defaultCountry={user.country || 'EG'}
          defaultCurrency="EGP"
          existingStore={null}
          onStoreSaved={(saved, msg) => {
            upsertStore(saved);
            setBanner({
              type: 'success',
              text: msg || (isRtl ? MANUAL_SAVED_SUCCESS_AR : 'Product saved'),
            });
          }}
        />
      </div>

      {/* متاجرك (Saved Stores List) */}
      <div data-testid="saved-stores-section" className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
            {isRtl ? `متاجرك (${allMyStores.length})` : `Your Stores (${allMyStores.length})`}
          </h3>
        </div>

        {allMyStores.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center text-sm text-slate-500">
            {isRtl
              ? 'لا توجد متاجر محفوظة بعد. أضف منتجاً يدوياً أو استورد ملف CSV بالأعلى.'
              : 'No saved stores yet. Add a product manually or import CSV above.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {allMyStores.map((st) => {
              const totals = computeStoreTotals(st);
              const isSelected = myStore?.storeId === st.storeId;
              return (
                <div
                  key={st.storeId}
                  data-testid={`saved-store-card-${st.storeId}`}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    isSelected
                      ? 'bg-emerald-50/60 border-emerald-400'
                      : 'bg-slate-50/60 border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="text-base font-extrabold text-slate-900">{st.storeName}</h4>
                      <p className="text-xs text-slate-500 font-mono" dir="ltr">
                        {st.domain}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-white border border-slate-200 text-slate-700">
                      {st.connectionMethod === 'csv_import' ? 'CSV / Excel' : isRtl ? 'إضافة يدوية' : 'Manual'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                      <span className="text-slate-500 block">
                        {isRtl ? 'عدد المنتجات' : 'Products'}
                      </span>
                      <span className="text-base font-extrabold text-slate-900">
                        {totals.productsCount}
                      </span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                      <span className="text-slate-500 block">
                        {isRtl ? 'إجمالي المخزون' : 'Total Stock'}
                      </span>
                      <span className="text-base font-extrabold text-emerald-700">
                        {totals.totalStock}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      data-testid={`view-store-btn-${st.storeId}`}
                      onClick={() => {
                        setActiveStoreId(st.storeId);
                        setViewingStoreId(st.storeId);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'عرض' : 'View'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingStore(st);
                        setShowConnectModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-800 text-xs font-bold rounded-lg hover:bg-slate-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'تعديل / إضافة' : 'Edit / Add'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`delete-store-btn-${st.storeId}`}
                      onClick={() => setPendingDeleteStore(st)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-red-200 text-red-700 text-xs font-bold rounded-lg hover:bg-red-50 ms-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'حذف' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Store Products Drawer / View Panel */}
      {viewingStore && (
        <div
          data-testid="viewing-store-products-panel"
          className="bg-white border-2 border-emerald-500 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {isRtl
                  ? `منتجات متجر: ${viewingStore.storeName} (${viewingStore.products.length})`
                  : `Products for: ${viewingStore.storeName} (${viewingStore.products.length})`}
              </h3>
              <p className="text-xs text-slate-500 font-mono" dir="ltr">
                {viewingStore.domain}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setViewingStoreId(null)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {viewingStore.products.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              {isRtl ? 'لا توجد منتجات في هذا المتجر.' : 'No products in this store.'}
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 text-xs">
                    <th className="p-3 text-start font-extrabold">{isRtl ? 'اسم المنتج' : 'Product'}</th>
                    <th className="p-3 text-center font-extrabold">{isRtl ? 'السعر' : 'Price'}</th>
                    <th className="p-3 text-center font-extrabold">{isRtl ? 'المخزون' : 'Stock'}</th>
                    <th className="p-3 text-center font-extrabold">{isRtl ? 'الرابط' : 'Link'}</th>
                    <th className="p-3 text-center font-extrabold">{isRtl ? 'إجراء' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewingStore.products.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          {p.imageUrl && (
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0"
                            />
                          )}
                          <span>{p.name}</span>
                        </div>
                      </td>
                      <td className="p-3 text-center font-bold text-emerald-700">
                        {p.price} {p.currency || viewingStore.currency}
                      </td>
                      <td className="p-3 text-center font-bold text-slate-800">{p.stock ?? 0}</td>
                      <td className="p-3 text-center">
                        {p.productUrl ? (
                          <a
                            href={p.productUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-bold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{isRtl ? 'فتح' : 'Open'}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteProductFromStore(viewingStore.storeId, p.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold text-red-700 bg-red-50 rounded hover:bg-red-100"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isRtl ? 'حذف' : 'Delete'}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Selected Competitors Pills */}
      {selectedCompetitors.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {selectedCompetitors.map((comp) => (
            <div
              key={comp.id}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                activeCompetitor?.id === comp.id
                  ? 'bg-orange-600 text-white border-orange-600'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
              onClick={() => setActiveCompetitorId(comp.id)}
            >
              <span>{comp.pageName}</span>
              <button
                type="button"
                aria-label={`Remove ${comp.pageName}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleCompetitor(comp);
                }}
                className="opacity-80 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Comparison Dashboard (MY STORE VS COMPETITOR) */}
      {myStore && comparison && activeCompetitor && (
        <div className="space-y-6" data-testid="store-comparison-dashboard">
          {/* Verified Apify Data Source Badge + Verification Log */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                data-testid="apify-source-badge"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  مصدر البيانات: إعلانات حقيقية ومحدثة - آخر تحديث:{' '}
                  {formatApifyAgeAr(comparison.dataSourceLog.ageMinutes)}
                </span>
              </div>

              <button
                type="button"
                data-testid="sync-apify-competitor-btn"
                onClick={() => void handleSyncApifyAds()}
                disabled={syncingApify}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 text-slate-800 text-xs font-bold rounded-lg hover:bg-slate-100 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingApify ? 'animate-spin' : ''}`} />
                <span>{syncingApify ? 'جاري المزامنة...' : 'مزامنة'}</span>
              </button>
            </div>

            <div
              data-testid="apify-verification-log"
              className="text-xs font-mono text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2"
              dir="ltr"
            >
              Total ads found: {comparison.dataSourceLog.totalAdsFoundInApify} ads, Last sync:{' '}
              {new Date(comparison.dataSourceLog.lastSyncIso).toLocaleString('en-US')}
            </div>

            {comparison.dataSourceLog.isStaleOver24h && (
              <div
                data-testid="apify-stale-warning"
                className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-300 rounded-lg px-3.5 py-2.5 text-xs font-bold text-amber-900"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>بيانات المنافس قديمة، اضغط مزامنة لتحديثها</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSyncApifyAds()}
                  disabled={syncingApify}
                  className="px-3 py-1 bg-amber-600 text-white rounded-md hover:bg-amber-700 disabled:opacity-50"
                >
                  {syncingApify ? 'جاري المزامنة...' : 'مزامنة الآن'}
                </button>
              </div>
            )}
          </div>

          {/* Side-by-side Header Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* My Store Card (Green) */}
            <div className="bg-emerald-50 border-2 border-emerald-500 rounded-xl p-5 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-emerald-700 block">
                  {isRtl ? 'متجري' : 'My Store'}
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">{myStore.storeName}</h3>
                <p className="text-xs text-slate-600 font-mono" dir="ltr">
                  {myStore.domain}
                </p>
              </div>
              <div className="text-end">
                <span className="text-xs text-slate-500 block">{isRtl ? 'المنتجات' : 'Products'}</span>
                <span className="text-2xl font-black text-emerald-700">{myStore.productsCount}</span>
              </div>
            </div>

            {/* Competitor Card (Orange/Red) */}
            <div className="bg-orange-50 border-2 border-orange-500 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-orange-700">
                    {isRtl ? 'متجر المنافس' : 'Competitor Store'}
                  </span>
                  {activeCompetitor.growthBadge === 'expanding' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black rounded bg-orange-600 text-white">
                      <Flame className="w-3 h-3" />
                      {isRtl ? 'بيوسع 🔥' : 'EXPANDING'}
                    </span>
                  )}
                  {activeCompetitor.growthBadge === 'stopping' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black rounded bg-red-100 text-red-800 border border-red-300">
                      <TrendingDown className="w-3 h-3" />
                      {isRtl ? 'بيوقف' : 'STOPPING'}
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-extrabold text-slate-900">{activeCompetitor.pageName}</h3>
                <p className="text-xs text-slate-600 font-mono" dir="ltr">
                  {activeCompetitor.domain || activeCompetitor.platform}
                </p>
              </div>

              <button
                type="button"
                data-testid="track-competitor-btn"
                onClick={() => void handleTrackCompetitor(activeCompetitor)}
                disabled={trackingId === activeCompetitor.id || isCompetitorTracked(activeCompetitor)}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-orange-600 text-white text-xs font-bold rounded-lg hover:bg-orange-700 disabled:bg-emerald-600"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>
                  {isCompetitorTracked(activeCompetitor)
                    ? isRtl
                      ? 'متابَع'
                      : 'Tracking'
                    : isRtl
                      ? 'تتبع هذا المنافس'
                      : 'Track This Competitor'}
                </span>
              </button>
            </div>
          </div>

          {/* Recommendations Calculated From REAL Apify Data Only */}
          <div
            data-testid="ai-recommendations-box"
            className="bg-slate-900 text-white rounded-xl p-5 sm:p-6 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-extrabold">
                  {isRtl
                    ? 'توصيات محسوبة من بيانات حقيقية ومحدثة فقط'
                    : 'Recommendations Calculated Strictly From Real Data'}
                </h3>
              </div>
              <span className="text-[11px] font-bold text-emerald-300">
                {isRtl ? 'بدون أي بيانات مُختلَقة' : 'Zero fabricated data'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {comparison.aiInsightsAr.map((insight, idx) => (
                <div
                  key={idx}
                  className="bg-slate-800 border border-slate-700 rounded-lg p-3.5 flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed"
                >
                  <Lightbulb className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{insight}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Side-by-Side Comparison Table (Desktop) with [الدليل] Column */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 text-xs">
                  <th className="p-3.5 text-start font-extrabold">{isRtl ? 'متجري' : 'My Store'}</th>
                  <th className="p-3.5 text-center font-extrabold">{isRtl ? 'وجه المقارنة' : 'Metric'}</th>
                  <th className="p-3.5 text-end font-extrabold">
                    {isRtl ? `متجر المنافس (${activeCompetitor.pageName})` : activeCompetitor.pageName}
                  </th>
                  <th className="p-3.5 text-center font-extrabold">{isRtl ? 'الدليل' : 'Evidence'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparison.metricRows.map((row) => (
                  <tr key={row.id}>
                    <td
                      className={`p-3.5 font-bold ${
                        row.winner === 'mine'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'text-slate-800'
                      }`}
                    >
                      {row.myValueDisplay}
                      {row.winner === 'mine' && <Check className="inline w-4 h-4 ms-1.5" />}
                    </td>
                    <td className="p-3.5 text-center text-xs font-bold text-slate-600 bg-slate-50/50">
                      {isRtl ? row.labelAr : row.labelEn}
                    </td>
                    <td
                      className={`p-3.5 text-end font-bold ${
                        row.winner === 'competitor'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'text-slate-800'
                      }`}
                    >
                      {row.winner === 'competitor' && <Check className="inline w-4 h-4 me-1.5" />}
                      {row.competitorValueDisplay}
                    </td>
                    <td className="p-3.5 text-center">
                      {row.evidenceAdUrl ? (
                        <a
                          href={row.evidenceAdUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-emerald-50 text-slate-800 hover:text-emerald-800 text-xs font-bold border border-slate-200 whitespace-nowrap"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>شوف الإعلان الأصلي</span>
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-400">لا يوجد رابط</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (Zero horizontal scroll) */}
          <div className="md:hidden space-y-2.5">
            {comparison.metricRows.map((row) => (
              <div key={row.id} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-slate-600">
                    {isRtl ? row.labelAr : row.labelEn}
                  </div>
                  {row.evidenceAdUrl && (
                    <a
                      href={row.evidenceAdUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>شوف الإعلان الأصلي</span>
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                  <div
                    className={`rounded-lg p-2.5 border ${
                      row.winner === 'mine'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <span className="text-[10px] text-slate-500 block">{isRtl ? 'متجري' : 'Mine'}</span>
                    {row.myValueDisplay}
                  </div>
                  <div
                    className={`rounded-lg p-2.5 border ${
                      row.winner === 'competitor'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <span className="text-[10px] text-slate-500 block">{isRtl ? 'المنافس' : 'Competitor'}</span>
                    {row.competitorValueDisplay}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Same-Product Price Comparison */}
          {comparison.priceComparisons.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-base font-extrabold text-slate-900">
                {isRtl ? 'مقارنة الأسعار لنفس المنتجات' : 'Price Comparison (Same Products)'}
              </h3>
              <div className="space-y-2">
                {comparison.priceComparisons.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 rounded-lg p-3 text-xs sm:text-sm"
                  >
                    <span className="font-bold text-slate-900">{item.productName}</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-bold text-emerald-700">
                        {isRtl ? 'متجري:' : 'Mine:'} {item.myPrice} {item.currency}
                      </span>
                      <span className="font-bold text-orange-700">
                        {isRtl ? 'المنافس:' : 'Comp:'} {item.competitorPrice} {item.currency}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-black text-xs ${
                          item.badge === 'cheaper'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.badge === 'pricier'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.badge === 'cheaper'
                          ? isRtl
                            ? `أرخص (${Math.abs(item.difference)})`
                            : `Cheaper (${Math.abs(item.difference)})`
                          : item.badge === 'pricier'
                            ? isRtl
                              ? `أغلى (+${item.difference})`
                              : `Pricier (+${item.difference})`
                            : isRtl
                              ? 'متساوي'
                              : 'Equal'}
                      </span>
                      {item.evidenceAdUrl && (
                        <a
                          href={item.evidenceAdUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>شوف الإعلان الأصلي</span>
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* New Products Opportunities (14 days) & Missing Products */}
          {comparison.missingProducts.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-base font-extrabold text-slate-900">
                {isRtl
                  ? `منتجات غير موجودة في متجرك (${comparison.missingProducts.length})`
                  : `Products Missing From Your Store (${comparison.missingProducts.length})`}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {comparison.missingProducts.map((prod) => (
                  <div
                    key={prod.key}
                    className={`rounded-xl border p-4 space-y-2 ${
                      prod.isNewLast14Days
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-extrabold text-slate-900">{prod.name}</h4>
                      {prod.isNewLast14Days && (
                        <span className="shrink-0 px-2 py-0.5 text-[10px] font-black rounded bg-amber-600 text-white">
                          {isRtl ? 'فرصة - منتج جديد عند المنافس' : 'NEW OPPORTUNITY'}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
                      <span>
                        {isRtl ? `بدأ منذ ${prod.firstSeenDaysAgo} يوم` : `${prod.firstSeenDaysAgo}d ago`}
                      </span>
                      {prod.price ? (
                        <span className="font-bold text-slate-900">
                          {prod.price} {prod.currency}
                        </span>
                      ) : null}
                      <span>{prod.adCount} {isRtl ? 'إعلان' : 'ads'}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {prod.evidenceAdUrl && (
                        <a
                          href={prod.evidenceAdUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 hover:text-emerald-700 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>شوف الإعلان الأصلي</span>
                        </a>
                      )}
                      {prod.productUrl && (
                        <a
                          href={prod.productUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{isRtl ? 'عرض صفحة المنتج' : 'View Product'}</span>
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Store Modal (Manual / CSV ONLY) */}
      {showConnectModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  {editingStore
                    ? isRtl
                      ? `تعديل متجر: ${editingStore.storeName}`
                      : `Edit Store: ${editingStore.storeName}`
                    : isRtl
                      ? 'إضافة متجر جديد (يدوي / CSV)'
                      : 'Add New Store (Manual / CSV)'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isRtl
                    ? 'إضافة يدوية أو استيراد صفوف CSV / Excel فقط.'
                    : 'Manual product entry or CSV / Excel import only.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowConnectModal(false);
                  setEditingStore(null);
                }}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <UniversalStoreConnectSection
              isRtl={isRtl}
              defaultCountry={user.country || 'EG'}
              defaultCurrency={editingStore?.currency || 'EGP'}
              existingStore={editingStore}
              onStoreSaved={(saved, msg) => {
                upsertStore(saved);
                setEditingStore(null);
                setShowConnectModal(false);
                setBanner({
                  type: 'success',
                  text: msg || (isRtl ? MANUAL_SAVED_SUCCESS_AR : 'Product saved'),
                });
              }}
            />
          </div>
        </div>
      )}

      {/* In-App Delete Store Confirmation Modal */}
      {pendingDeleteStore && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            data-testid="delete-store-confirm-modal"
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {isRtl ? 'تأكيد حذف المتجر' : 'Confirm Delete Store'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  {isRtl
                    ? `هل أنت متأكد من حذف متجر "${pendingDeleteStore.storeName}" وجميع منتجاته (${pendingDeleteStore.products.length}) نهائياً؟`
                    : `Are you sure you want to permanently delete "${pendingDeleteStore.storeName}" and all ${pendingDeleteStore.products.length} products?`}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeleteStore(null)}
                className="px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="confirm-delete-store-btn"
                onClick={handleConfirmDeleteStore}
                className="px-4 py-2 text-xs sm:text-sm font-bold text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                {isRtl ? 'نعم، احذف' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Competitor Picker Modal */}
      {showCompetitorPicker && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                {isRtl ? 'اختر متجر منافس للمقارنة (حتى 3)' : 'Select Competitor Store (Max 3)'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCompetitorPicker(false)}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              type="text"
              data-testid="competitor-store-search-input"
              value={competitorQuery}
              onChange={(e) => setCompetitorQuery(e.target.value)}
              placeholder={
                isRtl
                  ? 'ابحث باسم الصفحة، دومين المتجر، أو اسم المنتج...'
                  : 'Search by page name, store domain, or product...'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {filteredCompetitors.length === 0 ? (
                <div
                  data-testid="competitor-empty-apify-state"
                  className="text-center py-8 px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 space-y-2"
                >
                  <AlertCircle className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-sm font-extrabold text-slate-800">
                    لا توجد بيانات حقيقية لهذا المنافس حالياً، جرب منافس تاني
                  </p>
                  <p className="text-xs text-slate-500">
                    {isRtl
                      ? 'لا يتم توليد بيانات منافسين بالذكاء الاصطناعي — المقارنة تعتمد حصرياً على الإعلانات الحقيقية.'
                      : 'No AI-generated competitor data is used — comparison relies strictly on real ads.'}
                  </p>
                </div>
              ) : (
                filteredCompetitors.map((comp) => {
                  const chosen = selectedCompetitorIds.includes(comp.id);
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => handleToggleCompetitor(comp)}
                      className={`w-full text-start p-3 rounded-xl border flex items-center justify-between gap-3 ${
                        chosen
                          ? 'bg-orange-50 border-orange-400'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-sm text-slate-900">{comp.pageName}</div>
                        <div className="text-xs text-slate-500">
                          {comp.domain || comp.platform} · {comp.totalActiveAds}{' '}
                          {isRtl ? 'إعلان نشط' : 'active ads'} · {comp.productDiversity}{' '}
                          {isRtl ? 'منتج' : 'products'}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 text-xs font-bold rounded ${
                          chosen ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {chosen ? (isRtl ? 'مختار' : 'Selected') : isRtl ? 'اختيار' : 'Select'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
