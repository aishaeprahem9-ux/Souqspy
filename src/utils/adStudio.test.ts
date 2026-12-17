import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AD_STUDIO_CREDIT_COST,
  buildAdStudioPrompts,
  computeBalanceAfterStudio,
  formatAdStudioOutputForFavorite,
  formatCreditsDecimal,
  formatSingleScriptForClipboard,
  formatStudioCreditLogMessage,
  formatStudioDialectHeader,
  formatStudioPostDeductionBanner,
  formatStudioPreCostBanner,
  getAdStudioCountryOptions,
  parseAndValidateAdStudioResult,
  resolveCountryDialectSpec,
} from './adStudio';

test('AD_STUDIO_CREDIT_COST is 0.1 and 2-decimal balance formatting matches spec', () => {
  assert.equal(AD_STUDIO_CREDIT_COST, 0.1);
  assert.equal(formatCreditsDecimal(100), '100.00');
  assert.equal(formatCreditsDecimal(2.5), '2.50');
  assert.equal(formatCreditsDecimal(99.9), '99.90');
  assert.equal(formatCreditsDecimal(99.8), '99.80');
  assert.equal(formatCreditsDecimal(10), '10.00');
  assert.equal(formatCreditsDecimal(9.9), '9.90');
  assert.equal(formatCreditsDecimal(9), '9.00');
  assert.equal(formatCreditsDecimal(99.85), '99.85');
  assert.equal(formatCreditsDecimal(0.02), '0.02');
  assert.equal(computeBalanceAfterStudio(10.0), 9.9);

  assert.equal(
    formatStudioPreCostBanner(100),
    'هذه التوليدة هتكلف 0.1 كريديت - رصيدك الحالي 100.00 - رصيدك بعد التوليد 99.90'
  );
  assert.equal(
    formatStudioPostDeductionBanner(9.9),
    'تم خصم 0.1 كريديت - رصيدك الجديد 9.90'
  );
  assert.equal(
    formatStudioDialectHeader('سعودية'),
    'اللهجة المستخدمة: سعودية (على حسب الدولة المستهدفة)'
  );
  assert.equal(
    formatStudioCreditLogMessage('عباية', 'السعودية'),
    'استوديو - عباية - السعودية - خصم 0.1 كريديت'
  );
});

test('resolveCountryDialectSpec maps all 19 Arab countries strictly to their dialect and other to Fusha', () => {
  const expected: Array<[string, string]> = [
    ['EG', 'مصرية'],
    ['SA', 'سعودية'],
    ['AE', 'إماراتية'],
    ['KW', 'كويتية'],
    ['QA', 'قطرية'],
    ['BH', 'بحرينية'],
    ['OM', 'عمانية'],
    ['JO', 'أردنية'],
    ['MA', 'مغربية'],
    ['DZ', 'جزائرية'],
    ['TN', 'تونسية'],
    ['IQ', 'عراقية'],
    ['YE', 'يمنية'],
    ['LB', 'لبنانية'],
    ['SY', 'سورية'],
    ['PS', 'فلسطينية'],
    ['SD', 'سودانية'],
    ['LY', 'ليبية'],
    ['MR', 'موريتانية'],
    ['OTHER', 'فصحى مبسطة'],
    ['UNKNOWN_XYZ', 'فصحى مبسطة'],
  ];

  for (const [country, dialectLabel] of expected) {
    const spec = resolveCountryDialectSpec(country);
    assert.equal(spec.dialectLabelAr, dialectLabel, `Mismatch for ${country}`);
  }

  const options = getAdStudioCountryOptions();
  assert.ok(options.length >= 22);
  assert.ok(options.some((o) => o.code === 'SA' && o.currencyAr === 'ريال'));
  assert.ok(options.some((o) => o.code === 'EG' && o.currencyAr === 'جنيه'));
  assert.ok(options.some((o) => o.code === 'OTHER' && o.dialectLabelAr === 'فصحى مبسطة'));
});

