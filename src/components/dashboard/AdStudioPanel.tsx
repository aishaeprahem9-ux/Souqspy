import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  Clock,
  Copy,
  FileText,
  Film,
  History,
  Loader2,
  Mic,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { auth } from '../../firebase';
import { saveAdToUserCollections } from '../../services/userWorkspaceStore';
import { handleFirestoreError, OperationType } from '../../utils/firestoreErrors';
import {
  AD_STUDIO_CREDIT_COST,
  AD_STUDIO_DIALECT_OPTIONS,
  formatAdStudioOutputForFavorite,
  formatCreditsDecimal,
  formatSingleScriptForClipboard,
  formatStudioDialectHeader,
  formatStudioPostDeductionBanner,
  formatStudioPreCostBanner,
  inferDefaultDialectKeyForCountry,
  resolveCountryDialectSpec,
  type AdStudioAudience,
  type AdStudioOutput,
  type StudioScriptBlock,
} from '../../utils/adStudio';
import {
  getGlobalCountriesGrouped,
  getRegionLabel,
} from '../../utils/globalCountries';
import {
  fetchCreditLogs,
  generateAdStudioScriptsClient,
  type ClientCreditLogEntry,
} from '../../services/apiClient';
import type { CollectionDoc, Language, UserProfile } from '../../types';

interface AdStudioPanelProps {
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  collections?: CollectionDoc[];
  onCreditsUpdated?: (remainingCredits?: number) => void;
  initialOutput?: AdStudioOutput | null;
}

