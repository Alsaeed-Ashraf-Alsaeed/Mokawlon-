const crypto = require('crypto');
const {onRequest} = require('firebase-functions/v2/https');
const {onDocumentCreated} = require('firebase-functions/v2/firestore');
const {defineSecret, defineString} = require('firebase-functions/params');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();
const messaging = admin.messaging();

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

// ===========================================================================
// Push delivery
//
// The client never talks to FCM's send API. It writes a document — into
// `users/{phone}/notifications` for an inbox entry, or into
// `chats/{chatId}/messages` for a message — and the triggers below turn that
// into a push over the HTTP v1 API using the Admin SDK's own credentials.
//
// That is the whole reason push is safe here: the previous build shipped a
// hard-coded FCM server key inside the APK and posted to the legacy
// `fcm.googleapis.com/fcm/send` endpoint, which was decommissioned in June
// 2024. A key in an APK is a key anybody can extract and use to push anything
// to every user of the app.
//
// It is also why "every event notifies" holds without per-feature work: any
// flow that writes an inbox document gets push for free.
// ===========================================================================

/// Region the Firestore triggers must run in.
///
/// A v2 Firestore trigger is an Eventarc trigger, and Eventarc requires it to
/// live in the same location as the database. `mokawlon-2c4da`'s (default)
/// database is `nam5` — the US multi-region — which Eventarc addresses as
/// `us-central1`. Verified with:
///
///   firebase firestore:databases:get "(default)" --project mokawlon-2c4da
///
/// That happens to be the v2 default today, so this is written out rather than
/// left implicit: if the default ever moves, a silently mismatched region fails
/// at deploy time with an error that does not mention the database at all.
const TRIGGER_REGION = 'us-central1';

/// FCM rejects a multicast of more than 500 tokens.
const FCM_MULTICAST_LIMIT = 500;

/// Errors that mean the token is dead rather than the send being at fault.
///
/// Anything else (a network blip, a quota trip) is left alone: deleting a live
/// token because one send failed would silently stop that device receiving
/// anything ever again.
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/// Every token registered to `phone`, as {token, ref} pairs.
///
/// The refs come back with the tokens so a dead one can be deleted without a
/// second lookup.
async function tokensFor(phone) {
  if (!phone) return [];

  const snapshot = await db.collection('users').doc(phone)
    .collection('fcmTokens').get();

  const rows = [];
  snapshot.forEach((doc) => {
    const token = doc.get('token');
    if (typeof token === 'string' && token.length > 0) {
      rows.push({token, ref: doc.ref});
    }
  });
  return rows;
}

/// Whether `recipient` has blocked `actor`.
///
/// The block list is mirrored to `users/{owner}/blocked/{blockedPhone}` by
/// ModerationFirestore, so this is one document read by a known path — no
/// query, no index.
///
/// Enforced here as well as on the client because a push is the one place the
/// client cannot filter: the notification is drawn by the operating system,
/// from the tray, whether or not the app is running. A user who blocks somebody
/// and then keeps getting pushed at by them has not been given a working block,
/// which is precisely what App Store Guideline 1.2 review checks.
///
/// Fails **open** on error: a Firestore blip must not silence every
/// notification in the app. The cost of the rare wrong call is one push that
/// should have been suppressed; the cost of failing closed is a notification
/// system that goes quiet whenever a read fails.
async function hasBlocked(recipient, actor) {
  if (!recipient || !actor || recipient === actor) return false;
  try {
    const doc = await db.collection('users').doc(recipient)
      .collection('blocked').doc(actor).get();
    return doc.exists;
  } catch (err) {
    console.error('hasBlocked lookup failed', {recipient, actor, detail: err.message});
    return false;
  }
}

/// FCM's data payload must be flat strings — a number or null throws at send
/// time, which would fail the whole multicast rather than one field.
function stringifyData(data) {
  const out = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    out[key] = String(value);
  }
  return out;
}

