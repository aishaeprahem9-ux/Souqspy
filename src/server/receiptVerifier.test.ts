import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  dispatchOwnerWhatsappWebhook,
  fetchCloudinaryReceiptAsBase64,
  verifyAndProcessReceipt,
} from './receiptVerifier.ts';
import {
  DUPLICATE_RECEIPT_MSG,
  RECEIPT_APPROVED_MSG,
  RECEIPT_REJECTED_MSG,
} from '../utils/paymentVerification.ts';

function sha256(seed: string): string {
  return crypto.createHash('sha256').update(seed).digest('hex');
}

test('fetchCloudinaryReceiptAsBase64 fetches from res.cloudinary.com and rejects non-Cloudinary URLs', async () => {
  await assert.rejects(
    () =>
      fetchCloudinaryReceiptAsBase64({
        cloudinaryUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/y.png',
      }),
    /INVALID_CLOUDINARY_RECEIPT_URL/
  );

  const fetched = await fetchCloudinaryReceiptAsBase64({
    cloudinaryUrl: 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/souqspy/payments/SOUQ-1001_2026-12-08_10-15-30.jpg',
    fetchImpl: async () =>
      new Response(Buffer.from('hello-receipt'), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      }),
  });

  assert.equal(fetched.mimeType, 'image/jpeg');
  assert.equal(fetched.base64, Buffer.from('hello-receipt').toString('base64'));
});

test('verifyAndProcessReceipt approves valid Cloudinary receipt once, blocks duplicates, and dispatches WhatsApp webhook', async () => {
  const hash = sha256(`unique-receipt-${Date.now()}-${Math.random()}`);
  const nowIso = new Date().toISOString();
  const cloudinaryUrl = 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1/souqspy/payments/SOUQ-1020_2026-12-08_10-15-30.jpg';
  let capturedWebhookType = '';

  const first = await verifyAndProcessReceipt({
    receiptHash: hash,
    cloudinaryUrl,
    publicId: 'souqspy/payments/SOUQ-1020_2026-12-08_10-15-30',
    uploadedAt: nowIso,
    plan: 'PRO',
    currency: 'EGP',
    expectedAmount: 2500,
    expectedAmountEgp: 2500,
    expectedAmountUsd: 50,
    selectedMethod: {
      id: 'm_vf',
      name: 'فودافون كاش',
      wallet_number: '01012345678',
    },
    userName: 'سارة علي',
    userId: 'SOUQ-1020',
    analyzeFn: async (arg) => {
      assert.equal(arg.cloudinaryUrl, cloudinaryUrl);
      return {
        is_clear_receipt: true,
        extracted_amount: 2500,
        extracted_currency: 'EGP',
        extracted_datetime_iso: nowIso,
        is_recent_transfer: true,
        extracted_method: 'Vodafone Cash',
        extracted_destination: '01012345678',
        extracted_network: null,
        transaction_reference: `TX-${hash.slice(0, 10)}`,
        analysis_summary_ar: 'تحويل مطابق تماماً',
      };
    },
    webhookDispatchFn: async (payload) => {
      capturedWebhookType = payload.type;
      return { deliveredViaWebhook: true };
    },
  });

  assert.equal(first.approved, true);
  assert.equal(first.deliveredViaWebhook, true);
  assert.equal(capturedWebhookType, 'payment_activation');
  assert.equal(first.userMessage, RECEIPT_APPROVED_MSG);
  assert.ok(first.ownerWhatsappUrl?.includes('201286616845'));

  // Exact same screenshot hash submitted again -> automatically rejected
  const duplicate = await verifyAndProcessReceipt({
    receiptHash: hash,
    cloudinaryUrl,
    plan: 'PRO',
    currency: 'EGP',
    expectedAmount: 2500,
    selectedMethod: {
      id: 'm_vf',
      name: 'فودافون كاش',
      wallet_number: '01012345678',
    },
    userName: 'محتال',
    userId: 'SOUQ-1099',
    analyzeFn: async () => {
      throw new Error('Should not re-call AI for duplicate receipt hash');
    },
  });

  assert.equal(duplicate.approved, false);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.userMessage, DUPLICATE_RECEIPT_MSG);
});

