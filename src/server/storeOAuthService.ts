import crypto from 'node:crypto';
import type { MyStoreSnapshot, StorePlatformId, SyncedStoreProduct } from '../utils/storeComparison';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 500;
const STORE_CALLBACK_PATH = '/auth/callback/stores';
export const STORE_STATE_COOKIE_NAME = 'souqspy_store_oauth_nonce';

interface PendingStoreOAuthState {
  uid: string;
  platform: 'shopify' | 'salla' | 'zid';
  shopDomain?: string;
  nonceHash: string;
  expiresAt: number;
}

interface StoredStoreCredentials {
  storeId: string;
  uid: string;
  platform: StorePlatformId;
  storeName: string;
  domain: string;
  logoUrl: string | null;
  currency: string;
  country: string;
  // Server-only secrets — NEVER serialized to client or Firestore
  accessToken?: string;
  consumerKey?: string;
  consumerSecret?: string;
  lastSnapshot: MyStoreSnapshot | null;
  connectedAt: string;
}

const g = globalThis as typeof globalThis & {
  __souqSpyStoreOAuthStates?: Map<string, PendingStoreOAuthState>;
  __souqSpyConnectedStores?: Map<string, StoredStoreCredentials>; // key = `${uid}` (one primary store per owner for now)
};

const pendingStates = (g.__souqSpyStoreOAuthStates ??= new Map());
const connectedStores = (g.__souqSpyConnectedStores ??= new Map());

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function getAppBaseUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getStoreOAuthRedirectUri(): string {
  return `${getAppBaseUrl()}${STORE_CALLBACK_PATH}`;
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export function getStoreOAuthProviderStatus(): Record<
  'shopify' | 'salla' | 'zid' | 'woocommerce',
  { configured: boolean; missingEnv: string[] }
> {
  const shopifyMissing: string[] = [];
  if (!process.env['SHOPIFY_CLIENT_ID']?.trim()) shopifyMissing.push('SHOPIFY_CLIENT_ID');
  if (!process.env['SHOPIFY_CLIENT_SECRET']?.trim()) shopifyMissing.push('SHOPIFY_CLIENT_SECRET');

  const sallaMissing: string[] = [];
  if (!process.env['SALLA_CLIENT_ID']?.trim()) sallaMissing.push('SALLA_CLIENT_ID');
  if (!process.env['SALLA_CLIENT_SECRET']?.trim()) sallaMissing.push('SALLA_CLIENT_SECRET');

  const zidMissing: string[] = [];
  if (!process.env['ZID_CLIENT_ID']?.trim()) zidMissing.push('ZID_CLIENT_ID');
  if (!process.env['ZID_CLIENT_SECRET']?.trim()) zidMissing.push('ZID_CLIENT_SECRET');

  return {
    shopify: { configured: shopifyMissing.length === 0, missingEnv: shopifyMissing },
    salla: { configured: sallaMissing.length === 0, missingEnv: sallaMissing },
    zid: { configured: zidMissing.length === 0, missingEnv: zidMissing },
    woocommerce: { configured: true, missingEnv: [] },
  };
}

export function normalizeShopifyDomain(raw: string): string | null {
  const trimmed = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  if (!trimmed) return null;
  if (/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(trimmed)) return trimmed;
  if (/^[a-z0-9][a-z0-9-]*$/.test(trimmed)) return `${trimmed}.myshopify.com`;
  return null;
}

export function normalizeStoreUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname || !u.hostname.includes('.')) return null;
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

