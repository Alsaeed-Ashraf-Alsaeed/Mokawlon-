// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
'use strict';

/**
 * Wathq (واثق) — the Saudi Ministry of Commerce's business information API.
 *
 * This is what turns verification from corroboration into proof. OCR can only
 * show that an uploaded image contains a number; Wathq can say whether that
 * commercial registration actually exists, whether it is still active, and who
 * it belongs to.
 *
 * ## Read this before trusting it
 *
 * The endpoint path and response field names below were written **without
 * access to a Wathq account**, so they have never executed against the real
 * service. They are deliberately isolated in this one file and driven by
 * configuration so that correcting them is a config change, not a code change:
 *
 *   firebase functions:secrets:set WATHQ_API_KEY
 *   # and in backend/functions/.env, if your contract differs from the defaults:
 *   WATHQ_BASE_URL=https://api.wathq.sa
 *   WATHQ_CR_PATH=/v5/commercialregistration/info
 *
 * `describeShape()` exists for exactly this: the first real response is logged
 * in a redacted, structural form so the field mapping can be corrected from a
 * log line rather than by guesswork.
 *
 * ## Failure policy
 *
 * Every uncertain outcome resolves to "a human should look", never to a
 * rejection. A contractor must never be refused because our integration was
 * misconfigured, the service was down, or a response shape changed. The only
 * automatic refusals are the two that are unambiguous: the registration does
 * not exist, or it exists and is not active.
 */

const {defineSecret} = require('firebase-functions/params');

/// The only Wathq value that lives in Secret Manager.
///
/// **The API key must never go in Firestore.** This app has no Firebase Auth,
/// so large parts of that database are world-readable by design — a key stored
/// there is a published key. Everything else about Wathq is ordinary
/// configuration and lives in `config/wathq`, where it can be corrected in the
/// console without a redeploy.
const WATHQ_API_KEY = defineSecret('WATHQ_API_KEY');

/// Bounded so a hung dependency cannot hold a Cloud Function open.
const TIMEOUT_MS = 8000;

/// Where the non-secret settings live, and what they are before anybody edits
/// them.
///
/// Seeded into Firestore on first use so the document exists and is editable
/// the moment the project is deployed — rather than appearing only after
/// somebody has already tried a lookup and had it fail.
///
/// Every value here is a **best guess**: Wathq's technical documentation sits
/// behind a login this project has no account for. Putting them in Firestore
/// rather than in code is the whole point — when the real documentation is to
/// hand, correcting the path or a field name is an edit in the Firebase
/// console, with no deploy and no code change.
/// Deliberately **not** under `config/`. That collection is world-readable on
/// purpose — it carries the minimum supported build, which even an outdated
/// client must be able to read in order to learn it is outdated. Firestore ORs
/// overlapping rules, so anything placed there inherits that public read.
///
/// These settings are the opposite: a writable endpoint would let somebody
/// point the verification trigger at a server they control and have it confirm
/// every submission. They live in a collection that is closed both ways.
const CONFIG_DOC = 'serverConfig/wathq';

const DEFAULT_CONFIG = {
  baseUrl: 'https://api.wathq.sa',
  crPath: '/v5/commercialregistration/info',
  /// Header the key is sent in. Wathq's own materials call it `apiKey`; if a
  /// contract uses a bearer token instead, set this to `Authorization` and
  /// `authPrefix` to `Bearer `.
  authHeader: 'apiKey',
  authPrefix: '',
  /// Candidate paths for the trade name, tried in order. The response shape is
  /// unconfirmed, so this is a list rather than a single path.
  namePaths: [
    'crName', 'name', 'entityName',
    'data.crName', 'data.name', 'commercialRegistration.name',
  ],
  /// Candidate paths for the registration status.
  statusPaths: [
    'status.name', 'status', 'crStatus', 'isActive',
    'data.status.name', 'data.status',
  ],
  /// Status values that mean "this registration is live".
  activeWords: ['نشط', 'قائم', 'سارية', 'ساري', 'active', 'valid'],
  /// Master switch, independent of the key. Lets registry checking be turned
  /// off in the console during an incident without touching the secret.
  enabled: true,
  /// Whether a 404 from the registry may be believed as "no such registration".
  ///
  /// Off until the endpoint above has been confirmed against the real service,
  /// because the two are indistinguishable from here: a wrong `crPath` — and
  /// `crPath` is a guess, as the header says — answers 404 for *every*
  /// contractor, and a trusted 404 auto-rejects each one with «لا يوجد سجل
  /// تجاري بهذا الرقم». That is the failure this file's policy forbids: a
  /// contractor refused because our integration was misconfigured. While it is
  /// off, a 404 escalates to human review like any other unreadable answer.
  ///
  /// Turn it on in `serverConfig/wathq` once a known-good CR number returns a
  /// 200 through this path.
  trustNotFound: false,
};

