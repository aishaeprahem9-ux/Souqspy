import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENERIC_API_FAIL_MESSAGE_AR,
  MANUAL_CSV_SYNC_NOTE_AR,
  OTHER_STORE_PLATFORMS,
  UNIVERSAL_STORE_HEADLINE_AR,
  buildExcelTemplateCsv,
  detectStorePlatformFromUrl,
  parseProductsCsvOrPaste,
} from './universalStore';

test('includes all requested other store platforms and exact Arabic copy', () => {
  const labels = OTHER_STORE_PLATFORMS.map((p) => p.label);
  assert.deepEqual(labels, [
    'ExpandCart',
    'YouCan',
    'Ecomz',
    'Magento',
    'OpenCart',
    'Custom Store',
    'Other',
  ]);
  assert.equal(GENERIC_API_FAIL_MESSAGE_AR, 'لم نستطع الاتصال التلقائي، جرب الطريقة اليدوية');
  assert.equal(MANUAL_CSV_SYNC_NOTE_AR, 'يتم تحديث البيانات عند رفع ملف جديد أو إضافة يدوية');
  assert.equal(UNIVERSAL_STORE_HEADLINE_AR, 'اربط أي متجر عندك، مهما كانت منصته');
});

test('auto-detects store platform from URL accurately', () => {
  assert.equal(detectStorePlatformFromUrl('https://mystore.youcan.shop'), 'youcan');
  assert.equal(detectStorePlatformFromUrl('https://shop.expandcart.com'), 'expandcart');
  assert.equal(detectStorePlatformFromUrl('https://brand.ecomz.com'), 'ecomz');
  assert.equal(detectStorePlatformFromUrl('https://example.myshopify.com'), 'shopify');
  assert.equal(detectStorePlatformFromUrl('https://store.salla.sa'), 'salla');
  assert.equal(detectStorePlatformFromUrl('https://mybrand.com'), null);
});

test('parses CSV with English or Arabic headers and copy-pasted TSV rows', () => {
  const csv = `Product Name,Price,Stock,Image URL,Product URL
"كريم تفتيح",250,15,https://img.test/1.jpg,https://shop.test/p1
"سيروم",320,8,,https://shop.test/p2`;
  const parsed = parseProductsCsvOrPaste(csv, 'EGP');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'كريم تفتيح');
  assert.equal(parsed[0].price, 250);
  assert.equal(parsed[0].stock, 15);
  assert.equal(parsed[1].imageUrl, null);

  const tsv = `شنطة جلد\t499\t20\thttps://img.test/bag.jpg\thttps://shop.test/bag`;
  const parsedTsv = parseProductsCsvOrPaste(tsv, 'SAR');
  assert.equal(parsedTsv.length, 1);
  assert.equal(parsedTsv[0].currency, 'SAR');
  assert.equal(parsedTsv[0].price, 499);
});

test('builds Excel-compatible UTF-8 BOM template CSV', () => {
  const tpl = buildExcelTemplateCsv();
  assert.ok(tpl.startsWith('\uFEFF'));
  assert.ok(tpl.includes('Product Name'));
  assert.ok(tpl.includes('Price'));
  assert.ok(tpl.includes('Stock'));
  assert.ok(tpl.includes('Image URL'));
  assert.ok(tpl.includes('Product URL'));
});
