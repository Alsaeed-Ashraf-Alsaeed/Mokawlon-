// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ---------------------------------------------------------------------------
// A DEPLOY THAT SAYS "No changes detected" ABOUT CODE THAT NEVER SHIPPED
//
// Worth knowing before you trust a green deploy, because it cost an hour here.
//
// Cloud Run refused twelve new revisions with "Quota exceeded for total
// allowable CPU per project per region" — 31 services had accumulated 84
// revisions, and the stale ones hold the allocation. Traffic stayed on the
// previous good revision of each, so nothing went down and nothing looked
// wrong.
//
// The trap is the NEXT deploy. Firebase records the uploaded source hash when
// it *starts* a function's deploy, not when the revision becomes healthy, so
// the second run reported "Skipped (No changes detected)" for all twelve while
// production carried on serving the old code. A green "Deploy complete!" and a
// function that never updated.
//
// How to tell, and it is the only reliable way — ask Cloud Run what is actually
// serving rather than asking Firebase what it thinks it deployed:
//
//     gcloud run services describe <lowercased-name> --region us-central1 \
//       --project mokawlon-2c4da --format='value(status.traffic[0].revisionName)'
//
// A `ready=False` beside a serving old revision means exactly this state.
//
// How to clear it:
//   1. free the quota — delete every revision whose ACTIVE column is not "yes"
//      (`gcloud run revisions list --region us-central1`); the failed newest
//      one per service cannot be deleted directly and will be replaced;
//   2. change this file, so the codebase hash moves and Firebase stops
//      skipping;
//   3. deploy, then verify with the command above rather than the summary.
//
// The durable fix is raising Cloud Run's "Total CPU allocation, per project per
// region" for us-central1, which is what makes step 1 unnecessary.
// ---------------------------------------------------------------------------
const crypto = require('crypto');
const {onRequest, onCall, HttpsError} = require('firebase-functions/v2/https');
const totp = require('./totp');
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
const {FieldValue, AggregateField} = require('firebase-admin/firestore');
const {setGlobalOptions} = require('firebase-functions/v2');
const wathq = require('./wathq');
const nafath = require('./nafath');

// ------------------------------------------------------------- concurrency
//
// A ceiling on every function in this deployment, and it is not a tuning knob.
//
// ## What went wrong without it
//
// A 2nd-gen function is a Cloud Run service, and Cloud Run reserves
// `maxInstances × cpu` against a per-project, per-region CPU quota when it
// creates a revision. Firebase's default `maxInstances` is 100. Twenty-six
// functions at 100 each is 2,600 instances' worth of reservation — and a
// deploy briefly doubles it for each service being replaced, because the old
// revision is still there while the new one starts.
//
// That is what "Quota exceeded for total allowable CPU per project per
// region" meant on the 9 September 2026 deploy: six functions failed to
// update, kept serving their previous revision, and the deploy reported
// errors it could do nothing about. Nothing was down — but nothing new landed
// in those six either, which is the worse half, because a partial deploy is
// the state where the code and the running system disagree silently.
//
// ## Why 10 is the right number and not a compromise
//
// Nothing here needs a hundred. The busiest handlers are the OTP endpoints, a
// sub-second request each, and `onAskedServiceCreated`, which fans one project
// out to at most 25 contractors in a batch. Ten concurrent instances is a
// large multiple of anything this product has ever done.
//
// It is also the cost constraint at the top of AGENTS.md, applied where it had
// not been: an unbounded ceiling means a bug or a burst bills for a hundred
// containers instead of queueing behind ten. `onNotificationCreated` already
// carried this reasoning and its own `maxInstances: 10` — this is that same
// judgement, applied to the other twenty-five rather than to the one that
// happened to get reviewed.
//
// Set BEFORE any function is defined, which is what makes it apply to all of
// them — including the complaints handlers, whose factory runs far below.
setGlobalOptions({maxInstances: 10});
const {withCityFilter} = require('./city_aliases');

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

// Origins allowed to call the OTP endpoints from a browser.
//
// These were `cors: false` while the phone app was the only client: a native
// app sends no Origin header and is unaffected, so nothing needed opening. The
// website cannot work that way — a browser preflights both endpoints, and a
// refusal there makes web sign-in impossible.
//
// Deliberately an explicit list rather than `true`. These endpoints send
// WhatsApp messages and mint credentials, and they are rate-limited per phone
// and per IP. Allowing any origin would let someone else's page spend a
// visitor's quota, and burn the daily send cap on numbers they do not own.
//
// Read straight from the environment rather than through `defineString`. The
// `cors` option is consumed while the module is being loaded, and a param's
// `.value()` at that point resolves at *deploy* time, not at runtime — which
// bakes the answer into the deployed config and makes the CLI prompt for it on
// every deploy. `process.env` has no such split: it is empty during the
// analysis pass and populated in the container, which is exactly the behaviour
// this needs.
//
// Configure with a `WEB_ORIGINS=` line in `backend/functions/.env`, or
// `--set-env-vars WEB_ORIGINS="https://a,https://b"` at deploy time.
// mokawlon.vercel.app is the production alias the site now serves from — the
// deployment-scoped hostname stays for direct-URL testing. When the custom
// domain arrives it must be added here (or via WEB_ORIGINS) and both OTP
// endpoints redeployed, or sign-in breaks from it exactly the way it broke
// from this alias: a refused preflight reads as "no internet" in the form.
const DEFAULT_WEB_ORIGINS =
    'http://localhost:3000,https://mokawlon.vercel.app,' +
    'https://mokawlon-elsaid-s-projects.vercel.app';

// ---------------------------------------------------------------- App Check
//
// ## What this is, and what it is not
//
// Every rule in `firestore.rules` authenticates a USER. Nothing in this project
// establishes that a caller is the app or the website rather than a script
// holding the same public config, and the config is public by design. That gap
// is why `callerIp` says it "throttles rather than authorises": an address is
// caller-supplied and a spray simply changes it.
//
// App Check closes it. The client attests to Play Integrity, App Attest or
// reCAPTCHA Enterprise, Firebase mints a short-lived token, and
// `verifyAppCheckToken` proves the request came from a build we published.
//
// ## Monitor first. Enforcement is a switch, and it is off.
//
// `requestOtp` and `verifyOtp` are the sign-in path for a shipped iOS build, a
// shipped Android build and the site. Refusing unattested callers on the day
// this deploys would lock out every user on an older binary — every user, at
// once, from an endpoint with no fallback. So this counts and logs, and
// `APPCHECK_ENFORCE=true` is what turns it into a refusal, once the console
// shows the unverified share at nothing.
//
// The complaints endpoints are deliberately NOT gated even under enforcement:
// a complainant may be signed out, on any browser, and a complaints channel
// that can refuse a complainant is not a complaints channel. المادة الثامنة
// asks for a channel, not a gated one.
const APPCHECK_ENFORCE = () => process.env.APPCHECK_ENFORCE === 'true';

/// Verifies the App Check token on an `onRequest` handler.
///
/// Returns true when the request may proceed. Never throws: a verification that
/// fails for our own reasons — an unregistered app, a Firebase outage — must
/// not take sign-in down, so anything unexpected is logged and allowed.
async function appCheckOk(req, label) {
  const token = req.headers && req.headers['x-firebase-appcheck'];
  if (!token) {
    if (APPCHECK_ENFORCE()) {
      console.warn('appCheck: refused, no token', {label});
      return false;
    }
    console.log('appCheck: absent (monitoring)', {label});
    return true;
  }
  try {
    await admin.appCheck().verifyToken(token);
    return true;
  } catch (err) {
    if (APPCHECK_ENFORCE()) {
      console.warn('appCheck: refused, bad token', {label, detail: err.message});
      return false;
    }
    console.log('appCheck: invalid (monitoring)', {label, detail: err.message});
    return true;
  }
}

/** The allowlist as an array, for the `cors` option of the OTP endpoints. */
function webOrigins() {
  return (process.env.WEB_ORIGINS || DEFAULT_WEB_ORIGINS)
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
}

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

// `verifyOtp`'s own address ceilings, kept apart from the send ones so a user
// who mistypes a code twice does not burn the quota that lets them ask for a
// new one. Generous for a person, hopeless for a script: a six-digit code has
// a million values.
const VERIFY_IP_COLLECTION = 'otp_verify_ip_limits';
const MAX_VERIFIES_PER_IP_PER_DAY = 120;
const MAX_VERIFIES_PER_IP_PER_HOUR = 30;

// Guesses at a demo account's fixed code, per number, per day. See
// `countDemoAttempt`.
const MAX_DEMO_ATTEMPTS_PER_DAY = 30;

/// How many notifications one account may have PUSHED to other people in a day.
///
/// `users/{phone}/notifications` is writable by any signed-in account, by
/// design: an application, a chat message and a counter-offer are all delivered
/// by the person who caused them, and `firestore.rules` pins `actorPhone` to
/// the session so the row cannot be filed under somebody else's name.
///
/// What the signature does not bound is VOLUME. A signed-in account could write
/// one row into every inbox in the directory, each with a title and body of its
/// choosing, and `onNotificationCreated` would deliver every one of them as a
/// device notification. Correct attribution is thin comfort when the message
/// says the reader's account has been suspended and here is where to go.
///
/// So: rows the Admin SDK wrote carry `bySystem` and are never metered — the
/// project fan-out reaches 25 contractors from one customer, and that is the
/// product working. Rows a client wrote are counted against the actor, per day.
/// The ceiling is deliberately far above ordinary use; nobody applying for
/// work, answering chats and making offers approaches it in a day.
const MAX_PUSHES_PER_ACTOR_PER_DAY = 60;
const ACTOR_PUSH_COLLECTION = 'actor_push_quota';

// Every function in this file, HTTP and trigger alike. Declared once, up here,
// because the HTTP exports are evaluated at module load in source order and a
// constant defined below them would be a temporal-dead-zone error. Written out
// rather than left to the platform default, for the reason above
// `TRIGGER_REGION`.
const FUNCTIONS_REGION = 'us-central1';

// --------------------------------------------------------------- demo accounts
//
// Store-review accounts, and the reason this lives on the server.
//
// The app used to carry the bypass itself: the login screen recognised one
// hard-coded number, the OTP screen skipped the code check for it, and the
// reviewer was let straight through. That worked while the database was
// unauthenticated, and it stopped working the day `firestore.rules` began
// checking `request.auth.uid` — because skipping `verifyOtp` also skips the
// only thing that mints a Firebase session. The reviewer reached a home screen
// where every read was fine and every write was refused, and was logged out on
// the next launch by the stale-session check in `main.dart`. Apple saw an app
// they could not sign into and could not do anything in, and rejected it twice
// (2.1(a) and 4.2.2, submission cc0138db, 2 September 2026).
//
// So the bypass moves here, to the one place that can honestly issue a session.
// A demo number takes the *same* path as everyone else — `requestOtp` then
// `verifyOtp` then a minted custom token — and the only difference is that no
// WhatsApp message is sent and the code is fixed instead of random. The
// reviewer ends up with a real `request.auth.uid`, so every rule that governs
// posting, applying, chatting and profile editing passes for them exactly as it
// does for a real account.
//
// Two consequences worth keeping:
//
//  * the client no longer contains a bypass at all, so a shipped binary cannot
//    be talked into signing somebody in without a code;
//  * these credentials are configuration, not code. Rotating them is a
//    `DEMO_ACCOUNTS=` line and a redeploy of the two OTP functions — no app
//    update, no App Store submission. Set it empty to turn demo sign-in off.
//
// Format: `+phone:code`, comma-separated. Read from `process.env` rather than
// through `defineString` for the reason spelled out above `DEFAULT_WEB_ORIGINS`
// — a param's `.value()` resolves at deploy time and makes the CLI prompt for
// it on every deploy.
// A demo number needs an account behind it. That is the binding constraint,
// and it is easy to miss because nothing here enforces it.
//
// These were briefly +12025550111 and +12025550112 — the range North American
// regulators reserve for fiction, chosen because the previous pair are numbers
// the maintainer actually owns, and a demo number never receives anything by
// design, so its real owner is pinned to the fixed code and can no longer be
// sent a real one. That reasoning still holds and those numbers are still the
// better home for this.
//
// What it overlooked is `welcome_screen.dart`: sign-in checks
// `checkUserExistance` *before* asking for a code, and answers a number with no
// `users/{phone}` document with a red "لا يوجد حساب على هذا الرقم" and nothing
// else. A reviewer typing a demo number that has no account never reaches the
// code screen at all — the same wall, at the same first screen, that this
// mechanism exists to remove.
//
// So the pair points back at the two numbers that do have accounts, with
// profiles, a portfolio and listings on them. Moving to the fiction range again
// is a `DEMO_ACCOUNTS=` line and a redeploy — but only *after* accounts exist
// on those numbers, created by signing up in the app.
//
// The pair lives in `backend/functions/.env` (gitignored), NOT here. This default is
// empty on purpose: the previous default carried two real numbers and their
// fixed code in a public-facing source file, which made the repository itself
// a permanent login to two listed contractor accounts. Empty means "no demo
// sign-in" — fail closed — and a deploy without the `.env` line turns the
// feature off rather than on.
const DEFAULT_DEMO_ACCOUNTS = '';

/// The demo allowlist, keyed the way `normalizePhone` returns numbers.
///
/// Keyed by bare digits, not by the `+` form, because that is what both
/// endpoints are holding by the time they ask. A key that disagreed by one
/// character would silently fall through to the real send path and mail a code
/// to a number nobody reads.
function demoAccounts() {
  const raw = process.env.DEMO_ACCOUNTS === undefined ?
      DEFAULT_DEMO_ACCOUNTS :
      process.env.DEMO_ACCOUNTS;
  const map = new Map();
  for (const entry of raw.split(',')) {
    const [phone, code] = entry.split(':').map((part) => (part || '').trim());
    const key = normalizePhone(phone);
    if (key && code) map.set(key, code);
  }
  return map;
}

/// The fixed code for [phone], or null when it is not a demo account.
function demoCodeFor(phone) {
  return demoAccounts().get(phone) || null;
}

/// How long a demo code stays good for.
///
/// Deliberately far longer than `CODE_TTL_MS`. A reviewer reads the credentials
/// out of App Store Connect, switches apps, and types them; five minutes is a
/// clock to race for no benefit, and an expired demo code looks from the
/// outside exactly like an app that cannot be signed into — which is the
/// failure this whole block exists to remove.
const DEMO_CODE_TTL_MS = 24 * 60 * 60 * 1000;

/// Who receives a content report.
///
/// Must stay in step with `Moderators.phones` in `lib/data.dart`, which is the
/// same list on the client side — it decides who is shown the delete controls
/// on a listing. Duplicated rather than shared because the two runtimes have no
/// common source, and a report notified to nobody is worse than one notified to
/// a stale number: the number at least bounces visibly in the logs.
const MODERATOR_PHONES = ['+966559020008', '+966539783865',
  // The owner's second number, added so the admin queues are reachable when
  // the Saudi handset is not to hand. A moderator reads complainants' names,
  // phones and their accounts of disputes, so this list is a privilege grant
  // and not a convenience — see the note above `isModerator()` in the rules.
  '+393802027466'];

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
  sponsoredAd: 'إعلان ممول',
  property: 'إعلان عقاري',
};

/// Reduces '+966 55 123 4567' and friends to the bare digits Meta expects.
/// A phone number in a shape safe to write to a log.
///
/// Keeps the dialling prefix and the last three digits — enough to match a
/// support report against a log line, or to tell two callers apart while
/// reading a failure — and hides the rest.
///
/// Every OTP failure used to log the subscriber's number in full, so Cloud
/// Logging held a plain-text register of who tried to sign in and when, for
/// anyone with project read access and for as long as the retention window.
/// The numbers here belong to people who have not consented to that, which is
/// the sort of collection REGA_COMPLIANCE.md commits this project against.
function maskPhone(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return '(none)';
  if (raw.length <= 7) return '***';
  return raw.slice(0, 4) + '*'.repeat(raw.length - 7) + raw.slice(-3);
}

function normalizePhone(raw) {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  // A Saudi number must be 966 5XXXXXXXX. The generic length check let
  // 9663000000000 through to the gateway, which refused to route it with a
  // bare 401 "Request Failed" — a paid round-trip to learn what this line
  // knows for free. Other dial codes pass untouched: their numbering plans
  // are not ours to encode.
  if (digits.startsWith('966') && !/^9665\d{8}$/.test(digits)) return null;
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

/// The caller's address, as seen through Google's front end.
///
/// `x-forwarded-for` is a comma-separated chain, and the entry to trust is the
/// LAST one, not the first. These run on Cloud Run, which APPENDS the address
/// it actually accepted the connection from; anything before it is whatever the
/// caller chose to send.
///
/// Reading `[0]` meant the caller picked their own throttle key. Sending a
/// different `X-Forwarded-For` on every request bought a fresh quota each time,
/// so both OTP ceilings — the send one and `verifyOtp`'s guess one — counted
/// per header value rather than per person: unmetered WhatsApp and SMS on
/// somebody else's bill, and unmetered guesses at a six-digit code.
///
/// It is still a throttle rather than an identity, and App Check is what makes
/// it a guarantee — but it is now a throttle the caller cannot simply opt out
/// of.
function callerIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length) {
    const chain = forwarded.split(',').map((p) => p.trim()).filter(Boolean);
    if (chain.length) return chain[chain.length - 1];
  }
  return (req.ip || 'unknown').trim();
}

/// Counts this send against the caller's address and reports whether it is over
/// either limit. Never throws: a throttle that fails closed would take login
/// down for everyone the moment Firestore hiccuped.
///
/// `verifyOtp` meters through the same function with its own collection and
/// ceilings (`VERIFY_IP_*`): a code is six digits, and an endpoint that mints
/// sessions must not accept guesses at line rate from one address whatever the
/// per-number counter says.
async function checkIpQuota(ip, now, {
  collection = IP_COLLECTION,
  perDay = MAX_SENDS_PER_IP_PER_DAY,
  perHour = MAX_SENDS_PER_IP_PER_HOUR,
} = {}) {
  if (!ip || ip === 'unknown') return {allowed: true};
  // A raw IPv6 address contains ':' and '/', neither legal in a document id.
  const docId = Buffer.from(ip).toString('base64url').slice(0, 200);
  const ref = db.collection(collection).doc(docId);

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

      if (sentToday >= perDay) {
        return {allowed: false, error: 'ip_daily_limit'};
      }
      if (sentThisHour >= perHour) {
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

/// Meters guesses at a demo account's fixed code.
///
/// The demo path deliberately skips the `otp_requests` record (see
/// `verifyOtp`), which also skipped its `attempts` counter — so a demo number
/// could be guessed at without limit, and a hit minted a session for a real,
/// listed account. This keeps one daily counter per demo number on the same
/// record. Fails open like `checkIpQuota`, for the same reason.
async function countDemoAttempt(phone) {
  const ref = db.collection(COLLECTION).doc(phone);
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? snap.data() : {};
      const today = dayStamp();
      const attempts = prev.demoDay === today ? prev.demoAttempts || 0 : 0;
      if (attempts >= MAX_DEMO_ATTEMPTS_PER_DAY) {
        return {allowed: false};
      }
      tx.set(ref, {demoDay: today, demoAttempts: attempts + 1}, {merge: true});
      return {allowed: true};
    });
  } catch (err) {
    console.error('demo attempt count failed, allowing',
        {phone: maskPhone(phone), detail: err.message});
    return {allowed: true};
  }
}

