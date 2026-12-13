import { normalizeArabicSearchText } from './adSearchAndError';
import type { AlertDoc, RealAdDoc } from '../types';

export const COMPETITOR_FOLLOW_CREDIT_COST = 0.2;
export const MAX_COMPETITORS_LIMIT = 20;
export const WHATSAPP_ALERTS_ACCOUNT_PLATFORM = 'WhatsAppAlerts:Phone';

export function roundCompetitorCredits(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100) / 100;
}

export function formatCompetitorCredit(value: number): string {
  const rounded = roundCompetitorCredits(value);
  // Show at least 1 decimal digit cleanly (e.g. 10.0, 9.8, 9.6, 0.2, 0.1) or 2 if non-zero hundredths
  const twoDec = Math.round(rounded * 100);
  if (twoDec % 10 !== 0) {
    return rounded.toFixed(2);
  }
  return rounded.toFixed(1);
}

/**
 * Strips diacritics/harakat, hamzas, punctuation, and extra spaces so partial matching works for any Arabic/Latin page name.
 */
export function normalizeCompetitorName(raw: string): string {
  return normalizeArabicSearchText(raw)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface CompetitorSearchPage {
  pageKey: string;
  pageName: string;
  normalizedName: string;
  adCount: number;
  countries: string[];
  platforms: string[];
  latestDaysRunning: number;
  sampleAdText: string;
}

export interface CompetitorSearchResult {
  query: string;
  normalizedQuery: string;
  found: boolean;
  matches: CompetitorSearchPage[];
  suggestions: CompetitorSearchPage[];
  totalPagesScanned: number;
}

export function aggregateAdvertiserPagesFromAds(
  ads: RealAdDoc[],
  countryFilter: string = 'ALL'
): CompetitorSearchPage[] {
  const upperCountry = String(countryFilter || 'ALL').trim().toUpperCase();
  const filterByCountry = upperCountry && upperCountry !== 'ALL';

  const map = new Map<
    string,
    {
      pageKey: string;
      nameCounts: Map<string, number>;
      normalizedName: string;
      adCount: number;
      countries: Set<string>;
      platforms: Set<string>;
      latestDaysRunning: number;
      sampleAdText: string;
    }
  >();

  for (const ad of Array.isArray(ads) ? ads : []) {
    if (!ad) continue;
    const rawName = String(ad.advertiser_name || '').trim();
    if (!rawName || rawName === 'Meta Advertiser') continue;
    const adCountry = String(ad.country || '').trim().toUpperCase();
    if (filterByCountry && adCountry !== upperCountry) continue;

    const norm = normalizeCompetitorName(rawName);
    if (!norm) continue;

    let acc = map.get(norm);
    if (!acc) {
      acc = {
        pageKey: norm,
        nameCounts: new Map(),
        normalizedName: norm,
        adCount: 0,
        countries: new Set(),
        platforms: new Set(),
        latestDaysRunning: Number(ad.days_running) || 1,
        sampleAdText: String(ad.ad_text || '').trim().slice(0, 140),
      };
      map.set(norm, acc);
    }

    acc.adCount += 1;
    acc.nameCounts.set(rawName, (acc.nameCounts.get(rawName) || 0) + 1);
    if (adCountry) acc.countries.add(adCountry);
    if (ad.platform) acc.platforms.add(ad.platform);
    const days = Number(ad.days_running) || 1;
    if (days < acc.latestDaysRunning) {
      acc.latestDaysRunning = days;
    }
    if (!acc.sampleAdText && ad.ad_text) {
      acc.sampleAdText = String(ad.ad_text).trim().slice(0, 140);
    }
  }

  const pages: CompetitorSearchPage[] = [];
  for (const acc of map.values()) {
    let bestName = acc.normalizedName;
    let bestCount = -1;
    for (const [candidate, count] of acc.nameCounts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestName = candidate;
      }
    }
    pages.push({
      pageKey: acc.pageKey,
      pageName: bestName,
      normalizedName: acc.normalizedName,
      adCount: acc.adCount,
      countries: Array.from(acc.countries),
      platforms: Array.from(acc.platforms),
      latestDaysRunning: acc.latestDaysRunning,
      sampleAdText: acc.sampleAdText,
    });
  }

  return pages.sort((a, b) => b.adCount - a.adCount || a.pageName.localeCompare(b.pageName, 'ar'));
}

