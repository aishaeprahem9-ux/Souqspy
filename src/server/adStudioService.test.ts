import test from 'node:test';
import assert from 'node:assert/strict';
import { runAdStudioGeneration } from './adStudioService';
import type { UpstashConfig } from '../../lib/upstash';

const TEST_UPSTASH: UpstashConfig = {
  url: 'https://mock-upstash.example.com',
  token: 'mock-token',
};

function createStatefulUpstashFetch(initialCredits = 10.0) {
  const store = new Map<string, string>();
  store.set('credits:SOUQ-STUDIO-1', String(initialCredits));
  const lists = new Map<string, string[]>();

  const mockFetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '[]')) as string[];
    const cmd = String(body[0] || '').toUpperCase();
    const key = String(body[1] || '');

    if (cmd === 'GET') {
      return new Response(JSON.stringify({ result: store.get(key) ?? null }), { status: 200 });
    }
    if (cmd === 'SET') {
      const val = String(body[2] ?? '');
      const nx = body[3] === 'NX';
      if (!nx || !store.has(key)) {
        store.set(key, val);
      }
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (cmd === 'INCRBYFLOAT') {
      const delta = Number(body[2] ?? 0);
      const curr = Number(store.get(key) ?? '0');
      const next = Math.round((curr + delta) * 100) / 100;
      store.set(key, String(next));
      return new Response(JSON.stringify({ result: String(next) }), { status: 200 });
    }
    if (cmd === 'LPUSH') {
      const arr = lists.get(key) || [];
      arr.unshift(String(body[2] ?? ''));
      lists.set(key, arr);
      return new Response(JSON.stringify({ result: arr.length }), { status: 200 });
    }
    if (cmd === 'LTRIM') {
      const arr = lists.get(key) || [];
      lists.set(key, arr.slice(Number(body[2] || 0), Number(body[3] || 0) + 1));
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (cmd === 'LRANGE') {
      return new Response(JSON.stringify({ result: lists.get(key) || [] }), { status: 200 });
    }
    return new Response(JSON.stringify({ result: null }), { status: 200 });
  };

  return { mockFetch, store, lists };
}

function makeMockAiScriptsJson(product: string, price: string, phrase: string): string {
  return JSON.stringify({
    s15: {
      sections: {
        hook: `${phrase} — لا يفوتك ${product}`,
        showcase: `${product} عملي ومميز`,
        price: `السعر ${price}`,
        cta: 'اطلب الحين والدفع عند الاستلام',
      },
      voiceover: `${phrase}، جرب ${product} الآن بسعر ${price} فقط والدفع عند الاستلام.`,
      altHooks: ['هوك 1', 'هوك 2', 'هوك 3'],
      videoCues: [
        { sentence: `جرب ${product}`, visual: `لقطة قريبة لـ ${product}` },
        { sentence: `بسعر ${price}`, visual: `عرض السعر ${price}` },
      ],
    },
    s30: {
      sections: {
        hook: `ليش الكل يطلب ${product}؟`,
        problem: 'مشكلة يومية مزعجة',
        solution: `${product} يحلها فوراً`,
        offer: 'توصيل سريع لباب البيت',
        proof: 'تقييمات ممتازة من العملاء',
        price: `${price}`,
        cta: 'سجل طلبك الآن',
      },
      voiceover: `${phrase}، لو تعاني كل يوم فـ ${product} هو الحل السريع بـ ${price} مع تجربة مضمونة ودفع عند الاستلام.`,
      altHooks: ['بديل 1', 'بديل 2', 'بديل 3'],
      videoCues: [
        { sentence: `${product} هو الحل`, visual: 'تجربة عملية' },
        { sentence: `بـ ${price}`, visual: 'بطاقة السعر' },
      ],
    },
    s60: {
      sections: {
        hook: `تغير روتينك مع ${product}`,
        story: 'قصة عميل جرب المنتج',
        problem: 'البحث عن جودة مضمونة',
        solution: `اختيار ${product} الأصلي`,
        features: 'جودة وخامة وسهولة استخدام',
        offer: 'عرض خاص اليوم فقط',
        proof: 'آلاف الطلبات الناجحة',
        price: `${price}`,
        cta: 'اطلب قبل نفاد الكمية',
      },
      voiceover: `${phrase}، هذه قصة نجاح حقيقية مع ${product}، جودة ممتازة ونتيجة مضمونة فقط مقابل ${price} مع الدفع عند الاستلام.`,
      altHooks: ['قصة 1', 'قصة 2', 'قصة 3'],
      videoCues: [
        { sentence: 'قصة نجاح حقيقية', visual: 'مشهد فتح العلبة' },
        { sentence: `مقابل ${price}`, visual: 'مشهد السعر والطلب' },
      ],
    },
  });
}

