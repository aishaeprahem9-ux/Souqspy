import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SUPPLIER_COUNTRY_OPTIONS,
  SUPPLIER_SEARCH_CREDIT_COST,
  buildAlibabaFallbackUrl,
  buildInsufficientSupplierCreditMessage,
  buildNoSupplierMessageAr,
  buildSupplierSearchSuccessMessage,
  formatSupplierCredit,
  isPlausibleRealWhatsAppPhone,
  parseSupplierSearchResponse,
} from './supplierFinder';

test('SUPPLIER_COUNTRY_OPTIONS contains all 20 requested countries including Turkey plus All Arab Countries', () => {
  assert.equal(SUPPLIER_COUNTRY_OPTIONS.length, 21);
  const codes = new Set(SUPPLIER_COUNTRY_OPTIONS.map((c) => c.code));
  for (const code of [
    'EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'MA', 'DZ',
    'IQ', 'TN', 'YE', 'LB', 'SY', 'PS', 'SD', 'LY', 'MR', 'TR', 'ALL',
  ]) {
    assert.equal(codes.has(code), true, `Missing country ${code}`);
  }
});

test('isPlausibleRealWhatsAppPhone rejects fake/placeholder phone numbers and accepts real numbers', () => {
  assert.equal(isPlausibleRealWhatsAppPhone('https://wa.me/201000000001'), null);
  assert.equal(isPlausibleRealWhatsAppPhone('201000000001'), null);
  assert.equal(isPlausibleRealWhatsAppPhone('+966500000001'), null);
  assert.equal(isPlausibleRealWhatsAppPhone('861300000000'), null);
  assert.equal(isPlausibleRealWhatsAppPhone('01234567890'), null);
  assert.equal(isPlausibleRealWhatsAppPhone('+20 101 234 5678'), null); // contains 123456
  assert.equal(isPlausibleRealWhatsAppPhone('+20 109 842 3715'), '201098423715');
  assert.equal(isPlausibleRealWhatsAppPhone('00966554829134'), '966554829134');
});

test('parseSupplierSearchResponse filters strictly by requested country and strips fake phone numbers', () => {
  const rawJson = JSON.stringify({
    suppliers: [
      {
        name: 'شركة النور لمستلزمات التجميل — العتبة',
        countryCode: 'EG',
        deliveryDays: '2 - 3 أيام',
        moq: '12 قطعة',
        wholesalePriceEstimate: '195 - 240 جنيه',
        currency: 'EGP',
        whatsappNumber: '+201098423715',
        portalUrl: 'https://elnour-beauty-eg.example.com',
        matchedProductNote: 'فرشاة ون ستيب الأصلية جملة وتجزئة',
      },
      {
        name: 'مورد الرياض للصالونات',
        countryCode: 'SA',
        deliveryDays: '1 - 2 يوم',
        moq: '5 قطع',
        wholesalePriceEstimate: '55 - 75 ريال',
        currency: 'SAR',
        whatsappNumber: '966500000001',
        portalUrl: 'https://riyadh-salon.example.com',
        matchedProductNote: 'فرشاة ون ستيب في السعودية',
      },
      {
        name: 'متجر تاجر مصر',
        countryCode: 'EG',
        deliveryDays: '2 - 4 أيام',
        moq: '1 قطعة',
        wholesalePriceEstimate: '215 جنيه',
        currency: 'EGP',
        whatsappNumber: '201000000001',
        portalUrl: 'https://taager.com',
        matchedProductNote: 'متاح للشحن بنظام COD داخل مصر',
      },
    ],
  });

  const egResults = parseSupplierSearchResponse({
    rawText: rawJson,
    productName: 'فرشاة ون ستيب',
    countryCode: 'EG',
  });

  assert.equal(egResults.length, 2);
  assert.equal(egResults[0].countryCode, 'EG');
  assert.equal(egResults[0].whatsappNumber, '+201098423715');
  assert.ok(egResults[0].whatsappUrl?.startsWith('https://wa.me/201098423715'));
  // Fake phone stripped cleanly on second supplier while keeping real platform link
  assert.equal(egResults[1].whatsappNumber, null);
  assert.equal(egResults[1].whatsappUrl, null);
  assert.equal(egResults[1].portalUrl, 'https://taager.com/');
});

test('messages and Alibaba fallback URL match exact Arabic copy requirements', () => {
  assert.equal(SUPPLIER_SEARCH_CREDIT_COST, 0.25);
  assert.equal(formatSupplierCredit(9.75), '9.75');
  assert.equal(formatSupplierCredit(10), '10.0');
  assert.equal(
    buildNoSupplierMessageAr('EG'),
    'مفيش مورد للمنتج ده في مصر، جرب: 1) غيّر الدولة 2) جرّب مورد عام: علي بابا'
  );
  assert.equal(
    buildSupplierSearchSuccessMessage({ isAdminOrUnlimited: false, remainingCredits: 9.75 }),
    'تم الخصم 0.25 - رصيدك الحالي: 9.75'
  );
  assert.equal(
    buildSupplierSearchSuccessMessage({ isAdminOrUnlimited: true, remainingCredits: 0 }),
    'أنت ADMIN - هذه العملية مجانية لك - لو كنت مستخدم عادي كانت هتكلف 0.25 كريديت'
  );
  assert.equal(
    buildInsufficientSupplierCreditMessage(0.1),
    'رصيدك مش كفاية، اشحن عشان تدور على مورد - محتاج 0.25 ورصيدك 0.1'
  );
  assert.match(buildAlibabaFallbackUrl('فرشاة ون ستيب'), /alibaba\.com\/trade\/search/);
});