function getBigrams(str: string): Set<string> {
  const clean = str.replace(/\s+/g, '');
  const set = new Set<string>();
  if (clean.length < 2) {
    if (clean) set.add(clean);
    return set;
  }
  for (let i = 0; i < clean.length - 1; i += 1) {
    set.add(clean.slice(i, i + 2));
  }
  return set;
}

function computePageSimilarityScore(normalizedQuery: string, normalizedPage: string): number {
  if (!normalizedQuery || !normalizedPage) return 0;
  const qTokens = normalizedQuery.split(' ').filter((t) => t.length >= 2);
  const pTokens = normalizedPage.split(' ').filter((t) => t.length >= 2);

  let tokenScore = 0;
  if (qTokens.length > 0 && pTokens.length > 0) {
    let matched = 0;
    for (const qt of qTokens) {
      if (pTokens.some((pt) => pt.includes(qt) || qt.includes(pt) || pt.slice(0, 3) === qt.slice(0, 3))) {
        matched += 1;
      }
    }
    tokenScore = matched / Math.max(qTokens.length, 1);
  }

  const qBi = getBigrams(normalizedQuery);
  const pBi = getBigrams(normalizedPage);
  let overlap = 0;
  for (const bg of qBi) {
    if (pBi.has(bg)) overlap += 1;
  }
  const diceScore = qBi.size + pBi.size > 0 ? (2 * overlap) / (qBi.size + pBi.size) : 0;

  return Math.max(tokenScore * 0.75 + diceScore * 0.25, diceScore);
}

/**
 * Dynamic, non-hardcoded partial & normalized search across real advertiser pages from the search dataset.
 */
export function searchCompetitorPages(
  ads: RealAdDoc[],
  rawQuery: string,
  countryFilter: string = 'ALL'
): CompetitorSearchResult {
  const query = String(rawQuery || '').trim();
  const normalizedQuery = normalizeCompetitorName(query);
  const pages = aggregateAdvertiserPagesFromAds(ads, countryFilter);

  if (!normalizedQuery) {
    return {
      query,
      normalizedQuery: '',
      found: pages.length > 0,
      matches: pages.slice(0, 12),
      suggestions: [],
      totalPagesScanned: pages.length,
    };
  }

  const queryTokens = normalizedQuery.split(' ').filter((t) => t.length >= 1);

  const scoredMatches: Array<{ page: CompetitorSearchPage; rankScore: number }> = [];
  for (const page of pages) {
    const normPage = page.normalizedName;
    if (normPage === normalizedQuery) {
      scoredMatches.push({ page, rankScore: 100 });
      continue;
    }
    if (normPage.startsWith(normalizedQuery)) {
      scoredMatches.push({ page, rankScore: 80 });
      continue;
    }
    if (normPage.includes(normalizedQuery)) {
      scoredMatches.push({ page, rankScore: 60 });
      continue;
    }
    if (queryTokens.length > 1 && queryTokens.every((tok) => normPage.includes(tok))) {
      scoredMatches.push({ page, rankScore: 40 });
      continue;
    }
  }

  scoredMatches.sort(
    (a, b) =>
      b.rankScore - a.rankScore ||
      b.page.adCount - a.page.adCount ||
      a.page.pageName.localeCompare(b.page.pageName, 'ar')
  );

  if (scoredMatches.length > 0) {
    return {
      query,
      normalizedQuery,
      found: true,
      matches: scoredMatches.map((m) => m.page),
      suggestions: [],
      totalPagesScanned: pages.length,
    };
  }

  // Not found -> compute dynamic close suggestions strictly from real DB pages (never hardcoded)
  const nearSuggestions = pages
    .map((page) => ({
      page,
      sim: computePageSimilarityScore(normalizedQuery, page.normalizedName),
    }))
    .filter((entry) => entry.sim >= 0.15)
    .sort((a, b) => b.sim - a.sim || b.page.adCount - a.page.adCount)
    .slice(0, 5)
    .map((entry) => entry.page);

  const fallbackSuggestions =
    nearSuggestions.length > 0 ? nearSuggestions : pages.slice(0, 4);

  return {
    query,
    normalizedQuery,
    found: false,
    matches: [],
    suggestions: fallbackSuggestions,
    totalPagesScanned: pages.length,
  };
}