/// Read fresh on every submission, deliberately **not** cached.
///
/// It was cached for five minutes per warm instance, on the reasoning that
/// settings change twice a year and a read per submission is waste. That
/// reasoning was wrong in the way that matters: `enabled` is an emergency
/// switch, and a cache means turning it off in the console takes up to five
/// minutes to bite — while the thing being switched off may be awarding badges
/// incorrectly. The emulator test caught it doing exactly that.
///
/// The cost of the fix is one document read per verification submission, which
/// happens once per contractor for the life of their account. That is orders of
/// magnitude rarer than anything else in this app that reads Firestore.
///
/// Never throws and never blocks a decision: if Firestore is unreachable the
/// built-in defaults are used, which is what the code would have done with no
/// Firestore involved at all.
async function loadConfig(db) {
  let config;
  try {
    const ref = db.doc(CONFIG_DOC);
    const snap = await ref.get();

    if (!snap.exists) {
      // Self-seeding: the document appears the first time the function runs, so
      // it is there to edit before anybody needs to edit it.
      await ref.set({
        ...DEFAULT_CONFIG,
        note: 'إعدادات واثق. المفتاح نفسه في Secret Manager وليس هنا.',
        seededAt: new Date().toISOString(),
      });
      config = {...DEFAULT_CONFIG};
    } else {
      // Merged over the defaults, so a partially-filled document cannot leave a
      // field undefined.
      config = {...DEFAULT_CONFIG, ...(snap.data() || {})};
    }
  } catch (err) {
    console.error('wathq loadConfig failed, using defaults',
      {detail: err.message});
    config = {...DEFAULT_CONFIG};
  }

  return config;
}

/// Outcomes, in the vocabulary the caller acts on.
const Outcome = {
  /// Exists, active, and the name lines up. The only automatic approval.
  CONFIRMED: 'confirmed',
  /// Exists and is active, but the name did not match. A human decides.
  NAME_MISMATCH: 'nameMismatch',
  /// Exists but is cancelled, expired or otherwise not active.
  INACTIVE: 'inactive',
  /// The registry says there is no such registration.
  NOT_FOUND: 'notFound',
  /// We could not get an answer. Never held against the contractor.
  UNAVAILABLE: 'unavailable',
  /// No API key configured; the feature is simply off.
  NOT_CONFIGURED: 'notConfigured',
};

/// Explicit "off" value.
///
/// The deploy tooling refuses to ship a function that declares a secret with no
/// value, so the secret must exist even before anybody has a Wathq contract.
/// A truthy placeholder would be worse than useless: the function would call
/// the registry with a bad key on every single submission, log an error, and
/// fall back to human review anyway. This makes the off state deliberate and
/// readable instead.
const DISABLED = 'disabled';

function isConfigured() {
  try {
    const value = WATHQ_API_KEY.value();
    if (!value) return false;
    if (value === DISABLED) return false;
    // Guards against the placeholder pattern used for the WhatsApp secrets.
    if (value.startsWith('PLACEHOLDER')) return false;
    return true;
  } catch (_) {
    // `.value()` throws when the secret is not bound to this function.
    return false;
  }
}

// ---------------------------------------------------------------- name match

/// Arabic letter foldings, mirroring `normalizeArabic` in the Flutter app.
///
/// Kept in step with `lib/data/arabic_text.dart` deliberately: a name that the
/// app treats as equal must be treated as equal here, or a contractor is
/// approved by one and refused by the other.
const FOLD = {
  'أ': 'ا', 'إ': 'ا', 'آ': 'ا',
  'ٱ': 'ا', 'ة': 'ه', 'ى': 'ي',
  'ئ': 'ي', 'ؤ': 'و', 'ء': 'ا',
};