export function createStoreOAuthAuthUrl(params: {
  uid: string;
  platform: 'shopify' | 'salla' | 'zid';
  shop?: string;
}):
  | { ok: true; url: string; state: string; nonce: string }
  | { ok: false; status: number; error: string } {
  const providers = getStoreOAuthProviderStatus();
  if (!providers[params.platform].configured) {
    return {
      ok: false,
      status: 400,
      error: `بيانات OAuth غير مضافة بعد لمنصة ${params.platform.toUpperCase()} (${providers[params.platform].missingEnv.join(', ')}). أضفها في Settings > Secrets أولاً.`,
    };
  }

  let shopDomain: string | undefined;
  if (params.platform === 'shopify') {
    const normalized = normalizeShopifyDomain(params.shop || '');
    if (!normalized) {
      return {
        ok: false,
        status: 400,
        error: 'أدخل رابط متجر Shopify صحيح مثل my-store.myshopify.com',
      };
    }
    shopDomain = normalized;
  }

  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    uid: params.uid,
    platform: params.platform,
    shopDomain,
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });

  const redirectUri = getStoreOAuthRedirectUri();

  if (params.platform === 'shopify' && shopDomain) {
    const clientId = process.env['SHOPIFY_CLIENT_ID']!.trim();
    const qs = new URLSearchParams({
      client_id: clientId,
      scope: 'read_products,read_orders',
      redirect_uri: redirectUri,
      state,
    });
    return {
      ok: true,
      url: `https://${shopDomain}/admin/oauth/authorize?${qs.toString()}`,
      state,
      nonce,
    };
  }

  if (params.platform === 'salla') {
    const clientId = process.env['SALLA_CLIENT_ID']!.trim();
    const qs = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      scope: 'offline_access',
      redirect_uri: redirectUri,
      state,
    });
    return {
      ok: true,
      url: `https://accounts.salla.sa/oauth2/auth?${qs.toString()}`,
      state,
      nonce,
    };
  }

  const clientId = process.env['ZID_CLIENT_ID']!.trim();
  const qs = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    state,
  });
  return {
    ok: true,
    url: `https://oauth.zid.sa/oauth/authorize?${qs.toString()}`,
    state,
    nonce,
  };
}

export function consumeStoreOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): PendingStoreOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;

  const expected = Buffer.from(entry.nonceHash, 'utf8');
  const actual = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }
  return entry;
}

export function renderStoreOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_STORE_SUCCESS' }
    : { type: 'OAUTH_STORE_ERROR', error: errorMessage || 'Store connection failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const text = success
    ? 'تم ربط متجرك بنجاح. سيتم إغلاق هذه النافذة تلقائياً.'
    : 'فشل ربط المتجر. يمكنك إغلاق النافذة والمحاولة مرة أخرى.';

  return `<!doctype html>
<html dir="rtl" lang="ar">
  <head><meta charset="utf-8" /><title>ربط المتجر — سوق سباي</title></head>
  <body style="font-family:sans-serif;text-align:center;padding:40px;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/dashboard?tab=multi-store';
        }
      })();
    </script>
    <p>${text}</p>
  </body>
</html>`;
}

