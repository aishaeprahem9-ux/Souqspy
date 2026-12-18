import React, { useEffect, useMemo, useState } from 'react';
import { Building2, Download, FileText, Loader2, Plus, Printer, Trash2, Users } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import { handleFirestoreError, OperationType } from '../../utils/firestoreErrors';
import { stampOwnerFields } from '../../utils/tenantIsolation';
import { getArabCountry } from '../../utils/arabCountries';
import { GLOBAL_COUNTRIES } from '../../utils/globalCountries';
import { formatDisplayDate } from '../../utils/userPersistence';
import {
  ARABIC_PDF_EXPORT_CREDIT_COST,
  WHITE_LABEL_ACTIVATION_CREDIT_COST,
  buildPdfAdminMessage,
  buildPdfInsufficientMessage,
  buildWhiteLabelAdminMessage,
  buildWhiteLabelInsufficientMessage,
  formatAgencyCredit,
} from '../../utils/agencyBilling';
import { exportArabicReportToRealPdf } from '../../utils/arabicPdfExporter';
import {
  arabicPdfExportBillingClient,
  whiteLabelBillingClient,
} from '../../services/apiClient';
import type {
  AlertDoc,
  ConnectedAccountDoc,
  FavoriteDoc,
  FollowedCompetitorDoc,
  Language,
  RealAdDoc,
  SubscriptionDoc,
  UserProfile,
} from '../../types';

export interface AgencyBillingActionResult {
  ok: boolean;
  creditsDeducted?: number;
  remainingCredits?: number;
  unlimited?: boolean;
  alreadyActivated?: boolean;
  message?: string;
  error?: string;
}

interface AgencyToolsModuleProps {
  activeSubTab: 'white-label' | 'team-accounts' | 'arabic-pdf';
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  onCreditsUpdated?: (nextCredits?: number) => void;
  connectedAccounts: ConnectedAccountDoc[];
  favorites: FavoriteDoc[];
  alerts: AlertDoc[];
  ads: RealAdDoc[];
  followedCompetitors: FollowedCompetitorDoc[];
  subscriptions: SubscriptionDoc[];
  onWhiteLabelBillingOverride?: (params: {
    agencyName: string;
    alreadyActivated: boolean;
    mode: 'check' | 'commit';
  }) => Promise<AgencyBillingActionResult>;
  onWhiteLabelSaveOverride?: (params: {
    agencyName: string;
    country: string;
    alreadyActivated: boolean;
  }) => Promise<void>;
  onPdfBillingOverride?: (params: {
    agencyName: string;
    mode: 'check' | 'commit';
  }) => Promise<AgencyBillingActionResult>;
}

const MAX_TEAM_SUBACCOUNTS = 10;

