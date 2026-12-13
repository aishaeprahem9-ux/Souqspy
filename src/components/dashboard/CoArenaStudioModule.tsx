import React from 'react';
import { AdStudioPanel } from './AdStudioPanel';
import { TrendPredictorPanel } from './TrendPredictorPanel';
import type { ArabDialect } from '../../server/coarena';
import type { CollectionDoc, Language, RealAdDoc, UserProfile } from '../../types';

interface CoArenaStudioModuleProps {
  activeSubTab: 'ai-studio' | 'trend-predictor';
  lang: Language;
  user: UserProfile;
  isAdmin?: boolean;
  hasUnlimitedCredits?: boolean;
  liveCredits?: number | null;
  collections?: CollectionDoc[];
  onCreditsUpdated?: (remainingCredits?: number) => void;
  dialect: ArabDialect;
  ads: RealAdDoc[];
}

export const CoArenaStudioModule: React.FC<CoArenaStudioModuleProps> = ({
  activeSubTab,
  lang,
  user,
  isAdmin = false,
  hasUnlimitedCredits = false,
  liveCredits = null,
  collections = [],
  onCreditsUpdated,
  ads,
}) => {
  if (activeSubTab === 'ai-studio') {
    return (
      <AdStudioPanel
        lang={lang}
        user={user}
        isAdmin={isAdmin}
        hasUnlimitedCredits={hasUnlimitedCredits}
        liveCredits={liveCredits}
        collections={collections}
        onCreditsUpdated={onCreditsUpdated}
      />
    );
  }

  return (
    <TrendPredictorPanel
      lang={lang}
      user={user}
      isAdmin={isAdmin}
      hasUnlimitedCredits={hasUnlimitedCredits}
      liveCredits={liveCredits}
      ads={ads}
      onCreditsUpdated={onCreditsUpdated}
    />
  );
};