export async function exchangeStoreOAuthCode(params: {
  stateEntry: PendingStoreOAuthState;
  code: string;
}): Promise<{ ok: true; snapshot: MyStoreSnapshot } | { ok: false; error: string }> {
  const { stateEntry, code } = params;
  const redirectUri = getStoreOAuthRedirectUri();

  try {
    if (stateEntry.platform === 'shopify' && stateEntry.shopDomain) {
      const tokenRes = await fetch(`https://${stateEntry.shopDomain}/admin/oauth/access_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: process.env['SHOPIFY_CLIENT_ID']!.trim(),
          client_secret: process.env['SHOPIFY_CLIENT_SECRET']!.trim(),
          code,
        }),
      });
      if (!tokenRes.ok) {
        return { ok: false, error: `Shopify token exchange failed (${tokenRes.status})` };
      }
      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) return { ok: false, error: 'Missing Shopify access token' };

      const creds: StoredStoreCredentials = {
        storeId: `shopify_${sha256Hex(stateEntry.shopDomain).slice(0, 12)}`,
        uid: stateEntry.uid,
        platform: 'shopify',
        storeName: stateEntry.shopDomain,
        domain: stateEntry.shopDomain,
        logoUrl: null,
        currency: 'USD',
        country: 'SA',
        accessToken: tokenJson.access_token,
        lastSnapshot: null,
        connectedAt: new Date().toISOString(),
      };
      connectedStores.set(stateEntry.uid, creds);
      return syncStoredStoreForOwner(stateEntry.uid);
    }

    if (stateEntry.platform === 'salla') {
      const form = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env['SALLA_CLIENT_ID']!.trim(),
        client_secret: process.env['SALLA_CLIENT_SECRET']!.trim(),
        code,
        redirect_uri: redirectUri,
      });
      const tokenRes = await fetch('https://accounts.salla.sa/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      if (!tokenRes.ok) {
        return { ok: false, error: `Salla token exchange failed (${tokenRes.status})` };
      }
      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) return { ok: false, error: 'Missing Salla access token' };

      const creds: StoredStoreCredentials = {
        storeId: `salla_${sha256Hex(stateEntry.uid).slice(0, 12)}`,
        uid: stateEntry.uid,
        platform: 'salla',
        storeName: 'متجر سلة',
        domain: 'salla.sa',
        logoUrl: null,
        currency: 'SAR',
        country: 'SA',
        accessToken: tokenJson.access_token,
        lastSnapshot: null,
        connectedAt: new Date().toISOString(),
      };
      connectedStores.set(stateEntry.uid, creds);
      return syncStoredStoreForOwner(stateEntry.uid);
    }

    // Zid
    const zidRes = await fetch('https://oauth.zid.sa/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: process.env['ZID_CLIENT_ID']!.trim(),
        client_secret: process.env['ZID_CLIENT_SECRET']!.trim(),
        redirect_uri: redirectUri,
        code,
      }),
    });
    if (!zidRes.ok) {
      return { ok: false, error: `Zid token exchange failed (${zidRes.status})` };
    }
    const zidJson = (await zidRes.json()) as { access_token?: string };
    if (!zidJson.access_token) return { ok: false, error: 'Missing Zid access token' };

    const creds: StoredStoreCredentials = {
      storeId: `zid_${sha256Hex(stateEntry.uid).slice(0, 12)}`,
      uid: stateEntry.uid,
      platform: 'zid',
      storeName: 'متجر زد',
      domain: 'zid.store',
      logoUrl: null,
      currency: 'SAR',
      country: 'SA',
      accessToken: zidJson.access_token,
      lastSnapshot: null,
      connectedAt: new Date().toISOString(),
    };
    connectedStores.set(stateEntry.uid, creds);
    return syncStoredStoreForOwner(stateEntry.uid);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'OAuth exchange failed',
    };
  }
}

export async function connectWooCommerceStore(params: {
  uid: string;
  storeUrl: string;
  consumerKey: string;
  consumerSecret: string;
}): Promise<{ ok: true; snapshot: MyStoreSnapshot } | { ok: false; status: number; error: string }> {
  const normalizedUrl = normalizeStoreUrl(params.storeUrl);
  if (!normalizedUrl) {
    return { ok: false, status: 400, error: 'أدخل رابط متجر WooCommerce صحيح يبدأ بـ https://' };
  }
  const key = String(params.consumerKey || '').trim();
  const secret = String(params.consumerSecret || '').trim();
  if (!key || !secret) {
    return { ok: false, status: 400, error: 'أدخل Consumer Key و Consumer Secret' };
  }

  let hostname = normalizedUrl;
  try {
    hostname = new URL(normalizedUrl).hostname.replace(/^www\./i, '');
  } catch {
    // keep normalizedUrl
  }

  const creds: StoredStoreCredentials = {
    storeId: `woo_${sha256Hex(normalizedUrl).slice(0, 12)}`,
    uid: params.uid,
    platform: 'woocommerce',
    storeName: hostname,
    domain: normalizedUrl,
    logoUrl: null,
    currency: 'EGP',
    country: 'EG',
    consumerKey: key,
    consumerSecret: secret,
    lastSnapshot: null,
    connectedAt: new Date().toISOString(),
  };

  const syncRes = await performLiveStoreSync(creds);
  if (!syncRes.ok) {
    return { ok: false, status: 400, error: syncRes.error };
  }

  creds.lastSnapshot = syncRes.snapshot;
  creds.storeName = syncRes.snapshot.storeName;
  creds.currency = syncRes.snapshot.currency;
  connectedStores.set(params.uid, creds);
  return { ok: true, snapshot: syncRes.snapshot };
}

async function performLiveStoreSync(
  creds: StoredStoreCredentials
): Promise<{ ok: true; snapshot: MyStoreSnapshot } | { ok: false; error: string }> {
  const nowMs = Date.now();
  const sevenDaysAgoMs = nowMs - 7 * 86400000;
  const thirtyDaysAgoMs = nowMs - 30 * 86400000;
  const thirtyDaysAgoIso = new Date(thirtyDaysAgoMs).toISOString();

  try {
    if (creds.platform === 'woocommerce') {
      const authHeader = `Basic ${Buffer.from(`${creds.consumerKey}:${creds.consumerSecret}`).toString('base64')}`;
      const [prodRes, ordersRes] = await Promise.all([
        fetch(`${creds.domain}/wp-json/wc/v3/products?per_page=50`, {
          headers: { Authorization: authHeader },
        }),
        fetch(
          `${creds.domain}/wp-json/wc/v3/orders?per_page=100&after=${encodeURIComponent(thirtyDaysAgoIso)}`,
          { headers: { Authorization: authHeader } }
        ),
      ]);

      if (!prodRes.ok) {
        return {
          ok: false,
          error: `تعذر الاتصال بمتجر WooCommerce (HTTP ${prodRes.status}). تأكد من الرابط وصلاحية مفاتيح REST API.`,
        };
      }
      const rawProducts = (await prodRes.json()) as Array<{
        id: number;
        name: string;
        price?: string;
        regular_price?: string;
        stock_quantity?: number | null;
        images?: Array<{ src?: string }>;
        permalink?: string;
      }>;
      const rawOrders = ordersRes.ok
        ? ((await ordersRes.json()) as Array<{
            total?: string;
            date_created?: string;
            currency?: string;
          }>)
        : [];

      const currency = rawOrders[0]?.currency || creds.currency || 'EGP';
      const products: SyncedStoreProduct[] = (Array.isArray(rawProducts) ? rawProducts : []).map((p) => ({
        id: String(p.id),
        name: String(p.name || 'منتج'),
        price: Number(p.price || p.regular_price || 0) || 0,
        stock: typeof p.stock_quantity === 'number' ? p.stock_quantity : null,
        imageUrl: p.images?.[0]?.src || null,
        productUrl: p.permalink || null,
        currency,
      }));

      let orders7 = 0;
      let orders30 = 0;
      let rev7 = 0;
      let rev30 = 0;
      let lastOrderAt: string | null = null;
      for (const o of Array.isArray(rawOrders) ? rawOrders : []) {
        const ms = o.date_created ? Date.parse(o.date_created) : NaN;
        const tot = Number(o.total || 0) || 0;
        if (Number.isFinite(ms) && ms >= thirtyDaysAgoMs) {
          orders30 += 1;
          rev30 += tot;
          if (!lastOrderAt || ms > Date.parse(lastOrderAt)) lastOrderAt = o.date_created || null;
          if (ms >= sevenDaysAgoMs) {
            orders7 += 1;
            rev7 += tot;
          }
        }
      }

      const host = new URL(creds.domain).hostname.replace(/^www\./i, '');
      return {
        ok: true,
        snapshot: {
          storeId: creds.storeId,
          platform: 'woocommerce',
          storeName: host,
          domain: host,
          logoUrl: null,
          currency,
          country: creds.country,
          status: 'connected',
          lastSyncedAt: new Date().toISOString(),
          productsCount: products.length,
          products,
          ordersLast7Days: orders7,
          ordersLast30Days: orders30,
          revenueLast7Days: Math.round(rev7),
          revenueLast30Days: Math.round(rev30),
          lastOrderAt,
        },
      };
    }

    if (creds.platform === 'shopify') {
      const headers = { 'X-Shopify-Access-Token': creds.accessToken || '' };
      const [shopRes, prodRes, ordersRes] = await Promise.all([
        fetch(`https://${creds.domain}/admin/api/2024-10/shop.json`, { headers }),
        fetch(`https://${creds.domain}/admin/api/2024-10/products.json?limit=50`, { headers }),
        fetch(
          `https://${creds.domain}/admin/api/2024-10/orders.json?status=any&limit=100&created_at_min=${encodeURIComponent(thirtyDaysAgoIso)}`,
          { headers }
        ),
      ]);
      if (!shopRes.ok) {
        return { ok: false, error: `Shopify API error (${shopRes.status})` };
      }
      const shopJson = (await shopRes.json()) as {
        shop?: { name?: string; currency?: string; country_code?: string; domain?: string };
      };
      const prodJson = prodRes.ok
        ? ((await prodRes.json()) as {
            products?: Array<{
              id: number;
              title: string;
              handle?: string;
              image?: { src?: string };
              variants?: Array<{ price?: string; inventory_quantity?: number }>;
            }>;
          })
        : { products: [] };
      const orderJson = ordersRes.ok
        ? ((await ordersRes.json()) as {
            orders?: Array<{ total_price?: string; created_at?: string }>;
          })
        : { orders: [] };

      const currency = shopJson.shop?.currency || creds.currency || 'USD';
      const domain = shopJson.shop?.domain || creds.domain;
      const products: SyncedStoreProduct[] = (prodJson.products || []).map((p) => ({
        id: String(p.id),
        name: p.title,
        price: Number(p.variants?.[0]?.price || 0) || 0,
        stock: typeof p.variants?.[0]?.inventory_quantity === 'number' ? p.variants[0].inventory_quantity : null,
        imageUrl: p.image?.src || null,
        productUrl: p.handle ? `https://${domain}/products/${p.handle}` : null,
        currency,
      }));

      let orders7 = 0;
      let orders30 = 0;
      let rev7 = 0;
      let rev30 = 0;
      let lastOrderAt: string | null = null;
      for (const o of orderJson.orders || []) {
        const ms = o.created_at ? Date.parse(o.created_at) : NaN;
        const tot = Number(o.total_price || 0) || 0;
        if (Number.isFinite(ms) && ms >= thirtyDaysAgoMs) {
          orders30 += 1;
          rev30 += tot;
          if (!lastOrderAt || ms > Date.parse(lastOrderAt)) lastOrderAt = o.created_at || null;
          if (ms >= sevenDaysAgoMs) {
            orders7 += 1;
            rev7 += tot;
          }
        }
      }

      return {
        ok: true,
        snapshot: {
          storeId: creds.storeId,
          platform: 'shopify',
          storeName: shopJson.shop?.name || domain,
          domain,
          logoUrl: null,
          currency,
          country: shopJson.shop?.country_code || creds.country,
          status: 'connected',
          lastSyncedAt: new Date().toISOString(),
          productsCount: products.length,
          products,
          ordersLast7Days: orders7,
          ordersLast30Days: orders30,
          revenueLast7Days: Math.round(rev7),
          revenueLast30Days: Math.round(rev30),
          lastOrderAt,
        },
      };
    }

    if (creds.platform === 'salla') {
      const headers = { Authorization: `Bearer ${creds.accessToken || ''}` };
      const [infoRes, prodRes, ordRes] = await Promise.all([
        fetch('https://api.salla.dev/admin/v2/store/info', { headers }),
        fetch('https://api.salla.dev/admin/v2/products?per_page=50', { headers }),
        fetch('https://api.salla.dev/admin/v2/orders?per_page=100', { headers }),
      ]);
      if (!infoRes.ok) {
        return { ok: false, error: `Salla API error (${infoRes.status})` };
      }
      const infoJson = (await infoRes.json()) as {
        data?: { name?: string; domain?: string; avatar?: string; currency?: string };
      };
      const prodJson = prodRes.ok
        ? ((await prodRes.json()) as {
            data?: Array<{
              id: number;
              name: string;
              price?: { amount?: number; currency?: string };
              quantity?: number | null;
              main_image?: string;
              urls?: { customer?: string };
            }>;
          })
        : { data: [] };
      const ordJson = ordRes.ok
        ? ((await ordRes.json()) as {
            data?: Array<{
              date?: { date?: string };
              amounts?: { total?: { amount?: number } };
            }>;
          })
        : { data: [] };

      const currency = infoJson.data?.currency || 'SAR';
      const domain = infoJson.data?.domain || 'salla.sa';
      const products: SyncedStoreProduct[] = (prodJson.data || []).map((p) => ({
        id: String(p.id),
        name: p.name,
        price: Number(p.price?.amount || 0) || 0,
        stock: typeof p.quantity === 'number' ? p.quantity : null,
        imageUrl: p.main_image || null,
        productUrl: p.urls?.customer || null,
        currency: p.price?.currency || currency,
      }));

      let orders7 = 0;
      let orders30 = 0;
      let rev7 = 0;
      let rev30 = 0;
      let lastOrderAt: string | null = null;
      for (const o of ordJson.data || []) {
        const ms = o.date?.date ? Date.parse(o.date.date) : NaN;
        const tot = Number(o.amounts?.total?.amount || 0) || 0;
        if (Number.isFinite(ms) && ms >= thirtyDaysAgoMs) {
          orders30 += 1;
          rev30 += tot;
          if (!lastOrderAt || ms > Date.parse(lastOrderAt)) lastOrderAt = o.date?.date || null;
          if (ms >= sevenDaysAgoMs) {
            orders7 += 1;
            rev7 += tot;
          }
        }
      }

      return {
        ok: true,
        snapshot: {
          storeId: creds.storeId,
          platform: 'salla',
          storeName: infoJson.data?.name || 'متجر سلة',
          domain,
          logoUrl: infoJson.data?.avatar || null,
          currency,
          country: 'SA',
          status: 'connected',
          lastSyncedAt: new Date().toISOString(),
          productsCount: products.length,
          products,
          ordersLast7Days: orders7,
          ordersLast30Days: orders30,
          revenueLast7Days: Math.round(rev7),
          revenueLast30Days: Math.round(rev30),
          lastOrderAt,
        },
      };
    }

    // Zid
    const headers = { Authorization: `Bearer ${creds.accessToken || ''}` };
    const [profRes, prodRes, ordRes] = await Promise.all([
      fetch('https://api.zid.sa/v1/managers/account/profile', { headers }),
      fetch('https://api.zid.sa/v1/products/?page_size=50', { headers }),
      fetch('https://api.zid.sa/v1/managers/store/orders?page_size=100', { headers }),
    ]);
    if (!profRes.ok) {
      return { ok: false, error: `Zid API error (${profRes.status})` };
    }
    const profJson = (await profRes.json()) as {
      user?: { store?: { title?: string; url?: string; logo?: string; currency?: { code?: string } } };
    };
    const prodJson = prodRes.ok
      ? ((await prodRes.json()) as {
          results?: Array<{
            id: string;
            name?: { ar?: string; en?: string } | string;
            price?: number;
            quantity?: number | null;
            images?: Array<{ image?: { thumbnail?: string } }>;
            html_url?: string;
          }>;
        })
      : { results: [] };
    const ordJson = ordRes.ok
      ? ((await ordRes.json()) as {
          orders?: Array<{ created_at?: string; order_total?: number }>;
        })
      : { orders: [] };

    const st = profJson.user?.store;
    const currency = st?.currency?.code || 'SAR';
    const domain = st?.url || 'zid.store';
    const products: SyncedStoreProduct[] = (prodJson.results || []).map((p) => ({
      id: String(p.id),
      name: typeof p.name === 'string' ? p.name : p.name?.ar || p.name?.en || 'منتج',
      price: Number(p.price || 0) || 0,
      stock: typeof p.quantity === 'number' ? p.quantity : null,
      imageUrl: p.images?.[0]?.image?.thumbnail || null,
      productUrl: p.html_url || null,
      currency,
    }));

    let orders7 = 0;
    let orders30 = 0;
    let rev7 = 0;
    let rev30 = 0;
    let lastOrderAt: string | null = null;
    for (const o of ordJson.orders || []) {
      const ms = o.created_at ? Date.parse(o.created_at) : NaN;
      const tot = Number(o.order_total || 0) || 0;
      if (Number.isFinite(ms) && ms >= thirtyDaysAgoMs) {
        orders30 += 1;
        rev30 += tot;
        if (!lastOrderAt || ms > Date.parse(lastOrderAt)) lastOrderAt = o.created_at || null;
        if (ms >= sevenDaysAgoMs) {
          orders7 += 1;
          rev7 += tot;
        }
      }
    }

    return {
      ok: true,
      snapshot: {
        storeId: creds.storeId,
        platform: 'zid',
        storeName: st?.title || 'متجر زد',
        domain,
        logoUrl: st?.logo || null,
        currency,
        country: 'SA',
        status: 'connected',
        lastSyncedAt: new Date().toISOString(),
        productsCount: products.length,
        products,
        ordersLast7Days: orders7,
        ordersLast30Days: orders30,
        revenueLast7Days: Math.round(rev7),
        revenueLast30Days: Math.round(rev30),
        lastOrderAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Store sync failed',
    };
  }
}

