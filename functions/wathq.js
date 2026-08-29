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
 *   # and in functions/.env, if your contract differs from the defaults:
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

const {defineSecret, defineString} = require('firebase-functions/params');

const WATHQ_API_KEY = defineSecret('WATHQ_API_KEY');
const WATHQ_BASE_URL = defineString('WATHQ_BASE_URL',
  {default: 'https://api.wathq.sa'});
const WATHQ_CR_PATH = defineString('WATHQ_CR_PATH',
  {default: '/v5/commercialregistration/info'});

/// Bounded so a hung dependency cannot hold a Cloud Function open.
const TIMEOUT_MS = 8000;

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

const ACTIVE_WORDS = ['نشط', 'قائم', 'سارية', 'ساري', 'active', 'valid'];

function looksActive(status) {
  if (typeof status === 'boolean') return status;
  const text = String(status || '').toLowerCase();
  if (!text) return undefined; // unknown, not inactive
  return ACTIVE_WORDS.some((w) => text.includes(w.toLowerCase()));
}

/// Asks the registry about one commercial registration.
///
/// Returns `{outcome, registryName, detail}`. Never throws.
async function lookupCommercialRegistration(crNumber, appName) {
  if (!isConfigured()) {
    return {outcome: Outcome.NOT_CONFIGURED, detail: 'no API key'};
  }

  const url = `${WATHQ_BASE_URL.value()}${WATHQ_CR_PATH.value()}/${crNumber}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  let body;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        // Wathq's documented scheme. If your contract uses a bearer token
        // instead, this is the one line to change.
        'apiKey': WATHQ_API_KEY.value(),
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
    return {outcome: Outcome.NOT_FOUND, detail: 'registry returned 404'};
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

  // Logged once per lookup, structurally and without values, so the mapping
  // below can be corrected against reality.
  console.log('wathq response shape', JSON.stringify(describeShape(body)));

  const registryName = pick(body, [
    'crName', 'name', 'entityName', 'data.crName', 'data.name',
    'commercialRegistration.name',
  ]);
  const status = pick(body, [
    'status.name', 'status', 'crStatus', 'isActive',
    'data.status.name', 'data.status',
  ]);

  const active = looksActive(status);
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
