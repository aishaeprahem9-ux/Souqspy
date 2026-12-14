import {
  FIXED_USD_PLAN_PRICES,
  FX_SAFETY_MARGIN_EGP,
  computeDynamicEgpPrices,
  type FxRateSnapshot,
} from '../utils/fxPricing';
import { getCache, setCache } from '../../lib/upstash';

const FX_CACHE_KEY = 'souqspy:fx_rate:usd_egp:v1';
const FX_API_URLS = [
  'https://open.er-api.com/v6/latest/USD',
  'https://api.exchangerate-api.com/v4/latest/USD',
] as const;

let lastSnapshot: FxRateSnapshot | null = null;
let midnightTimerStarted = false;

function buildSnapshot(
  rawApiRate: number,
  sourceUrl: string,
  opts?: { stale?: boolean; alertMessageAr?: string | null; updatedAt?: string }
): FxRateSnapshot {
  const { effectiveRate, pricesEgp } = computeDynamicEgpPrices(rawApiRate);
  return {
    rawApiRate: Math.round(rawApiRate * 100) / 100,
    effectiveRate,
    marginEgp: FX_SAFETY_MARGIN_EGP,
    pricesEgp,
    pricesUsd: FIXED_USD_PLAN_PRICES,
    sourceUrl,
    updatedAt: opts?.updatedAt || new Date().toISOString(),
    stale: Boolean(opts?.stale),
    alertMessageAr: opts?.alertMessageAr ?? null,
  };
}

export async function refreshUsdToEgpRate(fetchImpl: typeof fetch = fetch): Promise<FxRateSnapshot> {
  for (const url of FX_API_URLS) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetchImpl(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) continue;
      const data = (await res.json()) as { rates?: Record<string, unknown> };
      const rawEgp = Number(data?.rates?.EGP);
      if (Number.isFinite(rawEgp) && rawEgp > 10 && rawEgp < 500) {
        const fresh = buildSnapshot(rawEgp, url, { stale: false, alertMessageAr: null });
        lastSnapshot = fresh;
        await setCache(FX_CACHE_KEY, fresh, 7 * 24 * 3600).catch(() => {});
        return fresh;
      }
    } catch {
      continue;
    }
  }

  // Fallback to last persisted rate without crashing the site
  if (!lastSnapshot) {
    const cached = await getCache<FxRateSnapshot>(FX_CACHE_KEY, { maxAgeMs: 30 * 24 * 3600 * 1000 }).catch(() => null);
    if (cached?.data && cached.data.rawApiRate > 0) {
      lastSnapshot = cached.data;
    }
  }

  if (lastSnapshot) {
    const staleSnapshot: FxRateSnapshot = {
      ...lastSnapshot,
      stale: true,
      alertMessageAr: 'تعذر تحديث سعر الدولار، تم استخدام آخر سعر',
    };
    lastSnapshot = staleSnapshot;
    return staleSnapshot;
  }

  // First-boot emergency fallback only if no cached rate has ever been stored
  const emergency = buildSnapshot(49, 'fallback-initial', {
    stale: true,
    alertMessageAr: 'تعذر تحديث سعر الدولار، تم استخدام آخر سعر',
  });
  lastSnapshot = emergency;
  return emergency;
}

export async function getCurrentUsdToEgpRate(): Promise<FxRateSnapshot> {
  if (lastSnapshot) {
    const ageMs = Date.now() - Date.parse(lastSnapshot.updatedAt);
    if (Number.isFinite(ageMs) && ageMs < 24 * 3600 * 1000 && !lastSnapshot.stale) {
      return lastSnapshot;
    }
  }
  const cached = await getCache<FxRateSnapshot>(FX_CACHE_KEY, { maxAgeMs: 24 * 3600 * 1000 }).catch(() => null);
  if (cached?.data && cached.data.rawApiRate > 0) {
    lastSnapshot = cached.data;
    return cached.data;
  }
  return refreshUsdToEgpRate();
}

export function startDailyMidnightFxRefresh(): void {
  if (midnightTimerStarted) return;
  midnightTimerStarted = true;

  // Warm up on server boot without blocking startup
  void refreshUsdToEgpRate().catch(() => {});

  const scheduleNextMidnight = () => {
    const now = new Date();
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 5, 0);
    const delayMs = Math.max(60_000, nextMidnight.getTime() - now.getTime());
    setTimeout(() => {
      void refreshUsdToEgpRate().finally(scheduleNextMidnight);
    }, delayMs).unref?.();
  };

  scheduleNextMidnight();
}
