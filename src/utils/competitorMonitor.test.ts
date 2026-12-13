import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPETITOR_FOLLOW_CREDIT_COST,
  MAX_COMPETITORS_LIMIT,
  buildFollowSuccessMessage,
  buildInsufficientFollowCreditMessage,
  countRealAdsForTrackedCompetitor,
  formatCompetitorCredit,
  isCompetitorAlreadyTracked,
  normalizeCompetitorName,
  searchCompetitorPages,
  validateWhatsAppAlertPhone,
} from './competitorMonitor';
import type { AlertDoc, RealAdDoc } from '../types';

function makeAd(id: string, advertiser: string, country = 'EG', days = 3): RealAdDoc {
  return {
    id,
    advertiser_name: advertiser,
    ad_text: `إعلان حقيقي من ${advertiser}`,
    media_url: null,
    media_type: 'image',
    country,
    platform: 'Facebook',
    start_date: '2026-12-08',
    days_running: days,
    ad_library_url: `https://www.facebook.com/ads/library/?id=${id}`,
    price: 250,
    previous_price: null,
    currency: 'EGP',
    cod_detected: true,
    category: 'Beauty',
    dialect: 'egyptian',
    video_type: 'UGC',
    is_top10: false,
    top10_region: '',
    source: 'apify',
    fetched_by: 'u1',
  };
}

test('normalizeCompetitorName strips hamzas, harakat, punctuation, and extra whitespace', () => {
  assert.equal(
    normalizeCompetitorName('  كُوكُو  شوبينج — لجميع  لوازم الكوافير! '),
    'كوكو شوبينج لجميع لوازم الكوافير'
  );
  assert.equal(
    normalizeCompetitorName('أحلى حرق أسعار أكبر التجار'),
    'احلي حرق اسعار اكبر التجار'
  );
});

test('searchCompetitorPages matches any partial/normalized page name dynamically and keeps real ad counts', () => {
  const ads: RealAdDoc[] = [
    makeAd('1', 'كوكو شوبينج لجميع لوازم الكوافير', 'EG'),
    makeAd('2', 'كوكو شوبينج لجميع لوازم الكوافير', 'EG'),
    makeAd('3', 'كوكو شوبينج لجميع لوازم الكوافير', 'EG'),
    makeAd('4', 'حرق اسعار اكبر التجار', 'EG'),
    makeAd('5', 'حرق اسعار اكبر التجار', 'SA'),
    makeAd('6', 'متجر النخبة للعطور الفاخرة', 'SA'),
  ];

  // Dynamic partial match: "كوكو"
  const res1 = searchCompetitorPages(ads, '  كُوكُو ', 'ALL');
  assert.equal(res1.found, true);
  assert.equal(res1.matches.length, 1);
  assert.equal(res1.matches[0].pageName, 'كوكو شوبينج لجميع لوازم الكوافير');
  assert.equal(res1.matches[0].adCount, 3);

  // Dynamic partial match: "حرق"
  const res2 = searchCompetitorPages(ads, 'حرق', 'ALL');
  assert.equal(res2.found, true);
  assert.equal(res2.matches.length, 1);
  assert.equal(res2.matches[0].pageName, 'حرق اسعار اكبر التجار');
  assert.equal(res2.matches[0].adCount, 2);

  // Country-specific count check for "حرق"
  const res2Eg = searchCompetitorPages(ads, 'حرق', 'EG');
  assert.equal(res2Eg.found, true);
  assert.equal(res2Eg.matches[0].adCount, 1);

  // Arbitrary new page name without hardcoding: "النخبة"
  const res3 = searchCompetitorPages(ads, 'النخبه', 'ALL');
  assert.equal(res3.found, true);
  assert.equal(res3.matches[0].pageName, 'متجر النخبة للعطور الفاخرة');
  assert.equal(res3.matches[0].adCount, 1);
});

test('searchCompetitorPages returns found=false and dynamic close suggestions when page is missing', () => {
  const ads: RealAdDoc[] = [
    makeAd('1', 'كوكو شوبينج لجميع لوازم الكوافير', 'EG'),
    makeAd('2', 'حرق اسعار اكبر التجار', 'EG'),
    makeAd('3', 'متجر النخبة للعطور', 'SA'),
  ];

  const missing = searchCompetitorPages(ads, 'اسعار التجار جدة', 'ALL');
  assert.equal(missing.found, false);
  assert.equal(missing.matches.length, 0);
  assert.ok(missing.suggestions.length > 0);
  assert.equal(missing.suggestions[0].pageName, 'حرق اسعار اكبر التجار');
});

test('countRealAdsForTrackedCompetitor matches real ad counts from search data instead of 0', () => {
  const ads: RealAdDoc[] = [
    makeAd('1', 'كوكو شوبينج لجميع لوازم الكوافير', 'EG'),
    makeAd('2', 'كوكو شوبينج لجميع لوازم الكوافير', 'EG'),
    makeAd('3', 'حرق اسعار اكبر التجار', 'SA'),
  ];
  assert.equal(countRealAdsForTrackedCompetitor(ads, 'كوكو شوبينج لجميع لوازم الكوافير', 'EG').count, 2);
  assert.equal(countRealAdsForTrackedCompetitor(ads, 'كوكو', 'EG').count, 2);
  assert.equal(countRealAdsForTrackedCompetitor(ads, 'حرق اسعار اكبر التجار', 'SA').count, 1);
});

test('credit constants, formatting, limit, duplicate detection, and WhatsApp validation match exact rules', () => {
  assert.equal(COMPETITOR_FOLLOW_CREDIT_COST, 0.2);
  assert.equal(MAX_COMPETITORS_LIMIT, 20);
  assert.equal(formatCompetitorCredit(10), '10.0');
  assert.equal(formatCompetitorCredit(9.8), '9.8');
  assert.equal(formatCompetitorCredit(9.6), '9.6');
  assert.equal(formatCompetitorCredit(0.1), '0.1');

  assert.equal(
    buildFollowSuccessMessage({ isAdminOrUnlimited: false, remainingCredits: 9.8 }),
    'تمت الإضافة - اتخصم 0.2 - رصيدك الحالي: 9.8'
  );
  assert.equal(
    buildFollowSuccessMessage({ isAdminOrUnlimited: true, remainingCredits: 999999 }),
    'أنت ADMIN - هذه العملية مجانية لك - لو كنت مستخدم عادي كانت هتكلف 0.2 كريديت'
  );
  assert.equal(
    buildInsufficientFollowCreditMessage(0.1),
    'رصيدك مش كفاية، اشحن عشان تضيف منافس - محتاج 0.2 ورصيدك 0.1'
  );

  const tracked: AlertDoc[] = [
    {
      id: 'a1',
      uid: 'u1',
      competitor_name: 'أحلى حرق أسعار',
      country: 'EG',
      last_ad_count: 5,
      new_ads_found: 0,
    },
  ];
  assert.equal(isCompetitorAlreadyTracked(tracked, 'احلي حرق اسعار'), true);
  assert.equal(isCompetitorAlreadyTracked(tracked, 'متجر آخر'), false);

  assert.equal(validateWhatsAppAlertPhone('+20 101 234 5678').valid, true);
  assert.equal(validateWhatsAppAlertPhone('+20 101 234 5678').cleaned, '+201012345678');
  assert.equal(validateWhatsAppAlertPhone('123').valid, false);
});