test('verifyAndProcessReceipt rejects mismatched amount or non-Cloudinary URLs', async () => {
  const nonCloudinary = await verifyAndProcessReceipt({
    receiptHash: sha256('abc'),
    cloudinaryUrl: 'https://firebasestorage.googleapis.com/v0/b/app/o/proof.png',
    plan: 'PRO',
    currency: 'EGP',
    expectedAmount: 2500,
    selectedMethod: { id: 'm1', name: 'فودافون كاش', wallet_number: '01012345678' },
    userName: 'أحمد',
    userId: 'SOUQ-1005',
  });
  assert.equal(nonCloudinary.approved, false);
  assert.equal(nonCloudinary.reason, 'invalid_cloudinary_url');

  const hash = sha256(`bad-amount-${Date.now()}-${Math.random()}`);
  const nowIso = new Date().toISOString();

  const res = await verifyAndProcessReceipt({
    receiptHash: hash,
    cloudinaryUrl: 'https://res.cloudinary.com/demo/image/upload/souqspy/payments/bad.png',
    plan: 'AGENCY',
    currency: 'EGP',
    expectedAmount: 6500,
    expectedAmountEgp: 6500,
    expectedAmountUsd: 130,
    selectedMethod: {
      id: 'm_ip',
      name: 'انستاباي',
      wallet_number: 'souq@instapay',
    },
    userName: 'طارق',
    userId: 'SOUQ-1033',
    analyzeFn: async () => ({
      is_clear_receipt: true,
      extracted_amount: 1500,
      extracted_currency: 'EGP',
      extracted_datetime_iso: nowIso,
      is_recent_transfer: true,
      extracted_method: 'InstaPay',
      extracted_destination: 'souq@instapay',
      extracted_network: null,
      transaction_reference: null,
      analysis_summary_ar: 'المبلغ المحول 1500 لا يطابق أي باقة',
    }),
  });

  assert.equal(res.approved, false);
  assert.equal(res.userMessage, RECEIPT_REJECTED_MSG);

  const lowerTierHash = sha256(`downgrade-tier-${Date.now()}-${Math.random()}`);
  const downgradeRes = await verifyAndProcessReceipt({
    receiptHash: lowerTierHash,
    cloudinaryUrl: 'https://res.cloudinary.com/demo/image/upload/souqspy/payments/downgrade.png',
    plan: 'AGENCY',
    currency: 'EGP',
    expectedAmount: 6500,
    expectedAmountEgp: 6500,
    expectedAmountUsd: 130,
    selectedMethod: {
      id: 'm_ip',
      name: 'انستاباي',
      wallet_number: 'souq@instapay',
    },
    userName: 'طارق',
    userId: 'SOUQ-1033',
    analyzeFn: async () => ({
      is_clear_receipt: true,
      extracted_amount: 900,
      extracted_currency: 'EGP',
      extracted_datetime_iso: nowIso,
      is_recent_transfer: true,
      extracted_method: 'InstaPay',
      extracted_destination: 'souq@instapay',
      extracted_network: null,
      transaction_reference: `TX-${lowerTierHash.slice(0, 8)}`,
      analysis_summary_ar: 'تم تحويل 900 جنيه فقط',
    }),
    webhookDispatchFn: async () => ({ deliveredViaWebhook: true }),
  });

  assert.equal(downgradeRes.approved, true);
  assert.equal(downgradeRes.grantedPlan, 'STARTER');
  assert.equal(downgradeRes.downgradedFromSelected, true);
});

test('dispatchOwnerWhatsappWebhook sends all alert types to WHATSAPP_WEBHOOK_URL with owner number 201286616845', async () => {
  const prevUrl = process.env.WHATSAPP_WEBHOOK_URL;
  process.env.WHATSAPP_WEBHOOK_URL = 'https://hooks.example.com/souqspy-wa';
  try {
    let sentBody: Record<string, unknown> = {};
    const res = await dispatchOwnerWhatsappWebhook({
      type: 'plan_cancelled',
      message: 'تم الإلغاء من المالك - شك في نصب',
      metadata: { user_id: 'SOUQ-1088' },
      fetchImpl: async (url, init) => {
        assert.equal(url, 'https://hooks.example.com/souqspy-wa');
        sentBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });
    assert.equal(res.deliveredViaWebhook, true);
    assert.equal(sentBody.to, '201286616845');
    assert.equal(sentBody.type, 'plan_cancelled');
    assert.equal(sentBody.message, 'تم الإلغاء من المالك - شك في نصب');
  } finally {
    if (prevUrl === undefined) {
      delete process.env.WHATSAPP_WEBHOOK_URL;
    } else {
      process.env.WHATSAPP_WEBHOOK_URL = prevUrl;
    }
  }
});
