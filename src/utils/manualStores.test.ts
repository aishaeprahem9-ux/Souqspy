import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MANUAL_REQUIRED_ERROR_AR,
  computeStoreTotals,
  formatImportedCountMessageAr,
  parseCsvRowsStrict,
  validateManualProductInput,
} from './manualStores.ts';
import type { MyStoreSnapshot } from './storeComparison.ts';

test('validates required product name and price > 0 with exact Arabic error', () => {
  const emptyName = validateManualProductInput({ name: '   ', priceRaw: '500' });
  assert.equal(emptyName.ok, false);
  assert.equal(emptyName.error, MANUAL_REQUIRED_ERROR_AR);

  const emptyPrice = validateManualProductInput({ name: 'ساعة ذكية', priceRaw: '' });
  assert.equal(emptyPrice.ok, false);
  assert.equal(emptyPrice.error, MANUAL_REQUIRED_ERROR_AR);

  const zeroPrice = validateManualProductInput({ name: 'ساعة ذكية', priceRaw: '0' });
  assert.equal(zeroPrice.ok, false);

  const valid = validateManualProductInput({
    name: 'ساعة ذكية',
    priceRaw: '500',
    stockRaw: '20',
    currency: 'EGP',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.value?.name, 'ساعة ذكية');
  assert.equal(valid.value?.price, 500);
  assert.equal(valid.value?.stock, 20);
  assert.equal(valid.value?.currency, 'EGP');
});

test('parses CSV/Excel example "ساعة ذكية, 500, 20", skips empty lines, and reports line-number errors', () => {
  const input = [
    'الاسم, السعر, المخزون',
    '',
    'ساعة ذكية, 500, 20',
    'سماعة بلوتوث, 350, 15',
    'سطر غلط بدون سعر',
    'شاحن سريع, abc, 10',
  ].join('\n');

  const res = parseCsvRowsStrict(input, 'EGP');
  assert.equal(res.products.length, 2);
  assert.equal(res.products[0].name, 'ساعة ذكية');
  assert.equal(res.products[0].price, 500);
  assert.equal(res.products[0].stock, 20);

  assert.equal(res.products[1].name, 'سماعة بلوتوث');
  assert.equal(res.products[1].price, 350);
  assert.equal(res.products[1].stock, 15);

  assert.equal(res.errors.length, 2);
  assert.equal(res.errors[0].lineNumber, 5);
  assert.equal(res.errors[1].lineNumber, 6);
  assert.match(res.errors[0].message, /سطر 5/);
  assert.match(res.errors[1].message, /سطر 6/);
});

test('formats imported count message and computes store totals accurately', () => {
  assert.equal(formatImportedCountMessageAr(5), 'تم استيراد 5 منتجات');
  assert.equal(formatImportedCountMessageAr(2), 'تم استيراد منتجين');
  assert.equal(formatImportedCountMessageAr(1), 'تم استيراد منتج واحد');

  const store: MyStoreSnapshot = {
    storeId: 'man_1',
    platform: 'custom',
    platformLabel: 'Custom Store',
    connectionMethod: 'manual',
    storeName: 'متجر النور',
    domain: 'noor.local',
    logoUrl: null,
    currency: 'EGP',
    country: 'EG',
    status: 'connected',
    lastSyncedAt: new Date().toISOString(),
    productsCount: 2,
    products: [
      { id: '1', name: 'A', price: 100, stock: 20, imageUrl: null, productUrl: null, currency: 'EGP', updatedAt: '' },
      { id: '2', name: 'B', price: 200, stock: 15, imageUrl: null, productUrl: null, currency: 'EGP', updatedAt: '' },
    ],
    ordersLast7Days: 0,
    ordersLast30Days: 0,
    revenueLast7Days: 0,
    revenueLast30Days: 0,
    lastOrderAt: null,
  };

  assert.deepEqual(computeStoreTotals(store), { productsCount: 2, totalStock: 35 });
});
