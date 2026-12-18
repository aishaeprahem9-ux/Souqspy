import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import { handleFirestoreError, isTransientNetworkError, OperationType } from './utils/firestoreErrors';
import { applyLanguageToDocument, readSavedLanguage, saveLanguage } from './utils/i18n';

function handleListenerError(error: unknown, operationType: OperationType, path: string): void {
  if (isTransientNetworkError(error)) {
    console.warn(`Firestore listener offline (${path}); will retry automatically when back online.`);
    return;
  }
  handleFirestoreError(error, operationType, path);
}
import {
  INITIAL_ACTIVE_COUNTRY_CODES,
  detectDialectFromCountry,
  resolveEnabledCountries,
} from './utils/arabCountries';
import {
  CANONICAL_AI_CREDITS,
  CANONICAL_EGP_PRICES,
  CANONICAL_PLAN_FEATURES,
  DEFAULT_PLANS,
  normalizeStrictPlanRecord,
  type CurrencyCode,
  type PlanId,
  type PlanRecord,
  type StrictDashboardTabId,
} from './utils/pricing';
import { getEffectiveAllowedTabs } from './utils/smartLock';
import {
  PRIMARY_ADMIN_GMAIL,
  buildNewUserPayload,
  buildReturningUserLoginPatch,
  computeNextUserSequence,
  emailToPendingDocId,
  formatSouqUserId,
  isAuthorizedAdminIdentity,
  isStrictAdminEmail,
  parseTimestampMs,
  resolveSubscriptionStatus,
} from './utils/userPersistence';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { LockedScreen } from './components/LockedScreen';
import { PaidDashboard } from './components/PaidDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { PublicLandingViewer } from './components/PublicLandingViewer';
import { PersistenceTestModal, type LoginAuditState } from './components/PersistenceTestModal';
import { SupportChatbot } from './components/SupportChatbot';
import { LegalPages, type LegalPageType } from './components/LegalPages';
import type { FxRateSnapshot } from './utils/fxPricing';
import type {
  AIUsageDoc,
  AlertDoc,
  AuditLogDoc,
  CollectionDoc,
  ConnectedAccountDoc,
  DiscountCodeDoc,
  FavoriteDoc,
  FollowedCompetitorDoc,
  LandingPageDoc,
  Language,
  PaymentManualDoc,
  PaymentMethodDoc,
  RealAdDoc,
  SavedSearchDoc,
  SearchHistoryDoc,
  SubscriptionDoc,
  SupportTicketDoc,
  UserProfile,
} from './types';
import { filterRecordsByOwner } from './utils/tenantIsolation';

type AppView = 'landing' | 'subscribe' | 'dashboard' | 'admin' | 'privacy' | 'terms' | 'refund';

function parseLocationRoute(): {
  view: AppView;
  subscribePlan: PlanId | null;
  dashboardTab: StrictDashboardTabId | null;
} {
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  const rawPlan = (params.get('plan') || '').toUpperCase();
  const subscribePlan: PlanId | null =
    rawPlan === 'STARTER' || rawPlan === 'PRO' || rawPlan === 'AGENCY'
      ? (rawPlan as PlanId)
      : null;
  const rawTab = (params.get('tab') || '') as StrictDashboardTabId;
  const dashboardTab = rawTab || null;

  if (path === '/subscribe') return { view: 'subscribe', subscribePlan, dashboardTab: null };
  if (path === '/dashboard') return { view: 'dashboard', subscribePlan: null, dashboardTab };
  if (path === '/admin') return { view: 'admin', subscribePlan: null, dashboardTab: null };
  if (path === '/privacy') return { view: 'privacy', subscribePlan: null, dashboardTab: null };
  if (path === '/terms') return { view: 'terms', subscribePlan: null, dashboardTab: null };
  if (path === '/refund') return { view: 'refund', subscribePlan: null, dashboardTab: null };
  return { view: 'landing', subscribePlan: null, dashboardTab: null };
}

