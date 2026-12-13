const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { routeCoArenaAI } = require('./ai-router');

const DEFAULT_DATABASE_ID = 'ai-studio-66d8334a-cbf7-4f23-adb8-cf4b8aedb17d';
let databaseId = process.env.FIRESTORE_DATABASE_ID || DEFAULT_DATABASE_ID;
try {
  const cfg = require('../firebase-applet-config.json');
  if (cfg && cfg.firestoreDatabaseId) {
    databaseId = cfg.firestoreDatabaseId;
  }
} catch {
  // Deployed functions bundle only uploads ./functions; keep DEFAULT_DATABASE_ID
}

initializeApp();
const db = databaseId && databaseId !== '(default)' ? getFirestore(databaseId) : getFirestore();

const PRIMARY_ADMIN_GMAIL = 'maadcox52@gmail.com';

async function isAdminUser(email) {
  if (!email) return false;
  return String(email).trim().toLowerCase() === PRIMARY_ADMIN_GMAIL;
}

function toMillis(val) {
  if (!val) return null;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

exports.deductCredits = onDocumentCreated(
  {
    document: 'ai_usage/{usageId}',
    region: 'europe-west1',
    ...(databaseId && databaseId !== '(default)' ? { database: databaseId } : {}),
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const usage = snap.data() || {};
    if (!usage.uid || usage.status === 'error' || usage.credits_deducted === true) {
      return;
    }

    const userRef = db.collection('users').doc(usage.uid);
    const adminBypass = await isAdminUser(usage.user_gmail);
    if (adminBypass) return;

    await db.runTransaction(async (tx) => {
      const freshUsageSnap = await tx.get(snap.ref);
      if (freshUsageSnap.exists && freshUsageSnap.data()?.credits_deducted === true) {
        return;
      }

      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) return;
      const user = userSnap.data() || {};
      if (user.ai_unlimited === true) return;

      const currentCredits = Number(user.ai_credits || 0);
      const nextCredits = Math.max(0, currentCredits - 1);
      tx.update(userRef, {
        ai_credits: nextCredits,
        updated_at: FieldValue.serverTimestamp(),
      });
      tx.update(snap.ref, {
        credits_deducted: true,
        credits_deducted_at: FieldValue.serverTimestamp(),
      });
    });
  }
);

exports.runCoArenaFeature = onCall({ secrets: ['COARENA_API_KEY'], timeoutSeconds: 60 }, async (request) => {
  if (!request.auth || !request.auth.token.email_verified) {
    throw new HttpsError('unauthenticated', 'Google sign-in required.');
  }

  const uid = request.auth.uid;
  const userGmail = request.auth.token.email || '';
  const adminBypass = await isAdminUser(userGmail);
  const userSnap = await db.collection('users').doc(uid).get();

  if (!userSnap.exists && !adminBypass) {
    throw new HttpsError('permission-denied', 'User profile not found.');
  }

  const user = userSnap.exists ? userSnap.data() : { dialect: 'egyptian' };

  if (!adminBypass) {
    if (user.suspended === true) {
      throw new HttpsError('permission-denied', 'تم إيقاف حسابك من الإدارة.');
    }
    if (!user.plan || user.plan === 'NONE') {
      throw new HttpsError('permission-denied', 'اشترك عبر واتساب عشان تفتح أدوات الذكاء الاصطناعي.');
    }
    const expMs = toMillis(user.expires_at);
    if (expMs === null || expMs <= Date.now()) {
      throw new HttpsError('permission-denied', 'باقتك خلصت، جدد عبر واتساب.');
    }
    if (!user.ai_unlimited && (user.ai_credits || 0) <= 0) {
      throw new HttpsError('resource-exhausted', 'رصيدك خلص، جدد باقتك عبر واتساب');
    }
  }

  const { feature, systemPrompt, userPrompt, dialect } = request.data || {};
  if (!feature || !userPrompt) {
    throw new HttpsError('invalid-argument', 'feature and userPrompt are required.');
  }

  const apiKey = process.env.COARENA_API_KEY;
  try {
    const result = await routeCoArenaAI({
      apiKey,
      feature,
      systemPrompt: systemPrompt || 'You are SouqSpy Arab E-Commerce & COD Ad Intelligence Analyst.',
      userPrompt,
      dialect: dialect || user.dialect || 'egyptian',
    });

    await db.collection('ai_usage').add({
      uid,
      user_gmail: userGmail,
      feature,
      ai_used: result.ai_used,
      tokens: result.tokens,
      cost: result.cost,
      status: result.status,
      dialect: dialect || user.dialect || 'egyptian',
      created_at: FieldValue.serverTimestamp(),
    });

    return result;
  } catch (err) {
    await db.collection('ai_usage').add({
      uid,
      user_gmail: userGmail,
      feature,
      ai_used: 'failed',
      tokens: 0,
      cost: 0,
      status: 'error',
      dialect: dialect || user.dialect || 'egyptian',
      created_at: FieldValue.serverTimestamp(),
    });

    throw new HttpsError('unavailable', 'الذكاء الاصطناعي مشغول حالياً، حاول بعد دقيقة');
  }
});