/// Legal-form and trade words that appear in a registry name and never in the
/// name somebody types into an app.
const NOISE = new Set([
  'مؤسسه', 'مؤسسة', 'موسسه', 'شركه', 'شركة', 'مصنع', 'مكتب', 'مجموعه',
  'للمقاولات', 'المقاولات', 'مقاولات', 'العامه', 'العامة', 'التجاريه',
  'التجارية', 'المحدوده', 'المحدودة', 'ذات', 'مسؤوليه', 'مسئوليه', 'محدوده',
  'وشريكه', 'واولاده', 'ولاولاده', 'فرع', 'الفرعيه',
]);

function foldArabic(raw) {
  if (typeof raw !== 'string') return '';
  let out = '';
  for (const ch of raw) {
    const code = ch.codePointAt(0);
    // Tatweel and the harakat: decoration, not letters.
    if (code === 0x0640) continue;
    if (code >= 0x064b && code <= 0x0652) continue;
    out += FOLD[ch] || ch;
  }
  return out;
}

/// The meaningful words of a name, folded and stripped of legal boilerplate.
function nameTokens(raw) {
  return foldArabic(raw)
    .replace(/[^؀-ۿ\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 1 && !NOISE.has(w));
}

/// Whether two names plausibly denote the same party.
///
/// Deliberately generous. A registry name is "مؤسسة عبدالله محمد للمقاولات
/// العامة" while the app holds "عبدالله محمد" — demanding equality would refuse
/// almost every genuine contractor. It asks instead that every distinctive word
/// the *person* gave is present in the registry name.
///
/// A false negative costs a human review; a false positive would hand somebody
/// else's registration a badge. So the threshold sits where it does, and a
/// mismatch never rejects — it escalates.
function namesAgree(appName, registryName) {
  const app = nameTokens(appName);
  const registry = new Set(nameTokens(registryName));
  if (app.length === 0 || registry.size === 0) return false;

  const matched = app.filter((w) => registry.has(w)).length;
  // Every distinctive word must appear, and there must be at least two of them
  // — a single shared common name is not identification.
  return matched === app.length && matched >= 2;
}

// ------------------------------------------------------------------- lookup

/// A redacted, structural view of a response, for correcting the field mapping
/// from a log line instead of by guesswork. Values are replaced by their types.
function describeShape(value, depth = 0) {
  if (depth > 3) return '…';
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    return value.length === 0 ? '[]' : [describeShape(value[0], depth + 1)];
  }
  if (typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).slice(0, 25)) {
      out[key] = describeShape(value[key], depth + 1);
    }
    return out;
  }
  return typeof value;
}

/// Pulls a value out of a response whose exact shape is not yet confirmed.
///
/// Tries each candidate path in order and returns the first that resolves.
/// This is not defensive programming for its own sake: the mapping below is
/// unverified, and reading a response with one plausible spelling and silently
/// treating "absent" as "not active" would refuse real contractors.
function pick(source, paths) {
  for (const path of paths) {
    let cursor = source;
    let ok = true;
    for (const key of path.split('.')) {
      if (cursor && typeof cursor === 'object' && key in cursor) {
        cursor = cursor[key];
      } else {
        ok = false;
        break;
      }
    }
    if (ok && cursor !== undefined && cursor !== null && cursor !== '') {
      return cursor;
    }
  }
  return undefined;
}

