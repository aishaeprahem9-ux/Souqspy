import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOUQSPY_CLOUDINARY_ROOT,
  buildOptimizedCloudinaryUrl,
  buildPaymentReceiptPublicId,
  deleteFromCloudinary,
  getSouqSpyCloudinaryConfig,
  isSafeCloudinaryUrl,
  resolveSouqSpyFolder,
  signCloudinaryParams,
  uploadBufferToCloudinary,
  uploadRemoteMediaToCloudinary,
} from './cloudinary.ts';

test('enforces souqspy/ subfolder isolation and rejects external folders', () => {
  assert.equal(resolveSouqSpyFolder('ads'), `${SOUQSPY_CLOUDINARY_ROOT}/ads`);
  assert.equal(resolveSouqSpyFolder('landing-pages'), `${SOUQSPY_CLOUDINARY_ROOT}/landing-pages`);
  assert.equal(resolveSouqSpyFolder('payments'), `${SOUQSPY_CLOUDINARY_ROOT}/payments`);
  assert.throws(
    () => resolveSouqSpyFolder('other_site' as never),
    /FORBIDDEN_CLOUDINARY_FOLDER/
  );
});

test('applies automatic lightweight format and compression transformations', () => {
  const img = buildOptimizedCloudinaryUrl(
    'https://res.cloudinary.com/demo/image/upload/v123/souqspy/ads/pic.jpg',
    'image'
  );
  assert.equal(img, 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v123/souqspy/ads/pic.jpg');

  const vid = buildOptimizedCloudinaryUrl(
    'https://res.cloudinary.com/demo/video/upload/v123/souqspy/ads/clip.mp4',
    'video'
  );
  assert.equal(vid, 'https://res.cloudinary.com/demo/video/upload/f_auto,q_auto:good/v123/souqspy/ads/clip.mp4');
});

test('requires all 3 server-side Cloudinary env vars', () => {
  assert.equal(getSouqSpyCloudinaryConfig({}), null);
  assert.equal(getSouqSpyCloudinaryConfig({ CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_API_KEY: 'k' }), null);
  assert.deepEqual(
    getSouqSpyCloudinaryConfig({
      CLOUDINARY_CLOUD_NAME: 'souqspy-cloud',
      CLOUDINARY_API_KEY: '123',
      CLOUDINARY_API_SECRET: 'sec',
    }),
    { cloudName: 'souqspy-cloud', apiKey: '123', apiSecret: 'sec' }
  );
});

test('computes deterministic SHA-1 upload signature and rejects local/SSRF URLs', async () => {
  const sig1 = signCloudinaryParams({ timestamp: 1700000000, folder: 'souqspy/ads' }, 'my_secret');
  const sig2 = signCloudinaryParams({ folder: 'souqspy/ads', timestamp: 1700000000 }, 'my_secret');
  assert.equal(sig1, sig2);
  assert.equal(sig1.length, 40);

  await assert.rejects(
    () =>
      uploadRemoteMediaToCloudinary({
        sourceUrl: 'http://127.0.0.1/secret',
        subfolder: 'ads',
        resourceType: 'image',
        config: { cloudName: 'c', apiKey: 'k', apiSecret: 's' },
      }),
    /UNSAFE_MEDIA_URL/
  );
});

test('builds SOUQ-XXXX_YYYY-MM-DD_HH-MM-SS receipt public_id and validates Cloudinary HTTPS URLs', async () => {
  const fixedDate = new Date('2026-12-08T10:15:30.000Z');
  const publicId = buildPaymentReceiptPublicId('SOUQ-1042', fixedDate);
  assert.equal(publicId, 'SOUQ-1042_2026-12-08_10-15-30');

  assert.equal(isSafeCloudinaryUrl('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/souqspy/payments/test.jpg'), true);
  assert.equal(isSafeCloudinaryUrl('https://firebasestorage.googleapis.com/v0/b/app/o/proof.jpg'), false);
  assert.equal(isSafeCloudinaryUrl('http://res.cloudinary.com/demo/image/upload/test.jpg'), false);

  const uploaded = await uploadBufferToCloudinary({
    buffer: Buffer.from('fake-jpeg-bytes'),
    mimeType: 'image/jpeg',
    publicId,
    subfolder: 'payments',
    resourceType: 'image',
    config: { cloudName: 'demo', apiKey: 'key', apiSecret: 'secret' },
    fetchImpl: async (_url, init) => {
      const form = init?.body as FormData;
      assert.equal(form.get('folder'), 'souqspy/payments');
      assert.equal(form.get('public_id'), publicId);
      return new Response(
        JSON.stringify({
          secure_url: `https://res.cloudinary.com/demo/image/upload/v1/souqspy/payments/${publicId}.jpg`,
          public_id: `souqspy/payments/${publicId}`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  assert.equal(uploaded.public_id, `souqspy/payments/${publicId}`);
  assert.ok(uploaded.url.includes('/upload/f_auto,q_auto/'));
});

test('deleteFromCloudinary deletes souqspy/payments/ assets and blocks any external path', async () => {
  await assert.rejects(
    () =>
      deleteFromCloudinary({
        publicId: 'other_folder/receipt_1',
        config: { cloudName: 'demo', apiKey: 'key', apiSecret: 'secret' },
      }),
    /FORBIDDEN_DELETE_PATH/
  );

  const res = await deleteFromCloudinary({
    publicId: 'souqspy/payments/SOUQ-1042_2026-12-08_10-15-30',
    config: { cloudName: 'demo', apiKey: 'key', apiSecret: 'secret' },
    fetchImpl: async (url) => {
      assert.ok(String(url).endsWith('/image/destroy'));
      return new Response(JSON.stringify({ result: 'ok' }), { status: 200 });
    },
  });

  assert.equal(res.deleted, true);
  assert.equal(res.result, 'ok');
});
