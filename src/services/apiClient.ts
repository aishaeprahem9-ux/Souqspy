import { addDoc, collection, getDocs, limit, query, serverTimestamp, where } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, storage } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';
import { resolveSubscriptionStatus } from '../utils/userPersistence';
import { filterRecordsByOwner, stampOwnerFields } from '../utils/tenantIsolation';
import {
  FRIENDLY_LOAD_ERROR_AR,
  mergeAndDedupeAds,
  parseSafeJsonText,
  sanitizeUserErrorMessage,
} from '../utils/adSearchAndError';
import {
  TREND_ALL_COUNTRIES_CODE,
  TREND_PREDICTOR_CREDIT_COST,
  type RealTrendCalculationResult,
} from '../utils/trendPredictor';
import type { DiscoveredSupplier } from '../utils/supplierFinder';
import type { ArabDialect, CoArenaResult } from '../server/coarena';
import type { RealAdRecord } from '../server/adsProvider';
import type { RealAdDoc, UserProfile } from '../types';

async function safeReadJson<T>(res: Response): Promise<{
  data: T | null;
  isHtmlOrInvalid: boolean;
}> {
  const raw = await res.text().catch(() => '');
  return parseSafeJsonText<T>(raw);
}

function sanitizeHttpsMediaUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) return null;
  if (trimmed.toLowerCase().includes('data:') || trimmed.toLowerCase().includes(';base64,')) return null;
  return trimmed.slice(0, 1200);
}

async function archiveMediaToFirebaseStorage(
  uid: string,
  mediaUrl: string | null,
  mediaType: 'image' | 'video'
): Promise<string | null> {
  const safeHttpsUrl = sanitizeHttpsMediaUrl(mediaUrl);
  if (!safeHttpsUrl) return null;
  if (
    safeHttpsUrl.includes('firebasestorage.googleapis.com') ||
    safeHttpsUrl.includes('res.cloudinary.com')
  ) {
    return safeHttpsUrl;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(safeHttpsUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return safeHttpsUrl;
    const blob = await res.blob();
    if (!blob || blob.size === 0 || blob.size > 15 * 1024 * 1024) {
      return safeHttpsUrl;
    }
    const ext = mediaType === 'video' ? 'mp4' : 'jpg';
    const storageRef = ref(storage, `ads_media/${uid}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`);
    await uploadBytes(storageRef, blob, { contentType: blob.type || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg') });
    return await getDownloadURL(storageRef);
  } catch {
    // CORS on Meta/TikTok CDNs often prevents direct browser blob fetch; store validated https:// URL (never base64).
    return safeHttpsUrl;
  }
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_RECEIPT_IMAGE_DIMENSION = 1600;
const RECEIPT_JPEG_QUALITY = 0.82;

export async function compressReceiptImageBeforeUpload(file: File): Promise<File> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    !file.type.startsWith('image/') ||
    file.type === 'image/svg+xml'
  ) {
    return file;
  }

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'));
      el.src = objectUrl;
    });

    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (!srcWidth || !srcHeight) return file;

    const scale = Math.min(1, MAX_RECEIPT_IMAGE_DIMENSION / Math.max(srcWidth, srcHeight));
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/jpeg', RECEIPT_JPEG_QUALITY)
    );
    if (!blob || blob.size === 0) return file;

    // Keep compressed JPEG whenever resized or smaller than original
    if (blob.size < file.size || scale < 1 || file.type !== 'image/jpeg') {
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'receipt';
      return new File([blob], `${baseName}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });
    }
    return file;
  } catch {
    return file;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function uploadPaymentReceiptToCloudinary(params: {
  file: File;
  userId: string;
}): Promise<{
  cloudinary_url: string;
  public_id: string;
  uploaded_at: string;
}> {
  const { file, userId } = params;
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('يرجى تسجيل الدخول بحساب Google أولاً');
  }
  if (!file || file.size === 0) {
    throw new Error('الملف فارغ، يرجى اختيار صورة إيصال صحيحة');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('حجم الصورة كبير جداً (الحد الأقصى 15 ميجابايت)');
  }

  const compressedFile = await compressReceiptImageBeforeUpload(file);
  const token = await currentUser.getIdToken();
  const cleanUserId = (userId || 'SOUQ-USER').trim();

  const res = await fetch(
    `/api/media/upload?purpose=payment-receipt&userId=${encodeURIComponent(cleanUserId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': compressedFile.type || 'image/jpeg',
      },
      body: compressedFile,
    }
  );

  const { data } = await safeReadJson<{
    url?: string;
    cloudinary_url?: string;
    public_id?: string;
    uploaded_at?: string;
    error?: string;
  }>(res);

  const safeData = data || {};
  const finalUrl = safeData.cloudinary_url || safeData.url || '';
  if (!res.ok || !finalUrl.startsWith('https://res.cloudinary.com/')) {
    throw new Error(
      sanitizeUserErrorMessage(
        safeData.error,
        'تعذر رفع اسكرين التحويل، تأكد من وضوح الصورة وحاول مرة أخرى'
      )
    );
  }

  return {
    cloudinary_url: finalUrl,
    public_id: safeData.public_id || `souqspy/payments/${cleanUserId}`,
    uploaded_at: safeData.uploaded_at || new Date().toISOString(),
  };
}

export async function uploadMediaAsset(params: {
  file: File;
  purpose: 'landing-page' | 'payment-receipt';
  userId?: string;
}): Promise<string> {
  const { file, purpose, userId } = params;
  if (purpose === 'payment-receipt') {
    const uploaded = await uploadPaymentReceiptToCloudinary({
      file,
      userId: userId || 'SOUQ-USER',
    });
    return uploaded.cloudinary_url;
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('يرجى تسجيل الدخول بحساب Google أولاً');
  }

  if (!file || file.size === 0) {
    throw new Error('الملف فارغ، يرجى اختيار ملف صحيح');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('حجم الملف كبير جداً (الحد الأقصى 15 ميجابايت)');
  }

  const token = await currentUser.getIdToken();
  const res = await fetch(`/api/media/upload?purpose=${encodeURIComponent(purpose)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type || 'image/jpeg',
    },
    body: file,
  });

  const { data } = await safeReadJson<{ url?: string; error?: string }>(res);
  if (res.ok && data?.url && data.url.startsWith('https://')) {
    return data.url;
  }

  if (res.status !== 503 && data?.error !== 'CLOUDINARY_NOT_CONFIGURED') {
    throw new Error(sanitizeUserErrorMessage(data?.error, FRIENDLY_LOAD_ERROR_AR));
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageRef = ref(storage, `landing_pages/${currentUser.uid}/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file, {
    contentType: file.type || 'image/jpeg',
  });
  return await getDownloadURL(storageRef);
}

