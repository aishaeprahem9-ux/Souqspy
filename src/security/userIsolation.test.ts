import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { resolveActorFromVerifiedToken } from '../server/authIdentity';
import { fetchFirestoreAdsWithToken, sanitizeIncomingClientAds } from '../server/trendService';
import {
  getUserStoresStorageKey,
  readStoresFromStorage,
  writeStoresToStorage,
} from '../utils/manualStores';
import {
  getIrrelevantFeedbackStorageKey,
  loadIrrelevantFeedback,
  recordIrrelevantFeedback,
} from '../utils/relevanceEngine';
import {
  AUTH_REQUIRED_ERROR,
  createIsolatedDataClient,
  filterRecordsByOwner,
  isRecordOwnedByUser,
  stampOwnerFields,
  type IsolatedCollectionName,
  type TenantStoreAdapter,
} from '../utils/tenantIsolation';

function createInMemoryTenantDb(): TenantStoreAdapter & {
  dump: (col: IsolatedCollectionName) => Array<Record<string, unknown>>;
} {
  const tables = new Map<IsolatedCollectionName, Array<Record<string, unknown>>>();
  let seq = 1;

  return {
    async readCollection(collectionName, filter) {
      const rows = tables.get(collectionName) || [];
      return rows.filter((row) => row[filter.field] === filter.value);
    },
    async writeCollection(collectionName, docId, payload) {
      const rows = tables.get(collectionName) || [];
      const id = docId || `${collectionName}_${seq++}`;
      const record = { id, ...payload };
      const idx = rows.findIndex((r) => r.id === id);
      if (idx >= 0) {
        rows[idx] = record;
      } else {
        rows.push(record);
      }
      tables.set(collectionName, rows);
      return { id };
    },
    dump(collectionName) {
      return tables.get(collectionName) || [];
    },
  };
}

test('2-user isolation: User 1 saved ads, groups, searches, history & searched ads are completely invisible to User 2', async () => {
  const adapter = createInMemoryTenantDb();
  const repo = createIsolatedDataClient(adapter);

  const user1 = 'uid_user_one_alpha';
  const user2 = 'uid_user_two_beta';

  // User 1 saves data across all 5 core sections (even attempting spoofed userId/ownerId in payload)
  await repo.saveForUser('ads', user1, {
    advertiser_name: 'Store Alpha',
    ad_text: 'Smart Blender Offer',
    country: 'EG',
    userId: user2,
    ownerId: user2,
  });
  await repo.saveForUser('favorites', user1, {
    collection_name: 'Winners',
    ad_id: 'ad_alpha_1',
    advertiser_name: 'Store Alpha',
  });
  await repo.saveForUser('saved_ads', user1, {
    collection_name: 'Winners',
    ad_id: 'ad_alpha_1',
    advertiser_name: 'Store Alpha',
  });
  await repo.saveForUser('collections', user1, {
    name: 'Winners',
  });
  await repo.saveForUser('favorite_groups', user1, {
    name: 'Winners',
  });
  await repo.saveForUser('saved_searches', user1, {
    title: 'Egypt COD Kitchen',
    query: 'kitchen blender',
    country: 'EG',
  });
  await repo.saveForUser('search_history', user1, {
    query: 'kitchen blender',
    country: 'EG',
    results_count: 14,
  });

  const sections: IsolatedCollectionName[] = [
    'ads',
    'favorites',
    'saved_ads',
    'collections',
    'favorite_groups',
    'saved_searches',
    'search_history',
  ];

  // User 2 enters and queries every section -> MUST see ZERO items from User 1
  for (const col of sections) {
    const user2Rows = await repo.listForUser(col, user2);
    assert.equal(user2Rows.length, 0, `Cross-tenant leak detected for User 2 in ${col}`);

    const user1Rows = await repo.listForUser(col, user1);
    assert.equal(user1Rows.length, 1, `User 1 should see their own item in ${col}`);
    assert.equal(user1Rows[0].userId, user1);
    assert.equal(user1Rows[0].ownerId, user1);
  }

  // Even if User 2 saves an item in the same collection name, isolation holds strictly both ways
  await repo.saveForUser('saved_ads', user2, {
    collection_name: 'Winners',
    ad_id: 'ad_beta_1',
    advertiser_name: 'Store Beta',
  });

  const user1Saved = await repo.listForUser('saved_ads', user1);
  const user2Saved = await repo.listForUser('saved_ads', user2);

  assert.equal(user1Saved.length, 1);
  assert.equal((user1Saved[0] as Record<string, unknown>).ad_id, 'ad_alpha_1');
  assert.equal(user2Saved.length, 1);
  assert.equal((user2Saved[0] as Record<string, unknown>).ad_id, 'ad_beta_1');
});

