import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  CreditCard,
  Tag,
  Award,
  Activity,
  BarChart2,
  ArrowRight,
  Check,
  X,
  Plus,
  Trash2,
  Copy,
  UserPlus,
  Edit3,
  Ban,
  ShieldCheck,
  Infinity as InfinityIcon,
  RefreshCw,
  Wallet,
  PauseCircle,
  PlayCircle,
  MessageSquareWarning,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import {
  ALL_ARAB_COUNTRY_CODES,
  ARAB_COUNTRIES,
  INITIAL_ACTIVE_COUNTRY_CODES,
  detectDialectFromCountry,
  resolveEnabledCountries,
} from '../utils/arabCountries';
import {
  FEATURE_CATALOG,
  isFeatureUnlockedForUser,
  type FeatureCatalogItem,
} from '../utils/smartLock';
import {
  CANONICAL_AI_CREDITS,
  CANONICAL_EGP_PRICES,
  DEFAULT_PLANS,
  computeUsdPriceFromEgp,
  formatUsdBadgeValue,
  type PlanId,
  type PlanRecord,
} from '../utils/pricing';
import {
  OWNER_CANCEL_FRAUD_NOTE,
  RECEIPT_RETENTION_DAYS,
  buildOwnerActivationAlertMessage,
  buildOwnerActivationWhatsappUrl,
  buildOwnerCancelPatch,
  getReceiptRetentionStatus,
} from '../utils/paymentVerification';
import {
  deletePaymentScreenshotFromCloudinary,
  notifyOwnerWhatsApp,
  syncUpstashCredits,
} from '../services/apiClient';
import {
  PRIMARY_ADMIN_GMAIL,
  buildNewUserPayload,
  computeNextUserSequence,
  computeUpdatedCredits,
  emailToPendingDocId,
  formatDisplayDate,
  formatExpiryDateInput,
  formatSouqUserId,
  isAuthorizedAdminIdentity,
  parseTimestampMs,
  resolveSubscriptionStatus,
} from '../utils/userPersistence';
import type {
  AIUsageDoc,
  AuditLogDoc,
  DiscountCodeDoc,
  Language,
  PaymentManualDoc,
  PaymentMethodDoc,
  RealAdDoc,
  SupportTicketDoc,
  UserProfile,
} from '../types';

interface AdminDashboardProps {
  lang: Language;
  currentAdminGmail: string;
  users: UserProfile[];
  plans: PlanRecord[];
  paymentMethods: PaymentMethodDoc[];
  payments: PaymentManualDoc[];
  supportTickets: SupportTicketDoc[];
  discountCodes: DiscountCodeDoc[];
  ads: RealAdDoc[];
  aiUsage: AIUsageDoc[];
  auditLogs: AuditLogDoc[];
  whatsappNumber: string;
  usdRate: number | null;
  expandAllCountries?: boolean;
  enabledCountries?: string[];
  adminGmailSetting: string;
  onRunLegacyMigration: () => Promise<{ migratedTimestamps: number; assignedIds: number }>;
  onExitAdmin: () => void;
  onOpenUserDashboard: () => void;
  onOpenPersistenceTest: () => void;
}

type AdminTab = 'stats' | 'payment-methods' | 'pricing' | 'users' | 'discounts' | 'content' | 'ai-logs';

interface PlanDraft {
  name_ar: string;
  name_en: string;
  price: number;
  ai_credits: number;
  features_ar: string;
  features_en: string;
}

function dateInputToTimestamp(dateStr: string): Timestamp | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const ms = Date.parse(`${trimmed}T23:59:59.000Z`);
  if (Number.isNaN(ms)) return null;
  return Timestamp.fromMillis(ms);
}

