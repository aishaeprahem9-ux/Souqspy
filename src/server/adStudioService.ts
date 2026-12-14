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
      status: 400 | 402 | 502;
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

async function generateWithGeminiFallback(params: {
  geminiApiKey: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ content: string; providerUsed: string }> {
  const ai = new GoogleGenAI({ apiKey: params.geminiApiKey });
  const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;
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
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('GEMINI_STUDIO_FAILED');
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
    } catch {
      validatedOutput = null;
    }
  } else {
    // Attempt 1: CoArena Chain (if configured)
    if (params.coarenaApiKey && params.coarenaApiKey.trim()) {
      try {
        const coRes = await executeCoArenaChain({
          apiKey: params.coarenaApiKey.trim(),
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
      } catch {
        validatedOutput = null;
      }
    }

    // Attempt 2: Real Gemini SDK fallback (@google/genai)
    if (!validatedOutput && params.geminiApiKey && params.geminiApiKey.trim()) {
      try {
        const gemRes = await generateWithGeminiFallback({
          geminiApiKey: params.geminiApiKey.trim(),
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
      } catch {
        validatedOutput = null;
      }
    }
  }

  // Strict failure guarantee: NEVER deduct credits if generation or validation failed
  if (!validatedOutput) {
    return {
      ok: false,
      status: 502,
      error: 'حصل خطأ، دوس حاول تاني',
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
