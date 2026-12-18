export interface OwnedRecordLike {
  uid?: string | null;
  userId?: string | null;
  ownerId?: string | null;
  fetched_by?: string | null;
}

export const AUTH_REQUIRED_ERROR = 'AUTH_REQUIRED';

export function normalizeAuthUid(uid: string | null | undefined): string {
  return typeof uid === 'string' ? uid.trim() : '';
}

export function requireAuthenticatedUid(
  userOrUid: string | { uid?: string | null } | null | undefined
): string {
  const raw = typeof userOrUid === 'string' ? userOrUid : userOrUid?.uid;
  const clean = normalizeAuthUid(raw);
  if (!clean) {
    throw new Error(AUTH_REQUIRED_ERROR);
  }
  return clean;
}

/**
 * Strictly stamps userId + ownerId (+ uid/fetched_by) using ONLY the authenticated user's UID,
 * preventing any client payload from overriding ownership fields.
 */
export function stampOwnerFields<T extends Record<string, unknown>>(
  payload: T,
  currentUid: string | null | undefined,
  options?: { includeUid?: boolean; includeFetchedBy?: boolean }
): T & { userId: string; ownerId: string } {
  const cleanUid = requireAuthenticatedUid(currentUid);
  const { includeUid = true, includeFetchedBy = false } = options || {};

  const out: Record<string, unknown> = { ...payload };
  delete out.userId;
  delete out.ownerId;
  delete out.uid;
  delete out.fetched_by;

  out.userId = cleanUid;
  out.ownerId = cleanUid;
  if (includeUid) {
    out.uid = cleanUid;
  }
  if (includeFetchedBy) {
    out.fetched_by = cleanUid;
  }

  return out as T & { userId: string; ownerId: string };
}

/**
 * Returns true iff the record strictly belongs to `currentUid`.
 * Unauthenticated callers (`!currentUid`) ALWAYS receive `false`.
 */
export function isRecordOwnedByUser(
  record: OwnedRecordLike | null | undefined,
  currentUid: string | null | undefined
): boolean {
  const cleanUid = normalizeAuthUid(currentUid);
  if (!cleanUid || !record || typeof record !== 'object') {
    return false;
  }

  const recUserId = normalizeAuthUid(record.userId);
  const recOwnerId = normalizeAuthUid(record.ownerId);
  const recUid = normalizeAuthUid(record.uid);
  const recFetchedBy = normalizeAuthUid(record.fetched_by);

  if (recUserId && recUserId !== cleanUid) return false;
  if (recOwnerId && recOwnerId !== cleanUid) return false;
  if (recUid && recUid !== cleanUid) return false;
  if (recFetchedBy && recFetchedBy !== cleanUid) return false;

  return Boolean(
    recUserId === cleanUid ||
      recOwnerId === cleanUid ||
      recUid === cleanUid ||
      recFetchedBy === cleanUid
  );
}

/**
 * Strict multi-tenant filter: returns `[]` if `!currentUid`, and strips any record
 * not strictly owned by `currentUid`.
 */
export function filterRecordsByOwner<T extends OwnedRecordLike>(
  records: readonly T[] | null | undefined,
  currentUid: string | null | undefined
): T[] {
  const cleanUid = normalizeAuthUid(currentUid);
  if (!cleanUid || !Array.isArray(records)) {
    return [];
  }
  return records.filter((item) => isRecordOwnedByUser(item, cleanUid));
}

export const ISOLATED_COLLECTIONS = [
  'ads',
  'favorites',
  'saved_ads',
  'collections',
  'favorite_groups',
  'saved_searches',
  'search_history',
  'followed_competitors',
  'alerts',
  'landing_pages',
  'connected_accounts',
  'ai_usage',
  'payments_manual',
  'subscriptions',
  'support_tickets',
] as const;

export type IsolatedCollectionName = (typeof ISOLATED_COLLECTIONS)[number];

export interface TenantStoreAdapter {
  readCollection(
    collectionName: IsolatedCollectionName,
    filter: { field: 'userId'; value: string }
  ): Promise<Array<Record<string, unknown>>>;
  writeCollection(
    collectionName: IsolatedCollectionName,
    docId: string | null,
    payload: Record<string, unknown>,
    actorUid: string | null | undefined
  ): Promise<{ id: string }>;
}

/**
 * Enforces strict tenant isolation over any Firestore/DB repository adapter:
 * - Unauthenticated reads immediately return `[]` without leaking records.
 * - Unauthenticated writes immediately throw `AUTH_REQUIRED`.
 * - Reads always filter with `userId == currentUid` AND verify returned records.
 * - Writes always stamp `uid`, `userId`, and `ownerId` with `currentUid`.
 */
export function createIsolatedDataClient(adapter: TenantStoreAdapter) {
  return {
    async listForUser<T extends OwnedRecordLike>(
      collectionName: IsolatedCollectionName,
      currentUid: string | null | undefined
    ): Promise<T[]> {
      const cleanUid = normalizeAuthUid(currentUid);
      if (!cleanUid) {
        return [];
      }
      const rows = await adapter.readCollection(collectionName, {
        field: 'userId',
        value: cleanUid,
      });
      return filterRecordsByOwner(rows as T[], cleanUid);
    },

    async saveForUser(
      collectionName: IsolatedCollectionName,
      currentUid: string | null | undefined,
      payload: Record<string, unknown>,
      docId: string | null = null
    ): Promise<{ id: string; record: Record<string, unknown> }> {
      const cleanUid = requireAuthenticatedUid(currentUid);
      const stamped = stampOwnerFields(payload, cleanUid, {
        includeUid: collectionName !== 'ads',
        includeFetchedBy: collectionName === 'ads',
      });
      const res = await adapter.writeCollection(collectionName, docId, stamped, cleanUid);
      return { id: res.id, record: stamped };
    },
  };
}