/// Counts one client-written push against [actorPhone] for the day.
///
/// One document read and one write per metered notification, which is the price
/// of the ceiling and is only paid on rows a client wrote — the Admin SDK's own
/// fan-outs carry `bySystem` and never reach here.
///
/// Fails OPEN, like `checkIpQuota` and for the same reason: a meter that fails
/// closed would silence every notification in the product the moment Firestore
/// hiccuped, and a missed push is a worse outcome than an unmetered one.
async function countActorPush(actorPhone, now) {
  if (!actorPhone) return {allowed: true};
  const docId = Buffer.from(actorPhone).toString('base64url').slice(0, 200);
  const ref = db.collection(ACTOR_PUSH_COLLECTION).doc(docId);
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const prev = snap.exists ? snap.data() : {};
      const today = dayStamp();
      const sent = prev.dayStamp === today ? prev.sentToday || 0 : 0;
      if (sent >= MAX_PUSHES_PER_ACTOR_PER_DAY) {
        return {allowed: false, sent};
      }
      tx.set(ref, {
        dayStamp: today,
        sentToday: sent + 1,
        lastSeenAt: now,
        actorPhone,
      }, {merge: true});
      return {allowed: true, sent: sent + 1};
    });
  } catch (err) {
    console.error('actor push quota failed, allowing',
      {actorPhone, detail: err.message});
    return {allowed: true};
  }
}

exports.requestOtp = onRequest(
  {
    region: FUNCTIONS_REGION,
    secrets: [
      WHATSAPP_TOKEN,
      WHATSAPP_PHONE_NUMBER_ID,
      APPSENDER_APP_KEY,
      APPSENDER_AUTH_KEY,
      OTP_PEPPER,
    ],
    cors: webOrigins(),
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({success: false, error: 'method_not_allowed'});
    }

    if (!await appCheckOk(req, 'requestOtp')) {
      return res.status(403).json({success: false, error: 'unverified_client'});
    }

    const phone = normalizePhone(req.body && req.body.phone);
    if (!phone) {
      return res.status(400).json({success: false, error: 'invalid_phone'});
    }

    // Which way the code travels.
    //
    // **A caller that names no channel gets WhatsApp**, and that default is
    // load-bearing rather than a preference. Only a build carrying the channel
    // picker knows what `mode: 'firebase'` means or how to run
    // `verifyPhoneNumber` afterwards; every older client — the app already on
    // the store, and `webapp/src/lib/auth/otp.ts` — posts `{phone}` alone and
    // can only handle a code this function delivers itself.
    //
    // Defaulting to `sms` broke exactly those clients the moment it deployed:
    // the server answered success, sent nothing, and the user sat on an OTP
    // screen waiting for a message that was never coming. Nothing failed
    // visibly, which is why it took a report from outside to notice.
    //
    // So the SMS route is opt-in, by an explicit `channel: "sms"`, which only a
    // client that can complete it ever sends.
    const requested = req.body && typeof req.body.channel === 'string' ?
      req.body.channel.trim().toLowerCase() :
      null;
    const channel = requested === 'sms' ? 'sms' : 'whatsapp';

    const ref = db.collection(COLLECTION).doc(phone);
    const now = Date.now();
    const today = dayStamp();

    // Demo accounts arm the fixed code and stop here.
    //
    // Ahead of the cooldown, the daily cap and the IP quota, all three of which
    // exist to protect a paid WhatsApp sender that this branch never touches.
    // Applying them anyway would mean a reviewer who taps "resend" twice is
    // told to wait a minute, and a reviewer behind a shared corporate IP can be
    // rate-limited out of the app by traffic that is not theirs.
    const demoCode = demoCodeFor(phone);
    if (demoCode) {
      await ref.set({
        codeHash: hashCode(OTP_PEPPER.value(), phone, demoCode),
        expiresAt: now + DEMO_CODE_TTL_MS,
        attempts: 0,
        lastSentAt: now,
        sendsToday: 0,
        dayStamp: today,
        verified: false,
        demo: true,
      }, {merge: true});
      // `mode: 'code'` even when the caller asked for SMS. A demo number is not
      // a number we can send to — nobody holds the handset — and routing it to
      // Firebase would make App Review's fixed code useless, which is the exact
      // failure that cost the 2 September 2026 submission.
      return res.json({
        success: true,
        mode: 'code',
        expiresInSeconds: DEMO_CODE_TTL_MS / 1000,
      });
    }

    // Everyone else asking for SMS is verified by Firebase on the device.
    //
    // ## Why the SMS does not leave from here
    //
    // Firebase Phone Auth has no server-side send API: the SMS is sent by the
    // client SDK, which also carries the anti-abuse the send needs (an APNs
    // silent push on iOS, Play Integrity on Android, reCAPTCHA when neither is
    // available). There is nothing for this function to deliver.
    //
    // What it still decides is *whether the number is ordinary*, which the
    // client cannot know: a demo number has already returned above. So this
    // answers with the route rather than a code, and the app runs
    // `verifyPhoneNumber` and comes back to `exchangePhoneSession` with the
    // result.
    //
    // No cooldown, daily cap or IP quota is charged here. All three exist to
    // protect a paid WhatsApp sender that this branch never touches, and
    // Firebase enforces its own per-number and per-device limits on the send it
    // actually makes.
    if (channel === 'sms') {
      return res.json({success: true, mode: 'firebase'});
    }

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
        phone: maskPhone(phone),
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

    return res.json({
      success: true,
      mode: 'code',
      expiresInSeconds: CODE_TTL_MS / 1000,
    });
  },
);

/// Turns a Firebase phone-auth session into this app's phone-keyed session.
///
/// ## Why this exists at all
///
/// Apple rejected the app under Guideline 4.2.3(i) on 4 September 2026: the
/// code was delivered over WhatsApp and nothing else, so signing in meant
/// installing another app first. Firebase Phone Auth is the SMS channel that
/// answers that, and it needs no new vendor — the project already pays for it.
///
/// The problem it creates is identity. Phone Auth signs the user in as a uid of
/// its own invention, a random string, while every account document in this
/// project is `users/+9665…`, `firestore.rules` compares `request.auth.uid`
/// against that id in fifteen places, and a chat thread id is the two
/// participants' digits sorted and joined. A Phone Auth uid satisfies none of
/// it: the rules would refuse every write, and `ChatThreadModel.idFor` would
/// build ids that collide.
///
/// So Phone Auth is used as a *channel*, never as the identity. The client
/// proves the number to Firebase, sends the resulting ID token here, and this
/// hands back the same custom token `verifyOtp` mints — uid `+digits`, the one
/// shape the whole system already agrees on. Nothing downstream can tell the
/// two routes apart, which is the point.
///
/// ## What makes it safe
///
/// The ID token is verified by the Admin SDK against this project's own keys, so
/// it cannot be forged or replayed from another project. Two further checks
/// matter as much:
///
///   * `sign_in_provider` must be `phone`. Without it, any Firebase session at
///     all — an anonymous one, say — would be a way to ask for a session keyed
///     to whatever number happened to sit on the token.
///   * `phone_number` must be present and must survive `normalizePhone`. That
///     claim is written by Firebase after it verified the SMS, never by the
///     caller, which is precisely why it can be trusted to name the uid.
///
/// The temporary Phone Auth user is deleted afterwards, best effort. Leaving it
/// would accumulate one throwaway account per login, and each of them is a live
/// credential for a number.
exports.exchangePhoneSession = onRequest(
  {region: FUNCTIONS_REGION, cors: webOrigins()},
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({success: false, error: 'method_not_allowed'});
    }

    if (!await appCheckOk(req, 'exchangePhoneSession')) {
      return res.status(403).json({success: false, error: 'unverified_client'});
    }

    const idToken = req.body && typeof req.body.idToken === 'string' ?
      req.body.idToken.trim() :
      null;
    if (!idToken) {
      return res.status(400).json({success: false, error: 'invalid_request'});
    }

    let decoded = null;
    try {
      decoded = await admin.auth().verifyIdToken(idToken);
    } catch (err) {
      console.error('exchangePhoneSession: bad id token', {detail: err.message});
      return res.status(401).json({success: false, error: 'invalid_token'});
    }

    const provider = decoded.firebase && decoded.firebase.sign_in_provider;
    if (provider !== 'phone') {
      console.error('exchangePhoneSession: wrong provider', {provider});
      return res.status(403).json({success: false, error: 'not_phone_auth'});
    }

    const phone = normalizePhone(decoded.phone_number);
    if (!phone) {
      return res.status(400).json({success: false, error: 'invalid_phone'});
    }

    const uid = `+${phone}`;
    let token = null;
    try {
      token = await admin.auth().createCustomToken(uid, {phone: uid});
    } catch (err) {
      // Unlike `verifyOtp`, which can fall back to the unauthenticated path,
      // there is nothing to fall back to here: the session is the only thing
      // this endpoint produces. Say so rather than answering success with no
      // token, which the app would read as a login that worked.
      console.error('exchangePhoneSession: mint failed',
          {phone: maskPhone(phone), detail: err.message});
      return res.status(500).json({success: false, error: 'mint_failed'});
    }

    // Best effort, and after the mint: a throwaway account left behind is
    // untidy, but failing the login over it would be worse.
    if (decoded.uid && decoded.uid !== uid) {
      try {
        await admin.auth().deleteUser(decoded.uid);
      } catch (err) {
        console.warn('exchangePhoneSession: temp user not deleted', {
          uid: decoded.uid,
          detail: err.message,
        });
      }
    }

    return res.json({success: true, token});
  },
);

exports.verifyOtp = onRequest(
  {region: FUNCTIONS_REGION, secrets: [OTP_PEPPER], cors: webOrigins()},
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({success: false, error: 'method_not_allowed'});
    }

    if (!await appCheckOk(req, 'verifyOtp')) {
      return res.status(403).json({success: false, error: 'unverified_client'});
    }

    const phone = normalizePhone(req.body && req.body.phone);
    const code = req.body && typeof req.body.code === 'string' ? req.body.code.trim() : null;
    if (!phone || !code) {
      return res.status(400).json({success: false, error: 'invalid_request'});
    }

    // Per-address ceiling on guesses, before anything is compared. The
    // per-number `attempts` counter below caps guesses at one code; this caps
    // one machine guessing across many numbers, or at a demo number whose
    // path never touches that counter.
    const quota = await checkIpQuota(callerIp(req), Date.now(), {
      collection: VERIFY_IP_COLLECTION,
      perDay: MAX_VERIFIES_PER_IP_PER_DAY,
      perHour: MAX_VERIFIES_PER_IP_PER_HOUR,
    });
    if (!quota.allowed) {
      return res.status(429).json({success: false, error: quota.error});
    }

    // A demo account's fixed code is accepted on its own evidence, without
    // consulting the `otp_requests` record at all.
    //
    // `requestOtp` writes that record for a demo number too, so the ordinary
    // path below would normally succeed — but only if the send actually
    // happened first, and only inside its expiry. Neither is something to bet a
    // store review on: a reviewer who backgrounds the app, comes back to a
    // stale OTP screen and types the code from App Store Connect would be told
    // `no_pending_code` or `expired`, and would read that as an app that cannot
    // be signed into. There is nothing for the record to protect here anyway —
    // no message was sent, and the code is the credential Apple was handed.
    //
    // Constant-time compared like the real one. The demo code is not a secret
    // worth much, but this is the endpoint that mints sessions, and it should
    // have exactly one comparison discipline rather than two.
    const demoCode = demoCodeFor(phone);
    if (demoCode !== null) {
      // Every guess at a demo number counts, right or wrong: the branch below
      // is the only one that never increments `attempts`.
      const demoQuota = await countDemoAttempt(phone);
      if (!demoQuota.allowed) {
        return res.status(429).json({success: false, error: 'too_many_attempts'});
      }
    }
    const isDemo = demoCode !== null && constantTimeEquals(demoCode, code);

    if (!isDemo) {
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

      // Mark it used, but do **not** destroy the hash or the expiry.
      //
      // This used to clear `codeHash` and set `expiresAt: 0` the instant a code
      // matched, so a correct code could only ever be spent once. That is the
      // right instinct and the wrong mechanism, because the client cannot tell
      // a request that never arrived from a response lost on the way back.
      //
      // What it produced, reported from a real device: the first tap verifies
      // successfully, the reply is dropped, the app says it could not reach the
      // server — and every retry of the *correct* code answers `expired`. The
      // user is locked out by a single dropped packet, and after
      // MAX_SENDS_PER_DAY requests they are locked out for the day. On a
      // construction site, which is where this app is used, patchy signal is
      // the normal case rather than the edge one.
      //
      // Leaving the hash in place until the code expires on its own makes a
      // retry idempotent: the same code verifies again and mints a fresh
      // session. The replay window this opens is exactly the window the code
      // was already valid for — five minutes — so it widens nothing that was
      // not already open, and `attempts` still caps guessing at
      // MAX_VERIFY_ATTEMPTS.
      await ref.update({verified: true, verifiedAt: Date.now(), attempts: 0});
    }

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
    // is `+` followed by digits — `users/+966500000185`, never `966500000185`.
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
      console.error('custom token mint failed',
          {phone: maskPhone(phone), detail: err.message});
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
const TRIGGER_REGION = FUNCTIONS_REGION;

