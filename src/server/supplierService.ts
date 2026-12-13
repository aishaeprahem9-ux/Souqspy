import { GoogleGenAI } from '@google/genai';
import { executeCoArenaChain, type ArabDialect } from './coarena';
import {
  appendCreditLog,
  checkCredits,
  getUpstashConfig,
  roundCredits,
  type CreditLogEntry,
  type PlanTier,
  type UpstashConfig,
} from '../../lib/upstash';
import {
  SUPPLIER_ALL_COUNTRIES_CODE,
  SUPPLIER_SEARCH_CREDIT_COST,
  buildAlibabaFallbackUrl,
  buildInsufficientSupplierCreditMessage,
  buildNoSupplierMessageAr,
  buildSupplierSearchSuccessMessage,
  formatSupplierCredit,
  getSupplierCountryOption,
  parseSupplierSearchResponse,
  roundSupplierCredits,
  type DiscoveredSupplier,
  type GroundingLinkItem,
} from '../utils/supplierFinder';

export interface SearchSuppliersParams {
  uid: string;
  email: string;
  userId?: string;
  plan: PlanTier;
  aiUnlimited: boolean;
  isAdmin: boolean;
  fallbackCredits?: number;
  productName: string;
  countryCode: string;
  geminiApiKey?: string;
  coarenaApiKey?: string;
  upstashConfig?: UpstashConfig | null;
  fetchImpl?: typeof fetch;
  onSupabaseDeduct?: (amount: number) => Promise<void>;
  customSearchRunner?: (input: {
    productName: string;
    countryCode: string;
    countryNameAr: string;
    countryNameEn: string;
    currency: string;
  }) => Promise<{
    rawText: string;
    groundingLinks?: GroundingLinkItem[];
    source?: 'google_search' | 'ai_grounded';
  }>;
}

export type SearchSuppliersResponse =
  | {
      ok: true;
      status: 200;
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
      creditLogEntry: CreditLogEntry | null;
    }
  | {
      ok: false;
      status: 400 | 402 | 502;
      error: string;
      creditsDeducted: 0;
      remainingCredits?: number;
    };