export async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPaymentReceiptWithAI(params: {
  receiptHash: string;
  cloudinaryUrl: string;
  publicId: string;
  uploadedAt: string;
  plan: 'STARTER' | 'PRO' | 'AGENCY';
  currency: string;
  expectedAmount: number;
  selectedMethod: {
    id: string;
    name: string;
    wallet_number: string;
    network?: string;
  };
  userName: string;
  userId: string;
}): Promise<{
  approved: boolean;
  duplicate?: boolean;
  userMessage: string;
  reason: string;
  grantedPlan?: 'STARTER' | 'PRO' | 'AGENCY';
  downgradedFromSelected?: boolean;
  matchedAmount?: number;
  matchedCurrency?: 'EGP' | 'USD' | string;
  extraction?: {
    is_clear_receipt: boolean;
    extracted_amount: number | null;
    extracted_currency: string | null;
    extracted_datetime_iso: string | null;
    is_recent_transfer: boolean;
    extracted_method: string | null;
    extracted_destination: string | null;
    extracted_network: string | null;
    transaction_reference: string | null;
    analysis_summary_ar: string;
  };
  transferTimeDisplay?: string;
  ownerWhatsappUrl?: string;
  deliveredViaWebhook?: boolean;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('يرجى تسجيل الدخول بحساب Google أولاً');
  }
  const token = await currentUser.getIdToken();
  const res = await fetch('/api/payments/verify-receipt', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });

  const { data } = await safeReadJson<{
    approved?: boolean;
    duplicate?: boolean;
    userMessage?: string;
    reason?: string;
    grantedPlan?: 'STARTER' | 'PRO' | 'AGENCY';
    downgradedFromSelected?: boolean;
    matchedAmount?: number;
    matchedCurrency?: string;
    extraction?: {
      is_clear_receipt: boolean;
      extracted_amount: number | null;
      extracted_currency: string | null;
      extracted_datetime_iso: string | null;
      is_recent_transfer: boolean;
      extracted_method: string | null;
      extracted_destination: string | null;
      extracted_network: string | null;
      transaction_reference: string | null;
      analysis_summary_ar: string;
    };
    transferTimeDisplay?: string;
    ownerWhatsappUrl?: string;
    deliveredViaWebhook?: boolean;
    error?: string;
  }>(res);
  const payload = data || {};

  return {
    approved: Boolean(payload.approved),
    duplicate: Boolean(payload.duplicate),
    userMessage:
      payload.userMessage ||
      payload.error ||
      'الاسكرين مش واضح أو المبلغ مختلف، ارفع اسكرين أوضح أو كلم خدمة العملاء',
    reason: payload.reason || (res.ok ? 'unknown' : `http_${res.status}`),
    grantedPlan: payload.grantedPlan,
    downgradedFromSelected: Boolean(payload.downgradedFromSelected),
    matchedAmount: payload.matchedAmount,
    matchedCurrency: payload.matchedCurrency,
    extraction: payload.extraction,
    transferTimeDisplay: payload.transferTimeDisplay,
    ownerWhatsappUrl: payload.ownerWhatsappUrl,
    deliveredViaWebhook: Boolean(payload.deliveredViaWebhook),
  };
}

export async function deletePaymentScreenshotFromCloudinary(params: {
  publicId: string;
  uploadedAtIso: string;
}): Promise<{ ok: boolean; result?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('يرجى تسجيل الدخول بحساب المالك أولاً');
  }
  const token = await currentUser.getIdToken();
  const res = await fetch('/api/payments/delete-screenshot', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const { data: payload } = await safeReadJson<{ ok?: boolean; result?: string; error?: string }>(res);
  if (!res.ok || !payload) {
    throw new Error(sanitizeUserErrorMessage(payload?.error, FRIENDLY_LOAD_ERROR_AR));
  }
  return { ok: Boolean(payload.ok), result: payload.result };
}

