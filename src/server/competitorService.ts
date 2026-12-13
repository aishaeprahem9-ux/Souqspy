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
  COMPETITOR_FOLLOW_CREDIT_COST,
  MAX_COMPETITORS_LIMIT,
  buildFollowSuccessMessage,
  buildInsufficientFollowCreditMessage,
  isCompetitorAlreadyTracked,
  roundCompetitorCredits,
} from '../utils/competitorMonitor';

export interface CompetitorActorContext {
  uid: string;
  email: string;
  userId?: string;
  plan: PlanTier;
  aiUnlimited: boolean;
  isAdmin: boolean;
  fallbackCredits?: number;
}

export interface AuthorizeCompetitorFollowParams {
  actor: CompetitorActorContext;
  competitorName: string;
  currentCount: number;
  existingNames?: string[];
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
}

export type AuthorizeCompetitorFollowResponse =
  | {
      ok: true;
      status: 200;
      competitorName: string;
      creditsCost: number;
      remainingCredits: number;
      unlimited: boolean;
    }
  | {
      ok: false;
      status: 400 | 402;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    };

export interface CommitCompetitorFollowParams {
  actor: CompetitorActorContext;
  competitorName: string;
  country: string;
  currentCount: number;
  adCount?: number;
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
  onSupabaseDeduct?: (amount: number) => Promise<void>;
}

export type CommitCompetitorFollowResponse =
  | {
      ok: true;
      status: 200;
      competitorName: string;
      country: string;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      message: string;
      creditLogEntry: CreditLogEntry | null;
    }
  | {
      ok: false;
      status: 400 | 402;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    };

export async function authorizeCompetitorFollow(
  params: AuthorizeCompetitorFollowParams
): Promise<AuthorizeCompetitorFollowResponse> {
  const cleanName = String(params.competitorName || '').trim().slice(0, 200);
  if (!cleanName) {
    return {
      ok: false,
      status: 400,
      error: 'أدخل اسم صفحة أو متجر المنافس أولاً',
      creditsDeducted: 0,
    };
  }

  const safeCount = Math.max(0, Math.floor(Number(params.currentCount) || 0));
  if (safeCount >= MAX_COMPETITORS_LIMIT) {
    return {
      ok: false,
      status: 400,
      error: `وصلت للحد الأقصى ${MAX_COMPETITORS_LIMIT} منافس`,
      creditsDeducted: 0,
    };
  }

  const existingList = (params.existingNames || []).map((name) => ({ competitor_name: name }));
  if (isCompetitorAlreadyTracked(existingList, cleanName)) {
    return {
      ok: false,
      status: 400,
      error: 'هذا المنافس مضاف بالفعل في قائمة المراقبة',
      creditsDeducted: 0,
    };
  }

  const upstashCfg =
    params.upstashConfig !== undefined ? params.upstashConfig : getUpstashConfig();
  const fetchImpl = params.fetchImpl || fetch;
  const unlimited = Boolean(params.actor.isAdmin || params.actor.aiUnlimited);

  const preCheck = await checkCredits({
    userId: params.actor.userId,
    plan: params.actor.plan,
    aiUnlimited: params.actor.aiUnlimited,
    isAdmin: params.actor.isAdmin,
    fallbackCredits: params.actor.fallbackCredits,
    amount: COMPETITOR_FOLLOW_CREDIT_COST,
    requiredCredits: COMPETITOR_FOLLOW_CREDIT_COST,
    allowPartialOnExhaust: false,
    deduct: false,
    config: upstashCfg,
    fetchImpl,
  });

  if (!preCheck.allowed && !unlimited) {
    return {
      ok: false,
      status: 402,
      error: buildInsufficientFollowCreditMessage(preCheck.remainingCredits),
      creditsDeducted: 0,
      remainingCredits: preCheck.remainingCredits,
    };
  }

  return {
    ok: true,
    status: 200,
    competitorName: cleanName,
    creditsCost: unlimited ? 0 : COMPETITOR_FOLLOW_CREDIT_COST,
    remainingCredits: unlimited ? 999999 : roundCompetitorCredits(preCheck.remainingCredits),
    unlimited,
  };
}

export async function commitCompetitorFollow(
  params: CommitCompetitorFollowParams
): Promise<CommitCompetitorFollowResponse> {
  const cleanName = String(params.competitorName || '').trim().slice(0, 200);
  const cleanCountry = String(params.country || 'ALL').trim().toUpperCase().slice(0, 10) || 'ALL';
  if (!cleanName) {
    return {
      ok: false,
      status: 400,
      error: 'أدخل اسم صفحة أو متجر المنافس أولاً',
      creditsDeducted: 0,
    };
  }

  const safeCount = Math.max(0, Math.floor(Number(params.currentCount) || 0));
  if (safeCount >= MAX_COMPETITORS_LIMIT) {
    return {
      ok: false,
      status: 400,
      error: `وصلت للحد الأقصى ${MAX_COMPETITORS_LIMIT} منافس`,
      creditsDeducted: 0,
    };
  }

  const upstashCfg =
    params.upstashConfig !== undefined ? params.upstashConfig : getUpstashConfig();
  const fetchImpl = params.fetchImpl || fetch;
  const unlimited = Boolean(params.actor.isAdmin || params.actor.aiUnlimited);

  if (unlimited) {
    return {
      ok: true,
      status: 200,
      competitorName: cleanName,
      country: cleanCountry,
      creditsDeducted: 0,
      remainingCredits: 999999,
      unlimited: true,
      message: buildFollowSuccessMessage({ isAdminOrUnlimited: true, remainingCredits: 999999 }),
      creditLogEntry: null,
    };
  }

  const deductRes = await checkCredits({
    userId: params.actor.userId,
    plan: params.actor.plan,
    aiUnlimited: params.actor.aiUnlimited,
    isAdmin: params.actor.isAdmin,
    fallbackCredits: params.actor.fallbackCredits,
    amount: COMPETITOR_FOLLOW_CREDIT_COST,
    requiredCredits: COMPETITOR_FOLLOW_CREDIT_COST,
    allowPartialOnExhaust: false,
    deduct: true,
    config: upstashCfg,
    fetchImpl,
  });

  if (!deductRes.allowed) {
    return {
      ok: false,
      status: 402,
      error: buildInsufficientFollowCreditMessage(deductRes.remainingCredits),
      creditsDeducted: 0,
      remainingCredits: deductRes.remainingCredits,
    };
  }

  const creditsDeducted = roundCredits(deductRes.deductedAmount || COMPETITOR_FOLLOW_CREDIT_COST);
  const remainingCredits = roundCompetitorCredits(deductRes.remainingCredits);

  if (params.onSupabaseDeduct) {
    await params.onSupabaseDeduct(creditsDeducted).catch(() => {});
  }

  const ownerKey = (params.actor.userId || params.actor.uid).trim().toUpperCase();
  const creditLogEntry: CreditLogEntry = {
    id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'ai',
    message: `إضافة مراقبة منافس: ${cleanName}${
      typeof params.adCount === 'number' ? ` (${params.adCount} إعلان)` : ''
    } - خصم ${creditsDeducted} كريديت`,
    creditsDeducted,
    remainingCredits,
    countries: [cleanCountry],
    totalAds: typeof params.adCount === 'number' ? params.adCount : undefined,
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
    competitorName: cleanName,
    country: cleanCountry,
    creditsDeducted,
    remainingCredits,
    unlimited: false,
    message: buildFollowSuccessMessage({
      isAdminOrUnlimited: false,
      remainingCredits,
    }),
    creditLogEntry,
  };
}
