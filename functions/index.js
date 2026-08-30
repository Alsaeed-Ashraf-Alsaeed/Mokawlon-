const crypto = require('crypto');
const {onRequest} = require('firebase-functions/v2/https');
const {onDocumentCreated, onDocumentWritten} =
  require('firebase-functions/v2/firestore');
const {defineSecret, defineString} = require('firebase-functions/params');
const admin = require('firebase-admin');
// Imported from the modular entry point rather than reached through
// `admin.firestore.FieldValue`. The Functions emulator wraps `firebase-admin`
// to redirect it at the local Firestore, and through that wrapper the
// namespaced accessor came back undefined — `verifyOtp` threw
// "Cannot read properties of undefined (reading 'increment')" on the
// wrong-code path instead of answering `wrong_code`, which would also have
// meant the attempt counter never incremented and `MAX_VERIFY_ATTEMPTS` never
// bit. This entry point resolves identically in both environments.
const {FieldValue} = require('firebase-admin/firestore');
const wathq = require('./wathq');

admin.initializeApp();
const db = admin.firestore();
const messaging = admin.messaging();

const WHATSAPP_TOKEN = defineSecret('WHATSAPP_TOKEN');
const WHATSAPP_PHONE_NUMBER_ID = defineSecret('WHATSAPP_PHONE_NUMBER_ID');
const OTP_PEPPER = defineSecret('OTP_PEPPER');

// Appsenders: a WhatsApp gateway that needs no Meta business verification and
// no approved template, which is why it is the default. Both keys are secrets
// rather than constants — an earlier version of this app shipped them baked
// into `whats_app_messgae_api.dart`, where anyone with the APK could read them
// and send on this account's quota.
const APPSENDER_APP_KEY = defineSecret('APPSENDER_APP_KEY');
const APPSENDER_AUTH_KEY = defineSecret('APPSENDER_AUTH_KEY');
const APPSENDER_URL = defineString('APPSENDER_URL', {
  default: 'https://appsenders.com/api/create-message',
});

/// Which gateway sends the code: `appsenders` or `meta`.
const OTP_PROVIDER = defineString('OTP_PROVIDER', {default: 'appsenders'});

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

// Per-caller limits, which the per-phone ones above cannot provide.
//
// `MAX_SENDS_PER_DAY` caps how often one number can be messaged, but nothing
// caps how many *different* numbers one caller walks through. `requestOtp` is
// an open HTTPS endpoint with no App Check, so a script can ask for a code for
// every number it can think of, ten times each — every one a billable WhatsApp
// message from the project's own sender, and a fast route to that number being
// reported and banned.
const IP_COLLECTION = 'otp_ip_limits';
const MAX_SENDS_PER_IP_PER_DAY = 40;
const MAX_SENDS_PER_IP_PER_HOUR = 12;
const HOUR_MS = 60 * 60 * 1000;

/// Who receives a content report.
///
/// Must stay in step with `Moderators.phones` in `lib/data.dart`, which is the
/// same list on the client side — it decides who is shown the delete controls
/// on a listing. Duplicated rather than shared because the two runtimes have no
/// common source, and a report notified to nobody is worse than one notified to
/// a stale number: the number at least bounces visibly in the logs.
const MODERATOR_PHONES = ['+966559020008', '+966539783865'];

/// Arabic labels for the wire values of `ReportReason` and
/// `ReportedContentKind` in `lib/data/models/content_report_model.dart`.
///
/// The enum's own `label` getters live in Dart and cannot be reached from here,
/// so a moderator would otherwise get a push reading "prohibitedGoods". An
/// unknown key falls back to the raw value, which is ugly but still actionable
/// — it never blocks the notification.
const REASON_LABELS = {
  spam: 'محتوى مكرر أو إعلان مزعج',
  offensive: 'محتوى مسيء أو غير لائق',
  scam: 'محاولة احتيال',
  prohibitedGoods: 'سلعة أو خدمة ممنوعة',
  impersonation: 'انتحال شخصية',
  other: 'سبب آخر',
};

