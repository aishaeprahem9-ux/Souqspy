import type { ArabDialect } from '../server/coarena';
import type { Language, UserProfile } from '../types';
import { getIntlLocale } from './translationKeys';
import type { PlanId } from './pricing';

export const USER_ID_PREFIX = 'SOUQ-';
export const USER_ID_START_SEQ = 1001;
export const PRIMARY_ADMIN_GMAIL = 'maadcox52@gmail.com';

export function isStrictAdminEmail(email: string | null | undefined): boolean {
  if (typeof email !== 'string') return false;
  return email.trim().toLowerCase() === PRIMARY_ADMIN_GMAIL;
}

export function isAuthorizedAdminIdentity(
  profileEmail: string | null | undefined,
  authEmail?: string | null
): boolean {
  if (!isStrictAdminEmail(profileEmail)) return false;
  if (authEmail !== undefined && authEmail !== null && authEmail.trim() !== '') {
    return isStrictAdminEmail(authEmail);
  }
  return true;
}

export interface SubscriptionStatus {
  isPaidActive: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  expiresAtMs: number | null;
  effectivePlan: 'NONE' | PlanId;
  hasUnlimitedCredits: boolean;
}

export function parseTimestampMs(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof val === 'object') {
    const obj = val as {
      toDate?: () => Date;
      toMillis?: () => number;
      seconds?: number;
      nanoseconds?: number;
      _seconds?: number;
      _nanoseconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof obj.toDate === 'function') {
      const d = obj.toDate();
      const ms = d.getTime();
      return Number.isNaN(ms) ? null : ms;
    }
    const sec = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      const nano = typeof obj.nanoseconds === 'number' ? obj.nanoseconds : (obj._nanoseconds ?? 0);
      return sec * 1000 + Math.floor(nano / 1_000_000);
    }
  }
  return null;
}

export function formatExpiryDateInput(val: unknown): string {
  const ms = parseTimestampMs(val);
  if (ms === null) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

export function formatDisplayDate(val: unknown, lang: Language | string = 'en'): string {
  const ms = parseTimestampMs(val);
  if (ms === null) return '-';
  return new Date(ms).toLocaleDateString(getIntlLocale(lang));
}

export function resolveSubscriptionStatus(
  user: Pick<UserProfile, 'plan' | 'expires_at' | 'ai_unlimited' | 'suspended'> | null,
  isAdmin: boolean,
  nowMs = Date.now()
): SubscriptionStatus {
  if (!user) {
    return {
      isPaidActive: false,
      isExpired: false,
      isSuspended: false,
      expiresAtMs: null,
      effectivePlan: 'NONE',
      hasUnlimitedCredits: false,
    };
  }

  const expiresAtMs = parseTimestampMs(user.expires_at);

  if (isAdmin) {
    return {
      isPaidActive: true,
      isExpired: false,
      isSuspended: false,
      expiresAtMs,
      effectivePlan: user.plan === 'AGENCY' ? 'AGENCY' : 'PRO',
      hasUnlimitedCredits: true,
    };
  }

  const isSuspended = Boolean(user.suspended);
  const hasPaidPlanName = user.plan !== 'NONE';
  const isExpired =
    hasPaidPlanName &&
    (expiresAtMs === null || expiresAtMs <= nowMs);

  const isPaidActive = !isSuspended && hasPaidPlanName && !isExpired;

  return {
    isPaidActive,
    isExpired,
    isSuspended,
    expiresAtMs,
    effectivePlan: isPaidActive ? user.plan : 'NONE',
    hasUnlimitedCredits: Boolean(user.ai_unlimited),
  };
}

export function formatSouqUserId(seq: number): string {
  const safeSeq = Math.max(USER_ID_START_SEQ, Math.floor(seq));
  return `${USER_ID_PREFIX}${safeSeq}`;
}

export function parseSouqUserSeq(userId: string | null | undefined): number | null {
  if (!userId || typeof userId !== 'string') return null;
  const match = userId.trim().toUpperCase().match(/^SOUQ-(\d+)$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
}

export function computeNextUserSequence(
  existingUserIds: Array<string | null | undefined>,
  counterNextSeq?: number | null
): number {
  let next = USER_ID_START_SEQ;
  if (typeof counterNextSeq === 'number' && Number.isFinite(counterNextSeq)) {
    next = Math.max(next, Math.floor(counterNextSeq));
  }
  for (const id of existingUserIds) {
    const seq = parseSouqUserSeq(id);
    if (seq !== null) {
      next = Math.max(next, seq + 1);
    }
  }
  return next;
}

export function emailToPendingDocId(gmail: string): string {
  return gmail
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 128);
}

export function computeUpdatedCredits(
  currentCredits: number,
  mode: 'add' | 'deduct' | 'set' | 'zero' | 'unlimited',
  amount = 0
): { ai_credits: number; ai_unlimited: boolean } {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const safeCurrent = round2(Math.max(0, Number(currentCredits) || 0));
  const safeAmount = round2(Math.max(0, Number(amount) || 0));

  switch (mode) {
    case 'add':
      return { ai_credits: round2(Math.min(100000, safeCurrent + safeAmount)), ai_unlimited: false };
    case 'deduct':
      return { ai_credits: round2(Math.max(0, safeCurrent - safeAmount)), ai_unlimited: false };
    case 'set':
      return { ai_credits: round2(Math.min(100000, safeAmount)), ai_unlimited: false };
    case 'zero':
      return { ai_credits: 0, ai_unlimited: false };
    case 'unlimited':
      return { ai_credits: safeCurrent, ai_unlimited: true };
  }
}

export function buildNewUserPayload(params: {
  uid: string;
  userId: string;
  gmail: string;
  name: string;
  photo: string | null;
  country: string;
  dialect: ArabDialect;
  plan?: 'NONE' | PlanId;
  expiresAt?: unknown | null;
  aiCredits?: number;
  aiUnlimited?: boolean;
  suspended?: boolean;
  createdAtValue: unknown;
  lastLoginValue: unknown;
}): UserProfile {
  return {
    uid: params.uid,
    user_id: params.userId,
    gmail: params.gmail,
    name: params.name,
    photo: params.photo,
    country: params.country,
    plan: params.plan ?? 'NONE',
    expires_at: params.expiresAt ?? null,
    ai_credits: params.aiCredits ?? 0,
    ai_unlimited: params.aiUnlimited ?? false,
    suspended: params.suspended ?? false,
    dialect: params.dialect,
    created_at: params.createdAtValue,
    last_login: params.lastLoginValue,
    updated_at: params.lastLoginValue,
  };
}

export function buildReturningUserLoginPatch(params: {
  photo: string | null;
  lastLoginValue: unknown;
}): {
  photo?: string | null;
  last_login: unknown;
  updated_at: unknown;
} {
  return {
    ...(params.photo ? { photo: params.photo } : {}),
    last_login: params.lastLoginValue,
    updated_at: params.lastLoginValue,
  };
}