export function getMyConnectedStoreForOwner(uid: string): MyStoreSnapshot | null {
  const creds = connectedStores.get(uid);
  if (!creds || !creds.lastSnapshot) return null;
  return creds.lastSnapshot;
}

export async function syncStoredStoreForOwner(
  uid: string
): Promise<{ ok: true; snapshot: MyStoreSnapshot } | { ok: false; error: string }> {
  const creds = connectedStores.get(uid);
  if (!creds) {
    return { ok: false, error: 'لا يوجد متجر مربوط بحسابك حالياً' };
  }
  const syncRes = await performLiveStoreSync(creds);
  if (!syncRes.ok) {
    return syncRes;
  }
  creds.lastSnapshot = syncRes.snapshot;
  return { ok: true, snapshot: syncRes.snapshot };
}

export function disconnectStoreForOwner(uid: string): boolean {
  return connectedStores.delete(uid);
}

export async function connectGenericApiStore(params: {
  uid: string;
  platform?: StorePlatformId;
  platformLabel?: string;
  storeUrl: string;
  apiKey?: string;
  apiSecret?: string;
  currency?: string;
}): Promise<{ ok: true; snapshot: MyStoreSnapshot } | { ok: false; status: number; error: string }> {
  const FAIL_MSG = 'لم نستطع الاتصال التلقائي، جرب الطريقة اليدوية';
  const normalizedUrl = normalizeStoreUrl(params.storeUrl);
  if (!normalizedUrl) {
    return { ok: false, status: 400, error: FAIL_MSG };
  }

  const key = String(params.apiKey || '').trim();
  const secret = String(params.apiSecret || '').trim();

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (key && secret) {
    headers['Authorization'] = `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`;
    headers['X-API-Key'] = key;
  } else if (key) {
    headers['Authorization'] = `Bearer ${key}`;
    headers['X-API-Key'] = key;
  }

  const candidatePaths = ['/api/products', '/api/v1/products'];
  let rawProducts: unknown[] | null = null;

  for (const p of candidatePaths) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${normalizedUrl}${p}`, {
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timeout));
      if (!res.ok) continue;
      const body = (await res.json()) as unknown;
      if (Array.isArray(body)) {
        rawProducts = body;
        break;
      }
      if (body && typeof body === 'object') {
        const obj = body as Record<string, unknown>;
        if (Array.isArray(obj.products)) {
          rawProducts = obj.products;
          break;
        }
        if (Array.isArray(obj.data)) {
          rawProducts = obj.data;
          break;
        }
        if (Array.isArray(obj.results)) {
          rawProducts = obj.results;
          break;
        }
      }
    } catch {
      // try next endpoint
    }
  }

  if (!rawProducts || rawProducts.length === 0) {
    return { ok: false, status: 400, error: FAIL_MSG };
  }

  const currency = (params.currency || 'EGP').toUpperCase();
  const products: SyncedStoreProduct[] = rawProducts
    .slice(0, 200)
    .map((item, idx) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const rawName = obj.name ?? obj.title ?? '';
      const name =
        typeof rawName === 'string'
          ? rawName.trim()
          : typeof rawName === 'object' && rawName
            ? String((rawName as Record<string, unknown>).ar || (rawName as Record<string, unknown>).en || '').trim()
            : '';
      if (!name) return null;
      const priceVal = Number(obj.price ?? obj.regular_price ?? 0) || 0;
      const stockRaw = obj.stock ?? obj.stock_quantity ?? obj.quantity;
      const stock = typeof stockRaw === 'number' && Number.isFinite(stockRaw) ? stockRaw : null;
      const imageUrl =
        typeof obj.image === 'string'
          ? obj.image
          : typeof obj.imageUrl === 'string'
            ? obj.imageUrl
            : null;
      const productUrl =
        typeof obj.url === 'string'
          ? obj.url
          : typeof obj.permalink === 'string'
            ? obj.permalink
            : null;
      return {
        id: String(obj.id || `gen_${Date.now()}_${idx}`),
        name,
        price: priceVal,
        stock,
        imageUrl,
        productUrl,
        currency,
      };
    })
    .filter((p): p is SyncedStoreProduct => Boolean(p));

  if (products.length === 0) {
    return { ok: false, status: 400, error: FAIL_MSG };
  }

  let hostname = normalizedUrl;
  try {
    hostname = new URL(normalizedUrl).hostname.replace(/^www\./i, '');
  } catch {
    // keep normalizedUrl
  }

  const snapshot: MyStoreSnapshot = {
    storeId: `gen_${sha256Hex(`${params.uid}_${normalizedUrl}`).slice(0, 12)}`,
    platform: params.platform || 'custom',
    platformLabel: params.platformLabel || params.platform || 'Custom Store',
    connectionMethod: 'generic_api',
    storeName: hostname,
    domain: hostname,
    logoUrl: null,
    currency,
    country: 'EG',
    status: 'connected',
    lastSyncedAt: new Date().toISOString(),
    productsCount: products.length,
    products,
    ordersLast7Days: 0,
    ordersLast30Days: 0,
    revenueLast7Days: 0,
    revenueLast30Days: 0,
    lastOrderAt: null,
  };

  return { ok: true, snapshot };
}