/**
 * Resolves real ad count for a tracked competitor directly from the search/DB ads dataset.
 * Never invents fake numbers or overwrites real matches with 0 when search data has ads.
 */
export function countRealAdsForTrackedCompetitor(
  ads: RealAdDoc[],
  competitorName: string,
  country?: string
): { count: number; matchingAds: RealAdDoc[] } {
  const normTarget = normalizeCompetitorName(competitorName);
  if (!normTarget) return { count: 0, matchingAds: [] };

  const upperCountry = String(country || 'ALL').trim().toUpperCase();
  const hasCountryFilter = upperCountry && upperCountry !== 'ALL';

  const matchesByCountry: RealAdDoc[] = [];
  const matchesAnyCountry: RealAdDoc[] = [];

  for (const ad of Array.isArray(ads) ? ads : []) {
    if (!ad) continue;
    const normAdv = normalizeCompetitorName(ad.advertiser_name || '');
    if (!normAdv) continue;
    const isMatch = normAdv === normTarget || normAdv.includes(normTarget) || normTarget.includes(normAdv);
    if (!isMatch) continue;

    matchesAnyCountry.push(ad);
    if (!hasCountryFilter || String(ad.country || '').trim().toUpperCase() === upperCountry) {
      matchesByCountry.push(ad);
    }
  }

  const chosen =
    hasCountryFilter && matchesByCountry.length > 0 ? matchesByCountry : matchesAnyCountry;
  return { count: chosen.length, matchingAds: chosen };
}

export function isCompetitorAlreadyTracked(
  alerts: Pick<AlertDoc, 'competitor_name'>[],
  candidateName: string
): boolean {
  const normCandidate = normalizeCompetitorName(candidateName);
  if (!normCandidate) return false;
  return alerts.some((a) => normalizeCompetitorName(a.competitor_name) === normCandidate);
}

export function buildFollowSuccessMessage(params: {
  isAdminOrUnlimited: boolean;
  remainingCredits: number;
}): string {
  if (params.isAdminOrUnlimited) {
    return `أنت ADMIN - هذه العملية مجانية لك - لو كنت مستخدم عادي كانت هتكلف ${COMPETITOR_FOLLOW_CREDIT_COST} كريديت`;
  }
  return `تمت الإضافة - اتخصم ${COMPETITOR_FOLLOW_CREDIT_COST} - رصيدك الحالي: ${formatCompetitorCredit(params.remainingCredits)}`;
}

export function buildInsufficientFollowCreditMessage(currentBalance: number): string {
  return `رصيدك مش كفاية، اشحن عشان تضيف منافس - محتاج ${COMPETITOR_FOLLOW_CREDIT_COST} ورصيدك ${formatCompetitorCredit(currentBalance)}`;
}

export function validateWhatsAppAlertPhone(rawPhone: string): {
  valid: boolean;
  cleaned: string;
  errorAr?: string;
} {
  const trimmed = String(rawPhone || '').trim();
  const cleaned = trimmed.replace(/[\s\-()]/g, '');
  if (!cleaned) {
    return { valid: false, cleaned: '', errorAr: 'أدخل رقم واتساب صحيح أولاً' };
  }
  const digitsOnly = cleaned.replace(/^\+/, '');
  if (!/^\d{8,15}$/.test(digitsOnly)) {
    return {
      valid: false,
      cleaned,
      errorAr: 'رقم الواتساب يجب أن يحتوي على 8 إلى 15 رقماً (مثال: +201012345678)',
    };
  }
  return { valid: true, cleaned: cleaned.startsWith('+') ? cleaned : digitsOnly };
}