function mapCountryToDialect(code: string): ArabDialect {
  const upper = code.toUpperCase();
  if (['SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'YE', 'IQ'].includes(upper)) return 'gulf';
  if (['MA', 'DZ', 'TN', 'MR'].includes(upper)) return 'moroccan';
  if (['JO', 'LB', 'SY', 'PS'].includes(upper)) return 'levantine';
  return 'egyptian';
}

function buildLiveSupplierPrompt(params: {
  productName: string;
  countryCode: string;
  countryNameAr: string;
  countryNameEn: string;
  currency: string;
}): string {
  const { productName, countryCode, countryNameAr, countryNameEn, currency } = params;
  const scopeText =
    countryCode === SUPPLIER_ALL_COUNTRIES_CODE
      ? 'جميع الدول العربية (مصر، السعودية، الإمارات، الكويت، المغرب، الأردن، إلخ)'
      : `دولة "${countryNameAr}" (${countryNameEn}) فقط`;

  return `ابحث في الويب (Google Search) عن موردين جملة أو مستوردين أو منصات B2B / دروبشيبينغ حقيقية فعلاً تبيع أو توفر المنتج التالي:
المنتج: "${productName}"
الدولة المطلوبة: ${scopeText}
العملة المحلية: ${currency}

قواعد صارمة جداً:
1. أعرض فقط موردين أو منصات حقيقية متخصصة أو توفر "${productName}" داخل ${scopeText}.
2. ممنوع تماماً اختراع أي رقم هاتف أو واتساب وهمي (مثل 01000000001 أو 966500000001). اكتب رقم واتساب حقيقي فقط إذا ظهر علناً في نتائج البحث، وإلا اترك whatsappNumber فارغاً "".
3. لكل مورد اذكر سعر الجملة التقريبي الواقعي الخاص بمنتج "${productName}" بالعملة المناسبة (${currency})، ومدة التوصيل، وأقل كمية للطلب (MOQ)، ورابط الموقع الحقيقي من نتائج البحث (portalUrl).
4. إذا لم تعثر على موردين حقيقيين لهذا المنتج داخل ${scopeText}، أرجع قائمة فارغة {"suppliers": []}.

أرجع النتيجة بصيغة JSON فقط بهذا الشكل الدقيق دون أي نص إضافي:
{
  "suppliers": [
    {
      "name": "اسم المورد أو الشركة الحقيقي",
      "countryCode": "${countryCode === SUPPLIER_ALL_COUNTRIES_CODE ? 'EG' : countryCode}",
      "deliveryDays": "2 - 3 أيام",
      "moq": "10 قطع",
      "wholesalePriceEstimate": "السعر التقريبي بالعملة",
      "currency": "${currency}",
      "whatsappNumber": "",
      "portalUrl": "https://...",
      "matchedProductNote": "سبب ملاءمة المورد لمنتج ${productName}"
    }
  ]
}`;
}

async function runGeminiLiveGroundedSearch(params: {
  geminiApiKey: string;
  productName: string;
  countryCode: string;
  countryNameAr: string;
  countryNameEn: string;
  currency: string;
}): Promise<{
  rawText: string;
  groundingLinks: GroundingLinkItem[];
  source: 'google_search' | 'ai_grounded';
}> {
  const ai = new GoogleGenAI({
    apiKey: params.geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = buildLiveSupplierPrompt(params);

  // 1) Try grounded Google Search first with fast models
  for (const modelName of ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = typeof response.text === 'string' ? response.text.trim() : '';
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      const groundingLinks: GroundingLinkItem[] = [];
      if (Array.isArray(chunks)) {
        for (const chunk of chunks) {
          const web = (chunk as { web?: { uri?: string; title?: string } })?.web;
          if (web?.uri && typeof web.uri === 'string') {
            groundingLinks.push({ uri: web.uri, title: web.title || '' });
          }
        }
      }

      if (rawText) {
        const quickParse = parseSupplierSearchResponse({
          rawText,
          productName: params.productName,
          countryCode: params.countryCode,
          groundingLinks,
          source: 'google_search',
        });

        if (quickParse.length > 0 || rawText.includes('"suppliers"')) {
          return { rawText, groundingLinks, source: 'google_search' };
        }

        const formatPrompt = `حول نتائج البحث التالية فقط إلى JSON مطابق للبنية المطلوبة دون إضافة أي مورد أو رقم هاتف غير موجود بالنص.
الروابط الموثقة: ${JSON.stringify(groundingLinks.slice(0, 12))}

نص البحث:
${rawText.slice(0, 6000)}

الصيغة:
{"suppliers":[{"name":"","countryCode":"${params.countryCode === SUPPLIER_ALL_COUNTRIES_CODE ? 'EG' : params.countryCode}","deliveryDays":"","moq":"","wholesalePriceEstimate":"","currency":"${params.currency}","whatsappNumber":"","portalUrl":"","matchedProductNote":""}]}`;

        const jsonRes = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: formatPrompt,
          config: {
            responseMimeType: 'application/json',
          },
        });

        return {
          rawText: typeof jsonRes.text === 'string' ? jsonRes.text.trim() : rawText,
          groundingLinks,
          source: 'google_search',
        };
      }
    } catch {
      // Fall through to next model / direct JSON generation (e.g. 429 quota on googleSearch tool)
    }
  }

  // 2) Fallback: structured JSON via gemini-3.5-flash-lite then gemini-4-hydrogen (works on all Gemini quotas)
  const fallbackPrompt = `اقترح موردين جملة ومنصات B2B حقيقية ومعروفة فعلاً تبيع أو توفر المنتج التالي في السوق المطلوب:
المنتج: "${params.productName}"
الدولة: ${params.countryCode === SUPPLIER_ALL_COUNTRIES_CODE ? 'الدول العربية (مصر، السعودية، الإمارات، الكويت، المغرب، الأردن، إلخ)' : `${params.countryNameAr} (${params.countryNameEn})`}
العملة: ${params.currency}

قواعد صارمة:
1. استخدم فقط منصات وموردين جملة حقيقيين وموجودين فعلاً (مثل منصات B2B المحلية والإقليمية المعروفة لهذا المجال، أو Alibaba / 1688 / Tradeling / Amazon Business / Jumia / Noon B2B أو الموزعين الحقيقيين المعروفين في ${params.countryNameAr}).
2. ممنوع اختراع أرقام هواتف أو واتساب. اترك "whatsappNumber": "" دائماً إذا لم تكن متأكداً 100% من الرقم العام المنشور.
3. تأكد أن "portalUrl" رابط حقيقي صالح يبدأ بـ https://.
4. اكتب "wholesalePriceEstimate" واقعياً بعملة ${params.currency} (مثلاً: "180 - 250 ${params.currency}").
5. أعد 3 إلى 6 نتائج بصيغة JSON فقط بهذا الشكل:
{
  "suppliers": [
    {
      "name": "اسم المنصة أو المورد الحقيقي",
      "countryCode": "${params.countryCode === SUPPLIER_ALL_COUNTRIES_CODE ? 'EG' : params.countryCode}",
      "deliveryDays": "2 - 5 أيام",
      "moq": "10 قطع",
      "wholesalePriceEstimate": "السعر التقريبي بالعملة",
      "currency": "${params.currency}",
      "whatsappNumber": "",
      "portalUrl": "https://...",
      "matchedProductNote": "توضيح ملاءمة المورد لمنتج ${params.productName}"
    }
  ]
}`;

  let lastErr: unknown = null;
  for (const modelName of ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const) {
    try {
      const jsonRes = await ai.models.generateContent({
        model: modelName,
        contents: fallbackPrompt,
        config: {
          responseMimeType: 'application/json',
        },
      });
      const text = typeof jsonRes.text === 'string' ? jsonRes.text.trim() : '';
      if (text) {
        return { rawText: text, groundingLinks: [], source: 'ai_grounded' };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('EMPTY_GEMINI_SUPPLIER_RESPONSE');
}

export async function runRealSupplierSearch(
  params: SearchSuppliersParams
): Promise<SearchSuppliersResponse> {
  const productName = String(params.productName || '').trim().slice(0, 120);
  if (!productName) {
    return {
      ok: false,
      status: 400,
      error: 'اكتب اسم المنتج اللي عايز مورد ليه أولاً',
      creditsDeducted: 0,
    };
  }

  const countryOpt = getSupplierCountryOption(params.countryCode);
  const upstashCfg =
    params.upstashConfig !== undefined ? params.upstashConfig : getUpstashConfig();
  const fetchImpl = params.fetchImpl || fetch;
  const unlimited = Boolean(params.isAdmin || params.aiUnlimited);

  // 1. Pre-check 0.25 credit balance BEFORE executing search
  const preCheck = await checkCredits({
    userId: params.userId,
    plan: params.plan,
    aiUnlimited: params.aiUnlimited,
    isAdmin: params.isAdmin,
    fallbackCredits: params.fallbackCredits,
    amount: SUPPLIER_SEARCH_CREDIT_COST,
    requiredCredits: SUPPLIER_SEARCH_CREDIT_COST,
    allowPartialOnExhaust: false,
    deduct: false,
    config: upstashCfg,
    fetchImpl,
  });

  if (!preCheck.allowed && !unlimited) {
    return {
      ok: false,
      status: 402,
      error: buildInsufficientSupplierCreditMessage(preCheck.remainingCredits),
      creditsDeducted: 0,
      remainingCredits: preCheck.remainingCredits,
    };
  }

  // 2. Discover real suppliers for (productName, countryOpt)
  let discovered: DiscoveredSupplier[] | null = null;

  if (params.customSearchRunner) {
    try {
      const customRes = await params.customSearchRunner({
        productName,
        countryCode: countryOpt.code,
        countryNameAr: countryOpt.nameAr,
        countryNameEn: countryOpt.nameEn,
        currency: countryOpt.currency,
      });
      discovered = parseSupplierSearchResponse({
        rawText: customRes.rawText,
        productName,
        countryCode: countryOpt.code,
        groundingLinks: customRes.groundingLinks || [],
        source: customRes.source || 'google_search',
      });
    } catch {
      discovered = null;
    }
  } else {
    // Primary: Google Search Grounding via @google/genai
    if (params.geminiApiKey && params.geminiApiKey.trim()) {
      try {
        const gemOut = await runGeminiLiveGroundedSearch({
          geminiApiKey: params.geminiApiKey.trim(),
          productName,
          countryCode: countryOpt.code,
          countryNameAr: countryOpt.nameAr,
          countryNameEn: countryOpt.nameEn,
          currency: countryOpt.currency,
        });
        discovered = parseSupplierSearchResponse({
          rawText: gemOut.rawText,
          productName,
          countryCode: countryOpt.code,
          groundingLinks: gemOut.groundingLinks,
          source: gemOut.source,
        });
      } catch {
        discovered = null;
      }
    }

    // Secondary AI-grounded fallback via CoArena if Gemini unavailable/errored
    if (discovered === null && params.coarenaApiKey && params.coarenaApiKey.trim()) {
      try {
        const coOut = await executeCoArenaChain({
          apiKey: params.coarenaApiKey.trim(),
          systemPrompt:
            'أنت خبير سلاسل إمداد وموردي جملة في الأسواق العربية وتركيا. التزم بالنتائج الواقعية الخاصة بالدولة والمنتج فقط، ولا تضع أرقام هواتف وهمية أبداً.',
          userPrompt: buildLiveSupplierPrompt({
            productName,
            countryCode: countryOpt.code,
            countryNameAr: countryOpt.nameAr,
            countryNameEn: countryOpt.nameEn,
            currency: countryOpt.currency,
          }),
          dialect: mapCountryToDialect(countryOpt.code),
          fetchImpl,
          timeoutMs: 12000,
          totalDeadlineMs: 18000,
          maxTokens: 2000,
        });
        discovered = parseSupplierSearchResponse({
          rawText: coOut.content,
          productName,
          countryCode: countryOpt.code,
          source: 'ai_grounded',
        });
      } catch {
        discovered = null;
      }
    }
  }

  if (discovered === null) {
    return {
      ok: false,
      status: 502,
      error: 'تعذر البحث عن موردين حالياً، لم يتم خصم أي كريديت. حاول مرة أخرى.',
      creditsDeducted: 0,
      remainingCredits: unlimited ? undefined : preCheck.remainingCredits,
    };
  }

  const alibabaFallbackUrl = buildAlibabaFallbackUrl(productName);

  // If 0 suppliers matched in that country -> return helpful empty message with 0 credits deducted
  if (discovered.length === 0) {
    return {
      ok: true,
      status: 200,
      productName,
      countryCode: countryOpt.code,
      countryNameAr: countryOpt.nameAr,
      suppliers: [],
      alibabaFallbackUrl,
      emptyMessageAr: buildNoSupplierMessageAr(countryOpt.code),
      creditsDeducted: 0,
      remainingCredits: unlimited ? 999999 : roundSupplierCredits(preCheck.remainingCredits),
      unlimited,
      message: 'لم يتم العثور على مورد مطابق — لم يتم خصم أي كريديت',
      creditLogEntry: null,
    };
  }

  // 3. Deduct 0.25 credits ONLY after real suppliers are returned (0 for Admin)
  if (unlimited) {
    return {
      ok: true,
      status: 200,
      productName,
      countryCode: countryOpt.code,
      countryNameAr: countryOpt.nameAr,
      suppliers: discovered,
      alibabaFallbackUrl,
      emptyMessageAr: null,
      creditsDeducted: 0,
      remainingCredits: 999999,
      unlimited: true,
      message: buildSupplierSearchSuccessMessage({
        isAdminOrUnlimited: true,
        remainingCredits: 999999,
      }),
      creditLogEntry: null,
    };
  }

  const deductRes = await checkCredits({
    userId: params.userId,
    plan: params.plan,
    aiUnlimited: params.aiUnlimited,
    isAdmin: params.isAdmin,
    fallbackCredits: preCheck.remainingCredits,
    amount: SUPPLIER_SEARCH_CREDIT_COST,
    requiredCredits: SUPPLIER_SEARCH_CREDIT_COST,
    allowPartialOnExhaust: false,
    deduct: true,
    config: upstashCfg,
    fetchImpl,
  });

  if (!deductRes.allowed) {
    return {
      ok: false,
      status: 402,
      error: buildInsufficientSupplierCreditMessage(deductRes.remainingCredits),
      creditsDeducted: 0,
      remainingCredits: deductRes.remainingCredits,
    };
  }

  const creditsDeducted = roundCredits(deductRes.deductedAmount || SUPPLIER_SEARCH_CREDIT_COST);
  const remainingCredits = roundSupplierCredits(deductRes.remainingCredits);

  if (params.onSupabaseDeduct && creditsDeducted > 0) {
    await params.onSupabaseDeduct(creditsDeducted).catch(() => {});
  }

  const ownerKey = (params.userId || params.uid).trim().toUpperCase();
  const creditLogEntry: CreditLogEntry = {
    id: `clog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'ai',
    message: `مكتشف الموردين: ${productName} (${countryOpt.nameAr} · ${discovered.length} مورد) - خصم ${formatSupplierCredit(creditsDeducted)} كريديت`,
    creditsDeducted,
    remainingCredits,
    countries: [countryOpt.code],
    createdAt: new Date().toISOString(),
  };

  await appendCreditLog({
    userId: ownerKey,
    entry: creditLogEntry,
    config: upstashCfg,
    fetchImpl,
  }).catch(() => {});

  return {
    ok: true,
    status: 200,
    productName,
    countryCode: countryOpt.code,
    countryNameAr: countryOpt.nameAr,
    suppliers: discovered,
    alibabaFallbackUrl,
    emptyMessageAr: null,
    creditsDeducted,
    remainingCredits,
    unlimited: false,
    message: buildSupplierSearchSuccessMessage({
      isAdminOrUnlimited: false,
      remainingCredits,
    }),
    creditLogEntry,
  };
}
