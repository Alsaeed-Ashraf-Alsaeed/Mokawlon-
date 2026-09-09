// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// النفاذ الوطني الموحد — the National Single Sign-On, as an identity assertion.
//
// ## What this is for
//
// المادة الثامنة/٢: whoever publishes a property advertisement must be
// identified through النفاذ. `firestore.rules` already carries the gate and
// ships it switched off; this file is the half that can actually make somebody
// verified.
//
// ## Attach, never replace
//
// Every uid in this database IS a phone number — `users/{phone}`, chat ids
// built from two of them, every review and every complaint. Nafath returns a
// national ID. So this never signs anybody in: the account is already
// authenticated by phone OTP when it gets here, and Nafath only asserts who
// that account belongs to. Nothing else in the database moves.
//
// ## Why a provider seam
//
// The requirement is settled, the integration is not. Onboarding runs through
// Elm/TCC, takes months, and needs دليل الربط التقني — which nobody has sent
// us. So the shape is written against ordinary OpenID Connect, which is what
// Nafath speaks, and the parts that are genuinely unknown are confined to two
// places: `mapClaims()` below, and `serverConfig/nafath` in Firestore. When the
// real guide arrives, the change is a console edit and one function.
//
// Until then a `mock` provider drives the same code path end to end, so the
// flow, the screens, the writes and the tests are all real. That mock is the
// dangerous part of this file, and everything about how it is guarded is
// deliberate — see `providerFor()`.
'use strict';

const crypto = require('crypto');
const {defineSecret} = require('firebase-functions/params');

/// The OIDC client secret. Absent until somebody has a Nafath contract.
const NAFATH_CLIENT_SECRET = defineSecret('NAFATH_CLIENT_SECRET');

/// Explicit "off", mirroring `wathq.js`.
///
/// The deploy tooling refuses to ship a function that declares a secret with no
/// value, so the secret must exist before the contract does. A truthy
/// placeholder would be worse than useless — every verification would call a
/// real endpoint with a bad secret and fail late instead of early.
const DISABLED = 'disabled';

function secretConfigured() {
  try {
    const value = NAFATH_CLIENT_SECRET.value();
    if (!value) return false;
    if (value === DISABLED) return false;
    if (value.startsWith('PLACEHOLDER')) return false;
    return true;
  } catch (_) {
    // `.value()` throws when the secret is not bound to this function.
    return false;
  }
}

// ------------------------------------------------------------------- config

/// Deliberately NOT under `config/`.
///
/// That collection is `allow read: if true` — it carries the minimum supported
/// build, which even an outdated client must be able to read. Firestore ORs
/// overlapping rules, so anything placed there inherits that public read. An
/// issuer or a redirect URI a client could rewrite would let somebody point
/// verification at a server they control and have it assert any identity they
/// like.
///
/// The one Nafath value that IS public lives in `config/nafath` and is only a
/// boolean: whether publishing requires verification. Nothing secret about it,
/// and both clients need it to render honest copy.
const CONFIG_DOC = 'serverConfig/nafath';

const DEFAULT_CONFIG = {
  /// Master switch, independent of the secret and of the provider. Lets
  /// verification be stopped from the console during an incident without
  /// touching either.
  enabled: true,

  /// `none` — refuse to start a verification at all. THE DEFAULT, on purpose:
  ///   a deploy that forgets to configure anything turns this feature off
  ///   rather than on.
  /// `mock` — the fake provider. See `providerFor()` for what it takes to
  ///   actually get one.
  /// `oidc` — the real thing, once the credentials exist.
  provider: 'none',

  /// Everything below is a **best guess** until دليل الربط التقني arrives.
  /// Wrong values here cost a console edit, not a deploy.
  issuer: '',
  authorizePath: '/oauth2/authorize',
  tokenPath: '/oauth2/token',
  userInfoPath: '/oauth2/userinfo',
  clientId: '',
  scopes: ['openid', 'profile', 'national_id'],

  /// Where Nafath sends the browser back. Must be registered with them.
  redirectUri: '',

  /// Where WE send the browser after we are done. The site's result page.
  returnUrl: 'https://mokawlon.com/me/nafath',

  /// How long an unfinished verification stays startable. Short: a state token
  /// is a bearer credential for "become verified", and a long-lived one sitting
  /// in a browser history is a worse trade than making somebody tap again.
  transactionTtlMs: 10 * 60 * 1000,

  /// Candidate claim names for the national ID, tried in order. A list rather
  /// than one string because the response shape is unconfirmed.
  nationalIdClaims: ['nationalId', 'national_id', 'nin', 'sub', 'id'],

  /// Candidate claim names for the Arabic full name.
  nameClaims: ['fullNameAr', 'full_name_ar', 'name', 'given_name'],
};

