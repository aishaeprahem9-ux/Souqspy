import assert from 'node:assert/strict';
import test from 'node:test';
import { runRealSupplierSearch } from './supplierService';
import type { UpstashConfig } from '../../lib/upstash';

function createMockUpstash(initialBalance: number) {
  const store = new Map<string, string | number>();
  const lists = new Map<string, string[]>();
  const cfg: UpstashConfig = { url: 'https://mock-upstash.local', token: 'mock-token' };

  const fetchImpl: typeof fetch = async (_url, init) => {
    const cmd = JSON.parse(String(init?.body || '[]')) as Array<string | number>;
    const op = String(cmd[0] || '').toUpperCase();
    const key = String(cmd[1] || '');

    if (op === 'GET') {
      return new Response(JSON.stringify({ result: store.has(key) ? store.get(key) : null }), { status: 200 });
    }
    if (op === 'SET') {
      const val = cmd[2];
      if (cmd.includes('NX') && store.has(key)) {
        return new Response(JSON.stringify({ result: null }), { status: 200 });
      }
      store.set(key, typeof val === 'number' ? val : String(val));
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (op === 'INCRBYFLOAT') {
      const current = Number(store.get(key) ?? initialBalance);
      const delta = Number(cmd[2] || 0);
      const next = Math.round((current + delta) * 100) / 100;
      store.set(key, next);
      return new Response(JSON.stringify({ result: String(next) }), { status: 200 });
    }
    if (op === 'LPUSH') {
      const prev = lists.get(key) || [];
      prev.unshift(String(cmd[2] || ''));
      lists.set(key, prev);
      return new Response(JSON.stringify({ result: prev.length }), { status: 200 });
    }
    if (op === 'LTRIM' || op === 'EXPIRE') {
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    return new Response(JSON.stringify({ result: null }), { status: 200 });
  };

  store.set('credits:SOUQ-SUP-1', initialBalance);
  return { cfg, fetchImpl, store };
}

test('deducts 0.25 credits when finding product+country suppliers and changes results by country & product', async () => {
  const { cfg, fetchImpl, store } = createMockUpstash(10.0);
  const actor = {
    uid: 'u1',
    email: 'user@example.com',
    userId: 'SOUQ-SUP-1',
    plan: 'PRO' as const,
    aiUnlimited: false,
    isAdmin: false,
    fallbackCredits: 10.0,
  };

  const runner = async ({ productName, countryCode }: { productName: string; countryCode: string }) => {
    if (countryCode === 'EG' && productName.includes('فرشاة')) {
      return {
        rawText: JSON.stringify({
          suppliers: [
            {
              name: 'مؤسسة النيل لتجارة أجهزة التجميل — الموسكي',
              countryCode: 'EG',
              deliveryDays: '2 - 3 أيام',
              moq: '10 قطع',
              wholesalePriceEstimate: '190 - 235 EGP',
              currency: 'EGP',
              whatsappNumber: '+201098423715',
              portalUrl: 'https://nile-beauty-wholesale.example.com',
              matchedProductNote: 'متوفر فرشاة ون ستيب الأصلية بالشحن السريع داخل مصر',
            },
          ],
        }),
      };
    }
    if (countryCode === 'SA' && productName.includes('فرشاة')) {
      return {
        rawText: JSON.stringify({
          suppliers: [
            {
              name: 'مستودع القمة لمستلزمات الصالونات — جدة',
              countryCode: 'SA',
              deliveryDays: '1 - 3 أيام',
              moq: '6 قطع',
              wholesalePriceEstimate: '52 - 68 SAR',
              currency: 'SAR',
              whatsappNumber: '+966554829134',
              portalUrl: 'https://qimmah-salon-sa.example.com',
              matchedProductNote: 'توريد فرشاة ون ستيب لمتاجر سلة وزد بالسعودية',
            },
          ],
        }),
      };
    }
    return {
      rawText: JSON.stringify({
        suppliers: [
          {
            name: 'شركة الرواد للأجهزة الكهربائية — العتبة',
            countryCode,
            deliveryDays: '2 - 4 أيام',
            moq: '12 قطعة',
            wholesalePriceEstimate: '340 - 460 EGP',
            currency: 'EGP',
            whatsappNumber: '',
            portalUrl: 'https://rowad-appliances.example.com',
            matchedProductNote: `مكواة شعر سيراميك وبخار جملة (${productName})`,
          },
        ],
      }),
    };
  };

  const egBrush = await runRealSupplierSearch({
    ...actor,
    productName: 'فرشاة ون ستيب',
    countryCode: 'EG',
    upstashConfig: cfg,
    fetchImpl,
    customSearchRunner: runner,
  });

  assert.equal(egBrush.ok, true);
  if (egBrush.ok) {
    assert.equal(egBrush.suppliers.length, 1);
    assert.equal(egBrush.suppliers[0].countryCode, 'EG');
    assert.equal(egBrush.creditsDeducted, 0.25);
    assert.equal(egBrush.remainingCredits, 9.75);
    assert.equal(egBrush.message, 'تم الخصم 0.25 - رصيدك الحالي: 9.75');
  }
  assert.equal(Number(store.get('credits:SOUQ-SUP-1')), 9.75);

  const saBrush = await runRealSupplierSearch({
    ...actor,
    productName: 'فرشاة ون ستيب',
    countryCode: 'SA',
    upstashConfig: cfg,
    fetchImpl,
    customSearchRunner: runner,
  });
  assert.equal(saBrush.ok, true);
  if (saBrush.ok) {
    assert.equal(saBrush.suppliers[0].countryCode, 'SA');
    assert.notEqual(saBrush.suppliers[0].name, egBrush.ok ? egBrush.suppliers[0].name : '');
    assert.equal(saBrush.remainingCredits, 9.5);
  }

  const egIron = await runRealSupplierSearch({
    ...actor,
    productName: 'مكواة شعر',
    countryCode: 'EG',
    upstashConfig: cfg,
    fetchImpl,
    customSearchRunner: runner,
  });
  assert.equal(egIron.ok, true);
  if (egIron.ok && egBrush.ok) {
    assert.notEqual(egIron.suppliers[0].name, egBrush.suppliers[0].name);
    assert.notEqual(egIron.suppliers[0].wholesalePriceEstimate, egBrush.suppliers[0].wholesalePriceEstimate);
  }
});

test('empty result returns country-specific Alibaba fallback message and deducts 0 credits', async () => {
  const { cfg, fetchImpl, store } = createMockUpstash(10.0);
  const res = await runRealSupplierSearch({
    uid: 'u1',
    email: 'user@example.com',
    userId: 'SOUQ-SUP-1',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    productName: 'منتج نادر جدا',
    countryCode: 'EG',
    upstashConfig: cfg,
    fetchImpl,
    customSearchRunner: async () => ({ rawText: JSON.stringify({ suppliers: [] }) }),
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.suppliers.length, 0);
    assert.equal(res.creditsDeducted, 0);
    assert.equal(res.emptyMessageAr, 'مفيش مورد للمنتج ده في مصر، جرب: 1) غيّر الدولة 2) جرّب مورد عام: علي بابا');
    assert.match(res.alibabaFallbackUrl, /alibaba\.com/);
  }
  assert.equal(Number(store.get('credits:SOUQ-SUP-1')), 10.0);
});

test('insufficient balance (0.1 < 0.25) is rejected BEFORE search with 0 deducted', async () => {
  const { cfg, fetchImpl, store } = createMockUpstash(0.1);
  let searchCalled = false;
  const res = await runRealSupplierSearch({
    uid: 'u2',
    email: 'low@example.com',
    userId: 'SOUQ-SUP-1',
    plan: 'PRO',
    aiUnlimited: false,
    isAdmin: false,
    productName: 'فرشاة ون ستيب',
    countryCode: 'EG',
    upstashConfig: cfg,
    fetchImpl,
    customSearchRunner: async () => {
      searchCalled = true;
      return { rawText: '{"suppliers":[]}' };
    },
  });

  assert.equal(searchCalled, false);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 402);
    assert.equal(res.creditsDeducted, 0);
    assert.match(res.error, /0\.25/);
  }
  assert.equal(Number(store.get('credits:SOUQ-SUP-1')), 0.1);
});