test('Unauthenticated visitors get empty data and are blocked from saving', async () => {
  const adapter = createInMemoryTenantDb();
  const repo = createIsolatedDataClient(adapter);

  await repo.saveForUser('saved_ads', 'uid_user_one', {
    collection_name: 'Winners',
    ad_id: 'secret_ad',
  });

  for (const unauth of [null, undefined, '', '   ']) {
    const readAds = await repo.listForUser('ads', unauth);
    const readSaved = await repo.listForUser('saved_ads', unauth);
    const readGroups = await repo.listForUser('favorite_groups', unauth);
    const readSearches = await repo.listForUser('saved_searches', unauth);
    const readHistory = await repo.listForUser('search_history', unauth);

    assert.deepEqual(readAds, []);
    assert.deepEqual(readSaved, []);
    assert.deepEqual(readGroups, []);
    assert.deepEqual(readSearches, []);
    assert.deepEqual(readHistory, []);

    await assert.rejects(
      () =>
        repo.saveForUser('saved_ads', unauth, {
          collection_name: 'Spoofed',
          ad_id: 'spoofed_ad',
        }),
      (err: unknown) => err instanceof Error && err.message === AUTH_REQUIRED_ERROR
    );
  }
});

test('stampOwnerFields, isRecordOwnedByUser, and filterRecordsByOwner prevent UID spoofing', () => {
  const stamped = stampOwnerFields(
    {
      name: 'My Group',
      uid: 'attacker_uid',
      userId: 'attacker_uid',
      ownerId: 'attacker_uid',
    },
    'real_uid_123'
  );

  assert.equal(stamped.uid, 'real_uid_123');
  assert.equal(stamped.userId, 'real_uid_123');
  assert.equal(stamped.ownerId, 'real_uid_123');

  const mixed = [
    { id: '1', userId: 'real_uid_123', ownerId: 'real_uid_123' },
    { id: '2', userId: 'other_uid', ownerId: 'other_uid' },
    { id: '3', uid: 'real_uid_123', userId: 'other_uid' }, // conflicting owner metadata must be rejected
    { id: '4' }, // orphan document without owner must be rejected
  ];

  assert.equal(isRecordOwnedByUser(mixed[0], 'real_uid_123'), true);
  assert.equal(isRecordOwnedByUser(mixed[1], 'real_uid_123'), false);
  assert.equal(isRecordOwnedByUser(mixed[2], 'real_uid_123'), false);
  assert.equal(isRecordOwnedByUser(mixed[3], 'real_uid_123'), false);
  assert.deepEqual(filterRecordsByOwner(mixed, 'real_uid_123'), [mixed[0]]);
  assert.deepEqual(filterRecordsByOwner(mixed, null), []);
});

test('Server actor identity and client-supplied trend ads cannot be forged via request body', async () => {
  const actor = resolveActorFromVerifiedToken({
    tokenUser: {
      uid: 'token_uid_2',
      email: 'user2@gmail.com',
      token: 'verified_jwt',
    },
    trustedDoc: {
      user_id: 'SOUQ-2002',
      plan: 'NONE',
      effectivePlan: 'NONE',
      ai_credits: 0,
      ai_unlimited: false,
      suspended: false,
      last_receipt_hash: '',
    },
    isAdmin: false,
  });

  assert.equal(actor.uid, 'token_uid_2');
  assert.equal(actor.plan, 'NONE');
  assert.equal(actor.fallbackCredits, 0);
  assert.equal(actor.aiUnlimited, false);

  const sanitized = sanitizeIncomingClientAds(
    [
      {
        id: 'foreign_ad',
        advertiser_name: 'Foreign Store',
        ad_text: 'Should be dropped',
        country: 'EG',
        userId: 'token_uid_1',
        ownerId: 'token_uid_1',
      },
      {
        id: 'own_ad',
        advertiser_name: 'My Store',
        ad_text: 'Valid own ad',
        country: 'EG',
      },
    ],
    'token_uid_2'
  );

  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].id, 'own_ad');
  assert.equal(sanitized[0].userId, 'token_uid_2');
  assert.equal(sanitized[0].ownerId, 'token_uid_2');

  // Empty UID never queries Firestore
  const noUidAds = await fetchFirestoreAdsWithToken({
    projectId: 'demo-proj',
    databaseId: '(default)',
    bearerToken: 'token',
    uid: '',
  });
  assert.deepEqual(noUidAds, []);
});

