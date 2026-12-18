import {
  appendCreditLog,
  checkCredits,
  getUpstashConfig,
  roundCredits,
  type CreditLogEntry,
  type PlanTier,
  type UpstashConfig,
} from '../../lib/upstash';
import { mergeAndDedupeAds } from '../utils/adSearchAndError';
import {
  TREND_ALL_COUNTRIES_CODE,
  TREND_PREDICTOR_CREDIT_COST,
  calculateRealTrendForecast,
  getTrendCountryOption,
  type RealTrendCalculationResult,
} from '../utils/trendPredictor';
import type { RealAdDoc } from '../types';

export interface RunTrendForecastParams {
  uid: string;
  email: string;
  userId?: string;
  plan: PlanTier;
  aiUnlimited: boolean;
  isAdmin: boolean;
  fallbackCredits?: number;
  country: string;
  clientAds?: RealAdDoc[];
  firestoreAds?: RealAdDoc[];
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
  onSupabaseDeduct?: (amount: number) => Promise<void>;
}

export type RunTrendForecastResponse =
  | {
      ok: true;
      status: 200;
      result: RealTrendCalculationResult;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      creditLogEntry: CreditLogEntry | null;
    }
  | {
      ok: false;
      status: 400 | 402 | 403 | 502;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    };

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string | number;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: unknown;
}

function readFsString(field?: FirestoreValue): string {
  return typeof field?.stringValue === 'string' ? field.stringValue : '';
}

function readFsNumber(field?: FirestoreValue): number | null {
  if (typeof field?.doubleValue === 'number' && Number.isFinite(field.doubleValue)) {
    return field.doubleValue;
  }
  if (field?.integerValue !== undefined) {
    const n = Number(field.integerValue);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export async function fetchFirestoreAdsWithToken(params: {
  projectId: string;
  databaseId: string;
  bearerToken: string;
  uid: string;
  country?: string;
  limit?: number;
  fetchImpl?: typeof fetch;
}): Promise<RealAdDoc[]> {
  const { projectId, databaseId, bearerToken, uid, country, limit = 500, fetchImpl = fetch } = params;
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!projectId || !bearerToken || !cleanUid) return [];

  const cleanCountry = String(country || TREND_ALL_COUNTRIES_CODE).trim().toUpperCase();
  const isAll = !cleanCountry || cleanCountry === TREND_ALL_COUNTRIES_CODE;

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: 'ads' }],
    where: {
      fieldFilter: {
        field: { fieldPath: 'userId' },
        op: 'EQUAL',
        value: { stringValue: cleanUid },
      },
    },
    limit: Math.max(1, Math.min(500, limit)),
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetchImpl(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId || '(default)')}/documents:runQuery`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bearerToken}`,
        },
        body: JSON.stringify({ structuredQuery }),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);

    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      document?: {
        name?: string;
        fields?: Record<string, FirestoreValue>;
      };
    }>;
    if (!Array.isArray(rows)) return [];

    const parsed: RealAdDoc[] = [];
    for (const row of rows) {
      const doc = row?.document;
      const f = doc?.fields;
      if (!doc || !f) continue;

      const id = doc.name?.split('/').pop() || `fs_${parsed.length}`;
      const rawPlatform = readFsString(f.platform);
      const platform: RealAdDoc['platform'] =
        rawPlatform === 'Instagram' || rawPlatform === 'TikTok' ? rawPlatform : 'Facebook';
      const rawMediaType = readFsString(f.media_type);
      const media_type: RealAdDoc['media_type'] = rawMediaType === 'video' ? 'video' : 'image';
      const rawVideoType = readFsString(f.video_type);
      const video_type: RealAdDoc['video_type'] =
        rawVideoType === 'UGC' ||
        rawVideoType === 'Animation' ||
        rawVideoType === 'Review' ||
        rawVideoType === 'Unboxing' ||
        rawVideoType === 'Static'
          ? rawVideoType
          : 'Static';

      const adCountry = readFsString(f.country).toUpperCase() || 'EG';
      if (!isAll && adCountry !== cleanCountry) continue;
      const docUserId = readFsString(f.userId) || readFsString(f.ownerId) || readFsString(f.fetched_by);
      if (docUserId && docUserId !== cleanUid) continue;

      parsed.push({
        id,
        advertiser_name: readFsString(f.advertiser_name) || 'Meta Advertiser',
        ad_text: readFsString(f.ad_text) || '',
        media_url: readFsString(f.media_url) || null,
        media_type,
        country: adCountry,
        platform,
        start_date: readFsString(f.start_date) || new Date().toISOString().slice(0, 10),
        days_running: readFsNumber(f.days_running) ?? 1,
        ad_library_url: readFsString(f.ad_library_url) || 'https://www.facebook.com/ads/library/',
        price: readFsNumber(f.price),
        previous_price: readFsNumber(f.previous_price),
        currency: readFsString(f.currency) || 'USD',
        cod_detected: Boolean(f.cod_detected?.booleanValue),
        category: readFsString(f.category) || 'E-Commerce',
        dialect: readFsString(f.dialect) || 'egyptian',
        video_type,
        is_top10: Boolean(f.is_top10?.booleanValue),
        top10_region: readFsString(f.top10_region),
        source: 'apify',
        userId: cleanUid,
        ownerId: cleanUid,
        fetched_by: cleanUid,
      });
    }

    return parsed;
  } catch {
    return [];
  }
}

