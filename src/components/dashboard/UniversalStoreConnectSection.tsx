import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  OTHER_STORE_PLATFORMS,
  downloadExcelTemplateCsv,
} from '../../utils/universalStore';
import {
  MANUAL_REQUIRED_ERROR_AR,
  MANUAL_SAVED_SUCCESS_AR,
  formatImportedCountMessageAr,
  parseCsvRowsStrict,
  validateManualProductInput,
} from '../../utils/manualStores';
import type {
  MyStoreSnapshot,
  StorePlatformId,
  SyncedStoreProduct,
} from '../../utils/storeComparison';

interface UniversalStoreConnectSectionProps {
  isRtl: boolean;
  defaultCurrency?: string;
  defaultCountry?: string;
  existingStore?: MyStoreSnapshot | null;
  onStoreSaved: (store: MyStoreSnapshot, message?: string) => void;
}

export const UniversalStoreConnectSection: React.FC<UniversalStoreConnectSectionProps> = ({
  isRtl,
  defaultCurrency = 'EGP',
  defaultCountry = 'EG',
  existingStore = null,
  onStoreSaved,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedPlatform, setSelectedPlatform] = useState<StorePlatformId>(
    existingStore?.platform &&
      OTHER_STORE_PLATFORMS.some((p) => p.id === existingStore.platform)
      ? existingStore.platform
      : 'custom'
  );
  const [storeName, setStoreName] = useState(existingStore?.storeName || '');
  const [storeDomain, setStoreDomain] = useState(existingStore?.domain || '');
  const [currency, setCurrency] = useState(existingStore?.currency || defaultCurrency);

  // Strictly ONLY 2 tabs: 'manual' ("إضافة يدوية") and 'csv' ("CSV / Excel")
  const [method, setMethod] = useState<'manual' | 'csv'>(
    existingStore?.connectionMethod === 'csv_import' ? 'csv' : 'manual'
  );

  // Unified products list (both manual additions and CSV imports append here)
  const [products, setProducts] = useState<SyncedStoreProduct[]>(
    existingStore?.products ? [...existingStore.products] : []
  );

  // Manual product inputs
  const [mName, setMName] = useState('');
  const [mPrice, setMPrice] = useState('');
  const [mStock, setMStock] = useState('');
  const [mImage, setMImage] = useState('');
  const [mLink, setMLink] = useState('');

  // CSV / Excel paste box
  const [csvText, setCsvText] = useState('');

  // Feedback states
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lineErrors, setLineErrors] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activePlatformLabel =
    OTHER_STORE_PLATFORMS.find((p) => p.id === selectedPlatform)?.label || 'Custom Store';

  const buildSnapshot = (
    productList: SyncedStoreProduct[],
    connectionMethod: 'manual' | 'csv_import'
  ): MyStoreSnapshot => {
    const cleanName = storeName.trim() || (isRtl ? 'متجري اليدوي' : 'My Manual Store');
    const cleanDomain =
      storeDomain.trim() || `${cleanName.toLowerCase().replace(/\s+/g, '-')}.local`;
    return {
      storeId:
        existingStore?.storeId ||
        `man_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      platform: selectedPlatform,
      platformLabel: activePlatformLabel,
      connectionMethod,
      storeName: cleanName,
      domain: cleanDomain,
      logoUrl: null,
      currency,
      country: defaultCountry,
      status: 'connected',
      lastSyncedAt: new Date().toISOString(),
      productsCount: productList.length,
      products: productList,
      ordersLast7Days: existingStore?.ordersLast7Days ?? 0,
      ordersLast30Days: existingStore?.ordersLast30Days ?? 0,
      revenueLast7Days: existingStore?.revenueLast7Days ?? 0,
      revenueLast30Days: existingStore?.revenueLast30Days ?? 0,
      lastOrderAt: existingStore?.lastOrderAt ?? null,
    };
  };

  const handleAddManualProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLineErrors([]);
    setSuccessMsg(null);

    const validated = validateManualProductInput(
      {
        name: mName,
        priceRaw: mPrice,
        stockRaw: mStock,
        imageUrl: mImage,
        productUrl: mLink,
        currency,
      },
      products.length
    );

    if (!validated.ok || !validated.value) {
      setErrorMsg(validated.error || MANUAL_REQUIRED_ERROR_AR);
      return;
    }

    setProducts((prev) => [...prev, validated.value!]);
    setMName('');
    setMPrice('');
    setMStock('');
    setMImage('');
    setMLink('');
    setSuccessMsg(isRtl ? 'تمت إضافة المنتج للقائمة — اضغط «حفظ المتجر والمنتجات» للتثبيت.' : 'Product added to list — click Save to persist.');
  };

  const handleImportCsvText = () => {
    setErrorMsg(null);
    setLineErrors([]);
    setSuccessMsg(null);

    if (!csvText.trim()) {
      setErrorMsg(
        isRtl
          ? 'الصق صفوف المنتجات أولاً (الاسم, السعر, المخزون)'
          : 'Paste product rows first (Name, Price, Stock)'
      );
      return;
    }

    const parsed = parseCsvRowsStrict(csvText, currency);

    if (parsed.errors.length > 0) {
      setLineErrors(parsed.errors.map((err) => err.message));
    }

    if (parsed.products.length === 0) {
      setErrorMsg(
        parsed.errors.length > 0
          ? isRtl
            ? 'لم يتم استيراد أي منتج بسبب أخطاء في الصيغة. راجع أرقام السطور بالأسفل.'
            : 'No products imported due to format errors.'
          : isRtl
            ? 'لم يتم العثور على منتجات صالحة في النص.'
            : 'No valid products found in pasted text.'
      );
      return;
    }

    const nextList = [...products, ...parsed.products];
    setProducts(nextList);
    setCsvText('');
    const importMsg = isRtl
      ? formatImportedCountMessageAr(parsed.products.length)
      : `Imported ${parsed.products.length} products`;
    setSuccessMsg(importMsg);

    // Save imported products immediately so they persist even if user refreshes right away
    const snapshot = buildSnapshot(nextList, 'csv_import');
    onStoreSaved(snapshot, importMsg);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setLineErrors([]);
    setSuccessMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCsvRowsStrict(text, currency);
      if (parsed.errors.length > 0) {
        setLineErrors(parsed.errors.map((err) => err.message));
      }
      if (parsed.products.length === 0) {
        setErrorMsg(
          isRtl
            ? 'الملف فارغ أو صيغة الأعمدة غير صحيحة. حمّل نموذج CSV واتبع نفس الأعمدة.'
            : 'File is empty or columns are invalid.'
        );
        return;
      }
      const nextList = [...products, ...parsed.products];
      setProducts(nextList);
      const importMsg = isRtl
        ? formatImportedCountMessageAr(parsed.products.length)
        : `Imported ${parsed.products.length} products`;
      setSuccessMsg(importMsg);
      const snapshot = buildSnapshot(nextList, 'csv_import');
      onStoreSaved(snapshot, importMsg);
    } catch {
      setErrorMsg(isRtl ? 'تعذر قراءة الملف، جرب صيغة CSV UTF-8.' : 'Failed to read file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveStore = () => {
    setErrorMsg(null);
    setLineErrors([]);
    setSuccessMsg(null);

    // If user typed a product in the form and hit Save directly without clicking Add first, validate & include it
    let finalProducts = [...products];
    if (mName.trim() || mPrice.trim()) {
      const check = validateManualProductInput(
        {
          name: mName,
          priceRaw: mPrice,
          stockRaw: mStock,
          imageUrl: mImage,
          productUrl: mLink,
          currency,
        },
        finalProducts.length
      );
      if (!check.ok || !check.value) {
        setErrorMsg(check.error || MANUAL_REQUIRED_ERROR_AR);
        return;
      }
      finalProducts.push(check.value);
      setProducts(finalProducts);
      setMName('');
      setMPrice('');
      setMStock('');
      setMImage('');
      setMLink('');
    }

    if (finalProducts.length === 0) {
      setErrorMsg(MANUAL_REQUIRED_ERROR_AR);
      return;
    }

    const snapshot = buildSnapshot(finalProducts, method === 'csv' ? 'csv_import' : 'manual');
    const msg = isRtl ? MANUAL_SAVED_SUCCESS_AR : 'Product saved';
    setSuccessMsg(msg);
    onStoreSaved(snapshot, msg);
  };

  const handleDeleteDraftProduct = (id: string) => {
    setProducts((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-4">
      {/* Basic Store Info */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            {isRtl ? 'اسم المتجر' : 'Store Name'}
          </label>
          <input
            type="text"
            data-testid="manual-store-name-input"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            placeholder={isRtl ? 'مثال: متجر النور' : 'e.g. Noor Store'}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            {isRtl ? 'رابط المتجر (اختياري)' : 'Store URL (optional)'}
          </label>
          <input
            type="text"
            dir="ltr"
            data-testid="manual-store-domain-input"
            value={storeDomain}
            onChange={(e) => setStoreDomain(e.target.value)}
            placeholder="https://yourstore.com"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            {isRtl ? 'العملة' : 'Currency'}
          </label>
          <select
            data-testid="manual-store-currency-select"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono font-bold"
          >
            <option value="EGP">EGP</option>
            <option value="SAR">SAR</option>
            <option value="AED">AED</option>
            <option value="KWD">KWD</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
          </select>
        </div>
      </div>

      {/* ONLY 2 Tabs: "إضافة يدوية" and "CSV / Excel" */}
      <div className="grid grid-cols-2 gap-2" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={method === 'manual'}
          data-testid="store-tab-manual"
          onClick={() => {
            setMethod('manual');
            setErrorMsg(null);
            setLineErrors([]);
          }}
          className={`px-3 py-2.5 text-sm font-extrabold rounded-lg border transition-colors ${
            method === 'manual'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
          }`}
        >
          {isRtl ? 'إضافة يدوية' : 'Manual Add'}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={method === 'csv'}
          data-testid="store-tab-csv"
          onClick={() => {
            setMethod('csv');
            setErrorMsg(null);
            setLineErrors([]);
          }}
          className={`px-3 py-2.5 text-sm font-extrabold rounded-lg border transition-colors ${
            method === 'csv'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
          }`}
        >
          CSV / Excel
        </button>
      </div>

      {/* Feedback Messages */}
      {errorMsg && (
        <div
          data-testid="store-form-error"
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 p-3 text-xs sm:text-sm font-bold text-red-700"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {lineErrors.length > 0 && (
        <div
          data-testid="store-csv-line-errors"
          role="alert"
          className="rounded-lg bg-amber-50 border border-amber-300 p-3 space-y-1 text-xs font-bold text-amber-900"
        >
          {lineErrors.map((msg, i) => (
            <div key={i}>{msg}</div>
          ))}
        </div>
      )}

      {successMsg && (
        <div
          data-testid="store-form-success"
          className="flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs sm:text-sm font-bold text-emerald-800"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* TAB 1: إضافة يدوية */}
      {method === 'manual' && (
        <form
          onSubmit={handleAddManualProduct}
          noValidate
          className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200"
        >
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isRtl ? 'اسم المنتج*' : 'Product Name*'}
            </label>
            <input
              type="text"
              data-testid="manual-product-name"
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder={isRtl ? 'مثال: ساعة ذكية الترا' : 'e.g. Smart Watch Ultra'}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isRtl ? `السعر (${currency})*` : `Price (${currency})*`}
            </label>
            <input
              type="number"
              min="0"
              step="any"
              data-testid="manual-product-price"
              value={mPrice}
              onChange={(e) => setMPrice(e.target.value)}
              placeholder="500"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isRtl ? 'المخزون' : 'Stock'}
            </label>
            <input
              type="number"
              min="0"
              step="1"
              data-testid="manual-product-stock"
              value={mStock}
              onChange={(e) => setMStock(e.target.value)}
              placeholder="20"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isRtl ? 'رابط الصورة (اختياري)' : 'Image URL (optional)'}
            </label>
            <input
              type="text"
              dir="ltr"
              data-testid="manual-product-image"
              value={mImage}
              onChange={(e) => setMImage(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isRtl ? 'رابط المنتج (اختياري)' : 'Product Link (optional)'}
            </label>
            <input
              type="text"
              dir="ltr"
              data-testid="manual-product-link"
              value={mLink}
              onChange={(e) => setMLink(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            data-testid="manual-add-product-btn"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800"
          >
            <Plus className="w-4 h-4" />
            <span>{isRtl ? '+ أضف منتجاتك يدوياً' : '+ Add Product Manually'}</span>
          </button>
        </form>
      )}

      {/* TAB 2: CSV / Excel */}
      {method === 'csv' && (
        <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700">
              {isRtl
                ? 'الصق صفوف من متجرك / Excel (الاسم, السعر, المخزون)'
                : 'Paste rows from your store / Excel (Name, Price, Stock)'}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={downloadExcelTemplateCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 text-slate-800 text-xs font-bold rounded-lg hover:bg-slate-100"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isRtl ? 'نموذج CSV' : 'CSV Template'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isRtl ? 'رفع ملف' : 'Upload File'}</span>
              </button>
            </div>
          </div>

          <textarea
            rows={5}
            data-testid="csv-paste-textarea"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={
              isRtl
                ? 'أو الصق صفوف من متجرك / Excel (الاسم, السعر, المخزون)...\nمثال:\nساعة ذكية, 500, 20\nسماعة بلوتوث, 350, 15'
                : 'Paste rows from your store / Excel (Name, Price, Stock)...\nExample:\nSmart Watch, 500, 20\nWireless Earbuds, 350, 15'
            }
            className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg font-mono"
          />

          <button
            type="button"
            data-testid="csv-import-btn"
            onClick={handleImportCsvText}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{isRtl ? 'استيراد' : 'Import'}</span>
          </button>
        </div>
      )}

      {/* Live Products List Below */}
      {products.length > 0 && (
        <div
          data-testid="draft-products-list"
          className="border border-slate-200 rounded-xl overflow-hidden bg-white"
        >
          <div className="bg-slate-100 px-3.5 py-2 text-xs font-extrabold text-slate-800 flex items-center justify-between">
            <span>
              {isRtl
                ? `المنتجات المضافة (${products.length})`
                : `Added Products (${products.length})`}
            </span>
            <span className="text-emerald-700">
              {isRtl
                ? `إجمالي المخزون: ${products.reduce((s, p) => s + (p.stock ?? 0), 0)}`
                : `Total Stock: ${products.reduce((s, p) => s + (p.stock ?? 0), 0)}`}
            </span>
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 text-xs sm:text-sm">
            {products.map((p) => (
              <div
                key={p.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {p.imageUrl && (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <span className="font-bold text-slate-900 truncate">{p.name}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-bold text-emerald-700">
                    {p.price} {p.currency || currency}
                  </span>
                  <span className="text-xs text-slate-500">
                    {isRtl ? `مخزون: ${p.stock ?? 0}` : `Stock: ${p.stock ?? 0}`}
                  </span>
                  <button
                    type="button"
                    aria-label={`Delete ${p.name}`}
                    onClick={() => handleDeleteDraftProduct(p.id)}
                    className="text-red-500 hover:text-red-700 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Save Button */}
      <button
        type="button"
        data-testid="save-store-and-products-btn"
        onClick={handleSaveStore}
        className="w-full py-3 bg-emerald-600 text-white text-sm font-extrabold rounded-lg hover:bg-emerald-700 transition-colors"
      >
        {isRtl ? 'حفظ المتجر والمنتجات' : 'Save Store & Products'}
      </button>
    </div>
  );
};