/// The most devices one account is pushed to, and therefore the most token
/// documents one push reads. The rule lets an owner register any number of
/// tokens (one per install, keyed by the token itself), and an account that
/// registered thousands would turn every message sent to it into thousands of
/// billed reads plus a stack of multicasts. Newest first, so a user's current
/// devices are the ones that win.
const MAX_PUSH_TOKENS_PER_USER = 20;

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

  // `updatedAt` is a server timestamp `PushTokensFirestore.register` writes
  // on every registration, so ordering on it is "most recently seen device
  // first". Bounded — see `MAX_PUSH_TOKENS_PER_USER`.
  const snapshot = await db.collection('users').doc(phone)
    .collection('fcmTokens')
    .orderBy('updatedAt', 'desc')
    .limit(MAX_PUSH_TOKENS_PER_USER)
    .get();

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
          // Deliberately no `badge`. It was hardcoded to 1, which is not a
          // count of anything: iOS *sets* the icon badge to whatever arrives,
          // and nothing in the app ever cleared it — so the first push an
          // install received left a "1" on the icon for the life of that
          // install, whether or not anything was unread. A truthful number
          // would cost an aggregation read per push on the most expensive path
          // in the app, and the in-app bell already carries the real count
          // (see `NotificationsFirestore.watchUnreadCount`). Omitting the key
          // leaves the badge untouched rather than permanently wrong.
          payload: {aps: {sound: 'default'}},
        },
      });
    } catch (err) {
      // A whole-batch failure is a transport or credentials problem, never a
      // reason to delete tokens.
      console.error('pushToUser batch failed',
          {phone: maskPhone(phone), detail: err.message});
      continue;
    }

    result.responses.forEach((response, index) => {
      if (response.success) {
        delivered++;
        return;
      }
      const code = response.error && response.error.code;
      if (DEAD_TOKEN_CODES.has(code)) dead.push(batch[index].ref);
      else console.warn('push failed', {phone: maskPhone(phone), code});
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
    // A ceiling on the one trigger any signed-in account can fire by writing
    // a document. The rule now signs those writes, but a ceiling is what
    // turns a bug or a burst into a queue instead of a bill.
    maxInstances: 10,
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

    // The per-actor ceiling. Rows the Admin SDK wrote carry `bySystem` — a key
    // `firestore.rules` refuses to every client — and are exempt: the project
    // fan-out reaches 25 inboxes under one customer's number and is the product
    // doing its job. Everything else is a row some signed-in account chose to
    // put in somebody else's inbox, and it is metered.
    //
    // The inbox row is left in place and only the push is suppressed, exactly
    // as the block above does. The recipient still sees it if they open the
    // app; what they do not get is a hundred buzzes from a stranger.
    if (notification.bySystem !== true && notification.actorPhone) {
      const quota = await countActorPush(notification.actorPhone, Date.now());
      if (!quota.allowed) {
        console.warn('onNotificationCreated suppressed by actor quota', {
          phone,
          actor: notification.actorPhone,
          sentToday: quota.sent,
        });
        return;
      }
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

    console.log('onNotificationCreated',
        {phone: maskPhone(phone), delivered, type: notification.type});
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

/// How long a contractor must wait before their submission buys another round
/// of paid checks — one Cloud Vision OCR pass and one Wathq registry lookup.
///
/// Ten minutes is far longer than the two paid calls take and far shorter than
/// a person fixing a rejected number, so no genuine resubmission ever meets it.
/// What it stops is the same account resubmitting in a loop: `submittedAt` is
/// necessarily the contractor's own field, and rewriting it was the entire cost
/// of re-running both.
const SCAN_COOLDOWN_MS = 10 * 60 * 1000;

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

/// The submission fields a verification decision is *about*.
///
/// `firestore.rules` pins a contractor's update to seven keys, and three of
/// them carry no evidence: `contractorPhone` is the document id, `submittedAt`
/// is the loop-guard discriminator below, and `status` the rules force back to
/// `pending` on any contractor write. These four are the rest — change one and
/// the decision on file was reached about a different document than the one
/// now stored.
///
/// The Postgres port states the same four as a single tuple comparison in
/// `trg_verification_submit`. This is that comparison, in the language the
/// live system is written in.
const VERIFICATION_EVIDENCE_FIELDS = [
  'contractorName', 'document', 'documentNumber', 'documentPath',
];

/// Whether an edit changed something a decision was about.
///
/// Deliberately not a diff over every key. `mokawlon-3a` enumerated every
/// writer of this collection rather than checking the likely ones, and the
/// census is: the two contractor submit paths (`submitVerification`,
/// `VerificationForm`), the two moderator triage clients (`decideVerification`,
/// `VerificationQueue.decide`), this function's mirror write, and
/// `deleteAccount`'s delete. The triage clients touch only `status`,
/// `decidedBy`, `decidedAt` and `note`; the mirror write touches those plus the
/// scan and registry fields. None of them is in the list above, which is what
/// keeps the loop guard shut on our own writes while opening it on a
/// contractor's edit — and the submit paths, the one place the four DO change,
/// carry a fresh `submittedAt` anyway, so re-entering there is correct.
///
/// AN EARLIER VERSION SAID "both mirror writes — this function's own and
/// `onVerificationRequestDecided`'s". There is one: `after.ref.set` appears
/// exactly once in this file, and `onVerificationRequestDecided` writes the
/// user document and the inbox, never back to the request. The reasoning
/// cleared one more writer than exists, which is the safe direction to be wrong
/// in, but the sentence named a write that is not there.
function verificationEvidenceChanged(previous, request) {
  return VERIFICATION_EVIDENCE_FIELDS
    .some((field) => previous[field] !== request[field]);
}

/// Takes the badge back when the evidence behind it is withdrawn.
///
/// The badge is a claim that we hold a document. Delete the request and we do
/// not, so the badge cannot stand — otherwise the way to keep a permanent
/// `verified` checkmark backed by nothing is to submit a real certificate,
/// wait for a moderator, and then withdraw it. The rules let a contractor
/// delete their own submission on purpose ("withdrawing a submission is the
/// contractor's to make"); this is what makes that safe to allow.
///
/// `pending` is revoked too, for a different reason: `VerificationStatus`
/// `canSubmit` is `unverified || rejected`, so a contractor who withdrew while
/// pending would be locked out of the form by their own withdrawal. `rejected`
/// is left alone — a refusal is a decision on record, and withdrawing the
/// request it was about should not launder it away.
///
/// THE POSTGRES PORT DIVERGES HERE AND IS STILL RIGHT, stated so nobody later
/// "restores fidelity". `trg_verification_badge_gone` sets `unverified`
/// unconditionally, with no status branch, so a deleted rejected request there
/// does NOT keep the rejection (`mokawlon-e6`, measured end to end). It does
/// not need to: `mokawlon_app` holds no DELETE on `verification_requests` at
/// all, so a contractor cannot reach that path, and the only callers left are
/// system actors for whom `unverified` — "the absence of a request" — is the
/// honest mirror. Same property, defended by a grant there and by this status
/// branch here, because here the contractor CAN delete their own row. If a
/// retention job ever trims decided requests while keeping their accounts, the
/// grant stops being the whole defence and this branch has to move over.
async function revokeVerification(phone, previous) {
  // A DELETE EVENT IS NOT PROOF THAT THERE IS NO REQUEST NOW. Eventarc
  // redelivers, and this handler is not idempotent against the world moving
  // underneath it: a contractor who withdraws and then re-submits holds a live
  // `pending` request by the time the original delete is redelivered. Reading
  // only the badge, this saw a revocable status and took the badge for a
  // submission the event was never about — leaving them a live request, an
  // `unverified` badge, and no automatic decision until a moderator triaged it.
  // So the request itself is the check: if one stands, the event is stale.
  // (`mokawlon-3a`.)
  //
  // The Postgres port already had this: `trg_verification_badge_gone` carries
  // `AND NOT EXISTS (SELECT 1 FROM verification_requests r WHERE r.account_id =
  // OLD.account_id)`, which is the same question asked at the same moment. So
  // the two implementations agree on the mechanism rather than diverging — the
  // live side was the one missing it.
  const stillThere = await db.collection('verificationRequests').doc(phone).get();
  if (stillThere.exists) return;

  const userRef = db.collection('users').doc(phone);
  const userSnap = await userRef.get();
  // TWO GUARDS THAT MASK EACH OTHER, AND NEITHER IS INDIVIDUALLY NECESSARY.
  // Written down because I attributed the behaviour to the first line and the
  // measurement disagreed.
  //
  // Its stated job is real: a `{merge: true}` set on a missing document CREATES
  // it, so a request deleted after its own account must not leave behind a user
  // document holding nothing but verification fields. But with that document
  // missing, `userSnap.data()` is undefined, so `current` is undefined and the
  // status guard below returns first regardless. Mutated one at a time against
  // the emulator, each alone survives — the test stays green — and only
  // removing BOTH resurrects the account document and writes the inbox row.
  //
  // Kept as a pair on purpose: the redundancy is cheap, and the two do not
  // cover the same states — a live account whose badge is already `unverified`
  // exercises only the second. What is not true is that either line is the one
  // holding this path up, and a reader deleting "the redundant one" would find
  // that out at the wrong moment.
  if (!userSnap.exists) return;

  const current = (userSnap.data() || {}).verificationStatus;
  if (current !== 'verified' && current !== 'pending') return;

  const note = 'تم إلغاء التوثيق بعد سحب طلب التوثيق. '
    + 'أرسل الوثيقة مرة أخرى لتوثيق حسابك.';
  await userRef.set({
    // The literal spelling both clients parse. `verificationStatusFrom` in
    // Dart and in TypeScript alike degrades anything unrecognised to
    // `unverified`, so a typo here would look right on every screen and be
    // wrong in the directory query, which filters on `== 'verified'`.
    verificationStatus: 'unverified',
    verificationNote: note,
    verifiedAt: '',
  }, {merge: true});

  // Deterministic id, as the two decision paths use: an Eventarc redelivery
  // must not produce a second inbox row. The status guard above already
  // absorbs the replay; keying on the withdrawn submission's stamp is what
  // keeps a LATER withdrawal from colliding with this one's id.
  const key = typeof previous.submittedAt === 'string' && previous.submittedAt
    ? previous.submittedAt : 'withdrawn';
  await userRef.collection('notifications')
    .doc(`verifWithdrawn|${phone}|${key}`.replace(/\//g, '_'))
    .create({
      type: 'system',
      // A badge vanishing with no explanation is its own bug: the contractor
      // cannot fix what nobody told them about.
      title: 'تم إلغاء توثيق حسابك',
      body: note,
      read: false,
      bySystem: true,
      createdAt: FieldValue.serverTimestamp(),
      targetType: 'worker',
      targetId: phone,
    }).catch((err) => {
      if (err.code !== 6) throw err; // ALREADY_EXISTS is the absorbed replay
    });

  console.log('verification revoked', {phone: maskPhone(phone), was: current});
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
    // An OCR pass and an 8-second registry call, serially. Written out so the
    // budget is a decision rather than whatever the platform default is.
    timeoutSeconds: 120,
  },
  async (event) => {
    const after = event.data && event.data.after;
    const before = event.data && event.data.before;
    const previous = before && before.exists ? before.data() : null;
    const phone = event.params.contractorPhone;

    // --------------------------------------------------- the request is gone
    //
    // Withdrawn by the contractor, or swept by `deleteAccount`. Those are the
    // only two: the rules say `allow delete: if isOwner(contractorPhone)` and
    // nothing more, neither client offers the gesture, and there is no
    // moderator delete anywhere. Either way the evidence the badge rests on no
    // longer exists, so the badge goes with it. Before this, the handler
    // returned here and a `verified` checkmark outlived the document that
    // earned it, permanently.
    //
    // The document id **is** the contractor's phone, so one deletion empties
    // the collection for them. The Postgres port states the same thing as a
    // `NOT EXISTS` in `trg_verification_badge_gone`, and AN EARLIER VERSION OF
    // THIS COMMENT explained that away as "because there a contractor may hold
    // more than one" — which is backwards. `mokawlon-e6` measured it: they hold
    // exactly ONE in both systems, because `verification_requests.account_id`
    // is the PRIMARY KEY there just as the phone is the document id here. That
    // `NOT EXISTS` guards a sibling the primary key already forbids. The right
    // outcome on both sides for a reason this had wrong — left standing, a
    // reader would have "fixed" whichever side they met second.
    if (!after || !after.exists) {
      if (previous) await revokeVerification(phone, previous);
      return;
    }

    const request = after.data() || {};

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
    //
    // And the stamp alone was not enough. It is the contractor's own field, so
    // a contractor who edits their document number *without* touching it slips
    // through: the guard returns, no re-scan happens, and a `verified` badge
    // granted for the old number sits over a new one nobody has checked. Both
    // clients always write a fresh stamp, so that edit is reachable only from
    // a direct SDK call — which is exactly the caller a trust badge defends
    // against. So the guard closes on "nothing a decision was about has
    // changed", not on the stamp alone.
    if (previous && previous.submittedAt === request.submittedAt
        && !verificationEvidenceChanged(previous, request)) return;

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
      console.warn('onVerificationRequestCreated: no such user',
          {phone: maskPhone(phone)});
      return;
    }

    let decided = problem ? 'rejected' : 'pending';
    let note = problem || 'تم استلام طلبك وهو قيد المراجعة';

    // ------------------------------------------------- paid-work cooldown
    //
    // `submittedAt` is the contractor's own field — it has to be, it is what
    // tells a genuine resubmission from this function's mirror write — and
    // rewriting it was the whole cost of re-running BOTH paid calls below: a
    // Cloud Vision OCR pass over the certificate and a Wathq registry lookup.
    // No cache, no cooldown, no ceiling. One account could hold the button
    // down on somebody else's invoice.
    //
    // A real resubmission is a person correcting a number, minutes apart at
    // the very fastest. Anything quicker still lands in the queue and is still
    // decided — by a moderator, without paying twice over for an answer about
    // this same contractor that arrived a moment ago.
    //
    // `lastScanAt` is written by this function only. `firestore.rules` pins the
    // contractor's update to the seven submission fields, so they cannot clear
    // it to buy themselves a fresh allowance.
    const previousScanAt = previous && typeof previous.lastScanAt === 'string'
      ? Date.parse(previous.lastScanAt)
      : NaN;
    const mayPay = !Number.isFinite(previousScanAt) ||
      (Date.now() - previousScanAt) >= SCAN_COOLDOWN_MS;
    if (!mayPay) {
      console.warn('onVerificationRequestCreated: scan cooldown, not paying',
        {phone, sinceMs: Date.now() - previousScanAt});
    }

    // Scanned only once the number's shape is already acceptable — there is no
    // point paying for OCR to corroborate a number that is malformed anyway.
    let scan = null;
    if (!problem && mayPay && request.documentPath) {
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
        mayPay &&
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

    // THE MIRROR WRITE GOES FIRST, and the order is the failure mode. These are
    // two separate awaited writes — no batch, no transaction — and the trigger
    // declares no `retry`, so a pass that completes one and fails the other is
    // not retried and the half state stands. With the badge written first, that
    // half state was a GRANTED BADGE with no record of what decided it: this
    // file's own subject, arriving through a dropped write instead of a delete.
    // Reversed, the survivor is a decision on the request with the badge not
    // yet granted — the safe direction — and `decidedAt` becomes the thing that
    // moves on every pass that got anywhere, which is what the loop-guard tests
    // read. (`mokawlon-2f`, who found the oracle I had just fixed was blind to
    // exactly this.)
    // Mirrors the decision onto the request so a human triaging the collection
    // sees what the trigger concluded, and so this does not re-fire on it.
    // The scan result is recorded on the request so a human triaging the
    // collection sees at a glance whether the document corroborated the claim,
    // rather than opening every image themselves.
    await after.ref.set({
      status: decided,
      decidedAt: new Date().toISOString(),
      // Cleared, not left. A moderator's earlier verdict on a PREVIOUS
      // submission left its `decidedBy` on the document; the contractor's
      // re-submission does not touch it; and this mirror write then moved
      // `status` — which `onVerificationRequestDecided` read as that
      // moderator deciding again: a second badge write, a second inbox row,
      // and an audit trail naming a person who never looked at it.
      decidedBy: FieldValue.delete(),
      note,
      documentScanned: scan ? scan.ok : false,
      documentMatches: scan ? scan.matched : null,
      documentScanNote: scan ? scan.reason : 'not scanned',
      registryOutcome: registry ? registry.outcome : 'notChecked',
      registryName: (registry && registry.registryName) || '',
      registryDetail: (registry && registry.detail) || '',
      // Stamped only when money was actually spent, so a submission that
      // arrived inside the cooldown does not extend it — otherwise a caller
      // could keep the window open forever by resubmitting into it.
      ...(mayPay ? {lastScanAt: new Date().toISOString()} : {}),
    }, {merge: true});

    await userRef.set({
      verificationStatus: decided,
      verificationNote: note,
      // Stamped only on a genuine registry confirmation. A human approving from
      // the console sets it themselves.
      verifiedAt: decided === 'verified' ? new Date().toISOString() : '',
    }, {merge: true});

    // Tells the contractor. Goes through the inbox, so `onNotificationCreated`
    // handles the push — one fan-out point for everything.
    //
    // Deterministic id, as the other three notification-writing triggers use:
    // an Eventarc redelivery of the create event arrives with no `before`, so
    // the `submittedAt` guard above cannot catch it, and this whole handler
    // re-runs — a second Vision call, a second Wathq lookup, and (before this)
    // a second inbox row and push. `create()` refuses the replay.
    const submissionKey = typeof request.submittedAt === 'string' &&
        request.submittedAt ? request.submittedAt : decided;
    const submissionRef = db.collection('users').doc(phone)
      .collection('notifications')
      .doc(`verifSubmission|${phone}|${submissionKey}`.replace(/\//g, '_'));
    await submissionRef.create({
      type: 'system',
      title: decided === 'verified'
        ? 'تم توثيق حسابك'
        : decided === 'rejected'
          ? 'لم يتم قبول طلب التوثيق'
          : 'تم استلام طلب التوثيق',
      body: note,
      read: false,
      // Written by the Admin SDK, so it never met the rule that
      // forbids this key to a client. `onNotificationCreated` reads
      // it to skip the per-actor ceiling: this row is the product
      // working, not somebody spraying inboxes.
      bySystem: true,
      // A Timestamp, never an ISO string. The inbox is
      // `orderBy('createdAt', descending: true)`, and Firestore orders across
      // types before it orders within one — strings sort *after* timestamps, so
      // a string here does not land at "now", it lands above every real
      // notification this user will ever receive, permanently.
      createdAt: FieldValue.serverTimestamp(),
      targetType: 'worker',
      targetId: phone,
    }).catch((err) => {
      if (err.code !== 6) throw err; // ALREADY_EXISTS is the absorbed replay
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

/// A moderator's verdict on a verification request -> the contractor's badge.
///
/// The in-app triage screen writes its decision onto the *request* document
/// (`status` + `decidedBy`), because that is the only thing the rules let a
/// moderator's client touch — `verificationStatus` on `users/{phone}` is
/// server-owned, and it has to stay that way or the badge stops meaning
/// anything. This function is the bridge: it sees the moderator's write and
/// applies the outcome through the Admin SDK, exactly as a human editing the
/// console used to, plus the notification that human always forgot.
///
/// ## Guards
///
/// * `decidedBy` must be present — the automatic path in
///   `onVerificationRequestCreated` mirrors its own decisions onto the request
///   too, and those must not come back through here.
/// * `decidedBy` must be a moderator. The rules already refuse the write from
///   anyone else, but rules can be redeployed wrong and this function is the
///   last line in front of the trust badge.
/// * The status must actually have changed, which also makes an Eventarc
///   redelivery of the same event harmless to the user document (idempotent
///   merge) — and the deterministic notification id absorbs the second push.
exports.onVerificationRequestDecided = onDocumentWritten(
  {
    document: 'verificationRequests/{contractorPhone}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const beforeSnap = event.data && event.data.before;
    const afterSnap = event.data && event.data.after;
    if (!afterSnap || !afterSnap.exists) return; // withdrawn
    const after = afterSnap.data() || {};
    const before = beforeSnap && beforeSnap.exists ? beforeSnap.data() || {} : {};

    const phone = event.params.contractorPhone;
    const decidedBy = typeof after.decidedBy === 'string' ? after.decidedBy : '';
    const status = after.status;

    if (!decidedBy) return; // an automatic decision, already applied
    if (status !== 'verified' && status !== 'rejected') return;
    if (before.status === status && before.decidedBy === decidedBy) return;

    if (!MODERATOR_PHONES.includes(decidedBy)) {
      console.error('onVerificationRequestDecided: decidedBy is not a moderator',
        {phone, decidedBy});
      return;
    }

    const note = typeof after.note === 'string' && after.note.trim()
      ? after.note.trim()
      : (status === 'verified'
        ? 'تم توثيق حسابك بعد المراجعة'
        : 'لم يتم قبول طلب التوثيق بعد المراجعة');

    const userRef = db.collection('users').doc(phone);
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      console.warn('onVerificationRequestDecided: no such user',
          {phone: maskPhone(phone)});
      return;
    }

    await userRef.set({
      verificationStatus: status,
      verificationNote: note,
      verifiedAt: status === 'verified' ? new Date().toISOString() : '',
    }, {merge: true});

    // Deterministic id: one decision, one inbox row, however many times the
    // event is delivered. `create()` refuses the replay outright.
    const decidedAt = typeof after.decidedAt === 'string' ? after.decidedAt : '';
    const inboxRef = userRef.collection('notifications')
      .doc(`verifDecision|${phone}|${decidedAt || status}`);
    try {
      await inboxRef.create({
        type: 'system',
        title: status === 'verified'
          ? 'تم توثيق حسابك'
          : 'لم يتم قبول طلب التوثيق',
        body: note,
        read: false,
        // Written by the Admin SDK, so it never met the rule that
        // forbids this key to a client. `onNotificationCreated` reads
        // it to skip the per-actor ceiling: this row is the product
        // working, not somebody spraying inboxes.
        bySystem: true,
        // A Timestamp, never an ISO string — see onVerificationRequestCreated.
        createdAt: FieldValue.serverTimestamp(),
        targetType: 'worker',
        targetId: phone,
      });
    } catch (err) {
      if (err.code !== 6) { // ALREADY_EXISTS is the absorbed replay
        console.error('onVerificationRequestDecided: notification failed',
          {phone, detail: err.message});
      }
    }

    console.log('onVerificationRequestDecided',
        {phone: maskPhone(phone), status, decidedBy});
  },
);

/// A moderator's verdict on a property listing -> one inbox row for its
/// author, written here rather than by the moderator's client for the same
/// three reasons `onVerificationRequestDecided` is server-side: it is
/// idempotent against Eventarc redelivery (deterministic id + `create()`),
/// it cannot be skipped by a flaky connection on the moderator's phone, and
/// the rules re-check lives on infrastructure rather than in an app build.
///
/// The Arabic strings are the canonical copy in
/// `mobile-app/lib/data/notifications/notification_events.dart`
/// (`propertyApproved` / `propertyRejected`) — KEEP THE TWO IN SYNC.
///
/// It deliberately writes the inbox document and stops: push, block
/// suppression and dead-token pruning all belong to `onNotificationCreated`,
/// the single fan-out point.
exports.onPropertyDecided = onDocumentWritten(
  {
    document: 'properties/{propertyId}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const beforeSnap = event.data && event.data.before;
    const afterSnap = event.data && event.data.after;
    if (!afterSnap || !afterSnap.exists) return; // deleted
    const after = afterSnap.data() || {};
    const before = beforeSnap && beforeSnap.exists ? beforeSnap.data() || {} : {};

    const propertyId = event.params.propertyId;
    const status = after.status;
    const reviewedBy =
      typeof after.reviewedBy === 'string' ? after.reviewedBy : '';

    // Guard on the state TRANSITION, not the event: edits to an already
    // decided listing, view bumps and owner pause flips all land here too.
    if (status !== 'approved' && status !== 'rejected') return;
    if (!reviewedBy) return; // created pending, or resubmitted
    if (before.status === status && before.reviewedBy === reviewedBy &&
        before.reviewedAt === after.reviewedAt) {
      return;
    }

    // The rules already refuse a non-moderator decision; this is the last
    // line for a ruleset deployed wrong.
    if (!MODERATOR_PHONES.includes(reviewedBy)) {
      console.error('onPropertyDecided: reviewedBy is not a moderator',
        {propertyId, reviewedBy});
      return;
    }

    const ownerPhone =
      typeof after.ownerPhone === 'string' ? after.ownerPhone : '';
    if (!ownerPhone) return;
    // A moderator deciding on their own listing already knows.
    if (ownerPhone === reviewedBy) return;

    const title = typeof after.title === 'string' ? after.title : '';
    const excerpt = title.length > 40 ? `${title.slice(0, 40)}…` : title;
    const note =
      typeof after.reviewNote === 'string' ? after.reviewNote.trim() : '';

    const approved = status === 'approved';
    const body = approved
      ? `إعلانك "${excerpt}" ظاهر الآن في قسم العقارات`
      : (note
        ? `إعلانك "${title.length > 30 ? `${title.slice(0, 30)}…` : title}": ${
          note.length > 80 ? `${note.slice(0, 80)}…` : note}`
        : `إعلانك "${excerpt}" لم يُقبل. يمكنك تعديله وإعادة إرساله`);

    // Deterministic id: one decision, one inbox row, however many times the
    // event is delivered. `create()` refuses the replay outright.
    const reviewedAt =
      typeof after.reviewedAt === 'string' ? after.reviewedAt : '';
    const inboxRef = db.collection('users').doc(ownerPhone)
      .collection('notifications')
      .doc(`propertyDecision|${propertyId}|${reviewedAt || status}`);
    try {
      await inboxRef.create({
        type: 'propertyUpdate',
        title: approved ? 'تم نشر إعلانك العقاري' : 'لم يتم نشر إعلانك العقاري',
        body,
        read: false,
        // Written by the Admin SDK, so it never met the rule that
        // forbids this key to a client. `onNotificationCreated` reads
        // it to skip the per-actor ceiling: this row is the product
        // working, not somebody spraying inboxes.
        bySystem: true,
        // A Timestamp, never an ISO string — a string createdAt sorts above
        // every real notification forever. See onVerificationRequestCreated.
        createdAt: FieldValue.serverTimestamp(),
        targetType: 'property',
        targetId: propertyId,
      });
    } catch (err) {
      if (err.code !== 6) { // ALREADY_EXISTS is the absorbed replay
        console.error('onPropertyDecided: notification failed',
          {propertyId, ownerPhone, detail: err.message});
      }
    }

    console.log('onPropertyDecided', {propertyId, status, reviewedBy});
  },
);

/**
 * Tells a seller their marketplace listing was decided.
 *
 * The sibling of `onPropertyDecided` above, and deliberately a separate
 * function rather than one trigger over two collections: a Firestore trigger
 * binds to one document path, and a shared helper parameterised over the
 * wording would be harder to read than the twenty lines it saved.
 *
 * Guards on the state TRANSITION rather than the event, because edits to an
 * already-decided listing, view bumps and the seller's own pause flips all
 * land here too.
 */
exports.onListingDecided = onDocumentWritten(
  {
    document: 'listings/{listingId}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const beforeSnap = event.data && event.data.before;
    const afterSnap = event.data && event.data.after;
    if (!afterSnap || !afterSnap.exists) return; // deleted
    const after = afterSnap.data() || {};
    const before = beforeSnap && beforeSnap.exists ? beforeSnap.data() || {} : {};

    const listingId = event.params.listingId;
    const status = after.status;
    const reviewedBy =
      typeof after.reviewedBy === 'string' ? after.reviewedBy : '';

    // Guard on the state TRANSITION, not the event: edits to an already
    // decided listing, view bumps and owner pause flips all land here too.
    if (status !== 'approved' && status !== 'rejected') return;
    if (!reviewedBy) return; // created pending, or resubmitted
    if (before.status === status && before.reviewedBy === reviewedBy &&
        before.reviewedAt === after.reviewedAt) {
      return;
    }

    // The rules already refuse a non-moderator decision; this is the last
    // line for a ruleset deployed wrong.
    if (!MODERATOR_PHONES.includes(reviewedBy)) {
      console.error('onListingDecided: reviewedBy is not a moderator',
        {listingId, reviewedBy});
      return;
    }

    const ownerPhone =
      typeof after.ownerPhone === 'string' ? after.ownerPhone : '';
    if (!ownerPhone) return;
    // A moderator deciding on their own listing already knows.
    if (ownerPhone === reviewedBy) return;

    const title = typeof after.title === 'string' ? after.title : '';
    const excerpt = title.length > 40 ? `${title.slice(0, 40)}…` : title;
    const note =
      typeof after.reviewNote === 'string' ? after.reviewNote.trim() : '';

    const approved = status === 'approved';
    const body = approved
      ? `عرضك "${excerpt}" ظاهر الآن في سوق المواد والمعدات`
      : (note
        ? `عرضك "${title.length > 30 ? `${title.slice(0, 30)}…` : title}": ${
          note.length > 80 ? `${note.slice(0, 80)}…` : note}`
        : `عرضك "${excerpt}" لم يُقبل. يمكنك تعديله وإعادة إرساله`);

    // Deterministic id: one decision, one inbox row, however many times the
    // event is delivered. `create()` refuses the replay outright.
    const reviewedAt =
      typeof after.reviewedAt === 'string' ? after.reviewedAt : '';
    const inboxRef = db.collection('users').doc(ownerPhone)
      .collection('notifications')
      .doc(`listingDecision|${listingId}|${reviewedAt || status}`);
    try {
      await inboxRef.create({
        type: 'listingUpdate',
        title: approved ? 'تم نشر عرضك في السوق' : 'لم يتم نشر عرضك',
        body,
        read: false,
        // Written by the Admin SDK, so it never met the rule that
        // forbids this key to a client. `onNotificationCreated` reads
        // it to skip the per-actor ceiling: this row is the product
        // working, not somebody spraying inboxes.
        bySystem: true,
        // A Timestamp, never an ISO string — a string createdAt sorts above
        // every real notification forever. See onVerificationRequestCreated.
        createdAt: FieldValue.serverTimestamp(),
        targetType: 'listing',
        targetId: listingId,
      });
    } catch (err) {
      if (err.code !== 6) { // ALREADY_EXISTS is the absorbed replay
        console.error('onListingDecided: notification failed',
          {listingId, ownerPhone, detail: err.message});
      }
    }

    console.log('onListingDecided', {listingId, status, reviewedBy});
  },
);

/// A project's lifecycle status, read the way both front ends read it.
///
/// A document with no `status` field is the back catalogue — written before the
/// review queue existed, published on creation — and derives its status from
/// `isOpen` exactly as `_statusFrom` in the Dart and `statusFrom` in the
/// TypeScript do. Getting this wrong in one direction re-announces every
/// project ever posted; in the other it silently stops announcing new ones.
function statusOf(project) {
  const raw = typeof project.status === 'string' ? project.status.trim() : '';
  const known = ['pending', 'open', 'inProgress', 'completed', 'closed',
    'rejected'];
  if (known.includes(raw)) return raw;
  return project.isOpen === false ? 'closed' : 'open';
}

/// An **approved** project -> an inbox row for every contractor whose trades
/// match it.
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
/// ## Why it fires on approval rather than on creation
///
/// A project is now written `pending` and is on no board until a moderator
/// passes it. Fanning out on create would send up to twenty-five contractors to
/// a project none of them can see — a push notification for a page that shows
/// nothing, which is worse than no notification.
///
/// So the trigger is `onDocumentWritten` and the guard below is an **edge**:
/// not-open before, open after. That is what makes it fire exactly once. A
/// moderator re-saving an approved project, an owner editing one, a customer
/// closing and reopening — none of those cross the edge, so none of them
/// re-notify. `onDocumentCreated`, which this replaces, could not express that.
exports.onAskedServiceCreated = onDocumentWritten(
  {
    document: 'users/{phone}/askedServices/{serviceDate}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const before = event.data?.before?.data() || null;
    const after = event.data?.after?.data() || null;
    if (!after) return;

    // The edge. `statusOf` reads the back catalogue the way both front ends do
    // — no `status` field means a project written before the review queue
    // existed, which was published on creation and is treated as already open,
    // so a rules deploy cannot re-announce the entire history of the platform.
    const wasOpen = before ? statusOf(before) === 'open' : false;
    const isOpen = statusOf(after) === 'open';
    if (!isOpen || wasOpen) return;

    const project = after;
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
        // its contractor directory. `in` uses the same index as `==` for the
        // field, so folding the spellings costs no new index.
        //
        // Folded rather than a bare `==`: a contractor filed under a variant
        // spelling matched nothing, so the fan-out skipped them silently and
        // the request notified fewer people than it should — or nobody, logged
        // below as 'matched nobody'.
        query = withCityFilter(query, location);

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
          // KEEP IN SYNC with `NotificationTypeWire.wire` in
          // `lib/data/models/notification_model.dart`, and with the allowlist
          // in firestore.rules.
          //
          // This wrote 'serviceRequested' until it was caught. That type also
          // carries bid invitations, plan proposals and stage moves, so
          // `channelFor` had to group it with work in flight — which left the
          // `matchingProjects` switch in notification settings reachable from
          // no type at all. It is the first switch on that screen and the
          // reason the screen exists (one project notifies up to 25
          // contractors), and turning it off did nothing whatsoever.
          //
          // A client too old to know this type renders it as a generic system
          // notice, which `notificationTypeFromWire` is built to do; the row
          // still arrives and the tap still routes, because routing reads
          // `targetType` below and that has not changed.
          type: 'matchingProject',
          title: 'مشروع جديد يناسب تخصصك',
          body: announceBody({trade, location, budgetMax}),
          read: false,
          // Written by the Admin SDK, so it never met the rule that
          // forbids this key to a client. `onNotificationCreated` reads
          // it to skip the per-actor ceiling: this row is the product
          // working, not somebody spraying inboxes.
          bySystem: true,
          // See `onVerificationRequestCreated` above: a string `createdAt`
          // sorts above every Timestamp one, forever.
          createdAt: FieldValue.serverTimestamp(),
          // `NotificationTarget.compose` in
          // `lib/data/models/notification_model.dart`: the two halves joined
          // by a '/', which `split` finds with `lastIndexOf('/')`. This read
          // '|' until it was caught — a separator the client's `split` returns
          // null for, so every "مشروع جديد يناسب تخصصك" resolved to nothing
          // and a tap answered "لم يعد هذا العنصر متاحا". A phone number and a
          // Firestore document id can neither of them contain '/', which is
          // what makes the last one an unambiguous separator.
          targetId: `${customerPhone}/${serviceDate}`,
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
    const imageUrl = typeof message.imageUrl === 'string' ?
      message.imageUrl : '';
    if (!senderPhone || (!text && !imageUrl)) return;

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
      // cannot push the payload towards FCM's 4KB limit. A photo with no
      // caption says so — the string mirrors ChatFirestore.imagePreviewText in
      // lib/data/web_services/users_firestore/chat_firestore.dart; KEEP THE
      // TWO IN SYNC.
      body: text ?
        (text.length > 120 ? `${text.slice(0, 120)}...` : text) :
        '📷 صورة',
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
        console.error('report push failed',
            {phone: maskPhone(phone), detail: err.message});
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

// ===========================================================================
// Reputation
//
// A review is a document under the person it is about
// (`users/{phone}/reviews/{raterPhone}|{projectDate}`), and the four numbers
// the app renders from it — `commulativeRating`, `ratingCount`, `ratingScore`,
// `criteriaAvg` — live on that person's user document and are written from
// here and nowhere else.
//
// That split is the whole point. Until now the rater's client computed the
// average and wrote it onto the contractor's profile, which means every
// account in the directory could set the number the directory is sorted by.
// `firestore.rules` refuses all four to every client SDK; the Admin SDK
// bypasses rules, so this file is the only writer left. See the aggregates
// section of `REVIEWS_MIGRATION.md`.
// ===========================================================================

/// The prior the directory's sort key is shrunk toward, and how heavily.
///
/// `ratingScore = (avg*count + MEAN*WEIGHT) / (count + WEIGHT)` is a Bayesian
/// average: it pulls a contractor with two reviews toward `MEAN` and leaves one
/// with two hundred alone. It exists because a plain average lets a single
/// five-star review outrank fifty 4.8s, which is a live bug in the feed today.
///
/// **WEIGHT is deliberately 0 for the migration, which makes this exactly the
/// plain average** — the formula reduces to `(avg*count)/count`. Raising it is
/// what turns shrinkage on. It stays off until the backfill is verified,
/// because switching the sort key and reordering the feed in the same deploy
/// makes a visible reordering indistinguishable from a migration fault, and the
/// first thing anyone would do is roll the migration back.
const RATING_PRIOR_MEAN = 4.0;
/// Weight of the prior, in reviews.
///
/// At 0 the score is the plain average, and a single five-star tap outranks a
/// contractor with fifty reviews at 4.9 — so the directory's top is whoever was
/// rated once, most generously. That was correct *during* the migration, where
/// a reordering would have been indistinguishable from a migration fault, and
/// the formula below was written so raising it later moves no score by
/// accident.
///
/// The migration is done, so it is raised. At 5 a rating is worth something
/// only once a few of them agree:
///
///   1 review  x 5.0  ->  4.17
///   1 review  x 3.0  ->  3.83
///   20 reviews x 4.8 ->  4.64   (correctly above both)
///
/// The mean is 4.0 rather than 3.0 because an unrated Saudi contractor in this
/// directory is not presumed mediocre — they are presumed ordinary, and one
/// enthusiastic customer should nudge them, not crown them.
const RATING_PRIOR_WEIGHT = 5;

/// How many reviews `criteriaAvg` is computed over, newest first.
///
/// The star average and the count come from an aggregation query, which reads
/// no documents and has no ceiling. The per-criterion averages cannot: the keys
/// are `ReviewCriterion` names chosen per review, and an aggregation query has
/// to name the field it averages up front. So this one is paged, and paging is
/// billed per document.
///
/// A contractor past this cap gets criteria averages over their 500 most recent
/// reviews while their star average still covers every one. That is a
/// deliberate asymmetry: the criteria bars are a texture, the average is the
/// number people act on, and 500 reviews is roughly 300× the busiest account in
/// this database today.
///
/// THE CAP IS MIRRORED, NOT DROPPED. `criteriaWindow` in
/// `backend/tools/migrate_reviews.js` takes the same 500 newest by `date`, descending,
/// off the same constant name, and excludes a row with no usable `date`
/// because the `orderBy` below excludes it here. Mirroring was the choice over
/// removing it from both sides for one reason: without a cap the trigger pages
/// every review an account has on every single write, so the read cost of
/// reviewing a busy contractor grows with how many reviews they already have —
/// a bill that only ever goes up, paid to keep bars that nobody reads to four
/// decimal places. A window both sides agree on costs nothing and drifts
/// nowhere. Change one, change the other, in the same commit.
const REVIEW_CRITERIA_SCAN_LIMIT = 500;
const REVIEW_CRITERIA_PAGE = 200;

/// The 1–5 scale a review is written on — the star rating and every criterion
/// alike. The same bounds as `rate >= 1 && rate <= 5` in
/// `firestore.rules`, and the same numbers as `RATE_MIN` / `RATE_MAX` in
/// `backend/tools/migrate_reviews.js`.
const RATE_MIN = 1;
const RATE_MAX = 5;

/// `ReviewCriterion.values` in `lib/data/models/rate__model.dart`, by `.name`,
/// which is the wire format on both sides — and the same list, in the same
/// order, as `CRITERIA` in `backend/tools/migrate_reviews.js`. Duplicated because Dart
/// and Node share no source. A criterion added there and not here would vanish
/// from `criteriaAvg` without a word, which is why an unrecognised key is
/// logged by name below rather than dropped in silence.
const REVIEW_CRITERIA = [
  'workmanship',
  'punctuality',
  'cleanliness',
  'priceAccuracy',
];

/// Whether a score is a score. Finite, in scale, and NOT clamped.
///
/// Byte for byte `isValidScore` in `backend/tools/migrate_reviews.js`, down to the
/// name, and it has to be: a row outside the scale is skipped by BOTH the count
/// and the average, on both sides. Clamping a stray 7 down to 5 on one side
/// while the other drops the row moves a contractor's average by an amount that
/// depends on which writer touched the document last, which is a disagreement
/// nobody can see by looking at the number. THEY MUST NOT DRIFT.
function isValidScore(value) {
  return Number.isFinite(value) && value >= RATE_MIN && value <= RATE_MAX;
}

/// The directory's sort key. See `RATING_PRIOR_WEIGHT` — at weight 0 this
/// returns `average` unchanged, bit for bit.
function ratingScoreFor(average, count) {
  const weighted = count + RATING_PRIOR_WEIGHT;
  if (weighted <= 0) return 0;
  return (average * count + RATING_PRIOR_MEAN * RATING_PRIOR_WEIGHT) / weighted;
}

/// Shortens project text the way `UsersCubit._excerpt` does, so a hire written
/// by the server and one written by the client (they run in parallel through
/// step 7 of the runbook) do not disagree on the summary they merge into the
/// same document.
function excerptOf(raw, max = 120) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}...`;
}

/// Falls back the way `NotificationEvents._name` does, so a review left by an
/// account with no name reads as "أحد المستخدمين" and not as a blank.
function actorName(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed.length > 0 ? trimmed : 'أحد المستخدمين';
}

/// Per-criterion averages over the newest `REVIEW_CRITERIA_SCAN_LIMIT` reviews.
///
/// Ordered by `date` descending, which has one consequence worth knowing:
/// Firestore's `orderBy` silently excludes documents that lack the field, so a
/// migrated row written without a `date` contributes to `ratingCount` and
/// `commulativeRating` (the aggregation query below has no `orderBy`) but not
/// to these bars. `backend/tools/migrate_reviews.js` writes `date` on every row it
/// creates precisely so that set stays empty, and `criteriaWindow` there drops
/// an undated row for the same reason — the two must average the same
/// documents or the bars change value the next time anyone reviews the
/// account, with nothing having gone wrong.
///
/// `context` is only ever logged; it names the write that triggered the scan.
async function criteriaAveragesFor(reviewsRef, context) {
  const sums = new Map();
  const counts = new Map();
  const unrecognised = new Set();
  let scanned = 0;
  let cursor = null;

  while (scanned < REVIEW_CRITERIA_SCAN_LIMIT) {
    const pageSize = Math.min(
      REVIEW_CRITERIA_PAGE, REVIEW_CRITERIA_SCAN_LIMIT - scanned);
    let query = reviewsRef.orderBy('date', 'desc').limit(pageSize);
    if (cursor) query = query.startAfter(cursor);

    const page = await query.get();
    if (page.empty) break;

    for (const doc of page.docs) {
      scanned++;
      // The row's own `rate` is deliberately NOT a gate here. `criteriaWindow`
      // in `backend/tools/migrate_reviews.js` takes the criteria off every row in the
      // window whatever its rate, so gating on this side alone would give the
      // two implementations different bars for the same contractor — which is
      // the one failure this whole section is written to avoid.
      const criteria = doc.get('criteria');
      if (!criteria || typeof criteria !== 'object') continue;

      for (const key of Object.keys(criteria)) {
        // Collected by NAME. A criterion added to `ReviewCriterion` and not to
        // `REVIEW_CRITERIA` disappears from the bars without erroring, and a
        // log line that does not say which key it was cannot tell anyone which
        // one to add. Deduplicated so a subject with hundreds of reviews
        // reports the key once rather than once a row.
        if (!REVIEW_CRITERIA.includes(key)) unrecognised.add(key);
      }

      // Driven by the whitelist rather than by the stored keys, so an
      // unrecognised key cannot silently become a bar of its own — the same
      // way `normalizeCriteria` in `backend/tools/migrate_reviews.js` walks `CRITERIA`.
      for (const name of REVIEW_CRITERIA) {
        const score = Number(criteria[name]);
        // An unscored criterion is stored absent, never as zero — see
        // `RateModel.criteria`. Anything outside the scale is a document that
        // predates the rules and must not drag an average below its own scale.
        if (!isValidScore(score)) continue;
        sums.set(name, (sums.get(name) || 0) + score);
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }

    cursor = page.docs[page.docs.length - 1];
    if (page.size < pageSize) break;
  }

  if (unrecognised.size > 0) {
    console.warn('onReviewWritten: unrecognised criteria', {
      ...context,
      keys: [...unrecognised].sort(),
    });
  }

  const averages = {};
  for (const name of REVIEW_CRITERIA) {
    const total = counts.get(name);
    if (!total) continue;
    averages[name] = sums.get(name) / total;
  }
  return {averages, scanned};
}

/// A review written, replied to, or removed -> the subject's aggregates.
///
/// ## Recomputed from the server every time, never incrementally
///
/// An incremental average is the obvious implementation and it is wrong here.
/// Eventarc delivers at least once, so a replayed event double-counts; a lost
/// one under-counts. Either way the stored average silently stops matching the
/// reviews it claims to summarise, and — because the reviews are the only copy
/// of the truth and the average is a bare number — nothing in the system can
/// tell that it happened. A full recompute costs one aggregation query and is
/// self-healing: whatever went wrong, the next review fixes it.
///
/// `ratingCount` and `commulativeRating` come from an aggregation query, which
/// bills a fraction of a read regardless of how many reviews it covers, so
/// "recompute everything" is not the expensive option it sounds like.
exports.onReviewWritten = onDocumentWritten(
  {
    document: 'users/{phone}/reviews/{reviewId}',
    region: TRIGGER_REGION,
    // The handler recomputes from scratch and every write is a merge, so a
    // redelivery is harmless and a thrown transient error is worth retrying.
    retry: true,
  },
  async (event) => {
    const beforeSnap = event.data && event.data.before;
    const afterSnap = event.data && event.data.after;
    const before = beforeSnap && beforeSnap.exists ? beforeSnap : null;
    const after = afterSnap && afterSnap.exists ? afterSnap : null;
    if (!before && !after) return;

    const phone = event.params.phone;
    const reviewId = event.params.reviewId;

    // The contractor's right of reply must not cost an aggregation. An update
    // is the only write that can reach an existing review, and
    // `firestore.rules` confines it to `reply` and `replyDate` — nothing
    // the aggregates read. `rate` is what those rules will not let an update
    // touch, so an unchanged `rate` is proof that this write moved no number.
    if (before && after && before.get('rate') === after.get('rate')) return;

    const userRef = db.collection('users').doc(phone);

    let userSnap;
    try {
      userSnap = await userRef.get();
    } catch (err) {
      console.error('onReviewWritten: user read failed',
        {phone, reviewId, detail: err.message});
      return;
    }
    if (!userSnap.exists) {
      // Normal during `deleteAccount`, which removes the account's reviews and
      // then the account. Writing aggregates here would `set(merge)` the user
      // document back into existence — see the transaction below.
      console.warn('onReviewWritten: no such user',
          {phone: maskPhone(phone), reviewId});
      return;
    }

    const reviewsRef = userRef.collection('reviews');

    let count = 0;
    let average = null;
    try {
      const aggregate = await reviewsRef
        // Both aggregates read the SAME filtered basis, and that is the whole
        // job of this clause. `AggregateField.count()` counts a document whose
        // `rate` is missing or is not a number; `AggregateField.average()`
        // skips it. Counting from the raw collection and averaging from the
        // rows that actually carry a rate divides the sum by the wrong
        // denominator, and a profile with one broken row then reads low
        // forever, with nothing to show that it did.
        //
        // A range on one field needs no composite index, and a range between
        // two numbers admits only numbers — this is `isValidScore` written as
        // a query. It is also the basis `aggregate()` in
        // `backend/tools/migrate_reviews.js` computes over: a row outside 1–5 is
        // skipped by the count and the average alike, on both sides, with no
        // clamping anywhere. THEY MUST NOT DRIFT.
        //
        // One asymmetry worth naming: `toFiniteNumber` there also accepts a
        // numeric STRING, and this range does not — a string sorts outside it.
        // It cannot bite, because nothing writes one into `reviews`: the
        // create rule requires `rate is number`, and phase 2 stores the parsed
        // number. If that ever stops being true, this query is where it shows.
        .where('rate', '>=', RATE_MIN)
        .where('rate', '<=', RATE_MAX)
        .aggregate({
          count: AggregateField.count(),
          average: AggregateField.average('rate'),
        }).get();
      count = aggregate.data().count || 0;
      average = aggregate.data().average;
    } catch (err) {
      // Bailing leaves the previous aggregates in place, which are stale by one
      // review. Writing a guessed number instead would be worse: it is the
      // figure the whole directory is sorted by.
      console.error('onReviewWritten: aggregate failed',
        {phone, reviewId, detail: err.message});
      return;
    }

    // `commulativeRating` has held NaN in this database — the old client
    // divided a sum by a count it derived from the same array, and an empty
    // array gave 0/0. NaN reaches the profile as a `RatingBar` value and
    // crashes the widget, so a bad average takes the screen down rather than
    // rendering wrong. The aggregation returns null for an empty collection,
    // which this catches with everything else.
    const finiteAverage = Number.isFinite(average) ? average : 0;
    if (count > 0 && !Number.isFinite(average)) {
      console.warn('onReviewWritten: non-finite average, writing 0',
        {phone, reviewId, count, average});
    }

    let criteriaAvg = {};
    let criteriaScanFailed = false;
    let scanned = 0;
    if (count > 0) {
      try {
        const result = await criteriaAveragesFor(reviewsRef, {phone, reviewId});
        criteriaAvg = result.averages;
        scanned = result.scanned;
      } catch (err) {
        // The criteria bars are texture; the average is not. A failure here
        // must not cost the recompute that matters, so this falls through
        // rather than returning — but it must not fall through writing `{}`.
        // The write below is a MERGE, so an empty map does not mean "unknown",
        // it overwrites a stored `criteriaAvg` that was correct: a scan that
        // failed for a second would erase every bar on the profile until
        // somebody happened to review it again. Omitted from the write
        // instead, which leaves the stored value alone.
        criteriaScanFailed = true;
        console.error('onReviewWritten: criteria scan failed',
          {phone, reviewId, detail: err.message});
      }
    }

    // THE ZERO-REVIEW SHAPE, and this is one of the two places that writes it.
    // `phaseAggregates` in `backend/tools/migrate_reviews.js` writes the identical four
    // fields for an account with no reviews — `commulativeRating: 0`,
    // `ratingCount: 0`, `criteriaAvg: {}`, and a DELETE on `ratingScore`. THE
    // TWO MUST NOT DRIFT: a backfill and a trigger that disagree about what
    // "nobody has reviewed this person" looks like leave the directory in two
    // shapes at once, and which one an account is in depends on nothing more
    // than whether it happened to be touched since the migration ran.
    //
    // The delete is the load-bearing half. `ratingScore` is the directory's
    // `orderBy` field, and Firestore excludes documents that do not carry it
    // from the ordering entirely — so an unrated contractor falls out of the
    // top-rated feed on its own, with no `isNull` filter and no composite index
    // for one. Writing 0 there instead does not park them at the bottom, it
    // puts all ~1,675 accounts into that feed, every one of them showing no
    // stars.
    const aggregates = {
      commulativeRating: count > 0 ? finiteAverage : 0,
      ratingCount: count,
      // Guarded by `serverOwnedOnUpdate('ratingUpdatedAt')` in
      // `firestore.rules`, alongside the other four. It has to be: it is
      // worthless on its own, but it is what a reconciliation run compares
      // against to decide whether an aggregate is stale, so an account able to
      // author it could make a stale rating look freshly computed.
      ratingUpdatedAt: new Date().toISOString(),
      ratingScore: count > 0 ? ratingScoreFor(finiteAverage, count)
        : FieldValue.delete(),
    };
    // Absent only when the scan threw. The empty map an unrated account gets is
    // part of the shape above and IS written — it is a rated account's bars
    // that an accidental `{}` would erase.
    if (!criteriaScanFailed) aggregates.criteriaAvg = criteriaAvg;

    try {
      await db.runTransaction(async (tx) => {
        // Re-checked inside the transaction, not only above. `set(merge)`
        // CREATES a document that does not exist, so a recompute racing
        // `deleteAccount` — which deletes the reviews and then the user
        // document — would resurrect the account as a ghost row carrying
        // nothing but a rating, in a directory that is world-readable.
        const fresh = await tx.get(userRef);
        if (!fresh.exists) {
          console.warn('onReviewWritten: user vanished mid-recompute',
            {phone, reviewId});
          return;
        }
        tx.set(userRef, aggregates, {merge: true});
      });
    } catch (err) {
      // Rethrown, not swallowed: the trigger is declared `retry: true`, and a
      // recompute is idempotent from scratch, so a transient write failure
      // costs a retry rather than a rating that is stale until the next
      // review happens to arrive.
      console.error('onReviewWritten: aggregate write failed, will retry',
        {phone, reviewId, detail: err.message});
      throw err;
    }

    console.log('onReviewWritten', {
      phone,
      reviewId,
      count,
      average: finiteAverage,
      criteriaScanned: scanned,
    });

    // Only a brand-new review is news. A reply-only edit returned at the top, a
    // moderator's delete is not something to tell the contractor twice, and a
    // replayed create must not light up their phone again — which is what the
    // deterministic id below is for.
    if (before || !after) return;

    const review = after.data() || {};
    const raterPhone = typeof review.raterPhone === 'string' ? review.raterPhone : '';
    const rate = Number(review.rate);
    // The copy is built from the score, so a review whose `rate` did not
    // survive parsing gets no notification rather than one reading "NaN من 5".
    if (!raterPhone || raterPhone === phone || !Number.isFinite(rate)) return;

    // A deterministic id, not `.doc()`. Eventarc delivers at least once, and an
    // auto-id would turn every redelivery into a second inbox row and a second
    // push for the same review. `create()` rather than `set()` so a replay is
    // refused outright instead of rewriting a row the contractor has already
    // read back to unread.
    const inboxRef = userRef.collection('notifications').doc(`review|${reviewId}`);

    try {
      await inboxRef.create({
        // Mirrors `NotificationEvents.newRating` exactly — this row used to be
        // written by the rater's client, and the copy has to be the same
        // sentence whichever build wrote it during the compatibility window.
        type: 'newRating',
        title: 'تقييم جديد',
        body: `${actorName(review.raterName)} قام بتقييمك بـ ${rate.toFixed(1)} من 5`,
        read: false,
        // Written by the Admin SDK, so it never met the rule that
        // forbids this key to a client. `onNotificationCreated` reads
        // it to skip the per-actor ceiling: this row is the product
        // working, not somebody spraying inboxes.
        bySystem: true,
        // A Timestamp, not an ISO string, and this is not a style choice.
        // `NotificationsFirestore.create` writes `FieldValue.serverTimestamp()`
        // and the inbox is `orderBy('createdAt', descending: true)`. Firestore
        // orders across types before it orders within one, and strings sort
        // after timestamps — so a string here does not land at "now", it lands
        // above every real notification the user will ever receive, forever.
        // `onVerificationRequestCreated` and `onAskedServiceCreated` in this
        // file used to write `new Date().toISOString()` and both had that bug;
        // they now write a Timestamp too. Rows already delivered with a string
        // keep their wrong position — that is not repairable from here without
        // rewriting documents users have already read.
        createdAt: FieldValue.serverTimestamp(),
        targetId: phone,
        targetType: 'worker',
        actorPhone: raterPhone,
      });
    } catch (err) {
      // ALREADY_EXISTS is the replay this id exists to absorb, and it is a
      // success, not a failure.
      if (err.code === 6) {
        console.log('onReviewWritten: notification already sent',
          {phone, reviewId});
        return;
      }
      console.error('onReviewWritten: notification failed',
        {phone, reviewId, detail: err.message});
    }
  },
);

/// An offer accepted (or un-accepted) -> the hire index that entitles a review.
///
/// `users/{customerPhone}/hires/{contractorPhone}` is what
/// `firestore.rules` reads to decide whether a review may exist at all,
/// and it is `allow write: if false` to every client — a customer owns that
/// subtree, so a client-written hire is a customer forging unlimited
/// entitlements to review anyone by inventing project dates. An approval is a
/// fact the customer cannot author, and this turns it into the record.
///
/// ## Both directions, deliberately
///
/// `setApplicationStatusFromCubit` supports moving an application back out of
/// `approved`, and until this handled that, the entitlement outlived the
/// approval that justified it: a customer could accept an offer, withdraw the
/// acceptance, and still hold a permanent right to review that contractor.
exports.onApplicationApproved = onDocumentWritten(
  {
    document: 'users/{phone}/askedServices/{serviceDate}/applications/{contractorPhone}',
    region: TRIGGER_REGION,
    // Both branches are transactions keyed by (customer, contractor) that
    // converge on the same document whatever the delivery count.
    retry: true,
  },
  async (event) => {
    const beforeSnap = event.data && event.data.before;
    const afterSnap = event.data && event.data.after;
    const before = beforeSnap && beforeSnap.exists ? beforeSnap.data() || {} : null;
    const after = afterSnap && afterSnap.exists ? afterSnap.data() || {} : null;

    const wasApproved = before !== null && before.status === 'approved';
    const isApproved = after !== null && after.status === 'approved';
    // Every other write on an application — filing it, editing the price,
    // arranging a site visit, rejecting it, a replayed event carrying the same
    // state — leaves the index alone. This is also what makes a redelivery
    // free: an event that does not cross the boundary does nothing.
    if (wasApproved === isApproved) return;

    const customerPhone = event.params.phone;
    const contractorPhone = event.params.contractorPhone;
    const serviceDate = event.params.serviceDate;
    const hireRef = db.collection('users').doc(customerPhone)
      .collection('hires').doc(contractorPhone);

    if (isApproved) {
      let projectSummary = '';
      try {
        const requestSnap = await db.collection('users').doc(customerPhone)
          .collection('askedServices').doc(serviceDate).get();
        projectSummary = excerptOf(requestSnap.get('serviceDetails'));
      } catch (err) {
        // Display text only — a "قيّم من عملت معهم" prompt that cannot name the
        // job is worth far more than an entitlement that never got written.
        console.error('onApplicationApproved: request read failed',
          {customerPhone, serviceDate, detail: err.message});
      }

      const hire = {
        contractorPhone,
        // Every project they were hired for, and the field the review rule
        // actually matches `projectDate` against. A list because a customer who
        // hires the same contractor twice would otherwise overwrite the first
        // project and be denied the review for it forever — see the hire index
        // section of `REVIEWS_MIGRATION.md`.
        serviceDates: FieldValue.arrayUnion(serviceDate),
        hiredAt: new Date().toISOString(),
      };
      // Written only when they carry something: this merges over whatever the
      // record already holds — an earlier approval on another project, or a
      // row written by `backend/tools/migrate_reviews.js` phase 1 — and an empty string
      // here would blank a summary that was already correct. No client writes
      // this collection; `hires` is `allow write: if false` and the Flutter
      // path that used to try was removed.
      const contractorName = typeof after.contractorName === 'string'
        ? after.contractorName.trim() : '';
      if (contractorName) hire.contractorName = contractorName;
      if (projectSummary) hire.projectSummary = projectSummary;

      try {
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(hireRef);
          const stored = snap.exists ? snap.get('serviceDate') : null;
          // `serviceDate` is the display pointer — the MOST RECENT hire, which
          // is what the profile renders — and approvals do not arrive in
          // project order. A customer with two open requests who accepts an
          // offer on the older one after accepting on the newer would
          // otherwise drag the displayed hire backwards in time, and the
          // profile would name a job that is not the last one they did
          // together. Only ever advanced, never moved back. Project ids are
          // timestamps, so the later string is the later job — the same
          // comparison the withdrawal branch below moves the pointer by.
          //
          // `serviceDates` is untouched by this: the entitlement to review the
          // older project is exactly what must still be added.
          const advances = typeof stored !== 'string' || serviceDate > stored;
          // Built per attempt rather than mutated in place. A transaction
          // retries, and a pointer added on one attempt must not survive into
          // the next, where the document it was compared against has changed.
          tx.set(hireRef, advances ? {...hire, serviceDate} : hire,
            {merge: true});
        });
      } catch (err) {
        // Rethrown so the platform retries (`retry: true` on the trigger).
        // A hire record that never lands is a customer who can never review
        // the contractor they hired, with no repair path — and the write is a
        // merge keyed by (customer, contractor), so a retry is harmless.
        console.error('onApplicationApproved: hire write failed, will retry',
          {customerPhone, contractorPhone, serviceDate, detail: err.message});
        throw err;
      }

      console.log('onApplicationApproved: hired',
        {customerPhone, contractorPhone, serviceDate});
      return;
    }

    // Withdrawn. A transaction rather than a bare `arrayRemove`, because
    // whether the document should survive at all depends on what is left in it
    // and a read-then-write outside one can race a second approval into
    // deleting a hire that was just re-created.
    let outcome = 'unchanged';
    try {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(hireRef);
        if (!snap.exists) return;

        const stored = snap.get('serviceDates');
        const displayed = snap.get('serviceDate');
        // A hire written by the client before this function shipped carries
        // `serviceDate` and no list at all. Treating that single value as the
        // list is what lets those records be withdrawn too, instead of leaving
        // a pre-migration entitlement that nothing can revoke.
        const dates = Array.isArray(stored) ? stored
          : (typeof displayed === 'string' && displayed ? [displayed] : []);

        const remaining = dates.filter((date) => date !== serviceDate);
        if (remaining.length === dates.length) return; // not in the index

        if (remaining.length === 0) {
          // An empty `serviceDates` is not the same as no hire: `hireCovers`
          // would pass the list check and fail on membership, but the profile
          // would still find a document and offer to review a job that no
          // longer exists.
          tx.delete(hireRef);
          outcome = 'deleted';
          return;
        }

        tx.set(hireRef, {
          serviceDates: FieldValue.arrayRemove(serviceDate),
          // The display pointer has to move too, or the profile keeps naming
          // the one project this customer is no longer approved on. Project
          // ids are timestamps, so the largest string is the most recent.
          serviceDate: remaining.slice().sort()[remaining.length - 1],
        }, {merge: true});
        outcome = 'removed';
      });
    } catch (err) {
      console.error('onApplicationApproved: hire withdrawal failed',
        {customerPhone, contractorPhone, serviceDate, detail: err.message});
      return;
    }

    console.log('onApplicationApproved: withdrawn',
      {customerPhone, contractorPhone, serviceDate, outcome});
  },
);

/// Removes one review. Moderators only.
///
/// `firestore.rules` is `allow delete: if false` on every review, for
/// everybody, including the account the review is about — that refusal is the
/// entire reason a review here is worth more than the array element it
/// replaced, which the reviewed party could quietly rewrite. But
/// `APP_STORE_REVIEW_NOTES.md` commits to removing reported content within 24
/// hours, and a defamatory review still has to be removable by somebody.
///
/// This is that somebody, and it is deliberately the narrowest possible hole:
/// two hardcoded phone numbers, one document, no update path. The aggregates
/// are not touched here — `onReviewWritten` fires on the delete and recomputes
/// them, which is also what stops this and the trigger disagreeing.
// ------------------------------------------------------ moderator step-up
//
// See `totp.js` for why this exists at all: a moderator is a phone number, the
// only proof of a phone number here is a code sent to it, and a SIM swap
// therefore bought the complaints register — every complainant's name, phone,
// national ID and account of their dispute.
//
// `elevateModerator` is the second step. The secret is in `serverConfig`,
// which `firestore.rules` denies to every client in both directions, so it can
// only be read by the Admin SDK — here.
const TOTP_CONFIG_DOC = 'serverConfig/moderatorTotp';

/// How long an elevation lasts.
///
/// Long enough to work a queue without re-entering a code every few minutes,
/// short enough that a laptop left open in a café is not an admin session
/// tomorrow. It rides in the token as an absolute expiry rather than a flag, so
/// it lapses on its own with nothing to clean up — the rules compare it against
/// `request.time` on every single read and write.
const MOD_ELEVATION_MS = 12 * 60 * 60 * 1000;

/// Where wrong-code attempts are counted, per moderator.
///
/// A sibling of the secret rather than a field on it: this document is written
/// on every failed guess, and the one holding the TOTP secrets should be read
/// far more often than it is written. Both live under `serverConfig`, which
/// `firestore.rules` denies to every client in both directions.
const TOTP_ATTEMPTS_DOC = 'serverConfig/moderatorTotpAttempts';

/// Charges one guess against `caller`'s budget, and says whether to allow it.
///
/// The arithmetic — five guesses per fifteen minutes, per moderator, in a
/// window that refills rather than locking — lives in `totp.budgetFor`, which
/// is pure and unit-tested. This wraps it in the transaction that makes the
/// read-then-write atomic against a caller firing several guesses at once.
///
/// Returns `{allowed, remaining}`. Fails OPEN — a Firestore blip returns
/// `allowed` and logs, rather than refusing an elevation and taking the admin
/// queues down with it. That is the same call `callerIp` makes for the OTP
/// throttle, and the failure it declines to cause is worse than the one it
/// declines to prevent: an unmetered attempt is the behaviour that shipped
/// before this function existed.
async function chargeTotpAttempt(caller) {
  const ref = db.doc(TOTP_ATTEMPTS_DOC);
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const all = (snap.exists && snap.data()) || {};
      const decision = totp.budgetFor(all[caller]);
      if (!decision.allowed) return {allowed: false, remaining: 0};

      tx.set(ref, {[caller]: decision.next}, {merge: true});
      return {allowed: true, remaining: decision.remaining};
    });
  } catch (err) {
    console.error('chargeTotpAttempt failed, allowing',
      {caller, detail: err.message});
    return {allowed: true, remaining: -1};
  }
}

/// Hands the budget back after a correct code, so a working moderator never
/// carries yesterday's near-miss into today's window.
async function clearTotpAttempts(caller) {
  try {
    await db.doc(TOTP_ATTEMPTS_DOC).set(
      {[caller]: FieldValue.delete()}, {merge: true});
  } catch (err) {
    // Not worth failing an otherwise good elevation over: the window expires
    // on its own within `totp.ATTEMPT_WINDOW_MS` regardless.
    console.warn('clearTotpAttempts failed', {caller, detail: err.message});
  }
}

exports.elevateModerator = onCall(
  {region: TRIGGER_REGION},
  async (request) => {
    const caller = request.auth && request.auth.uid;
    if (!caller) {
      throw new HttpsError('unauthenticated', 'sign-in required');
    }
    // The phone list still gates who may even attempt this. It is not the
    // second factor — it is the first one, unchanged.
    if (!MODERATOR_PHONES.includes(caller)) {
      console.warn('elevateModerator: refused, not a moderator', {caller});
      throw new HttpsError('permission-denied', 'moderators only');
    }

    const code = request.data && typeof request.data.code === 'string' ?
      request.data.code.trim() : '';

    const snap = await db.doc(TOTP_CONFIG_DOC).get();
    const secret = snap.exists && snap.data()[caller] &&
      snap.data()[caller].secret;
    if (!secret) {
      // Enrolled by `backend/tools/enrol-moderator.mjs`, out of band. Deliberately a
      // distinct error: "you have not set this up" and "your code is wrong"
      // are different problems and only one of them is fixable by retyping.
      console.warn('elevateModerator: not enrolled', {caller});
      throw new HttpsError('failed-precondition', 'not_enrolled');
    }

    // Charged BEFORE the comparison, so a guess costs its attempt whether or
    // not it lands. Charging only on failure would let an attacker spend the
    // budget on codes it never had to be right about.
    const budget = await chargeTotpAttempt(caller);
    if (!budget.allowed) {
      console.warn('elevateModerator: refused, out of attempts', {caller});
      throw new HttpsError('resource-exhausted', 'too_many_attempts');
    }

    if (!totp.verify(secret, code)) {
      console.warn('elevateModerator: wrong code',
        {caller, attemptsRemaining: budget.remaining});
      throw new HttpsError('permission-denied', 'wrong_code');
    }

    await clearTotpAttempts(caller);

    const modUntil = Math.floor((Date.now() + MOD_ELEVATION_MS) / 1000);
    try {
      // Merged onto whatever the record already carries rather than replacing
      // it. Custom claims are one object per user, and a blind `set` here would
      // silently drop anything a future feature puts beside this.
      const user = await admin.auth().getUser(caller);
      await admin.auth().setCustomUserClaims(caller, {
        ...(user.customClaims || {}),
        modUntil,
      });
    } catch (err) {
      console.error('elevateModerator: claim write failed',
        {caller, detail: err.message});
      throw new HttpsError('internal', 'elevation_failed');
    }

    console.log('elevateModerator', {caller, modUntil});
    // The caller must now force-refresh its ID token — `getIdToken(true)` —
    // or it keeps presenting the one it already had, which does not carry
    // this. On the web it must also re-mint the session cookie, because
    // `createSessionCookie` bakes the claims in at mint time.
    return {ok: true, modUntil, expiresInSeconds: MOD_ELEVATION_MS / 1000};
  },
);

/// Whether this caller's token carries a live elevation.
///
/// The mirror of `isModerator()` in `firestore.rules`, and it has to stay in
/// step with it: the rules gate what a client may read, and this gates the one
/// thing a client never can — `deleteReview`, which goes through the Admin SDK
/// and so meets no rule at all.
function isElevated(request) {
  const until = request.auth && request.auth.token &&
    request.auth.token.modUntil;
  return typeof until === 'number' && until * 1000 > Date.now();
}

exports.deleteReview = onCall(
  {region: TRIGGER_REGION},
  async (request) => {
    const caller = request.auth && request.auth.uid;
    if (!caller) {
      throw new HttpsError('unauthenticated', 'sign-in required');
    }
    // `request.app` is set by the SDK when a valid App Check token rode along.
    // Checked here rather than through the `enforceAppCheck` option because
    // that option is read while the module loads — deploy time — and could not
    // be switched without a redeploy. See `appCheckOk`.
    if (APPCHECK_ENFORCE() && !request.app) {
      console.warn('deleteReview: refused, unattested client', {caller});
      throw new HttpsError('failed-precondition', 'unverified_client');
    }
    // The same two numbers as `Moderators.phones` in `lib/data.dart` and
    // `isModerator()` in `firestore.rules`. THREE lists now, and they must
    // be kept in sync: the app decides whether to draw the control, the rules
    // decide whether a client delete lands, and this decides whether the one
    // delete a client can never do is honoured.
    if (!MODERATOR_PHONES.includes(caller)) {
      console.warn('deleteReview: refused', {caller});
      throw new HttpsError('permission-denied', 'moderators only');
    }
    // And a live second factor. This is the one moderator action no rule can
    // guard — it runs through the Admin SDK, which bypasses `firestore.rules`
    // entirely — so the check that `isModerator()` makes for every other
    // moderator write has to be made here by hand. Without it, this endpoint
    // would be the way around the step-up: delete any review in the product
    // with nothing but the phone number.
    if (!isElevated(request)) {
      console.warn('deleteReview: refused, not elevated', {caller});
      throw new HttpsError('permission-denied', 'elevation_required');
    }

    const data = request.data || {};
    const subjectPhone = typeof data.subjectPhone === 'string' ? data.subjectPhone.trim() : '';
    const reviewId = typeof data.reviewId === 'string' ? data.reviewId.trim() : '';
    if (!subjectPhone || !reviewId) {
      throw new HttpsError('invalid-argument', 'subjectPhone and reviewId are required');
    }
    // Both go into a path by concatenation, and a '/' in either would address
    // some other document entirely — a moderator's delete pointed at an
    // arbitrary path by whoever composed the id. `projectDateOk()` in
    // `firestore.rules` refuses the same character on the way in.
    if (subjectPhone.includes('/') || reviewId.includes('/')) {
      throw new HttpsError('invalid-argument', 'ids may not contain a slash');
    }

    try {
      await db.collection('users').doc(subjectPhone)
        .collection('reviews').doc(reviewId).delete();
    } catch (err) {
      console.error('deleteReview failed',
        {caller, subjectPhone, reviewId, detail: err.message});
      throw new HttpsError('internal', 'delete failed');
    }

    console.log('deleteReview', {caller, subjectPhone, reviewId});
    return {deleted: true};
  },
);

/// Subcollections hanging off `users/{phone}`.
///
/// Mirrors `UsersFirestore._userSubcollections`, plus the two that client-side
/// walk never had: `hires`, which it could not write and cannot delete, and
/// `reviews`, which `firestore.rules` refuses to every client including
/// the account's own owner. `askedServices` is absent on purpose — it is
/// handled first, two levels down, by `purgeAskedServices`.
const ACCOUNT_SUBCOLLECTIONS = [
  'goods',
  'notifications',
  'fcmTokens',
  'blocked',
  'saved',
  'savedGoods',
  // The saved-projects mirror — the contractor's bookmarked requests.
  'savedRequests',
  'ideabooks',
  'hires',
  'reviews',
  'savedProperties',
];

/// A second level Firestore will not cascade either.
const ASKED_SERVICE_SUBCOLLECTIONS = ['applications', 'plan'];

/// Documents deleted per commit, and how long one invocation will keep going.
///
/// The budget sits inside the function's declared `timeoutSeconds` (120, on
/// `deleteAccount`) so the function returns an answer rather than being killed
/// mid-walk: an unfinished purge reports `done: false` and the client calls
/// again, which is safe because every step deletes what it has already read
/// and the account document — the only thing that makes the subtree findable
/// — goes last. THE TWO NUMBERS MOVE TOGETHER.
const PURGE_PAGE = 300;
const PURGE_TIME_BUDGET_MS = 100 * 1000;
const DELETE_ACCOUNT_TIMEOUT_S = 120;

/// Deletes everything `query` matches, in pages, until the deadline.
///
/// No cursor: the documents it has just deleted cannot come back, so asking for
/// "the first N again" always advances. That is also what makes a resumed call
/// pick up exactly where the killed one stopped.
///
/// Returns `false` when it ran out of time with work left.
async function purgeQuery(query, deadline, counters) {
  for (;;) {
    if (Date.now() > deadline) return false;

    const page = await query.limit(PURGE_PAGE).get();
    if (page.empty) return true;

    const batch = db.batch();
    for (const doc of page.docs) batch.delete(doc.ref);
    await batch.commit();
    counters.deleted += page.size;

    if (page.size < PURGE_PAGE) return true;
  }
}

/// Clears each request's `applications` and `plan`, then the request itself.
///
/// Children first and parents in the same pass, because a Firestore
/// subcollection is only reachable through its parent's path: delete the
/// request document first and every contractor's application under it is still
/// stored, still billed, and no longer discoverable by any query — other
/// people's personal data with nothing above it to find them by.
async function purgeAskedServices(userRef, deadline, counters) {
  for (;;) {
    if (Date.now() > deadline) return false;

    // `select()` with no fields returns ids and nothing else: this walk needs
    // the paths, never the bodies, and an account's requests carry the longest
    // text in the database.
    const page = await userRef.collection('askedServices')
      .select().limit(50).get();
    if (page.empty) return true;

    for (const service of page.docs) {
      for (const name of ASKED_SERVICE_SUBCOLLECTIONS) {
        const done = await purgeQuery(
          service.ref.collection(name), deadline, counters);
        if (!done) return false;
      }
      await service.ref.delete();
      counters.deleted++;
      if (Date.now() > deadline) return false;
    }
  }
}

/// Deletes every thread `phone` is in, messages first.
///
/// Needs the single-field index `participants` ARRAY_CONTAINS on `chats`,
/// which Firestore creates automatically for a top-level collection.
async function purgeThreads(phone, deadline, counters) {
  for (;;) {
    if (Date.now() > deadline) return false;

    const page = await db.collection('chats')
      .where('participants', 'array-contains', phone)
      .select().limit(20).get();
    if (page.empty) return true;

    for (const thread of page.docs) {
      const done = await purgeQuery(
        thread.ref.collection('messages'), deadline, counters);
      if (!done) return false;
      await thread.ref.delete();
      counters.deleted++;
      if (Date.now() > deadline) return false;
    }
  }
}

/// Deletes the caller's own account and everything under it.
///
/// ## Why this cannot stay on the client
///
/// `UsersFirestore.deleteUser` walks the subcollections from the app, and that
/// walk stops working the moment `firestore.rules` lands: `reviews` is
/// `allow delete: if false` for every client, the account's owner included,
/// which is exactly what makes a review worth trusting. It also never covered
/// `hires` (no client may write or delete those) and it cannot reach the
/// reviews this user wrote on *other* people's profiles.
///
/// Firestore has never deleted a subcollection with its parent, so everything
/// it misses is not tidied up later — it is stored forever under a document
/// that no longer exists. `hires`, `notifications` and `goods` are already
/// orphaned that way in production today.
///
/// ## Resumable
///
/// Returns `{done, deleted}`. On `done: false` the caller calls again; the walk
/// re-enumerates what is left, and the account document is deleted last, so an
/// interrupted purge is always resumable and never leaves a live account whose
/// data has been half removed.
exports.deleteAccount = onCall(
  {region: TRIGGER_REGION, timeoutSeconds: DELETE_ACCOUNT_TIMEOUT_S},
  async (request) => {
    // The uid and nothing else. There is no "delete somebody else's account"
    // parameter to get wrong, and no argument a caller could point at another
    // phone: `verifyOtp` mints uids that ARE the phone number, in the shape
    // this database keys documents by.
    const phone = request.auth && request.auth.uid;
    if (!phone) {
      throw new HttpsError('unauthenticated', 'sign-in required');
    }
    // See the note in `deleteReview`. Guideline 5.1.1(v) requires this to work,
    // so it is gated on the same switch and no more: with App Check off it
    // behaves exactly as before.
    if (APPCHECK_ENFORCE() && !request.app) {
      console.warn('deleteAccount: refused, unattested client',
          {phone: maskPhone(phone)});
      throw new HttpsError('failed-precondition', 'unverified_client');
    }

    const deadline = Date.now() + PURGE_TIME_BUDGET_MS;
    const counters = {deleted: 0};
    const userRef = db.collection('users').doc(phone);
    let done = true;

    try {
      done = await purgeAskedServices(userRef, deadline, counters);

      for (const name of ACCOUNT_SUBCOLLECTIONS) {
        if (!done) break;
        done = await purgeQuery(userRef.collection(name), deadline, counters);
      }
    } catch (err) {
      console.error('deleteAccount purge failed',
        {phone, deleted: counters.deleted, detail: err.message});
      throw new HttpsError('internal', 'purge failed');
    }

    if (!done) {
      console.log('deleteAccount partial',
          {phone: maskPhone(phone), deleted: counters.deleted});
      return {done: false, deleted: counters.deleted};
    }

    // ------------------------------------------------ the cross-path sweeps
    //
    // Everything above is this account's own subtree. Everything below is
    // other people's, reached by collection-group query, and it gets its own
    // try/catch for one reason: IT RUNS AFTER THE SUBTREE IS ALREADY GONE.
    // Throwing here answers `internal` to a client whose data is destroyed and
    // whose account document is still alive — an account that cannot be used
    // and cannot be finished, because the throw is indistinguishable from the
    // one that means "nothing was deleted, try again". So a failure logs and
    // returns a PARTIAL result instead, which is the answer the client already
    // knows how to act on: it calls again, the re-enumeration above finds the
    // subtree empty at the cost of one empty page each, and the sweeps resume.
    // Deleting the account's own subtree is the part that must not half-fail.
    //
    // BOTH queries need an index declared with COLLECTION_GROUP query scope —
    // `reviews` on `raterPhone`, `hires` on `contractorPhone`. They are
    // declared in `firestore.indexes.json` AND MUST BE DEPLOYED BEFORE THIS
    // FUNCTION IS: Firestore's automatic single-field indexes are collection
    // scoped, not collection-group scoped, so without them each query fails
    // `failed-precondition` and every account deletion stops at exactly the
    // point where the data is already gone. The comment that used to stand
    // here said a collection-group query on a single field needs no index.
    // That is false, and it is why the index was never added.
    try {
      // Reviews ABOUT this account all live at `users/{phone}/reviews` — a
      // review is stored under the person it judges, so the walk above has
      // every one of them and there is no other path to sweep.
      //
      // The reviews this account WROTE are the ones under other paths, one per
      // profile they reviewed. They go too, and that is a deliberate trade. It
      // costs something real — a customer can withdraw a review by deleting
      // their account — but the alternative is leaving somebody's name, photo
      // and words on a stranger's public profile after they asked to be
      // erased, which is not a deletion Guideline 5.1.1(v) would accept.
      //
      // Each delete fires `onReviewWritten` on the *subject's* document, which
      // recomputes their average without this function knowing anything about
      // aggregates.
      done = await purgeQuery(
        db.collectionGroup('reviews').where('raterPhone', '==', phone),
        deadline, counters);

      // The other half of the hire index. `users/{phone}/hires` (deleted
      // above) is what this account was entitled to review; these are the
      // records other customers hold naming this account as the contractor.
      // Left behind they are entitlements to review an account that is gone,
      // carrying its name, under documents nobody will ever look at again.
      if (done) {
        done = await purgeQuery(
          db.collectionGroup('hires').where('contractorPhone', '==', phone),
          deadline, counters);
      }

      // The account's property listings. Top-level, keyed by `ownerPhone`,
      // so the per-user subcollection loop above never sees them — without
      // this sweep a deleted account leaves its name, photo and phone on
      // public listings forever.
      if (done) {
        done = await purgeQuery(
          db.collection('properties').where('ownerPhone', '==', phone),
          deadline, counters);
      }

      // The marketplace listings, which are the third top-level collection
      // keyed by this account's phone and were the one this sweep forgot.
      // `listings` is `allow read: if true` — the marketplace board is public
      // and guests are its audience — so until this ran, "delete my account"
      // left the seller's name, photo and phone on a page anybody could open,
      // permanently. Same failure as `properties` above, on a surface that is
      // just as public, and it fails Guideline 5.1.1(v) the same way.
      if (done) {
        done = await purgeQuery(
          db.collection('listings').where('ownerPhone', '==', phone),
          deadline, counters);
      }

      // Same shape, same reason: the home-screen ad strip is the one surface
      // shown to people who did not go looking, and it carried a deleted
      // account's name, photo and contact number until this sweep existed.
      if (done) {
        done = await purgeQuery(
          db.collection('sponsoredAds').where('publisherPhone', '==', phone),
          deadline, counters);
      }

      // Conversations. A thread carries this account's name in
      // `participantNames` and every message it sent; the other party keeps
      // nothing of it, which is what "delete my account" has to mean. Messages
      // first, thread after, for the reason `purgeAskedServices` gives.
      if (done) {
        done = await purgeThreads(phone, deadline, counters);
      }

      // The verification submission — a commercial registration number keyed by
      // this phone — and the scanned certificate behind it in Storage. Neither
      // is under `users/{phone}`, so neither was reached by anything above. The
      // document is one delete; the objects are a prefix.
      //
      // THE BADGE IS CLEARED FIRST, AND THAT LINE IS LOAD-BEARING. Deleting the
      // request fires `onVerificationRequestCreated`, which revokes the badge
      // and writes the contractor an inbox row saying so — into
      // `users/{phone}/notifications`, the subcollection this function purged a
      // hundred lines earlier. Firestore has never deleted a subcollection with
      // its parent and nothing here reaps orphans, so that row outlived the
      // account for ever, with the phone number in its own document id twice
      // over: `verifWithdrawn|{phone}|{stamp}`, `targetId: phone` beside it. For
      // a deletion performed under 5.1.1(v) that is the identifier the deletion
      // existed to remove. (`mokawlon-3a`, who also measured that all five other
      // triggers watching documents this function deletes either guard the
      // delete path or write no inbox row — this was the only writer reaching
      // into a deleted account's own inbox.)
      //
      // Setting the badge to `unverified` is how the trigger is asked to do
      // nothing: its status guard returns without writing when there is nothing
      // left to revoke. Nothing watches `users/{phone}` itself — every trigger
      // in this file watches a subcollection of it or another collection
      // entirely — so this write costs one round trip and fires nothing.
      //
      // THE OBVIOUS FIX WAS THE OTHER ONE AND IT WAS WORSE. Deleting the account
      // document first makes the trigger's missing-user guard fire, which is
      // true and is what this did for one commit. But it put the verification
      // sweep after `userRef.delete()`, and with it the first `return
      // {done: false}` in this function's history to run with the account
      // already gone — telling the caller to retry in exactly the state the
      // comment below warns about, for as long as the client takes to call
      // back. It also widened the gap between the account delete and the Auth
      // delete from thirteen lines with no I/O to a Firestore delete plus a
      // paged `deleteFiles` over a prefix. (`mokawlon-3a` again, on the fix
      // rather than the bug.) Clearing the badge keeps the sweep here, inside
      // the try whose catch leaves the account intact for a retry, and keeps
      // the account document last.
      if (done) {
        // ALL THREE FIELDS, not just the status. `revokeVerification` clears
        // `verificationStatus`, `verificationNote` and `verifiedAt` together,
        // and this path must say the same thing about the same account —
        // because the very mechanism that makes this fix work is what stops it
        // self-correcting. Clearing the status means the trigger's guard
        // returns, so the revocation never reaches the write that would have
        // cleared the other two.
        //
        // It matters on the failure path this sits inside: if the delete below
        // throws, the catch returns `{done: false}` and the account SURVIVES
        // carrying `unverified` beside an untouched `verifiedAt`. This suite
        // refuses that combination in three places, for the reason one of them
        // states — a cleared status beside a live stamp reads as "was verified
        // on this date" everywhere it is rendered, and it is rendered on a
        // contractor page with no auth gate. (`mokawlon-3a`.)
        await userRef.set({
          verificationStatus: 'unverified',
          verificationNote: '',
          verifiedAt: '',
        }, {merge: true});
        await db.collection('verificationRequests').doc(phone).delete();
        counters.deleted++;
        try {
          await admin.storage().bucket()
            .deleteFiles({prefix: `verificationDocs/${phone}/`});
        } catch (err) {
          // Best effort: an orphaned certificate is a leak worth a log line,
          // not a reason to leave the account alive.
          console.warn('deleteAccount: verification docs not deleted',
            {phone, detail: err.message});
        }
      }
    } catch (err) {
      // Not a throw. See above: the subtree is already gone by now, and the
      // only route to a finished deletion is another call.
      console.error('deleteAccount cross-path sweep failed',
        {phone, deleted: counters.deleted, detail: err.message});
      return {done: false, deleted: counters.deleted};
    }

    if (!done) {
      console.log('deleteAccount partial',
          {phone: maskPhone(phone), deleted: counters.deleted});
      return {done: false, deleted: counters.deleted};
    }

    try {
      await userRef.delete();
    } catch (err) {
      console.error('deleteAccount user delete failed',
        {phone, deleted: counters.deleted, detail: err.message});
      throw new HttpsError('internal', 'account delete failed');
    }

    // The Auth record last, and it matters. A session outlives the document it
    // names, and `firestore.rules` grants `create` on `users/{phone}` to
    // whoever holds a uid equal to that phone — so a live token from the
    // deleted account can re-create it. `user-not-found` is normal: a custom
    // token only materialises an Auth record once it has been signed in with.
    try {
      await admin.auth().deleteUser(phone);
    } catch (err) {
      if (err.code !== 'auth/user-not-found') {
        console.warn('deleteAccount auth delete failed',
          {phone, detail: err.message});
      }
    }

    console.log('deleteAccount',
        {phone: maskPhone(phone), deleted: counters.deleted});
    return {done: true, deleted: counters.deleted};
  },
);

// ===========================================================================
// The payment plan's stages, which only this file may write
//
// `stages` is a list, and a security rule cannot look inside one. The rule on
// `plan/{planId}` could therefore check that the writer was one of the two
// parties and that the array was at most 30 long, and nothing else — not which
// stage moved, not from what to what, not whether the party moving it was the
// party entitled to.
//
// So the two-sided record the feature exists to be was honour-system: the
// matrix lived in `plan_widgets.dart` and `projectPlan.ts`, both of which run
// on the customer's and the contractor's own devices. A contractor could mark
// their own work approved and paid; a customer could march the whole schedule
// to `paid` without the contractor ever touching it. Either one turns a record
// of two people agreeing into one person asserting.
//
// It also fixes a second defect in the same place. Both clients rewrote the
// WHOLE array from their local copy on every move, so a stage the other party
// advanced while your page was open was silently reverted by your next tap,
// along with any note and evidence photo attached to it. Here the array is
// read and mutated server-side, so only the stage being moved changes.
//
// The stages stay an ARRAY on the plan document rather than becoming a
// subcollection. A subcollection would let the rules enforce this without a
// function — but a plan holds up to 30 stages, and every open by either party
// would then cost 30 document reads instead of one, forever, on exactly the
// mid-range phones and Saudi mobile networks this project optimises for. One
// callable invocation on a move that happens a handful of times per project is
// the cheaper correct answer, and it needs no migration of the plans that
// already exist.
// ===========================================================================

/// The order a stage moves through. Mirrors `STAGE_ORDER` in `projectPlan.ts`
/// and `StageStatus` in `project_plan_model.dart` — KEEP THE THREE IN SYNC.
const STAGE_ORDER = ['pending', 'inProgress', 'submitted', 'approved', 'paid'];

/// The single move a role may make from a state, or null.
///
/// The authoritative copy of `moveFor` in `projectPlan.ts` and
/// `plan_widgets.dart`. Those two still exist and still decide which button to
/// draw; this one decides whether the write happens, which is the difference
/// between a disabled button and a rule.
///
///   pending    -> inProgress   contractor
///   inProgress -> submitted    contractor
///   submitted  -> approved     customer
///   approved   -> paid         customer
///   submitted  -> inProgress   customer   (the one backwards move: "not yet")
function allowedStageMove(role, from, next) {
  if (role === 'contractor') {
    if (from === 'pending' && next === 'inProgress') return true;
    if (from === 'inProgress' && next === 'submitted') return true;
    return false;
  }
  if (role === 'customer') {
    if (from === 'submitted' && next === 'approved') return true;
    if (from === 'approved' && next === 'paid') return true;
    // «ليس بعد» — the customer sending a submitted stage back for more work.
    if (from === 'submitted' && next === 'inProgress') return true;
    return false;
  }
  return false;
}

/// Digits only, so `+966500000001` and `0500000001` compare equal. The two
/// clients disagree about the shape they store, and a role decided by string
/// equality would have made one of them an observer of their own project.
const samePhone = (a, b) =>
  String(a || '').replace(/\D/g, '') === String(b || '').replace(/\D/g, '') &&
  String(a || '').replace(/\D/g, '') !== '';

/// Moves one stage of one payment plan.
///
/// The client says WHICH stage and WHERE to; the server decides whether that
/// caller may. Returns the stage's new status so the caller can render without
/// a second read.
exports.moveProjectStage = onCall(
  {region: TRIGGER_REGION},
  async (request) => {
    const caller = request.auth && request.auth.uid;
    if (!caller) {
      throw new HttpsError('unauthenticated', 'sign-in required');
    }
    if (APPCHECK_ENFORCE() && !request.app) {
      throw new HttpsError('failed-precondition', 'unverified_client');
    }

    const data = request.data || {};
    const customerPhone = String(data.customerPhone || '');
    const serviceDate = String(data.serviceDate || '');
    const stageId = String(data.stageId || '');
    const next = String(data.next || '');
    // The contractor's word on what was done, and the photographs behind it.
    // Optional, and only ever ADDED — never used to blank what is there, which
    // is how the previous whole-array rewrite lost them.
    const note = typeof data.note === 'string' ? data.note.slice(0, 500) : null;
    const photos = Array.isArray(data.photos)
      ? data.photos.filter((p) => typeof p === 'string').slice(0, 6)
      : null;

    if (!customerPhone || !serviceDate || !stageId ||
        !STAGE_ORDER.includes(next)) {
      throw new HttpsError('invalid-argument', 'bad_request');
    }

    const ref = db.collection('users').doc(customerPhone)
      .collection('askedServices').doc(serviceDate)
      .collection('plan').doc('agreement');

    // A transaction, because two people are looking at this document at once by
    // design: the customer approving a stage while the contractor submits the
    // next one is the normal case, not the race.
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpsError('not-found', 'no_plan');
      const plan = snap.data() || {};

      const role = samePhone(caller, customerPhone)
        ? 'customer'
        : samePhone(caller, plan.contractorPhone)
          ? 'contractor'
          : 'observer';
      if (role === 'observer') {
        throw new HttpsError('permission-denied', 'not_a_party');
      }

      const stages = Array.isArray(plan.stages) ? plan.stages : [];
      const index = stages.findIndex(
        (s) => s && typeof s === 'object' && String(s.id) === stageId);
      if (index < 0) throw new HttpsError('not-found', 'no_stage');

      const from = STAGE_ORDER.includes(stages[index].status)
        ? stages[index].status
        : 'pending';
      if (!allowedStageMove(role, from, next)) {
        throw new HttpsError('permission-denied', 'move_not_allowed');
      }

      const stamp = riyadhStamp();
      // One stage, rebuilt from what is stored rather than from anything the
      // caller sent — so a client cannot smuggle a changed title or amount in
      // alongside a status move.
      const moved = {
        ...stages[index],
        status: next,
        updatedAt: stamp,
      };
      if (note !== null) moved.note = note;
      if (photos !== null && photos.length > 0) moved.photos = photos;

      const nextStages = stages.slice();
      nextStages[index] = moved;
      tx.set(ref, {stages: nextStages, updatedAt: stamp}, {merge: true});
      return {status: next, stageTitle: String(stages[index].title || '')};
    });

    console.log('moveProjectStage', {customerPhone, serviceDate, stageId,
      to: result.status});
    return result;
  },
);

/// Creates the plan, or saves the customer's edit of its structure.
///
/// The other half of making `stages` server-owned. Enforcing who may MOVE a
/// stage is worth nothing on its own while either party can still rewrite the
/// array wholesale — a customer "editing" a plan could set every status to
/// `paid` in the same write, and the move rules above would never see it.
///
/// So the client sends the shape it wants — titles, amounts, dates, order —
/// and the server keeps the parts that are not the customer's to assert:
/// each existing stage's status, when it moved, the contractor's note and the
/// photographs behind it, matched by stage id. A stage the client did not send
/// is dropped, which is how a milestone gets deleted; a stage it sends with an
/// unknown id is new, and new means `pending`.
///
/// Ids are made server-side and made unique. Both clients derived them from a
/// list position (`p1`, `p2`, …), so deleting a middle milestone and adding
/// one produced two stages sharing an id — and every lookup by id, including
/// the move above, then found the wrong one.
exports.savePlanStages = onCall(
  {region: TRIGGER_REGION},
  async (request) => {
    const caller = request.auth && request.auth.uid;
    if (!caller) {
      throw new HttpsError('unauthenticated', 'sign-in required');
    }
    if (APPCHECK_ENFORCE() && !request.app) {
      throw new HttpsError('failed-precondition', 'unverified_client');
    }

    const data = request.data || {};
    const customerPhone = String(data.customerPhone || '');
    const serviceDate = String(data.serviceDate || '');
    const incoming = Array.isArray(data.stages) ? data.stages : null;
    if (!customerPhone || !serviceDate || !incoming) {
      throw new HttpsError('invalid-argument', 'bad_request');
    }
    // The plan belongs to the customer's subtree, and drafting it is theirs.
    if (!samePhone(caller, customerPhone)) {
      throw new HttpsError('permission-denied', 'not_the_customer');
    }
    if (incoming.length > 30) {
      throw new HttpsError('invalid-argument', 'too_many_stages');
    }

    const ref = db.collection('users').doc(customerPhone)
      .collection('askedServices').doc(serviceDate)
      .collection('plan').doc('agreement');

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const plan = snap.exists ? (snap.data() || {}) : {};
      const stored = Array.isArray(plan.stages) ? plan.stages : [];
      const byId = new Map();
      for (const s of stored) {
        if (s && typeof s === 'object' && s.id) byId.set(String(s.id), s);
      }

      const stamp = riyadhStamp();
      const used = new Set();
      const nextStages = incoming.map((raw, i) => {
        const s = (raw && typeof raw === 'object') ? raw : {};
        // A blank, duplicate or unknown id is a NEW stage. `s{n}` is derived
        // from the position only as a starting point and then made unique, so
        // reordering can never collide two stages onto one identity.
        let id = String(s.id || '');
        if (!id || used.has(id)) id = `s${i + 1}`;
        while (used.has(id)) id = `${id}x`;
        used.add(id);

        const prior = byId.get(id);
        return {
          id,
          title: String(s.title || '').slice(0, 120),
          amount: Number(s.amount) > 0 ? Number(s.amount) : 0,
          dueAt: String(s.dueAt || ''),
          // Everything below is the record, not the draft: it survives an edit
          // untouched, and a brand-new stage starts at the beginning.
          status: prior && STAGE_ORDER.includes(prior.status)
            ? prior.status
            : 'pending',
          updatedAt: prior ? String(prior.updatedAt || '') : '',
          note: prior ? String(prior.note || '') : '',
          photos: prior && Array.isArray(prior.photos) ? prior.photos : [],
        };
      });

      tx.set(ref, {
        stages: nextStages,
        updatedAt: stamp,
        ...(snap.exists ? {} : {createdAt: stamp}),
      }, {merge: true});
    });

    console.log('savePlanStages', {customerPhone, serviceDate,
      count: incoming.length});
    return {ok: true};
  },
);

/// The contractor attaching evidence to a stage.
///
/// Its own entry point rather than a field on the move above, because the
/// upload finishes before the submit button is pressed: a photograph that
/// uploaded and never attached is worse than no photograph, so it is written
/// when it arrives. Contractor only — evidence is the contractor's claim, and
/// a customer who could write it could manufacture proof of work they then
/// approved.
exports.attachStagePhotos = onCall(
  {region: TRIGGER_REGION},
  async (request) => {
    const caller = request.auth && request.auth.uid;
    if (!caller) {
      throw new HttpsError('unauthenticated', 'sign-in required');
    }
    if (APPCHECK_ENFORCE() && !request.app) {
      throw new HttpsError('failed-precondition', 'unverified_client');
    }

    const data = request.data || {};
    const customerPhone = String(data.customerPhone || '');
    const serviceDate = String(data.serviceDate || '');
    const stageId = String(data.stageId || '');
    const photos = Array.isArray(data.photos)
      ? data.photos.filter((p) => typeof p === 'string').slice(0, 6)
      : [];
    if (!customerPhone || !serviceDate || !stageId) {
      throw new HttpsError('invalid-argument', 'bad_request');
    }

    const ref = db.collection('users').doc(customerPhone)
      .collection('askedServices').doc(serviceDate)
      .collection('plan').doc('agreement');

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpsError('not-found', 'no_plan');
      const plan = snap.data() || {};
      if (!samePhone(caller, plan.contractorPhone)) {
        throw new HttpsError('permission-denied', 'not_the_contractor');
      }
      const stages = Array.isArray(plan.stages) ? plan.stages : [];
      const index = stages.findIndex(
        (s) => s && typeof s === 'object' && String(s.id) === stageId);
      if (index < 0) throw new HttpsError('not-found', 'no_stage');

      const nextStages = stages.slice();
      nextStages[index] = {...stages[index], photos};
      tx.set(ref, {stages: nextStages, updatedAt: riyadhStamp()}, {merge: true});
    });

    return {ok: true};
  },
);

// ===========================================================================
// Complaints
//
// The register REGA refused this platform's FAL licence for not having. The
// feature lives in `./complaints.js` — it is large enough to be its own file,
// and the regulation it implements is quoted at the top of it.
//
// Wired here rather than imported there, so the dependency runs one way: that
// module knows nothing about this file beyond the handful of helpers passed
// in below, and this file knows nothing about the register beyond the exports
// at the bottom.
// ===========================================================================

/// Sends a plain WhatsApp message, with no template.
///
/// `sendViaAppsenders` composes the OTP body itself, so it cannot carry
/// anything else. This is the same gateway and the same credentials with the
/// message left to the caller — which is what makes a complaint acknowledgement
/// possible at all: Meta's Cloud API would require an approved template per
/// message shape, and the register needs to say five different things.
///
/// Throws on refusal. `complaints.js` catches and carries on: a gateway outage
/// must never fail a registration.
async function sendPlainWhatsApp(phone, message) {
  const appkey = APPSENDER_APP_KEY.value();
  const authkey = APPSENDER_AUTH_KEY.value();
  assertConfigured({APPSENDER_APP_KEY: appkey, APPSENDER_AUTH_KEY: authkey});

  const response = await fetch(APPSENDER_URL.value(), {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({appkey, authkey, to: phone, message}),
  });

  const text = await response.text();
  let payload = {};
  try {
    payload = JSON.parse(text);
  } catch (_) {
    payload = {raw: text.slice(0, 300)};
  }

  if (!response.ok) {
    throw new Error(payload.message || `HTTP ${response.status}`);
  }
  // Appsenders answers 200 with the real verdict in the body, so the status
  // code alone is not evidence of delivery. Same check as `sendViaAppsenders`.
  const status = String(payload.message_status || payload.status || '')
    .toLowerCase();
  if (status && !['success', 'sent', 'queued', 'true', 'ok'].includes(status)) {
    throw new Error(payload.message || `gateway rejected: ${status}`);
  }
  return payload;
}

/// The public origin, for the tracking links in complaint messages.
///
/// A message that says "follow your complaint" without saying where is a
/// message that sends the complainant back to a search engine.
const SITE_URL = defineString('SITE_URL', {default: 'https://mokawlon.com'});

const complaints = require('./complaints').createComplaints({
  db,
  FieldValue,
  storage: admin.storage(),
  normalizePhone,
  callerIp,
  checkIpQuota,
  pushToUser,
  sendText: sendPlainWhatsApp,
  moderatorPhones: MODERATOR_PHONES,
  get siteUrl() { return SITE_URL.value(); },
  onRequest,
  onDocumentCreated,
  onDocumentWritten,
  region: FUNCTIONS_REGION,
  triggerRegion: TRIGGER_REGION,
  cors: webOrigins(),
  // Declared on every handler that can send: the acknowledgement, the
  // clarification request and the outcome message all go out over Appsenders.
  secrets: [APPSENDER_APP_KEY, APPSENDER_AUTH_KEY],
});

exports.submitComplaint = complaints.submitComplaint;
exports.trackComplaint = complaints.trackComplaint;
exports.respondToComplaint = complaints.respondToComplaint;
exports.appealComplaint = complaints.appealComplaint;
exports.withdrawComplaint = complaints.withdrawComplaint;
exports.attachComplaintEvidence = complaints.attachComplaintEvidence;
exports.onComplaintCreated = complaints.onComplaintCreated;
exports.onComplaintDecided = complaints.onComplaintDecided;

// ===========================================================================
// Expired advertisement licences
//
// المادة الثامنة، البند ٦ of the marketing and advertising regulation:
// "إزالة الإعلان العقاري فور انتهاء تاريخ صلاحية ترخيصه".
//
// The platform already refuses to *show* a listing whose licence has lapsed —
// `isLive()` on the web and `PropertyModel` on the phone both check the expiry
// at read time. That is a filter, not a removal, and the difference matters
// here in a way it usually would not: the obligation is on the state of the
// register, not on the rendering. An advertisement that is still `isActive`
// with a licence that expired last month is, in the database the Authority may
// ask to see, a live unlicensed advertisement — however carefully every screen
// declines to draw it.
//
// So this retires them for real, and leaves a dated trace saying it did.
// ===========================================================================

const {onSchedule} = require('firebase-functions/v2/scheduler');

// `riyadhStamp` lives in `./complaints` — it was defined in this file until the
// register moved into its own module, and this sweeper is the one other place
// that needs a Riyadh wall-clock stamp in the same format the rest of the
// database stores. Imported rather than copied, so the two cannot drift into
// writing subtly different timestamps.
const {riyadhStamp} = require('./complaints');

/// How many listings one pass will retire.
///
/// A ceiling rather than a full sweep: this runs every hour, so a backlog
/// drains over a few passes, and a single run can never turn a bad query into
/// an unbounded write.
///
/// The number is bounded by the WRITE limit, not by the read: each listing
/// costs up to TWO operations in the batch below — the `update` that retires
/// it, plus the `set` that files the notice in its owner's inbox — and a
/// Firestore batch commits at most 500. At 300 a pass with more than 250
/// owned listings built 600 operations, and the commit failed as a whole: not
/// a partial sweep, but nothing retired at all, silently, every hour, with the
/// backlog that caused it still there the next hour. The one failure mode this
/// ceiling existed to prevent, arriving through the write side instead.
///
/// 200 leaves headroom for a third write per listing before the arithmetic
/// needs revisiting, and 200 an hour still drains far faster than licences
/// expire.
const RETIRE_BATCH = 200;

/// Retires listings whose advertisement licence has expired.
///
/// Hourly rather than daily. "فور انتهاء" is the regulation's word, and a
/// once-a-day sweep means an expired advertisement can sit in the register for
/// up to twenty-four hours; an hourly one costs almost nothing and bounds that
/// to sixty minutes.
///
/// `isActive` is the flag both clients already treat as "not shown", so
/// clearing it removes the listing everywhere without inventing a second
/// notion of retired. `licenceRetiredAt` is written beside it as the evidence
/// — the Authority's question is *when* it was removed, and "we filter it at
/// read time" is not an answer to that.
exports.retireExpiredListings = onSchedule(
  {
    schedule: 'every 60 minutes',
    timeZone: 'Asia/Riyadh',
    region: FUNCTIONS_REGION,
    retryCount: 2,
  },
  async () => {
    const stamp = riyadhStamp();

    // Both clients write this field as a Riyadh wall-clock stamp beginning
    // `YYYY-MM-DD`, which is lexicographically ordered — so a string range is
    // a date range here. See `riyadhStamp` on the web and `DateTime.toString()`
    // in `property_form_page.dart`.
    const snap = await db.collection('properties')
      .where('status', '==', 'approved')
      .where('isActive', '==', true)
      .where('adLicenseExpiry', '<=', stamp)
      .limit(RETIRE_BATCH)
      .get();

    if (snap.empty) {
      console.log('retireExpiredListings', {examined: 0, retired: 0});
      return;
    }

    const batch = db.batch();
    let retired = 0;

    for (const doc of snap.docs) {
      const p = doc.data() || {};

      // 'wanted' posts carry no licence and never expire — and because their
      // `adLicenseExpiry` is the empty string, they sort *below* every real
      // date and would otherwise be swept up by the range above. This line is
      // the whole reason the query is filtered again in code.
      if (p.offerGroup === 'wanted') continue;

      // A non-'wanted' listing with no expiry at all is unlicensed, which
      // `isLicenceExpired` already treats as expired. Legacy rows predate the
      // rule that made the field required.
      const expiry = typeof p.adLicenseExpiry === 'string' ?
        p.adLicenseExpiry.trim() : '';
      if (expiry && expiry > stamp) continue;

      batch.update(doc.ref, {
        isActive: false,
        licenceRetiredAt: stamp,
        licenceRetiredExpiry: expiry,
      });
      retired += 1;

      // Tell the advertiser, in their own inbox, why the listing stopped
      // appearing. Without this the ad simply vanishes and the owner has no
      // way to learn that renewing the licence is what brings it back.
      const owner = typeof p.ownerPhone === 'string' ? p.ownerPhone : '';
      if (owner) {
        const inbox = db.collection('users').doc(owner)
          .collection('notifications')
          .doc(`licenceExpired|${doc.id}`);
        batch.set(inbox, {
          type: 'system',
          title: 'انتهى ترخيص إعلانك العقاري',
          body: `تم إيقاف عرض إعلان «${(p.title || 'عقارك').toString().slice(0, 60)}» ` +
            'لانتهاء تاريخ صلاحية ترخيص الإعلان. جدّد الترخيص من الهيئة العامة ' +
            'للعقار ثم حدّث رقم الترخيص وتاريخه في الإعلان ليعود للنشر.',
          read: false,
          // Written by the Admin SDK, so it never met the rule that
          // forbids this key to a client. `onNotificationCreated` reads
          // it to skip the per-actor ceiling: this row is the product
          // working, not somebody spraying inboxes.
          bySystem: true,
          // A Timestamp, never a string — see `onVerificationRequestCreated`:
          // the inbox orders by `createdAt` descending, and Firestore orders
          // across types before it orders within one.
          createdAt: FieldValue.serverTimestamp(),
          targetType: 'property',
          targetId: doc.id,
        }, {merge: true});
      }
    }

    if (retired === 0) {
      console.log('retireExpiredListings',
        {examined: snap.size, retired: 0, note: 'all wanted or still valid'});
      return;
    }

    await batch.commit();

    // Logged every run, including the quiet ones: a sweeper that stops
    // sweeping looks exactly like a platform with no expired listings, and the
    // only way to tell them apart afterwards is this line.
    console.log('retireExpiredListings', {
      examined: snap.size,
      retired,
      truncated: snap.size === RETIRE_BATCH,
      at: stamp,
    });
  },
);

/// Re-retires a listing whose owner reactivated it on an expired licence.
///
/// `firestore.rules` lets the author flip `isActive` freely — and it must,
/// because marking a villa paused or sold is their business and should not
/// need a moderator. But that branch validates only that the value is a
/// boolean, and it cannot do better: the licence expiry is stored as a string
/// wall-clock stamp, and the rules language has no way to compare one against
/// the current time.
///
/// So the check lives here. `retireExpiredListings` would catch a reactivated
/// expired advertisement on its next pass, which bounds the exposure to an
/// hour; المادة ٨/٦ says "فور", and this makes it seconds.
///
/// Loop-safe by construction: the correction sets `isActive` to false, and the
/// re-entry that causes returns immediately at the first guard.
exports.onPropertyReactivated = onDocumentWritten(
  {
    document: 'properties/{propertyId}',
    region: TRIGGER_REGION,
  },
  async (event) => {
    const after = event.data && event.data.after;
    if (!after || !after.exists) return;

    const p = after.data() || {};

    // Only a live listing is a problem, and only a live listing can be made
    // to disappear. This is also the line that makes the function's own write
    // a no-op on re-entry.
    if (p.isActive !== true) return;
    if (p.status !== 'approved') return;

    // 'wanted' posts carry no licence and cannot expire.
    if (p.offerGroup === 'wanted') return;

    const expiry = typeof p.adLicenseExpiry === 'string' ?
      p.adLicenseExpiry.trim() : '';
    const stamp = riyadhStamp();

    // Both clients write this as a Riyadh stamp beginning `YYYY-MM-DD`, so a
    // string comparison is a date comparison. An empty expiry on a
    // non-'wanted' listing is unlicensed, which `isLicenceExpired` on both
    // clients already treats as expired.
    if (expiry && expiry > stamp) return;

    try {
      await after.ref.update({
        isActive: false,
        licenceRetiredAt: stamp,
        licenceRetiredExpiry: expiry,
      });
    } catch (err) {
      console.error('onPropertyReactivated: could not retire',
        {propertyId: event.params.propertyId, detail: err.message});
      return;
    }

    console.log('onPropertyReactivated', {
      propertyId: event.params.propertyId,
      expiry: expiry || '(none)',
      at: stamp,
    });
  },
);

// ------------------------------------------------- النفاذ الوطني الموحد
//
// Two endpoints, and the split between them is the OIDC redirect: the browser
// leaves us at `nafathStart` and comes back at `nafathCallback`, so the first
// can require a signed-in caller and the second cannot.
//
// Neither ever signs anybody in. The account is already authenticated by phone
// OTP; Nafath only asserts whose it is. See `nafath.js` for why it has to work
// that way — every uid in this database is a phone number.

/// Where a pending verification lives between the two endpoints.
///
/// `allow read, write: if false` in the rules. It holds a bearer token for
/// "finish becoming verified", so a client that could read it could finish
/// somebody else's.
const NAFATH_TXN = 'nafathTransactions';

/// One national ID, one account. Keyed by HMAC, never by the number.
const NAFATH_IDS = 'nafathIdentities';

const NAFATH_MAX_STARTS_PER_DAY = 20;

/// One document per account, NOT one document with a field per account.
///
/// `chargeTotpAttempt` uses the second shape and is right to: its callers are
/// the two moderator numbers, and it DELETES the entry on a successful
/// elevation, so that document holds at most a couple of keys.
///
/// Copying it here would have been wrong in both halves. Every account on the
/// platform can start a verification, and nothing ever removes an entry — so
/// the single document grows by one key per account forever, until it meets
/// Firestore's 1 MiB ceiling (order of twenty thousand accounts) and every
/// write to it begins to fail. It fails open, which means the rate limit would
/// stop working SILENTLY, in the logs only, which is the worst way for a limit
/// to break. And until then, every start on the platform would contend on one
/// document against Firestore's roughly one-write-per-second per-document
/// ceiling.
///
/// A document per account has neither problem, costs the same one read and one
/// write, and each is naturally scoped to the account it meters. The
/// subcollection sits under `serverConfig`, which is `allow read, write: if
/// false`, and is stated explicitly in the rules rather than left to the
/// catch-all.
const NAFATH_STARTS = 'serverConfig/nafathStarts/accounts';

/// Meters how often one account may begin a verification.
///
/// Not a security boundary — the state token is — but an unmetered start is a
/// free way to make us mint tokens and, once the real provider exists, to make
/// us hammer a government endpoint on somebody else's quota.
///
/// Fails OPEN and logs, like `chargeTotpAttempt` and `checkIpQuota`: refusing a
/// verification because Firestore blinked is the worse of the two failures,
/// since the account then cannot publish at all.
async function chargeNafathStart(uid, now) {
  const ref = db.collection(NAFATH_STARTS).doc(uid);
  const day = new Date(now).toISOString().slice(0, 10);
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const mine = (snap.exists && snap.data()) || {};
      // A new day resets the count rather than accumulating one, so the
      // document stays two fields wide however long the account lives.
      const count = mine.day === day ? (mine.count || 0) : 0;
      if (count >= NAFATH_MAX_STARTS_PER_DAY) return {allowed: false};
      tx.set(ref, {day, count: count + 1}, {merge: true});
      return {allowed: true};
    });
  } catch (err) {
    console.error('chargeNafathStart failed, allowing',
      {uid, detail: err.message});
    return {allowed: true};
  }
}

