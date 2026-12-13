import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_RELEVANCE_CONFIDENCE,
  evaluateAdRelevance,
  expandMultilingualSynonyms,
  isAdBlockedAsIrrelevant,
} from './relevanceEngine';

const makeAd = (
  ad_text: string,
  advertiser_name = 'Store',
  category = 'General',
  extra?: { price?: number | null; media_url?: string | null }
) => ({
  ad_text,
  advertiser_name,
  category,
  ...extra,
});

const LONG_STORY_FILLER = 'هذا نص قصة طويلة جداً عن تجربة يومية ومواقف مختلفة لا علاقة لها بالمنتج المعلن عنه. '.repeat(25);

test('Test 1: Search "Jacket" France -> Matches real jackets, rejects tea, AWS, and story trap', () => {
  const realJacket = evaluateAdRelevance(
    makeAd('Veste Hiver Imperméable — Livraison rapide en France 49€'),
    'Jacket'
  );
  assert.equal(realJacket.relevant, true);
  assert.ok(realJacket.confidence >= MIN_RELEVANCE_CONFIDENCE);

  const teaAd = evaluateAdRelevance(
    makeAd('Thé Vert Bio Détox — Perdez du poids naturellement'),
    'Jacket'
  );
  assert.equal(teaAd.relevant, false);

  const awsAd = evaluateAdRelevance(
    makeAd('AWS Cloud Computing Jacket Promo — Learn cloud devops'),
    'Jacket'
  );
  assert.equal(awsAd.relevant, false);

  const storyTrap = evaluateAdRelevance(
    makeAd(`شاي أخضر طبيعي للتخسيس السريع — ${LONG_STORY_FILLER} وبعدين اشتريت جاكيت وانا بشرب الشاي`),
    'Jacket'
  );
  assert.equal(storyTrap.relevant, false);
});

test('Test 2: Search "Watch" USA -> Matches wrist watch, rejects repair, phone case, wall clock', () => {
  const realWatch = evaluateAdRelevance(
    makeAd('Luxury Waterproof Wrist Watch for Men — 50% Off Today'),
    'Watch'
  );
  assert.equal(realWatch.relevant, true);
  assert.ok(realWatch.confidence >= MIN_RELEVANCE_CONFIDENCE);

  const repairAd = evaluateAdRelevance(
    makeAd('Fast Watch Repair Service in New York — Same Day'),
    'Watch'
  );
  assert.equal(repairAd.relevant, false);

  const phoneCaseAd = evaluateAdRelevance(
    makeAd('Apple Watch & iPhone Phone Case Bundle'),
    'Watch'
  );
  assert.equal(phoneCaseAd.relevant, false);

  const wallClockAd = evaluateAdRelevance(
    makeAd('Modern Wall Clock for Living Room Decor'),
    'Watch'
  );
  assert.equal(wallClockAd.relevant, false);
});

test('Test 3: Search "شاي" Egypt -> Only tea products, rejects jackets', () => {
  const realTea = evaluateAdRelevance(
    makeAd('شاي أخضر ماتشا طبيعي 100% — توصيل لجميع المحافظات'),
    'شاي'
  );
  assert.equal(realTea.relevant, true);

  const jacketAd = evaluateAdRelevance(
    makeAd('جاكيت شتوي ووتربروف مبطن فرو — سعر خاص'),
    'شاي'
  );
  assert.equal(jacketAd.relevant, false);
});

test('Test 4: Search "كريم تفتيح" Egypt -> Only whitening creams, rejects clinics', () => {
  const realCream = evaluateAdRelevance(
    makeAd('كريم تفتيح البشرة الفوري بالأربوتين وفيتامين سي'),
    'كريم تفتيح'
  );
  assert.equal(realCream.relevant, true);

  const clinicAd = evaluateAdRelevance(
    makeAd('عيادة تجميل متخصصة — احجز كشف لتجربة كريم تفتيح البشرة مع دكتور جلدية'),
    'كريم تفتيح'
  );
  assert.equal(clinicAd.relevant, false);

  const plainCream = evaluateAdRelevance(
    makeAd('كريم ترطيب لليدين بزبدة الشيا الطبيعية'),
    'كريم تفتيح'
  );
  assert.equal(plainCream.relevant, false);
});

test('Test 5: Search "Chair" USA -> Only chairs, rejects chair mentioned in story', () => {
  const realChair = evaluateAdRelevance(
    makeAd('Ergonomic Office Chair with Lumbar Support — Free Shipping'),
    'Chair'
  );
  assert.equal(realChair.relevant, true);

  const storyChair = evaluateAdRelevance(
    makeAd('Premium Desk Organizer for Your Office — I was sitting in a chair when I built this company'),
    'Chair'
  );
  assert.equal(storyChair.relevant, false);
});