const KIND_LABELS = {
  profile: 'ملف شخصي',
  good: 'سلعة',
  askedService: 'طلب خدمة',
  chatMessage: 'رسالة',
  comment: 'تعليق',
  offer: 'عرض سعر',
  ideaPhoto: 'صورة عمل',
};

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

/// A secret that was never set holds the deploy-time placeholder, and calling a
/// gateway with it produces a provider-specific error that says nothing useful
/// — Meta answers "Cannot parse access token", which reads like an expired
/// token rather than an unset one. Both WhatsApp secrets sat at `PLACEHOLDER`
/// for the whole of this project's life and every OTP failed that way.
function assertConfigured(values) {
  for (const [name, value] of Object.entries(values)) {
    if (!value || value.startsWith('PLACEHOLDER')) {
      const err = new Error(`${name} is not configured (still the placeholder)`);
      err.meta = {unconfigured: name};
      throw err;
    }
  }
}

/// Sends via Appsenders.
///
/// The message is composed here rather than by the gateway: there is no
/// template concept, so the Arabic body lives in this file.
async function sendViaAppsenders(phone, code) {
  const appkey = APPSENDER_APP_KEY.value();
  const authkey = APPSENDER_AUTH_KEY.value();
  assertConfigured({APPSENDER_APP_KEY: appkey, APPSENDER_AUTH_KEY: authkey});

  const message = `رمز التحقق الخاص بك في مقاولون هو: ${code}\n` +
    `ينتهي خلال ${CODE_TTL_MS / 60000} دقائق. لا تشاركه مع أحد.`;

  const response = await fetch(APPSENDER_URL.value(), {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({appkey, authkey, to: phone, message}),
  });

  // The old client `debugPrint`ed the body and returned regardless, so the app
  // could not tell a delivered code from a rejected one and would ask the user
  // for a code that was never sent. Every failure mode below was silent then.
  const text = await response.text();
  let payload = {};
  try {
    payload = JSON.parse(text);
  } catch (_) {
    payload = {raw: text.slice(0, 300)};
  }

  if (!response.ok) {
    const err = new Error(payload.message || `HTTP ${response.status}`);
    err.meta = payload;
    throw err;
  }

  // Appsenders answers 200 with a body that carries the real verdict, so the
  // status code alone is not evidence of delivery.
  const status = String(payload.message_status || payload.status || '').toLowerCase();
  if (status && !['success', 'sent', 'queued', 'true', 'ok'].includes(status)) {
    const err = new Error(payload.message || `gateway rejected: ${status}`);
    err.meta = payload;
    throw err;
  }
  return payload;
}

/// Routes to the configured gateway.
async function sendOtpMessage(phone, code) {
  const provider = (OTP_PROVIDER.value() || 'appsenders').toLowerCase();
  if (provider === 'meta') return sendWhatsAppTemplate(phone, code);
  return sendViaAppsenders(phone, code);
}

async function sendWhatsAppTemplate(phone, code) {
  assertConfigured({
    WHATSAPP_TOKEN: WHATSAPP_TOKEN.value(),
    WHATSAPP_PHONE_NUMBER_ID: WHATSAPP_PHONE_NUMBER_ID.value(),
  });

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

/// The caller's address, as seen through Google's load balancer.
///
/// `x-forwarded-for` is a comma-separated chain; the client is the first entry.
/// It is caller-supplied and therefore spoofable, which is why this throttles
/// rather than authorises — it raises the cost of a spray without pretending to
/// be identity. App Check is what would make this an actual guarantee.
function callerIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length) {
    return forwarded.split(',')[0].trim();
  }
  return (req.ip || 'unknown').trim();
}

