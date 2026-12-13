import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARABIC_PDF_EXPORT_CREDIT_COST,
  WHITE_LABEL_ACTIVATION_CREDIT_COST,
  buildArabicPdfReportHtml,
  buildPdfAdminMessage,
  buildPdfExportSuccessMessage,
  buildPdfInsufficientMessage,
  buildWhiteLabelAdminMessage,
  buildWhiteLabelInsufficientMessage,
  buildWhiteLabelSuccessMessage,
  formatArabicPdfFilename,
} from './agencyBilling';

test('defines exact White Label (1) and Arabic PDF (0.5) credit costs', () => {
  assert.equal(WHITE_LABEL_ACTIVATION_CREDIT_COST, 1);
  assert.equal(ARABIC_PDF_EXPORT_CREDIT_COST, 0.5);
});

test('formats Arabic PDF filename with agency name and DD-MM-YYYY date', () => {
  const fixedDate = new Date(2026, 11, 10); // 10-12-2026
  assert.equal(
    formatArabicPdfFilename('وكالة نور', fixedDate),
    'تقرير-وكالة-نور-10-12-2026.pdf'
  );
  assert.equal(
    formatArabicPdfFilename('  وكالة: نور/للتسويق  ', fixedDate),
    'تقرير-وكالة-نورللتسويق-10-12-2026.pdf'
  );
});

test('returns exact Arabic billing messages for White Label and PDF', () => {
  assert.equal(
    buildWhiteLabelInsufficientMessage(),
    'رصيدك مش كفاية، محتاج 1 كريديت لتفعيل White Label'
  );
  assert.equal(
    buildWhiteLabelAdminMessage(),
    'أنت ADMIN - مجاني لك - لو كنت مستخدم عادي كانت هتكلف 1 كريديت'
  );
  assert.equal(
    buildWhiteLabelSuccessMessage({
      isAlreadyActivated: false,
      isAdminOrUnlimited: false,
      remainingCredits: 9,
    }),
    'تم تفعيل وضع White Label وخصم 1 كريديت - رصيدك الحالي: 9.0'
  );
  assert.ok(
    buildWhiteLabelSuccessMessage({
      isAlreadyActivated: true,
      isAdminOrUnlimited: false,
      remainingCredits: 9,
    }).includes('مجاناً')
  );
  assert.equal(buildPdfInsufficientMessage(), 'رصيدك مش كفاية');
  assert.equal(
    buildPdfAdminMessage(),
    'أنت ADMIN - مجاني لك - لو كنت مستخدم عادي كانت هتكلف 0.5 كريديت'
  );
  assert.equal(
    buildPdfExportSuccessMessage({
      isAdminOrUnlimited: false,
      remainingCredits: 9.5,
    }),
    'تم تنزيل تقرير PDF وخصم 0.5 كريديت - رصيدك الحالي: 9.5'
  );
});

test('builds inline-styled RTL Arabic PDF report HTML containing all live metrics and ads safely escaped', () => {
  const html = buildArabicPdfReportHtml({
    agencyTitle: 'وكالة نور',
    clientName: 'متجر الهدى <script>',
    recommendation: 'ركز على إعلانات الفيديو القصير',
    userIdentifier: 'SOUQ-1001',
    dateLabel: '10/12/2026',
    analyzedAdsCount: 67,
    favoritesCount: 17,
    competitorsCount: 6,
    connectedStoresCount: 2,
    subscriptionsCount: 1,
    topAds: [
      {
        advertiserName: 'كوكو شوبينج',
        countryLabel: '🇪🇬 مصر',
        platform: 'Facebook',
        daysRunning: 394,
        priceText: '7800 EGP',
      },
      {
        advertiserName: 'حرق اسعار',
        countryLabel: '🇪🇬 مصر',
        platform: 'Facebook',
        daysRunning: 169,
        priceText: '279 EGP',
      },
    ],
  });

  assert.ok(html.includes('وكالة نور'));
  assert.ok(html.includes('صادر عن وكالة نور'));
  assert.ok(html.includes('67'));
  assert.ok(html.includes('17'));
  assert.ok(html.includes('6'));
  assert.ok(html.includes('كوكو شوبينج'));
  assert.ok(html.includes('394 يوم'));
  assert.ok(html.includes('7800 EGP'));
  assert.ok(html.includes('حرق اسعار'));
  assert.ok(html.includes('169 يوم'));
  assert.ok(html.includes('279 EGP'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('oklch'));
});