test('ADMIN runs supplier search with 0 deduction and unlimited ∞', async () => {
  const { cfg, fetchImpl } = createMockUpstash(0);
  const res = await runRealSupplierSearch({
    uid: 'adm',
    email: 'maadcox52@gmail.com',
    userId: 'SOUQ-SUP-1',
    plan: 'AGENCY',
    aiUnlimited: true,
    isAdmin: true,
    productName: 'فرشاة ون ستيب',
    countryCode: 'TR',
    upstashConfig: cfg,
    fetchImpl,
    customSearchRunner: async () => ({
      rawText: JSON.stringify({
        suppliers: [
          {
            name: 'Istanbul Hair Tools Toptan',
            countryCode: 'TR',
            deliveryDays: '3 - 5 أيام',
            moq: '20 قطعة',
            wholesalePriceEstimate: '210 - 290 TRY',
            currency: 'TRY',
            whatsappNumber: '',
            portalUrl: 'https://istoc-hairtools.example.com',
            matchedProductNote: 'تصدير مباشر من إسطنبول',
          },
        ],
      }),
    }),
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.unlimited, true);
    assert.equal(res.creditsDeducted, 0);
    assert.equal(res.message, 'أنت ADMIN - هذه العملية مجانية لك - لو كنت مستخدم عادي كانت هتكلف 0.25 كريديت');
  }
});
