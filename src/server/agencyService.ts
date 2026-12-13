import {
  appendCreditLog,
  checkCredits,
  getUpstashConfig,
  roundCredits,
  type CreditLogEntry,
  type PlanTier,
  type UpstashConfig,
} from '../../lib/upstash';
import {
  ARABIC_PDF_EXPORT_CREDIT_COST,
  WHITE_LABEL_ACTIVATION_CREDIT_COST,
  buildPdfAdminMessage,
  buildPdfExportSuccessMessage,
  buildPdfInsufficientMessage,
  buildWhiteLabelAdminMessage,
  buildWhiteLabelInsufficientMessage,
  buildWhiteLabelSuccessMessage,
  roundAgencyCredits,
} from '../utils/agencyBilling';

export interface AgencyActorContext {
  uid: string;
  email: string;
  userId?: string;
  plan: PlanTier;
  aiUnlimited: boolean;
  isAdmin: boolean;
  fallbackCredits?: number;
}

export interface AgencyBillingResult {
  ok: true;
  status: 200;
  creditsDeducted: number;
  remainingCredits: number;
  unlimited: boolean;
  alreadyActivated?: boolean;
  message: string;
  creditLogEntry: CreditLogEntry | null;
}

export interface AgencyBillingError {
  ok: false;
  status: 400 | 402;
  error: string;
  creditsDeducted: 0;
  remainingCredits?: number;
}

export async function authorizeOrChargeWhiteLabel(params: {
  actor: AgencyActorContext;
  agencyName: string;
  alreadyActivated: boolean;
  mode: 'check' | 'commit';
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
  onSupabaseDeduct?: (amount: number) => Promise<void>;
}): Promise<AgencyBillingResult | AgencyBillingError> {
  const cleanName = String(params.agencyName || '').trim().slice(0, 180);
  if (!cleanName) {
    return {
      ok: false,
      status: 400,
      error: 'أدخل اسم وكالتك أولاً',
      creditsDeducted: 0,
    };
  }

  const unlimited = Boolean(params.actor.isAdmin || params.actor.aiUnlimited);
  const upstashCfg =
    params.upstashConfig !== undefined ? params.upstashConfig : getUpstashConfig();
  const fetchImpl = params.fetchImpl || fetch;

  // Already activated White Label -> renaming is always FREE (0 deducted)
  if (params.alreadyActivated) {
    const snap = await checkCredits({
      userId: params.actor.userId,
      plan: params.actor.plan,
      aiUnlimited: params.actor.aiUnlimited,
      isAdmin: params.actor.isAdmin,
      fallbackCredits: params.actor.fallbackCredits,
      amount: 0,
      requiredCredits: 0,
      deduct: false,
      config: upstashCfg,
      fetchImpl,
    }).catch(() => null);

    return {
      ok: true,
      status: 200,
      creditsDeducted: 0,
      remainingCredits: unlimited
        ? 999999
        : roundAgencyCredits(snap?.remainingCredits ?? params.actor.fallbackCredits ?? 0),
      unlimited,
      alreadyActivated: true,
      message: buildWhiteLabelSuccessMessage({
        isAlreadyActivated: true,
        isAdminOrUnlimited: unlimited,
        remainingCredits: snap?.remainingCredits ?? params.actor.fallbackCredits ?? 0,
      }),
      creditLogEntry: null,
    };
  }

  // First-time activation for ADMIN / unlimited -> FREE (0 deducted)
  if (unlimited) {
    return {
      ok: true,
      status: 200,
      creditsDeducted: 0,
      remainingCredits: 999999,
      unlimited: true,
      alreadyActivated: false,
      message: buildWhiteLabelAdminMessage(),
      creditLogEntry: null,
    };
  }

  // First-time activation for normal user -> check/deduct exactly 1.0 credit
  const deduct = params.mode === 'commit';
  const creditRes = await checkCredits({
    userId: params.actor.userId,
    plan: params.actor.plan,
    aiUnlimited: params.actor.aiUnlimited,
    isAdmin: params.actor.isAdmin,
    fallbackCredits: params.actor.fallbackCredits,
    amount: WHITE_LABEL_ACTIVATION_CREDIT_COST,
    requiredCredits: WHITE_LABEL_ACTIVATION_CREDIT_COST,
    allowPartialOnExhaust: false,
    deduct,
    config: upstashCfg,
    fetchImpl,
  });

  if (!creditRes.allowed) {
    return {
      ok: false,
      status: 402,
      error: buildWhiteLabelInsufficientMessage(),
      creditsDeducted: 0,
      remainingCredits: roundAgencyCredits(creditRes.remainingCredits),
    };
  }

  if (!deduct) {
    return {
      ok: true,
      status: 200,
      creditsDeducted: 0,
      remainingCredits: roundAgencyCredits(creditRes.remainingCredits),
      unlimited: false,
      alreadyActivated: false,
      message: 'الرصيد كافٍ لتفعيل White Label',
      creditLogEntry: null,
    };
  }

  const creditsDeducted = roundCredits(
    creditRes.deductedAmount || WHITE_LABEL_ACTIVATION_CREDIT_COST
  );
  const remainingCredits = roundAgencyCredits(creditRes.remainingCredits);

  if (params.onSupabaseDeduct && creditsDeducted > 0) {
    await params.onSupabaseDeduct(creditsDeducted).catch(() => {});
  }

  const ownerKey = (params.actor.userId || params.actor.uid).trim().toUpperCase();
  const creditLogEntry: CreditLogEntry = {
    id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'ai',
    message: `تفعيل White Label (${cleanName}) - خصم ${creditsDeducted} كريديت`,
    creditsDeducted,
    remainingCredits,
    createdAt: new Date().toISOString(),
  };

  await appendCreditLog({
    userId: ownerKey,
    entry: creditLogEntry,
    config: upstashCfg,
    fetchImpl,
  }).catch(() => {});

  return {
    ok: true,
    status: 200,
    creditsDeducted,
    remainingCredits,
    unlimited: false,
    alreadyActivated: false,
    message: buildWhiteLabelSuccessMessage({
      isAlreadyActivated: false,
      isAdminOrUnlimited: false,
      remainingCredits,
    }),
    creditLogEntry,
  };
}