/// Sends one notification to every device `phone` has registered, and prunes
/// the tokens FCM reports as dead.
///
/// Returns the number of devices that accepted it.
async function pushToUser(phone, {title, body, data}) {
  const rows = await tokensFor(phone);
  if (rows.length === 0) return 0;

  const payload = stringifyData(data || {});
  let delivered = 0;
  const dead = [];

  for (const batch of chunk(rows, FCM_MULTICAST_LIMIT)) {
    let result;
    try {
      result = await messaging.sendEachForMulticast({
        tokens: batch.map((row) => row.token),
        notification: {title, body},
        data: payload,
        android: {
          priority: 'high',
          notification: {
            // Must match the channel declared in AndroidManifest.xml, or
            // Android 8+ drops the notification into a channel the user has
            // never seen and cannot have allowed.
            channelId: 'mokawlon_default',
            sound: 'default',
          },
        },
        apns: {
          payload: {aps: {sound: 'default', badge: 1}},
        },
      });
    } catch (err) {
      // A whole-batch failure is a transport or credentials problem, never a
      // reason to delete tokens.
      console.error('pushToUser batch failed', {phone, detail: err.message});
      continue;
    }

    result.responses.forEach((response, index) => {
      if (response.success) {
        delivered++;
        return;
      }
      const code = response.error && response.error.code;
      if (DEAD_TOKEN_CODES.has(code)) dead.push(batch[index].ref);
      else console.warn('push failed', {phone, code});
    });
  }

  if (dead.length > 0) {
    // Left unawaited-safe: pruning is housekeeping, and a failure here must not
    // fail a delivery that already succeeded.
    await Promise.all(dead.map((ref) => ref.delete().catch(() => {})))
      .catch(() => {});
  }

  return delivered;
}

/// Inbox document -> push.
///
/// This is the single fan-out point for every notification in the app except
/// chat: ratings, comments, applications and their outcomes, request changes,
/// plan and stage moves, good interest, and system notices all arrive here
/// because they all write one of these documents. See
/// `lib/data/notifications/notification_events.dart` for the catalogue.
exports.onNotificationCreated = onDocumentCreated(
  {
    document: 'users/{phone}/notifications/{notificationId}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;

    const phone = event.params.phone;
    const notification = snapshot.data() || {};

    const title = typeof notification.title === 'string' ? notification.title : '';
    const body = typeof notification.body === 'string' ? notification.body : '';
    if (!title && !body) return;

    // The inbox row is left in place and only the push is suppressed. The
    // client hides the row itself (BlockedUsers is local-first and works
    // offline and for guests), so deleting the document here would fight that
    // and would also destroy the record if the user later unblocks.
    if (await hasBlocked(phone, notification.actorPhone)) {
      console.log('onNotificationCreated suppressed by block', {
        phone,
        actor: notification.actorPhone,
      });
      return;
    }

    const delivered = await pushToUser(phone, {
      title: title || 'مقاولون',
      body,
      data: {
        // Mirrors the inbox document's own fields, so a tap on the push and a
        // tap on the row resolve through exactly the same deep-link encoding.
        type: notification.type,
        targetId: notification.targetId,
        targetType: notification.targetType,
        notificationId: event.params.notificationId,
      },
    });

    console.log('onNotificationCreated', {phone, delivered, type: notification.type});
  },
);

/// Chat message -> push, with no inbox document.
///
/// Chat is deliberately the one event that does not write into
/// `users/{phone}/notifications`. A thread already carries its own unread
/// counter, so an inbox row per message would double the write cost of sending
/// a message and bury every other kind of notification under conversation.
exports.onChatMessageCreated = onDocumentCreated(
  {
    document: 'chats/{chatId}/messages/{messageId}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;

    const chatId = event.params.chatId;
    const message = snapshot.data() || {};
    const senderPhone = message.senderPhone;
    const text = typeof message.text === 'string' ? message.text : '';
    if (!senderPhone || !text) return;

    const chatSnap = await db.collection('chats').doc(chatId).get();
    const chat = chatSnap.data();
    if (!chat || !Array.isArray(chat.participants)) return;

    // The thread id is the two phones sorted and joined, but the recipient is
    // read from `participants` rather than parsed out of the id — a phone
    // number contains no separator this code should be guessing at.
    const recipient = chat.participants.find((p) => p !== senderPhone);
    if (!recipient) return;

    // The message is still written — the thread is a shared record and the
    // sender is not told they have been blocked — but it does not light up the
    // recipient's phone.
    if (await hasBlocked(recipient, senderPhone)) {
      console.log('onChatMessageCreated suppressed by block', {chatId});
      return;
    }

    const names = chat.participantNames || {};
    const senderName = names[senderPhone] || 'رسالة جديدة';

    const delivered = await pushToUser(recipient, {
      title: senderName,
      // Truncated to what a lock screen shows anyway, so a pasted wall of text
      // cannot push the payload towards FCM's 4KB limit.
      body: text.length > 120 ? `${text.slice(0, 120)}...` : text,
      data: {
        type: 'newMessage',
        targetType: 'chat',
        targetId: chatId,
        senderPhone,
        senderName,
      },
    });

    console.log('onChatMessageCreated', {chatId, delivered});
  },
);