test('Per-user localStorage isolation for manual stores and ad relevance feedback', () => {
  const memoryStore = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return memoryStore.size;
    },
    clear() {
      memoryStore.clear();
    },
    getItem(key) {
      return memoryStore.get(key) ?? null;
    },
    key(index) {
      return Array.from(memoryStore.keys())[index] ?? null;
    },
    removeItem(key) {
      memoryStore.delete(key);
    },
    setItem(key, value) {
      memoryStore.set(key, value);
    },
  };

  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = { localStorage: mockStorage };

  try {
    assert.equal(getUserStoresStorageKey(''), null);
    assert.equal(getIrrelevantFeedbackStorageKey(null), null);

    writeStoresToStorage('user_1', [
      {
        storeId: 'st_1',
        storeName: 'User1 Store',
        platform: 'shopify',
        domain: 'user1-store.myshopify.com',
        logoUrl: null,
        currency: 'EGP',
        country: 'EG',
        status: 'connected',
        lastSyncedAt: '2026-01-01',
        productsCount: 0,
        products: [],
        ordersLast7Days: 0,
        ordersLast30Days: 0,
        revenueLast7Days: 0,
        revenueLast30Days: 0,
        lastOrderAt: null,
      },
    ]);
    recordIrrelevantFeedback('ad_9', 'shirt', 'user_1');

    // Anonymous or User 2 reads MUST NOT see User 1 cached data
    assert.deepEqual(readStoresFromStorage(''), []);
    assert.deepEqual(readStoresFromStorage('user_2'), []);
    assert.equal(readStoresFromStorage('user_1').length, 1);

    assert.deepEqual(loadIrrelevantFeedback(null), {});
    assert.deepEqual(loadIrrelevantFeedback('user_2'), {});
    const user1Feedback = loadIrrelevantFeedback('user_1');
    assert.equal(Object.keys(user1Feedback).length, 1);
    assert.deepEqual(Object.values(user1Feedback)[0], ['user_1']);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('Firestore security rules enforce resource.data.userId == request.auth.uid across all user collections', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf8');

  // Ensure removed insecure patterns never return
  assert.equal(rulesText.includes('allow list: if isAdmin() || isPaidUser();'), false);
  assert.equal(rulesText.includes('existing().is_shared == true'), false);

  const requiredMatches = [
    'match /ads/{adId}',
    'match /favorites/{favId}',
    'match /saved_ads/{savedAdId}',
    'match /collections/{collectionId}',
    'match /favorite_groups/{groupId}',
    'match /saved_searches/{searchId}',
    'match /search_history/{historyId}',
    'match /followed_competitors/{competitorId}',
    'match /alerts/{alertId}',
    'match /connected_accounts/{accountId}',
    'match /ai_usage/{usageId}',
    'match /payments_manual/{paymentId}',
    'match /subscriptions/{subId}',
    'match /support_tickets/{ticketId}',
    'match /landing_pages/{pageId}',
  ];

  for (const block of requiredMatches) {
    const startIdx = rulesText.indexOf(block);
    assert.notEqual(startIdx, -1, `Missing rules block: ${block}`);
    const slice = rulesText.slice(startIdx, startIdx + 900);
    assert.ok(
      slice.includes('resource.data.userId == request.auth.uid'),
      `${block} must restrict list queries with resource.data.userId == request.auth.uid`
    );
    assert.ok(
      slice.includes('existing().userId == request.auth.uid'),
      `${block} must restrict single-doc reads/writes with existing().userId == request.auth.uid`
    );
  }
});