/// Begins a verification. Signed-in callers only, hence `onCall`.
///
/// Returns `{authorizeUrl}`. Every refusal is a machine-readable string in the
/// `HttpsError` message, matched identically in both clients — the convention
/// `elevateModerator` established.
exports.nafathStart = onCall(
  {region: TRIGGER_REGION, secrets: [nafath.NAFATH_CLIENT_SECRET]},
  async (request) => {
    const uid = request.auth && request.auth.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'sign-in required');

    const config = await nafath.loadConfig(db);
    const provider = nafath.providerFor(config, process.env);

    // `none` covers every way this can be switched off: the master switch, an
    // unconfigured real provider, and — the one that matters — a mock that the
    // environment does not permit. It is deliberately indistinguishable from
    // the outside, and deliberately loud in the logs.
    if (provider === nafath.Provider.NONE) {
      console.warn('nafathStart: refused, no usable provider',
        {uid, configured: config.provider});
      throw new HttpsError('failed-precondition', 'not_configured');
    }
    if (provider === nafath.Provider.OIDC && !nafath.secretConfigured()) {
      console.warn('nafathStart: refused, oidc without a secret', {uid});
      throw new HttpsError('failed-precondition', 'not_configured');
    }

    const now = Date.now();
    const budget = await chargeNafathStart(uid, now);
    if (!budget.allowed) {
      throw new HttpsError('resource-exhausted', 'too_many_attempts');
    }

    const state = nafath.newToken();
    const nonce = nafath.newToken();
    try {
      await db.collection(NAFATH_TXN).doc(state).set({
        uid,
        nonce,
        provider,
        used: false,
        createdAt: now,
        expiresAt: now + (config.transactionTtlMs || 600000),
      });
    } catch (err) {
      console.error('nafathStart: could not open a transaction',
        {uid, detail: err.message});
      throw new HttpsError('internal', 'start_failed');
    }

    console.log('nafathStart', {uid, provider});
    return {authorizeUrl: nafath.authorizeUrl(provider, config, {state, nonce})};
  },
);

