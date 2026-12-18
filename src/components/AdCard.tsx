import React, { useState } from 'react';
import { Bookmark, ExternalLink, Eye, TrendingDown, TrendingUp } from 'lucide-react';
import {
  convertDisplayAmount,
  getGlobalCountry,
  getLocalizedCountryName,
  type DisplayCurrency,
} from '../utils/globalCountries';
import { getLocale } from '../utils/i18n';
import { createT, getCategoryLabel } from '../utils/translations';
import {
  computeExactDaysRunning,
  resolveAdEffectiveCod,
  resolveAdEffectivePrice,
} from '../utils/adSearchAndError';
import type { Language, RealAdDoc } from '../types';

interface AdCardProps {
  ad: RealAdDoc;
  lang: Language;
  displayCurrency?: DisplayCurrency;
  relevanceConfidence?: number | null;
  onMarkIrrelevant?: (ad: RealAdDoc) => void;
  onSaveFavorite: (ad: RealAdDoc) => void;
  isFavorite?: boolean;
  onFollowCompetitor?: (ad: RealAdDoc) => void;
  isFollowed?: boolean;
  onUpdatePrice?: (ad: RealAdDoc, newPrice: number) => void;
}

export const AdCard: React.FC<AdCardProps> = ({
  ad,
  lang,
  displayCurrency,
  relevanceConfidence = null,
  onMarkIrrelevant,
  onSaveFavorite,
  isFavorite = false,
  onFollowCompetitor,
  isFollowed = false,
  onUpdatePrice,
}) => {
  const tr = createT(lang);
  const locale = getLocale(lang);
  const country = getGlobalCountry(ad.country);
  const effectivePrice = resolveAdEffectivePrice(ad);
  const effectiveDays = computeExactDaysRunning(ad.start_date, ad.days_running);
  const effectiveCod = resolveAdEffectiveCod(ad);
  const nativeCurrency = ad.currency || country.currency;
  const shownCurrency = displayCurrency || nativeCurrency;
  const shownPrice =
    effectivePrice != null && displayCurrency
      ? convertDisplayAmount(effectivePrice, nativeCurrency, displayCurrency)
      : effectivePrice;
  const shownPrevPrice =
    ad.previous_price != null && displayCurrency
      ? convertDisplayAmount(ad.previous_price, nativeCurrency, displayCurrency)
      : ad.previous_price;
  const currencyCode = shownCurrency;
  const [mediaError, setMediaError] = useState(false);
  const [savedLocal, setSavedLocal] = useState(false);
  const [editingPrice, setEditingPrice] = useState(false);
  const [newPriceInput, setNewPriceInput] = useState(String(effectivePrice || ''));
  const [loggedPrice, setLoggedPrice] = useState<number | null>(null);

  const isSaved = isFavorite || savedLocal;
  const displayAdText =
    !ad.ad_text || ad.ad_text.trim() === 'إعلان بدون نص وصفي'
      ? tr('adCard.noDescription')
      : ad.ad_text;

  return (
    <article className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
      <div>
        {/* Clean Unboxed Zero-Pill Metadata Header */}
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">{ad.advertiser_name}</h3>
            <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span>{country.flag} {getLocalizedCountryName(country, lang)}</span>
              <span aria-hidden="true">·</span>
              <span>{ad.platform}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {tr('adCard.daysRunning', { count: effectiveDays })}
              </span>
              {relevanceConfidence != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    data-testid="ad-relevance-badge"
                    className="font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 text-[10px]"
                  >
                    {tr('adCard.matchPct', { pct: relevanceConfidence })}
                  </span>
                </>
              )}
            </div>
          </div>
          <a
            href={ad.ad_library_url}
            target="_blank"
            rel="noreferrer"
            aria-label={tr('adCard.openOriginalAd')}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-50 shrink-0"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>

        {/* Real Media Preview Only (Empty if No Real Image/Video) */}
        {ad.media_url && !mediaError && (
          <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
            {ad.media_type === 'video' ? (
              <video
                src={ad.media_url}
                controls
                preload="metadata"
                className="w-full h-full object-cover"
                onError={() => setMediaError(true)}
              />
            ) : (
              <img
                src={ad.media_url}
                alt={ad.advertiser_name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={() => setMediaError(true)}
              />
            )}
          </div>
        )}

        {/* Ad Copy & Real Price Tracking */}
        <div className="p-4 space-y-3">
          <p className="text-sm text-slate-700 leading-relaxed line-clamp-3">{displayAdText}</p>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
            <div>
              <span>{ad.category ? getCategoryLabel(lang, ad.category) : 'COD'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{effectiveCod ? tr('adCard.codYes') : tr('adCard.codStandard')}</span>
            </div>

            {shownPrice != null && (
              <div className="font-mono tabular-nums font-bold text-slate-900">
                {shownPrevPrice && shownPrevPrice > shownPrice && (
                  <span className="text-red-500 line-through mr-1.5">{shownPrevPrice}</span>
                )}
                <span>{shownPrice} {currencyCode}</span>
              </div>
            )}
          </div>

          {ad.previous_price && effectivePrice && ad.previous_price > effectivePrice && (
            <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5" />
              <span>
                {tr('search.priceDroppedNotice', {
                  prev: ad.previous_price,
                  curr: effectivePrice,
                })}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Distinct 3 Stacked Action Buttons (equal width & height, 8px gap) */}
      <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-col gap-2">
        {/* 1. Save to Favorites */}
        <button
          type="button"
          data-testid="ad-card-save-btn"
          onClick={() => {
            onSaveFavorite(ad);
            setSavedLocal(true);
          }}
          className={`w-full h-10 inline-flex items-center justify-center gap-2 px-3 text-xs font-bold rounded-lg border transition-colors ${
            isSaved
              ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
              : 'bg-white border-slate-300 text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Bookmark
            className={`w-4 h-4 shrink-0 ${
              isSaved ? 'text-amber-500 fill-amber-500' : 'text-amber-500'
            }`}
          />
          <span>
            {isSaved ? locale.adCard.savedFavorite : locale.adCard.saveFavorite}
          </span>
        </button>

        {/* 2. Follow Competitor */}
        {onFollowCompetitor && (
          <button
            type="button"
            data-testid="ad-card-follow-btn"
            onClick={() => onFollowCompetitor(ad)}
            disabled={isFollowed}
            className={`w-full h-10 inline-flex items-center justify-center gap-2 px-3 text-xs font-bold rounded-lg border transition-colors ${
              isFollowed
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-[#1E40AF] border-[#1E40AF] text-white hover:bg-[#1E3A8A]'
            }`}
          >
            <Eye className="w-4 h-4 shrink-0 text-white" />
            <span>
              {isFollowed ? locale.adCard.followedCompetitor : locale.adCard.followCompetitor}
            </span>
          </button>
        )}

        {/* 3. Track Ad Price (Highly Prominent Green Button) */}
        {onUpdatePrice && (
          <div className="w-full">
            {editingPrice ? (
              <div className="flex items-center gap-1.5 h-10">
                <input
                  type="number"
                  value={newPriceInput}
                  onChange={(e) => setNewPriceInput(e.target.value)}
                  placeholder={tr('adCard.newPrice')}
                  className="w-full h-10 px-2.5 text-xs font-mono bg-white border-[1.5px] border-[#16A34A] rounded-lg text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => {
                    const num = Number(newPriceInput);
                    if (Number.isFinite(num) && num > 0) {
                      onUpdatePrice(ad, num);
                      setLoggedPrice(num);
                    }
                    setEditingPrice(false);
                  }}
                  className="h-10 px-3.5 text-xs font-bold bg-[#16A34A] border border-[#15803D] text-white rounded-lg hover:bg-[#15803D] shrink-0"
                >
                  {tr('common.save')}
                </button>
              </div>
            ) : loggedPrice !== null ? (
              <button
                type="button"
                data-testid="ad-card-price-track-btn"
                onClick={() => setEditingPrice(true)}
                className="w-full h-10 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-bold rounded-lg bg-[#16A34A] border-[1.5px] border-[#15803D] text-white hover:bg-[#15803D] transition-colors"
              >
                <TrendingUp className="w-4 h-4 shrink-0 text-white" />
                <span className="truncate">
                  {locale.adCard.priceLogged} - {loggedPrice} {nativeCurrency}
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="ad-card-price-track-btn"
                onClick={() => setEditingPrice(true)}
                className="w-full h-10 inline-flex items-center justify-center gap-2 px-3 text-xs font-bold rounded-lg bg-[#DCFCE7] border-[1.5px] border-[#16A34A] text-[#15803D] hover:bg-[#BBF7D0] transition-colors"
              >
                <TrendingUp className="w-4 h-4 shrink-0 text-[#15803D]" />
                <span>
                  {locale.adCard.trackPrice}
                </span>
              </button>
            )}
          </div>
        )}

        {onMarkIrrelevant && (
          <button
            type="button"
            data-testid="ad-mark-irrelevant-btn"
            onClick={() => onMarkIrrelevant(ad)}
            className="w-full py-1.5 text-[11px] font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
          >
            {tr('adCard.notRelevant')}
          </button>
        )}
      </div>
    </article>
  );
};