function looksActive(status, activeWords = DEFAULT_CONFIG.activeWords) {
  if (typeof status === 'boolean') return status;
  // Only a string can be matched against the vocabulary below, and anything
  // else is *unknown* rather than inactive.
  //
  // This used to be `String(status || '')`, which quietly decided the two
  // shapes Wathq is most likely to actually return. A nested status —
  // `{"status":{"id":1,"nameAr":"نشط"}}`, which `statusPaths` reaches through
  // its bare `'status'` fallback — stringified to '[object Object]'; a numeric
  // code stringified to '1'. Neither contains an active word, so both came
  // back `false`, and `false` here is an automatic rejection. A contractor
  // with a live registration was refused because we could not read the field.
  //
  // The remedy for a shape we cannot read is the one the file's failure policy
  // already states: send it to a human, and add the real path to
  // `statusPaths` in the console once it is known.
  if (typeof status !== 'string') return undefined;
  const text = status.toLowerCase();
  // Absent is *unknown*, never "inactive". This distinction decides whether a
  // contractor is auto-rejected, so it must not be collapsed.
  if (!text) return undefined;
  return activeWords.some((w) => text.includes(String(w).toLowerCase()));
}

/// Asks the registry about one commercial registration.
///
/// Returns `{outcome, registryName, detail}`. Never throws.
async function lookupCommercialRegistration(crNumber, appName, config) {
  if (!isConfigured()) {
    return {outcome: Outcome.NOT_CONFIGURED, detail: 'no API key'};
  }

  const settings = {...DEFAULT_CONFIG, ...(config || {})};
  if (settings.enabled === false) {
    // The console switch, independent of the key: registry checking can be
    // turned off mid-incident without touching Secret Manager or deploying.
    return {outcome: Outcome.NOT_CONFIGURED, detail: 'disabled in config'};
  }

  const url = `${settings.baseUrl}${settings.crPath}/${crNumber}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  let body;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        // Header name and prefix both come from config, so a contract that
        // uses `Authorization: Bearer …` instead of Wathq's documented
        // `apiKey` needs a console edit rather than a deploy.
        [settings.authHeader]:
          `${settings.authPrefix || ''}${WATHQ_API_KEY.value()}`,
        'Accept': 'application/json',
      },
      signal: controller.signal,
    });
    body = await response.json().catch(() => null);
  } catch (err) {
    return {outcome: Outcome.UNAVAILABLE, detail: err.message};
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 404) {
    // Believed only once the endpoint has been proved against the real
    // service. An unconfirmed `crPath` returns 404 for every contractor alive,
    // and a trusted 404 turns that into a wave of automatic rejections.
    return settings.trustNotFound
      ? {outcome: Outcome.NOT_FOUND, detail: 'registry returned 404'}
      : {
        outcome: Outcome.UNAVAILABLE,
        detail: '404 not trusted until crPath is confirmed',
      };
  }
  if (!response.ok) {
    // 401/403 means our key is wrong — our problem, not the contractor's.
    return {
      outcome: Outcome.UNAVAILABLE,
      detail: `registry returned ${response.status}`,
    };
  }
  if (!body || typeof body !== 'object') {
    return {outcome: Outcome.UNAVAILABLE, detail: 'unparseable response'};
  }

  // Logged structurally and without values, so the mapping below can be
  // corrected against reality — but only when asked for. It was unconditional,
  // which meant one log line per lookup forever after the first response had
  // answered the question it was written for. `WATHQ_DEBUG=1` in `.env`.
  if (process.env.WATHQ_DEBUG) {
    console.log('wathq response shape', JSON.stringify(describeShape(body)));
  }

  const registryName = pick(body, settings.namePaths);
  const status = pick(body, settings.statusPaths);

  const active = looksActive(status, settings.activeWords);
  if (active === false) {
    return {
      outcome: Outcome.INACTIVE,
      registryName,
      detail: `status: ${String(status)}`,
    };
  }

  if (!registryName) {
    // Exists, not known-inactive, but we cannot read the name to match it.
    return {
      outcome: Outcome.NAME_MISMATCH,
      detail: 'registry name not found in response',
    };
  }

  return {
    outcome: namesAgree(appName, registryName)
      ? Outcome.CONFIRMED
      : Outcome.NAME_MISMATCH,
    registryName,
    detail: `status: ${String(status)}`,
  };
}

module.exports = {
  Outcome,
  DISABLED,
  CONFIG_DOC,
  DEFAULT_CONFIG,
  loadConfig,
  isConfigured,
  lookupCommercialRegistration,
  // Exported for tests — these are the parts that can be checked without a key.
  foldArabic,
  nameTokens,
  namesAgree,
  looksActive,
  pick,
  describeShape,
  WATHQ_API_KEY,
};