/// The redirect target. Anonymous by nature — the browser arrives here from
/// Nafath, carrying nothing of ours but the state token.
///
/// Order matters and is the security of this endpoint:
///   1. resolve the state, and mark it used BEFORE anything slow, so a replayed
///      callback cannot verify twice while an exchange is in flight;
///   2. exchange, then map the claims — refusing outright if they do not carry
///      a usable identity, rather than writing half of one;
///   3. enforce one-identity-one-account;
///   4. only then write.
exports.nafathCallback = onRequest(
  {region: FUNCTIONS_REGION, cors: webOrigins(),
    secrets: [nafath.NAFATH_CLIENT_SECRET, OTP_PEPPER]},
  async (req, res) => {
    const config = await nafath.loadConfig(db);
    const back = (outcome) => {
      const url = new URL(config.returnUrl || 'https://mokawlon.com/me/nafath');
      url.searchParams.set('nafath', outcome);
      res.redirect(302, url.toString());
    };

    const state = String((req.query && req.query.state) || '');
    const code = String((req.query && req.query.code) || '');
    if (!state) return back('bad_request');

    const ref = db.collection(NAFATH_TXN).doc(state);
    let txn;
    try {
      // Read and claim in one transaction: two callbacks arriving together must
      // not both see `used: false`.
      txn = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? snap.data() : null;
        const problem = nafath.transactionUsable(data, {now: Date.now()});
        if (problem) return {problem};
        tx.update(ref, {used: true, usedAt: Date.now()});
        return {data};
      });
    } catch (err) {
      console.error('nafathCallback: transaction lookup failed',
        {detail: err.message});
      return back('error');
    }
    if (txn.problem) {
      console.warn('nafathCallback: refused', {problem: txn.problem});
      return back(txn.problem);
    }

    const {uid, provider, nonce} = txn.data;

    let claims;
    try {
      if (provider === nafath.Provider.MOCK) {
        // The mock's "code" is the nonce we issued, echoed back by our own
        // consent screen. It proves the browser went through the screen we
        // sent it to; it is not a credential, and it never leaves this
        // deployment. The identity it asserts is derived from the uid so two
        // accounts cannot accidentally collide on one number in testing.
        if (code !== nonce) return back('bad_code');
        const digits = String(uid).replace(/\D/g, '').slice(-9).padStart(9, '0');
        claims = {nationalId: `1${digits}`, fullNameAr: ''};
      } else {
        claims = await exchangeNafathCode(config, code);
      }
    } catch (err) {
      console.error('nafathCallback: exchange failed',
        {uid, provider, detail: err.message});
      return back('error');
    }

    const identity = nafath.mapClaims(claims, config);
    if (!identity) {
      // A payload we cannot read is not an identity. Refusing is the only safe
      // answer: writing a partial one would put something that is not رقم
      // الهوية into the field the product calls رقم الهوية.
      console.error('nafathCallback: claims carried no usable identity',
        {uid, provider, keys: Object.keys(claims || {})});
      return back('no_identity');
    }

    const idKey = nafath.identityKey(OTP_PEPPER.value(), identity.nationalId);
    const idRef = db.collection(NAFATH_IDS).doc(idKey);

    try {
      const bound = await db.runTransaction(async (tx) => {
        const snap = await tx.get(idRef);
        // The `|| 'unknown'` matters. A malformed row — one that exists with no
        // `phone` — used to return `undefined` here, which is falsy, so the
        // caller read it as "not taken", skipped the refusal AND skipped the
        // `set` below. The badge was then granted with the identity left
        // unbound, so the same number could take another account later. An
        // unreadable row is a reason to stop, not to continue.
        const held = snap.exists ? snap.data().phone : null;
        if (snap.exists && held !== uid) return held || 'unknown';
        tx.set(idRef, {
          phone: uid,
          assertedAt: Date.now(),
          assertedBy: provider,
        }, {merge: true});
        return null;
      });

      if (bound) {
        // Somebody else already holds this identity. This is the case the index
        // exists for: an account refused a licence registering again under
        // another phone. Never overwrite — tell a human.
        console.error('nafathCallback: identity already bound to another account',
          {uid, alreadyPhone: bound});
        await tellModeratorsAboutReusedIdentity(uid, idKey);
        return back('identity_taken');
      }
    } catch (err) {
      console.error('nafathCallback: identity index failed',
        {uid, detail: err.message});
      return back('error');
    }

    const stamp = riyadhStamp(new Date());
    try {
      // The badge on the public document, the number in the private subtree.
      // `users/{phone}` is `allow read: if true`, so a national ID on it would
      // be a national ID published to the open internet.
      await db.collection('users').doc(uid).set({
        nafathVerified: true,
        nafathVerifiedAt: stamp,
      }, {merge: true});

      await db.collection('users').doc(uid)
          .collection('private').doc('identity').set({
            nationalId: identity.nationalId,
            fullNameAr: identity.fullNameAr || '',
            assertedAt: stamp,
            // Which provider said so. A mock-granted badge stays queryable and
            // sweepable the day real credentials land, instead of quietly
            // becoming load-bearing.
            assertedBy: provider,
          }, {merge: true});
    } catch (err) {
      console.error('nafathCallback: could not record the verification',
        {uid, detail: err.message});
      return back('error');
    }

    console.log('nafathCallback: verified', {uid, provider});
    return back('ok');
  },
);