export function sanitizeIncomingClientAds(raw: unknown, actorUid?: string): RealAdDoc[] {
  if (!Array.isArray(raw)) return [];
  const cleanUid = typeof actorUid === 'string' ? actorUid.trim() : '';
  const valid: RealAdDoc[] = [];

  for (const item of raw.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (cleanUid) {
      const claimedUserId = typeof obj.userId === 'string' ? obj.userId.trim() : '';
      const claimedOwnerId = typeof obj.ownerId === 'string' ? obj.ownerId.trim() : '';
      const claimedFetchedBy = typeof obj.fetched_by === 'string' ? obj.fetched_by.trim() : '';
      if (
        (claimedUserId && claimedUserId !== cleanUid) ||
        (claimedOwnerId && claimedOwnerId !== cleanUid) ||
        (claimedFetchedBy && claimedFetchedBy !== cleanUid)
      ) {
        continue;
      }
    }

    const adText = typeof obj.ad_text === 'string' ? obj.ad_text : '';
    const country = typeof obj.country === 'string' ? obj.country.trim().toUpperCase() : '';
    if (!country || country.length !== 2) continue;

    const rawPlatform = typeof obj.platform === 'string' ? obj.platform : 'Facebook';
    const platform: RealAdDoc['platform'] =
      rawPlatform === 'Instagram' || rawPlatform === 'TikTok' ? rawPlatform : 'Facebook';

    const ownerUid = cleanUid || (typeof obj.fetched_by === 'string' ? obj.fetched_by : '');

    valid.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `client_${valid.length}`,
      advertiser_name:
        typeof obj.advertiser_name === 'string' && obj.advertiser_name.trim()
          ? obj.advertiser_name.trim()
          : 'Meta Advertiser',
      ad_text: adText.slice(0, 5000),
      media_url: typeof obj.media_url === 'string' ? obj.media_url : null,
      media_type: obj.media_type === 'video' ? 'video' : 'image',
      country,
      platform,
      start_date: typeof obj.start_date === 'string' ? obj.start_date : '',
      days_running:
        typeof obj.days_running === 'number' && Number.isFinite(obj.days_running)
          ? obj.days_running
          : 1,
      ad_library_url: typeof obj.ad_library_url === 'string' ? obj.ad_library_url : '',
      price: typeof obj.price === 'number' && Number.isFinite(obj.price) ? obj.price : null,
      previous_price:
        typeof obj.previous_price === 'number' && Number.isFinite(obj.previous_price)
          ? obj.previous_price
          : null,
      currency: typeof obj.currency === 'string' && obj.currency ? obj.currency : 'USD',
      cod_detected: Boolean(obj.cod_detected),
      category: typeof obj.category === 'string' && obj.category ? obj.category : 'E-Commerce',
      dialect: typeof obj.dialect === 'string' ? obj.dialect : 'egyptian',
      video_type:
        obj.video_type === 'UGC' ||
        obj.video_type === 'Animation' ||
        obj.video_type === 'Review' ||
        obj.video_type === 'Unboxing'
          ? obj.video_type
          : 'Static',
      is_top10: Boolean(obj.is_top10),
      top10_region: typeof obj.top10_region === 'string' ? obj.top10_region : '',
      source: 'apify',
      userId: ownerUid,
      ownerId: ownerUid,
      fetched_by: ownerUid,
    });
  }

  return valid;
}

