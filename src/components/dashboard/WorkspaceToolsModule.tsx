import React, { useEffect, useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { auth } from '../../firebase';
import { handleFirestoreError, OperationType } from '../../utils/firestoreErrors';
import {
  createFavoriteGroupScoped,
  deleteSavedAdScoped,
  moveFavoriteGroupScoped,
} from '../../services/userWorkspaceStore';
import { CompetitorMonitorPanel } from './CompetitorMonitorPanel';
import type { PlanId } from '../../utils/pricing';
import type {
  AlertDoc,
  CollectionDoc,
  ConnectedAccountDoc,
  FavoriteDoc,
  FollowedCompetitorDoc,
  Language,
  RealAdDoc,
  UserProfile,
} from '../../types';

interface WorkspaceToolsModuleProps {
  activeSubTab: 'alerts' | 'favorites';
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  effectivePlan?: 'NONE' | PlanId;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  onCreditsUpdated?: (nextCredits?: number) => void;
  whatsappNumber: string;
  ads?: RealAdDoc[];
  connectedAccounts?: ConnectedAccountDoc[];
  alerts: AlertDoc[];
  favorites: FavoriteDoc[];
  collections: CollectionDoc[];
  followedCompetitors: FollowedCompetitorDoc[];
}

export const WorkspaceToolsModule: React.FC<WorkspaceToolsModuleProps> = ({
  activeSubTab,
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  onCreditsUpdated,
  ads = [],
  connectedAccounts = [],
  alerts,
  favorites,
  collections,
  followedCompetitors,
}) => {
  const isRtl = lang === 'ar';

  // Collections & Favorites state
  const [newCollectionName, setNewCollectionName] = useState('');
  const [activeCollectionFilter, setActiveCollectionFilter] = useState<string>('ALL');

  useEffect(() => {
    setNewCollectionName('');
    setActiveCollectionFilter('ALL');
  }, [user.uid]);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
    const trimmed = newCollectionName.trim().slice(0, 100);
    if (!trimmed) return;
    if (collections.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      setNewCollectionName('');
      setActiveCollectionFilter(trimmed);
      return;
    }
    try {
      await createFavoriteGroupScoped({ uid: user.uid, name: trimmed });
      setNewCollectionName('');
      setActiveCollectionFilter(trimmed);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'collections');
    }
  };

  if (activeSubTab === 'alerts') {
    return (
      <CompetitorMonitorPanel
        lang={lang}
        user={user}
        isAdmin={isAdmin}
        hasUnlimitedCredits={hasUnlimitedCredits}
        liveCredits={liveCredits}
        ads={ads}
        alerts={alerts}
        followedCompetitors={followedCompetitors}
        connectedAccounts={connectedAccounts}
        onCreditsUpdated={onCreditsUpdated}
      />
    );
  }

  // Favorites & Ad Collections
  const collectionNames = Array.from(
    new Set([
      ...collections.map((c) => c.name),
      ...favorites.map((f) => f.collection_name),
    ])
  ).filter(Boolean);

  const visibleFavorites =
    activeCollectionFilter === 'ALL'
      ? favorites
      : favorites.filter((f) => f.collection_name === activeCollectionFilter);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              {isRtl ? 'المفضلة ومجموعات الإعلانات' : 'Favorites & Ad Collections'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {isRtl
                ? 'كل الإعلانات والمجموعات محفوظة في حسابك وتفضل موجودة لما تخرج وترجع.'
                : 'All saved ads and collections persist in your account across every sign-in.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateCollection} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newCollectionName}
            onChange={(e) => setNewCollectionName(e.target.value)}
            placeholder={isRtl ? 'اسم مجموعة جديدة (مثلاً: منتجات العيد)...' : 'New collection name...'}
            className="flex-1 min-w-[220px] px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-sm font-bold rounded-lg hover:bg-slate-800"
          >
            <Plus className="w-4 h-4" />
            <span>{isRtl ? 'إنشاء مجموعة' : 'Add Collection'}</span>
          </button>
        </form>

        {collectionNames.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setActiveCollectionFilter('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                activeCollectionFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              {isRtl ? `الكل (${favorites.length})` : `All (${favorites.length})`}
            </button>
            {collectionNames.map((colName) => (
              <button
                key={colName}
                type="button"
                onClick={() => setActiveCollectionFilter(colName)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  activeCollectionFilter === colName
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {colName} ({favorites.filter((f) => f.collection_name === colName).length})
              </button>
            ))}
          </div>
        )}
      </div>

      {visibleFavorites.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          {isRtl ? 'لا توجد إعلانات محفوظة في هذه المجموعة بعد.' : 'No saved ads in this collection yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleFavorites.map((fav) => (
            <div key={fav.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <select
                  aria-label={isRtl ? 'نقل للمجموعة' : 'Collection'}
                  value={fav.collection_name}
                  onChange={async (e) => {
                    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
                    await moveFavoriteGroupScoped({
                      uid: user.uid,
                      favoriteId: fav.id,
                      collectionName: e.target.value,
                    });
                  }}
                  className="px-2 py-1 text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded"
                >
                  {Array.from(new Set([...collectionNames, fav.collection_name])).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <span>{fav.country}</span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">{fav.advertiser_name || 'Saved Ad'}</h3>
              <p className="text-xs text-slate-600 line-clamp-3">{fav.ad_text}</p>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                {fav.ad_library_url ? (
                  <a
                    href={fav.ad_library_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'فتح الإعلان' : 'Open Ad'}</span>
                  </a>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
                    void deleteSavedAdScoped({ uid: user.uid, favoriteId: fav.id });
                  }}
                  className="text-xs text-red-600 hover:underline"
                >
                  {isRtl ? 'حذف' : 'Remove'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