export async function notifyOwnerWhatsApp(params: {
  type: 'complaint' | 'payment_activation' | 'plan_cancelled' | 'competitor_alert' | 'general_alert';
  message: string;
  metadata?: Record<string, unknown>;
}): Promise<{ ok: boolean; ownerWhatsapp: string; deliveredViaWebhook: boolean; waUrl: string }> {
  const fallback = {
    ok: false,
    ownerWhatsapp: '201286616845',
    deliveredViaWebhook: false,
    waUrl: `https://wa.me/201286616845?text=${encodeURIComponent(params.message)}`,
  };
  try {
    const res = await fetch('/api/whatsapp/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) return fallback;
    const { data } = await safeReadJson<{
      ok: boolean;
      ownerWhatsapp: string;
      deliveredViaWebhook: boolean;
      waUrl: string;
    }>(res);
    return data || fallback;
  } catch {
    return fallback;
  }
}

export interface DailyPaidSearchSummary {
  allowed: boolean;
  limit: number | null;
  used: number;
  remaining: number | null;
}

export async function fetchLiveCreditStatus(params: {
  user: UserProfile;
  isAdmin?: boolean;
}): Promise<{
  remainingCredits: number;
  unlimited: boolean;
  dailyPaidSearches: DailyPaidSearchSummary;
} | null> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) return null;
  const sub = resolveSubscriptionStatus(params.user, Boolean(params.isAdmin));
  const qs = new URLSearchParams({
    userId: params.user.user_id || '',
    plan: sub.effectivePlan,
    aiCredits: String(params.user.ai_credits ?? 0),
    aiUnlimited: String(sub.hasUnlimitedCredits),
  });
  try {
    const res = await fetch(`/api/credits/me?${qs.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const { data } = await safeReadJson<{
      remainingCredits: number;
      unlimited: boolean;
      dailyPaidSearches: DailyPaidSearchSummary;
    }>(res);
    return data;
  } catch {
    return null;
  }
}

export async function syncUpstashCredits(
  params:
    | { mode: 'admin'; userId: string; credits: number }
    | { mode: 'receipt_activation'; receiptHash: string }
): Promise<boolean> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) return false;
  try {
    const res = await fetch('/api/credits/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function callCoArenaAI(params: {
  user: UserProfile;
  isAdmin?: boolean;
  feature: string;
  systemPrompt: string;
  userPrompt: string;
  dialect: ArabDialect;
}): Promise<CoArenaResult & { creditsDeducted?: number; remainingCredits?: number }> {
  const { user, isAdmin = false, feature, systemPrompt, userPrompt, dialect } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const requiredCredits =
    feature === 'ai_ad_studio' ? 0.1 : feature === 'trend_predictor' ? 2 : 1;

  if (!isAdmin) {
    if (sub.isSuspended) {
      throw new Error('تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب');
    }
    if (user.plan === 'NONE') {
      throw new Error('اشترك عبر واتساب عشان تفتح أدوات الذكاء الاصطناعي');
    }
    if (!sub.isPaidActive || sub.isExpired) {
      throw new Error('باقتك خلصت، جدد عبر واتساب');
    }
    if (!sub.hasUnlimitedCredits && (user.ai_credits || 0) < requiredCredits) {
      throw new Error('رصيدك خلص، جدد باقتك عبر واتساب');
    }
  }

  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('يرجى إعادة تسجيل الدخول بحساب Google');
  }

  let response: Response;
  try {
    response = await fetch('/api/ai/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        feature,
        systemPrompt,
        userPrompt,
        dialect,
        plan: sub.effectivePlan,
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
        userId: user.user_id || '',
        requiredCredits,
      }),
    });
  } catch {
    throw new Error(FRIENDLY_LOAD_ERROR_AR);
  }

  const { data: parsedPayload, isHtmlOrInvalid } = await safeReadJson<
    CoArenaResult & {
      error?: string;
      creditsDeducted?: number;
      remainingCredits?: number;
      upstashCredits?: number;
    }
  >(response);

  if (!response.ok || isHtmlOrInvalid || !parsedPayload) {
    try {
      const currentUid = auth.currentUser?.uid;
      if (currentUid && currentUid === user.uid) {
        await addDoc(
          collection(db, 'ai_usage'),
          stampOwnerFields(
            {
              user_gmail: user.gmail,
              feature,
              ai_used: 'failed',
              tokens: 0,
              cost: 0,
              status: 'error',
              dialect,
              created_at: serverTimestamp(),
            },
            currentUid
          )
        );
      }
    } catch {
      // ignore logging error when AI fails
    }
    throw new Error(
      sanitizeUserErrorMessage(parsedPayload?.error, FRIENDLY_LOAD_ERROR_AR)
    );
  }

  try {
    const currentUid = auth.currentUser?.uid;
    if (currentUid && currentUid === user.uid) {
      await addDoc(
        collection(db, 'ai_usage'),
        stampOwnerFields(
          {
            user_gmail: user.gmail,
            feature,
            ai_used: parsedPayload.ai_used,
            tokens: parsedPayload.tokens,
            cost: parsedPayload.cost,
            status: parsedPayload.status,
            dialect,
            created_at: serverTimestamp(),
          },
          currentUid
        )
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'ai_usage');
  }

  return {
    ...parsedPayload,
    remainingCredits:
      typeof parsedPayload.remainingCredits === 'number'
        ? parsedPayload.remainingCredits
        : parsedPayload.upstashCredits,
  };
}

export async function generateAdStudioScriptsClient(params: {
  user: UserProfile;
  isAdmin?: boolean;
  productName: string;
  priceText: string;
  targetCountry: string;
  dialectOverride?: string;
  keyBenefit?: string;
  targetAudience?: 'all' | 'women' | 'men';
}): Promise<
  | {
      ok: true;
      output: import('../utils/adStudio').AdStudioOutput;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      creditLogEntry: ClientCreditLogEntry | null;
    }
  | {
      ok: false;
      error: string;
      noCreditDeductedNotice: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    }
> {
  const { user, isAdmin = false, productName, priceText, targetCountry, dialectOverride, keyBenefit, targetAudience } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);

  if (!isAdmin) {
    if (sub.isSuspended) {
      return {
        ok: false,
        error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      };
    }
    if (user.plan === 'NONE') {
      return {
        ok: false,
        error: 'اشترك عبر واتساب عشان تفتح استوديو الإعلانات',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      };
    }
    if (!sub.isPaidActive || sub.isExpired) {
      return {
        ok: false,
        error: 'باقتك خلصت، جدد عبر واتساب',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
      };
    }
  }

  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return {
      ok: false,
      error: 'يرجى إعادة تسجيل الدخول بحساب Google',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    };
  }

  let response: Response;
  try {
    response = await fetch('/api/ai/studio', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        productName,
        priceText,
        targetCountry,
        dialectOverride,
        keyBenefit,
        targetAudience,
        plan: sub.effectivePlan,
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
        userId: user.user_id || '',
      }),
    });
  } catch (err) {
    const reason = err instanceof Error && err.message ? err.message : 'تعذر الاتصال بالسيرفر';
    return {
      ok: false,
      error: `تعذر الاتصال بواجهة التوليد (/api/ai/studio): ${reason}`,
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    };
  }

  const { data, isHtmlOrInvalid } = await safeReadJson<{
    ok?: boolean;
    output?: import('../utils/adStudio').AdStudioOutput;
    creditsDeducted?: number;
    remainingCredits?: number;
    unlimited?: boolean;
    creditLogEntry?: ClientCreditLogEntry | null;
    error?: string;
    noCreditDeductedNotice?: string;
  }>(response);

  if (!response.ok || isHtmlOrInvalid || !data || !data.ok || !data.output) {
    try {
      const currentUid = auth.currentUser?.uid;
      if (currentUid && currentUid === user.uid) {
        await addDoc(
          collection(db, 'ai_usage'),
          stampOwnerFields(
            {
              user_gmail: user.gmail,
              feature: 'ai_ad_studio',
              ai_used: 'failed',
              tokens: 0,
              cost: 0,
              status: 'error',
              dialect: targetCountry,
              created_at: serverTimestamp(),
            },
            currentUid
          )
        );
      }
    } catch {
      // ignore logging failure
    }
    const serverError =
      typeof data?.error === 'string' && data.error.trim()
        ? data.error.trim()
        : isHtmlOrInvalid
          ? `واجهة التوليد (/api/ai/studio) غير متاحة أو رجعت HTML (HTTP ${response.status})`
          : `فشل التوليد (HTTP ${response.status})`;
    return {
      ok: false,
      error: serverError,
      noCreditDeductedNotice: data?.noCreditDeductedNotice || 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
      remainingCredits: data?.remainingCredits,
    };
  }

  try {
    const currentUid = auth.currentUser?.uid;
    if (currentUid && currentUid === user.uid) {
      await addDoc(
        collection(db, 'ai_usage'),
        stampOwnerFields(
          {
            user_gmail: user.gmail,
            feature: 'ai_ad_studio',
            ai_used: data.output.providerUsed || 'gemini-3.5-flash-lite',
            tokens:
              (data.output.scripts.s15.wordCount +
                data.output.scripts.s30.wordCount +
                data.output.scripts.s60.wordCount) *
              3,
            cost: data.creditsDeducted ?? 0.1,
            status: 'success',
            dialect: data.output.dialectKey,
            created_at: serverTimestamp(),
          },
          currentUid
        )
      );
    }
  } catch {
    // non-fatal usage logging
  }

  return {
    ok: true,
    output: data.output,
    creditsDeducted: data.creditsDeducted ?? 0.1,
    remainingCredits: data.remainingCredits ?? user.ai_credits,
    unlimited: Boolean(data.unlimited),
    creditLogEntry: data.creditLogEntry || null,
  };
}

async function persistAdsToFirestoreInBackground(uid: string, ads: RealAdRecord[]): Promise<void> {
  const activeUid = auth.currentUser?.uid;
  if (!activeUid || activeUid !== uid) {
    return;
  }

  await Promise.allSettled(
    ads.map(async (ad) => {
      const storedMediaUrl = await archiveMediaToFirebaseStorage(activeUid, ad.media_url, ad.media_type);
      const safeDays = Math.min(10000, Math.max(0, Math.floor(Number(ad.days_running) || 1)));
      const safeMediaUrl = sanitizeHttpsMediaUrl(storedMediaUrl);
      try {
        await addDoc(
          collection(db, 'ads'),
          stampOwnerFields(
            {
              advertiser_name: (ad.advertiser_name || 'Meta Advertiser').slice(0, 200),
              ad_text: (ad.ad_text || 'إعلان بدون نص وصفي').slice(0, 5000),
              media_url: safeMediaUrl,
              media_type: ad.media_type,
              country: ad.country,
              platform: ad.platform,
              start_date: String(ad.start_date || new Date().toISOString().slice(0, 10)).slice(0, 64),
              days_running: safeDays,
              ad_library_url: String(ad.ad_library_url || 'https://www.facebook.com/ads/library/').slice(0, 1000),
              price: typeof ad.price === 'number' && Number.isFinite(ad.price) ? ad.price : null,
              previous_price: null,
              currency: String(ad.currency || 'USD').slice(0, 10),
              cod_detected: Boolean(ad.cod_detected),
              category: String(ad.category || 'Gadgets').slice(0, 64),
              dialect: String(ad.dialect || 'egyptian').slice(0, 32),
              video_type: ad.video_type,
              is_top10: false,
              top10_region: '',
              source: ad.source,
              created_at: serverTimestamp(),
            },
            activeUid,
            { includeUid: false, includeFetchedBy: true }
          )
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'ads');
      }
    })
  );
}

export async function searchLiveMetaAds(params: {
  user: UserProfile;
  isAdmin?: boolean;
  query: string;
  country: string;
  platform?: string;
  category?: string;
  dialect?: string;
  synonyms?: string[];
  limit?: number;
}): Promise<{
  ads: RealAdRecord[];
  source?: 'apify';
  cachedAt?: number;
  fromCache?: boolean;
  staleFallback?: boolean;
  creditsDeducted?: number;
  remainingCredits?: number;
  dailyPaidSearches?: DailyPaidSearchSummary | null;
  message?: string;
  error?: string;
}> {
  const { user, isAdmin = false, query, country, platform, category, dialect, synonyms, limit = 30 } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const safeLimit = Math.min(30, Math.max(1, Math.floor(Number(limit) || 30)));

  if (!isAdmin) {
    if (sub.isSuspended) {
      return { ads: [], error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' };
    }
    if (!sub.isPaidActive) {
      return {
        ads: [],
        error: sub.isExpired ? 'باقتك خلصت، جدد عبر واتساب' : 'اشترك عبر واتساب عشان تشوف الإعلانات',
      };
    }
  }

  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { ads: [], error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }

  let response: Response;
  try {
    response = await fetch('/api/ads/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query,
        country,
        platform,
        category,
        dialect,
        synonyms,
        limit: safeLimit,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
    });
  } catch {
    return { ads: [], error: FRIENDLY_LOAD_ERROR_AR };
  }

  const { data: parsedData, isHtmlOrInvalid } = await safeReadJson<{
    ads?: RealAdRecord[];
    source?: 'apify';
    cachedAt?: number;
    fromCache?: boolean;
    staleFallback?: boolean;
    creditsDeducted?: number;
    remainingCredits?: number;
    dailyPaidSearches?: DailyPaidSearchSummary | null;
    message?: string;
    error?: string;
  }>(response);

  const data = parsedData || {};

  if (!response.ok || isHtmlOrInvalid) {
    return {
      ads: [],
      staleFallback: Boolean(data.staleFallback),
      creditsDeducted: data.creditsDeducted ?? 0,
      remainingCredits: data.remainingCredits,
      dailyPaidSearches: data.dailyPaidSearches,
      error: sanitizeUserErrorMessage(data.error, FRIENDLY_LOAD_ERROR_AR),
    };
  }

  const realAds = (Array.isArray(data.ads) ? data.ads : []).slice(0, 30);
  if (!data.staleFallback && realAds.length > 0) {
    void persistAdsToFirestoreInBackground(user.uid, realAds);
  }

  return {
    ads: realAds,
    source: data.source,
    cachedAt: data.cachedAt,
    fromCache: data.fromCache,
    staleFallback: Boolean(data.staleFallback),
    creditsDeducted: data.creditsDeducted ?? 0,
    remainingCredits: data.remainingCredits,
    dailyPaidSearches: data.dailyPaidSearches,
    message: data.message,
  };
}

export async function discoverLiveProductSynonyms(params: {
  query: string;
  dialect: ArabDialect;
  signal?: AbortSignal;
}): Promise<string[]> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) return [];
  try {
    const res = await fetch('/api/ads/synonyms', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query: params.query,
        dialect: params.dialect,
      }),
      signal: params.signal,
    });
    if (!res.ok) return [];
    const { data } = await safeReadJson<{ synonyms?: string[] }>(res);
    return Array.isArray(data?.synonyms) ? data.synonyms : [];
  } catch {
    return [];
  }
}

export interface ClientCreditLogEntry {
  id: string;
  type: 'saturation' | 'search' | 'ai';
  message: string;
  creditsDeducted: number;
  remainingCredits?: number;
  unlimited?: boolean;
  product?: string;
  countries?: string[];
  totalAds?: number;
  createdAt: string;
}

export async function fetchCreditLogs(params: {
  user: UserProfile;
  limit?: number;
}): Promise<ClientCreditLogEntry[]> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) return [];
  const qs = new URLSearchParams({
    userId: params.user.user_id || '',
    limit: String(params.limit ?? 30),
  });
  try {
    const res = await fetch(`/api/credits/logs?${qs.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const { data } = await safeReadJson<{ ok?: boolean; logs?: ClientCreditLogEntry[] }>(res);
    return Array.isArray(data?.logs) ? data.logs : [];
  } catch {
    return [];
  }
}

export interface SaturationBreakdownClientItem {
  countryCode: string;
  countryNameAr: string;
  countryNameEn: string;
  adCount: number;
  creditsUsed: number;
  saturationPercent: number;
  level: 'opportunity' | 'crowded' | 'saturated';
  labelAr: string;
  labelEn: string;
}

export type StartSaturationClientResponse =
  | {
      ok: false;
      code?: string;
      error: string;
      remainingCredits?: number;
      maxCost?: number;
    }
  | {
      ok: true;
      fromCache: true;
      cachedAt: number;
      ageHours: number;
      product: string;
      selectedCountries: string[];
      breakdown: SaturationBreakdownClientItem[];
      totalAds: number;
      totalCredits: number;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
    }
  | {
      ok: true;
      fromCache: false;
      scanId: string;
      product: string;
      selectedCountries: string[];
      synonyms: string[];
      maxCost: number;
      remainingCredits: number;
      unlimited: boolean;
    };

export async function startSaturationCalculatorScan(params: {
  user: UserProfile;
  isAdmin?: boolean;
  query: string;
  selectedCountries: string[];
  dialect?: string;
  synonyms?: string[];
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<StartSaturationClientResponse> {
  const {
    user,
    isAdmin = false,
    query,
    selectedCountries,
    dialect = 'all',
    synonyms = [],
    forceRefresh = false,
    signal,
  } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);

  if (!isAdmin) {
    if (sub.isSuspended) {
      return { ok: false, error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب' };
    }
    if (!sub.isPaidActive) {
      return {
        ok: false,
        error: sub.isExpired ? 'باقتك خلصت، جدد عبر واتساب' : 'اشترك عبر واتساب عشان تشوف الإعلانات',
      };
    }
  }

  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }

  let response: Response;
  try {
    response = await fetch('/api/ads/saturation/start', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query,
        selectedCountries,
        dialect,
        synonyms,
        forceRefresh,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return { ok: false, error: FRIENDLY_LOAD_ERROR_AR };
  }

  const { data, isHtmlOrInvalid } = await safeReadJson<
    StartSaturationClientResponse & { error?: string }
  >(response);

  if (isHtmlOrInvalid || !data) {
    return { ok: false, error: FRIENDLY_LOAD_ERROR_AR };
  }

  if (!response.ok || !data.ok) {
    const errObj = data as { code?: string; error?: string; remainingCredits?: number; maxCost?: number };
    return {
      ok: false,
      code: errObj.code,
      error: errObj.error || FRIENDLY_LOAD_ERROR_AR,
      remainingCredits: errObj.remainingCredits,
      maxCost: errObj.maxCost,
    };
  }

  return data;
}

export async function scanSaturationCountryStep(params: {
  user: UserProfile;
  isAdmin?: boolean;
  scanId: string;
  country: string;
  signal?: AbortSignal;
}): Promise<{
  verified: boolean;
  retryable?: boolean;
  country: string;
  adCount: number;
  creditsCost: number;
  saturationPercent: number;
  ads: RealAdRecord[];
  error?: string;
}> {
  const { user, isAdmin = false, scanId, country, signal } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return {
      verified: false,
      retryable: false,
      country,
      adCount: 0,
      creditsCost: 0,
      saturationPercent: 0,
      ads: [],
      error: 'يرجى تسجيل الدخول بحساب Google أولاً',
    };
  }

  let response: Response;
  try {
    response = await fetch('/api/ads/saturation/country', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        scanId,
        country,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return {
      verified: false,
      retryable: true,
      country,
      adCount: 0,
      creditsCost: 0,
      saturationPercent: 0,
      ads: [],
      error: 'جاري المحاولة...',
    };
  }

  const { data, isHtmlOrInvalid } = await safeReadJson<{
    ok?: boolean;
    verified?: boolean;
    retryable?: boolean;
    country?: string;
    adCount?: number;
    creditsCost?: number;
    saturationPercent?: number;
    ads?: RealAdRecord[];
    error?: string;
  }>(response);

  if (!response.ok || isHtmlOrInvalid || !data || !data.verified) {
    return {
      verified: false,
      retryable: response.status >= 500 || Boolean(data?.retryable) || isHtmlOrInvalid,
      country,
      adCount: 0,
      creditsCost: 0,
      saturationPercent: 0,
      ads: [],
      error: sanitizeUserErrorMessage(data?.error, 'جاري المحاولة...'),
    };
  }

  const realAds = (Array.isArray(data.ads) ? data.ads : []).slice(0, 50);
  if (realAds.length > 0) {
    void persistAdsToFirestoreInBackground(user.uid, realAds.slice(0, 15));
  }

  return {
    verified: true,
    country,
    adCount: typeof data.adCount === 'number' ? data.adCount : realAds.length,
    creditsCost: typeof data.creditsCost === 'number' ? data.creditsCost : 0,
    saturationPercent: typeof data.saturationPercent === 'number' ? data.saturationPercent : 0,
    ads: realAds,
  };
}

export async function finalizeSaturationCalculatorScan(params: {
  user: UserProfile;
  isAdmin?: boolean;
  scanId: string;
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  cachedAt?: number;
  product?: string;
  selectedCountries?: string[];
  breakdown?: SaturationBreakdownClientItem[];
  totalAds?: number;
  totalCredits?: number;
  creditsDeducted?: number;
  remainingCredits?: number;
  unlimited?: boolean;
  creditLogEntry?: ClientCreditLogEntry | null;
  error?: string;
}> {
  const { user, isAdmin = false, scanId, signal } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }

  try {
    const response = await fetch('/api/ads/saturation/finalize', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        scanId,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
      signal,
    });

    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      cachedAt?: number;
      product?: string;
      selectedCountries?: string[];
      breakdown?: SaturationBreakdownClientItem[];
      totalAds?: number;
      totalCredits?: number;
      creditsDeducted?: number;
      remainingCredits?: number;
      unlimited?: boolean;
      creditLogEntry?: ClientCreditLogEntry | null;
      error?: string;
    }>(response);

    if (!response.ok || isHtmlOrInvalid || !data || !data.ok) {
      return {
        ok: false,
        remainingCredits: data?.remainingCredits,
        error: data?.error || FRIENDLY_LOAD_ERROR_AR,
      };
    }

    return {
      ok: true,
      cachedAt: data.cachedAt,
      product: data.product,
      selectedCountries: data.selectedCountries,
      breakdown: data.breakdown,
      totalAds: data.totalAds,
      totalCredits: data.totalCredits,
      creditsDeducted: data.creditsDeducted,
      remainingCredits: data.remainingCredits,
      unlimited: data.unlimited,
      creditLogEntry: data.creditLogEntry,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return { ok: false, error: FRIENDLY_LOAD_ERROR_AR };
  }
}

export async function fetchRealAdsForTrendPredictor(countryCode: string): Promise<RealAdDoc[]> {
  const activeUid = auth.currentUser?.uid;
  if (!activeUid) return [];

  const cleanCountry = String(countryCode || TREND_ALL_COUNTRIES_CODE).trim().toUpperCase();
  const q = query(collection(db, 'ads'), where('userId', '==', activeUid), limit(500));

  try {
    const snap = await getDocs(q);
    const docs = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RealAdDoc, 'id'>),
    }));
    const owned = filterRecordsByOwner(docs, activeUid);
    if (cleanCountry === TREND_ALL_COUNTRIES_CODE) {
      return owned;
    }
    return owned.filter((ad) => String(ad.country || '').trim().toUpperCase() === cleanCountry);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(err, OperationType.LIST, 'ads');
    }
    return [];
  }
}

