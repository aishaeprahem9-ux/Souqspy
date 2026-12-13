import React, { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Loader2,
  MessageCircle,
  Package,
  Search,
} from 'lucide-react';
import { searchSuppliersClient } from '../../services/apiClient';
import {
  SUPPLIER_ALL_COUNTRIES_CODE,
  SUPPLIER_SEARCH_CREDIT_COST,
  buildAlibabaFallbackUrl,
  buildGlobalSupplierPlatforms,
  buildNoSupplierMessageAr,
  formatSupplierCredit,
  getEstimatedShippingDaysToCountry,
  getSupplierCountryOption,
  type DiscoveredSupplier,
} from '../../utils/supplierFinder';
import { GlobalCountrySelect } from '../GlobalCountrySelect';
import type { Language, UserProfile } from '../../types';

export interface SupplierFinderPanelProps {
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  onCreditsUpdated?: (nextCredits?: number) => void;
  onSearchActionOverride?: (params: {
    productName: string;
    countryCode: string;
  }) => Promise<{
    ok: boolean;
    productName: string;
    countryCode: string;
    countryNameAr: string;
    suppliers: DiscoveredSupplier[];
    alibabaFallbackUrl: string;
    emptyMessageAr: string | null;
    creditsDeducted: number;
    remainingCredits?: number;
    unlimited?: boolean;
    message?: string;
    error?: string;
  }>;
}