export const AdStudioPanel: React.FC<AdStudioPanelProps> = ({
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  collections = [],
  onCreditsUpdated,
  initialOutput = null,
}) => {
  const isRtl = lang === 'ar';
  const unlimited = Boolean(isAdmin || hasUnlimitedCredits || user.ai_unlimited);
  const currentBalance =
    typeof liveCredits === 'number' && Number.isFinite(liveCredits)
      ? liveCredits
      : Math.max(0, Number(user.ai_credits) || 0);

  const groupedCountries = useMemo(() => getGlobalCountriesGrouped(), []);

  const [productName, setProductName] = useState(initialOutput?.productName || '');
  const [priceText, setPriceText] = useState(initialOutput?.priceText || '');
  const [targetCountry, setTargetCountry] = useState(initialOutput?.targetCountry || user.country || 'SA');
  const [selectedDialect, setSelectedDialect] = useState<string>(
    initialOutput?.dialectKey || inferDefaultDialectKeyForCountry(initialOutput?.targetCountry || user.country || 'SA')
  );
  const [keyBenefit, setKeyBenefit] = useState(initialOutput?.keyBenefit || '');
  const [targetAudience, setTargetAudience] = useState<AdStudioAudience>(initialOutput?.targetAudience || 'all');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noDeductNotice, setNoDeductNotice] = useState<string | null>(null);
  const [studioOutput, setStudioOutput] = useState<AdStudioOutput | null>(initialOutput);
  const [deductionConfirmMsg, setDeductionConfirmMsg] = useState<string | null>(null);
  const [copiedDuration, setCopiedDuration] = useState<15 | 30 | 60 | null>(null);
  const [savingFavorite, setSavingFavorite] = useState(false);
  const [savedFavoriteOk, setSavedFavoriteOk] = useState(false);

  const [creditLogs, setCreditLogs] = useState<ClientCreditLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const countrySpec = useMemo(
    () => resolveCountryDialectSpec(targetCountry, selectedDialect),
    [targetCountry, selectedDialect]
  );

  const handleCountryChange = (nextCountry: string) => {
    setTargetCountry(nextCountry);
    setSelectedDialect(inferDefaultDialectKeyForCountry(nextCountry));
  };

  const preCostBanner = useMemo(
    () => formatStudioPreCostBanner(currentBalance, unlimited),
    [currentBalance, unlimited]
  );

  const insufficientBalance = !unlimited && currentBalance < AD_STUDIO_CREDIT_COST;

  const loadCreditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const logs = await fetchCreditLogs({ user, limit: 25 });
      setCreditLogs(logs);
    } finally {
      setLogsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setStudioOutput(initialOutput);
    setErrorMsg(null);
    setNoDeductNotice(null);
    setDeductionConfirmMsg(null);
    setSavedFavoriteOk(false);
    setCopiedDuration(null);
    setCreditLogs([]);
  }, [user.uid, initialOutput]);

  useEffect(() => {
    void loadCreditLogs();
  }, [loadCreditLogs]);

  const executeGeneration = async () => {
    if (loading) return;

    const cleanProduct = productName.trim();
    if (!cleanProduct) {
      setErrorMsg(isRtl ? 'أدخل اسم المنتج أو الفكرة أولاً' : 'Enter product name or idea first');
      setNoDeductNotice(null);
      return;
    }

    if (insufficientBalance) {
      setErrorMsg(
        `رصيدك الحالي (${formatCreditsDecimal(currentBalance)}) غير كافٍ لهذه التوليدة (${AD_STUDIO_CREDIT_COST} كريديت مطلوبة). جدد باقتك عبر واتساب`
      );
      setNoDeductNotice('فشل التوليد، لم يتم خصم أي كريديت');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setNoDeductNotice(null);
    setDeductionConfirmMsg(null);
    setSavedFavoriteOk(false);

    const res = await generateAdStudioScriptsClient({
      user,
      isAdmin,
      productName: cleanProduct,
      priceText: priceText.trim(),
      targetCountry,
      dialectOverride: selectedDialect,
      keyBenefit: keyBenefit.trim(),
      targetAudience,
    });

    setLoading(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'حصل خطأ، دوس حاول تاني');
      setNoDeductNotice(res.noCreditDeductedNotice || 'فشل التوليد، لم يتم خصم أي كريديت');
      return;
    }

    setStudioOutput(res.output);
    const updatedBal = typeof res.remainingCredits === 'number' ? res.remainingCredits : currentBalance;
    if (!res.unlimited) {
      onCreditsUpdated?.(updatedBal);
    }
    setDeductionConfirmMsg(formatStudioPostDeductionBanner(updatedBal, res.unlimited));

    if (res.creditLogEntry) {
      setCreditLogs((prev) => [res.creditLogEntry!, ...prev].slice(0, 25));
    } else {
      void loadCreditLogs();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeGeneration();
  };

  const handleCopyScript = async (script: StudioScriptBlock) => {
    if (!studioOutput) return;
    const formatted = formatSingleScriptForClipboard(script, studioOutput);
    try {
      await navigator.clipboard?.writeText(formatted);
      setCopiedDuration(script.durationSec);
      setTimeout(() => setCopiedDuration(null), 2000);
    } catch {
      // ignore clipboard errors in restricted browsers
    }
  };

  const handleSaveToFavorites = async () => {
    if (!studioOutput || savingFavorite) return;
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
      setErrorMsg(isRtl ? 'يجب تسجيل الدخول لحفظ الإعلان في المفضلة.' : 'Sign in required to save favorites.');
      return;
    }
    setSavingFavorite(true);
    setSavedFavoriteOk(false);
    const studioCollectionName = 'استوديو الإعلانات';

    try {
      await saveAdToUserCollections({
        uid: user.uid,
        collectionName: studioCollectionName,
        existingCollectionNames: collections.map((c) => c.name),
        ad: {
          id: `studio_${Date.now()}`,
          advertiser_name: `${studioOutput.productName} (${studioOutput.priceText})`.slice(0, 200),
          ad_text: formatAdStudioOutputForFavorite(studioOutput),
          media_url: null,
          media_type: 'image',
          country: studioOutput.targetCountry.slice(0, 10),
          platform: 'Facebook',
          ad_library_url: 'https://www.facebook.com/ads/library/',
        },
      });

      setSavedFavoriteOk(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'favorites');
    } finally {
      setSavingFavorite(false);
    }
  };

  const scriptBlocks: StudioScriptBlock[] = studioOutput
    ? [studioOutput.scripts.s15, studioOutput.scripts.s30, studioOutput.scripts.s60]
    : [];

  return (
    <div className="space-y-6">
      {/* Input Card + Transparent 0.1 Credit Cost Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              {isRtl ? 'استوديو الإعلانات (198 دولة عالمية)' : 'AI Ad Studio (198 Global Countries)'}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {isRtl
                ? 'يكتب 3 سكربتات كاملة (15 / 30 / 60 ثانية) بلغة ولهجة وعملة الدولة المستهدفة تلقائياً · 0.1 كريديت فقط للتوليدة'
                : 'Generates 3 customized scripts (15s / 30s / 60s) in the target country language & currency · Only 0.1 credit per generation'}
            </p>
          </div>
          <div
            data-testid="studio-cost-banner"
            className={`px-3.5 py-2 rounded-lg border text-xs font-bold ${
              insufficientBalance
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {preCostBanner}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="studio-product-name"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                {isRtl ? 'اسم المنتج أو الفكرة *' : 'Product or Idea *'}
              </label>
              <input
                id="studio-product-name"
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder={isRtl ? 'مثال: عباية، مكواة شعر، عطر، شنطة...' : 'Product or campaign idea...'}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="studio-price-text"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                {isRtl ? 'السعر والعملة' : 'Price & Currency'}
              </label>
              <input
                id="studio-price-text"
                type="text"
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                placeholder={`مثال: 300 ${countrySpec.currencyAr}`}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                {isRtl
                  ? `عملة الدولة المقترحة: ${countrySpec.currencyAr} (يمكنك كتابة أي عملة تريدها)`
                  : `Suggested currency: ${countrySpec.currencyAr}`}
              </p>
            </div>

            <div>
              <label
                htmlFor="studio-target-country"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                {isRtl ? 'الدولة المستهدفة' : 'Target Country'}
              </label>
              <select
                id="studio-target-country"
                value={targetCountry}
                onChange={(e) => handleCountryChange(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {groupedCountries.map((group) => (
                  <optgroup
                    key={group.region}
                    label={`${getRegionLabel(group.region, lang)} (${group.countries.length})`}
                  >
                    {group.countries.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.flag} {isRtl ? opt.nameAr : opt.nameEn}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <div className="mt-2">
                <label
                  htmlFor="studio-dialect-select"
                  className="block text-[11px] font-bold text-slate-700 mb-1"
                >
                  {isRtl ? 'اللهجة / اللغة' : 'Dialect / Language'}
                </label>
                <select
                  id="studio-dialect-select"
                  value={selectedDialect}
                  onChange={(e) => setSelectedDialect(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-semibold text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900"
                >
                  {AD_STUDIO_DIALECT_OPTIONS.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.labelAr}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] font-semibold text-emerald-700 mt-1">
                {isRtl
                  ? `اللغة / اللهجة المفعلة: ${countrySpec.dialectLabelAr} · العملة: ${countrySpec.currencyAr}`
                  : `Active Language: ${countrySpec.dialectLabelAr} · Currency: ${countrySpec.currencyAr}`}
              </p>
            </div>
          </div>

          {/* Optional Fields */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
            <div className="md:col-span-2">
              <label
                htmlFor="studio-key-benefit"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                {isRtl ? 'ميزة المنتج الأساسية (اختياري)' : 'Key Product Benefit (Optional)'}
              </label>
              <input
                id="studio-key-benefit"
                type="text"
                value={keyBenefit}
                onChange={(e) => setKeyBenefit(e.target.value)}
                placeholder={
                  isRtl
                    ? 'مثال: خامة كريب فاخر لا تحتاج كي / تسخين في 30 ثانية / ثبات 24 ساعة...'
                    : 'Optional standout product feature...'
                }
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="studio-target-audience"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                {isRtl ? 'الجمهور المستهدف' : 'Target Audience'}
              </label>
              <select
                id="studio-target-audience"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value as AdStudioAudience)}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-medium text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900"
              >
                <option value="all">{isRtl ? 'الكل' : 'All'}</option>
                <option value="women">{isRtl ? 'نساء' : 'Women'}</option>
                <option value="men">{isRtl ? 'رجال' : 'Men'}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={loading || insufficientBalance}
              className="inline-flex items-center gap-2 px-6 py-3 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {loading ? 'جاري التوليد...' : 'توليد سكربتات 15 / 30 / 60 ثانية'}
              </span>
            </button>

            {studioOutput && !loading && (
              <span className="text-xs text-slate-500">
                1 كريديت = 10 توليدات (30 سكربت كامل)
              </span>
            )}
          </div>
        </form>

        {/* Error Box with Retry + Zero Deduction Guarantee */}
        {errorMsg && (
          <div
            role="alert"
            className="p-4 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {noDeductNotice && (
                <p className="text-xs font-semibold text-red-600">{noDeductNotice}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void executeGeneration()}
              disabled={loading || insufficientBalance}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700 disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>حاول تاني</span>
            </button>
          </div>
        )}
      </div>

      {/* Post-Generation Output */}
      {studioOutput && (
        <div className="space-y-5">
          {/* Dialect & Deduction Confirmation Header + Action Buttons */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div
                data-testid="studio-dialect-header"
                className="text-base font-extrabold text-slate-900"
              >
                {formatStudioDialectHeader(studioOutput.dialectLabelAr)}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span>
                  المنتج: <strong className="text-slate-900">{studioOutput.productName}</strong>
                </span>
                <span>·</span>
                <span>
                  السعر: <strong className="text-slate-900">{studioOutput.priceText}</strong>
                </span>
                <span>·</span>
                <span>
                  الدولة: <strong className="text-slate-900">{studioOutput.countryNameAr}</strong>
                </span>
              </div>
              {deductionConfirmMsg && (
                <div
                  data-testid="studio-deduction-banner"
                  className="inline-block px-3 py-1 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-bold text-emerald-800"
                >
                  {deductionConfirmMsg}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void executeGeneration()}
                disabled={loading || insufficientBalance}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>توليد سكربتات جديدة</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveToFavorites()}
                disabled={savingFavorite}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-60"
              >
                {savedFavoriteOk ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                <span>{savedFavoriteOk ? 'تم الحفظ في المفضلة ✓' : 'حفظ في المفضلة'}</span>
              </button>
            </div>
          </div>

          {/* 3 Complete Script Cards (15s, 30s, 60s) */}
          <div className="grid grid-cols-1 gap-5">
            {scriptBlocks.map((script) => (
              <article
                key={script.durationSec}
                data-testid={`studio-script-${script.durationSec}`}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-lg font-extrabold text-slate-900">{script.titleAr}</h3>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 rounded-md text-xs font-semibold text-slate-700">
                      <FileText className="w-3.5 h-3.5" />
                      <span>عدد الكلمات: {script.wordCount} كلمة</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 rounded-md text-xs font-semibold text-slate-700">
                      <Clock className="w-3.5 h-3.5" />
                      <span>مدة القراءة التقريبية: ~{script.readingSeconds} ثانية</span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyScript(script)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800"
                  >
                    {copiedDuration === script.durationSec ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>تم النسخ ✓</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Structured Sections (Hook / Story / Problem / Solution / Features / Offer / Proof / Price / CTA) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {script.sections.map((sec, idx) => (
                    <div
                      key={sec.key}
                      className={`p-3.5 rounded-lg border ${
                        script.sections.length % 2 === 1 && idx === script.sections.length - 1
                          ? 'md:col-span-2'
                          : ''
                      } ${
                        sec.key === 'price'
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="text-xs font-extrabold text-slate-900 mb-1">
                        {sec.label}
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">{sec.text}</p>
                    </div>
                  ))}
                </div>

                {/* Voiceover Text */}
                <div className="p-4 bg-slate-900 text-slate-50 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                    <Mic className="w-4 h-4" />
                    <span>نص التعليق الصوتي</span>
                  </div>
                  <p className="text-sm leading-relaxed text-white">{script.voiceover}</p>
                </div>

                {/* 3 Alternative Hooks + Sentence-by-Sentence Video Cues */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                    <h4 className="text-xs font-extrabold text-slate-900">
                      3 اقتراحات للـ Hook البديل
                    </h4>
                    <ol className="space-y-2 text-sm text-slate-700 list-decimal list-inside">
                      {script.altHooks.map((hook, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {hook}
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                      <Film className="w-4 h-4 text-emerald-600" />
                      <span>اقتراح للفيديو: ايه اللي يظهر في كل جملة</span>
                    </div>
                    <div className="space-y-2.5">
                      {script.videoCues.map((cue, idx) => (
                        <div key={idx} className="p-2.5 bg-white border border-slate-200 rounded-lg text-xs space-y-1">
                          <div className="font-bold text-slate-900">
                            {idx + 1}. «{cue.sentence}»
                          </div>
                          <div className="text-slate-600">
                            المشهد المقترح: {cue.visual}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Credit Log History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <History className="w-4 h-4 text-slate-600" />
            <span>سجل الكريديت</span>
          </div>
          <button
            type="button"
            onClick={() => void loadCreditLogs()}
            disabled={logsLoading}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            {logsLoading ? 'جاري التحديث...' : 'تحديث السجل'}
          </button>
        </div>

        {creditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">لا توجد عمليات مسجلة في السجل بعد.</p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
            {creditLogs.slice(0, 12).map((entry) => (
              <div
                key={entry.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="font-semibold text-slate-800">{entry.message}</span>
                <span className="text-slate-500 font-mono tabular-nums">
                  {typeof entry.remainingCredits === 'number'
                    ? `الرصيد: ${formatCreditsDecimal(entry.remainingCredits)}`
                    : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
