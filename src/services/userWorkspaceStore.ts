import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { AUTH_REQUIRED_ERROR, requireAuthenticatedUid, stampOwnerFields } from '../utils/tenantIsolation';

export function assertAuthenticatedSessionUid(expectedUid?: string | null): string {
  const activeUid = requireAuthenticatedUid(auth.currentUser?.uid);
  if (expectedUid && expectedUid.trim() && expectedUid.trim() !== activeUid) {
    throw new Error(AUTH_REQUIRED_ERROR);
  }
  return activeUid;
}

export async function createFavoriteGroupScoped(params: {
  uid: string;
  name: string;
}): Promise<string> {
  const cleanUid = assertAuthenticatedSessionUid(params.uid);
  const cleanName = params.name.trim().slice(0, 80);
  if (!cleanName) throw new Error('GROUP_NAME_REQUIRED');

  const sharedRef = doc(collection(db, 'collections'));
  const payload = stampOwnerFields(
    {
      name: cleanName,
      created_at: serverTimestamp(),
    },
    cleanUid
  );

  await Promise.all([
    setDoc(sharedRef, payload),
    setDoc(doc(db, 'favorite_groups', sharedRef.id), payload),
  ]);

  return sharedRef.id;
}

export async function saveAdToUserCollections(params: {
  uid: string;
  collectionName: string;
  ad: {
    id: string;
    advertiser_name?: string;
    ad_text?: string;
    media_url?: string | null;
    media_type?: 'image' | 'video';
    country?: string;
    platform?: string;
    ad_library_url?: string;
    price?: number | null;
    currency?: string;
  };
  existingCollectionNames?: string[];
}): Promise<string> {
  const cleanUid = assertAuthenticatedSessionUid(params.uid);
  const collectionName = (params.collectionName || 'عام').trim().slice(0, 80) || 'عام';

  if (
    Array.isArray(params.existingCollectionNames) &&
    !params.existingCollectionNames.includes(collectionName)
  ) {
    await createFavoriteGroupScoped({ uid: cleanUid, name: collectionName });
  }

  const sharedRef = doc(collection(db, 'favorites'));
  const basePayload = {
    collection_name: collectionName,
    ad_id: String(params.ad.id || `ad_${Date.now()}`).slice(0, 128),
    advertiser_name: String(params.ad.advertiser_name || 'Meta Advertiser').slice(0, 200),
    ad_text: String(params.ad.ad_text || '').slice(0, 5000),
    media_url: params.ad.media_url ?? null,
    country: String(params.ad.country || 'EG').slice(0, 10),
    ad_library_url: String(params.ad.ad_library_url || 'https://www.facebook.com/ads/library/').slice(0, 1000),
    is_shared: false,
    created_at: serverTimestamp(),
  };

  const favPayload = stampOwnerFields(basePayload, cleanUid);
  const savedAdPayload = stampOwnerFields(
    {
      ...basePayload,
      media_type: params.ad.media_type === 'video' ? 'video' : 'image',
      platform: String(params.ad.platform || 'Facebook').slice(0, 40),
      price: typeof params.ad.price === 'number' && Number.isFinite(params.ad.price) ? params.ad.price : null,
      currency: String(params.ad.currency || 'USD').slice(0, 10),
    },
    cleanUid
  );

  await Promise.all([
    setDoc(sharedRef, favPayload),
    setDoc(doc(db, 'saved_ads', sharedRef.id), savedAdPayload),
  ]);

  return sharedRef.id;
}

export async function moveFavoriteGroupScoped(params: {
  uid: string;
  favoriteId: string;
  collectionName: string;
}): Promise<void> {
  assertAuthenticatedSessionUid(params.uid);
  const cleanGroup = params.collectionName.trim().slice(0, 80);
  if (!cleanGroup) return;

  await updateDoc(doc(db, 'favorites', params.favoriteId), { collection_name: cleanGroup });
  await updateDoc(doc(db, 'saved_ads', params.favoriteId), { collection_name: cleanGroup }).catch(() => {});
}

export async function deleteSavedAdScoped(params: {
  uid: string;
  favoriteId: string;
}): Promise<void> {
  assertAuthenticatedSessionUid(params.uid);
  await deleteDoc(doc(db, 'favorites', params.favoriteId));
  await deleteDoc(doc(db, 'saved_ads', params.favoriteId)).catch(() => {});
}

export async function saveUserSearchToFirestore(params: {
  uid: string;
  title?: string;
  query: string;
  country: string;
  platform?: string;
  category?: string;
  dialect?: string;
}): Promise<string> {
  const cleanUid = assertAuthenticatedSessionUid(params.uid);
  const cleanQuery = params.query.trim().slice(0, 120);
  if (!cleanQuery) throw new Error('QUERY_REQUIRED');

  const payload = stampOwnerFields(
    {
      title: (params.title || cleanQuery).trim().slice(0, 120),
      query: cleanQuery,
      country: String(params.country || 'EG').trim().toUpperCase().slice(0, 10),
      platform: String(params.platform || 'ALL').trim().slice(0, 40),
      category: String(params.category || 'ALL').trim().slice(0, 64),
      dialect: String(params.dialect || 'ALL').trim().slice(0, 40),
      created_at: serverTimestamp(),
    },
    cleanUid
  );

  const ref = await addDoc(collection(db, 'saved_searches'), payload);
  return ref.id;
}

export async function deleteSavedSearchFromFirestore(params: {
  uid: string;
  searchId: string;
}): Promise<void> {
  assertAuthenticatedSessionUid(params.uid);
  await deleteDoc(doc(db, 'saved_searches', params.searchId));
}

export async function recordSearchHistoryToFirestore(params: {
  uid: string;
  query: string;
  country: string;
  platform?: string;
  category?: string;
  dialect?: string;
  resultsCount: number;
}): Promise<string | null> {
  const cleanUid = assertAuthenticatedSessionUid(params.uid);
  const cleanQuery = params.query.trim().slice(0, 120);
  if (!cleanQuery) return null;

  const payload = stampOwnerFields(
    {
      query: cleanQuery,
      country: String(params.country || 'EG').trim().toUpperCase().slice(0, 10),
      platform: String(params.platform || 'ALL').trim().slice(0, 40),
      category: String(params.category || 'ALL').trim().slice(0, 64),
      dialect: String(params.dialect || 'ALL').trim().slice(0, 40),
      results_count: Math.max(0, Math.floor(Number(params.resultsCount) || 0)),
      created_at: serverTimestamp(),
    },
    cleanUid
  );

  const ref = await addDoc(collection(db, 'search_history'), payload);
  return ref.id;
}

export async function deleteSearchHistoryFromFirestore(params: {
  uid: string;
  historyId: string;
}): Promise<void> {
  assertAuthenticatedSessionUid(params.uid);
  await deleteDoc(doc(db, 'search_history', params.historyId));
}
