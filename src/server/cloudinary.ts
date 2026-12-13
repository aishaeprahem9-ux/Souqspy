import crypto from 'node:crypto';

export const SOUQSPY_CLOUDINARY_ROOT = 'souqspy';

export type SouqSpyMediaSubfolder = 'ads' | 'landing-pages' | 'payments';

const ALLOWED_SUBFOLDERS: ReadonlySet<SouqSpyMediaSubfolder> = new Set([
  'ads',
  'landing-pages',
  'payments',
]);

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export interface CloudinaryUploadResult {
  url: string;
  public_id: string;
}

export function getSouqSpyCloudinaryConfig(env: NodeJS.ProcessEnv = process.env): CloudinaryConfig | null {
  const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  return { cloudName, apiKey, apiSecret };
}

export function resolveSouqSpyFolder(subfolder: SouqSpyMediaSubfolder): string {
  if (!ALLOWED_SUBFOLDERS.has(subfolder)) {
    throw new Error(`FORBIDDEN_CLOUDINARY_FOLDER:${String(subfolder)}`);
  }
  return `${SOUQSPY_CLOUDINARY_ROOT}/${subfolder}`;
}

export function signCloudinaryParams(params: Record<string, string | number>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${toSign}${apiSecret}`).digest('hex');
}

export function buildOptimizedCloudinaryUrl(secureUrl: string, resourceType: 'image' | 'video'): string {
  if (!secureUrl.startsWith('https://')) return secureUrl;
  const transform = resourceType === 'video' ? 'f_auto,q_auto:good' : 'f_auto,q_auto';
  if (secureUrl.includes(`/upload/${transform}/`)) {
    return secureUrl;
  }
  return secureUrl.replace('/upload/', `/upload/${transform}/`);
}

export function isSafeCloudinaryUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return host === 'res.cloudinary.com' || host.endsWith('.cloudinary.com');
  } catch {
    return false;
  }
}

export function buildPaymentReceiptPublicId(userId: string, now: Date = new Date()): string {
  const cleanId = userId
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
  const safeUserId = cleanId.startsWith('SOUQ-') ? cleanId : `SOUQ-${cleanId || 'USER'}`;
  const iso = now.toISOString();
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 19).replace(/:/g, '-');
  return `${safeUserId}_${datePart}_${timePart}`;
}

function isSafeRemoteHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function uploadRemoteMediaToCloudinary(params: {
  sourceUrl: string;
  subfolder: SouqSpyMediaSubfolder;
  resourceType: 'image' | 'video';
  config: CloudinaryConfig;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const { sourceUrl, subfolder, resourceType, config, fetchImpl = fetch } = params;
  if (!isSafeRemoteHttpsUrl(sourceUrl)) {
    throw new Error('UNSAFE_MEDIA_URL');
  }

  const folder = resolveSouqSpyFolder(subfolder);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ folder, timestamp }, config.apiSecret);

  const form = new FormData();
  form.append('file', sourceUrl);
  form.append('api_key', config.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`CLOUDINARY_UPLOAD_HTTP_${res.status}:${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { secure_url?: string };
  if (!data.secure_url || !data.secure_url.startsWith('https://')) {
    throw new Error('CLOUDINARY_MISSING_SECURE_URL');
  }

  return buildOptimizedCloudinaryUrl(data.secure_url, resourceType);
}

export async function uploadBufferToCloudinary(params: {
  buffer: Buffer;
  mimeType: string;
  fileName?: string;
  publicId?: string;
  subfolder: SouqSpyMediaSubfolder;
  resourceType: 'image' | 'video';
  config: CloudinaryConfig;
  fetchImpl?: typeof fetch;
}): Promise<CloudinaryUploadResult> {
  const {
    buffer,
    mimeType,
    fileName = 'upload',
    publicId,
    subfolder,
    resourceType,
    config,
    fetchImpl = fetch,
  } = params;
  const folder = resolveSouqSpyFolder(subfolder);
  const timestamp = Math.floor(Date.now() / 1000);
  const cleanPublicId = publicId
    ?.trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);

  const signPayload: Record<string, string | number> = { folder, timestamp };
  if (cleanPublicId) {
    signPayload.public_id = cleanPublicId;
  }
  const signature = signCloudinaryParams(signPayload, config.apiSecret);

  const form = new FormData();
  const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
  form.append('file', blob, fileName);
  form.append('api_key', config.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  if (cleanPublicId) {
    form.append('public_id', cleanPublicId);
  }
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`CLOUDINARY_UPLOAD_HTTP_${res.status}:${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { secure_url?: string; public_id?: string };
  if (!data.secure_url || !data.secure_url.startsWith('https://')) {
    throw new Error('CLOUDINARY_MISSING_SECURE_URL');
  }

  const resolvedPublicId =
    typeof data.public_id === 'string' && data.public_id.trim()
      ? data.public_id.trim()
      : `${folder}/${cleanPublicId || fileName}`;

  return {
    url: buildOptimizedCloudinaryUrl(data.secure_url, resourceType),
    public_id: resolvedPublicId,
  };
}

export async function deleteFromCloudinary(params: {
  publicId: string;
  resourceType?: 'image' | 'video';
  config: CloudinaryConfig;
  fetchImpl?: typeof fetch;
}): Promise<{ deleted: boolean; result: string }> {
  const { publicId, resourceType = 'image', config, fetchImpl = fetch } = params;
  const cleanPublicId = publicId.trim();
  if (!cleanPublicId.startsWith(`${SOUQSPY_CLOUDINARY_ROOT}/payments/`)) {
    throw new Error('FORBIDDEN_DELETE_PATH');
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ public_id: cleanPublicId, timestamp }, config.apiSecret);

  const form = new FormData();
  form.append('public_id', cleanPublicId);
  form.append('api_key', config.apiKey);
  form.append('timestamp', String(timestamp));
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/destroy`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`CLOUDINARY_DELETE_HTTP_${res.status}:${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { result?: string };
  const result = typeof data.result === 'string' ? data.result : 'unknown';
  return {
    deleted: result === 'ok' || result === 'not found',
    result,
  };
}