export async function calculateTrendForecastClient(params: {
  user: UserProfile;
  isAdmin?: boolean;
  country: string;
  cachedAds?: RealAdDoc[];
}): Promise<
  | {
      ok: true;
      result: RealTrendCalculationResult;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      creditLogEntry: ClientCreditLogEntry | null;
    }
  | {
      ok: false;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    }
> {
  const { user, isAdmin = false, country, cachedAds = [] } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);

  if (!isAdmin) {
    if (sub.isSuspended) {
      return {
        ok: false,
        error: 'تم إيقاف حسابك من الإدارة، تواصل معنا عبر واتساب',
        creditsDeducted: 0,
      };
    }
    if (user.plan === 'NONE') {
      return {
        ok: false,
        error: 'اشترك عبر واتساب عشان تفتح توقع التريند',
        creditsDeducted: 0,
      };
    }
    if (!sub.isPaidActive || sub.isExpired) {
      return {
        ok: false,
        error: 'باقتك خلصت، جدد عبر واتساب',
        creditsDeducted: 0,
      };
    }
  }

  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return {
      ok: false,
      error: 'يرجى إعادة تسجيل الدخول بحساب Google',
      creditsDeducted: 0,
    };
  }

  // Query all matching real ads directly from Firestore + merge with live session ads
  const freshDbAds = await fetchRealAdsForTrendPredictor(country).catch(() => [] as RealAdDoc[]);
  const combinedClientAds = mergeAndDedupeAds(freshDbAds, cachedAds).slice(0, 500);

  let response: Response;
  try {
    response = await fetch('/api/trends/calculate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        country,
        ads: combinedClientAds,
        plan: sub.effectivePlan,
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
        userId: user.user_id || '',
      }),
    });
  } catch {
    return {
      ok: false,
      error: FRIENDLY_LOAD_ERROR_AR,
      creditsDeducted: 0,
    };
  }

  const { data, isHtmlOrInvalid } = await safeReadJson<{
    ok?: boolean;
    result?: RealTrendCalculationResult;
    creditsDeducted?: number;
    remainingCredits?: number;
    unlimited?: boolean;
    creditLogEntry?: ClientCreditLogEntry | null;
    error?: string;
  }>(response);

  if (!response.ok || isHtmlOrInvalid || !data || !data.ok || !data.result) {
    return {
      ok: false,
      error: sanitizeUserErrorMessage(data?.error, FRIENDLY_LOAD_ERROR_AR),
      creditsDeducted: 0,
      remainingCredits: data?.remainingCredits,
    };
  }

  if (data.result.status === 'ok') {
    try {
      const currentUid = auth.currentUser?.uid;
      if (currentUid && currentUid === user.uid) {
        await addDoc(
          collection(db, 'ai_usage'),
          stampOwnerFields(
            {
              user_gmail: user.gmail,
              feature: 'trend_predictor',
              ai_used: 'gemini-3-8-flash',
              tokens: data.result.totalAdsAnalyzed * 10,
              cost: data.creditsDeducted ?? TREND_PREDICTOR_CREDIT_COST,
              status: 'success',
              dialect: country,
              created_at: serverTimestamp(),
            },
            currentUid
          )
        );
      }
    } catch {
      // non-fatal usage logging
    }
  }

  return {
    ok: true,
    result: data.result,
    creditsDeducted: data.creditsDeducted ?? 0,
    remainingCredits: data.remainingCredits ?? user.ai_credits,
    unlimited: Boolean(data.unlimited),
    creditLogEntry: data.creditLogEntry || null,
  };
}