/// Read fresh on every call, deliberately not cached.
///
/// `enabled` and `provider` are emergency switches. `wathq.js` cached its
/// config for five minutes per warm instance and the emulator caught the
/// consequence: turning the feature off in the console took up to five minutes
/// to bite, while the thing being switched off was awarding badges. One
/// document read per verification — which happens once in an account's life —
/// is not a cost worth that.
///
/// Never throws. If Firestore is unreachable the built-in defaults apply, and
/// the built-in default is `provider: 'none'`, which refuses.
async function loadConfig(db) {
  try {
    const ref = db.doc(CONFIG_DOC);
    const snap = await ref.get();
    if (!snap.exists) {
      // Self-seeding, so the document is there to edit before anybody needs to.
      await ref.set({
        ...DEFAULT_CONFIG,
        note: 'إعدادات النفاذ الوطني الموحد. المفتاح نفسه في Secret Manager وليس هنا.',
        seededAt: new Date().toISOString(),
      });
      return {...DEFAULT_CONFIG};
    }
    // Merged over the defaults so a partially-filled document cannot leave a
    // field undefined.
    return {...DEFAULT_CONFIG, ...(snap.data() || {})};
  } catch (err) {
    console.error('nafath loadConfig failed, using defaults',
      {detail: err.message});
    return {...DEFAULT_CONFIG};
  }
}

// ----------------------------------------------------------------- provider

const Provider = {
  /// Verification is off. Nothing will be issued.
  NONE: 'none',
  /// The fake provider. Never reachable in production without an explicit env.
  MOCK: 'mock',
  /// The real National Single Sign-On.
  OIDC: 'oidc',
};

/// Which provider may actually run, given the config AND the environment.
///
/// PURE, so the decision is testable without Firestore, an environment, or a
/// network. Everything about this feature that could go quietly wrong is
/// decided here.
///
/// The mock writes `nafathVerified`, which is the flag that lets an account
/// publish a regulated property advertisement. A mock reachable in production
/// is therefore not a testing convenience — it is a way for anyone to assert a
/// national identity they do not hold, while the product displays a badge
/// saying the state verified them.
///
/// So it takes TWO independent yeses, and both must be deliberate:
///   1. `serverConfig/nafath.provider === 'mock'` — a console edit;
///   2. `NAFATH_ALLOW_MOCK` present in the environment — a deploy-time env var
///      that production does not set.
///
/// Neither alone is enough. This is the demo-accounts lesson from
/// `index.js:246` applied one turn earlier: that bypass is guarded only by an
/// empty default and has no test, and its own comment records what happened
/// the last time a fake login path was reachable from a shipped artefact.
function providerFor(config, env) {
  if (!config || config.enabled === false) return Provider.NONE;

  if (config.provider === Provider.MOCK) {
    // The env var, not the config, is what production lacks.
    return env && env.NAFATH_ALLOW_MOCK ? Provider.MOCK : Provider.NONE;
  }

  if (config.provider === Provider.OIDC) {
    // A real provider with no issuer or client id would send the browser to a
    // malformed URL and fail after the user has already left the app.
    if (!config.issuer || !config.clientId || !config.redirectUri) {
      return Provider.NONE;
    }
    return Provider.OIDC;
  }

  return Provider.NONE;
}

// -------------------------------------------------------------------- URLs

/// Joins a base and a path without caring which side carries the slash.
function joinUrl(base, path) {
  const b = String(base || '').replace(/\/+$/, '');
  const p = String(path || '');
  return p.startsWith('/') ? `${b}${p}` : `${b}/${p}`;
}