/// Counts this send against the caller's address and reports whether it is over
/// either limit. Never throws: a throttle that fails closed would take login
/// down for everyone the moment Firestore hiccuped.
async function checkIpQuota(ip, now) {
  if (!ip || ip === 'unknown') return {allowed: true};
  // A raw IPv6 address contains ':' and '/', neither legal in a document id.
  const docId = Buffer.from(ip).toString('base64url').slice(0, 200);
  const ref = db.collection(IP_COLLECTION).doc(docId);

  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? snap.data() : null;
      const today = dayStamp();

      const sameDay = prev && prev.dayStamp === today;
      const sentToday = sameDay ? prev.sentToday || 0 : 0;
      const windowStart = prev && now - (prev.windowStart || 0) < HOUR_MS ?
        prev.windowStart : now;
      const sentThisHour = prev && windowStart === prev.windowStart ?
        prev.sentThisHour || 0 : 0;

      if (sentToday >= MAX_SENDS_PER_IP_PER_DAY) {
        return {allowed: false, error: 'ip_daily_limit'};
      }
      if (sentThisHour >= MAX_SENDS_PER_IP_PER_HOUR) {
        return {allowed: false, error: 'ip_hourly_limit'};
      }

      tx.set(ref, {
        dayStamp: today,
        sentToday: sentToday + 1,
        windowStart,
        sentThisHour: sentThisHour + 1,
        lastSeenAt: now,
        ip,
      }, {merge: true});
      return {allowed: true};
    });
  } catch (err) {
    console.error('IP quota check failed, allowing', {ip, detail: err.message});
    return {allowed: true};
  }
}