test('runAdStudioGeneration handles SA/EG/AE/KW products, deducts 0.1 from 10.0 -> 9.9, and 10 runs -> 9.0', async () => {
  const { mockFetch, store, lists } = createStatefulUpstashFetch(10.0);

  const testCases = [
    { product: 'عباية', price: '300 ريال', country: 'SA', expectedDialect: 'سعودية', phrase: 'وش رايك يا طويل العمر' },
    { product: 'مكواة شعر', price: '279 جنيه', country: 'EG', expectedDialect: 'مصرية', phrase: 'بص يا سيدي دلوقتي' },
    { product: 'عطر', price: '150 درهم', country: 'AE', expectedDialect: 'إماراتية', phrase: 'يا هلا وايد زين' },
    { product: 'شنطة', price: '20 دينار', country: 'KW', expectedDialect: 'كويتية', phrase: 'شلونكم صج عجيب' },
  ];

  // Run first 4 mandatory country+product+price cases
  for (let i = 0; i < testCases.length; i += 1) {
    const tc = testCases[i];
    const res = await runAdStudioGeneration({
      uid: 'uid-studio-1',
      email: 'user@example.com',
      userId: 'SOUQ-STUDIO-1',
      plan: 'PRO',
      aiUnlimited: false,
      isAdmin: false,
      fallbackCredits: 10.0,
      productName: tc.product,
      priceText: tc.price,
      targetCountry: tc.country,
      upstashConfig: TEST_UPSTASH,
      fetchImpl: mockFetch,
      customAiRunner: async () => ({
        content: makeMockAiScriptsJson(tc.product, tc.price, tc.phrase),
        providerUsed: 'Gemini (gemini-3.5-flash-lite)',
      }),
    });

    assert.equal(res.ok, true);
    if (!res.ok) throw new Error('expected ok');
    assert.equal(res.creditsDeducted, 0.1);
    assert.equal(res.output.dialectLabelAr, tc.expectedDialect);
    assert.ok(res.output.scripts.s15.voiceover.includes(tc.price));
    assert.ok(res.output.scripts.s30.voiceover.includes(tc.price));
    assert.ok(res.output.scripts.s60.voiceover.includes(tc.price));
    if (i === 0) {
      assert.equal(res.remainingCredits, 9.9);
    }
  }

  // Run 6 more generations (total 10 generations from 10.0 -> 9.0)
  for (let i = 4; i < 10; i += 1) {
    const res = await runAdStudioGeneration({
      uid: 'uid-studio-1',
      email: 'user@example.com',
      userId: 'SOUQ-STUDIO-1',
      plan: 'PRO',
      aiUnlimited: false,
      isAdmin: false,
      fallbackCredits: 10.0,
      productName: 'ساعة ذكية',
      priceText: '250 ريال',
      targetCountry: 'SA',
      upstashConfig: TEST_UPSTASH,
      fetchImpl: mockFetch,
      customAiRunner: async () => ({
        content: makeMockAiScriptsJson('ساعة ذكية', '250 ريال', 'وش رايك الحين'),
        providerUsed: 'Gemini (gemini-3.5-flash-lite)',
      }),
    });
    assert.equal(res.ok, true);
  }

  assert.equal(Number(store.get('credits:SOUQ-STUDIO-1')), 9.0);
  const logItems = (lists.get('credit_logs:SOUQ-STUDIO-1') || []).map((s) => JSON.parse(s) as { message: string });
  assert.ok(logItems.some((l) => l.message === 'استوديو - عباية - السعودية - خصم 0.1 كريديت'));
});

test('runAdStudioGeneration deducts 0 credits when AI generation fails or returns invalid output', async () => {
  const { mockFetch, store } = createStatefulUpstashFetch(10.0);

  const failedRes = await runAdStudioGeneration({
    uid: 'uid-studio-1',
    email: 'user@example.com',
    userId: 'SOUQ-STUDIO-1',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 10.0,
    productName: 'عباية',
    priceText: '300 ريال',
    targetCountry: 'SA',
    upstashConfig: TEST_UPSTASH,
    fetchImpl: mockFetch,
    customAiRunner: async () => {
      throw new Error('AI_UPSTREAM_TIMEOUT');
    },
  });

  assert.equal(failedRes.ok, false);
  assert.equal(failedRes.creditsDeducted, 0);
  assert.equal(failedRes.error, 'AI_UPSTREAM_TIMEOUT');
  assert.equal(failedRes.noCreditDeductedNotice, 'فشل التوليد، لم يتم خصم أي كريديت');
  assert.equal(Number(store.get('credits:SOUQ-STUDIO-1')), 10.0);

  // Missing GEMINI_API_KEY and COARENA_API_KEY must return explicit Railway setup error with 0 credit deduction
  const missingKeyRes = await runAdStudioGeneration({
    uid: 'uid-studio-1',
    email: 'user@example.com',
    userId: 'SOUQ-STUDIO-1',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 10.0,
    productName: 'عباية',
    priceText: '300 ريال',
    targetCountry: 'SA',
    upstashConfig: TEST_UPSTASH,
    fetchImpl: mockFetch,
  });
  assert.equal(missingKeyRes.ok, false);
  assert.equal(missingKeyRes.status, 500);
  assert.equal(missingKeyRes.error, 'المفتاح مش متظبط على Railway');
  assert.equal(missingKeyRes.creditsDeducted, 0);
  assert.equal(Number(store.get('credits:SOUQ-STUDIO-1')), 10.0);

  // Also test insufficient balance (< 0.1) blocks without calling AI
  store.set('credits:SOUQ-STUDIO-1', '0.05');
  let aiCalled = false;
  const blockedRes = await runAdStudioGeneration({
    uid: 'uid-studio-1',
    email: 'user@example.com',
    userId: 'SOUQ-STUDIO-1',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 0.05,
    productName: 'عباية',
    priceText: '300 ريال',
    targetCountry: 'SA',
    upstashConfig: TEST_UPSTASH,
    fetchImpl: mockFetch,
    customAiRunner: async () => {
      aiCalled = true;
      return { content: '{}', providerUsed: 'test' };
    },
  });

  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.status, 402);
  assert.equal(aiCalled, false);
  assert.equal(Number(store.get('credits:SOUQ-STUDIO-1')), 0.05);
});
