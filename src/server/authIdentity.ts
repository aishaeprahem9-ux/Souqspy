import { roundCredits, type PlanTier } from '../../lib/upstash';

export interface VerifiedTokenUser {
  uid: string;
  email: string;
  token: string;
}

export interface VerifiedFirestoreUserDoc {
  user_id: string;
  plan: PlanTier;
  effectivePlan: PlanTier;
  ai_credits: number;
  ai_unlimited: boolean;
  suspended: boolean;
  last_receipt_hash: string;
}

export interface ResolvedServerActor {
  uid: string;
  email: string;
  userId: string;
  plan: PlanTier;
  aiUnlimited: boolean;
  isAdmin: boolean;
  fallbackCredits: number;
  suspended: boolean;
}

/**
 * Resolves the caller's identity, plan, and credits STRICTLY from the verified Firebase token
 * and verified Firestore user document — NEVER from req.body or req.query.
 */
export function resolveActorFromVerifiedToken(params: {
  tokenUser: VerifiedTokenUser;
  trustedDoc: VerifiedFirestoreUserDoc | null;
  isAdmin: boolean;
}): ResolvedServerActor {
  const { tokenUser, trustedDoc, isAdmin } = params;
  const effectiveUserId = trustedDoc?.user_id?.trim() || tokenUser.uid;
  const effectivePlan: PlanTier = isAdmin
    ? 'AGENCY'
    : trustedDoc
      ? trustedDoc.effectivePlan
      : 'NONE';
  const effectiveUnlimited = isAdmin || Boolean(trustedDoc?.ai_unlimited);
  const effectiveCredits = trustedDoc ? roundCredits(Math.max(0, trustedDoc.ai_credits)) : 0;

  return {
    uid: tokenUser.uid,
    email: tokenUser.email,
    userId: effectiveUserId,
    plan: effectivePlan,
    aiUnlimited: effectiveUnlimited,
    isAdmin,
    fallbackCredits: effectiveCredits,
    suspended: Boolean(trustedDoc?.suspended),
  };
}
