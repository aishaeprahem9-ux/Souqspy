import { GoogleGenAI, Type } from '@google/genai';
import { getCache, setCache } from '../../lib/upstash.ts';
import {
  DUPLICATE_RECEIPT_MSG,
  OWNER_WHATSAPP_INTL,
  buildOwnerActivationAlertMessage,
  buildOwnerActivationWhatsappUrl,
  evaluateReceiptVerification,
  type ReceiptAIExtraction,
} from '../utils/paymentVerification.ts';
import { isSafeCloudinaryUrl } from './cloudinary.ts';
import type { CurrencyCode, PlanId } from '../utils/pricing.ts';

const RECEIPT_TTL_SECONDS = 180 * 24 * 60 * 60; // 180 days
const MAX_RECEIPT_DOWNLOAD_BYTES = 12 * 1024 * 1024;
const usedReceiptHashesMemory = new Set<string>();
const usedTxRefsMemory = new Set<string>();

export type WhatsAppAlertType =
  | 'complaint'
  | 'payment_activation'
  | 'plan_cancelled'
  | 'competitor_alert'
  | 'general_alert';

export function isValidReceiptHash(hash: string): boolean {
  return typeof hash === 'string' && /^[a-f0-9]{64}$/i.test(hash.trim());
}

export async function isReceiptAlreadyUsed(params: {
  receiptHash: string;
  txReference?: string | null;
}): Promise<boolean> {
  const cleanHash = params.receiptHash.trim().toLowerCase();
  if (usedReceiptHashesMemory.has(cleanHash)) {
    return true;
  }

  const cachedHash = await getCache<{ usedAt: number }>(`receipt:hash:${cleanHash}`).catch(() => null);
  if (cachedHash) {
    usedReceiptHashesMemory.add(cleanHash);
    return true;
  }

  const cleanTx = params.txReference?.trim().toLowerCase().replace(/\s+/g, '');
  if (cleanTx && cleanTx.length >= 5) {
    if (usedTxRefsMemory.has(cleanTx)) {
      return true;
    }
    const cachedTx = await getCache<{ usedAt: number }>(`receipt:tx:${cleanTx}`).catch(() => null);
    if (cachedTx) {
      usedTxRefsMemory.add(cleanTx);
      return true;
    }
  }

  return false;
}

export async function markReceiptAsUsed(params: {
  receiptHash: string;
  txReference?: string | null;
}): Promise<void> {
  const cleanHash = params.receiptHash.trim().toLowerCase();
  usedReceiptHashesMemory.add(cleanHash);
  await setCache(`receipt:hash:${cleanHash}`, { usedAt: Date.now() }, RECEIPT_TTL_SECONDS).catch(
    () => false
  );

  const cleanTx = params.txReference?.trim().toLowerCase().replace(/\s+/g, '');
  if (cleanTx && cleanTx.length >= 5) {
    usedTxRefsMemory.add(cleanTx);
    await setCache(`receipt:tx:${cleanTx}`, { usedAt: Date.now() }, RECEIPT_TTL_SECONDS).catch(
      () => false
    );
  }
}