/// Where to send the browser to begin.
///
/// PURE. For `oidc` this is an ordinary authorization-code request. For `mock`
/// it is our own consent screen on the site, which posts back to the same
/// callback the real provider would — so the two differ in one hop and nothing
/// downstream can tell them apart.
function authorizeUrl(provider, config, {state, nonce}) {
  if (provider === Provider.MOCK) {
    const base = joinUrl(config.returnUrl.replace(/\/me\/nafath$/, ''), '/nafath/mock');
    const q = new URLSearchParams({state, nonce});
    return `${base}?${q.toString()}`;
  }

  const q = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: (config.scopes || []).join(' '),
    state,
    nonce,
    // Nafath is Arabic-first and so is this product; asking for anything else
    // would put an English consent screen in the middle of an Arabic flow.
    ui_locales: 'ar',
  });
  return `${joinUrl(config.issuer, config.authorizePath)}?${q.toString()}`;
}

// ------------------------------------------------------------------ claims

/// Reads the first claim present from a list of candidate names.
function firstClaim(claims, names) {
  for (const name of names || []) {
    const value = claims ? claims[name] : undefined;
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

/// A Saudi national or iqama number: exactly ten digits.
///
/// Checked because the claim name is a guess. If we read the wrong claim we
/// would rather refuse the verification than write somebody's `sub` into the
/// field the product calls رقم الهوية.
function looksLikeNationalId(value) {
  return /^\d{10}$/.test(String(value || ''));
}

/// The one function that will need editing when the real integration guide
/// arrives, and the reason everything else here is already finished.
///
/// PURE. Returns `{nationalId, fullNameAr}` or `null` when the payload does not
/// carry a usable identity — never a partial result, because a half-read
/// identity written to `users/{phone}/private/identity` is worse than none.
function mapClaims(claims, config) {
  const nationalId = firstClaim(claims, config.nationalIdClaims);
  if (!looksLikeNationalId(nationalId)) return null;
  return {
    nationalId,
    fullNameAr: firstClaim(claims, config.nameClaims),
  };
}

// ------------------------------------------------------------- transactions

/// A state token. 32 bytes, url-safe, unguessable.
///
/// This is a bearer credential for "finish becoming verified", so it is
/// generated the same way a session id would be rather than from a counter or a
/// timestamp.
function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

/// Whether a stored transaction may still be spent.
///
/// PURE, and separated from the read so every refusal is testable: missing,
/// already used, expired, or belonging to a different nonce. Single-use is
/// checked here and enforced by marking it used BEFORE the exchange, so a
/// replayed callback cannot verify twice even if the exchange is slow.
function transactionUsable(txn, {nonce, now}) {
  if (!txn) return 'unknown_state';
  if (txn.used === true) return 'state_used';
  if (typeof txn.expiresAt !== 'number' || txn.expiresAt <= now) return 'state_expired';
  if (nonce !== undefined && txn.nonce !== nonce) return 'nonce_mismatch';
  return null;
}

// ---------------------------------------------------------- identity index

/// The document id under which a national ID is remembered.
///
/// An HMAC, never the number. `nafathIdentities` exists so one identity cannot
/// verify five accounts — a person refused a licence registering again under
/// another phone is precisely the fraud المادة الثامنة/٢ exists to prevent —
/// but an index keyed by the raw number would be a list of national IDs, which
/// is the thing this codebase already refuses to put on a world-readable
/// document.
///
/// Same discipline as `hashCode` for OTP codes in `index.js`, and the same
/// pepper: one secret, one place to rotate.
function identityKey(pepper, nationalId) {
  return crypto.createHmac('sha256', pepper)
      .update(`nafath:${nationalId}`)
      .digest('hex');
}

module.exports = {
  NAFATH_CLIENT_SECRET,
  DISABLED,
  CONFIG_DOC,
  DEFAULT_CONFIG,
  Provider,
  secretConfigured,
  loadConfig,
  providerFor,
  authorizeUrl,
  joinUrl,
  firstClaim,
  looksLikeNationalId,
  mapClaims,
  newToken,
  transactionUsable,
  identityKey,
};