exports.requestOtp = onRequest(
  {
    secrets: [
      WHATSAPP_TOKEN,
      WHATSAPP_PHONE_NUMBER_ID,
      APPSENDER_APP_KEY,
      APPSENDER_AUTH_KEY,
      OTP_PEPPER,
    ],
    cors: false,
  },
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

    // Checked after the per-phone limits and before anything is sent, so a
    // spray is stopped at the cheapest possible point — no message, no cost.
    const quota = await checkIpQuota(callerIp(req), now);
    if (!quota.allowed) {
      return res.status(429).json({success: false, error: quota.error});
    }

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');

    try {
      await sendOtpMessage(phone, code);
    } catch (err) {
      console.error('OTP send failed', {
        phone,
        provider: OTP_PROVIDER.value(),
        detail: err.message,
        meta: err.meta,
      });
      // An unset secret is the operator's problem, not the caller's, and it is
      // worth separating from a gateway that is merely down.
      const unconfigured = err.meta && err.meta.unconfigured;
      return res.status(unconfigured ? 500 : 502).json({
        success: false,
        error: unconfigured ? 'not_configured' : 'send_failed',
        detail: err.message,
      });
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
      await ref.update({attempts: FieldValue.increment(1)});
      const remaining = MAX_VERIFY_ATTEMPTS - ((data.attempts || 0) + 1);
      return res.status(400).json({success: false, error: 'wrong_code', attemptsRemaining: remaining});
    }

    // Burn the code so it cannot be replayed.
    await ref.update({verified: true, codeHash: '', expiresAt: 0, attempts: 0});

    // Mint a Firebase session for the number that was just proven.
    //
    // This is the only place in the system that can honestly assert who someone
    // is, so it is the only place a session may be issued: the code has just
    // been matched against a peppered hash and burned in the same breath.
    //
    // The uid *is* the phone number, which is what lets `firestore.rules` say
    // `request.auth.uid == phone` and finally express "only the owner may write
    // this". Until now the database had no way to tell one anonymous caller
    // from another — see the header of `firestore.rules`.
    //
    // Firebase validates this natively on every read and write, so it costs no
    // extra document reads, unlike a hand-rolled token checked with `get()` in
    // a rule. It also cannot leak the way a token stored in `users/{phone}`
    // would: that document is `allow read: if true`.
    // The uid is the phone in the exact shape the app keys documents by, which
    // is `+` followed by digits — `users/+966555876185`, never `966555876185`.
    // `normalizePhone` strips the `+` so that one number cannot open two OTP
    // records, but a uid that disagrees with the document key by a single
    // character would make `request.auth.uid == phone` false for *every* user
    // the moment the rules start checking it, locking the whole app out.
    const uid = `+${phone}`;

    let token = null;
    try {
      token = await admin.auth().createCustomToken(uid, {phone: uid});
    } catch (err) {
      // A mint failure must not fail a verification that genuinely succeeded.
      // The caller stays on the legacy unauthenticated path — exactly where it
      // is today — rather than being told a correct code was wrong.
      console.error('custom token mint failed', {phone, detail: err.message});
    }

    return res.json({success: true, token});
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

/// Firestore refuses a batch larger than this.
const FIRESTORE_BATCH_LIMIT = 500;

/// Bounds on the new-project fan-out. The picker caps a project at five trades;
/// the rest is a ceiling on how much one publish may cost.
const MAX_TRADES_PER_PROJECT = 5;
const PER_TRADE_LIMIT = 12;
const MAX_ANNOUNCE_RECIPIENTS = 25;

/// Groups a number the way the app does everywhere else: Western digits with
/// thousands separators, the Saudi commercial convention.
function formatRiyals(amount) {
  const whole = Math.round(amount).toString();
  let out = '';
  for (let i = 0; i < whole.length; i++) {
    if (i > 0 && (whole.length - i) % 3 === 0) out += ',';
    out += whole[i];
  }
  return `${out} ريال`;
}

/// Lock-screen copy for a matching project.
///
/// Leads with the trade and the city, because those are what decide whether it
/// is worth opening, and a lock screen has room for one useful sentence.
function announceBody({trade, location, budgetMax}) {
  const where = location && location.trim() ? ` في ${location.trim()}` : '';
  const budget = budgetMax > 0 ? ` بميزانية حتى ${formatRiyals(budgetMax)}` : '';
  return `تم نشر مشروع "${trade}"${where}${budget}. قدّم عرضك الآن`;
}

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

/// Saudi commercial registrations are exactly ten digits.
const CR_DIGITS = 10;
const FREELANCE_MIN = 6;
const FREELANCE_MAX = 20;

/// Strips everything that is not a digit. People paste these with spaces and
/// dashes, and refusing that would be pedantry rather than validation.
function digitsOnly(raw) {
  return typeof raw === 'string' ? raw.replace(/[^0-9]/g, '') : '';
}

/// Why a submitted number is unusable, or null when its shape is fine.
///
/// **A format check and nothing more, deliberately named as one.** Confirming
/// that a given ten digits actually belongs to this contractor needs the
/// national registry (Wathq), which this project holds no credentials for.
/// Checking the shape rejects typos and obvious junk instantly and for free;
/// claiming it proves identity would be the dishonest part.
function describeNumberProblem(digits, document) {
  if (!digits) return 'لم يتم إدخال رقم الوثيقة';
  if (document === 'commercialRegistration') {
    return digits.length === CR_DIGITS
      ? null
      : `رقم السجل التجاري يتكون من ${CR_DIGITS} أرقام`;
  }
  if (digits.length < FREELANCE_MIN || digits.length > FREELANCE_MAX) {
    return 'رقم الوثيقة غير صحيح';
  }
  return null;
}

/// Arabic-Indic digits, which a certificate may well be printed in.
const ARABIC_INDIC = {'\u0660': '0', '\u0661': '1', '\u0662': '2',
  '\u0663': '3', '\u0664': '4', '\u0665': '5', '\u0666': '6',
  '\u0667': '7', '\u0668': '8', '\u0669': '9'};

/// Folds Arabic-Indic numerals to ASCII, keeping everything else as a space.
///
/// A Saudi commercial registration is routinely printed in Arabic-Indic
/// numerals, which a naive digit filter erases entirely and then reports as
/// "no number found" — rejecting a perfectly valid certificate.
function digitsFromOcr(text) {
  if (typeof text !== 'string') return '';
  let out = '';
  for (const ch of text) {
    if (ARABIC_INDIC[ch]) out += ARABIC_INDIC[ch];
    else if (ch >= '0' && ch <= '9') out += ch;
    else out += ' ';
  }
  return out;
}

/// Constructed lazily, so a deploy that never scans anything does not require
/// the Vision API to be enabled.
let _vision;
function visionClient() {
  if (!_vision) {
    const {ImageAnnotatorClient} = require('@google-cloud/vision');
    _vision = new ImageAnnotatorClient();
  }
  return _vision;
}

/// Reads a verification document and reports whether it corroborates the claim.
///
/// ## What this proves, and what it does not
///
/// It proves the uploaded image **contains** the claimed number. It does not
/// prove the document is genuine — a photoshopped or screenshotted certificate
/// scans perfectly — nor that it belongs to this contractor, since commercial
/// registration numbers are semi-public and anyone could photograph another
/// company's. Nor that the registration is still active.
///
/// So it is used in exactly one direction: as grounds to **reject**. A document
/// that does not contain the number the contractor typed is wrong, and saying
/// so immediately is both certain and useful. A document that does contain it
/// is merely consistent, and still goes to a human.
///
/// Treating a match as proof would recreate the badge this whole feature exists
/// to replace, with extra steps and a bigger cloud bill.
///
/// Returns {ok, matched, reason}. `ok:false` means the scan itself failed,
/// which is never held against the contractor.
async function scanDocument(objectPath, expectedDigits) {
  if (!objectPath) return {ok: false, matched: false, reason: 'no document'};

  try {
    const bucket = admin.storage().bucket().name;
    const [result] = await visionClient()
      .textDetection(`gs://${bucket}/${objectPath}`);

    const text = result && result.fullTextAnnotation
      ? result.fullTextAnnotation.text
      : '';
    if (!text) return {ok: false, matched: false, reason: 'no text found'};

    // Compared as a contiguous run: the number is often printed with spaces
    // between groups, so whitespace is squeezed out before the search.
    const normalised = digitsFromOcr(text).replace(/[^0-9]/g, '');
    const matched = normalised.includes(expectedDigits);
    return {ok: true, matched, reason: matched ? 'match' : 'number not found'};
  } catch (err) {
    // A scan failure is an operational problem, never the contractor's fault.
    console.error('scanDocument failed', {objectPath, detail: err.message});
    return {ok: false, matched: false, reason: err.message};
  }
}

/// A contractor's verification submission -> a decision on their user document.
///
/// This trigger exists because of one constraint: the app has no Firebase Auth,
/// so `firestore.rules` cannot tell one caller from another, and any field a
/// client can write is a field a client can lie about. A trust badge the
/// contractor sets themselves is worth *less* than no badge, because customers
/// act on it — and the app shipped exactly that, drawing a checkmark for anyone
/// who typed a non-empty string into a signup field.
///
/// So `verificationStatus` is refused to every client SDK by the rules, and
/// this function — running on the Admin SDK, which bypasses them — is one of
/// only two things that can set it. The other is a human in the Firebase
/// console.
///
/// ## What it decides, and what it does not
///
/// It **rejects** outright on a malformed number, which is most bad
/// submissions and costs nothing to catch. Anything well-formed moves to
/// `pending` and stops there.
///
/// It never sets `verified` on its own. A ten-digit string is not proof of
/// anything, and auto-approving on shape would recreate the exact problem this
/// feature exists to fix, with extra steps. Final approval is a human act until
/// a registry integration exists. See the README note on triage.
exports.onVerificationRequestCreated = onDocumentWritten(
  {
    document: 'verificationRequests/{contractorPhone}',
    region: TRIGGER_REGION,
    // Bound so `wathq.isConfigured()` can read it. Absent until somebody sets
    // it, at which point registry checking turns itself on.
    secrets: [wathq.WATHQ_API_KEY],
  },
  async (event) => {
    const after = event.data && event.data.after;
    if (!after || !after.exists) return; // withdrawn

    const request = after.data() || {};
    const phone = event.params.contractorPhone;

    // ---------------------------------------------------------------- loop guard
    //
    // `onDocumentWritten` fires on **this function's own** mirror-write back to
    // the request document. Guarding on `status !== 'pending'` alone is not
    // enough: a well-formed submission is decided *as* `pending`, so the mirror
    // write re-satisfies the guard and the function triggers itself forever.
    //
    // Measured, not theorised — the emulator test produced 167 notifications
    // from a single submission before this existed.
    //
    // `submittedAt` is the discriminator: only the contractor ever sets it, and
    // every genuine submission carries a fresh one. Our own writes leave it
    // untouched, and so does a human editing the status in the console.
    const before = event.data.before;
    const previous = before && before.exists ? before.data() : null;
    if (previous && previous.submittedAt === request.submittedAt) return;

    // A decision already reached for this submission. Belt and braces alongside
    // the guard above, and it also covers a human pre-setting an outcome.
    if (request.status !== 'pending') return;

    const document = request.document === 'freelanceCertificate'
      ? 'freelanceCertificate'
      : 'commercialRegistration';
    const digits = digitsOnly(request.documentNumber);
    const problem = describeNumberProblem(digits, document);

    const userRef = db.collection('users').doc(phone);
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      console.warn('onVerificationRequestCreated: no such user', {phone});
      return;
    }

    let decided = problem ? 'rejected' : 'pending';
    let note = problem || 'تم استلام طلبك وهو قيد المراجعة';

    // Scanned only once the number's shape is already acceptable — there is no
    // point paying for OCR to corroborate a number that is malformed anyway.
    let scan = null;
    if (!problem && request.documentPath) {
      scan = await scanDocument(request.documentPath, digits);

      if (scan.ok && !scan.matched) {
        // Certain, and worth acting on: the image does not contain the number
        // the contractor typed.
        decided = 'rejected';
        note = 'رقم الوثيقة لا يطابق الصورة المرفقة. '
          + 'تأكد من الرقم ومن وضوح الصورة.';
      }
      // A match is corroboration, never proof — see scanDocument. It stays
      // `pending` and a human decides. A failed scan is not held against them.
    }

    // The registry is the only thing here that can actually *prove* anything,
    // so it gets the last word and can overturn a pending into either
    // direction. Skipped entirely for a freelance certificate, which Wathq's
    // commercial-registration endpoint knows nothing about.
    let registry = null;
    if (decided === 'pending' &&
        document === 'commercialRegistration' &&
        wathq.isConfigured()) {
      // Settings come from `config/wathq` in Firestore — see wathq.js. The
      // document seeds itself on first use, so it exists and is editable in
      // the console from the moment this is deployed.
      const wathqConfig = await wathq.loadConfig(db);
      registry = await wathq.lookupCommercialRegistration(
        digits, request.contractorName, wathqConfig);

      switch (registry.outcome) {
        case wathq.Outcome.CONFIRMED:
          // Exists, active, and the name lines up. The only automatic approval
          // in this system, and the only one that is actually earned.
          decided = 'verified';
          note = 'تم التحقق من السجل التجاري';
          break;
        case wathq.Outcome.NOT_FOUND:
          decided = 'rejected';
          note = 'لا يوجد سجل تجاري بهذا الرقم';
          break;
        case wathq.Outcome.INACTIVE:
          decided = 'rejected';
          note = 'السجل التجاري غير نشط';
          break;
        case wathq.Outcome.NAME_MISMATCH:
          // Exists and is active, but the name did not line up. That is often
          // legitimate — a registry name carries legal boilerplate an app name
          // does not — so it escalates rather than refusing.
          note = 'السجل التجاري قائم، وطلبك قيد المراجعة اليدوية';
          break;
        default:
          // UNAVAILABLE or NOT_CONFIGURED. A contractor is never refused
          // because our integration was down or misconfigured.
          break;
      }
    }

    await userRef.set({
      verificationStatus: decided,
      verificationNote: note,
      // Stamped only on a genuine registry confirmation. A human approving from
      // the console sets it themselves.
      verifiedAt: decided === 'verified' ? new Date().toISOString() : '',
    }, {merge: true});

    // Mirrors the decision onto the request so a human triaging the collection
    // sees what the trigger concluded, and so this does not re-fire on it.
    // The scan result is recorded on the request so a human triaging the
    // collection sees at a glance whether the document corroborated the claim,
    // rather than opening every image themselves.
    await after.ref.set({
      status: decided,
      decidedAt: new Date().toISOString(),
      note,
      documentScanned: scan ? scan.ok : false,
      documentMatches: scan ? scan.matched : null,
      documentScanNote: scan ? scan.reason : 'not scanned',
      registryOutcome: registry ? registry.outcome : 'notChecked',
      registryName: (registry && registry.registryName) || '',
      registryDetail: (registry && registry.detail) || '',
    }, {merge: true});

    // Tells the contractor. Goes through the inbox, so `onNotificationCreated`
    // handles the push — one fan-out point for everything.
    await db.collection('users').doc(phone).collection('notifications').add({
      type: 'system',
      title: decided === 'verified'
        ? 'تم توثيق حسابك'
        : decided === 'rejected'
          ? 'لم يتم قبول طلب التوثيق'
          : 'تم استلام طلب التوثيق',
      body: note,
      read: false,
      createdAt: new Date().toISOString(),
      targetType: 'worker',
      targetId: phone,
    });

    console.log('onVerificationRequestCreated', {
      phone,
      document,
      decided,
      scan: scan ? scan.reason : 'not scanned',
      registry: registry ? registry.outcome : 'notChecked',
    });
  },
);