function SouqSpyApp() {
  const initialRoute = useMemo(() => parseLocationRoute(), []);
  const [lang, setLang] = useState<Language>(() => readSavedLanguage());
  const handleChangeLang = useCallback((next: Language) => {
    setLang(next);
    saveLanguage(next);
    applyLanguageToDocument(next);
  }, []);
  const [selectedCountry, setSelectedCountry] = useState('EG');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>('EGP');
  const [view, setView] = useState<AppView>(initialRoute.view);
  const [subscribePlan, setSubscribePlan] = useState<PlanId | null>(initialRoute.subscribePlan);
  const [dashboardTab, setDashboardTab] = useState<StrictDashboardTabId | null>(initialRoute.dashboardTab);

  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loginAudit, setLoginAudit] = useState<LoginAuditState | null>(null);
  const [showPersistenceTest, setShowPersistenceTest] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const loginInFlightRef = useRef(false);

  const [rawPlans, setRawPlans] = useState<PlanRecord[]>(DEFAULT_PLANS);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [fxSnapshot, setFxSnapshot] = useState<FxRateSnapshot | null>(null);
  const [expandAllCountries, setExpandAllCountries] = useState(false);
  const [enabledCountries, setEnabledCountries] = useState<string[]>([...INITIAL_ACTIVE_COUNTRY_CODES]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodDoc[]>([]);
  const [whatsappNumber, setWhatsappNumber] = useState('201000000000');
  const [discountCodes, setDiscountCodes] = useState<DiscountCodeDoc[]>([]);
  const [activationNotice, setActivationNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/fx/rate')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; fx?: FxRateSnapshot } | null) => {
        if (active && data?.ok && data.fx) {
          setFxSnapshot(data.fx);
          setUsdRate(data.fx.effectiveRate);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const navigateTo = useCallback(
    (
      nextView: AppView,
      opts?: { plan?: PlanId | null; tab?: StrictDashboardTabId | null; replace?: boolean }
    ) => {
      const targetPath =
        nextView === 'subscribe'
          ? '/subscribe'
          : nextView === 'dashboard'
            ? '/dashboard'
            : nextView === 'admin'
              ? '/admin'
              : nextView === 'privacy'
                ? '/privacy'
                : nextView === 'terms'
                  ? '/terms'
                  : nextView === 'refund'
                    ? '/refund'
                    : '/';
      const params = new URLSearchParams();
      if (nextView === 'subscribe' && opts?.plan) {
        params.set('plan', opts.plan);
      }
      if (nextView === 'dashboard' && opts?.tab) {
        params.set('tab', opts.tab);
      }
      const queryStr = params.toString();
      const targetUrl = queryStr ? `${targetPath}?${queryStr}` : targetPath;
      const currentFull = `${window.location.pathname}${window.location.search}`;
      if (currentFull !== targetUrl) {
        if (opts?.replace) {
          window.history.replaceState({}, '', targetUrl);
        } else {
          window.history.pushState({}, '', targetUrl);
        }
      }
      setView(nextView);
      if (nextView === 'subscribe') {
        setSubscribePlan(opts?.plan ?? null);
      }
      if (nextView === 'dashboard') {
        setDashboardTab(opts?.tab ?? null);
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    []
  );

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocationRoute();
      setView(parsed.view);
      setSubscribePlan(parsed.subscribePlan);
      setDashboardTab(parsed.dashboardTab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const plans = useMemo(() => {
    const order: Record<string, number> = { STARTER: 0, PRO: 1, AGENCY: 2 };
    return [...rawPlans]
      .filter((p) => p.id === 'STARTER' || p.id === 'PRO' || p.id === 'AGENCY')
      .sort((a, b) => (order[a.id] ?? 9) - (order[b.id] ?? 9))
      .map((p) => normalizeStrictPlanRecord(p, usdRate));
  }, [rawPlans, usdRate]);

  // User-owned & Paid datasets (stored strictly in Firestore, scoped to currentUser.uid)
  const [ads, setAds] = useState<RealAdDoc[]>([]);
  const [favorites, setFavorites] = useState<FavoriteDoc[]>([]);
  const [collections, setCollections] = useState<CollectionDoc[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearchDoc[]>([]);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryDoc[]>([]);
  const [followedCompetitors, setFollowedCompetitors] = useState<FollowedCompetitorDoc[]>([]);
  const [alerts, setAlerts] = useState<AlertDoc[]>([]);
  const [landingPages, setLandingPages] = useState<LandingPageDoc[]>([]);
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedAccountDoc[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionDoc[]>([]);
  const [userAiUsage, setUserAiUsage] = useState<AIUsageDoc[]>([]);
  const [userPayments, setUserPayments] = useState<PaymentManualDoc[]>([]);

  // Admin-only collections
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allPayments, setAllPayments] = useState<PaymentManualDoc[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketDoc[]>([]);
  const [aiUsage, setAiUsage] = useState<AIUsageDoc[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDoc[]>([]);
  const [adminAds, setAdminAds] = useState<RealAdDoc[]>([]);

  const autoMigratedRef = useRef(false);

  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const lpParam = urlParams.get('lp');
  const favParam = urlParams.get('fav');
  const [publicDismissed, setPublicDismissed] = useState(false);

  const isAdmin = useMemo(() => {
    if (!userProfile) return false;
    return isAuthorizedAdminIdentity(userProfile.gmail, auth.currentUser?.email);
  }, [userProfile]);

  useEffect(() => {
    if (view === 'admin' && authReady && !isAdmin) {
      navigateTo('landing', { replace: true });
    }
  }, [view, authReady, isAdmin, navigateTo]);

  const { isPaidActive, isExpired, isSuspended, effectivePlan, hasUnlimitedCredits } = useMemo(
    () => resolveSubscriptionStatus(userProfile, isAdmin),
    [userProfile, isAdmin]
  );

  const allowedUserTabs = useMemo(
    () =>
      getEffectiveAllowedTabs({
        effectivePlan,
        isPaidActive,
        isAdmin,
        isSuspended,
        unlockedFeatures: userProfile?.unlocked_features,
        lockedFeatures: userProfile?.locked_features,
      }),
    [effectivePlan, isPaidActive, isAdmin, isSuspended, userProfile?.unlocked_features, userProfile?.locked_features]
  );

  const hasAnyDashboardAccess = isAdmin || (allowedUserTabs.length > 0 && !isSuspended);

  useEffect(() => {
    if (!authReady) return;
    if (view === 'dashboard') {
      if (!userProfile) {
        navigateTo('landing', { replace: true });
      } else if (!hasAnyDashboardAccess) {
        navigateTo('subscribe', { replace: true });
      }
    } else if (view === 'landing' && userProfile && hasAnyDashboardAccess) {
      navigateTo('dashboard', { replace: true });
    }
  }, [view, authReady, userProfile, hasAnyDashboardAccess, navigateTo]);

  useEffect(() => {
    applyLanguageToDocument(lang);
  }, [lang]);

  // Public listeners: plans + settings/public (whatsapp_number + owner-configured usd_rate)
  useEffect(() => {
    const unsubPlans = onSnapshot(
      collection(db, 'plans'),
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({ ...(d.data() as PlanRecord), id: d.id as PlanRecord['id'] }));
          setRawPlans(list);
        }
      },
      () => {
        // Keep DEFAULT_PLANS fallback if offline/uninitialized
      }
    );

    const unsubWa = onSnapshot(
      doc(db, 'settings', 'public'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as {
            whatsapp_number?: string;
            usd_rate?: number | null;
            expand_all_countries?: boolean;
            enabled_countries?: string[];
          };
          if (data.whatsapp_number) setWhatsappNumber(data.whatsapp_number);
          const rateNum = typeof data.usd_rate === 'number' ? data.usd_rate : Number(data.usd_rate);
          setUsdRate(Number.isFinite(rateNum) && rateNum > 0 ? rateNum : null);
          const resolvedCountries = resolveEnabledCountries(
            data.enabled_countries,
            Boolean(data.expand_all_countries)
          );
          setEnabledCountries(resolvedCountries);
          setExpandAllCountries(resolvedCountries.length === 22 || Boolean(data.expand_all_countries));
        }
      },
      () => {}
    );

    return () => {
      unsubPlans();
      unsubWa();
    };
  }, []);

  // Payment methods listener: Admin gets all (including paused), visitors/customers get active only
  useEffect(() => {
    const methodsQuery = isAdmin
      ? query(collection(db, 'payment_methods'), limit(50))
      : query(collection(db, 'payment_methods'), where('active', '==', true), limit(30));

    const unsubMethods = onSnapshot(
      methodsQuery,
      (snap) => {
        setPaymentMethods(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentMethodDoc, 'id'>) }))
        );
      },
      () => {
        // Keep current list on transient offline error
      }
    );

    return () => {
      unsubMethods();
    };
  }, [isAdmin]);

  // Auth State & Persistent Account Sync by UID / Gmail + Atomic SOUQ-XXXX ID (Firestore ONLY)
  useEffect(() => {
    let unsubUserDoc: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = undefined;
      }

      if (!firebaseUser) {
        setUserProfile(null);
        setLoginAudit(null);
        setAds([]);
        setFavorites([]);
        setCollections([]);
        setSavedSearches([]);
        setSearchHistory([]);
        setFollowedCompetitors([]);
        setAlerts([]);
        setLandingPages([]);
        setConnectedAccounts([]);
        setSubscriptions([]);
        setUserAiUsage([]);
        setUserPayments([]);
        setAllUsers([]);
        setAllPayments([]);
        setSupportTickets([]);
        setAiUsage([]);
        setAuditLogs([]);
        setAdminAds([]);
        setAuthReady(true);
        return;
      }

      const uid = firebaseUser.uid;
      const gmail = (firebaseUser.email || '').trim();
      const userRef = doc(db, 'users', uid);
      const counterRef = doc(db, 'counters', 'users');
      const pendingRef = doc(db, 'pending_activations', emailToPendingDocId(gmail));

      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const prevData = snap.data() as UserProfile;
          setLoginAudit({
            status: 'found_existing',
            previousLastLogin: prevData.last_login ?? prevData.updated_at ?? null,
            checkedAtIso: new Date().toISOString(),
          });

          if (!prevData.user_id) {
            await runTransaction(db, async (tx) => {
              const txCounter = await tx.get(counterRef);
              const nextSeq = txCounter.exists()
                ? Math.max(1001, Number(txCounter.data()?.next_seq || 1001))
                : 1001;
              if (txCounter.exists()) {
                tx.update(counterRef, {
                  next_seq: nextSeq + 1,
                  last_uid: uid,
                  updated_at: serverTimestamp(),
                });
              } else {
                tx.set(counterRef, {
                  next_seq: nextSeq + 1,
                  last_uid: uid,
                  updated_at: serverTimestamp(),
                });
              }
              tx.update(userRef, {
                user_id: formatSouqUserId(nextSeq),
                ...(firebaseUser.photoURL ? { photo: firebaseUser.photoURL } : {}),
                last_login: serverTimestamp(),
                updated_at: serverTimestamp(),
              });
            });
          } else {
            await updateDoc(
              userRef,
              buildReturningUserLoginPatch({
                photo: firebaseUser.photoURL || null,
                lastLoginValue: serverTimestamp(),
              })
            );
          }
        } else {
          setLoginAudit({
            status: 'created_new',
            previousLastLogin: null,
            checkedAtIso: new Date().toISOString(),
          });

          await runTransaction(db, async (tx) => {
            const txUser = await tx.get(userRef);
            if (txUser.exists()) return;

            const txPending = await tx.get(pendingRef);
            const txCounter = await tx.get(counterRef);

            if (txPending.exists() && String(txPending.data()?.gmail || '').toLowerCase() === gmail.toLowerCase()) {
              const pData = txPending.data() as {
                user_id: string;
                name?: string;
                country?: string;
                dialect?: UserProfile['dialect'];
                plan?: UserProfile['plan'];
                expires_at?: unknown;
                ai_credits?: number;
                ai_unlimited?: boolean;
                suspended?: boolean;
                source_doc_id?: string;
              };
              const targetCountry = pData.country || selectedCountry;
              tx.set(
                userRef,
                buildNewUserPayload({
                  uid,
                  userId: pData.user_id,
                  gmail,
                  name: pData.name || firebaseUser.displayName || gmail.split('@')[0] || 'User',
                  photo: firebaseUser.photoURL || null,
                  country: targetCountry,
                  dialect: pData.dialect || detectDialectFromCountry(targetCountry),
                  plan: pData.plan || 'NONE',
                  expiresAt: pData.expires_at ?? null,
                  aiCredits: Number(pData.ai_credits || 0),
                  aiUnlimited: Boolean(pData.ai_unlimited),
                  suspended: Boolean(pData.suspended),
                  createdAtValue: serverTimestamp(),
                  lastLoginValue: serverTimestamp(),
                })
              );
              tx.delete(pendingRef);
              if (pData.source_doc_id && pData.source_doc_id !== uid) {
                tx.delete(doc(db, 'users', pData.source_doc_id));
              }
            } else {
              const nextSeq = txCounter.exists()
                ? Math.max(1001, Number(txCounter.data()?.next_seq || 1001))
                : 1001;
              if (txCounter.exists()) {
                tx.update(counterRef, {
                  next_seq: nextSeq + 1,
                  last_uid: uid,
                  updated_at: serverTimestamp(),
                });
              } else {
                tx.set(counterRef, {
                  next_seq: nextSeq + 1,
                  last_uid: uid,
                  updated_at: serverTimestamp(),
                });
              }

              tx.set(
                userRef,
                buildNewUserPayload({
                  uid,
                  userId: formatSouqUserId(nextSeq),
                  gmail,
                  name: firebaseUser.displayName || gmail.split('@')[0] || 'User',
                  photo: firebaseUser.photoURL || null,
                  country: selectedCountry,
                  dialect: detectDialectFromCountry(selectedCountry),
                  createdAtValue: serverTimestamp(),
                  lastLoginValue: serverTimestamp(),
                })
              );
            }
          });
        }
      } catch (err) {
        if (isTransientNetworkError(err)) {
          console.warn(
            `Firestore user profile sync deferred for users/${uid} (client offline or auth token fetch interrupted).`
          );
          setAuthReady(true);
        } else {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
        }
      }

      unsubUserDoc = onSnapshot(
        userRef,
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data() as UserProfile;
            setUserProfile(data);
            if (data.country) {
              setSelectedCountry(data.country);
            }
            setAuthReady(true);
          }
        },
        (err) => {
          handleListenerError(err, OperationType.GET, `users/${uid}`);
          setAuthReady(true);
        }
      );
    });

    return () => {
      if (unsubUserDoc) unsubUserDoc();
      unsubAuth();
    };
  }, []);

  // Bootstrap default plans/settings in Firestore once an Admin signs in
  useEffect(() => {
    if (!authReady || !isAdmin || !userProfile) return;

    async function bootstrapAdminDefaults() {
      try {
        const pubSnap = await getDoc(doc(db, 'settings', 'public'));
        if (!pubSnap.exists()) {
          await setDoc(doc(db, 'settings', 'public'), {
            whatsapp_number: '201000000000',
            updated_at: serverTimestamp(),
          });
        }
        const admSnap = await getDoc(doc(db, 'settings', 'admin'));
        const currentAdminDocEmail = admSnap.exists() ? (admSnap.data() as { admin_gmail?: string }).admin_gmail : null;
        if (!admSnap.exists() || !isStrictAdminEmail(currentAdminDocEmail)) {
          await setDoc(doc(db, 'settings', 'admin'), {
            admin_gmail: PRIMARY_ADMIN_GMAIL,
            updated_at: serverTimestamp(),
          });
        }

        for (const p of DEFAULT_PLANS) {
          const pSnap = await getDoc(doc(db, 'plans', p.id));
          const existing = pSnap.exists() ? (pSnap.data() as Partial<PlanRecord>) : null;
          const stalePrice = !existing?.prices || existing.prices.EGP !== CANONICAL_EGP_PRICES[p.id];
          const staleCredits = existing?.ai_credits !== CANONICAL_AI_CREDITS[p.id];
          const staleFeatures =
            !Array.isArray(existing?.features_ar) ||
            existing.features_ar.length !== CANONICAL_PLAN_FEATURES[p.id].ar.length ||
            existing.features_ar.some((f, idx) => f !== CANONICAL_PLAN_FEATURES[p.id].ar[idx]);
          if (!pSnap.exists() || stalePrice || staleCredits || staleFeatures) {
            await setDoc(doc(db, 'plans', p.id), {
              ...p,
              enabled: existing?.enabled ?? true,
              updated_at: serverTimestamp(),
            });
          }
        }
      } catch {
        // non-fatal
      }
    }
    void bootstrapAdminDefaults();
  }, [authReady, isAdmin, userProfile?.uid]);

  // Admin migration helper: convert legacy string expires_at -> Firestore Timestamp & backfill SOUQ-XXXX IDs in created_at order
  const runLegacyMigration = useCallback(async (): Promise<{ migratedTimestamps: number; assignedIds: number }> => {
    if (!isAdmin) return { migratedTimestamps: 0, assignedIds: 0 };

    let migratedTimestamps = 0;
    let assignedIds = 0;

    const usersSnap = await getDocs(query(collection(db, 'users'), limit(500)));
    const counterSnap = await getDoc(doc(db, 'counters', 'users'));
    const counterNextSeq = counterSnap.exists() ? Number(counterSnap.data()?.next_seq || 1001) : 1001;

    const allDocs = usersSnap.docs.map((d) => ({
      docId: d.id,
      data: d.data() as UserProfile,
    }));

    let nextSeq = computeNextUserSequence(
      allDocs.map((item) => item.data.user_id),
      counterNextSeq
    );

    const missingIdDocs = allDocs
      .filter((item) => !item.data.user_id)
      .sort((a, b) => {
        const msA = parseTimestampMs(a.data.created_at) ?? Number.MAX_SAFE_INTEGER;
        const msB = parseTimestampMs(b.data.created_at) ?? Number.MAX_SAFE_INTEGER;
        return msA - msB;
      });

    const assignedIdMap = new Map<string, string>();
    for (const item of missingIdDocs) {
      assignedIdMap.set(item.docId, formatSouqUserId(nextSeq));
      nextSeq += 1;
      assignedIds += 1;
    }

    for (const item of allDocs) {
      const patch: Record<string, unknown> = {};
      if (typeof item.data.expires_at === 'string') {
        const ms = Date.parse(item.data.expires_at);
        patch.expires_at = Number.isNaN(ms) ? null : Timestamp.fromMillis(ms);
        migratedTimestamps += 1;
      }
      const newUserId = assignedIdMap.get(item.docId);
      if (newUserId) {
        patch.user_id = newUserId;
      }
      if (Object.keys(patch).length > 0) {
        patch.updated_at = serverTimestamp();
        await updateDoc(doc(db, 'users', item.docId), patch);
      }
    }

    if (assignedIds > 0 || !counterSnap.exists() || nextSeq > counterNextSeq) {
      await setDoc(doc(db, 'counters', 'users'), {
        next_seq: nextSeq,
        last_uid: userProfile?.uid || 'admin_migration',
        updated_at: serverTimestamp(),
      });
    }

    const subsSnap = await getDocs(query(collection(db, 'subscriptions'), limit(500)));
    for (const sDoc of subsSnap.docs) {
      const sData = sDoc.data() as SubscriptionDoc;
      const sPatch: Record<string, unknown> = {};
      if (typeof sData.expires_at === 'string') {
        const ms = Date.parse(sData.expires_at);
        if (!Number.isNaN(ms)) {
          sPatch.expires_at = Timestamp.fromMillis(ms);
          migratedTimestamps += 1;
        }
      }
      if (typeof sData.starts_at === 'string') {
        const ms = Date.parse(sData.starts_at);
        if (!Number.isNaN(ms)) {
          sPatch.starts_at = Timestamp.fromMillis(ms);
        }
      }
      if (Object.keys(sPatch).length > 0) {
        await updateDoc(doc(db, 'subscriptions', sDoc.id), sPatch);
      }
    }

    return { migratedTimestamps, assignedIds };
  }, [isAdmin, userProfile?.uid]);

  // Signed-in user's preserved Firestore records (strictly filtered by userId == currentUser.uid)
  useEffect(() => {
    if (!authReady || !userProfile || !auth.currentUser || auth.currentUser.uid !== userProfile.uid) {
      setFavorites([]);
      setCollections([]);
      setSavedSearches([]);
      setSearchHistory([]);
      setFollowedCompetitors([]);
      setAlerts([]);
      setLandingPages([]);
      setConnectedAccounts([]);
      setSubscriptions([]);
      setUserAiUsage([]);
      setUserPayments([]);
      setDiscountCodes([]);
      return;
    }
    const uid = auth.currentUser.uid;
    const sortDescByCreated = <T extends { created_at?: unknown }>(rows: T[]): T[] =>
      [...rows].sort(
        (a, b) => (parseTimestampMs(b.created_at) ?? 0) - (parseTimestampMs(a.created_at) ?? 0)
      );

    const unsubDiscounts = onSnapshot(
      query(collection(db, 'discount_codes'), where('active', '==', true), limit(30)),
      (snap) => {
        setDiscountCodes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DiscountCodeDoc, 'id'>) })));
      },
      () => {}
    );

    const unsubUserPay = onSnapshot(
      query(collection(db, 'payments_manual'), where('userId', '==', uid), limit(25)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentManualDoc, 'id'>) }));
        setUserPayments(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'payments_manual')
    );

    const unsubSubs = onSnapshot(
      query(collection(db, 'subscriptions'), where('userId', '==', uid), limit(25)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SubscriptionDoc, 'id'>) }));
        setSubscriptions(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'subscriptions')
    );

    const unsubFavs = onSnapshot(
      query(collection(db, 'favorites'), where('userId', '==', uid), limit(100)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FavoriteDoc, 'id'>) }));
        setFavorites(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'favorites')
    );

    const unsubCols = onSnapshot(
      query(collection(db, 'collections'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CollectionDoc, 'id'>) }));
        setCollections(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'collections')
    );

    const unsubSavedSearches = onSnapshot(
      query(collection(db, 'saved_searches'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedSearchDoc, 'id'>) }));
        setSavedSearches(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'saved_searches')
    );

    const unsubSearchHistory = onSnapshot(
      query(collection(db, 'search_history'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SearchHistoryDoc, 'id'>) }));
        setSearchHistory(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'search_history')
    );

    const unsubCompetitors = onSnapshot(
      query(collection(db, 'followed_competitors'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FollowedCompetitorDoc, 'id'>) }));
        setFollowedCompetitors(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'followed_competitors')
    );

    const unsubAlerts = onSnapshot(
      query(collection(db, 'alerts'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AlertDoc, 'id'>) }));
        setAlerts(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'alerts')
    );

    const unsubPages = onSnapshot(
      query(collection(db, 'landing_pages'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LandingPageDoc, 'id'>) }));
        setLandingPages(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'landing_pages')
    );

    const unsubAccs = onSnapshot(
      query(collection(db, 'connected_accounts'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConnectedAccountDoc, 'id'>) }));
        setConnectedAccounts(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'connected_accounts')
    );

    const unsubUserAi = onSnapshot(
      query(collection(db, 'ai_usage'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AIUsageDoc, 'id'>) }));
        setUserAiUsage(sortDescByCreated(filterRecordsByOwner(docs, uid)));
      },
      (err) => handleListenerError(err, OperationType.LIST, 'ai_usage')
    );

    return () => {
      unsubDiscounts();
      unsubUserPay();
      unsubSubs();
      unsubFavs();
      unsubCols();
      unsubSavedSearches();
      unsubSearchHistory();
      unsubCompetitors();
      unsubAlerts();
      unsubPages();
      unsubAccs();
      unsubUserAi();
    };
  }, [authReady, userProfile?.uid]);

  // Per-User Ads Listener (strictly filtered by userId == currentUser.uid)
  useEffect(() => {
    if (
      !authReady ||
      !userProfile ||
      !auth.currentUser ||
      auth.currentUser.uid !== userProfile.uid ||
      !hasAnyDashboardAccess
    ) {
      setAds([]);
      return;
    }
    const uid = auth.currentUser.uid;

    const unsubAds = onSnapshot(
      query(collection(db, 'ads'), where('userId', '==', uid), limit(120)),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RealAdDoc, 'id'>) }));
        const owned = filterRecordsByOwner(docs, uid).sort(
          (a, b) => (parseTimestampMs(b.created_at) ?? 0) - (parseTimestampMs(a.created_at) ?? 0)
        );
        setAds(owned);
      },
      (err) => handleListenerError(err, OperationType.LIST, 'ads')
    );

    return () => {
      unsubAds();
    };
  }, [authReady, userProfile?.uid, hasAnyDashboardAccess]);

  // Admin Listeners + Automatic Legacy Migration (Timestamp + SOUQ-XXXX)
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAllUsers([]);
      setAllPayments([]);
      setAiUsage([]);
      setAuditLogs([]);
      setSupportTickets([]);
      setAdminAds([]);
      return;
    }

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(250)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as UserProfile),
          uid: (d.data() as UserProfile).uid || d.id,
        }));
        setAllUsers(list);

        if (!autoMigratedRef.current) {
          const needsMigration = list.some((u) => typeof u.expires_at === 'string' || !u.user_id);
          if (needsMigration) {
            autoMigratedRef.current = true;
            void runLegacyMigration().catch(() => {});
          }
        }
      },
      (err) => handleListenerError(err, OperationType.LIST, 'users')
    );

    const unsubAllPay = onSnapshot(
      query(collection(db, 'payments_manual'), limit(100)),
      (snap) => setAllPayments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentManualDoc, 'id'>) }))),
      (err) => handleListenerError(err, OperationType.LIST, 'payments_manual')
    );

    const unsubAi = onSnapshot(
      query(collection(db, 'ai_usage'), limit(200)),
      (snap) => setAiUsage(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AIUsageDoc, 'id'>) }))),
      (err) => handleListenerError(err, OperationType.LIST, 'ai_usage')
    );

    const unsubAudit = onSnapshot(
      query(collection(db, 'audit_logs'), limit(50)),
      (snap) => setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogDoc, 'id'>) }))),
      (err) => handleListenerError(err, OperationType.LIST, 'audit_logs')
    );

    const unsubTickets = onSnapshot(
      query(collection(db, 'support_tickets'), limit(60)),
      (snap) => setSupportTickets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicketDoc, 'id'>) }))),
      (err) => handleListenerError(err, OperationType.LIST, 'support_tickets')
    );

    const unsubAdminAds = onSnapshot(
      query(collection(db, 'ads'), orderBy('created_at', 'desc'), limit(80)),
      (snap) => setAdminAds(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RealAdDoc, 'id'>) }))),
      (err) => handleListenerError(err, OperationType.LIST, 'ads')
    );

    return () => {
      unsubUsers();
      unsubAllPay();
      unsubAi();
      unsubAudit();
      unsubTickets();
      unsubAdminAds();
    };
  }, [authReady, isAdmin, runLegacyMigration]);

  const handleSelectCountry = async (countryCode: string) => {
    setSelectedCountry(countryCode);
    if (userProfile) {
      try {
        await updateDoc(doc(db, 'users', userProfile.uid), {
          country: countryCode,
          dialect: detectDialectFromCountry(countryCode),
          updated_at: serverTimestamp(),
        });
      } catch {
        // non-fatal
      }
    }
  };

  const handleGoogleLogin = async () => {
    if (loginInFlightRef.current) return;
    loginInFlightRef.current = true;
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const message = err instanceof Error ? err.message : '';

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          lang === 'ar'
            ? 'تم حظر نافذة تسجيل الدخول. اسمح بالنوافذ المنبثقة (Pop-ups) ثم حاول مرة أخرى.'
            : 'Sign-in popup was blocked. Please allow pop-ups and try again.'
        );
      } else if (
        message.includes('INTERNAL ASSERTION FAILED') ||
        message.includes('Pending promise was never set')
      ) {
        setAuthError(
          lang === 'ar'
            ? 'تعارضت نافذة تسجيل الدخول. أغلق أي نافذة مفتوحة وحاول مرة أخرى.'
            : 'Sign-in popup conflicted with a previous attempt. Please close any open popup and try again.'
        );
      } else {
        setAuthError(
          message ||
            (lang === 'ar' ? 'تعذر تسجيل الدخول عبر Google' : 'Google Sign-In failed')
        );
      }
    } finally {
      loginInFlightRef.current = false;
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setUserProfile(null);
    setAds([]);
    setFavorites([]);
    setCollections([]);
    setSavedSearches([]);
    setSearchHistory([]);
    setFollowedCompetitors([]);
    setAlerts([]);
    setLandingPages([]);
    setConnectedAccounts([]);
    setSubscriptions([]);
    setUserAiUsage([]);
    setUserPayments([]);
    setAllUsers([]);
    setAllPayments([]);
    setSupportTickets([]);
    setAiUsage([]);
    setAuditLogs([]);
    setAdminAds([]);
    navigateTo('landing');
  };

  const chatbotOverlay = (
    <SupportChatbot
      lang={lang}
      currency={selectedCurrency}
      plans={plans}
      paymentMethods={paymentMethods}
      user={userProfile}
    />
  );

  const activationBanner = activationNotice ? (
    <div
      role="status"
      className="bg-emerald-600 text-white px-4 py-3 text-sm font-bold flex items-center justify-between gap-4"
    >
      <span>{activationNotice}</span>
      <button
        type="button"
        onClick={() => setActivationNotice(null)}
        className="px-2.5 py-1 text-xs bg-emerald-800 rounded-md hover:bg-emerald-900"
      >
        {lang === 'ar' ? 'إغلاق' : 'Dismiss'}
      </button>
    </div>
  ) : null;

  if ((lpParam || favParam) && !publicDismissed) {
    return (
      <>
        <PublicLandingViewer
          lpId={lpParam}
          favId={favParam}
          onExit={() => {
            window.history.replaceState({}, '', '/');
            setPublicDismissed(true);
          }}
        />
        {chatbotOverlay}
      </>
    );
  }

  const renderModal = showPersistenceTest && userProfile ? (
    <PersistenceTestModal
      lang={lang}
      user={userProfile}
      isAdmin={isAdmin}
      favorites={favorites}
      loginAudit={loginAudit}
      onClose={() => setShowPersistenceTest(false)}
    />
  ) : null;

  if (view === 'admin' && isAdmin && userProfile) {
    return (
      <>
        {activationBanner}
        <AdminDashboard
          lang={lang}
          currentAdminGmail={userProfile.gmail}
          users={allUsers}
          plans={plans}
          paymentMethods={paymentMethods}
          payments={allPayments}
          supportTickets={supportTickets}
          discountCodes={discountCodes}
          ads={adminAds}
          aiUsage={aiUsage}
          auditLogs={auditLogs}
          whatsappNumber={whatsappNumber}
          usdRate={usdRate}
          expandAllCountries={expandAllCountries}
          enabledCountries={enabledCountries}
          adminGmailSetting={PRIMARY_ADMIN_GMAIL}
          onRunLegacyMigration={runLegacyMigration}
          onExitAdmin={() => navigateTo('landing')}
          onOpenUserDashboard={() => navigateTo('dashboard')}
          onOpenPersistenceTest={() => setShowPersistenceTest(true)}
        />
        {renderModal}
        {chatbotOverlay}
      </>
    );
  }

  if (view === 'privacy' || view === 'terms' || view === 'refund') {
    return (
      <>
        <LegalPages
          page={view as LegalPageType}
          lang={lang}
          onBack={() => navigateTo('landing')}
          onNavigateLegal={(p) => navigateTo(p)}
        />
        {chatbotOverlay}
      </>
    );
  }

  if (view === 'subscribe') {
    return (
      <>
        {activationBanner}
        <LockedScreen
          lang={lang}
          user={userProfile}
          initialPlan={subscribePlan}
          isExpired={isExpired}
          isSuspended={isSuspended}
          plans={plans}
          usdRate={usdRate}
          fxSnapshot={fxSnapshot}
          paymentMethods={paymentMethods}
          whatsappNumber={whatsappNumber}
          selectedCurrency={selectedCurrency}
          onSelectCurrency={setSelectedCurrency}
          payments={userPayments}
          favorites={favorites}
          collections={collections}
          followedCompetitors={followedCompetitors}
          alerts={alerts}
          subscriptions={subscriptions}
          onGoogleLogin={handleGoogleLogin}
          authLoading={authLoading}
          onOpenPersistenceTest={() => setShowPersistenceTest(true)}
          onPlanActivated={(msg) => setActivationNotice(msg)}
          onSignOut={handleSignOut}
          onBackToLanding={() => navigateTo('landing')}
          onNavigateLegal={(p) => navigateTo(p)}
        />
        {renderModal}
        {chatbotOverlay}
      </>
    );
  }

  if (view === 'dashboard' && userProfile && hasAnyDashboardAccess) {
    return (
      <>
        {activationBanner}
        <PaidDashboard
          lang={lang}
          onToggleLang={() => handleChangeLang(lang === 'ar' ? 'en' : 'ar')}
          onChangeLang={handleChangeLang}
          user={userProfile}
          isAdmin={isAdmin}
          effectivePlan={effectivePlan}
          hasUnlimitedCredits={hasUnlimitedCredits}
          whatsappNumber={whatsappNumber}
          expandAllCountries={expandAllCountries}
          enabledCountries={enabledCountries}
          initialTab={dashboardTab}
          plans={plans}
          ads={ads}
          favorites={favorites}
          collections={collections}
          savedSearches={savedSearches}
          searchHistory={searchHistory}
          followedCompetitors={followedCompetitors}
          alerts={alerts}
          landingPages={landingPages}
          connectedAccounts={connectedAccounts}
          subscriptions={subscriptions}
          userAiUsage={userAiUsage}
          onOpenPersistenceTest={() => setShowPersistenceTest(true)}
          onSignOut={handleSignOut}
          onOpenAdmin={() => {
            if (isAdmin) navigateTo('admin');
          }}
          onBackToLanding={() => navigateTo('landing')}
        />
        {renderModal}
        {chatbotOverlay}
      </>
    );
  }

  return (
    <>
      {activationBanner}
      <LandingPage
        lang={lang}
        onToggleLang={() => handleChangeLang(lang === 'ar' ? 'en' : 'ar')}
        onChangeLang={handleChangeLang}
        user={userProfile}
        isAdmin={isAdmin}
        isPaidActive={isPaidActive}
        effectivePlan={effectivePlan}
        onGoogleLogin={handleGoogleLogin}
        authLoading={authLoading}
        authError={authError}
        plans={plans}
        usdRate={usdRate}
        paymentMethods={paymentMethods}
        whatsappNumber={whatsappNumber}
        selectedCurrency={selectedCurrency}
        onSelectCurrency={setSelectedCurrency}
        selectedCountry={selectedCountry}
        onSelectCountry={handleSelectCountry}
        onOpenDashboard={(tab) => navigateTo('dashboard', { tab: tab || null })}
        onOpenSubscribe={(plan) => navigateTo('subscribe', { plan: plan || null })}
        onOpenAdmin={() => {
          if (isAdmin) navigateTo('admin');
        }}
        onOpenPersistenceTest={() => setShowPersistenceTest(true)}
        onNavigateLegal={(p) => navigateTo(p)}
        discountCodes={discountCodes}
      />
      {renderModal}
      {chatbotOverlay}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SouqSpyApp />
    </ErrorBoundary>
  );
}
