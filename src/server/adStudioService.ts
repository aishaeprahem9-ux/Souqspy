import { GoogleGenAI } from '@google/genai';
import { executeCoArenaChain, type ArabDialect } from './coarena';
import {
  AD_STUDIO_CREDIT_COST,
  appendCreditLog,
  checkCredits,
  getUpstashConfig,
  type CreditLogEntry,
  type PlanTier,
  type UpstashConfig,
} from '../../lib/upstash';
import {
  buildAdStudioPrompts,
  formatCreditsDecimal,
  formatStudioCreditLogMessage,
  parseAndValidateAdStudioResult,
  resolveCountryDialectSpec,
  type AdStudioAudience,
  type AdStudioOutput,
} from '../utils/adStudio';

export interface RunAdStudioParams {
  uid: string;
  email: string;
  userId?: string;
  plan: PlanTier;
  aiUnlimited: boolean;
  isAdmin: boolean;
  fallbackCredits?: number;
  productName: string;
  priceText?: string;
  targetCountry: string;
  dialectOverride?: string;
  keyBenefit?: string;
  targetAudience?: AdStudioAudience;
  coarenaApiKey?: string;
  geminiApiKey?: string;
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
  onSupabaseDeduct?: (amount: number) => Promise<void>;
  customAiRunner?: (input: {
    systemPrompt: string;
    userPrompt: string;
    dialect: ArabDialect;
  }) => Promise<{ content: string; providerUsed: string }>;
}

export type RunAdStudioResponse =
  | {
      ok: true;
      status: 200;
      output: AdStudioOutput;
      creditsDeducted: number;
      remainingCredits: number;
      unlimited: boolean;
      creditLogEntry: CreditLogEntry | null;
    }
  | {
      ok: false;
      status: 400 | 402 | 500 | 502;
      error: string;
      noCreditDeductedNotice: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    };

function mapCountryToCoArenaDialect(countryCode: string): ArabDialect {
  const upper = countryCode.toUpperCase();
  if (['SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'YE', 'IQ'].includes(upper)) return 'gulf';
  if (['MA', 'DZ', 'TN', 'MR'].includes(upper)) return 'moroccan';
  if (['JO', 'LB', 'SY', 'PS'].includes(upper)) return 'levantine';
  return 'egyptian';
}

function extractReadableErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : '';
  const trimmed = raw.trim();
  if (!trimmed) return 'خطأ غير معروف أثناء الاتصال بـ Gemini';
  // Try unpacking JSON error bodies returned by @google/genai SDK
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string; status?: string } };
      if (parsed?.error?.message) {
        return parsed.error.status
          ? `${parsed.error.status}: ${parsed.error.message}`
          : parsed.error.message;
      }
    } catch {
      // fall back to trimmed string
    }
  }
  return trimmed.length > 350 ? `${trimmed.slice(0, 350)}...` : trimmed;
}

function isFatalAuthOrKeyError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('401') ||
    lower.includes('403')
  );
}

async function generateWithGeminiFallback(params: {
  geminiApiKey: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ content: string; providerUsed: string }> {
  const ai = new GoogleGenAI({ apiKey: params.geminiApiKey });
  const models = [
    'gemini-2.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-4-hydrogen',
    'gemini-2.0-flash',
  ] as const;
  let lastError: unknown = null;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.userPrompt,
        config: {
          systemInstruction: params.systemPrompt,
          responseMimeType: 'application/json',
          temperature: 0.7,
        },
      });
      const text = typeof response.text === 'string' ? response.text.trim() : '';
      if (text) {
        return { content: text, providerUsed: `Gemini (${model})` };
      }
      lastError = new Error(`Gemini (${model}) returned an empty response.`);
    } catch (err) {
      lastError = err;
      const msg = extractReadableErrorMessage(err);
      if (isFatalAuthOrKeyError(msg)) {
        throw new Error(msg);
      }
    }
  }

  throw new Error(extractReadableErrorMessage(lastError));
}