/// A new project -> an inbox row for every contractor whose trades match it.
///
/// This is what makes the trade categories on a project worth collecting. A
/// category on its own only helps a contractor who already happened to open the
/// app and scroll; this brings the work to the people who do it.
///
/// ## Why it lives here and not in the client
///
/// The Flutter app carried this first, because Cloud Functions could not be
/// deployed while the project's billing account was closed. That version worked
/// but the customer paid for it: publishing one project ran up to five queries
/// and twenty-five writes **on their device**, against their connection, before
/// they could put their phone down — the single most expensive user action in
/// the app.
///
/// Server-side it is off the critical path entirely. The customer's write
/// returns as soon as the project document lands; everything below happens
/// afterwards, on the Admin SDK, which bypasses security rules and so does not
/// pay their read cost either.
///
/// ## What it deliberately does not do
///
/// It writes inbox documents and stops. Each of those triggers
/// `onNotificationCreated`, which is the single fan-out point for push in this
/// app — so blocks, dead-token pruning and the payload shape all keep working
/// exactly once, in one place. Pushing directly from here would duplicate that
/// logic and let the two drift.
exports.onAskedServiceCreated = onDocumentCreated(
  {
    document: 'users/{phone}/askedServices/{serviceDate}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;

    const project = snapshot.data() || {};
    const customerPhone = event.params.phone;
    const serviceDate = event.params.serviceDate;

    const trades = Array.isArray(project.services)
      ? project.services
          .filter((t) => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim())
          .slice(0, MAX_TRADES_PER_PROJECT)
      : [];

    // An uncategorised project names nobody in particular. Notifying every
    // contractor in the country would be spam, so it stays discoverable by
    // browsing only.
    if (trades.length === 0) return;

    const location = typeof project.location === 'string' ? project.location : '';
    const customerName =
      typeof project.customerName === 'string' && project.customerName.trim()
        ? project.customerName.trim()
        : 'أحد العملاء';

    // phone -> the trade *they* matched on. A كهربائي does not need telling
    // that a project also wants a plasterer.
    const matched = new Map();

    for (const trade of trades) {
      if (matched.size >= MAX_ANNOUNCE_RECIPIENTS) break;
      try {
        let query = db
          .collection('users')
          .where('wasCustomer', '==', false)
          .where('services', 'array-contains', trade);

        // `array-contains` may appear once per query, so this is one query per
        // trade — at most five, on the composite index the app already uses for
        // its contractor directory.
        if (location && location !== 'الكل') {
          query = query.where('location', '==', location);
        }

        const page = await query
          .orderBy('date', 'desc')
          .limit(PER_TRADE_LIMIT)
          .get();

        for (const doc of page.docs) {
          if (matched.size >= MAX_ANNOUNCE_RECIPIENTS) break;
          const contractor = doc.data() || {};
          const phone = doc.id;

          if (!phone || phone === customerPhone) continue;
          // A contractor who said they are not taking work. Filtered here
          // rather than in the query: Firestore excludes documents missing a
          // field entirely, so `where('isAvailable','==',true)` would drop
          // every account created before that flag existed.
          if (contractor.isAvailable === false) continue;
          if (matched.has(phone)) continue;

          matched.set(phone, trade);
        }
      } catch (err) {
        // One trade failing must not lose the others.
        console.error('onAskedServiceCreated query failed', {
          trade,
          detail: err.message,
        });
      }
    }

    if (matched.size === 0) {
      console.log('onAskedServiceCreated matched nobody', {serviceDate, trades});
      return;
    }

    const budgetMax =
      typeof project.budgetMax === 'number' && project.budgetMax > 0
        ? project.budgetMax
        : 0;

    // One batch, so twenty-five inbox rows cost one commit rather than
    // twenty-five round trips.
    let written = 0;
    for (const group of chunk([...matched.entries()], FIRESTORE_BATCH_LIMIT)) {
      const batch = db.batch();
      for (const [phone, trade] of group) {
        const ref = db
          .collection('users')
          .doc(phone)
          .collection('notifications')
          .doc();

        batch.set(ref, {
          type: 'serviceRequested',
          title: 'مشروع جديد يناسب تخصصك',
          body: announceBody({trade, location, budgetMax}),
          read: false,
          createdAt: new Date().toISOString(),
          // Same encoding the client uses, so a tap resolves identically.
          targetId: `${customerPhone}|${serviceDate}`,
          targetType: 'request',
          actorPhone: customerPhone,
        });
      }
      try {
        await batch.commit();
        written += group.length;
      } catch (err) {
        console.error('onAskedServiceCreated batch failed', {
          detail: err.message,
        });
      }
    }

    console.log('onAskedServiceCreated', {
      serviceDate,
      trades,
      matched: matched.size,
      written,
      customerName,
    });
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

/// Report filed -> the moderators are told.
///
/// The report form promises the user, in writing, that "نراجع كل بلاغ خلال ٢٤
/// ساعة" — every report reviewed within 24 hours. Until this existed nothing
/// read the `reports` collection at all: a report was written to a drawer
/// nobody opened, and the only way to find one was to know it was there and go
/// looking in the Firebase console. App Store Guideline 1.2 asks for a
/// reporting mechanism *and* a timely response, and Apple has rejected apps for
/// stating a response time with no process behind it.
///
/// This does not moderate anything. It removes the one step that depended on
/// somebody remembering: a report now reaches a person the moment it is filed.
/// Acting on it is still human work, and the moderators already have the powers
/// — they can delete a good or a request from inside the app.
///
/// Push rather than an inbox document, deliberately. A moderator's inbox is
/// their own notifications feed, and filing reports into it would bury the
/// personal notifications they are also a normal user of. The report itself is
/// already the durable record; this is only the doorbell.
exports.onContentReportCreated = onDocumentCreated(
  {
    document: 'reports/{reportId}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) return;

    const report = snapshot.data() || {};
    const reportedPhone = report.reportedPhone || '';
    const kind = report.kind || 'unknown';
    const reason = report.reason || 'unknown';

    // The summary is user-written text and can be any length; a lock screen
    // shows about this much, and it keeps the payload well inside FCM's 4KB.
    const summary = typeof report.contentSummary === 'string' ?
      report.contentSummary.trim() : '';
    const shortSummary = summary.length > 90 ?
      `${summary.slice(0, 90)}...` : summary;

    const title = 'بلاغ جديد';
    const body = shortSummary ?
      `${REASON_LABELS[reason] || reason} — ${shortSummary}` :
      `${REASON_LABELS[reason] || reason} — ${KIND_LABELS[kind] || kind}`;

    // Sent to every moderator rather than one: a single moderator who has
    // notifications off, or has simply stopped using the app, would silently
    // absorb every report in the queue.
    const results = await Promise.all(
      MODERATOR_PHONES.map((phone) => pushToUser(phone, {
        title,
        body,
        data: {
          type: 'contentReport',
          targetType: 'report',
          targetId: event.params.reportId,
          reportedPhone,
          kind,
          reason,
        },
      }).catch((err) => {
        // One moderator's dead token must not stop the others being told.
        console.error('report push failed', {phone, detail: err.message});
        return 0;
      })),
    );

    const delivered = results.reduce((sum, n) => sum + n, 0);

    // Logged unconditionally, and this is the important half: if every
    // moderator has push disabled the report still leaves a trace in the
    // function log with the id needed to find it. `delivered: 0` is the signal
    // that the doorbell is broken and the console is the only route left.
    console.log('onContentReportCreated', {
      reportId: event.params.reportId,
      reportedPhone,
      kind,
      reason,
      delivered,
    });
  },
);