export async function runRealTrendForecast(
  params: RunTrendForecastParams
): Promise<RunTrendForecastResponse> {
  const countryOption = getTrendCountryOption(params.country);
  const upstashCfg = params.upstashConfig !== undefined ? params.upstashConfig : getUpstashConfig();
  const fetchImpl = params.fetchImpl || fetch;

  // Combine Firestore DB ads + live client session ads, deduplicated
  const combinedAds = mergeAndDedupeAds(
    params.firestoreAds || [],
    params.clientAds || []
  );

  // Compute deterministic trend analysis on real DB ads
  const forecast = calculateRealTrendForecast(combinedAds, countryOption.code);

  // If insufficient data in the chosen country -> return friendly message with 0 credits deducted
  if (forecast.status === 'insufficient_data') {
    const balanceSnapshot = await checkCredits({
      userId: params.userId,
      plan: params.plan,
      aiUnlimited: params.aiUnlimited,
      isAdmin: params.isAdmin,
      fallbackCredits: params.fallbackCredits,
      requiredCredits: TREND_PREDICTOR_CREDIT_COST,
      deduct: false,
      config: upstashCfg,
      fetchImpl,
    }).catch(() => null);

    return {
      ok: true,
      status: 200,
      result: forecast,
      creditsDeducted: 0,
      remainingCredits: balanceSnapshot?.remainingCredits ?? roundCredits(params.fallbackCredits ?? 0),
      unlimited: Boolean(params.isAdmin || params.aiUnlimited || balanceSnapshot?.unlimited),
      creditLogEntry: null,
    };
  }

  // Data IS sufficient -> check user's credit balance before deducting 2 credits
  const preCheck = await checkCredits({
    userId: params.userId,
    plan: params.plan,
    aiUnlimited: params.aiUnlimited,
    isAdmin: params.isAdmin,
    fallbackCredits: params.fallbackCredits,
    amount: TREND_PREDICTOR_CREDIT_COST,
    requiredCredits: TREND_PREDICTOR_CREDIT_COST,
    allowPartialOnExhaust: false,
    deduct: false,
    config: upstashCfg,
    fetchImpl,
  });

  if (!preCheck.allowed) {
    return {
      ok: false,
      status: 402,
      error: `رصيدك الحالي (${preCheck.remainingCredits}) غير كافٍ لتوقع التريند (${TREND_PREDICTOR_CREDIT_COST} كريديت مطلوبة). جدد باقتك عبر واتساب`,
      creditsDeducted: 0,
      remainingCredits: preCheck.remainingCredits,
    };
  }

  let creditsDeducted = 0;
  let remainingCredits = preCheck.remainingCredits;
  const unlimited = Boolean(params.isAdmin || params.aiUnlimited || preCheck.unlimited);
  let creditLogEntry: CreditLogEntry | null = null;

  if (!unlimited) {
    const deductRes = await checkCredits({
      userId: params.userId,
      plan: params.plan,
      aiUnlimited: params.aiUnlimited,
      isAdmin: params.isAdmin,
      fallbackCredits: params.fallbackCredits,
      amount: TREND_PREDICTOR_CREDIT_COST,
      requiredCredits: TREND_PREDICTOR_CREDIT_COST,
      allowPartialOnExhaust: false,
      deduct: true,
      config: upstashCfg,
      fetchImpl,
    });

    if (!deductRes.allowed) {
      return {
        ok: false,
        status: 402,
        error: `رصيدك الحالي (${deductRes.remainingCredits}) غير كافٍ لتوقع التريند (${TREND_PREDICTOR_CREDIT_COST} كريديت مطلوبة). جدد باقتك عبر واتساب`,
        creditsDeducted: 0,
        remainingCredits: deductRes.remainingCredits,
      };
    }

    creditsDeducted = deductRes.deductedAmount;
    remainingCredits = deductRes.remainingCredits;

    if (params.onSupabaseDeduct) {
      await params.onSupabaseDeduct(creditsDeducted).catch(() => {});
    }

    const ownerKey = (params.userId || params.uid).trim().toUpperCase();
    creditLogEntry = {
      id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'ai',
      message: `توقع التريند - ${forecast.countryNameAr} (${forecast.totalAdsAnalyzed} إعلان) - خصم ${creditsDeducted} كريديت`,
      creditsDeducted,
      remainingCredits,
      countries: [forecast.countryCode],
      totalAds: forecast.totalAdsAnalyzed,
      createdAt: new Date().toISOString(),
    };

    await appendCreditLog({
      userId: ownerKey,
      entry: creditLogEntry,
      config: upstashCfg,
      fetchImpl,
    }).catch(() => {});
  }

  return {
    ok: true,
    status: 200,
    result: forecast,
    creditsDeducted,
    remainingCredits,
    unlimited,
    creditLogEntry,
  };
}