export async function authorizeOrChargeArabicPdfExport(params: {
  actor: AgencyActorContext;
  agencyName?: string;
  mode: 'check' | 'commit';
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
  onSupabaseDeduct?: (amount: number) => Promise<void>;
}): Promise<AgencyBillingResult | AgencyBillingError> {
  const unlimited = Boolean(params.actor.isAdmin || params.actor.aiUnlimited);
  const upstashCfg =
    params.upstashConfig !== undefined ? params.upstashConfig : getUpstashConfig();
  const fetchImpl = params.fetchImpl || fetch;

  if (unlimited) {
    return {
      ok: true,
      status: 200,
      creditsDeducted: 0,
      remainingCredits: 999999,
      unlimited: true,
      message: buildPdfAdminMessage(),
      creditLogEntry: null,
    };
  }

  const deduct = params.mode === 'commit';
  const creditRes = await checkCredits({
    userId: params.actor.userId,
    plan: params.actor.plan,
    aiUnlimited: params.actor.aiUnlimited,
    isAdmin: params.actor.isAdmin,
    fallbackCredits: params.actor.fallbackCredits,
    amount: ARABIC_PDF_EXPORT_CREDIT_COST,
    requiredCredits: ARABIC_PDF_EXPORT_CREDIT_COST,
    allowPartialOnExhaust: false,
    deduct,
    config: upstashCfg,
    fetchImpl,
  });

  if (!creditRes.allowed) {
    return {
      ok: false,
      status: 402,
      error: buildPdfInsufficientMessage(),
      creditsDeducted: 0,
      remainingCredits: roundAgencyCredits(creditRes.remainingCredits),
    };
  }

  if (!deduct) {
    return {
      ok: true,
      status: 200,
      creditsDeducted: 0,
      remainingCredits: roundAgencyCredits(creditRes.remainingCredits),
      unlimited: false,
      message: 'الرصيد كافٍ لتصدير PDF',
      creditLogEntry: null,
    };
  }

  const creditsDeducted = roundCredits(
    creditRes.deductedAmount || ARABIC_PDF_EXPORT_CREDIT_COST
  );
  const remainingCredits = roundAgencyCredits(creditRes.remainingCredits);

  if (params.onSupabaseDeduct && creditsDeducted > 0) {
    await params.onSupabaseDeduct(creditsDeducted).catch(() => {});
  }

  const cleanAgency = String(params.agencyName || 'SouqSpy Agency').trim().slice(0, 120);
  const ownerKey = (params.actor.userId || params.actor.uid).trim().toUpperCase();
  const creditLogEntry: CreditLogEntry = {
    id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'ai',
    message: `تصدير تقرير PDF عربي (${cleanAgency}) - خصم ${creditsDeducted} كريديت`,
    creditsDeducted,
    remainingCredits,
    createdAt: new Date().toISOString(),
  };

  await appendCreditLog({
    userId: ownerKey,
    entry: creditLogEntry,
    config: upstashCfg,
    fetchImpl,
  }).catch(() => {});

  return {
    ok: true,
    status: 200,
    creditsDeducted,
    remainingCredits,
    unlimited: false,
    message: buildPdfExportSuccessMessage({
      isAdminOrUnlimited: false,
      remainingCredits,
    }),
    creditLogEntry,
  };
}