/// The OIDC token + userinfo exchange.
///
/// Untested against the real service, because nobody has sent us
/// دليل الربط التقني. Every endpoint it touches comes from
/// `serverConfig/nafath`, so correcting it is a console edit rather than a
/// deploy.
///
/// ## TWO THINGS TO FINISH BEFORE THE REAL PROVIDER IS SWITCHED ON
///
/// Both are unbuildable today — writing them against a guessed protocol would
/// produce code that looks finished and has never once run — so they are
/// written down here instead of half-built.
///
///  1. **The nonce is issued and stored but never checked.** `nafathStart`
///     mints one, puts it in the authorize URL and saves it on the
///     transaction; `transactionUsable` can compare it and is called WITHOUT
///     one. That is fine for `mock`, whose "code" IS the nonce, so the check
///     happens by another name. It is not fine for `oidc`: the nonce exists to
///     bind the returned `id_token` to this authorization request, and this
///     function never looks at `id_token` at all — it takes the access token
///     and calls userinfo. Replay is still closed by the single-use state, so
///     this is a missing belt rather than missing braces, but `nonce_mismatch`
///     is in both clients' Arabic today for a case that cannot arise. When the
///     guide arrives: verify the `id_token` signature against the issuer's
///     JWKS, check `aud`, `iss`, `exp` and `nonce`, and prefer its claims over
///     userinfo's.
///  2. **`nationalIdClaims` still ends with `sub` and `id`.** Those are
///     fallbacks for a response shape nobody has documented to us, and
///     `looksLikeNationalId` only checks that a value is ten digits — so a
///     `sub` that happens to be a ten-digit internal identifier would be
///     written into the field the product calls رقم الهوية AND used as the key
///     that decides one-identity-one-account. Once the real claim name is
///     known, cut the list down to it.
async function exchangeNafathCode(config, code) {
  if (!code) throw new Error('no code');

  const tokenRes = await fetch(nafath.joinUrl(config.issuer, config.tokenPath), {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_secret: nafath.NAFATH_CLIENT_SECRET.value(),
    }).toString(),
  });
  if (!tokenRes.ok) {
    throw new Error(`token endpoint ${tokenRes.status}`);
  }
  const token = await tokenRes.json();
  if (!token.access_token) throw new Error('no access_token');

  const infoRes = await fetch(nafath.joinUrl(config.issuer, config.userInfoPath), {
    headers: {Authorization: `Bearer ${token.access_token}`},
  });
  if (!infoRes.ok) throw new Error(`userinfo ${infoRes.status}`);
  return await infoRes.json();
}