export async function authorizeCompetitorFollowClient(params: {
  user: UserProfile;
  isAdmin?: boolean;
  competitorName: string;
  currentCount: number;
  existingNames: string[];
}): Promise<
  | {
      ok: true;
      creditsCost: number;
      remainingCredits: number;
      unlimited: boolean;
    }
  | {
      ok: false;
      error: string;
      remainingCredits?: number;
    }
> {
  const { user, isAdmin = false, competitorName, currentCount, existingNames } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }

  try {
    const response = await fetch('/api/competitors/follow-check', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        competitorName,
        currentCount,
        existingNames,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
    });

    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      creditsCost?: number;
      remainingCredits?: number;
      unlimited?: boolean;
      error?: string;
    }>(response);

    if (!response.ok || isHtmlOrInvalid || !data || !data.ok) {
      return {
        ok: false,
        error: sanitizeUserErrorMessage(data?.error, FRIENDLY_LOAD_ERROR_AR),
        remainingCredits: data?.remainingCredits,
      };
    }

    return {
      ok: true,
      creditsCost: data.creditsCost ?? 0.2,
      remainingCredits: data.remainingCredits ?? user.ai_credits,
      unlimited: Boolean(data.unlimited),
    };
  } catch {
    return { ok: false, error: FRIENDLY_LOAD_ERROR_AR };
  }
}

