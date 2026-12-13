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
  SPY_COMPARE_CREDIT_COST,
  SPY_FULL_ADS_CREDIT_COST,
  SPY_PAGES_LIST_CREDIT_COST,
  SPY_PROFILE_CREDIT_COST,
} from '../utils/advertiserSpy';

export type SpyBillingAction = 'list_pages' | 'page_ads' | 'profile' | 'compare';

export interface SpyActorContext {
  uid: string;
  email: string;
  userId?: string;
  plan: PlanTier;
  aiUnlimited: boolean;
  isAdmin: boolean;
  fallbackCredits?: number;
}

export function getSpyActionCost(action: SpyBillingAction): number {
  if (action === 'list_pages') return SPY_PAGES_LIST_CREDIT_COST;
  if (action === 'page_ads') return SPY_FULL_ADS_CREDIT_COST;
  if (action === 'profile') return SPY_PROFILE_CREDIT_COST;
  return SPY_COMPARE_CREDIT_COST;
}

const ACTION_LABELS_AR: Record<SpyBillingAction, string> = {
  list_pages: 'عرض 30 صفحة معلن',
  page_ads: 'عرض إعلانات الصفحة الكاملة',
  profile: 'فتح ملف المعلن',
  compare: 'مقارنة المعلنين',
};

export async function authorizeOrChargeSpyAction(params: {
  actor: SpyActorContext;
  action: SpyBillingAction;
  targetLabel?: string;
  mode: 'check' | 'commit';
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
  onSupabaseDeduct?: (amount: number) => Promise<void>;
}): Promise<
  | {
      ok: true;
      status: 200;
      action: SpyBillingAction;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      message: string;
      creditLogEntry: CreditLogEntry | null;
    }
  | {
      ok: false;
      status: 402;
      error: string;
      creditsDeducted: 0;
      remainingCredits: number;
    }
> {
  const cost = getSpyActionCost(params.action);
  const unlimited = Boolean(params.actor.isAdmin || params.actor.aiUnlimited);
  const label = ACTION_LABELS_AR[params.action];

  if (unlimited) {
    return {
      ok: true,
      status: 200,
      action: params.action,
      creditsDeducted: 0,
      remainingCredits: 999999,
      unlimited: true,
      message: `أنت ADMIN - مجاني لك - لو كنت مستخدم عادي كانت هتكلف ${cost} كريديت`,
      creditLogEntry: null,
    };
  }

  const upstashCfg =
    params.upstashConfig !== undefined ? params.upstashConfig : getUpstashConfig();
  const fetchImpl = params.fetchImpl || fetch;
  const deduct = params.mode === 'commit';

  const creditRes = await checkCredits({
    userId: params.actor.userId,
    plan: params.actor.plan,
    aiUnlimited: params.actor.aiUnlimited,
    isAdmin: params.actor.isAdmin,
    fallbackCredits: params.actor.fallbackCredits,
    amount: cost,
    requiredCredits: cost,
    allowPartialOnExhaust: false,
    deduct,
    config: upstashCfg,
    fetchImpl,
  });

  if (!creditRes.allowed) {
    return {
      ok: false,
      status: 402,
      error: `رصيدك مش كفاية، محتاج ${cost} كريديت (${label})`,
      creditsDeducted: 0,
      remainingCredits: roundCredits(creditRes.remainingCredits),
    };
  }

  if (!deduct) {
    return {
      ok: true,
      status: 200,
      action: params.action,
      creditsDeducted: 0,
      remainingCredits: roundCredits(creditRes.remainingCredits),
      unlimited: false,
      message: 'الرصيد كافٍ',
      creditLogEntry: null,
    };
  }

  const creditsDeducted = roundCredits(creditRes.deductedAmount || cost);
  const remainingCredits = roundCredits(creditRes.remainingCredits);

  if (params.onSupabaseDeduct && creditsDeducted > 0) {
    await params.onSupabaseDeduct(creditsDeducted).catch(() => {});
  }

  const cleanTarget = String(params.targetLabel || '').trim().slice(0, 120);
  const ownerKey = (params.actor.userId || params.actor.uid).trim().toUpperCase();
  const creditLogEntry: CreditLogEntry = {
    id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'ai',
    message: `جاسوس المعلنين والمنافسين (${label}${cleanTarget ? `: ${cleanTarget}` : ''}) - خصم ${creditsDeducted} كريديت`,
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
    action: params.action,
    creditsDeducted,
    remainingCredits,
    unlimited: false,
    message: `تم الخصم ${creditsDeducted} كريديت (${label}) - رصيدك الحالي: ${remainingCredits}`,
    creditLogEntry,
  };
}