export async function runAdStudioGeneration(params: RunAdStudioParams): Promise<RunAdStudioResponse> {
  const productName = String(params.productName || '').trim();
  if (!productName) {
    return {
      ok: false,
      status: 400,
      error: 'أدخل اسم المنتج أو الفكرة أولاً',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
    };
  }

  const priceText = String(params.priceText || '').trim();
  const targetCountry = String(params.targetCountry || 'EG').trim();
  const dialectOverride = typeof params.dialectOverride === 'string' && params.dialectOverride.trim()
    ? params.dialectOverride.trim()
    : undefined;
  const keyBenefit = String(params.keyBenefit || '').trim();
  const targetAudience: AdStudioAudience =
    params.targetAudience === 'women' || params.targetAudience === 'men'
      ? params.targetAudience
      : 'all';

  const spec = resolveCountryDialectSpec(targetCountry, dialectOverride);
  const upstashCfg = params.upstashConfig !== undefined ? params.upstashConfig : getUpstashConfig();
  const fetchImpl = params.fetchImpl || fetch;

  // 1. Pre-check credits BEFORE running any AI call (0 credits touched on insufficient balance)
  const preCheck = await checkCredits({
    userId: params.userId,
    plan: params.plan,
    aiUnlimited: params.aiUnlimited,
    isAdmin: params.isAdmin,
    fallbackCredits: params.fallbackCredits,
    amount: AD_STUDIO_CREDIT_COST,
    requiredCredits: AD_STUDIO_CREDIT_COST,
    allowPartialOnExhaust: false,
    deduct: false,
    config: upstashCfg,
    fetchImpl,
  });

  if (!preCheck.allowed) {
    return {
      ok: false,
      status: 402,
      error: `رصيدك الحالي (${formatCreditsDecimal(preCheck.remainingCredits)}) غير كافٍ لهذه التوليدة (${AD_STUDIO_CREDIT_COST} كريديت مطلوبة). جدد باقتك عبر واتساب`,
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
      remainingCredits: preCheck.remainingCredits,
    };
  }

  // 2. Build strict target-country dialect prompt
  const { systemPrompt, userPrompt } = buildAdStudioPrompts({
    productName,
    priceText,
    targetCountry: spec.countryCode,
    dialectOverride,
    keyBenefit,
    targetAudience,
  });
  const coArenaDialect = mapCountryToCoArenaDialect(spec.countryCode);

  let validatedOutput: AdStudioOutput | null = null;
  let lastAiError: string | null = null;

  if (params.customAiRunner) {
    try {
      const customRes = await params.customAiRunner({
        systemPrompt,
        userPrompt,
        dialect: coArenaDialect,
      });
      validatedOutput = parseAndValidateAdStudioResult({
        rawContent: customRes.content,
        productName,
        priceText,
        targetCountry: spec.countryCode,
        dialectOverride,
        keyBenefit,
        targetAudience,
        providerUsed: customRes.providerUsed,
      });
      if (!validatedOutput) {
        lastAiError = 'الرد الراجع من الذكاء الاصطناعي غير مطابق للصيغة المطلوبة';
      }
    } catch (err) {
      validatedOutput = null;
      lastAiError = extractReadableErrorMessage(err);
    }
  } else {
    const hasCoArenaKey = Boolean(params.coarenaApiKey && params.coarenaApiKey.trim());
    const hasGeminiKey = Boolean(params.geminiApiKey && params.geminiApiKey.trim());

    if (!hasCoArenaKey && !hasGeminiKey) {
      return {
        ok: false,
        status: 500,
        error: 'المفتاح مش متظبط على Railway',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
        remainingCredits: preCheck.unlimited ? undefined : preCheck.remainingCredits,
      };
    }

    // Attempt 1: CoArena Chain (if configured)
    if (hasCoArenaKey) {
      try {
        const coRes = await executeCoArenaChain({
          apiKey: params.coarenaApiKey!.trim(),
          systemPrompt,
          userPrompt,
          dialect: coArenaDialect,
          fetchImpl,
          timeoutMs: 12000,
          totalDeadlineMs: 18000,
          maxTokens: 3200,
        });
        validatedOutput = parseAndValidateAdStudioResult({
          rawContent: coRes.content,
          productName,
          priceText,
          targetCountry: spec.countryCode,
          dialectOverride,
          keyBenefit,
          targetAudience,
          providerUsed: coRes.ui_label_en,
        });
        if (!validatedOutput) {
          lastAiError = 'الرد الراجع من CoArena غير مطابق للصيغة المطلوبة';
        }
      } catch (err) {
        validatedOutput = null;
        lastAiError = extractReadableErrorMessage(err);
      }
    }

    // Attempt 2: Real Gemini SDK (@google/genai) reading GEMINI_API_KEY from process.env
    if (!validatedOutput && hasGeminiKey) {
      try {
        const gemRes = await generateWithGeminiFallback({
          geminiApiKey: params.geminiApiKey!.trim(),
          systemPrompt,
          userPrompt,
        });
        validatedOutput = parseAndValidateAdStudioResult({
          rawContent: gemRes.content,
          productName,
          priceText,
          targetCountry: spec.countryCode,
          dialectOverride,
          keyBenefit,
          targetAudience,
          providerUsed: gemRes.providerUsed,
        });
        if (!validatedOutput) {
          lastAiError = 'الرد الراجع من Gemini غير مطابق للصيغة المطلوبة';
        }
      } catch (err) {
        validatedOutput = null;
        lastAiError = extractReadableErrorMessage(err);
      }
    }
  }

  // Strict failure guarantee: NEVER deduct credits if generation or validation failed
  if (!validatedOutput) {
    return {
      ok: false,
      status: 502,
      error: lastAiError || 'حصل خطأ، دوس حاول تاني',
      noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
      creditsDeducted: 0,
      remainingCredits: preCheck.unlimited ? undefined : preCheck.remainingCredits,
    };
  }

  // 3. Deduct 0.1 credit ONLY after valid 3-script response succeeded
  let creditsDeducted = 0;
  let remainingCredits = preCheck.remainingCredits;
  let creditLogEntry: CreditLogEntry | null = null;

  if (!params.isAdmin && !params.aiUnlimited) {
    const deductRes = await checkCredits({
      userId: params.userId,
      plan: params.plan,
      aiUnlimited: params.aiUnlimited,
      isAdmin: params.isAdmin,
      fallbackCredits: preCheck.remainingCredits,
      amount: AD_STUDIO_CREDIT_COST,
      requiredCredits: AD_STUDIO_CREDIT_COST,
      allowPartialOnExhaust: false,
      deduct: true,
      config: upstashCfg,
      fetchImpl,
    });

    if (!deductRes.allowed) {
      return {
        ok: false,
        status: 402,
        error: 'رصيدك خلص، جدد باقتك عبر واتساب',
        noCreditDeductedNotice: 'فشل التوليد، لم يتم خصم أي كريديت',
        creditsDeducted: 0,
        remainingCredits: deductRes.remainingCredits,
      };
    }

    creditsDeducted = deductRes.deductedAmount;
    remainingCredits = deductRes.remainingCredits;

    const logMessage = formatStudioCreditLogMessage(productName, spec.countryNameAr);
    const logOwner = (params.userId || params.uid).trim().toUpperCase();
    creditLogEntry = {
      id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'ai',
      message: logMessage,
      creditsDeducted,
      remainingCredits,
      createdAt: new Date().toISOString(),
    };
    await appendCreditLog({
      userId: logOwner,
      entry: creditLogEntry,
      config: upstashCfg,
      fetchImpl,
    }).catch(() => {});

    if (params.onSupabaseDeduct && creditsDeducted > 0) {
      await params.onSupabaseDeduct(creditsDeducted).catch(() => {});
    }
  }

  return {
    ok: true,
    status: 200,
    output: validatedOutput,
    creditsDeducted,
    remainingCredits,
    unlimited: Boolean(params.isAdmin || params.aiUnlimited),
    creditLogEntry,
  };
}