export const AgencyToolsModule: React.FC<AgencyToolsModuleProps> = ({
  activeSubTab,
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  onCreditsUpdated,
  connectedAccounts,
  favorites,
  alerts,
  ads,
  followedCompetitors,
  subscriptions,
  onWhiteLabelBillingOverride,
  onWhiteLabelSaveOverride,
  onPdfBillingOverride,
}) => {
  const isRtl = lang === 'ar';
  const unlimitedUser = isAdmin || hasUnlimitedCredits || Boolean(user.ai_unlimited);
  const displayedCredits = liveCredits !== null ? liveCredits : user.ai_credits;

  const whiteLabelDoc = useMemo(
    () => connectedAccounts.find((acc) => acc.platform === 'WhiteLabel:Brand') || null,
    [connectedAccounts]
  );

  const teamAccounts = useMemo(
    () => connectedAccounts.filter((acc) => acc.platform === 'Team:Member'),
    [connectedAccounts]
  );

  const storeAccounts = useMemo(
    () => connectedAccounts.filter((acc) => acc.platform.startsWith('Store:')),
    [connectedAccounts]
  );

  // White Label state
  const [brandNameInput, setBrandNameInput] = useState(whiteLabelDoc?.account_name || '');
  const [brandCountry, setBrandCountry] = useState(whiteLabelDoc?.country || user.country || 'EG');
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandBanner, setBrandBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Team sub-accounts state
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [teamSaving, setTeamSaving] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);

  // Arabic PDF state
  const [reportClientName, setReportClientName] = useState('');
  const [reportNotes, setReportNotes] = useState('');
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfBanner, setPdfBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pdfDownloadUrl, setPdfDownloadUrl] = useState<string | null>(null);
  const [pdfDownloadName, setPdfDownloadName] = useState<string>('');

  useEffect(() => {
    setBrandNameInput(whiteLabelDoc?.account_name || '');
    setBrandCountry(whiteLabelDoc?.country || user.country || 'EG');
    setBrandBanner(null);
    setMemberName('');
    setMemberEmail('');
    setTeamError(null);
    setReportClientName('');
    setReportNotes('');
    setPdfBanner(null);
  }, [user.uid]);

  useEffect(() => {
    return () => {
      if (pdfDownloadUrl) {
        URL.revokeObjectURL(pdfDownloadUrl);
      }
    };
  }, [pdfDownloadUrl]);

  const callWhiteLabelBilling = (params: {
    agencyName: string;
    alreadyActivated: boolean;
    mode: 'check' | 'commit';
  }): Promise<AgencyBillingActionResult> => {
    if (onWhiteLabelBillingOverride) {
      return onWhiteLabelBillingOverride(params);
    }
    return whiteLabelBillingClient({
      user,
      isAdmin,
      agencyName: params.agencyName,
      alreadyActivated: params.alreadyActivated,
      mode: params.mode,
    });
  };

  const callPdfBilling = (params: {
    agencyName: string;
    mode: 'check' | 'commit';
  }): Promise<AgencyBillingActionResult> => {
    if (onPdfBillingOverride) {
      return onPdfBillingOverride(params);
    }
    return arabicPdfExportBillingClient({
      user,
      isAdmin,
      agencyName: params.agencyName,
      mode: params.mode,
    });
  };

  if (activeSubTab === 'white-label') {
    const alreadyActivated = Boolean(whiteLabelDoc);

    const handleSaveWhiteLabel = async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = brandNameInput.trim().slice(0, 180);
      if (!trimmed) return;
      setBrandSaving(true);
      setBrandBanner(null);

      try {
        // 1. Pre-check BEFORE saving (first activation costs 1 credit; renaming is free)
        if (!alreadyActivated && !unlimitedUser) {
          if (displayedCredits < WHITE_LABEL_ACTIVATION_CREDIT_COST) {
            setBrandBanner({
              type: 'error',
              text: buildWhiteLabelInsufficientMessage(),
            });
            return;
          }
          const preCheck = await callWhiteLabelBilling({
            agencyName: trimmed,
            alreadyActivated: false,
            mode: 'check',
          });
          if (!preCheck.ok) {
            setBrandBanner({
              type: 'error',
              text: preCheck.error || buildWhiteLabelInsufficientMessage(),
            });
            return;
          }
        }

        // 2. Save White Label brand (if save fails, NOTHING is deducted)
        if (onWhiteLabelSaveOverride) {
          await onWhiteLabelSaveOverride({
            agencyName: trimmed,
            country: brandCountry,
            alreadyActivated,
          });
        } else {
          if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
            throw new Error('AUTH_REQUIRED');
          }
          if (whiteLabelDoc) {
            await updateDoc(doc(db, 'connected_accounts', whiteLabelDoc.id), {
              account_name: trimmed,
              country: brandCountry,
            });
          } else {
            await addDoc(
              collection(db, 'connected_accounts'),
              stampOwnerFields(
                {
                  platform: 'WhiteLabel:Brand',
                  account_name: trimmed,
                  country: brandCountry,
                  created_at: serverTimestamp(),
                },
                user.uid
              )
            );
          }
        }

        // 3. Commit billing AFTER save succeeded
        const commitRes = await callWhiteLabelBilling({
          agencyName: trimmed,
          alreadyActivated,
          mode: 'commit',
        });

        if (!commitRes.ok) {
          setBrandBanner({
            type: 'error',
            text: commitRes.error || buildWhiteLabelInsufficientMessage(),
          });
          return;
        }

        if (!commitRes.unlimited && typeof commitRes.remainingCredits === 'number') {
          onCreditsUpdated?.(commitRes.remainingCredits);
        }

        setBrandBanner({
          type: 'success',
          text:
            commitRes.message ||
            (alreadyActivated
              ? 'تم تحديث اسم وكالتك مجاناً (مفعّل مسبقاً — لم يتم خصم أي كريديت).'
              : unlimitedUser
                ? buildWhiteLabelAdminMessage()
                : `تم تفعيل وضع White Label وخصم ${WHITE_LABEL_ACTIVATION_CREDIT_COST} كريديت`),
        });
      } catch (err) {
        if (!onWhiteLabelSaveOverride) {
          handleFirestoreError(err, OperationType.WRITE, 'connected_accounts');
        }
        setBrandBanner({
          type: 'error',
          text: isRtl
            ? 'فشل حفظ اسم الوكالة، لم يتم خصم أي كريديت.'
            : 'Failed to save agency name — 0 credits deducted.',
        });
      } finally {
        setBrandSaving(false);
      }
    };

    const handleClearWhiteLabel = async () => {
      if (!whiteLabelDoc) return;
      try {
        await deleteDoc(doc(db, 'connected_accounts', whiteLabelDoc.id));
        setBrandNameInput('');
        setBrandBanner({
          type: 'success',
          text: isRtl ? 'تمت استعادة الهوية الافتراضية.' : 'Default branding restored.',
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `connected_accounts/${whiteLabelDoc.id}`);
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-emerald-600" />
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  {isRtl ? 'وضع White Label باسم وكالتك' : 'White Label Agency Mode'}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {isRtl
                    ? 'اعرض اسم وكالتك وهويتك التجارية في لوحة التحكم وتقارير الـ PDF المقدمة لعملائك.'
                    : 'Display your own agency brand across the workspace and exported client PDF reports.'}
                </p>
              </div>
            </div>
            <div
              data-testid="white-label-credit-badge"
              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
            >
              {unlimitedUser
                ? isRtl
                  ? 'الرصيد: ∞ (ADMIN)'
                  : 'Credits: ∞ (ADMIN)'
                : isRtl
                  ? `الرصيد: ${formatAgencyCredit(displayedCredits)} كريديت`
                  : `Credits: ${formatAgencyCredit(displayedCredits)}`}
            </div>
          </div>

          <form onSubmit={handleSaveWhiteLabel} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              data-testid="white-label-name-input"
              value={brandNameInput}
              onChange={(e) => setBrandNameInput(e.target.value)}
              placeholder={isRtl ? 'اسم وكالتك أو علامتك التجارية...' : 'Your Agency Brand Name...'}
              className="md:col-span-5 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
            />
            <select
              value={brandCountry}
              onChange={(e) => setBrandCountry(e.target.value)}
              className="md:col-span-3 px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg"
            >
              {GLOBAL_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {isRtl ? c.nameAr : c.nameEn}
                </option>
              ))}
            </select>
            <button
              type="submit"
              data-testid="white-label-save-btn"
              disabled={brandSaving || !brandNameInput.trim()}
              className="md:col-span-4 px-4 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {brandSaving
                ? isRtl
                  ? 'جاري الحفظ...'
                  : 'Saving...'
                : alreadyActivated
                  ? isRtl
                    ? 'حفظ اسم الوكالة (مجاني)'
                    : 'Save Agency Name (Free)'
                  : isRtl
                    ? `حفظ اسم الوكالة - ${WHITE_LABEL_ACTIVATION_CREDIT_COST} كريديت (مرة واحدة)`
                    : `Save Agency Name - ${WHITE_LABEL_ACTIVATION_CREDIT_COST} credit (one-time)`}
            </button>
          </form>

          {whiteLabelDoc && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-emerald-700">
                  {isRtl ? 'الهوية النشطة حالياً (تغيير الاسم مجاني)' : 'Active White Label Brand (renaming is free)'}
                </div>
                <div className="text-lg font-extrabold text-slate-900 mt-0.5">{whiteLabelDoc.account_name}</div>
              </div>
              <button
                type="button"
                onClick={handleClearWhiteLabel}
                className="px-3 py-1.5 text-xs font-bold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
              >
                {isRtl ? 'إلغاء الهوية المخصصة' : 'Reset Brand'}
              </button>
            </div>
          )}

          {brandBanner && (
            <div
              data-testid="white-label-feedback-banner"
              className={`text-sm font-bold rounded-lg p-3 border ${
                brandBanner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {brandBanner.text}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeSubTab === 'team-accounts') {
    const remainingSeats = Math.max(0, MAX_TEAM_SUBACCOUNTS - teamAccounts.length);

    const handleAddTeamMember = async (e: React.FormEvent) => {
      e.preventDefault();
      setTeamError(null);
      if (teamAccounts.length >= MAX_TEAM_SUBACCOUNTS) {
        setTeamError(
          isRtl
            ? `وصلت للحد الأقصى (${MAX_TEAM_SUBACCOUNTS} حسابات فرعية للفريق).`
            : `Maximum limit of ${MAX_TEAM_SUBACCOUNTS} team sub-accounts reached.`
        );
        return;
      }
      const cleanName = memberName.trim();
      const cleanEmail = memberEmail.trim().toLowerCase();
      if (!cleanName || !cleanEmail.includes('@')) {
        setTeamError(isRtl ? 'أدخل اسم العضو وبريده الإلكتروني الصحيح.' : 'Enter valid member name and email.');
        return;
      }
      if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
      setTeamSaving(true);
      try {
        await addDoc(
          collection(db, 'connected_accounts'),
          stampOwnerFields(
            {
              platform: 'Team:Member',
              account_name: `${cleanName} | ${cleanEmail}`.slice(0, 200),
              country: user.country || 'EG',
              created_at: serverTimestamp(),
            },
            user.uid
          )
        );
        setMemberName('');
        setMemberEmail('');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'connected_accounts');
      } finally {
        setTeamSaving(false);
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-600" />
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  {isRtl ? '10 حسابات فرعية للفريق' : '10 Team Sub-Accounts'}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {isRtl
                    ? 'أضف وأدر أعضاء فريق التسويق والبحث داخل وكالتك بحد أقصى 10 مقاعد.'
                    : 'Manage up to 10 sub-accounts for your agency marketing & research team.'}
                </p>
              </div>
            </div>
            <div className="px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800">
              {teamAccounts.length} / {MAX_TEAM_SUBACCOUNTS} ({isRtl ? `متبقي ${remainingSeats}` : `${remainingSeats} left`})
            </div>
          </div>

          <form onSubmit={handleAddTeamMember} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <input
              type="text"
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              placeholder={isRtl ? 'اسم عضو الفريق...' : 'Team member name...'}
              disabled={teamAccounts.length >= MAX_TEAM_SUBACCOUNTS}
              className="md:col-span-5 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
            <input
              type="email"
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              placeholder="member@agency.com"
              disabled={teamAccounts.length >= MAX_TEAM_SUBACCOUNTS}
              className="md:col-span-5 px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={teamSaving || teamAccounts.length >= MAX_TEAM_SUBACCOUNTS}
              className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{teamSaving ? '...' : isRtl ? 'إضافة' : 'Add'}</span>
            </button>
          </form>

          {teamError && <p className="text-sm font-semibold text-red-600">{teamError}</p>}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {teamAccounts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {isRtl ? 'لم تقم بإضافة حسابات فرعية للفريق بعد.' : 'No team sub-accounts added yet.'}
            </div>
          ) : (
            teamAccounts.map((acc, idx) => {
              const [namePart, emailPart] = acc.account_name.split('|').map((s) => s.trim());
              return (
                <div key={acc.id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">
                      #{idx + 1} · {namePart || acc.account_name}
                    </div>
                    {emailPart && <div className="text-xs font-mono text-slate-500 mt-0.5">{emailPart}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteDoc(doc(db, 'connected_accounts', acc.id))}
                    className="p-1.5 text-slate-400 hover:text-red-600"
                    aria-label={`Remove ${acc.account_name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // Arabic PDF Report
  const agencyTitle = whiteLabelDoc?.account_name || 'SouqSpy Agency';
  const topAds = [...ads].sort((a, b) => b.days_running - a.days_running).slice(0, 6);
  const competitorsCount = Math.max(alerts.length, followedCompetitors.length);

  const handleExportArabicPdf = async () => {
    setPdfExporting(true);
    setPdfBanner(null);

    try {
      // 1. Pre-check 0.5 credit balance BEFORE generating PDF
      if (!unlimitedUser) {
        if (displayedCredits < ARABIC_PDF_EXPORT_CREDIT_COST) {
          setPdfBanner({ type: 'error', text: buildPdfInsufficientMessage() });
          return;
        }
        const preCheck = await callPdfBilling({
          agencyName: agencyTitle,
          mode: 'check',
        });
        if (!preCheck.ok) {
          setPdfBanner({
            type: 'error',
            text: preCheck.error || buildPdfInsufficientMessage(),
          });
          return;
        }
      }

      // 2. Generate real Arabic RTL PDF binary & trigger download
      const generated = await exportArabicReportToRealPdf({
        lang,
        agencyTitle,
        clientName: reportClientName.trim(),
        recommendation: reportNotes.trim(),
        userIdentifier: user.user_id || user.gmail,
        dateLabel: new Date().toLocaleDateString(lang === 'ar' ? 'ar-EG' : lang),
        validUntilLabel: user.expires_at ? formatDisplayDate(user.expires_at, lang === 'ar' ? 'ar' : 'en') : undefined,
        analyzedAdsCount: ads.length,
        favoritesCount: favorites.length,
        competitorsCount,
        connectedStoresCount: storeAccounts.length,
        subscriptionsCount: subscriptions.length,
        topAds: topAds.map((ad) => {
          const c = getArabCountry(ad.country);
          return {
            advertiserName: ad.advertiser_name,
            countryLabel: `${c.flag} ${c.nameAr}`,
            platform: ad.platform,
            daysRunning: ad.days_running,
            priceText: ad.price != null ? `${ad.price} ${ad.currency || c.currency}` : '—',
          };
        }),
      });

      if (pdfDownloadUrl) {
        URL.revokeObjectURL(pdfDownloadUrl);
      }
      setPdfDownloadUrl(generated.blobUrl);
      setPdfDownloadName(generated.filename);

      // 3. Commit 0.5 credit deduction ONLY after real PDF was generated
      const commitRes = await callPdfBilling({
        agencyName: agencyTitle,
        mode: 'commit',
      });

      if (!commitRes.ok) {
        setPdfBanner({
          type: 'error',
          text: commitRes.error || buildPdfInsufficientMessage(),
        });
        return;
      }

      if (!commitRes.unlimited && typeof commitRes.remainingCredits === 'number') {
        onCreditsUpdated?.(commitRes.remainingCredits);
      }

      setPdfBanner({
        type: 'success',
        text:
          commitRes.message ||
          (unlimitedUser
            ? buildPdfAdminMessage()
            : `تم تنزيل تقرير PDF (${generated.filename}) وخصم ${ARABIC_PDF_EXPORT_CREDIT_COST} كريديت`),
      });
    } catch {
      setPdfBanner({
        type: 'error',
        text: isRtl
          ? 'فشل إنشاء ملف PDF، لم يتم خصم أي كريديت. حاول مرة أخرى.'
          : 'PDF generation failed — 0 credits deducted.',
      });
    } finally {
      setPdfExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {isRtl ? 'تقارير PDF احترافية باللغة العربية' : 'Professional Arabic PDF Reports'}
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                {isRtl
                  ? 'معاينة التقرير في الصفحة مجانية بالكامل — الخصم فقط عند الضغط على التصدير وتنزيل ملف PDF.'
                  : 'On-page preview is free. Credits are charged only when exporting and downloading the PDF.'}
              </p>
            </div>
          </div>
          <div
            data-testid="pdf-credit-badge"
            className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
          >
            {unlimitedUser
              ? isRtl
                ? 'الرصيد: ∞ (ADMIN)'
                : 'Credits: ∞ (ADMIN)'
              : isRtl
                ? `الرصيد: ${formatAgencyCredit(displayedCredits)} كريديت`
                : `Credits: ${formatAgencyCredit(displayedCredits)}`}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <input
            type="text"
            data-testid="pdf-client-input"
            value={reportClientName}
            onChange={(e) => setReportClientName(e.target.value)}
            placeholder={isRtl ? 'اسم العميل أو المتجر المستلم للتقرير (اختياري)...' : 'Client / Store name (optional)...'}
            className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <input
            type="text"
            data-testid="pdf-notes-input"
            value={reportNotes}
            onChange={(e) => setReportNotes(e.target.value)}
            placeholder={isRtl ? 'توصية الوكالة المختصرة للعميل...' : 'Agency summary recommendation...'}
            className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            data-testid="pdf-export-btn"
            disabled={pdfExporting}
            onClick={handleExportArabicPdf}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
          >
            {pdfExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>
              {pdfExporting
                ? isRtl
                  ? 'جاري تجهيز وتنزيل PDF...'
                  : 'Generating PDF...'
                : isRtl
                  ? `تصدير / طباعة تقرير PDF عربي - ${ARABIC_PDF_EXPORT_CREDIT_COST} كريديت`
                  : `Export Arabic PDF - ${ARABIC_PDF_EXPORT_CREDIT_COST} credit`}
            </span>
          </button>

          <button
            type="button"
            data-testid="pdf-print-btn"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white border border-slate-300 text-slate-900 text-sm font-bold rounded-lg hover:bg-slate-50"
          >
            <Printer className="w-4 h-4" />
            <span>{isRtl ? 'طباعة' : 'Print'}</span>
          </button>
        </div>

        {pdfBanner && (
          <div
            data-testid="pdf-feedback-banner"
            className={`text-sm font-bold rounded-lg p-3 border ${
              pdfBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {pdfBanner.text}
          </div>
        )}

        {pdfDownloadUrl && pdfDownloadName && (
          <div
            data-testid="pdf-fallback-box"
            className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
          >
            <span className="font-semibold text-slate-700">
              {isRtl ? 'اسم الملف: ' : 'File: '}
              <span dir="ltr" className="inline-block font-mono">
                {pdfDownloadName}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={pdfDownloadUrl}
                download={pdfDownloadName}
                data-testid="pdf-fallback-download-link"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white font-bold rounded-lg hover:bg-emerald-700"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isRtl ? 'لو الملف منزلش، دوس هنا للتحميل' : 'Click here if download did not start'}</span>
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-300 text-slate-800 font-bold rounded-lg hover:bg-slate-100"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isRtl ? 'طباعة' : 'Print'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Printable RTL Arabic Executive Report Sheet */}
      <section dir="rtl" className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <div className="text-xs font-bold text-emerald-700">{agencyTitle}</div>
            <h3 className="text-2xl font-extrabold text-slate-900 mt-1">
              تقرير تحليل السوق والمنافسين التنفيذي
            </h3>
            {reportClientName.trim() && (
              <p className="text-sm text-slate-700 mt-1">مُعد خصيصاً لـ: {reportClientName.trim()}</p>
            )}
          </div>
          <div className="text-xs text-slate-500 text-end space-y-1">
            <div className="font-mono">{user.user_id || user.gmail}</div>
            <div>التاريخ: {new Date().toLocaleDateString('ar-EG')}</div>
            {Boolean(user.expires_at) && <div>صالح حتى: {formatDisplayDate(user.expires_at, 'ar')}</div>}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-500">الإعلانات المحللة</div>
            <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{ads.length}</div>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-500">المفضلة المحفوظة</div>
            <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{favorites.length}</div>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-500">المنافسون المراقبون</div>
            <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">
              {Math.max(alerts.length, followedCompetitors.length)}
            </div>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-500">المتاجر المتصلة</div>
            <div className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{storeAccounts.length}</div>
          </div>
        </div>

        {reportNotes.trim() && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
            <div className="text-xs font-bold text-emerald-800 mb-1">توصية الوكالة</div>
            <p className="text-sm text-slate-800">{reportNotes.trim()}</p>
          </div>
        )}

        <div className="space-y-3">
          <h4 className="text-base font-bold text-slate-900">أقوى الإعلانات المرصودة حسب مدة التشغيل</h4>
          {topAds.length === 0 ? (
            <p className="text-sm text-slate-500">لا توجد إعلانات مسحوبة بعد لإدراجها في التقرير.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 text-start">المعلن</th>
                    <th className="py-2.5 px-4 text-start">الدولة</th>
                    <th className="py-2.5 px-4 text-start">المنصة</th>
                    <th className="py-2.5 px-4 text-end">أيام التشغيل</th>
                    <th className="py-2.5 px-4 text-end">السعر</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {topAds.map((ad) => {
                    const c = getArabCountry(ad.country);
                    return (
                      <tr key={ad.id}>
                        <td className="py-2.5 px-4 font-bold text-slate-900">{ad.advertiser_name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{c.flag} {c.nameAr}</td>
                        <td className="py-2.5 px-4 text-slate-600">{ad.platform}</td>
                        <td className="py-2.5 px-4 text-end font-mono font-bold text-emerald-700">{ad.days_running} يوم</td>
                        <td className="py-2.5 px-4 text-end font-mono">
                          {ad.price != null ? `${ad.price} ${ad.currency || c.currency}` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between text-xs text-slate-500">
          <span>صادر عن {agencyTitle}</span>
          <span>عدد الاشتراكات المسجلة: {subscriptions.length}</span>
        </div>
      </section>
    </div>
  );
};
