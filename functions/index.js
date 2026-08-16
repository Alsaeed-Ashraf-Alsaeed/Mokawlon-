const crypto = require('crypto');
const {onRequest} = require('firebase-functions/v2/https');
const {defineSecret, defineString} = require('firebase-functions/params');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();

const WHATSAPP_TOKEN = defineSecret('WHATSAPP_TOKEN');
const WHATSAPP_PHONE_NUMBER_ID = defineSecret('WHATSAPP_PHONE_NUMBER_ID');
const OTP_PEPPER = defineSecret('OTP_PEPPER');

const TEMPLATE_NAME = defineString('WHATSAPP_TEMPLATE_NAME', {default: 'otp_verification'});
const TEMPLATE_LANG = defineString('WHATSAPP_TEMPLATE_LANG', {default: 'ar'});
const GRAPH_VERSION = defineString('WHATSAPP_GRAPH_VERSION', {default: 'v21.0'});
// Authentication templates that carry a copy-code or one-tap button must repeat
// the code in a button component; body-only templates must not send one.
const TEMPLATE_HAS_BUTTON = defineString('WHATSAPP_TEMPLATE_HAS_BUTTON', {default: 'true'});

const CODE_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;
const MAX_SENDS_PER_DAY = 10;
const COLLECTION = 'otp_requests';

/// Reduces '+966 55 123 4567' and friends to the bare digits Meta expects.
function normalizePhone(raw) {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

function hashCode(pepper, phone, code) {
  return crypto.createHmac('sha256', pepper).update(`${phone}:${code}`).digest('hex');
}

function constantTimeEquals(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function dayStamp() {
  return new Date().toISOString().slice(0, 10);
}

async function sendWhatsAppTemplate(phone, code) {
  const url = `https://graph.facebook.com/${GRAPH_VERSION.value()}/` +
    `${WHATSAPP_PHONE_NUMBER_ID.value()}/messages`;

  const components = [
    {type: 'body', parameters: [{type: 'text', text: code}]},
  ];
  if (TEMPLATE_HAS_BUTTON.value() === 'true') {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{type: 'text', text: code}],
    });
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${WHATSAPP_TOKEN.value()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: phone,
      type: 'template',
      template: {
        name: TEMPLATE_NAME.value(),
        language: {code: TEMPLATE_LANG.value()},
        components,
      },
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload && payload.error ? payload.error.message : `HTTP ${response.status}`;
    const err = new Error(detail);
    err.meta = payload;
    throw err;
  }
  return payload;
}

exports.requestOtp = onRequest(
  {secrets: [WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, OTP_PEPPER], cors: false},
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({success: false, error: 'method_not_allowed'});
    }

    const phone = normalizePhone(req.body && req.body.phone);
    if (!phone) {
      return res.status(400).json({success: false, error: 'invalid_phone'});
    }

    const ref = db.collection(COLLECTION).doc(phone);
    const now = Date.now();
    const today = dayStamp();

    const snap = await ref.get();
    const prev = snap.exists ? snap.data() : null;

    if (prev && prev.lastSentAt && now - prev.lastSentAt < RESEND_COOLDOWN_MS) {
      const retryAfter = Math.ceil((RESEND_COOLDOWN_MS - (now - prev.lastSentAt)) / 1000);
      return res.status(429).json({success: false, error: 'cooldown', retryAfterSeconds: retryAfter});
    }

    const sendsToday = prev && prev.dayStamp === today ? prev.sendsToday || 0 : 0;
    if (sendsToday >= MAX_SENDS_PER_DAY) {
      return res.status(429).json({success: false, error: 'daily_limit'});
    }

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');

    try {
      await sendWhatsAppTemplate(phone, code);
    } catch (err) {
      console.error('WhatsApp send failed', {phone, detail: err.message, meta: err.meta});
      return res.status(502).json({success: false, error: 'send_failed', detail: err.message});
    }

    await ref.set({
      codeHash: hashCode(OTP_PEPPER.value(), phone, code),
      expiresAt: now + CODE_TTL_MS,
      attempts: 0,
      lastSentAt: now,
      sendsToday: sendsToday + 1,
      dayStamp: today,
      verified: false,
    }, {merge: true});

    return res.json({success: true, expiresInSeconds: CODE_TTL_MS / 1000});
  },
);

exports.verifyOtp = onRequest(
  {secrets: [OTP_PEPPER], cors: false},
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({success: false, error: 'method_not_allowed'});
    }

    const phone = normalizePhone(req.body && req.body.phone);
    const code = req.body && typeof req.body.code === 'string' ? req.body.code.trim() : null;
    if (!phone || !code) {
      return res.status(400).json({success: false, error: 'invalid_request'});
    }

    const ref = db.collection(COLLECTION).doc(phone);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(400).json({success: false, error: 'no_pending_code'});
    }

    const data = snap.data();
    if (Date.now() > (data.expiresAt || 0)) {
      return res.status(400).json({success: false, error: 'expired'});
    }
    if ((data.attempts || 0) >= MAX_VERIFY_ATTEMPTS) {
      return res.status(429).json({success: false, error: 'too_many_attempts'});
    }

    const matches = constantTimeEquals(hashCode(OTP_PEPPER.value(), phone, code), data.codeHash || '');
    if (!matches) {
      await ref.update({attempts: admin.firestore.FieldValue.increment(1)});
      const remaining = MAX_VERIFY_ATTEMPTS - ((data.attempts || 0) + 1);
      return res.status(400).json({success: false, error: 'wrong_code', attemptsRemaining: remaining});
    }

    // Burn the code so it cannot be replayed.
    await ref.update({verified: true, codeHash: '', expiresAt: 0, attempts: 0});
    return res.json({success: true});
  },
);