export async function commitCompetitorFollowClient(params: {
  user: UserProfile;
  isAdmin?: boolean;
  competitorName: string;
  country: string;
  currentCount: number;
  adCount?: number;
}): Promise<
  | {
      ok: true;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      message: string;
      creditLogEntry: ClientCreditLogEntry | null;
    }
  | {
      ok: false;
      error: string;
      remainingCredits?: number;
    }
> {
  const { user, isAdmin = false, competitorName, country, currentCount, adCount } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }

  try {
    const response = await fetch('/api/competitors/follow-commit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        competitorName,
        country,
        currentCount,
        adCount,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
    });

    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      creditsDeducted?: number;
      remainingCredits?: number;
      unlimited?: boolean;
      message?: string;
      creditLogEntry?: ClientCreditLogEntry | null;
      error?: string;
    }>(response);

    if (!response.ok || isHtmlOrInvalid || !data || !data.ok) {
      return {
        ok: false,
        error: sanitizeUserErrorMessage(data?.error, FRIENDLY_LOAD_ERROR_AR),
        remainingCredits: data?.remainingCredits,
      };
    }

    return {
      ok: true,
      creditsDeducted: data.creditsDeducted ?? 0,
      remainingCredits: data.remainingCredits ?? user.ai_credits,
      unlimited: Boolean(data.unlimited),
      message: data.message || '',
      creditLogEntry: data.creditLogEntry || null,
    };
  } catch {
    return { ok: false, error: FRIENDLY_LOAD_ERROR_AR };
  }
}