test('parseAndValidateAdStudioResult validates sections, verbatim price, wordCount, altHooks, videoCues, and favorite size', () => {
  const { spec } = buildAdStudioPrompts({
    productName: 'عباية',
    priceText: '300 ريال',
    targetCountry: 'SA',
  });
  assert.equal(spec.dialectLabelAr, 'سعودية');

  const sampleJson = JSON.stringify({
    s15: {
      sections: {
        hook: 'وش رايك بعباية تفوز بأناقتك؟',
        showcase: 'خامة كريب ناعمة وما تتكسر أبد.',
        price: 'السعر الحين 300 ريال فقط',
        cta: 'اطلبيها الحين والدفع عند الاستلام.',
      },
      voiceover: 'وش رايك بعباية كريب تفوز بأناقتك كل يوم؟ خامة فخمة وبـ 300 ريال بس، اطلبيها الحين والدفع عند الاستلام.',
      altHooks: ['هوك سعودي ١', 'هوك سعودي ٢', 'هوك سعودي ٣'],
      videoCues: [
        { sentence: 'وش رايك بعباية كريب تفوز بأناقتك؟', visual: 'لقطة مقربة لقماش العباية' },
        { sentence: 'اطلبيها الحين والدفع عند الاستلام.', visual: 'عرض السعر 300 ريال مع التوصيل' },
      ],
    },
    s30: {
      sections: {
        hook: 'تعبك كوي العباية كل مشوار؟',
        problem: 'الأقمشة العادية تتكسر بسرعة.',
        solution: 'عباية الكريب الملكي تظل مرتبة طول اليوم.',
        offer: 'توصيل سريع في السعودية.',
        proof: 'أكثر من ألف عميلة في الرياض وجدة.',
        price: 'فقط 300 ريال',
        cta: 'اضغطي طلب الحين.',
      },
      voiceover: 'تعبك كوي العباية كل يوم؟ هالعباية خامتها ما تتكسر ومجربة في الرياض وجدة، السعر 300 ريال والدفع عند الاستلام.',
      altHooks: ['هوك ٣٠ ١', 'هوك ٣٠ ٢', 'هوك ٣٠ ٣'],
      videoCues: [
        { sentence: 'تعبك كوي العباية كل يوم؟', visual: 'عرض مقارنة بين القماش العادي والكريب' },
        { sentence: 'السعر 300 ريال والدفع عند الاستلام.', visual: 'بطاقة السعر وزر الطلب' },
      ],
    },
    s60: {
      sections: {
        hook: 'قصة سارة مع عباية المشاوير اليومية',
        story: 'سارة كانت تقضي وقت طويل بالكي قبل الدوام.',
        problem: 'التجعد يضيع الوقت.',
        solution: 'طلبت عباية الكريب الأصلية.',
        features: 'خامة باردة وخياطة متقنة ووزن خفيف.',
        offer: 'شحن سريع لباب بيتك.',
        proof: 'تقييم 5 نجوم من بنات المملكة.',
        price: 'السعر 300 ريال شامل العرض',
        cta: 'احجزي مقاسك الحين.',
      },
      voiceover: 'يا طويل العمر، سارة كانت دايم تتأخر بالدوام بسبب كي العباية، لين جربت عباية الكريب الأصلية الباردة والخفيفة بـ 300 ريال بس والدفع عند الاستلام في كل مدن السعودية.',
      altHooks: ['هوك ٦٠ ١', 'هوك ٦٠ ٢', 'هوك ٦٠ ٣'],
      videoCues: [
        { sentence: 'سارة كانت دايم تتأخر بالدوام.', visual: 'مشهد سريع داخل المنزل' },
        { sentence: 'جربت عباية الكريب الأصلية.', visual: 'استعراض تفصيلي للخامة والحركة' },
      ],
    },
  });

  const parsed = parseAndValidateAdStudioResult({
    rawContent: '```json\n' + sampleJson + '\n```',
    productName: 'عباية',
    priceText: '300 ريال',
    targetCountry: 'SA',
    providerUsed: 'Gemini (gemini-3.5-flash-lite)',
  });

  assert.equal(parsed.dialectLabelAr, 'سعودية');
  assert.equal(parsed.scripts.s15.sections.length, 4);
  assert.equal(parsed.scripts.s30.sections.length, 7);
  assert.equal(parsed.scripts.s60.sections.length, 9);
  assert.ok(parsed.scripts.s15.voiceover.includes('300 ريال'));
  assert.ok(parsed.scripts.s30.voiceover.includes('300 ريال'));
  assert.ok(parsed.scripts.s60.voiceover.includes('300 ريال'));
  assert.ok(parsed.scripts.s15.wordCount > 10);
  assert.ok(parsed.scripts.s15.readingSeconds >= 5);
  assert.equal(parsed.scripts.s15.altHooks.length, 3);
  assert.ok(parsed.scripts.s15.videoCues.length >= 2);

  const favText = formatAdStudioOutputForFavorite(parsed);
  assert.ok(favText.length <= 1950);
  const clip = formatSingleScriptForClipboard(parsed.scripts.s15, parsed);
  assert.ok(clip.includes('300 ريال') && clip.includes('سعودية'));
});