/// Tells every moderator that one identity tried to verify two accounts.
///
/// An inbox row rather than a push, because `onNotificationCreated` turns a row
/// into a push anyway and a row survives a phone that was off. Deterministic id
/// so an Eventarc redelivery or a user retrying the redirect cannot fill the
/// queue with the same incident — `.create()` refuses the replay and
/// ALREADY_EXISTS is absorbed, the pattern `onVerificationRequestCreated` uses.
///
/// Deliberately names neither national ID nor the other account's number in the
/// body: the row is world-readable to its recipient's device and the incident
/// is enough to act on. The log line above carries the detail.
async function tellModeratorsAboutReusedIdentity(uid, idKey) {
  const id = `nafathReuse|${idKey}|${uid}`;
  await Promise.all(MODERATOR_PHONES.map((phone) =>
    db.collection('users').doc(phone).collection('notifications').doc(id)
        .create({
          type: 'system',
          title: 'محاولة توثيق بهوية مستخدمة',
          body: `حاول الحساب ${uid} التوثيق عبر النفاذ بهوية مرتبطة بحساب آخر.`,
          read: false,
          bySystem: true,
          createdAt: FieldValue.serverTimestamp(),
          targetType: 'worker',
          targetId: uid,
        })
        .catch((err) => {
          if (err.code !== 6) {
            console.error('nafath reuse notice failed',
              {phone, detail: err.message});
          }
        })));
}