export async function searchSuppliersClient(params: {
  user: UserProfile;
  isAdmin?: boolean;
  productName: string;
  countryCode: string;
}): Promise<
  | {
      ok: true;
      productName: string;
      countryCode: string;
      countryNameAr: string;
      suppliers: DiscoveredSupplier[];
      alibabaFallbackUrl: string;
      emptyMessageAr: string | null;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      message: string;
      creditLogEntry: ClientCreditLogEntry | null;
    }
  | {
      ok: false;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    }
> {
  const { user, isAdmin = false, productName, countryCode } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return {
      ok: false,
      error: 'يرجى تسجيل الدخول بحساب Google أولاً',
      creditsDeducted: 0,
    };
  }

  try {
    const response = await fetch('/api/suppliers/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        productName,
        countryCode,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
    });

    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      productName?: string;
      countryCode?: string;
      countryNameAr?: string;
      suppliers?: DiscoveredSupplier[];
      alibabaFallbackUrl?: string;
      emptyMessageAr?: string | null;
      creditsDeducted?: number;
      remainingCredits?: number;
      unlimited?: boolean;
      message?: string;
      creditLogEntry?: ClientCreditLogEntry | null;
      error?: string;
    }>(response);

    if (!response.ok || isHtmlOrInvalid || !data || !data.ok) {
      return {
        ok: false,
        error: sanitizeUserErrorMessage(data?.error, FRIENDLY_LOAD_ERROR_AR),
        creditsDeducted: 0,
        remainingCredits: data?.remainingCredits,
      };
    }

    return {
      ok: true,
      productName: data.productName || productName,
      countryCode: data.countryCode || countryCode,
      countryNameAr: data.countryNameAr || '',
      suppliers: Array.isArray(data.suppliers) ? data.suppliers : [],
      alibabaFallbackUrl:
        data.alibabaFallbackUrl ||
        `https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(productName)}`,
      emptyMessageAr: data.emptyMessageAr || null,
      creditsDeducted: data.creditsDeducted ?? 0,
      remainingCredits: data.remainingCredits ?? user.ai_credits,
      unlimited: Boolean(data.unlimited),
      message: data.message || '',
      creditLogEntry: data.creditLogEntry || null,
    };
  } catch {
    return {
      ok: false,
      error: FRIENDLY_LOAD_ERROR_AR,
      creditsDeducted: 0,
    };
  }
}

export async function whiteLabelBillingClient(params: {
  user: UserProfile;
  isAdmin?: boolean;
  agencyName: string;
  alreadyActivated: boolean;
  mode: 'check' | 'commit';
}): Promise<
  | {
      ok: true;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      alreadyActivated?: boolean;
      message: string;
      creditLogEntry: ClientCreditLogEntry | null;
    }
  | {
      ok: false;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    }
> {
  const { user, isAdmin = false, agencyName, alreadyActivated, mode } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return {
      ok: false,
      error: 'يرجى تسجيل الدخول بحساب Google أولاً',
      creditsDeducted: 0,
    };
  }

  try {
    const response = await fetch('/api/agency/white-label-billing', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        agencyName,
        alreadyActivated,
        mode,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
    });

    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      creditsDeducted?: number;
      remainingCredits?: number;
      unlimited?: boolean;
      alreadyActivated?: boolean;
      message?: string;
      creditLogEntry?: ClientCreditLogEntry | null;
      error?: string;
    }>(response);

    if (!response.ok || isHtmlOrInvalid || !data || !data.ok) {
      return {
        ok: false,
        error: sanitizeUserErrorMessage(data?.error, FRIENDLY_LOAD_ERROR_AR),
        creditsDeducted: 0,
        remainingCredits: data?.remainingCredits,
      };
    }

    return {
      ok: true,
      creditsDeducted: data.creditsDeducted ?? 0,
      remainingCredits: data.remainingCredits ?? user.ai_credits,
      unlimited: Boolean(data.unlimited),
      alreadyActivated: Boolean(data.alreadyActivated),
      message: data.message || '',
      creditLogEntry: data.creditLogEntry || null,
    };
  } catch {
    return {
      ok: false,
      error: FRIENDLY_LOAD_ERROR_AR,
      creditsDeducted: 0,
    };
  }
}

export async function arabicPdfExportBillingClient(params: {
  user: UserProfile;
  isAdmin?: boolean;
  agencyName: string;
  mode: 'check' | 'commit';
}): Promise<
  | {
      ok: true;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      message: string;
      creditLogEntry: ClientCreditLogEntry | null;
    }
  | {
      ok: false;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    }
> {
  const { user, isAdmin = false, agencyName, mode } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return {
      ok: false,
      error: 'يرجى تسجيل الدخول بحساب Google أولاً',
      creditsDeducted: 0,
    };
  }

  try {
    const response = await fetch('/api/agency/pdf-export-billing', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        agencyName,
        mode,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
    });

    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      creditsDeducted?: number;
      remainingCredits?: number;
      unlimited?: boolean;
      message?: string;
      creditLogEntry?: ClientCreditLogEntry | null;
      error?: string;
    }>(response);

    if (!response.ok || isHtmlOrInvalid || !data || !data.ok) {
      return {
        ok: false,
        error: sanitizeUserErrorMessage(data?.error, FRIENDLY_LOAD_ERROR_AR),
        creditsDeducted: 0,
        remainingCredits: data?.remainingCredits,
      };
    }

    return {
      ok: true,
      creditsDeducted: data.creditsDeducted ?? 0,
      remainingCredits: data.remainingCredits ?? user.ai_credits,
      unlimited: Boolean(data.unlimited),
      message: data.message || '',
      creditLogEntry: data.creditLogEntry || null,
    };
  } catch {
    return {
      ok: false,
      error: FRIENDLY_LOAD_ERROR_AR,
      creditsDeducted: 0,
    };
  }
}