export async function fetchCloudinaryReceiptAsBase64(params: {
  cloudinaryUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<{ base64: string; mimeType: string }> {
  const { cloudinaryUrl, fetchImpl = fetch } = params;
  if (!isSafeCloudinaryUrl(cloudinaryUrl)) {
    throw new Error('INVALID_CLOUDINARY_RECEIPT_URL');
  }

  const res = await fetchImpl(cloudinaryUrl, { method: 'GET' });
  if (!res.ok) {
    throw new Error(`CLOUDINARY_FETCH_HTTP_${res.status}`);
  }

  const contentTypeRaw = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const mimeType = contentTypeRaw.startsWith('image/') ? contentTypeRaw : 'image/jpeg';
  const arr = await res.arrayBuffer();
  if (!arr || arr.byteLength === 0) {
    throw new Error('EMPTY_CLOUDINARY_RECEIPT');
  }
  if (arr.byteLength > MAX_RECEIPT_DOWNLOAD_BYTES) {
    throw new Error('CLOUDINARY_RECEIPT_TOO_LARGE');
  }

  return {
    base64: Buffer.from(arr).toString('base64'),
    mimeType,
  };
}

export async function analyzeReceiptWithGemini(params: {
  apiKey: string | undefined;
  cloudinaryUrl: string;
  expectedAmount: number;
  expectedCurrency: CurrencyCode;
  expectedAmountEgp?: number | null;
  expectedAmountUsd?: number | null;
  selectedMethodName: string;
  selectedWalletNumber: string;
  selectedNetwork?: string;
  nowIso?: string;
  fetchImpl?: typeof fetch;
}): Promise<ReceiptAIExtraction> {
  const {
    apiKey,
    cloudinaryUrl,
    expectedAmount,
    expectedCurrency,
    expectedAmountEgp,
    expectedAmountUsd,
    selectedMethodName,
    selectedWalletNumber,
    selectedNetwork,
    nowIso = new Date().toISOString(),
    fetchImpl = fetch,
  } = params;

  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY_NOT_CONFIGURED');
  }

  const { base64: imageBase64, mimeType } = await fetchCloudinaryReceiptAsBase64({
    cloudinaryUrl,
    fetchImpl,
  });

  const ai = new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const egpLine =
    typeof expectedAmountEgp === 'number' && expectedAmountEgp > 0
      ? `${expectedAmountEgp} EGP`
      : expectedCurrency === 'EGP'
        ? `${expectedAmount} EGP`
        : '';
  const usdLine =
    typeof expectedAmountUsd === 'number' && expectedAmountUsd > 0
      ? ` أو ${expectedAmountUsd} USD (USDT / دولار أمريكي)`
      : expectedCurrency === 'USD'
        ? `${expectedAmount} USD`
        : '';
  const expectedAmountLabel =
    egpLine || usdLine ? `${egpLine}${usdLine}`.trim() : `${expectedAmount} ${expectedCurrency}`;

  const prompt = [
    'أنت مدقق مالي صارم تتحقق من صور إيصالات التحويل البنكي / المحافظ الإلكترونية / USDT لمنصة SouqSpy.',
    `الوقت الحالي للمراجعة (UTC): ${nowIso}`,
    `البيانات المتوقعة من العميل:`,
    `- المبلغ المطلوب بالضبط: ${expectedAmountLabel}`,
    `- وسيلة الدفع المختارة: ${selectedMethodName}`,
    selectedWalletNumber
      ? `- رقم / عنوان المحفظة المستلمة المتوقع: ${selectedWalletNumber}`
      : '- لم يحدد رقم محفظة للمقارنة؛ قارن اسم وسيلة الدفع فقط.',
    selectedNetwork ? `- شبكة التحويل المتوقعة: ${selectedNetwork}` : '',
    '',
    'افحص الصورة بتدقيق جنائي صارم جداً (سياسة رفض فوري عند أدنى شك 1%):',
    '1. هل الصورة إيصال تحويل كامل وأصلي 100% أم يبدو مفبركاً أو معدّلاً بالفوتوشوب؟',
    '2. استخرج: اسم المرسل (sender_name)، المبلغ الرقمي بالضبط والعملة (EGP أو USD/USDT)، رقم العملية/المرجع (transaction_reference)، وتاريخ ووقت التحويل بصيغة ISO-8601.',
    '3. افحص إذا كانت الصورة مقصوصة (is_cropped: أي حافة أو شريط علوي أو تفاصيل أسفل العملية مفقودة).',
    '4. افحص إذا كانت الصورة مبكسلة أو ضبابية أو منخفضة الدقة (is_pixelated_or_blurry).',
    '5. افحص أي علامات تعديل أو تلاعب (has_editing_signs: اختلاف خطوط الأرقام، ظلال غير طبيعية، آثار مسح/لصق، محاذاة غير متناسقة، ألوان غير طبيعية حول المبلغ أو التاريخ).',
    '6. قدّر نسبة الشك (suspicion_percent من 0 إلى 100، واجعلها 0 فقط إذا كانت الصورة سليمة 100%) ودرجة الثقة في الأصالة (authenticity_confidence من 0 إلى 100، واجعلها 100 فقط إذا كنت متأكداً 100%).',
    '7. تحقق أن التحويل حديث (خلال آخر 48 ساعة من الوقت الحالي).',
    '8. لا تخترع أي أرقام أو أسماء غير موجودة في الصورة.',
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      is_clear_receipt: { type: Type.BOOLEAN },
      sender_name: { type: Type.STRING, nullable: true },
      extracted_amount: { type: Type.NUMBER, nullable: true },
      extracted_currency: { type: Type.STRING, nullable: true },
      extracted_datetime_iso: { type: Type.STRING, nullable: true },
      is_recent_transfer: { type: Type.BOOLEAN },
      extracted_method: { type: Type.STRING, nullable: true },
      extracted_destination: { type: Type.STRING, nullable: true },
      extracted_network: { type: Type.STRING, nullable: true },
      transaction_reference: { type: Type.STRING, nullable: true },
      is_cropped: { type: Type.BOOLEAN },
      is_pixelated_or_blurry: { type: Type.BOOLEAN },
      has_editing_signs: { type: Type.BOOLEAN },
      suspicion_percent: { type: Type.NUMBER },
      authenticity_confidence: { type: Type.NUMBER },
      analysis_summary_ar: { type: Type.STRING },
    },
    required: [
      'is_clear_receipt',
      'is_recent_transfer',
      'is_cropped',
      'is_pixelated_or_blurry',
      'has_editing_signs',
      'suspicion_percent',
      'authenticity_confidence',
      'analysis_summary_ar',
    ],
  };

  let rawText = '';
  let lastErr: unknown = null;
  for (const modelName of ['gemini-2.5-flash', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
      rawText = (response.text ?? '{}').trim();
      if (rawText) break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!rawText) {
    const coarenaKey =
      process.env.COARENA_API_KEY?.trim() ||
      process.env.CO_ARENA_API_KEY?.trim() ||
      process.env.CORINA_API_KEY?.trim();
    if (coarenaKey) {
      for (const modelId of ['gemini-3-8-flash', 'deepseek-v4-1-flash-1017'] as const) {
        try {
          const coRes = await fetchImpl('https://coarena.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${coarenaKey}`,
            },
            body: JSON.stringify({
              model: modelId,
              response_format: { type: 'json_object' },
              messages: [
                {
                  role: 'user',
                  content: [
                    { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
                    {
                      type: 'text',
                      text: `${prompt}\n\nأرجع النتيجة بصيغة JSON فقط بالحقول: is_clear_receipt, extracted_amount, extracted_currency, extracted_datetime_iso, is_recent_transfer, extracted_method, extracted_destination, extracted_network, transaction_reference, analysis_summary_ar`,
                    },
                  ],
                },
              ],
            }),
          });
          if (coRes.ok) {
            const coJson = (await coRes.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const text = coJson.choices?.[0]?.message?.content?.trim();
            if (text) {
              rawText = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
              break;
            }
          }
        } catch (coErr) {
          lastErr = coErr;
        }
      }
    }
  }

  if (!rawText) {
    throw lastErr instanceof Error ? lastErr : new Error('RECEIPT_VISION_UNAVAILABLE');
  }

  const parsed = JSON.parse(rawText) as Partial<ReceiptAIExtraction>;

  return {
    is_clear_receipt: Boolean(parsed.is_clear_receipt),
    extracted_amount:
      typeof parsed.extracted_amount === 'number' && Number.isFinite(parsed.extracted_amount)
        ? parsed.extracted_amount
        : null,
    extracted_currency:
      typeof parsed.extracted_currency === 'string' ? parsed.extracted_currency : null,
    extracted_datetime_iso:
      typeof parsed.extracted_datetime_iso === 'string' ? parsed.extracted_datetime_iso : null,
    is_recent_transfer: Boolean(parsed.is_recent_transfer),
    extracted_method:
      typeof parsed.extracted_method === 'string' ? parsed.extracted_method : null,
    extracted_destination:
      typeof parsed.extracted_destination === 'string' ? parsed.extracted_destination : null,
    extracted_network:
      typeof parsed.extracted_network === 'string' ? parsed.extracted_network : null,
    transaction_reference:
      typeof parsed.transaction_reference === 'string' ? parsed.transaction_reference : null,
    analysis_summary_ar:
      typeof parsed.analysis_summary_ar === 'string'
        ? parsed.analysis_summary_ar
        : 'تمت مراجعة الإيصال',
  };
}

export async function dispatchOwnerWhatsappWebhook(params: {
  type: WhatsAppAlertType;
  message: string;
  metadata?: Record<string, unknown>;
  fetchImpl?: typeof fetch;
}): Promise<{ deliveredViaWebhook: boolean }> {
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    return { deliveredViaWebhook: false };
  }

  let parsedWebhook: URL;
  try {
    parsedWebhook = new URL(webhookUrl);
    if (parsedWebhook.protocol !== 'https:' && parsedWebhook.protocol !== 'http:') {
      return { deliveredViaWebhook: false };
    }
  } catch {
    return { deliveredViaWebhook: false };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const secret = process.env.WHATSAPP_WEBHOOK_SECRET?.trim();
  if (secret) {
    headers.Authorization = `Bearer ${secret}`;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetchFn(parsedWebhook.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        to: OWNER_WHATSAPP_INTL,
        type: params.type,
        message: params.message,
        metadata: params.metadata || {},
        sent_at: new Date().toISOString(),
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return { deliveredViaWebhook: res.ok };
  } catch {
    return { deliveredViaWebhook: false };
  }
}

export async function verifyAndProcessReceipt(params: {
  receiptHash: string;
  cloudinaryUrl: string;
  publicId?: string;
  uploadedAt?: string;
  plan: PlanId;
  currency: CurrencyCode;
  expectedAmount: number;
  expectedAmountEgp?: number | null;
  expectedAmountUsd?: number | null;
  ownerUsdRate?: number | null;
  selectedMethod: {
    id: string;
    name: string;
    wallet_number: string;
    network?: string;
  };
  userName: string;
  userId: string;
  analyzeFn?: typeof analyzeReceiptWithGemini;
  webhookDispatchFn?: typeof dispatchOwnerWhatsappWebhook;
}): Promise<{
  approved: boolean;
  duplicate?: boolean;
  userMessage: string;
  reason: string;
  grantedPlan?: PlanId;
  downgradedFromSelected?: boolean;
  matchedAmount?: number;
  matchedCurrency?: CurrencyCode;
  extraction?: ReceiptAIExtraction;
  transferTimeDisplay?: string;
  ownerWhatsappUrl?: string;
  deliveredViaWebhook?: boolean;
}> {
  if (!isSafeCloudinaryUrl(params.cloudinaryUrl)) {
    return {
      approved: false,
      userMessage: 'يجب رفع اسكرين الدفع عبر Cloudinary أولاً',
      reason: 'invalid_cloudinary_url',
    };
  }

  const cleanHash = params.receiptHash.trim().toLowerCase();
  if (!isValidReceiptHash(cleanHash)) {
    return {
      approved: false,
      userMessage: 'بصمة الصورة غير صالحة، يرجى إعادة اختيار الصورة',
      reason: 'invalid_receipt_hash',
    };
  }

  const alreadyUsedHash = await isReceiptAlreadyUsed({ receiptHash: cleanHash });
  if (alreadyUsedHash) {
    return {
      approved: false,
      duplicate: true,
      userMessage: DUPLICATE_RECEIPT_MSG,
      reason: 'duplicate_receipt_hash',
    };
  }

  const analyzer = params.analyzeFn ?? analyzeReceiptWithGemini;
  const extraction = await analyzer({
    apiKey: process.env.GEMINI_API_KEY,
    cloudinaryUrl: params.cloudinaryUrl,
    expectedAmount: params.expectedAmount,
    expectedCurrency: params.currency,
    expectedAmountEgp: params.expectedAmountEgp,
    expectedAmountUsd: params.expectedAmountUsd,
    selectedMethodName: params.selectedMethod.name,
    selectedWalletNumber: params.selectedMethod.wallet_number,
    selectedNetwork: params.selectedMethod.network,
  });

  if (extraction.transaction_reference) {
    const duplicateTx = await isReceiptAlreadyUsed({
      receiptHash: cleanHash,
      txReference: extraction.transaction_reference,
    });
    if (duplicateTx) {
      await markReceiptAsUsed({ receiptHash: cleanHash });
      return {
        approved: false,
        duplicate: true,
        userMessage: DUPLICATE_RECEIPT_MSG,
        reason: 'duplicate_transaction_reference',
        extraction,
      };
    }
  }

  const evaluation = evaluateReceiptVerification({
    extraction,
    selectedPlan: params.plan,
    ownerUsdRate: params.ownerUsdRate,
    expectedAmount: params.expectedAmount,
    expectedCurrency: params.currency,
    expectedAmountEgp: params.expectedAmountEgp,
    expectedAmountUsd: params.expectedAmountUsd,
    selectedMethod: params.selectedMethod,
  });

  await markReceiptAsUsed({
    receiptHash: cleanHash,
    txReference: evaluation.approved ? extraction.transaction_reference : null,
  });

  if (!evaluation.approved) {
    const fraudAlertMsg = [
      '🚨 تحذير: محاولة نصب محتملة في إيصال دفع - SouqSpy',
      `- المستخدم: ${params.userName} (${params.userId})`,
      `- الباقة المطلوبة: ${params.plan}`,
      `- المبلغ المتوقع: ${params.expectedAmount} ${params.currency}`,
      `- الوسيلة: ${params.selectedMethod.name}`,
      `- سبب الرفض: ${evaluation.reason}`,
      typeof extraction.suspicion_percent === 'number'
        ? `- نسبة الشك: ${extraction.suspicion_percent}%`
        : '',
      extraction.sender_name ? `- اسم المرسل المستخرج: ${extraction.sender_name}` : '',
      extraction.transaction_reference ? `- رقم العملية: ${extraction.transaction_reference}` : '',
      `- رابط الاسكرين: ${params.cloudinaryUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const alertDispatcher = params.webhookDispatchFn ?? dispatchOwnerWhatsappWebhook;
    await alertDispatcher({
      type: 'general_alert',
      message: fraudAlertMsg,
      metadata: {
        fraud_alert: true,
        user_name: params.userName,
        user_id: params.userId,
        plan: params.plan,
        reason: evaluation.reason,
        suspicion_percent: extraction.suspicion_percent ?? null,
        authenticity_confidence: extraction.authenticity_confidence ?? null,
        cloudinary_url: params.cloudinaryUrl,
        receipt_hash: cleanHash,
      },
    }).catch(() => {});

    return {
      approved: false,
      userMessage: evaluation.userMessage,
      reason: evaluation.reason,
      extraction,
      transferTimeDisplay: evaluation.transferTimeDisplay,
    };
  }

  const grantedPlan: PlanId = evaluation.grantedPlan ?? params.plan;
  const finalPaidAmount = evaluation.matchedAmount ?? params.expectedAmount;
  const finalPaidCurrency = evaluation.matchedCurrency ?? params.currency;

  const ownerMessage = buildOwnerActivationAlertMessage({
    screenshotUrl: params.cloudinaryUrl,
    userName: params.userName,
    userId: params.userId,
    plan: grantedPlan,
    amount: finalPaidAmount,
    currency: finalPaidCurrency,
    methodName: params.selectedMethod.name,
    transferTime: evaluation.transferTimeDisplay,
  });
  const ownerWhatsappUrl = buildOwnerActivationWhatsappUrl({
    screenshotUrl: params.cloudinaryUrl,
    userName: params.userName,
    userId: params.userId,
    plan: grantedPlan,
    amount: finalPaidAmount,
    currency: finalPaidCurrency,
    methodName: params.selectedMethod.name,
    transferTime: evaluation.transferTimeDisplay,
  });

  const dispatcher = params.webhookDispatchFn ?? dispatchOwnerWhatsappWebhook;
  const webhookResult = await dispatcher({
    type: 'payment_activation',
    message: ownerMessage,
    metadata: {
      user_name: params.userName,
      user_id: params.userId,
      plan: grantedPlan,
      selected_plan: params.plan,
      downgraded: Boolean(evaluation.downgradedFromSelected),
      amount: finalPaidAmount,
      currency: finalPaidCurrency,
      method: params.selectedMethod.name,
      transfer_time: evaluation.transferTimeDisplay,
      cloudinary_url: params.cloudinaryUrl,
      public_id: params.publicId || null,
      uploaded_at: params.uploadedAt || null,
      receipt_hash: cleanHash,
    },
  });

  return {
    approved: true,
    userMessage: evaluation.userMessage,
    reason: evaluation.reason,
    grantedPlan,
    downgradedFromSelected: Boolean(evaluation.downgradedFromSelected),
    matchedAmount: finalPaidAmount,
    matchedCurrency: finalPaidCurrency,
    extraction,
    transferTimeDisplay: evaluation.transferTimeDisplay,
    ownerWhatsappUrl,
    deliveredViaWebhook: webhookResult.deliveredViaWebhook,
  };
}