function addDaysFromNowInput(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  lang,
  currentAdminGmail,
  users,
  plans,
  paymentMethods,
  payments,
  supportTickets,
  discountCodes,
  ads,
  aiUsage,
  auditLogs,
  whatsappNumber,
  usdRate,
  expandAllCountries = false,
  enabledCountries,
  adminGmailSetting,
  onRunLegacyMigration,
  onExitAdmin,
  onOpenUserDashboard,
  onOpenPersistenceTest,
}) => {
  const isRtl = lang === 'ar';
  const [tab, setTab] = useState<AdminTab>('stats');

  // Users tab state
  const [userSearch, setUserSearch] = useState('');
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);
  const [migrating, setMigrating] = useState(false);

  // Add New User state
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserGmail, setNewUserGmail] = useState('');
  const [newUserCountry, setNewUserCountry] = useState('EG');
  const [newUserPlan, setNewUserPlan] = useState<'NONE' | PlanId>('STARTER');
  const [newUserExpiry, setNewUserExpiry] = useState(addDaysFromNowInput(30));
  const [newUserCredits, setNewUserCredits] = useState(CANONICAL_AI_CREDITS.STARTER);
  const [newUserUnlimited, setNewUserUnlimited] = useState(false);
  const [addingUser, setAddingUser] = useState(false);

  // Edit / Manage User state
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editGmail, setEditGmail] = useState('');
  const [editCountry, setEditCountry] = useState('EG');
  const [editPlan, setEditPlan] = useState<'NONE' | PlanId>('NONE');
  const [editExpiryDate, setEditExpiryDate] = useState('');
  const [editSuspended, setEditSuspended] = useState(false);
  const [creditStepAmount, setCreditStepAmount] = useState<number>(10);

  // Quick Activate Subscription state inside Edit User
  const [activatePlan, setActivatePlan] = useState<PlanId>('PRO');
  const [activateDays, setActivateDays] = useState<30 | 90 | 365>(30);
  const [customPrice, setCustomPrice] = useState<number>(CANONICAL_EGP_PRICES.PRO);

  // Delete User Confirmation state (inline, never window.confirm)
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserProfile | null>(null);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  // Pricing & USD Exchange Rate tab state
  const [usdRateInput, setUsdRateInput] = useState<string>(usdRate ? String(usdRate) : '');
  const [savingUsdRate, setSavingUsdRate] = useState(false);
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanDraft>>({});

  // Discount tab state
  const [codeStr, setCodeStr] = useState('');
  const [codePct, setCodePct] = useState(20);
  const [codeExpiry, setCodeExpiry] = useState('2027-12-31');
  const [codeMaxUses, setCodeMaxUses] = useState(50);

  // Settings state
  const [waInput, setWaInput] = useState(whatsappNumber);
  const [enabledCountriesDraft, setEnabledCountriesDraft] = useState<string[]>(() =>
    resolveEnabledCountries(enabledCountries, expandAllCountries)
  );
  const [savingCountryCode, setSavingCountryCode] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  const hasStrictAdminAccess = isAuthorizedAdminIdentity(currentAdminGmail, auth.currentUser?.email);
  const lockedAdminGmail = adminGmailSetting ? PRIMARY_ADMIN_GMAIL : PRIMARY_ADMIN_GMAIL;

  useEffect(() => {
    setUsdRateInput(usdRate ? String(usdRate) : '');
  }, [usdRate]);

  useEffect(() => {
    setEnabledCountriesDraft(resolveEnabledCountries(enabledCountries, expandAllCountries));
  }, [enabledCountries, expandAllCountries]);

  useEffect(() => {
    setWaInput(whatsappNumber);
  }, [whatsappNumber]);

  useEffect(() => {
    if (!hasStrictAdminAccess) {
      onExitAdmin();
    }
  }, [hasStrictAdminAccess, onExitAdmin]);
  const [serverEnvStatus, setServerEnvStatus] = useState<{
    apifyConfigured?: boolean;
    coarenaConfigured?: boolean;
    expandAllCountries?: boolean;
    apifyActorStatus?: {
      primaryActor: string;
      backupActor: string;
      primaryStopped: boolean;
      backupActive: boolean;
      lastError: string | null;
      lastCheckedAt: string | null;
      lastSuccessAt: string | null;
      alertMessageAr: string | null;
    };
  } | null>(null);

  // Payment Methods management state (wallet_number ALWAYS empty by default — never dummy numbers)
  const [editingMethodId, setEditingMethodId] = useState<string | null>(null);
  const [pmName, setPmName] = useState('');
  const [pmWalletNumber, setPmWalletNumber] = useState('');
  const [pmNetwork, setPmNetwork] = useState('');
  const [pmInstructions, setPmInstructions] = useState('');
  const [pmActive, setPmActive] = useState(true);
  const [savingMethod, setSavingMethod] = useState(false);
  const [cancellingUid, setCancellingUid] = useState<string | null>(null);
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setServerEnvStatus(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tab]);

  const editingUser = useMemo(
    () => (editingUid ? users.find((u) => u.uid === editingUid) ?? null : null),
    [editingUid, users]
  );

  // Sync controlled plan drafts when plans change
  useEffect(() => {
    const next: Record<string, PlanDraft> = {};
    for (const p of plans) {
      next[p.id] = {
        name_ar: p.name_ar,
        name_en: p.name_en,
        price: CANONICAL_EGP_PRICES[p.id],
        ai_credits: CANONICAL_AI_CREDITS[p.id],
        features_ar: p.features_ar.join('\n'),
        features_en: p.features_en.join('\n'),
      };
    }
    setPlanDrafts(next);
  }, [plans]);

  const usageCountByUid = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of aiUsage) {
      if (row.status === 'error') continue;
      if (row.uid) map[row.uid] = (map[row.uid] || 0) + 1;
      if (row.user_gmail) {
        const key = row.user_gmail.toLowerCase();
        map[key] = (map[key] || 0) + 1;
      }
    }
    return map;
  }, [aiUsage]);

  const logAudit = async (action: string, target: string, details: string) => {
    try {
      await addDoc(collection(db, 'audit_logs'), {
        actor_gmail: currentAdminGmail,
        action,
        target,
        details: details.slice(0, 900),
        created_at: serverTimestamp(),
      });
    } catch {
      // non-fatal
    }
  };

  // Stats computations from REAL Firestore collections (using Timestamp + suspension checks)
  const stats = useMemo(() => {
    const activePaidUsers = users.filter((u) => resolveSubscriptionStatus(u, false).isPaidActive);
    const now = Date.now();
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
    const expiringSoon = activePaidUsers.filter((u) => {
      const ms = parseTimestampMs(u.expires_at);
      return ms !== null && ms > now && ms - now <= threeDaysMs;
    });
    const todayStr = new Date().toISOString().slice(0, 10);
    const newToday = users.filter((u) => {
      const ms = parseTimestampMs(u.created_at);
      return ms !== null && new Date(ms).toISOString().slice(0, 10) === todayStr;
    });

    const approvedRevenue = payments
      .filter((p) => p.status === 'approved')
      .reduce((sum, p) => sum + (p.amount || 0), 0);

    const modelCounts: Record<string, number> = {
      'gemini-3-8-flash': 0,
      'deepseek-v4-1-flash-1017': 0,
      'gpt-6-luna': 0,
      'ergo-1-0': 0,
      failed: 0,
    };
    for (const log of aiUsage) {
      modelCounts[log.ai_used] = (modelCounts[log.ai_used] || 0) + 1;
    }

    return {
      totalUsers: users.length,
      paidCount: activePaidUsers.length,
      newTodayCount: newToday.length,
      expiringCount: expiringSoon.length,
      approvedRevenue,
      modelCounts,
    };
  }, [users, payments, aiUsage]);

  const openManageUser = (u: UserProfile) => {
    setAdminError(null);
    setEditingUid(u.uid);
    setEditName(u.name || '');
    setEditGmail(u.gmail || '');
    setEditCountry(u.country || 'EG');
    setEditPlan(u.plan || 'NONE');
    setEditExpiryDate(formatExpiryDateInput(u.expires_at));
    setEditSuspended(Boolean(u.suspended));
    if (u.plan !== 'NONE') {
      setActivatePlan(u.plan);
    }
  };

  const handleRunMigrationClick = async () => {
    setAdminError(null);
    setMigrating(true);
    try {
      const res = await onRunLegacyMigration();
      await logAudit('LEGACY_MIGRATION', 'users+subscriptions', `timestamps=${res.migratedTimestamps}, ids=${res.assignedIds}`);
      setAdminNotice(
        isRtl
          ? `تم فحص وترحيل التواريخ وأرقام العضوية: تحويل ${res.migratedTimestamps} تاريخ إلى Timestamp وتعيين ${res.assignedIds} رقم SOUQ-XXXX.`
          : `Migration complete: ${res.migratedTimestamps} Timestamp(s) converted, ${res.assignedIds} SOUQ ID(s) assigned.`
      );
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Migration failed');
    } finally {
      setMigrating(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const gmail = newUserGmail.trim().toLowerCase();
    const name = newUserName.trim() || gmail.split('@')[0] || 'User';
    if (!gmail || !gmail.includes('@')) {
      setAdminError(isRtl ? 'يرجى إدخال بريد Gmail صحيح' : 'Enter a valid Gmail address');
      return;
    }
    if (users.some((u) => u.gmail.toLowerCase() === gmail)) {
      setAdminError(isRtl ? 'هذا البريد مسجل بالفعل في النظام' : 'A user with this Gmail already exists');
      return;
    }

    setAddingUser(true);
    try {
      const manualUid = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const pendingId = emailToPendingDocId(gmail);
      const expiresTs = newUserPlan !== 'NONE' ? dateInputToTimestamp(newUserExpiry) : dateInputToTimestamp(newUserExpiry);
      const dialect = detectDialectFromCountry(newUserCountry);
      let assignedUserId = '';

      await runTransaction(db, async (tx) => {
        const counterRef = doc(db, 'counters', 'users');
        const counterSnap = await tx.get(counterRef);
        const counterNext = counterSnap.exists() ? Number(counterSnap.data()?.next_seq || 1001) : 1001;
        const seq = computeNextUserSequence(
          users.map((u) => u.user_id),
          counterNext
        );
        assignedUserId = formatSouqUserId(seq);

        if (counterSnap.exists()) {
          tx.update(counterRef, {
            next_seq: seq + 1,
            last_uid: manualUid,
            updated_at: serverTimestamp(),
          });
        } else {
          tx.set(counterRef, {
            next_seq: seq + 1,
            last_uid: manualUid,
            updated_at: serverTimestamp(),
          });
        }

        const userRef = doc(db, 'users', manualUid);
        tx.set(
          userRef,
          buildNewUserPayload({
            uid: manualUid,
            userId: assignedUserId,
            gmail,
            name,
            photo: null,
            country: newUserCountry,
            dialect,
            plan: newUserPlan,
            expiresAt: expiresTs,
            aiCredits: Math.round(Math.max(0, Number(newUserCredits) || 0) * 100) / 100,
            aiUnlimited: newUserUnlimited,
            suspended: false,
            createdAtValue: serverTimestamp(),
            lastLoginValue: serverTimestamp(),
          })
        );

        const pendingRef = doc(db, 'pending_activations', pendingId);
        tx.set(pendingRef, {
          gmail,
          name,
          country: newUserCountry,
          dialect,
          user_id: assignedUserId,
          plan: newUserPlan,
          expires_at: expiresTs,
          ai_credits: Math.round(Math.max(0, Number(newUserCredits) || 0) * 100) / 100,
          ai_unlimited: newUserUnlimited,
          suspended: false,
          source_doc_id: manualUid,
          created_at: serverTimestamp(),
        });
      });

      if (assignedUserId) {
        void syncUpstashCredits({
          mode: 'admin',
          userId: assignedUserId,
          credits: Math.round(Math.max(0, Number(newUserCredits) || 0) * 100) / 100,
        });
      }

      await logAudit('CREATE_USER', gmail, `${assignedUserId} · plan=${newUserPlan}`);
      setAdminNotice(
        isRtl
          ? `تمت إضافة المستخدم ${gmail} برقم عضوية ${assignedUserId}`
          : `Created user ${gmail} (${assignedUserId})`
      );
      setNewUserName('');
      setNewUserGmail('');
      setShowAddUser(false);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setAddingUser(false);
    }
  };

  const handleSaveUserDetails = async (target: UserProfile) => {
    setAdminError(null);
    const cleanGmail = editGmail.trim().toLowerCase();
    const cleanName = editName.trim() || target.name;
    const expiresTs = dateInputToTimestamp(editExpiryDate);
    const dialect = detectDialectFromCountry(editCountry);

    try {
      await updateDoc(doc(db, 'users', target.uid), {
        name: cleanName,
        gmail: cleanGmail,
        country: editCountry,
        dialect,
        plan: editPlan,
        expires_at: expiresTs,
        suspended: editSuspended,
        updated_at: serverTimestamp(),
      });

      if (target.uid.startsWith('manual_')) {
        const pendingId = emailToPendingDocId(cleanGmail);
        await setDoc(doc(db, 'pending_activations', pendingId), {
          gmail: cleanGmail,
          name: cleanName,
          country: editCountry,
          dialect,
          user_id: target.user_id || '',
          plan: editPlan,
          expires_at: expiresTs,
          ai_credits: target.ai_credits,
          ai_unlimited: Boolean(target.ai_unlimited),
          suspended: editSuspended,
          source_doc_id: target.uid,
          created_at: serverTimestamp(),
        });
      }

      await logAudit(
        'UPDATE_USER',
        cleanGmail,
        `plan=${editPlan}, suspended=${editSuspended}, expiry=${editExpiryDate || 'null'}`
      );
      setAdminNotice(
        isRtl
          ? `تم تحديث بيانات وحالة ${cleanGmail} بنجاح`
          : `Updated ${cleanGmail}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleActivateUser = async (target: UserProfile) => {
    const planObj = plans.find((p) => p.id === activatePlan);
    const creditsToSet = CANONICAL_AI_CREDITS[activatePlan];
    const nowMs = Date.now();
    const expiresMs = nowMs + activateDays * 24 * 60 * 60 * 1000;
    const startsTs = Timestamp.fromMillis(nowMs);
    const expiresTs = Timestamp.fromMillis(expiresMs);

    try {
      await updateDoc(doc(db, 'users', target.uid), {
        plan: activatePlan,
        expires_at: expiresTs,
        ai_credits: creditsToSet,
        suspended: false,
        updated_at: serverTimestamp(),
      });
      if (target.uid.startsWith('manual_')) {
        await updateDoc(doc(db, 'pending_activations', emailToPendingDocId(target.gmail)), {
          plan: activatePlan,
          expires_at: expiresTs,
          ai_credits: creditsToSet,
          suspended: false,
        }).catch(() => {});
      }
      await addDoc(collection(db, 'subscriptions'), {
        uid: target.uid,
        gmail: target.gmail,
        plan: activatePlan,
        amount: customPrice,
        currency: 'EGP',
        duration_days: activateDays,
        starts_at: startsTs,
        expires_at: expiresTs,
        status: 'active',
        created_at: serverTimestamp(),
      });
      if (target.user_id) {
        void syncUpstashCredits({ mode: 'admin', userId: target.user_id, credits: creditsToSet });
      }
      await logAudit('ACTIVATE_PLAN', target.gmail, `${activatePlan} for ${activateDays}d @ ${customPrice}`);
      void notifyOwnerWhatsApp({
        type: 'payment_activation',
        message: buildOwnerActivationAlertMessage({
          screenshotUrl: '-',
          userName: target.name,
          userId: target.user_id || target.uid,
          plan: activatePlan,
          amount: customPrice,
          currency: 'EGP',
          methodName: 'تفعيل إداري سريع',
          transferTime: new Date().toISOString(),
        }),
        metadata: {
          user_id: target.user_id || target.uid,
          gmail: target.gmail,
          plan: activatePlan,
          amount: customPrice,
          duration_days: activateDays,
          source: 'admin_quick_activate',
        },
      }).catch(() => {});
      setEditPlan(activatePlan);
      setEditExpiryDate(new Date(expiresMs).toISOString().slice(0, 10));
      setEditSuspended(false);
      setAdminNotice(`تم تفعيل باقة ${activatePlan} للحساب ${target.gmail} (${target.user_id || ''})`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleExtendUser = async (target: UserProfile, days = 30) => {
    const existingMs = parseTimestampMs(target.expires_at);
    const baseMs = existingMs !== null ? Math.max(Date.now(), existingMs) : Date.now();
    const nextMs = baseMs + days * 24 * 60 * 60 * 1000;
    const nextTs = Timestamp.fromMillis(nextMs);

    await updateDoc(doc(db, 'users', target.uid), {
      expires_at: nextTs,
      updated_at: serverTimestamp(),
    });
    if (editingUid === target.uid) {
      setEditExpiryDate(new Date(nextMs).toISOString().slice(0, 10));
    }
    await logAudit('EXTEND_PLAN', target.gmail, `+${days} days`);
    setAdminNotice(`تم تمديد اشتراك ${target.gmail} لمدة ${days} يوم`);
  };

  const handleToggleSuspend = async (target: UserProfile) => {
    const nextSuspended = !target.suspended;
    await updateDoc(doc(db, 'users', target.uid), {
      suspended: nextSuspended,
      updated_at: serverTimestamp(),
    });
    if (editingUid === target.uid) {
      setEditSuspended(nextSuspended);
    }
    await logAudit(nextSuspended ? 'SUSPEND_USER' : 'UNSUSPEND_USER', target.gmail, `suspended=${nextSuspended}`);
    setAdminNotice(
      nextSuspended
        ? `تم إيقاف حساب ${target.gmail} مؤقتاً`
        : `تم إعادة تفعيل حساب ${target.gmail}`
    );
  };

  const handleCreditAction = async (
    target: UserProfile,
    mode: 'add' | 'deduct' | 'zero' | 'unlimited' | 'toggle_unlimited',
    amount = creditStepAmount
  ) => {
    let nextCredits = target.ai_credits;
    let nextUnlimited = Boolean(target.ai_unlimited);

    if (mode === 'toggle_unlimited') {
      nextUnlimited = !nextUnlimited;
    } else {
      const updated = computeUpdatedCredits(target.ai_credits, mode, amount);
      nextCredits = updated.ai_credits;
      nextUnlimited = updated.ai_unlimited;
    }

    await updateDoc(doc(db, 'users', target.uid), {
      ai_credits: nextCredits,
      ai_unlimited: nextUnlimited,
      updated_at: serverTimestamp(),
    });
    if (target.uid.startsWith('manual_')) {
      await updateDoc(doc(db, 'pending_activations', emailToPendingDocId(target.gmail)), {
        ai_credits: nextCredits,
        ai_unlimited: nextUnlimited,
      }).catch(() => {});
    }
    if (target.user_id && !nextUnlimited) {
      void syncUpstashCredits({ mode: 'admin', userId: target.user_id, credits: nextCredits });
    }
    await logAudit(
      'UPDATE_AI_CREDITS',
      target.gmail,
      `mode=${mode}, amount=${amount}, credits=${nextCredits}, unlimited=${nextUnlimited}`
    );
    setAdminNotice(
      nextUnlimited
        ? `تم تفعيل رصيد ذكاء اصطناعي غير محدود (∞) للحساب ${target.gmail}`
        : `تم تحديث رصيد ${target.gmail} إلى ${nextCredits}`
    );
  };

  const handleToggleUserFeature = async (target: UserProfile, feat: FeatureCatalogItem) => {
    setAdminError(null);
    const subStatus = resolveSubscriptionStatus(target, false);
    const currentlyUnlocked = isFeatureUnlockedForUser(feat, {
      effectivePlan: target.plan,
      isPaidActive: subStatus.isPaidActive,
      isAdmin: false,
      isSuspended: Boolean(target.suspended),
      unlockedFeatures: target.unlocked_features,
      lockedFeatures: target.locked_features,
    });

    const prevUnlocked = new Set(target.unlocked_features || []);
    const prevLocked = new Set(target.locked_features || []);

    if (currentlyUnlocked) {
      prevUnlocked.delete(feat.id);
      prevUnlocked.delete(feat.dashboardTabId);
      feat.relatedTabs.forEach((t) => prevUnlocked.delete(t));
      prevLocked.add(feat.id);
    } else {
      prevLocked.delete(feat.id);
      prevLocked.delete(feat.dashboardTabId);
      feat.relatedTabs.forEach((t) => prevLocked.delete(t));
      prevUnlocked.add(feat.id);
    }

    const nextUnlocked = Array.from(prevUnlocked);
    const nextLocked = Array.from(prevLocked);

    try {
      await updateDoc(doc(db, 'users', target.uid), {
        unlocked_features: nextUnlocked,
        locked_features: nextLocked,
        updated_at: serverTimestamp(),
      });
      await logAudit(
        currentlyUnlocked ? 'LOCK_USER_FEATURE' : 'UNLOCK_USER_FEATURE',
        target.gmail,
        `${feat.id} (${currentlyUnlocked ? 'OFF' : 'ON'})`
      );
      setAdminNotice(
        currentlyUnlocked
          ? isRtl
            ? `تم قفل ميزة "${feat.nameAr}" للحساب ${target.user_id || target.gmail}`
            : `Locked ${feat.nameEn} for ${target.gmail}`
          : isRtl
            ? `تم فتح ميزة "${feat.nameAr}" للحساب ${target.user_id || target.gmail}`
            : `Unlocked ${feat.nameEn} for ${target.gmail}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleSaveCountriesList = async (nextCodes: string[], label: string) => {
    setAdminError(null);
    const normalized = resolveEnabledCountries(nextCodes, false);
    setEnabledCountriesDraft(normalized);
    setSavingCountryCode(label);
    try {
      await setDoc(
        doc(db, 'settings', 'public'),
        {
          enabled_countries: normalized,
          expand_all_countries: normalized.length === ALL_ARAB_COUNTRY_CODES.length,
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );
      await logAudit('UPDATE_COUNTRIES', 'settings/public', `enabled=${normalized.length}/22 (${normalized.join(',')})`);
      setAdminNotice(
        isRtl
          ? `تم تحديث الدول المفعلة: ${normalized.length} مفعل / ${22 - normalized.length} متوقف`
          : `Updated active countries: ${normalized.length} ON / ${22 - normalized.length} OFF`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/public');
    } finally {
      setSavingCountryCode(null);
    }
  };

  const handleDeleteUserConfirmed = async (target: UserProfile) => {
    setDeletingUid(target.uid);
    try {
      await deleteDoc(doc(db, 'users', target.uid));
      await deleteDoc(doc(db, 'pending_activations', emailToPendingDocId(target.gmail))).catch(() => {});
      await logAudit('DELETE_USER', target.gmail, `Deleted ${target.user_id || target.uid}`);
      if (editingUid === target.uid) {
        setEditingUid(null);
      }
      setConfirmDeleteUser(null);
      setAdminNotice(`تم حذف الحساب ${target.gmail} نهائياً من قاعدة البيانات`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${target.uid}`);
    } finally {
      setDeletingUid(null);
    }
  };

  const handleSavePaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const cleanName = pmName.trim();
    const cleanWallet = pmWalletNumber.trim();
    const cleanNetwork = pmNetwork.trim();
    const cleanInstructions = pmInstructions.trim();

    if (!cleanName) {
      setAdminError(isRtl ? 'يرجى إدخال اسم وسيلة الدفع' : 'Payment method name is required');
      return;
    }

    setSavingMethod(true);
    try {
      if (editingMethodId) {
        await updateDoc(doc(db, 'payment_methods', editingMethodId), {
          name: cleanName.slice(0, 80),
          wallet_number: cleanWallet.slice(0, 160),
          network: cleanNetwork.slice(0, 40),
          instructions: cleanInstructions.slice(0, 600),
          active: pmActive,
          updated_at: serverTimestamp(),
        });
        await logAudit('UPDATE_PAYMENT_METHOD', cleanName, `id=${editingMethodId}, active=${pmActive}`);
        setAdminNotice(isRtl ? `تم تحديث وسيلة الدفع "${cleanName}"` : `Updated "${cleanName}"`);
      } else {
        await addDoc(collection(db, 'payment_methods'), {
          name: cleanName.slice(0, 80),
          wallet_number: cleanWallet.slice(0, 160),
          network: cleanNetwork.slice(0, 40),
          instructions: cleanInstructions.slice(0, 600),
          active: pmActive,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
        await logAudit('ADD_PAYMENT_METHOD', cleanName, `network=${cleanNetwork || '-'}`);
        setAdminNotice(
          isRtl
            ? `تمت إضافة وسيلة الدفع "${cleanName}" وستظهر تلقائياً في صفحة الاشتراك للعملاء`
            : `Added "${cleanName}"`
        );
      }

      setEditingMethodId(null);
      setPmName('');
      setPmWalletNumber('');
      setPmNetwork('');
      setPmInstructions('');
      setPmActive(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'payment_methods');
    } finally {
      setSavingMethod(false);
    }
  };

  const handleEditPaymentMethod = (m: PaymentMethodDoc) => {
    setEditingMethodId(m.id);
    setPmName(m.name);
    setPmWalletNumber(m.wallet_number || '');
    setPmNetwork(m.network || '');
    setPmInstructions(m.instructions || '');
    setPmActive(Boolean(m.active));
  };

  const handleTogglePaymentMethod = async (m: PaymentMethodDoc) => {
    try {
      await updateDoc(doc(db, 'payment_methods', m.id), {
        active: !m.active,
        updated_at: serverTimestamp(),
      });
      await logAudit(m.active ? 'PAUSE_PAYMENT_METHOD' : 'RESUME_PAYMENT_METHOD', m.name, `id=${m.id}`);
      setAdminNotice(
        !m.active
          ? isRtl ? `تم تشغيل وسيلة الدفع "${m.name}"` : `Enabled ${m.name}`
          : isRtl ? `تم إيقاف وسيلة الدفع "${m.name}"` : `Paused ${m.name}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payment_methods/${m.id}`);
    }
  };

  const handleDeletePaymentMethod = async (m: PaymentMethodDoc) => {
    try {
      await deleteDoc(doc(db, 'payment_methods', m.id));
      if (editingMethodId === m.id) {
        setEditingMethodId(null);
        setPmName('');
        setPmWalletNumber('');
        setPmNetwork('');
        setPmInstructions('');
      }
      await logAudit('DELETE_PAYMENT_METHOD', m.name, `id=${m.id}`);
      setAdminNotice(isRtl ? `تم حذف وسيلة الدفع "${m.name}"` : `Deleted ${m.name}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `payment_methods/${m.id}`);
    }
  };

  const handleCancelUserPlanFraud = async (target: UserProfile) => {
    setAdminError(null);
    setCancellingUid(target.uid);
    try {
      const cancelPatch = buildOwnerCancelPatch(serverTimestamp());
      await updateDoc(doc(db, 'users', target.uid), cancelPatch);

      if (target.uid.startsWith('manual_')) {
        await updateDoc(doc(db, 'pending_activations', emailToPendingDocId(target.gmail)), {
          plan: 'NONE',
          expires_at: null,
          ai_credits: 0,
          ai_unlimited: false,
          suspended: true,
        }).catch(() => {});
      }

      const activeSubsSnap = await getDocs(
        query(collection(db, 'subscriptions'), where('uid', '==', target.uid), where('status', '==', 'active'))
      ).catch(() => null);

      if (activeSubsSnap) {
        await Promise.allSettled(
          activeSubsSnap.docs.map((sDoc) =>
            updateDoc(doc(db, 'subscriptions', sDoc.id), {
              status: 'cancelled',
              note: OWNER_CANCEL_FRAUD_NOTE,
            })
          )
        );
      }

      if (editingUid === target.uid) {
        setEditPlan('NONE');
        setEditExpiryDate('');
        setEditSuspended(true);
      }

      await logAudit('CANCEL_PLAN_OWNER_FRAUD', target.gmail, `${target.user_id || target.uid} · ${OWNER_CANCEL_FRAUD_NOTE}`);
      void notifyOwnerWhatsApp({
        type: 'plan_cancelled',
        message: [
          'تنبيه إلغاء باقة في SouqSpy:',
          `- المستخدم: ${target.name} (${target.user_id || target.uid})`,
          `- البريد: ${target.gmail}`,
          `- السبب: ${OWNER_CANCEL_FRAUD_NOTE}`,
        ].join('\n'),
        metadata: {
          uid: target.uid,
          user_id: target.user_id || null,
          gmail: target.gmail,
          reason: OWNER_CANCEL_FRAUD_NOTE,
        },
      }).catch(() => {});
      setAdminNotice(
        isRtl
          ? `تم إلغاء باقة ${target.gmail} (${target.user_id || ''}) وتصفير الرصيد وإغلاق الدخول بالملاحظة: "${OWNER_CANCEL_FRAUD_NOTE}"`
          : `Cancelled ${target.gmail} (${OWNER_CANCEL_FRAUD_NOTE})`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    } finally {
      setCancellingUid(null);
    }
  };

  const handlePaymentDecision = async (pay: PaymentManualDoc, decision: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'payments_manual', pay.id), {
        status: decision,
        updated_at: serverTimestamp(),
      });
      if (decision === 'approved') {
        const credits = CANONICAL_AI_CREDITS[pay.plan] ?? CANONICAL_AI_CREDITS.STARTER;
        const nowMs = Date.now();
        const expiresMs = nowMs + 30 * 24 * 60 * 60 * 1000;
        const startsTs = Timestamp.fromMillis(nowMs);
        const expiresTs = Timestamp.fromMillis(expiresMs);

        await updateDoc(doc(db, 'users', pay.uid), {
          plan: pay.plan,
          expires_at: expiresTs,
          ai_credits: credits,
          suspended: false,
          updated_at: serverTimestamp(),
        });
        if (pay.user_id) {
          void syncUpstashCredits({ mode: 'admin', userId: pay.user_id, credits });
        }
        await addDoc(collection(db, 'subscriptions'), {
          uid: pay.uid,
          gmail: pay.gmail,
          plan: pay.plan,
          amount: pay.amount,
          currency: pay.currency,
          duration_days: 30,
          starts_at: startsTs,
          expires_at: expiresTs,
          status: 'active',
          created_at: serverTimestamp(),
        });

        const alertMsg = buildOwnerActivationAlertMessage({
          screenshotUrl: pay.cloudinary_url || pay.screenshot_url,
          userName: pay.user_name || pay.gmail,
          userId: pay.user_id || pay.uid,
          plan: pay.plan,
          amount: pay.amount,
          currency: pay.currency,
          methodName: pay.method,
          transferTime: pay.transfer_time || new Date().toISOString(),
        });
        void notifyOwnerWhatsApp({
          type: 'payment_activation',
          message: alertMsg,
          metadata: {
            payment_id: pay.id,
            user_id: pay.user_id || pay.uid,
            gmail: pay.gmail,
            plan: pay.plan,
            amount: pay.amount,
            currency: pay.currency,
            cloudinary_url: pay.cloudinary_url || pay.screenshot_url,
            public_id: pay.public_id || null,
          },
        }).catch(() => {});
      }
      await logAudit(`PAYMENT_${decision.toUpperCase()}`, pay.gmail, `${pay.plan} (${pay.amount} ${pay.currency})`);
      setAdminNotice(`تم ${decision === 'approved' ? 'قبول وتفعيل' : 'رفض'} طلب ${pay.gmail}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payments_manual/${pay.id}`);
    }
  };

  const handleDeletePaymentScreenshot = async (pay: PaymentManualDoc) => {
    setAdminError(null);
    const retention = getReceiptRetentionStatus({
      uploadedAt: pay.uploaded_at,
      createdAt: pay.created_at,
    });
    if (!retention.canDelete) {
      setAdminError(
        isRtl
          ? `لا يمكن حذف اسكرين الدفع قبل مرور ${RECEIPT_RETENTION_DAYS} يوماً من الرفع (متبقي ${retention.remainingDays} يوم)`
          : `Receipt screenshot cannot be deleted before ${RECEIPT_RETENTION_DAYS} days (${retention.remainingDays}d left)`
      );
      return;
    }

    setDeletingPaymentId(pay.id);
    try {
      if (pay.public_id) {
        await deletePaymentScreenshotFromCloudinary({
          publicId: pay.public_id,
          uploadedAtIso: retention.uploadedAtIso,
        });
      }
      await deleteDoc(doc(db, 'payments_manual', pay.id));
      await logAudit(
        'DELETE_PAYMENT_SCREENSHOT',
        pay.gmail,
        `id=${pay.id}, public_id=${pay.public_id || 'legacy'}`
      );
      setAdminNotice(
        isRtl
          ? `تم حذف اسكرين التحويل (${pay.public_id || pay.id}) من Cloudinary و Firestore`
          : `Deleted receipt screenshot ${pay.public_id || pay.id} from Cloudinary & Firestore`
      );
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : isRtl ? 'تعذر حذف اسكرين الدفع' : 'Failed to delete screenshot'
      );
    } finally {
      setDeletingPaymentId(null);
    }
  };

  const handleSaveUsdRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const trimmed = usdRateInput.trim();
    const parsedRate = trimmed ? Number(trimmed) : null;
    if (trimmed && (!Number.isFinite(parsedRate) || (parsedRate ?? 0) <= 0)) {
      setAdminError(isRtl ? 'أدخل سعر دولار صحيح أكبر من صفر' : 'Enter a valid USD rate > 0');
      return;
    }

    setSavingUsdRate(true);
    try {
      await setDoc(
        doc(db, 'settings', 'public'),
        {
          usd_rate: parsedRate,
          whatsapp_number: waInput.trim() || whatsappNumber,
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );
      await logAudit('UPDATE_USD_RATE', 'settings/public', `usd_rate=${parsedRate ?? 'null'}`);
      setAdminNotice(
        parsedRate
          ? isRtl
            ? `تم حفظ سعر الدولار اليوم (${parsedRate} EGP) وتحديث أسعار الدولار في صفحة الاشتراك`
            : `Saved daily USD rate (${parsedRate} EGP)`
          : isRtl
            ? 'تم مسح سعر الدولار اليوم (يعرض $ ... مؤقتاً)'
            : 'Cleared USD rate ($ ... placeholder active)'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/public');
    } finally {
      setSavingUsdRate(false);
    }
  };

  const handleSavePlanDraft = async (plan: PlanRecord) => {
    const draft = planDrafts[plan.id];
    if (!draft) return;

    try {
      await updateDoc(doc(db, 'plans', plan.id), {
        name_ar: draft.name_ar.trim() || plan.name_ar,
        name_en: draft.name_en.trim() || plan.name_en,
        'prices.EGP': CANONICAL_EGP_PRICES[plan.id],
        ai_credits: CANONICAL_AI_CREDITS[plan.id],
        updated_at: serverTimestamp(),
      });
      await logAudit('UPDATE_PLAN', plan.id, `name_ar=${draft.name_ar}`);
      setAdminNotice(
        isRtl
          ? `تم حفظ اسم باقة ${plan.id} مع الإبقاء على الأسعار والمميزات المعتمدة`
          : `Saved ${plan.id} plan details`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `plans/${plan.id}`);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users
      .filter(
        (u) =>
          !q ||
          (u.user_id || '').toLowerCase().includes(q) ||
          u.gmail.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q)
      )
      .sort((a, b) => (a.user_id || 'ZZZZ').localeCompare(b.user_id || 'ZZZZ'));
  }, [users, userSearch]);

  if (!hasStrictAdminAccess) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-xl p-6 text-center space-y-4">
          <h1 className="text-lg font-extrabold text-red-700">
            {isRtl ? 'غير مصرح لك بدخول لوحة الإدارة' : 'Admin Access Restricted'}
          </h1>
          <p className="text-sm text-slate-600">
            {isRtl
              ? 'هذه الصفحة مخصصة فقط لحساب الإدارة المعتمد.'
              : 'This page is restricted strictly to the authorized administrator account.'}
          </p>
          <button
            type="button"
            onClick={onExitAdmin}
            className="px-4 py-2 text-sm font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
          >
            {isRtl ? 'العودة للرئيسية' : 'Back to Home'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-xl font-extrabold text-slate-900">SouqSpy Admin</span>
          <span className="text-xs text-slate-500 font-mono">{currentAdminGmail}</span>
          <span className="text-[11px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded">
            PRO ∞
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenPersistenceTest}
            className="px-3.5 py-2 text-xs font-bold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
          >
            {isRtl ? 'اختبار حفظ البيانات' : 'Test Persistence'}
          </button>
          <button
            type="button"
            onClick={onOpenUserDashboard}
            className="px-3.5 py-2 text-xs font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
          >
            {isRtl ? 'فتح لوحة الأدوات' : 'Open App Workspace'}
          </button>
          <button
            type="button"
            onClick={onExitAdmin}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>{isRtl ? 'الرئيسية' : 'Landing'}</span>
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2 p-1.5 bg-white border border-slate-200 rounded-xl">
          {(
            [
              { id: 'stats', ar: 'الإحصائيات', en: 'Stats', icon: BarChart2 },
              { id: 'payment-methods', ar: 'وسائل الدفع', en: 'Payment Methods', icon: Wallet },
              { id: 'pricing', ar: 'إدارة الأسعار والباقات', en: 'Manage Pricing', icon: CreditCard },
              { id: 'users', ar: 'المستخدمون والمدفوعات', en: 'Users & Payments', icon: Users },
              { id: 'discounts', ar: 'أكواد الخصم', en: 'Discount Codes', icon: Tag },
              { id: 'content', ar: 'إدارة Top 10', en: 'Manage Content', icon: Award },
              { id: 'ai-logs', ar: 'سجل AI والإعدادات', en: 'AI Logs & Settings', icon: Activity },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors ${
                  tab === item.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{isRtl ? item.ar : item.en}</span>
              </button>
            );
          })}
        </div>

        {serverEnvStatus?.apifyActorStatus?.primaryStopped && (
          <div role="alert" className="p-4 bg-red-50 border border-red-300 rounded-xl flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <div className="font-extrabold text-red-900">
                {isRtl ? 'تنبيه مصدر الإعلانات: الروبوت واقف' : 'Ads Actor Alert: Primary Actor Stopped'}
              </div>
              <p className="text-xs text-red-800">
                {serverEnvStatus.apifyActorStatus.alertMessageAr ||
                  (serverEnvStatus.apifyActorStatus.backupActive
                    ? `الروبوت الأساسي (${serverEnvStatus.apifyActorStatus.primaryActor}) توقف وتم التحويل تلقائياً للبديل (${serverEnvStatus.apifyActorStatus.backupActor}).`
                    : `الروبوت واقف حالياً — الموقع يعرض الإعلانات المحفوظة تلقائياً للعملاء بدون توقف.`)}
              </p>
              {serverEnvStatus.apifyActorStatus.lastError && (
                <p dir="ltr" className="text-[11px] font-mono text-red-700">
                  {serverEnvStatus.apifyActorStatus.lastError}
                </p>
              )}
            </div>
          </div>
        )}

        {adminNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm font-semibold text-emerald-800 flex items-center justify-between gap-2">
            <span>{adminNotice}</span>
            <button type="button" onClick={() => setAdminNotice(null)} className="text-xs underline">
              {isRtl ? 'إغلاق' : 'Dismiss'}
            </button>
          </div>
        )}

        {adminError && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm font-semibold text-red-700 flex items-center justify-between gap-2">
            <span>{adminError}</span>
            <button type="button" onClick={() => setAdminError(null)} className="text-xs underline">
              {isRtl ? 'إغلاق' : 'Dismiss'}
            </button>
          </div>
        )}

        {/* A) Stats */}
        {tab === 'stats' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">{isRtl ? 'إجمالي المستخدمين' : 'Total Users'}</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums mt-1">{stats.totalUsers}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">{isRtl ? 'المشتركون النشطون' : 'Active Paid Users'}</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">{stats.paidCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">{isRtl ? 'جدد اليوم' : 'New Today'}</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums mt-1">{stats.newTodayCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">{isRtl ? 'ينتهي خلال 3 أيام' : 'Expiring in 3d'}</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-amber-600 mt-1">{stats.expiringCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">{isRtl ? 'إيرادات الشهر المعتمدة' : 'Approved Revenue'}</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1">{stats.approvedRevenue.toLocaleString('en-US')}</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isRtl ? 'صيانة البيانات (تحويل التواريخ وأرقام SOUQ-XXXX)' : 'Data Migration (Timestamps & SOUQ IDs)'}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {isRtl
                    ? 'يفحص جميع الحسابات والاشتراكات لتحويل أي تاريخ نصي قديم إلى Firestore Timestamp وتعيين رقم SOUQ-1001... لأي حساب بدون رقم.'
                    : 'Converts legacy string expires_at fields to Firestore Timestamp and backfills missing SOUQ-XXXX IDs.'}
                </p>
              </div>
              <button
                type="button"
                disabled={migrating}
                onClick={() => void handleRunMigrationClick()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${migrating ? 'animate-spin' : ''}`} />
                <span>{migrating ? (isRtl ? 'جاري الفحص...' : 'Migrating...') : isRtl ? 'فحص وترحيل البيانات الآن' : 'Run Legacy Migration'}</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-bold text-slate-900 mb-4">
                {isRtl ? 'استخدام نماذج الذكاء الاصطناعي' : 'AI Usage by Model'}
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                {Object.entries(stats.modelCounts).map(([model, count]) => (
                  <div key={model} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="text-xs font-mono text-slate-600 truncate">{model}</div>
                    <div className="text-xl font-extrabold font-mono tabular-nums mt-1">{count}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* B0) Payment Methods Management (Owner Dynamic Controls) */}
        {tab === 'payment-methods' && (
          <div className="space-y-6">
            <form onSubmit={handleSavePaymentMethod} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {editingMethodId
                      ? isRtl ? 'تعديل وسيلة الدفع' : 'Edit Payment Method'
                      : isRtl ? 'إضافة وسيلة دفع جديدة' : 'Add New Payment Method'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isRtl
                      ? 'أي وسيلة تضيفها أو تعدلها تظهر فوراً للعملاء في صفحة الاشتراك وبوت خدمة العملاء بدون تعديل كود.'
                      : 'Active methods added here appear automatically in checkout and the support bot.'}
                  </p>
                </div>

                {/* Quick Name/Network Presets — wallet/number intentionally stays empty */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: 'فودافون كاش', net: '' },
                    { label: 'انستاباي', net: '' },
                    { label: 'USDT TRC20', net: 'TRC20' },
                    { label: 'USDT BEP20', net: 'BEP20' },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setPmName(preset.label);
                        setPmNetwork(preset.net);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isRtl ? 'اسم وسيلة الدفع *' : 'Method Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={pmName}
                    onChange={(e) => setPmName(e.target.value)}
                    placeholder={isRtl ? 'مثال: فودافون كاش أو انستاباي أو USDT' : 'e.g. Vodafone Cash, InstaPay, USDT'}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isRtl ? 'رقم / عنوان المحفظة (أدخله بنفسك)' : 'Wallet Number / Address'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={pmWalletNumber}
                    onChange={(e) => setPmWalletNumber(e.target.value)}
                    placeholder={isRtl ? 'أدخل الرقم أو العنوان هنا' : 'Enter wallet number or address'}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isRtl ? 'الشبكة (لو USDT مثلاً TRC20 / BEP20)' : 'Network (if USDT)'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={pmNetwork}
                    onChange={(e) => setPmNetwork(e.target.value)}
                    placeholder="TRC20 / BEP20"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isRtl ? 'تعليمات التحويل للعميل' : 'Customer Instructions'}
                </label>
                <textarea
                  rows={2}
                  value={pmInstructions}
                  onChange={(e) => setPmInstructions(e.target.value)}
                  placeholder={
                    isRtl
                      ? 'مثال: حول المبلغ مطابقاً لسعر الباقة بالضبط ثم ارفع صورة الإيصال ليتم التفعيل فوراً.'
                      : 'Instructions shown to the customer before transferring'
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pmActive}
                    onChange={(e) => setPmActive(e.target.checked)}
                  />
                  <span>{isRtl ? 'الوسيلة مفعلة وتظهر للعملاء الآن' : 'Active and visible to customers'}</span>
                </label>

                <div className="flex items-center gap-2">
                  {editingMethodId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMethodId(null);
                        setPmName('');
                        setPmWalletNumber('');
                        setPmNetwork('');
                        setPmInstructions('');
                        setPmActive(true);
                      }}
                      className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      {isRtl ? 'إلغاء التعديل' : 'Cancel'}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingMethod}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {savingMethod
                        ? isRtl ? 'جاري الحفظ...' : 'Saving...'
                        : editingMethodId
                          ? isRtl ? 'حفظ التعديلات' : 'Save Changes'
                          : isRtl ? 'إضافة وسيلة الدفع' : 'Add Method'}
                    </span>
                  </button>
                </div>
              </div>
            </form>

            {/* Saved Payment Methods List */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">
                  {isRtl ? `وسائل الدفع المسجلة (${paymentMethods.length})` : `Configured Payment Methods (${paymentMethods.length})`}
                </h3>
              </div>

              {paymentMethods.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {isRtl
                    ? 'لا توجد وسائل دفع مضافة بعد. أضف فودافون كاش أو انستاباي أو USDT بالأعلى لتظهر فوراً في صفحة الاشتراك.'
                    : 'No payment methods added yet.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {paymentMethods.map((m) => (
                    <div key={m.id} className="py-4 flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">{m.name}</span>
                          {m.network && (
                            <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-slate-100 border border-slate-200 rounded text-slate-700">
                              {m.network}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                              m.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {m.active ? (isRtl ? 'مفعل' : 'Active') : (isRtl ? 'متوقف' : 'Paused')}
                          </span>
                        </div>
                        <div className="text-xs font-mono text-slate-700">
                          {isRtl ? 'رقم/عنوان المحفظة:' : 'Wallet:'}{' '}
                          <span className="font-bold text-slate-900">
                            {m.wallet_number || (isRtl ? 'غير محدد' : 'Not set')}
                          </span>
                        </div>
                        {m.instructions && (
                          <p className="text-xs text-slate-600 leading-relaxed">{m.instructions}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEditPaymentMethod(m)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'تعديل' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTogglePaymentMethod(m)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border rounded-lg ${
                            m.active
                              ? 'border-amber-200 text-amber-800 hover:bg-amber-50'
                              : 'border-emerald-200 text-emerald-800 hover:bg-emerald-50'
                          }`}
                        >
                          {m.active ? <PauseCircle className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5" />}
                          <span>{m.active ? (isRtl ? 'إيقاف' : 'Pause') : (isRtl ? 'تشغيل' : 'Enable')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePaymentMethod(m)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-red-200 text-red-700 rounded-lg hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'حذف' : 'Delete'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* B) Daily USD Exchange Rate & Canonical Plans */}
        {tab === 'pricing' && (
          <div className="space-y-6">
            <form
              onSubmit={(e) => void handleSaveUsdRate(e)}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {isRtl ? 'سعر الدولار اليوم (لحساب الأسعار بالدولار تلقائياً)' : 'Daily USD Exchange Rate (EGP per 1 USD)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {isRtl
                      ? 'لا يتم افتراض أي سعر صرف ثابت. أدخل سعر الدولار بالجنيه وسيتم حساب سعر كل باقة بالدولار تلقائياً وقبول إيصالات الدفع بالجنيه أو الدولار.'
                      : 'No hardcoded exchange rate fallback. Enter 1 USD in EGP to compute USD prices automatically and accept EGP or USD receipts.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    dir="ltr"
                    value={usdRateInput}
                    onChange={(e) => setUsdRateInput(e.target.value)}
                    placeholder={isRtl ? 'مثال: 50' : 'e.g. 50'}
                    className="w-36 px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={savingUsdRate}
                    className="px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingUsdRate
                      ? isRtl ? 'جاري الحفظ...' : 'Saving...'
                      : isRtl ? 'حفظ سعر الدولار اليوم' : 'Save USD Rate'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                {(['STARTER', 'PRO', 'AGENCY'] as const).map((pid) => {
                  const egp = CANONICAL_EGP_PRICES[pid];
                  const liveInputRate = usdRateInput.trim() ? Number(usdRateInput.trim()) : null;
                  const previewUsd = computeUsdPriceFromEgp(
                    egp,
                    liveInputRate && liveInputRate > 0 ? liveInputRate : usdRate
                  );
                  return (
                    <div key={pid} className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs font-mono">
                      <span className="font-bold text-slate-800">{pid}</span>
                      <span>
                        {egp.toLocaleString('en-US')} EGP /{' '}
                        <span className="font-bold text-emerald-700">{formatUsdBadgeValue(previewUsd)}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </form>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {plans.map((plan) => {
                const egp = CANONICAL_EGP_PRICES[plan.id];
                const usd = computeUsdPriceFromEgp(egp, usdRate);
                const draft = planDrafts[plan.id] || {
                  name_ar: plan.name_ar,
                  name_en: plan.name_en,
                  price: egp,
                  ai_credits: CANONICAL_AI_CREDITS[plan.id],
                  features_ar: plan.features_ar.join('\n'),
                  features_en: plan.features_en.join('\n'),
                };
                const updateDraft = (patch: Partial<PlanDraft>) => {
                  setPlanDrafts((prev) => ({
                    ...prev,
                    [plan.id]: { ...draft, ...patch },
                  }));
                };

                return (
                  <div key={plan.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-slate-900">{plan.id}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'plans', plan.id), {
                            enabled: !plan.enabled,
                            updated_at: serverTimestamp(),
                          });
                          await logAudit('TOGGLE_PLAN', plan.id, `enabled=${!plan.enabled}`);
                        }}
                        className={`px-2.5 py-1 text-xs font-bold rounded ${
                          plan.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {plan.enabled ? (isRtl ? 'مفعل' : 'Enabled') : (isRtl ? 'معطل' : 'Disabled')}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'اسم الباقة (عربي)' : 'Plan Name (AR)'}</label>
                        <input
                          type="text"
                          value={draft.name_ar}
                          onChange={(e) => updateDraft({ name_ar: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'اسم الباقة (EN)' : 'Plan Name (EN)'}</label>
                        <input
                          type="text"
                          value={draft.name_en}
                          onChange={(e) => updateDraft({ name_en: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-slate-500">{isRtl ? 'السعر الثابت' : 'Fixed Price'}</div>
                        <div className="font-bold text-slate-900 mt-0.5">
                          {egp.toLocaleString('en-US')} EGP / {formatUsdBadgeValue(usd)}
                        </div>
                      </div>
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-slate-500">AI Credits</div>
                        <div className="font-bold text-emerald-700 mt-0.5">
                          {CANONICAL_AI_CREDITS[plan.id]}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-xs text-slate-500">{isRtl ? 'المميزات المعتمدة للباقة (5 مميزات):' : 'Canonical Plan Features (5):'}</div>
                      <ul className="space-y-1 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                        {plan.features_ar.map((f, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => void handleSavePlanDraft(plan)}
                        className="px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700"
                      >
                        {isRtl ? 'حفظ الاسم' : 'Save Name'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const canonical = DEFAULT_PLANS.find((d) => d.id === plan.id);
                          if (!canonical) return;
                          await setDoc(doc(db, 'plans', plan.id), {
                            ...canonical,
                            updated_at: serverTimestamp(),
                          });
                          setAdminNotice(`تمت مزامنة باقة ${plan.id} بالإعدادات الرسمية`);
                        }}
                        className="text-xs text-slate-600 hover:underline"
                      >
                        {isRtl ? 'مزامنة الرسمي' : 'Sync Canonical'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* C) Manage Users & Manual Payments */}
        {tab === 'users' && (
          <div className="space-y-6">
            {/* Submitted Payment Proofs (AI Auto-Verified & Manual) */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="text-base font-bold">
                {isRtl ? 'سجل اسكرينات الدفع (المراجعة الآلية واليدوية)' : 'Payment Screenshots Log'}
              </h2>
              {payments.length === 0 ? (
                <p className="text-sm text-slate-500">{isRtl ? 'لا توجد طلبات دفع حتى الآن.' : 'No payment receipts yet.'}</p>
              ) : (
                <div className="space-y-2">
                  {payments.map((pay) => {
                    const receiptUrl = pay.cloudinary_url || pay.screenshot_url;
                    const retention = getReceiptRetentionStatus({
                      uploadedAt: pay.uploaded_at,
                      createdAt: pay.created_at,
                    });
                    const waNotifyHref = buildOwnerActivationWhatsappUrl({
                      screenshotUrl: receiptUrl,
                      userName: pay.user_name || pay.gmail,
                      userId: pay.user_id || '-',
                      plan: pay.plan,
                      amount: pay.amount,
                      currency: pay.currency,
                      methodName: pay.method,
                      transferTime: pay.transfer_time || '-',
                    });
                    return (
                      <div key={pay.id} className="p-3 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-sm">
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div>
                            <span className="font-bold">{pay.user_name || pay.gmail}</span>{' '}
                            {pay.user_id && <span className="font-mono text-xs text-slate-600">({pay.user_id})</span>}
                            {' · '}
                            <span className="font-mono">{pay.plan}</span> ·{' '}
                            <span className="font-mono font-bold">{pay.amount} {pay.currency}</span> · {pay.method} ·{' '}
                            <span
                              className={`px-1.5 py-0.5 text-xs font-bold rounded ${
                                pay.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : pay.status === 'rejected'
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {pay.status === 'approved'
                                ? isRtl ? 'مفعل' : 'Approved'
                                : pay.status === 'rejected'
                                  ? isRtl ? 'مرفوض' : 'Rejected'
                                  : isRtl ? 'قيد المراجعة' : 'Pending'}
                            </span>
                            {pay.ai_verified && (
                              <span className="ms-1.5 px-1.5 py-0.5 text-[11px] font-bold bg-slate-100 text-slate-800 rounded">
                                AI
                              </span>
                            )}
                          </div>
                          {Boolean(pay.transfer_time || pay.ai_reason || pay.public_id || pay.uploaded_at) && (
                            <div className="text-xs text-slate-500 space-y-0.5">
                              <div>
                                {pay.transfer_time ? `${isRtl ? 'وقت التحويل:' : 'Transfer:'} ${pay.transfer_time} · ` : ''}
                                {pay.ai_reason ? `${pay.ai_reason}` : ''}
                              </div>
                              {Boolean(pay.public_id || pay.uploaded_at) && (
                                <div className="font-mono text-[11px] text-slate-500 truncate" dir="ltr">
                                  {pay.public_id ? `Cloudinary: ${pay.public_id}` : ''}
                                  {pay.uploaded_at ? ` · ${formatDisplayDate(pay.uploaded_at, lang === 'ar' ? 'ar' : 'en')}` : ''}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <a href={receiptUrl} target="_blank" rel="noreferrer" className="px-2.5 py-1 text-xs border border-slate-200 rounded hover:bg-slate-50">
                            {isRtl ? 'الاسكرين (Cloudinary)' : 'Screenshot'}
                          </a>
                          <a href={waNotifyHref} target="_blank" rel="noreferrer" className="px-2.5 py-1 text-xs border border-emerald-200 text-emerald-700 rounded hover:bg-emerald-50">
                            {isRtl ? 'إشعار واتساب' : 'WhatsApp'}
                          </a>
                          <button
                            type="button"
                            disabled={!retention.canDelete || deletingPaymentId === pay.id}
                            onClick={() => void handleDeletePaymentScreenshot(pay)}
                            title={
                              retention.canDelete
                                ? isRtl ? 'حذف الاسكرين من Cloudinary و Firestore' : 'Delete from Cloudinary & Firestore'
                                : isRtl
                                  ? `متاح للحذف بعد مرور 30 يوماً (متبقي ${retention.remainingDays} يوم)`
                                  : `Available after 30 days (${retention.remainingDays}d left)`
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded ${
                              retention.canDelete
                                ? 'bg-red-600 text-white hover:bg-red-700'
                                : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>
                              {deletingPaymentId === pay.id
                                ? '...'
                                : retention.canDelete
                                  ? isRtl ? 'حذف الاسكرين' : 'Delete Screenshot'
                                  : isRtl ? `حذف الاسكرين (${retention.remainingDays}ي)` : `Delete (${retention.remainingDays}d)`}
                            </span>
                          </button>
                          {pay.status === 'pending' && (
                            <>
                              <button type="button" onClick={() => void handlePaymentDecision(pay, 'approved')} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-emerald-600 text-white rounded">
                                <Check className="w-3.5 h-3.5" /> {isRtl ? 'تفعيل' : 'Approve'}
                              </button>
                              <button type="button" onClick={() => void handlePaymentDecision(pay, 'rejected')} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-red-600 text-white rounded">
                                <X className="w-3.5 h-3.5" /> {isRtl ? 'رفض' : 'Reject'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Escalated Customer Complaints from Support Chatbot */}
            {supportTickets.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <MessageSquareWarning className="w-4 h-4 text-amber-600" />
                  <h2 className="text-base font-bold">
                    {isRtl ? `شكاوى العملاء المحولة من الشات (${supportTickets.length})` : `Escalated Support Tickets (${supportTickets.length})`}
                  </h2>
                </div>
                <div className="divide-y divide-slate-200 text-xs">
                  {supportTickets.slice(0, 20).map((tk) => (
                    <div key={tk.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-900">{tk.user_name}</span>{' '}
                        <span className="font-mono text-slate-600">({tk.user_id})</span> ·{' '}
                        <span className="font-mono">{tk.plan}</span> ·{' '}
                        <span className="text-slate-500">{tk.created_at_iso}</span>
                        <p className="text-slate-700 mt-0.5">{tk.message}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Users Control Center */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">{isRtl ? 'إدارة المستخدمين الكاملة' : 'Full User Management'}</h2>
                  <p className="text-xs text-slate-500">
                    {isRtl
                      ? 'ابحث برقم العضوية (SOUQ-1001) أو الجيميل أو الاسم، أو أضف مستخدماً جديداً وأدر الرصيد والباقات.'
                      : 'Search by SOUQ ID, Gmail, or Name; add users, edit plans/expiry, and manage AI credits.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder={isRtl ? 'ابحث بـ SOUQ-1001 أو الجيميل أو الاسم...' : 'Search SOUQ ID, Gmail, or Name...'}
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-72"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAddUser((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{isRtl ? 'إضافة مستخدم جديد' : 'Add New User'}</span>
                  </button>
                </div>
              </div>

              {/* Add New User Panel */}
              {showAddUser && (
                <form onSubmit={handleCreateUser} className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <div className="text-sm font-bold text-slate-900">
                    {isRtl ? 'إضافة مستخدم جديد وتخصيص رقم SOUQ-XXXX تلقائياً' : 'Add New User (Auto-assigns SOUQ-XXXX)'}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'الاسم' : 'Name'}</label>
                      <input
                        type="text"
                        value={newUserName}
                        onChange={(e) => setNewUserName(e.target.value)}
                        placeholder={isRtl ? 'اسم العميل' : 'Full name'}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs text-slate-500 mb-1">Gmail *</label>
                      <input
                        type="email"
                        required
                        value={newUserGmail}
                        onChange={(e) => setNewUserGmail(e.target.value)}
                        placeholder="user@gmail.com"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'الدولة' : 'Country'}</label>
                      <select
                        value={newUserCountry}
                        onChange={(e) => setNewUserCountry(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {ARAB_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.flag} {isRtl ? c.nameAr : c.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'الباقة' : 'Plan'}</label>
                      <select
                        value={newUserPlan}
                        onChange={(e) => {
                          const p = e.target.value as 'NONE' | PlanId;
                          setNewUserPlan(p);
                          if (p === 'NONE') setNewUserCredits(0);
                          else setNewUserCredits(CANONICAL_AI_CREDITS[p]);
                        }}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        <option value="NONE">NONE</option>
                        <option value="STARTER">STARTER</option>
                        <option value="PRO">PRO</option>
                        <option value="AGENCY">AGENCY</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'تاريخ الانتهاء' : 'Expiry Date'}</label>
                      <input
                        type="date"
                        value={newUserExpiry}
                        onChange={(e) => setNewUserExpiry(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-slate-600">{isRtl ? 'رصيد AI:' : 'AI Credits:'}</label>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={newUserCredits}
                          onChange={(e) => setNewUserCredits(Number(e.target.value))}
                          className="w-24 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                        />
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newUserUnlimited}
                          onChange={(e) => setNewUserUnlimited(e.target.checked)}
                        />
                        <span>{isRtl ? 'رصيد غير محدود (∞)' : 'Unlimited AI Credits (∞)'}</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={addingUser}
                        className="px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {addingUser ? (isRtl ? 'جاري الإضافة...' : 'Adding...') : isRtl ? 'إنشاء المستخدم' : 'Create User'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddUser(false)}
                        className="px-3 py-2 text-xs border border-slate-200 bg-white rounded-lg"
                      >
                        {isRtl ? 'إلغاء' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Inline Delete Confirmation */}
              {confirmDeleteUser && (
                <div role="alertdialog" className="p-4 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm text-red-900 font-bold">
                    {isRtl
                      ? `هل أنت متأكد من حذف الحساب ${confirmDeleteUser.gmail} (${confirmDeleteUser.user_id || ''}) نهائياً من Firestore؟`
                      : `Permanently delete ${confirmDeleteUser.gmail} (${confirmDeleteUser.user_id || ''}) from Firestore?`}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingUid === confirmDeleteUser.uid}
                      onClick={() => void handleDeleteUserConfirmed(confirmDeleteUser)}
                      className="px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-lg hover:bg-red-700 disabled:opacity-60"
                    >
                      {deletingUid === confirmDeleteUser.uid
                        ? isRtl ? 'جاري الحذف...' : 'Deleting...'
                        : isRtl ? 'تأكيد الحذف النهائي' : 'Confirm Permanent Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteUser(null)}
                      className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      {isRtl ? 'إلغاء' : 'Cancel'}
                    </button>
                  </div>
                </div>
              )}

              {/* Edit / Manage User Full Panel */}
              {editingUser && (
                <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {isRtl ? `إدارة الحساب:` : `Manage User:`}
                      </span>
                      <span className="px-2 py-0.5 text-xs font-mono font-bold bg-slate-900 text-white rounded">
                        {editingUser.user_id || 'SOUQ-...'}
                      </span>
                      <span className="text-xs font-mono text-slate-700">{editingUser.gmail}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingUid(null)}
                      className="px-3 py-1 text-xs border border-slate-200 bg-white rounded-lg"
                    >
                      {isRtl ? 'إغلاق اللوحة' : 'Close'}
                    </button>
                  </div>

                  {/* Section 1: Edit Profile, Plan, Timestamp Expiry & Suspension */}
                  <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'الاسم' : 'Name'}</label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs text-slate-500 mb-1">Gmail</label>
                      <input
                        type="email"
                        value={editGmail}
                        onChange={(e) => setEditGmail(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'الدولة' : 'Country'}</label>
                      <select
                        value={editCountry}
                        onChange={(e) => setEditCountry(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {ARAB_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.flag} {isRtl ? c.nameAr : c.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'الباقة' : 'Plan'}</label>
                      <select
                        value={editPlan}
                        onChange={(e) => setEditPlan(e.target.value as 'NONE' | PlanId)}
                        className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        <option value="NONE">NONE</option>
                        <option value="STARTER">STARTER</option>
                        <option value="PRO">PRO</option>
                        <option value="AGENCY">AGENCY</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'تاريخ الانتهاء (Timestamp)' : 'Expiry Date (Timestamp)'}</label>
                      <div className="flex items-center gap-1">
                        <input
                          type="date"
                          value={editExpiryDate}
                          onChange={(e) => setEditExpiryDate(e.target.value)}
                          className="w-full px-2 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                        />
                        {editExpiryDate && (
                          <button
                            type="button"
                            onClick={() => setEditExpiryDate('')}
                            title={isRtl ? 'مسح التاريخ' : 'Clear date'}
                            className="px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-500"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editSuspended}
                        onChange={(e) => setEditSuspended(e.target.checked)}
                      />
                      <span>{isRtl ? 'إيقاف الحساب مؤقتاً (Suspended)' : 'Suspend Account'}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleSaveUserDetails(editingUser)}
                      className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800"
                    >
                      {isRtl ? 'حفظ التعديلات' : 'Save User Details'}
                    </button>
                  </div>

                  {/* Section 2: Quick Activate & Record Subscription */}
                  <div id="admin-quick-activate" className="pt-3 border-t border-slate-200 flex flex-wrap items-end gap-3">
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'تفعيل سريع مع تسجيل اشتراك' : 'Quick Activate + Log Subscription'}</label>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={activatePlan}
                          onChange={(e) => {
                            const nextPlan = e.target.value as PlanId;
                            setActivatePlan(nextPlan);
                            setCustomPrice(CANONICAL_EGP_PRICES[nextPlan]);
                          }}
                          className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="STARTER">STARTER</option>
                          <option value="PRO">PRO</option>
                          <option value="AGENCY">AGENCY</option>
                        </select>
                        <select value={activateDays} onChange={(e) => setActivateDays(Number(e.target.value) as 30 | 90 | 365)} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
                          <option value={30}>30 {isRtl ? 'يوم' : 'days'}</option>
                          <option value={90}>90 {isRtl ? 'يوم' : 'days'}</option>
                          <option value={365}>365 {isRtl ? 'يوم' : 'days'}</option>
                        </select>
                        <input
                          type="number"
                          value={customPrice}
                          onChange={(e) => setCustomPrice(Number(e.target.value))}
                          placeholder="Price"
                          className="px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white w-28"
                        />
                        <button type="button" onClick={() => void handleActivateUser(editingUser)} className="px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700">
                          {isRtl ? 'تفعيل الباقة + تسجيل اشتراك' : 'Activate & Log'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Section 3: AI Credits Full Controls (Admin-side safe deduction & unlimited) */}
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-800">
                        {isRtl ? 'إدارة رصيد الذكاء الاصطناعي:' : 'AI Credits Control:'}{' '}
                        <span className="font-mono text-emerald-700">
                          {editingUser.ai_unlimited ? '∞ غير محدود' : editingUser.ai_credits}
                        </span>
                      </span>
                      <span className="text-slate-500">
                        {isRtl
                          ? `العمليات المسجلة في ai_usage لهذا الحساب: ${usageCountByUid[editingUser.uid] || usageCountByUid[editingUser.gmail.toLowerCase()] || 0}`
                          : `Logged ai_usage calls: ${usageCountByUid[editingUser.uid] || usageCountByUid[editingUser.gmail.toLowerCase()] || 0}`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0.5}
                        step="0.5"
                        value={creditStepAmount}
                        onChange={(e) => setCreditStepAmount(Math.max(0.5, Number(e.target.value) || 0.5))}
                        className="w-20 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCreditAction(editingUser, 'add', creditStepAmount)}
                        className="px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                      >
                        +{creditStepAmount} {isRtl ? 'إضافة' : 'Add'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCreditAction(editingUser, 'deduct', creditStepAmount)}
                        className="px-3 py-1.5 text-xs font-bold bg-amber-600 text-white rounded-lg hover:bg-amber-700"
                      >
                        -{creditStepAmount} {isRtl ? 'خصم' : 'Deduct'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCreditAction(editingUser, 'deduct', 1)}
                        className="px-3 py-1.5 text-xs font-bold border border-slate-200 bg-white rounded-lg hover:bg-slate-100"
                      >
                        -1 {isRtl ? 'خصم 1' : 'Deduct 1'}
                      </button>
                      {(usageCountByUid[editingUser.uid] || usageCountByUid[editingUser.gmail.toLowerCase()] || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCreditAction(
                              editingUser,
                              'deduct',
                              usageCountByUid[editingUser.uid] || usageCountByUid[editingUser.gmail.toLowerCase()] || 0
                            )
                          }
                          className="px-3 py-1.5 text-xs font-bold border border-amber-300 bg-amber-50 text-amber-900 rounded-lg hover:bg-amber-100"
                        >
                          {isRtl ? 'خصم المستهلك' : 'Deduct Used'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCreditAction(editingUser, 'zero')}
                        className="px-3 py-1.5 text-xs font-bold border border-red-200 text-red-700 bg-white rounded-lg hover:bg-red-50"
                      >
                        {isRtl ? 'تصفير (0)' : 'Zero (0)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCreditAction(editingUser, 'toggle_unlimited')}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-lg ${
                          editingUser.ai_unlimited
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <InfinityIcon className="w-3.5 h-3.5" />
                        <span>
                          {editingUser.ai_unlimited
                            ? isRtl ? 'إلغاء غير محدود' : 'Disable Unlimited'
                            : isRtl ? 'تفعيل غير محدود (∞)' : 'Set Unlimited (∞)'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Section 4: Per-Feature On / Off Controls */}
                  <div className="pt-3 border-t border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {isRtl ? 'فتح / قفل الميزات الفردية لهذا العميل (13 ميزة):' : 'Per-Feature On / Off Overrides (13 Features):'}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {isRtl ? 'الأدمن فقط يملك فتح أو قفل أي ميزة يدوياً' : 'Admin-only manual per-feature override'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {FEATURE_CATALOG.map((feat) => {
                        const subStatus = resolveSubscriptionStatus(editingUser, false);
                        const unlocked = isFeatureUnlockedForUser(feat, {
                          effectivePlan: editingUser.plan,
                          isPaidActive: subStatus.isPaidActive,
                          isAdmin: false,
                          isSuspended: Boolean(editingUser.suspended),
                          unlockedFeatures: editingUser.unlocked_features,
                          lockedFeatures: editingUser.locked_features,
                        });
                        return (
                          <div
                            key={feat.id}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                              unlocked ? 'bg-emerald-50/60 border-emerald-200' : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{isRtl ? feat.nameAr : feat.nameEn}</div>
                              <div className="text-[11px] font-mono text-slate-500">{feat.tier}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleToggleUserFeature(editingUser, feat)}
                              className={`px-2.5 py-1 text-[11px] font-mono font-bold rounded shrink-0 ${
                                unlocked
                                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                              }`}
                            >
                              {unlocked ? (isRtl ? 'مفتوحة · On' : 'ON') : (isRtl ? 'مقفولة · Off' : 'OFF')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Users Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 text-start">{isRtl ? 'رقم العضوية' : 'User ID'}</th>
                      <th className="py-2.5 px-3 text-start">{isRtl ? 'المستخدم' : 'User'}</th>
                      <th className="py-2.5 px-3 text-start">{isRtl ? 'الدولة' : 'Country'}</th>
                      <th className="py-2.5 px-3 text-start">{isRtl ? 'الباقة والحالة' : 'Plan & Status'}</th>
                      <th className="py-2.5 px-3 text-start">{isRtl ? 'الانتهاء' : 'Expiry'}</th>
                      <th className="py-2.5 px-3 text-end">{isRtl ? 'رصيد AI / استهلاك' : 'AI Credits / Used'}</th>
                      <th className="py-2.5 px-3 text-end">{isRtl ? 'إجراءات' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredUsers.map((u) => {
                      const subStatus = resolveSubscriptionStatus(u, false);
                      const usedCount = usageCountByUid[u.uid] || usageCountByUid[u.gmail.toLowerCase()] || 0;
                      const badge = subStatus.isSuspended
                        ? { text: isRtl ? 'موقوف' : 'Suspended', cls: 'bg-red-100 text-red-800' }
                        : subStatus.isExpired
                          ? { text: isRtl ? 'منتهي' : 'Expired', cls: 'bg-amber-100 text-amber-800' }
                          : subStatus.isPaidActive
                            ? { text: isRtl ? 'نشط' : 'Active', cls: 'bg-emerald-100 text-emerald-800' }
                            : { text: isRtl ? 'غير مشترك' : 'Free', cls: 'bg-slate-100 text-slate-600' };

                      return (
                        <tr key={u.uid} className={editingUid === u.uid ? 'bg-slate-50' : ''}>
                          <td className="py-2.5 px-3">
                            {u.user_id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(u.user_id || '');
                                  setCopiedUserId(u.uid);
                                  setTimeout(() => setCopiedUserId(null), 1500);
                                }}
                                title={isRtl ? 'نسخ رقم العضوية' : 'Copy ID'}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono font-bold bg-slate-100 border border-slate-200 rounded hover:bg-slate-200"
                              >
                                <span>{u.user_id}</span>
                                {copiedUserId === u.uid ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3 text-slate-500" />
                                )}
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400 font-mono">-</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{u.name}</div>
                            <div className="text-xs text-slate-500 font-mono">{u.gmail}</div>
                            {u.note && (
                              <div className="text-[11px] font-semibold text-red-700 mt-0.5">{u.note}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono">{u.country}</td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold">{u.plan}</span>
                              <span className={`px-1.5 py-0.5 text-[11px] font-bold rounded ${badge.cls}`}>
                                {badge.text}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs">
                            {formatDisplayDate(u.expires_at, lang === 'ar' ? 'ar' : 'en')}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                            <div className="font-bold">
                              {u.ai_unlimited ? '∞' : u.ai_credits}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {isRtl ? `استخدم: ${usedCount}` : `Used: ${usedCount}`}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-end">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  openManageUser(u);
                                  setTimeout(() => {
                                    document.getElementById('admin-quick-activate')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                  }, 40);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold bg-emerald-600 text-white rounded hover:bg-emerald-700"
                              >
                                <Check className="w-3 h-3" />
                                <span>{isRtl ? 'تفعيل الباقة' : 'Activate Plan'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={cancellingUid === u.uid}
                                onClick={() => void handleCancelUserPlanFraud(u)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-60"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>{cancellingUid === u.uid ? '...' : isRtl ? 'إلغاء الباقة' : 'Cancel Plan'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openManageUser(u)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-slate-900 text-white rounded hover:bg-slate-800"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>{isRtl ? 'إدارة' : 'Manage'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleExtendUser(u, 30)}
                                className="px-2 py-1 text-xs border border-slate-200 rounded hover:bg-slate-50"
                              >
                                +30d
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleSuspend(u)}
                                title={u.suspended ? (isRtl ? 'فك الإيقاف' : 'Unsuspend') : (isRtl ? 'إيقاف الحساب' : 'Suspend')}
                                className={`p-1 border rounded ${
                                  u.suspended
                                    ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                    : 'border-amber-200 text-amber-700 hover:bg-amber-50'
                                }`}
                              >
                                {u.suspended ? <ShieldCheck className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUser(u)}
                                title={isRtl ? 'حذف نهائي' : 'Delete Permanently'}
                                className="p-1 text-red-600 border border-red-200 rounded hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* D) Discount Codes */}
        {tab === 'discounts' && (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!codeStr.trim()) return;
                await addDoc(collection(db, 'discount_codes'), {
                  code: codeStr.trim().toUpperCase(),
                  discount_percent: Number(codePct),
                  expires_at: codeExpiry,
                  max_uses: Number(codeMaxUses),
                  used_count: 0,
                  active: true,
                  created_at: serverTimestamp(),
                });
                setCodeStr('');
                setAdminNotice('تم إنشاء كود الخصم');
              }}
              className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
            >
              <div>
                <label className="block text-xs text-slate-500 mb-1">Code</label>
                <input required value={codeStr} onChange={(e) => setCodeStr(e.target.value)} placeholder="SOUQ25" className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Discount %</label>
                <input type="number" min={1} max={100} value={codePct} onChange={(e) => setCodePct(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Expiry</label>
                <input type="date" value={codeExpiry} onChange={(e) => setCodeExpiry(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Max Uses</label>
                <input type="number" min={1} value={codeMaxUses} onChange={(e) => setCodeMaxUses(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-sm font-bold rounded-lg">
                {isRtl ? 'إنشاء الكود' : 'Create Code'}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {discountCodes.map((dc) => (
                <div key={dc.id} className="p-4 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{dc.code}</span> · {dc.discount_percent}% · {dc.used_count}/{dc.max_uses} · {dc.expires_at}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateDoc(doc(db, 'discount_codes', dc.id), { active: !dc.active })}
                      className="px-2.5 py-1 text-xs border border-slate-200 rounded"
                    >
                      {dc.active ? (isRtl ? 'تعطيل' : 'Disable') : (isRtl ? 'تفعيل' : 'Enable')}
                    </button>
                    <button type="button" onClick={() => deleteDoc(doc(db, 'discount_codes', dc.id))} className="text-red-600 text-xs">
                      {isRtl ? 'حذف' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* E) Manage Content (Daily Top 10 from REAL Ads) */}
        {tab === 'content' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-bold">
              {isRtl ? 'إدارة قائمة Top 10 اليومية من الإعلانات الحقيقية فقط' : 'Pin Real Ads to Daily Top 10'}
            </h2>
            {ads.length === 0 ? (
              <p className="text-sm text-slate-500">
                {isRtl ? 'لا توجد إعلانات حقيقية مسحوبة بعد. ابحث من لوحة الأدوات أولاً ثم ثبت الأفضل هنا.' : 'No real ads saved yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {ads.slice(0, 30).map((ad) => (
                  <div key={ad.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900">{ad.advertiser_name} · {ad.country} · {ad.days_running}d</div>
                      <p className="text-xs text-slate-500 truncate">{ad.ad_text}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await updateDoc(doc(db, 'ads', ad.id), {
                          is_top10: !ad.is_top10,
                          top10_region: ad.country,
                        });
                        await logAudit('TOGGLE_TOP10', ad.id, `is_top10=${!ad.is_top10}`);
                      }}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg ${
                        ad.is_top10 ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {ad.is_top10 ? (isRtl ? 'مثبت في Top 10' : 'Pinned Top 10') : (isRtl ? 'تثبيت في Top 10' : 'Pin to Top 10')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* F) AI Logs & Admin Settings */}
        {tab === 'ai-logs' && (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const parsedRate = usdRateInput.trim() ? Number(usdRateInput.trim()) : null;
                const normalizedCountries = resolveEnabledCountries(enabledCountriesDraft, false);
                await setDoc(
                  doc(db, 'settings', 'public'),
                  {
                    whatsapp_number: waInput.trim(),
                    usd_rate: parsedRate && parsedRate > 0 ? parsedRate : null,
                    enabled_countries: normalizedCountries,
                    expand_all_countries: normalizedCountries.length === ALL_ARAB_COUNTRY_CODES.length,
                    updated_at: serverTimestamp(),
                  },
                  { merge: true }
                );
                await setDoc(doc(db, 'settings', 'admin'), {
                  admin_gmail: PRIMARY_ADMIN_GMAIL,
                  updated_at: serverTimestamp(),
                });
                await logAudit(
                  'UPDATE_SETTINGS',
                  'platform',
                  `WA=${waInput}, usd_rate=${parsedRate ?? 'null'}, enabled_countries=${normalizedCountries.length}/22, Admin=${PRIMARY_ADMIN_GMAIL}`
                );
                setAdminNotice(
                  isRtl
                    ? `تم حفظ الإعدادات وسعر الدولار وتفعيل ${normalizedCountries.length} دولة عربية بنجاح`
                    : `Saved WhatsApp, daily USD rate, and ${normalizedCountries.length}/22 Arab countries`
                );
              }}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
            >
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">
                    {isRtl ? 'جيميل الإدارة الوحيد (مقفل)' : 'Primary Admin Gmail (Locked)'}
                  </label>
                  <input
                    value={lockedAdminGmail}
                    readOnly
                    disabled
                    dir="ltr"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-100 text-slate-700 border border-slate-200 rounded-lg cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'رقم واتساب للاشتراكات' : 'WhatsApp Number'}</label>
                  <input value={waInput} onChange={(e) => setWaInput(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">{isRtl ? 'سعر الدولار اليوم (بالجنيه)' : 'Daily USD Rate (EGP)'}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    dir="ltr"
                    value={usdRateInput}
                    onChange={(e) => setUsdRateInput(e.target.value)}
                    placeholder={isRtl ? 'مثال: 50' : 'e.g. 50'}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-sm font-bold rounded-lg">
                  {isRtl ? 'حفظ الإعدادات' : 'Save Settings'}
                </button>
              </div>

              {/* All 22 Arab Countries Individual On / Off Controls */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {isRtl
                        ? `التحكم في الـ 22 دولة عربية (تشغيل / إيقاف كل دولة بشكل مستقل)`
                        : 'All 22 Arab Countries (Individual On / Off Controls)'}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {isRtl
                        ? `الحالة الحالية: ${enabledCountriesDraft.length} مفعل / ${22 - enabledCountriesDraft.length} متوقف (البداية 11 دولة، ويمكنك تشغيل أو إيقاف أي دولة من الـ 22 بزر On / Off فوراً)`
                        : `Active: ${enabledCountriesDraft.length} ON / ${22 - enabledCountriesDraft.length} OFF (11 initial launch markets; toggle any of the 22 anytime)`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingCountryCode !== null}
                      onClick={() => void handleSaveCountriesList([...ALL_ARAB_COUNTRY_CODES], 'ALL')}
                      className="px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {isRtl ? 'تفعيل الكل (22)' : 'Enable All (22)'}
                    </button>
                    <button
                      type="button"
                      disabled={savingCountryCode !== null}
                      onClick={() => void handleSaveCountriesList([...INITIAL_ACTIVE_COUNTRY_CODES], 'INITIAL11')}
                      className="px-3 py-1.5 text-xs font-bold bg-slate-100 text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-60"
                    >
                      {isRtl ? 'الـ 11 دولة الأساسية فقط' : '11 Launch Countries Only'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {ARAB_COUNTRIES.map((c) => {
                    const isOn = enabledCountriesDraft.includes(c.code);
                    return (
                      <div
                        key={c.code}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-xs ${
                          isOn ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {c.flag} {isRtl ? c.nameAr : c.nameEn}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {c.code} · {c.currency}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={savingCountryCode === c.code}
                          onClick={() => {
                            const nextCodes = isOn
                              ? enabledCountriesDraft.filter((code) => code !== c.code)
                              : [...enabledCountriesDraft, c.code];
                            void handleSaveCountriesList(nextCodes, c.code);
                          }}
                          className={`px-3 py-1 text-xs font-mono font-bold rounded shrink-0 transition-colors ${
                            isOn
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-slate-300 text-slate-800 hover:bg-slate-400'
                          }`}
                        >
                          {savingCountryCode === c.code ? '...' : isOn ? 'On' : 'Off'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isRtl ? 'مفاتيح التشغيل المطلوبة (مفتاحين فقط)' : 'Required Platform API Keys (2 Keys Only)'}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {isRtl
                      ? 'الموقع يحتاج مفتاحين فقط في ملف .env على السيرفر — البروكسي مدمج داخل روبوت Apify ولا يحتاج أي مفتاح منفصل.'
                      : 'Only 2 server .env keys are required — proxy is built inside the Apify actor.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span
                    className={`px-2.5 py-1 rounded-md font-bold ${
                      serverEnvStatus?.apifyActorStatus?.primaryStopped
                        ? 'bg-red-100 text-red-800'
                        : serverEnvStatus?.apifyConfigured
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {serverEnvStatus?.apifyActorStatus?.primaryStopped
                      ? 'الروبوت واقف'
                      : serverEnvStatus?.apifyConfigured
                        ? isRtl
                          ? 'روبوت Apify: جاهز'
                          : 'Apify Actor: Ready'
                        : isRtl
                          ? 'Apify: بانتظار المفتاح'
                          : 'Apify: Key Needed'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-slate-900">
                      {isRtl ? '1. مفتاح Apify (مصدر الإعلانات الحقيقية)' : '1. Apify Key (Real Ads Source)'}
                    </span>
                    <span className={`text-xs font-mono font-bold ${serverEnvStatus?.apifyConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {serverEnvStatus?.apifyConfigured ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <ul className="text-xs text-slate-600 space-y-1">
                    <li>• الروبوت الأساسي: <span dir="ltr" className="font-mono font-semibold text-slate-800">automation-lab/facebook-ads-library</span> ($0.50 / 1k Starter · $0.575 / 1k مجاني)</li>
                    <li>• الروبوت البديل التلقائي: <span dir="ltr" className="font-mono font-semibold text-slate-800">harshmaur/facebook-ads-library-scraper</span> ($0.50 / 1k)</li>
                    <li>• البروكسي مدمج جوه الروبوت (ممنوع استخدام apify/facebook-ads-scraper أو طلب مفتاح Proxy)</li>
                    <li>• استراتيجية التوفير: استخدام المجاني ($5/شهر) قبل Starter، كاش كل 6 ساعات، وحفظ الإعلانات القديمة للعميل.</li>
                  </ul>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-slate-900">
                      {isRtl ? '2. مفتاح CoArena (الذكاء الاصطناعي)' : '2. CoArena Key (AI Studio & Analysis)'}
                    </span>
                    <span className={`text-xs font-mono font-bold ${serverEnvStatus?.coarenaConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {serverEnvStatus?.coarenaConfigured ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {isRtl
                      ? 'مسؤول عن استوديو الإعلانات (15/30/60 ثانية)، توقع التريند، وتحليل إعلانات المنافسين عبر CoArena فقط (بدون OpenRouter).'
                      : 'Powers AI Ad Studio, trend prediction, and competitor analysis via CoArena only (no OpenRouter).'}
                  </p>
                </div>
              </div>

              <pre dir="ltr" className="p-3 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto">
{`APIFY_API_KEY=
COARENA_API_KEY=`}
              </pre>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm">
                {isRtl ? 'سجل استخدام الذكاء الاصطناعي' : 'AI Usage Logs'}
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-start">Gmail</th>
                    <th className="py-2.5 px-3 text-start">Feature</th>
                    <th className="py-2.5 px-3 text-start">Model Used</th>
                    <th className="py-2.5 px-3 text-end">Tokens</th>
                    <th className="py-2.5 px-3 text-end">Cost ($)</th>
                    <th className="py-2.5 px-3 text-start">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {aiUsage.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 px-3">{log.user_gmail}</td>
                      <td className="py-2 px-3">{log.feature}</td>
                      <td className="py-2 px-3 font-mono font-semibold">{log.ai_used}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">{log.tokens}</td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">${log.cost}</td>
                      <td className="py-2 px-3">{log.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {auditLogs.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                <h3 className="text-sm font-bold">{isRtl ? 'سجل العمليات الإدارية' : 'Audit Logs'}</h3>
                {auditLogs.slice(0, 15).map((log) => (
                  <div key={log.id} className="text-xs text-slate-600">
                    <span className="font-mono font-bold text-slate-900">{log.action}</span> · {log.target} · {log.details}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