export async function spyBillingClient(params: {
  user: UserProfile;
  isAdmin?: boolean;
  action: 'list_pages' | 'page_ads' | 'profile' | 'compare';
  targetLabel?: string;
  mode: 'check' | 'commit';
}): Promise<
  | {
      ok: true;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      message: string;
    }
  | {
      ok: false;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    }
> {
  const { user, isAdmin = false, action, targetLabel = '', mode } = params;
  const sub = resolveSubscriptionStatus(user, isAdmin);
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return {
      ok: false,
      error: 'يرجى تسجيل الدخول بحساب Google أولاً',
      creditsDeducted: 0,
    };
  }

  try {
    const response = await fetch('/api/spy/billing', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action,
        targetLabel,
        mode,
        plan: sub.effectivePlan,
        userId: user.user_id || '',
        aiCredits: sub.hasUnlimitedCredits ? 999999 : user.ai_credits,
        aiUnlimited: sub.hasUnlimitedCredits,
      }),
    });

    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      creditsDeducted?: number;
      remainingCredits?: number;
      unlimited?: boolean;
      message?: string;
      error?: string;
    }>(response);

    if (!response.ok || isHtmlOrInvalid || !data || !data.ok) {
      return {
        ok: false,
        error: sanitizeUserErrorMessage(data?.error, FRIENDLY_LOAD_ERROR_AR),
        creditsDeducted: 0,
        remainingCredits: data?.remainingCredits,
      };
    }

    return {
      ok: true,
      creditsDeducted: data.creditsDeducted ?? 0,
      remainingCredits: data.remainingCredits ?? user.ai_credits,
      unlimited: Boolean(data.unlimited),
      message: data.message || '',
    };
  } catch {
    return {
      ok: false,
      error: FRIENDLY_LOAD_ERROR_AR,
      creditsDeducted: 0,
    };
  }
}

export interface StoreProviderStatusMap {
  shopify: { configured: boolean; missingEnv: string[] };
  salla: { configured: boolean; missingEnv: string[] };
  zid: { configured: boolean; missingEnv: string[] };
  woocommerce: { configured: boolean; missingEnv: string[] };
}

export async function getMyStoreClient(): Promise<{
  ok: boolean;
  store: import('../utils/storeComparison').MyStoreSnapshot | null;
  providers?: StoreProviderStatusMap;
  redirectUri?: string;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, store: null, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }
  try {
    const res = await fetch('/api/stores/my', {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      store?: import('../utils/storeComparison').MyStoreSnapshot | null;
      providers?: StoreProviderStatusMap;
      redirectUri?: string;
      error?: string;
    }>(res);
    if (!res.ok || isHtmlOrInvalid || !data?.ok) {
      return { ok: false, store: null, error: data?.error || FRIENDLY_LOAD_ERROR_AR };
    }
    return {
      ok: true,
      store: data.store || null,
      providers: data.providers,
      redirectUri: data.redirectUri,
    };
  } catch {
    return { ok: false, store: null, error: FRIENDLY_LOAD_ERROR_AR };
  }
}

export async function getStoreOAuthUrlClient(params: {
  platform: 'shopify' | 'salla' | 'zid';
  shop?: string;
}): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }
  try {
    const qs = new URLSearchParams({ platform: params.platform });
    if (params.shop) qs.set('shop', params.shop);
    const res = await fetch(`/api/stores/oauth/url?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      url?: string;
      error?: string;
    }>(res);
    if (!res.ok || isHtmlOrInvalid || !data?.ok || !data.url) {
      return { ok: false, error: data?.error || 'تعذر بدء ربط OAuth حالياً' };
    }
    return { ok: true, url: data.url };
  } catch {
    return { ok: false, error: FRIENDLY_LOAD_ERROR_AR };
  }
}

export async function connectWooCommerceClient(params: {
  storeUrl: string;
  consumerKey: string;
  consumerSecret: string;
}): Promise<
  | { ok: true; store: import('../utils/storeComparison').MyStoreSnapshot }
  | { ok: false; error: string }
> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }
  try {
    const res = await fetch('/api/stores/connect-woocommerce', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      credentials: 'include',
      body: JSON.stringify(params),
    });
    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      store?: import('../utils/storeComparison').MyStoreSnapshot;
      error?: string;
    }>(res);
    if (!res.ok || isHtmlOrInvalid || !data?.ok || !data.store) {
      return { ok: false, error: data?.error || 'تعذر الاتصال بمتجر WooCommerce' };
    }
    return { ok: true, store: data.store };
  } catch {
    return { ok: false, error: FRIENDLY_LOAD_ERROR_AR };
  }
}

export async function syncMyStoreClient(): Promise<
  | { ok: true; store: import('../utils/storeComparison').MyStoreSnapshot }
  | { ok: false; error: string }
> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }
  try {
    const res = await fetch('/api/stores/sync', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      store?: import('../utils/storeComparison').MyStoreSnapshot;
      error?: string;
    }>(res);
    if (!res.ok || isHtmlOrInvalid || !data?.ok || !data.store) {
      return { ok: false, error: data?.error || 'تعذر مزامنة المتجر حالياً' };
    }
    return { ok: true, store: data.store };
  } catch {
    return { ok: false, error: FRIENDLY_LOAD_ERROR_AR };
  }
}

export async function disconnectMyStoreClient(): Promise<boolean> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) return false;
  try {
    const res = await fetch('/api/stores/disconnect', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function connectGenericApiStoreClient(params: {
  storeUrl: string;
  apiKey?: string;
  apiSecret?: string;
  platform: import('../utils/storeComparison').StorePlatformId;
  platformLabel?: string;
  currency?: string;
}): Promise<
  | { ok: true; store: import('../utils/storeComparison').MyStoreSnapshot }
  | { ok: false; error: string }
> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) {
    return { ok: false, error: 'يرجى تسجيل الدخول بحساب Google أولاً' };
  }
  try {
    const res = await fetch('/api/stores/connect-generic-api', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      credentials: 'include',
      body: JSON.stringify(params),
    });
    const { data, isHtmlOrInvalid } = await safeReadJson<{
      ok?: boolean;
      store?: import('../utils/storeComparison').MyStoreSnapshot;
      error?: string;
    }>(res);
    if (!res.ok || isHtmlOrInvalid || !data?.ok || !data.store) {
      return {
        ok: false,
        error: data?.error || 'لم نستطع الاتصال التلقائي، جرب الطريقة اليدوية',
      };
    }
    return { ok: true, store: data.store };
  } catch {
    return { ok: false, error: 'لم نستطع الاتصال التلقائي، جرب الطريقة اليدوية' };
  }
}