export const SupplierFinderPanel: React.FC<SupplierFinderPanelProps> = ({
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  onCreditsUpdated,
  onSearchActionOverride,
}) => {
  const isRtl = lang === 'ar';
  const unlimitedUser = isAdmin || hasUnlimitedCredits || Boolean(user.ai_unlimited);
  const displayedCredits = liveCredits !== null ? liveCredits : user.ai_credits;

  const [productInput, setProductInput] = useState('');
  const [selectedCountry, setSelectedCountry] = useState<string>(user.country || 'EG');
  const [searching, setSearching] = useState(false);

  const [hasSearched, setHasSearched] = useState(false);
  const [lastSearchedProduct, setLastSearchedProduct] = useState('');
  const [lastSearchedCountry, setLastSearchedCountry] = useState('EG');
  const [suppliers, setSuppliers] = useState<DiscoveredSupplier[]>([]);
  const [emptyMessageAr, setEmptyMessageAr] = useState<string | null>(null);
  const [alibabaUrl, setAlibabaUrl] = useState<string>('https://www.alibaba.com');

  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const runSearch = async (targetProduct: string, targetCountry: string) => {
    const cleanProduct = targetProduct.trim();
    if (!cleanProduct) {
      setBanner({
        type: 'error',
        text: isRtl ? 'اكتب اسم المنتج اللي عايز مورد ليه أولاً' : 'Please enter a product name first',
      });
      return;
    }

    setSearching(true);
    setBanner(null);

    try {
      const res = onSearchActionOverride
        ? await onSearchActionOverride({
            productName: cleanProduct,
            countryCode: targetCountry,
          })
        : await searchSuppliersClient({
            user,
            isAdmin,
            productName: cleanProduct,
            countryCode: targetCountry,
          });

      if (!res.ok) {
        setBanner({
          type: 'error',
          text: res.error || (isRtl ? 'حصل خطأ أثناء البحث عن موردين' : 'Failed to search suppliers'),
        });
        return;
      }

      if (!res.unlimited && typeof res.remainingCredits === 'number') {
        onCreditsUpdated?.(res.remainingCredits);
      }

      setHasSearched(true);
      setLastSearchedProduct(res.productName || cleanProduct);
      setLastSearchedCountry(res.countryCode || targetCountry);
      setSuppliers(res.suppliers);
      setAlibabaUrl(res.alibabaFallbackUrl || buildAlibabaFallbackUrl(cleanProduct));

      if (res.suppliers.length === 0) {
        setEmptyMessageAr(res.emptyMessageAr || buildNoSupplierMessageAr(targetCountry));
        setBanner({
          type: 'info',
          text:
            res.message ||
            (isRtl
              ? 'لم يتم العثور على مورد مطابق — لم يتم خصم أي كريديت'
              : 'No matching suppliers found — 0 credits deducted'),
        });
      } else {
        setEmptyMessageAr(null);
        setBanner({
          type: 'success',
          text:
            res.message ||
            (res.unlimited
              ? `أنت ADMIN - هذه العملية مجانية لك - لو كنت مستخدم عادي كانت هتكلف ${SUPPLIER_SEARCH_CREDIT_COST} كريديت`
              : `تم الخصم ${SUPPLIER_SEARCH_CREDIT_COST} - رصيدك الحالي: ${formatSupplierCredit(res.remainingCredits ?? displayedCredits)}`),
        });
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(productInput, selectedCountry);
  };

  const activeCountryObj = getSupplierCountryOption(selectedCountry);

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Search Header + Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Package className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {isRtl ? 'مكتشف الموردين العرب والعالميين' : 'Arab & Global Supplier Finder'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isRtl
                  ? 'ابحث عن موردين حقيقيين مخصصين حسب المنتج والدولة بسعر الجملة التقريبي وأقل كمية.'
                  : 'Search real wholesale suppliers filtered by product and target country.'}
              </p>
            </div>
          </div>

          <div
            data-testid="supplier-credit-badge"
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
          >
            {unlimitedUser
              ? isRtl
                ? 'الرصيد: ∞ (ADMIN)'
                : 'Credits: ∞ (ADMIN)'
              : isRtl
                ? `الرصيد: ${formatSupplierCredit(displayedCredits)} كريديت`
                : `Credits: ${formatSupplierCredit(displayedCredits)}`}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label
              htmlFor="supplier-product-input"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              {isRtl ? 'اكتب اسم المنتج اللي عايز مورد ليه' : 'Enter the product you want a supplier for'}
            </label>
            <input
              id="supplier-product-input"
              data-testid="supplier-product-input"
              type="text"
              value={productInput}
              onChange={(e) => setProductInput(e.target.value)}
              placeholder={isRtl ? 'مثال: فرشاة ون ستيب' : 'Example: One Step Hair Brush'}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="md:col-span-4">
            <label
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              {isRtl ? 'اختر الدولة (195+ دولة)' : 'Select Country (195+)'}
            </label>
            <GlobalCountrySelect
              value={selectedCountry}
              onChange={(code) => setSelectedCountry(code)}
              lang={lang}
            />
          </div>

          <div className="md:col-span-3 flex flex-col gap-1">
            <button
              type="submit"
              data-testid="supplier-search-btn"
              disabled={searching}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>
                {searching
                  ? isRtl
                    ? 'جاري البحث...'
                    : 'Searching...'
                  : isRtl
                    ? `دوّر على مورد - ${SUPPLIER_SEARCH_CREDIT_COST} كريديت`
                    : `Find Supplier - ${SUPPLIER_SEARCH_CREDIT_COST} credit`}
              </span>
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
          <span>
            {isRtl
              ? `سعر البحث: ${SUPPLIER_SEARCH_CREDIT_COST} كريديت (الدولة: ${activeCountryObj.flag} ${activeCountryObj.nameAr} · شحن تقريبي: ${getEstimatedShippingDaysToCountry(selectedCountry)} أيام)`
              : `Cost: ${SUPPLIER_SEARCH_CREDIT_COST} credits (${activeCountryObj.flag} ${activeCountryObj.nameEn} · est. shipping: ${getEstimatedShippingDaysToCountry(selectedCountry)} days)`}
          </span>
          <span>
            {isRtl
              ? 'لا يتم خصم أي كريديت إذا فشل البحث أو لم تتوفر نتائج مطابقة.'
              : '0 credits charged on failure or empty results.'}
          </span>
        </div>

        {/* Global Supplier Hubs (AliExpress, Alibaba, CJ Dropshipping, Zendrop) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2" data-testid="global-supplier-hubs">
          {buildGlobalSupplierPlatforms(productInput || 'product', selectedCountry).map((hub) => (
            <a
              key={hub.id}
              href={hub.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:border-emerald-400 hover:bg-emerald-50/60 transition-colors"
            >
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 truncate">{hub.name}</div>
                <div className="text-[11px] font-semibold text-emerald-700">
                  {isRtl
                    ? `شحن لـ ${activeCountryObj.nameAr}: ~${hub.shippingDays} أيام`
                    : `To ${activeCountryObj.nameEn}: ~${hub.shippingDays} days`}
                </div>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </a>
          ))}
        </div>

        {banner && (
          <div
            data-testid="supplier-feedback-banner"
            className={`text-sm font-bold rounded-lg p-3 border ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : banner.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            {banner.text}
          </div>
        )}
      </div>

      {/* Results / Empty / Initial State */}
      {!hasSearched ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <Globe className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-800">
            {isRtl
              ? 'اكتب اسم المنتج واختر الدولة واضغط "دوّر على مورد - 0.25 كريديت"'
              : 'Enter a product name, choose a country, and click Find Supplier.'}
          </div>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            {isRtl
              ? 'ستظهر لك نتائج مخصصة للمنتج والدولة المختارة فقط، مع سعر الجملة التقريبي وأقل كمية (MOQ) وروابط التواصل المباشرة.'
              : 'Results are strictly tailored to your product and country selection.'}
          </p>
        </div>
      ) : suppliers.length === 0 ? (
        <div
          data-testid="supplier-empty-state"
          className="bg-amber-50 border border-amber-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-base font-extrabold text-amber-950">
                {emptyMessageAr || buildNoSupplierMessageAr(lastSearchedCountry)}
              </div>
              <p className="text-xs text-amber-800">
                {isRtl
                  ? `لم يتم خصم أي كريديت للبحث عن "${lastSearchedProduct}".`
                  : `No credits were deducted for "${lastSearchedProduct}".`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedCountry(SUPPLIER_ALL_COUNTRIES_CODE)}
              className="px-4 py-2 text-xs font-bold bg-white border border-amber-300 text-amber-900 rounded-lg hover:bg-amber-100"
            >
              {isRtl ? '1) غيّر الدولة إلى كل الدول العربية' : '1) Switch to All Arab Countries'}
            </button>
            <a
              href={alibabaUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isRtl ? '2) جرّب مورد عام: علي بابا' : '2) Try Alibaba Global'}</span>
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-600 px-1">
            <span>
              {isRtl
                ? `نتائج الموردين لـ "${lastSearchedProduct}" في ${getSupplierCountryOption(lastSearchedCountry).flag} ${getSupplierCountryOption(lastSearchedCountry).nameAr} (${suppliers.length})`
                : `Suppliers for "${lastSearchedProduct}" (${suppliers.length})`}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {suppliers.map((sup) => (
              <div
                key={sup.id}
                data-testid="supplier-result-card"
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">{sup.name}</h3>
                      <p className="text-xs font-semibold text-slate-500 mt-0.5">
                        {sup.countryFlag} {sup.countryNameAr}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                      {sup.currency}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{sup.matchedProductNote}</p>

                  <div className="grid grid-cols-3 gap-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <div>
                      <span className="text-slate-500 block">{isRtl ? 'سعر الجملة التقريبي' : 'Est. Wholesale'}</span>
                      <span className="font-extrabold text-emerald-700">{sup.wholesalePriceEstimate}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">{isRtl ? 'مدة التوصيل' : 'Delivery'}</span>
                      <span className="font-bold text-slate-900">{sup.deliveryDays}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">{isRtl ? 'أقل كمية (MOQ)' : 'MOQ'}</span>
                      <span className="font-bold text-slate-900">{sup.moq}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  {sup.whatsappUrl ? (
                    <a
                      href={sup.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      data-testid="supplier-whatsapp-link"
                      className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>
                        {isRtl ? 'تواصل واتساب' : 'WhatsApp'}
                        {sup.whatsappNumber ? ` (${sup.whatsappNumber})` : ''}
                      </span>
                    </a>
                  ) : (
                    <span
                      data-testid="supplier-no-whatsapp"
                      className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-200 text-slate-500 text-xs font-semibold rounded-lg"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'واتساب غير منشور علناً' : 'No Public WhatsApp'}</span>
                    </span>
                  )}

                  <a
                    href={sup.portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    data-testid="supplier-portal-link"
                    className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-900 text-xs font-bold rounded-lg hover:bg-slate-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'فتح المنصة' : 'Open Platform'}</span>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