test('Test 6: Search "Veste" France -> Only vestes/jackets, rejects unrelated', () => {
  const realVeste = evaluateAdRelevance(
    makeAd('Veste en Cuir Homme — Nouvelle Collection Automne'),
    'Veste'
  );
  assert.equal(realVeste.relevant, true);

  const arJacket = evaluateAdRelevance(
    makeAd('جاكيت جلد طبيعي مستورد — خصم 40%'),
    'Veste'
  );
  assert.equal(arJacket.relevant, true);

  const unrelated = evaluateAdRelevance(
    makeAd('Crème Hydratante Visage Bio — Made in France'),
    'Veste'
  );
  assert.equal(unrelated.relevant, false);
});

test('Blocklist hides ad after 3 distinct users mark it irrelevant for same keyword', () => {
  const map = { 'jacket::ad_99': ['u1', 'u2'] };
  assert.equal(isAdBlockedAsIrrelevant('ad_99', 'Jacket', map), false);
  const map3 = { 'jacket::ad_99': ['u1', 'u2', 'u3'] };
  assert.equal(isAdBlockedAsIrrelevant('ad_99', 'Jacket', map3), true);
  assert.equal(isAdBlockedAsIrrelevant('ad_99', 'Watch', map3), false);
});

test('Polysemy Test A: "Watch" USA accepts physical watches & rejects TikTok/Paramount+/Chrome/AWS verb ads', () => {
  const pixelWatch = evaluateAdRelevance(
    makeAd('Google Pixel Watch 3 — Track your health. $349 Shop Now', 'Google Store'),
    'Watch'
  );
  assert.equal(pixelWatch.relevant, true);

  const bulovaWatch = evaluateAdRelevance(
    makeAd('Bulova Men’s Classic Watch — Automatic Chronograph $299', 'Bulova'),
    'Watch'
  );
  assert.equal(bulovaWatch.relevant, true);

  const appleBand = evaluateAdRelevance(
    makeAd('Apple Watch Band Titanium — Buy Now $49', 'Accessory Co'),
    'Watch'
  );
  assert.equal(appleBand.relevant, true);

  const garminWatch = evaluateAdRelevance(
    makeAd('Garmin Watch GPS Multisport — Order Now', 'Garmin', 'Fashion', {
      media_url: 'https://cdn.example.com/garmin.jpg',
    }),
    'Watch'
  );
  assert.equal(garminWatch.relevant, true);

  const tiktokAd = evaluateAdRelevance(
    makeAd('Every watch is a small moment. Discover more creators today.', 'TikTok'),
    'Watch'
  );
  assert.equal(tiktokAd.relevant, false);

  const paramountAd = evaluateAdRelevance(
    makeAd('Watch now! Stream the biggest movies and live sports.', 'Paramount+'),
    'Watch'
  );
  assert.equal(paramountAd.relevant, false);

  const chromeAd = evaluateAdRelevance(
    makeAd('Google Chrome — watch me play seamlessly across tabs', 'Google Chrome'),
    'Watch'
  );
  assert.equal(chromeAd.relevant, false);

  const awsAd = evaluateAdRelevance(
    makeAd('Watch AI agents automate your workflow in production', 'AWS'),
    'Watch'
  );
  assert.equal(awsAd.relevant, false);

  // Bare verb "watch" must NOT be in expanded synonyms
  const expanded = expandMultilingualSynonyms('watch').map((s) => s.toLowerCase());
  assert.equal(expanded.includes('watch'), false);
  assert.equal(expanded.includes('smartwatch'), true);
});

test('Polysemy Test B: "Ring" USA accepts jewelry rings & rejects verb ads', () => {
  const realRing = evaluateAdRelevance(
    makeAd('14K Gold Diamond Ring — Limited Stock $599 Shop Now', 'Fine Jewelry'),
    'Ring'
  );
  assert.equal(realRing.relevant, true);

  const bellAd = evaluateAdRelevance(
    makeAd('Ring the bell for dinner! Check out our new kitchen timer.', 'Home Co'),
    'Ring'
  );
  assert.equal(bellAd.relevant, false);

  const ringNowAd = evaluateAdRelevance(
    makeAd('Ring now for a free roofing estimate in your area!', 'Local Roofers'),
    'Ring'
  );
  assert.equal(ringNowAd.relevant, false);
});

test('Polysemy Test C: "Book" accepts physical books & rejects booking verbs', () => {
  const realBook = evaluateAdRelevance(
    makeAd('Hardcover Bestseller Book — 320 pages $24.99 Buy Now', 'Bookshop'),
    'Book'
  );
  assert.equal(realBook.relevant, true);

  const flightAd = evaluateAdRelevance(
    makeAd('Book your flight to Paris today and save $100!', 'Airlines'),
    'Book'
  );
  assert.equal(flightAd.relevant, false);

  const bookNowAd = evaluateAdRelevance(
    makeAd('Book now for our weekend spa retreat! $199', 'Luxury Spa'),
    'Book'
  );
  assert.equal(bookNowAd.relevant, false);
});

