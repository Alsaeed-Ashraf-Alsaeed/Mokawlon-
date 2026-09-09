// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
'use strict';

/// A phone number in a shape safe to write to a log.
///
/// Duplicated from `index.js` rather than shared: `index.js` requires this
/// module, so the dependency cannot run the other way, and there is no common
/// module between them — the same reason `MODERATOR_PHONES` is written twice.
/// Keep the two in step; they only have to agree on being unreadable.
function maskPhone(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return '(none)';
  if (raw.length <= 7) return '***';
  return raw.slice(0, 4) + '*'.repeat(raw.length - 7) + raw.slice(-3);
}

/**
 * The complaints register.
 *
 * ## Why this exists, precisely
 *
 * The Real Estate General Authority refused this platform's FAL licence on
 * eight points. Five of them are this module, and they are not a wish list —
 * they are one clause of a binding regulation. **اللائحة التنظيمية للتسويق
 * والإعلانات العقارية، المادة الثامنة، البند ٨:**
 *
 *   > "صفحة في المنصة لاستقبال الشكاوى، على أن تتضمن نموذج تقديم الشكوى
 *   >  ورقم قيد الشكوى وتاريخها، والإجراءات التي تمت بشأنها ومدة معالجتها"
 *
 * Read it as the six deliverables it is, because every design decision below
 * traces to one of them:
 *
 *   1. صفحة لاستقبال الشكاوى   — a page, reachable, that receives complaints
 *   2. نموذج تقديم الشكوى       — a form
 *   3. رقم قيد الشكوى           — a registration number
 *   4. وتاريخها                 — and its registration date
 *   5. الإجراءات التي تمت بشأنها — the actions actually taken on it
 *   6. ومدة معالجتها             — and how long processing took
 *
 * Items 5 and 6 are the ones that make this a register rather than a contact
 * form, and they are what most implementations miss. "الإجراءات" is not a
 * status label: it is what we *did* — corrected the advertisement, suspended
 * the advertiser, referred it onward — recorded per stage, from a fixed
 * vocabulary, so that a row in this register answers the regulator's question
 * without anyone having to interpret free text. "مدة معالجتها" is not a pair
 * of dates the reader is left to subtract: it is a duration, computed and
 * shown, in business days, excluding time the case spent waiting on the
 * complainant rather than on us.
 *
 * ## Why intake is server-side
 *
 * Three reasons, each of which independently rules out a client write:
 *
 *   1. **Anyone may complain.** Someone harmed by a listing here may have no
 *      account and no reason to want one. `firestore.rules` cannot express
 *      "anonymous may create but never read" — a client that can create can be
 *      made to create a million.
 *   2. **The case number must be trustworthy.** A number the client picks is
 *      not a register, it is a suggestion. It is allocated here, inside the
 *      same transaction that writes the row.
 *   3. **Throttling.** An open endpoint needs a ceiling and the rules language
 *      has no counters.
 *
 * ## What a moderator cannot do
 *
 * Rewrite history. `timeline`, `slaPausedMs`, `processingMinutes` and every
 * other computed field are written from here and refused to every client by
 * `firestore.rules` — moderators included. A moderator moves `status` and
 * writes a note and an action; this module records what that meant and when.
 * An audit trail the audited party can edit is decoration, and this is the
 * record we would be asked to produce.
 *
 * Complaints are never deleted. A complainant may *withdraw* one, which is
 * itself a recorded stage.
 */

// ---------------------------------------------------------------- vocabulary

/** Where the register lives, and the per-year counter that numbers it. */
// `randomInt` for the case-number token — see `formatCaseNumber`. The token
// is half of the credential that guards every complaint, so it comes from
// the CSPRNG rather than `Math.random`.
const crypto = require('node:crypto');

const COMPLAINTS_COLLECTION = 'complaints';
const COMPLAINT_COUNTERS = 'complaintCounters';

/**
 * What a complaint can be about.
 *
 * Kept in sync with `COMPLAINT_CATEGORIES` in
 * `webapp/src/lib/models/complaint.ts` and `ComplaintCategory` in
 * `mobile-app/lib/data/models/complaint.dart`. Three copies, because the
 * clients draw the picker and this validates it; a value they disagree on is a
 * form that fails on submit with nothing the user can fix.
 */
const COMPLAINT_CATEGORIES = [
  'ad',
  'advertiser',
  'service',
  'payment',
  'privacy',
  'other',
];

const COMPLAINT_CATEGORY_LABELS = {
  ad: 'إعلان عقاري',
  advertiser: 'سلوك معلن',
  service: 'خدمات المنصة',
  payment: 'مبالغ ورسوم',
  privacy: 'الخصوصية والبيانات',
  other: 'أخرى',
};

/**
 * The lifecycle, and the whole lifecycle.
 *
 * Seven states rather than the obvious three, and each of the extra four earns
 * its place in the register:
 *
 *   `awaitingComplainant` is the one that makes the SLA honest. A case waiting
 *   on an answer from the person who filed it is not a case we are late on,
 *   and without a state for it the only options are to lie about the duration
 *   or to close cases that are still live.
 *
 *   `withdrawn` exists because a complainant who resolves matters privately
 *   should not have to leave a grievance standing against someone — and
 *   deleting the row is not an option in a register.
 *
 *   `appealed` keeps a تظلم on the original case number instead of spawning a
 *   second case that refers to the first. One grievance, one number, one
 *   history.
 */
const COMPLAINT_STATUSES = [
  'received',
  'inReview',
  'awaitingComplainant',
  'appealed',
  'resolved',
  'rejected',
  'withdrawn',
];

const COMPLAINT_STATUS_LABELS = {
  received: 'مقيّدة ومستلمة',
  inReview: 'قيد المعالجة',
  awaitingComplainant: 'بانتظار إيضاح منك',
  appealed: 'تظلم قيد النظر',
  resolved: 'تمت المعالجة',
  rejected: 'مغلقة دون إجراء',
  withdrawn: 'مسحوبة بطلبك',
};

/** The states in which the case is still ours to answer. */
const OPEN_STATUSES = ['received', 'inReview', 'awaitingComplainant', 'appealed'];

/** The states in which it is finished. */
const CLOSED_STATUSES = ['resolved', 'rejected', 'withdrawn'];

/**
 * **الإجراءات التي تمت بشأنها** — the actions taken, as a closed vocabulary.
 *
 * This is the fifth deliverable of the regulation and the reason this is not
 * a free-text field. A regulator auditing this register needs to count how
 * many complaints led to an advertisement being removed; a column of prose
 * cannot be counted, and a moderator writing "تم الحل" has recorded nothing.
 *
 * A moderator picks one when they move the case, and it is stamped onto the
 * timeline stage alongside their note. The note explains; the action is what
 * the record is made of.
 */
const COMPLAINT_ACTIONS = [
  'underStudy',
  'clarificationRequested',
  'adCorrected',
  'adRemoved',
  'advertiserWarned',
  'advertiserSuspended',
  'listingLicenceChecked',
  'refunded',
  'platformFixed',
  'referredToAuthority',
  'noViolationFound',
  'outOfScope',
  'duplicate',
  'none',
];

const COMPLAINT_ACTION_LABELS = {
  underStudy: 'بدء دراسة الشكوى',
  clarificationRequested: 'طلب إيضاح من مقدم الشكوى',
  adCorrected: 'تصحيح بيانات الإعلان',
  adRemoved: 'إزالة الإعلان من المنصة',
  advertiserWarned: 'تنبيه المعلن',
  advertiserSuspended: 'إيقاف حساب المعلن',
  listingLicenceChecked: 'التحقق من ترخيص الإعلان',
  refunded: 'رد المبالغ المستحقة',
  platformFixed: 'تصحيح خطأ في المنصة',
  referredToAuthority: 'إحالة إلى الجهة المختصة',
  noViolationFound: 'لم يثبت وجود مخالفة',
  outOfScope: 'خارج نطاق اختصاص المنصة',
  duplicate: 'شكوى مكررة',
  none: 'لا يوجد إجراء',
};

/** Field ceilings. Mirrored in both clients' `COMPLAINT_LIMITS`. */
const COMPLAINT_LIMITS = {
  name: 80,
  phone: 20,
  email: 120,
  nationalId: 15,
  subject: 120,
  details: 2000,
  reference: 200,
  message: 1500,
  note: 1000,
};

/**
 * The shortest complaint we will register.
 *
 * Not arbitrary: a register whose rows say "مشكلة" is one nobody — not the
 * moderator, not the Authority — can act on, and the person who filed it will
 * be asked for the detail anyway. Better to ask in the form, while they still
 * have the context in front of them.
 */
const MIN_COMPLAINT_DETAILS = 20;

/** The published commitment, in business days from registration. */
const SLA_BUSINESS_DAYS = 5;

/** How long after closure a تظلم may still be filed, as published. */
const APPEAL_WINDOW_DAYS = 15;

// ------------------------------------------------------------------- limits

const COMPLAINT_IP_COLLECTION = 'complaint_ip_limits';
const MAX_COMPLAINTS_PER_IP_PER_DAY = 30;
const MAX_COMPLAINTS_PER_IP_PER_HOUR = 8;

/**
 * Lookups and case actions are metered separately and far more loosely.
 *
 * Reading your own case back, or answering a request for clarification, is
 * something an anxious complainant will legitimately do repeatedly, and unlike
 * filing it creates nothing. The ceiling exists only because case numbers are
 * sequential and therefore guessable — the real defence there is the phone
 * match, not this.
 */
const COMPLAINT_TRACK_IP_COLLECTION = 'complaint_track_ip_limits';
const MAX_TRACKS_PER_IP_PER_DAY = 200;
const MAX_TRACKS_PER_IP_PER_HOUR = 60;

/** Evidence ceilings. Generous for a person photographing a contract. */
const MAX_EVIDENCE_FILES = 5;
const MAX_EVIDENCE_BYTES = 4 * 1024 * 1024;
const EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

// ------------------------------------------------------------------- clocks

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Riyadh wall-clock, in the format every other timestamp in this database
 * uses: `YYYY-MM-DD HH:MM:SS.ffffff`, local, no zone suffix.
 *
 * Written this way rather than as a UTC instant because the register is read
 * by people in Riyadh and compared against dates on Saudi paperwork, and
 * because a collection mixing zoned and unzoned stamps sorts wrongly as
 * strings — which is exactly how the moderator queue orders it.
 */
function riyadhStamp(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const at = (t) => (parts.find((p) => p.type === t) || {}).value || '00';
  const micros = String(now.getMilliseconds()).padStart(3, '0') + '000';
  return `${at('year')}-${at('month')}-${at('day')} ` +
         `${at('hour')}:${at('minute')}:${at('second')}.${micros}`;
}

/** A stamp this module wrote, back to an instant. */
function parseStamp(stamp) {
  if (typeof stamp !== 'string' || !stamp.trim()) return null;
  const d = new Date(`${stamp.trim().replace(' ', 'T')}+03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * The Riyadh calendar year, which is the year the case number carries.
 *
 * Not `getFullYear()`: the function runs in UTC, so for the three hours after
 * midnight Riyadh on 1 January every complaint would be numbered into the year
 * that just ended — whose counter has already been passed, so the numbers
 * would be **reused**. A duplicate case number is the one failure this whole
 * design exists to prevent.
 */
function riyadhYear(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric',
  }).format(now);
}

/** Riyadh's weekday, 0 = Sunday. The KSA weekend is Friday and Saturday. */
function riyadhWeekday(date) {
  const name = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Riyadh', weekday: 'short',
  }).format(date);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(name);
}

const isWeekend = (date) => {
  const d = riyadhWeekday(date);
  return d === 5 || d === 6;
};

/**
 * `days` business days after `from`, in Riyadh.
 *
 * Business days because that is what the published procedure promises, and a
 * platform that says "٥ أيام عمل" then measures calendar days has quietly
 * given itself two extra days over every weekend. Public holidays are not
 * modelled — Eid moves with the lunar calendar and a hardcoded table would go
 * stale silently, which is worse than a due date that is occasionally strict.
 */
function addBusinessDays(from, days) {
  const out = new Date(from.getTime());
  let left = days;
  while (left > 0) {
    out.setTime(out.getTime() + DAY_MS);
    if (!isWeekend(out)) left -= 1;
  }
  return out;
}

/**
 * A duration in Arabic, agreeing in number the way Arabic actually does.
 *
 * This is **مدة معالجتها** as a reader sees it. Rendering it "3 days" or, worse,
 * leaving two timestamps for them to subtract, is how a compliance requirement
 * turns into a field nobody reads.
 */
function arabicDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < HOUR_MS) {
    const minutes = Math.max(1, Math.round(ms / MINUTE_MS));
    if (minutes === 1) return 'دقيقة واحدة';
    if (minutes === 2) return 'دقيقتان';
    if (minutes <= 10) return `${minutes} دقائق`;
    return `${minutes} دقيقة`;
  }
  if (ms < DAY_MS) {
    const hours = Math.round(ms / HOUR_MS);
    if (hours === 1) return 'ساعة واحدة';
    if (hours === 2) return 'ساعتان';
    if (hours <= 10) return `${hours} ساعات`;
    return `${hours} ساعة`;
  }
  const days = Math.floor(ms / DAY_MS);
  const hours = Math.round((ms % DAY_MS) / HOUR_MS);
  const dayPart = days === 1 ? 'يوم واحد'
    : days === 2 ? 'يومان'
      : days <= 10 ? `${days} أيام`
        : `${days} يوماً`;
  if (!hours) return dayPart;
  const hourPart = hours === 1 ? 'ساعة'
    : hours === 2 ? 'ساعتان'
      : hours <= 10 ? `${hours} ساعات`
        : `${hours} ساعة`;
  return `${dayPart} و${hourPart}`;
}

/**
 * A complaint's processing duration, and the state of its clock.
 *
 * The sixth deliverable. Computed rather than stored for open cases — a stored
 * elapsed time is wrong the moment it is written — and frozen onto the row when
 * the case closes so the register's history does not shift underneath it.
 *
 * Time spent in `awaitingComplainant` is subtracted. A case waiting on the
 * person who filed it is not a case we are late on, and counting it would
 * either overstate our own delay or push us to close live cases to protect a
 * number.
 */
function processingOf(complaint, now = new Date()) {
  const started = parseStamp(complaint.createdAt);
  if (!started) {
    return {ms: 0, label: '—', overdue: false, paused: false};
  }

  const closedAt = parseStamp(complaint.closedAt);
  const end = closedAt || now;

  let pausedMs = Number(complaint.slaPausedMs) || 0;
  const pausedSince = parseStamp(complaint.slaPausedSince);
  const paused = Boolean(pausedSince) && !closedAt;
  if (paused) pausedMs += end.getTime() - pausedSince.getTime();

  const ms = Math.max(0, end.getTime() - started.getTime() - pausedMs);
  const due = parseStamp(complaint.dueAt);

  return {
    ms,
    label: arabicDuration(ms),
    // Only an open case can be late. A closed one either met the commitment
    // or did not, and that is recorded on the row as `metSla`.
    overdue: Boolean(due) && !closedAt && !paused && now.getTime() > due.getTime(),
    paused,
  };
}

// --------------------------------------------------------------- validation

const trimmed = (raw, max) =>
  typeof raw === 'string' ? raw.trim().slice(0, max) : '';

/**
 * An email as this form needs to know it, and no stricter.
 *
 * Email is the *optional* channel here — the phone is what we answer on — so a
 * clever regex that refuses a valid unusual address would block a complaint
 * over a field the complainant did not have to give.
 */
const looksLikeEmail = (value) =>
  typeof value === 'string' && /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(value);

/** A Saudi national ID or iqama: ten digits. Optional throughout. */
const looksLikeNationalId = (value) => /^[12]\d{9}$/.test(value);

/**
 * The unguessable half of a case number.
 *
 * Four characters from an alphabet with no `I`, `O`, `0` or `1` in it, because
 * a complainant reads this number off a WhatsApp message and types it into a
 * form, and `MK-2026-000123-I0` is a support call waiting to happen.
 *
 * 32^4 is about a million.
 */
const CASE_TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CASE_TOKEN_LENGTH = 4;

const caseToken = () => Array.from(
  {length: CASE_TOKEN_LENGTH},
  () => CASE_TOKEN_ALPHABET[crypto.randomInt(0, CASE_TOKEN_ALPHABET.length)],
).join('');

/**
 * `MK-2026-000123-K4QM` — year, sequence, and four random characters.
 *
 * ## Why the sequence alone was not enough
 *
 * The case number is half of the credential. `openCase` authenticates every
 * read and every state change on a case — `trackComplaint`, `respondToComplaint`
 * , `appealComplaint`, `withdrawComplaint`, `attachComplaintEvidence` — on the
 * pair (case number, complainant phone) and nothing else, because a complaints
 * channel that demands an account is not a complaints channel.
 *
 * A pure sequence makes one half of that pair free: `MK-2026-000001` upwards,
 * and the register is small. The other half is not much harder, because this
 * platform publishes phone numbers — `users/{phone}` is keyed by one and reads
 * openly, and the sitemap lists thousands of contractors. So the pair reduced
 * to guessing which of a few thousand known numbers filed which of a few
 * hundred known case numbers, against a 200-a-day-per-address meter and a
 * rotating address. What that buys is somebody else's complaint — its subject
 * and its whole account of the dispute — and, worse, `withdrawComplaint`,
 * which closes it.
 *
 * The token restores the asymmetry. It is not a session and it is not meant to
 * be one; it is what makes the number of the case something the complainant
 * was told and nobody else can derive.
 *
 * ## Existing numbers keep working
 *
 * `findCase` looks a case up by document id, so every case registered before
 * this keeps resolving under the number its complainant was given. Nothing
 * migrates and nothing is reissued. Only new cases get a token.
 */
const formatCaseNumber = (year, seq) =>
  `MK-${year}-${String(seq).padStart(6, '0')}-${caseToken()}`;

module.exports = {
  COMPLAINTS_COLLECTION,
  COMPLAINT_COUNTERS,
  COMPLAINT_CATEGORIES,
  COMPLAINT_CATEGORY_LABELS,
  COMPLAINT_STATUSES,
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_ACTIONS,
  COMPLAINT_ACTION_LABELS,
  COMPLAINT_LIMITS,
  MIN_COMPLAINT_DETAILS,
  SLA_BUSINESS_DAYS,
  APPEAL_WINDOW_DAYS,
  OPEN_STATUSES,
  CLOSED_STATUSES,
  MAX_EVIDENCE_FILES,
  MAX_EVIDENCE_BYTES,
  EVIDENCE_TYPES,
  riyadhStamp,
  parseStamp,
  riyadhYear,
  addBusinessDays,
  arabicDuration,
  processingOf,
  formatCaseNumber,
  looksLikeNationalId,
  looksLikeEmail,
  trimmed,
  isWeekend,
  createComplaints,
};

/**
 * Builds the complaints handlers against the shared helpers in `index.js`.
 *
 * A factory rather than direct imports, because `db`, `pushToUser`,
 * `checkIpQuota` and the moderator list all live in `index.js` and reaching
 * back into it from here would make the two files circular. This way the
 * dependency runs one way and the module is testable on its own terms.
 */
function createComplaints(deps) {
  const {
    db, FieldValue, storage,
    normalizePhone, callerIp, checkIpQuota, pushToUser, sendText,
    moderatorPhones,
    onRequest, onDocumentCreated, onDocumentWritten,
    region, triggerRegion, cors, secrets,
  } = deps;

  /**
   * Normalises a phone to the `+966...` form the rest of this database stores,
   * or null.
   *
   * **It composes the dial code, which `normalizePhone` does not.** Every other
   * phone field in this product sits beside a country picker and is composed on
   * the client by `Country.composePhone`. The complaint form has no picker: it
   * asks a person for their number and they write `0512345678`, the way it is
   * written on every business card in the country. Passed straight through,
   * that becomes `+0512345678` — a number matching no account, that no
   * moderator can dial, and that the complainant could only look their own case
   * up with by repeating the same mistake.
   *
   * The Saudi local forms are composed here; anything else is left exactly as
   * typed for `normalizePhone` to judge, so a foreign number written with its
   * own dial code still works.
   */
  function complaintPhone(raw) {
    if (typeof raw !== 'string') return null;
    let digits = raw.replace(/\D/g, '');
    // `00` is the international prefix, dialled out of landline habit.
    if (digits.startsWith('00')) digits = digits.slice(2);

    // Deliberately narrow — nine digits beginning with 5 — so a foreign number
    // that also carries a trunk zero is not silently rewritten as Saudi.
    const local = digits.replace(/^0+/, '');
    if (!digits.startsWith('966') && /^5\d{8}$/.test(local)) {
      digits = `966${local}`;
    }

    const normalized = normalizePhone(digits);
    return normalized ? `+${normalized}` : null;
  }

  /**
   * Tells the complainant something, over the channel they gave us.
   *
   * Never awaited by anything that matters and never allowed to throw. A
   * gateway outage must not fail a registration: the register is the record,
   * this is the courtesy — and a complaint that was registered but whose
   * acknowledgement failed to send is infinitely better than the reverse.
   */
  async function notify(phone, message) {
    if (!sendText || !phone) return false;
    try {
      await sendText(phone, message);
      return true;
    } catch (err) {
      console.warn('complaint notify failed',
          {phone: maskPhone(phone), detail: err.message});
      return false;
    }
  }

  /// The public origin, read **lazily**.
  ///
  /// `deps.siteUrl` is a getter over a `defineString` param, and destructuring
  /// it alongside the rest of `deps` would invoke it at module load — which is
  /// deploy time, not runtime. The Firebase CLI says so out loud
  /// ("params.SITE_URL.value() invoked during function deployment"), and the
  /// consequence is a value frozen at the last deploy rather than one that
  /// follows the deployed configuration. Reached through `deps` here so it is
  /// resolved when a message is actually composed.
  const trackingUrl = () =>
    `${deps.siteUrl || 'https://mokawlon.com'}/complaints/track`;

  // ------------------------------------------------------------ registration

  /**
   * Registers a complaint and returns its case number.
   *
   * One transaction, both writes. Allocating the number and writing the row
   * separately would burn a number whenever the second write failed and — far
   * worse — two concurrent callers reading the same counter would be handed the
   * same number, which in a register keyed by case number means one complaint
   * silently overwriting another. Firestore serialises transactions on the
   * counter document, so the read-modify-write here is the lock.
   *
   * The document's **id is its case number**, which makes a lookup a single
   * point read and makes a duplicate structurally impossible rather than
   * merely unlikely.
   */
  async function registerComplaint(payload, now = new Date()) {
    const year = riyadhYear(now);
    const counterRef = db.collection(COMPLAINT_COUNTERS).doc(year);
    const stamp = riyadhStamp(now);
    const dueAt = riyadhStamp(addBusinessDays(now, SLA_BUSINESS_DAYS));

    return db.runTransaction(async (tx) => {
      const snap = await tx.get(counterRef);
      const seq = (snap.exists ? snap.data().seq || 0 : 0) + 1;
      const caseNumber = formatCaseNumber(year, seq);
      const ref = db.collection(COMPLAINTS_COLLECTION).doc(caseNumber);

      tx.set(counterRef, {seq, year, updatedAt: stamp}, {merge: true});
      tx.set(ref, {
        ...payload,
        caseNumber,
        // The registration date the regulation asks for, stamped by the server
        // at the moment of registration. Never client-supplied: a complainant
        // who could set this could backdate a case into an SLA we already
        // missed, or forward-date one out of it.
        createdAt: stamp,
        // The published commitment, made concrete per case at registration so
        // the queue and the complainant are reading the same deadline.
        dueAt,
        status: 'received',
        // The audit trail, opened here so that no complaint exists without a
        // first stage. Every later entry is appended by `onComplaintDecided`
        // or by the complainant's own actions; nothing ever rewrites one.
        timeline: [{
          status: 'received',
          action: 'none',
          actor: 'platform',
          at: stamp,
          note: 'تم قيد الشكوى في السجل وإصدار رقم القيد.',
          by: '',
        }],
        // SLA bookkeeping. `slaPausedMs` accumulates the time the case spent
        // waiting on the complainant rather than on us; see `processingOf`.
        slaPausedMs: 0,
        slaPausedSince: '',
        closedAt: '',
        processingMinutes: 0,
        processingLabel: '',
        metSla: null,
        lastAction: 'none',
        evidence: [],
        appealCount: 0,
        resolvedAt: '',
        resolvedBy: '',
        resolutionNote: '',
      });

      return {caseNumber, createdAt: stamp, dueAt};
    });
  }

  /**
   * Files a complaint. Open to anyone, signed in or not.
   *
   * Answers `{success, caseNumber, createdAt, dueAt}` — and answering with the
   * number is the point of the endpoint. The acknowledgement the complainant
   * keeps is generated at registration, not promised by email later.
   */
  const submitComplaint = onRequest(
    {region, cors, secrets},
    async (req, res) => {
      if (req.method !== 'POST') {
        return res.status(405).json({success: false, error: 'method_not_allowed'});
      }

      const body = req.body || {};

      const name = trimmed(body.name, COMPLAINT_LIMITS.name);
      if (name.length < 2) {
        return res.status(400).json({success: false, error: 'invalid_name'});
      }

      // The one field we insist on being reachable by. A complaint we cannot
      // answer is a complaint we cannot resolve, and "we tried to contact you"
      // is not something a register should ever have to say.
      const phone = complaintPhone(body.phone);
      if (!phone) {
        return res.status(400).json({success: false, error: 'invalid_phone'});
      }

      const email = trimmed(body.email, COMPLAINT_LIMITS.email);
      if (email && !looksLikeEmail(email)) {
        return res.status(400).json({success: false, error: 'invalid_email'});
      }

      // Optional, and it stays optional. Official complaint forms in the
      // Kingdom usually ask for it and it makes a case easier to act on, but
      // demanding a national ID from someone reporting a fraudulent listing
      // turns a complaints channel into an identity check.
      const nationalId = trimmed(body.nationalId, COMPLAINT_LIMITS.nationalId)
        .replace(/\D/g, '');
      if (nationalId && !looksLikeNationalId(nationalId)) {
        return res.status(400).json({success: false, error: 'invalid_national_id'});
      }

      const category = typeof body.category === 'string' ? body.category : '';
      if (!COMPLAINT_CATEGORIES.includes(category)) {
        return res.status(400).json({success: false, error: 'invalid_category'});
      }

      const subject = trimmed(body.subject, COMPLAINT_LIMITS.subject);
      if (subject.length < 5) {
        return res.status(400).json({success: false, error: 'invalid_subject'});
      }

      const details = trimmed(body.details, COMPLAINT_LIMITS.details);
      if (details.length < MIN_COMPLAINT_DETAILS) {
        return res.status(400).json({success: false, error: 'invalid_details'});
      }

      const againstPhone = body.againstPhone ?
        complaintPhone(body.againstPhone) : null;
      const reference = trimmed(body.reference, COMPLAINT_LIMITS.reference);
      const source = body.source === 'app' ? 'app' : 'web';

      const ip = callerIp(req);
      const quota = await checkIpQuota(ip, Date.now(), {
        collection: COMPLAINT_IP_COLLECTION,
        perDay: MAX_COMPLAINTS_PER_IP_PER_DAY,
        perHour: MAX_COMPLAINTS_PER_IP_PER_HOUR,
      });
      if (!quota.allowed) {
        return res.status(429).json({success: false, error: quota.error});
      }

      try {
        const registered = await registerComplaint({
          complainantName: name,
          complainantPhone: phone,
          complainantEmail: email,
          complainantNationalId: nationalId,
          category,
          subject,
          details,
          againstPhone: againstPhone || '',
          reference,
          source,
          // Triage only, never returned to any client. A register that cannot
          // tell one aggrieved person from one script has no way to defend
          // itself without also refusing the person.
          ip,
        });

        // The durable half of the receipt. The on-screen one is lost the
        // moment the tab closes, and a case number the complainant cannot
        // produce later is a case they cannot follow.
        await notify(phone,
          `تم قيد شكواك في منصة مقاولون.\n\n` +
          `رقم القيد: ${registered.caseNumber}\n` +
          `تاريخ القيد: ${registered.createdAt.slice(0, 16)}\n` +
          `الموعد المتوقع للإغلاق: ${registered.dueAt.slice(0, 10)}\n\n` +
          `لمتابعة شكواك استخدم رقم القيد ورقم جوالك على:\n${trackingUrl()}`);

        console.log('submitComplaint', {
          caseNumber: registered.caseNumber, category, source, phone,
        });
        return res.json({success: true, ...registered});
      } catch (err) {
        console.error('submitComplaint failed', {detail: err.message});
        return res.status(500).json({success: false, error: 'register_failed'});
      }
    },
  );

  // ---------------------------------------------------------------- lookup

  /**
   * Finds a case for a caller who has proved nothing but the pair.
   *
   * **The phone is the key, not the case number.** Case numbers are sequential
   * and therefore trivially enumerable — that is the price of a register a
   * human can read out loud — so knowing one must not be enough to open
   * somebody's complaint, which carries their name, their contact details and
   * their account of a dispute. Requiring the phone it was filed under turns
   * enumeration into a guess at a pair.
   *
   * Returns `null` for both "no such case" and "wrong phone", so that the two
   * are indistinguishable to the caller.
   */
  async function findCase(caseNumber, phone) {
    const snap = await db.collection(COMPLAINTS_COLLECTION)
      .doc(caseNumber).get();
    if (!snap.exists) return null;
    const data = snap.data();
    if (data.complainantPhone !== phone) return null;
    return {ref: snap.ref, data};
  }

  /**
   * The complainant's view of their own case.
   *
   * Note what is deliberately absent: their own contact details (they know
   * them), the reported party's number (not theirs), the triage `ip`, and the
   * `by` on each stage — the moderator's phone number. They are owed the
   * decision, the action and the date, not the identity of the person who
   * signed it.
   */
  function publicView(c, now = new Date()) {
    const processing = processingOf(c, now);
    return {
      caseNumber: c.caseNumber || '',
      createdAt: c.createdAt || '',
      dueAt: c.dueAt || '',
      closedAt: c.closedAt || '',
      status: c.status || 'received',
      statusLabel: COMPLAINT_STATUS_LABELS[c.status] || '',
      category: c.category || 'other',
      subject: c.subject || '',
      details: c.details || '',
      reference: c.reference || '',
      lastAction: c.lastAction || 'none',
      resolutionNote: c.resolutionNote || '',
      resolvedAt: c.resolvedAt || '',
      // **مدة معالجتها**, computed and rendered rather than left as two dates
      // for the reader to subtract.
      processingLabel: c.closedAt ? (c.processingLabel || processing.label)
        : processing.label,
      processingMinutes: c.closedAt ? (c.processingMinutes || 0)
        : Math.round(processing.ms / MINUTE_MS),
      overdue: processing.overdue,
      paused: processing.paused,
      metSla: c.metSla === undefined ? null : c.metSla,
      appealCount: c.appealCount || 0,
      canAppeal: canAppeal(c, now),
      canWithdraw: OPEN_STATUSES.includes(c.status),
      canRespond: OPEN_STATUSES.includes(c.status),
      evidence: Array.isArray(c.evidence) ?
        c.evidence.map((e) => ({name: e.name || '', at: e.at || ''})) : [],
      // **الإجراءات التي تمت بشأنها**, in order, each with its date.
      timeline: Array.isArray(c.timeline) ? c.timeline.map((t) => ({
        status: (t && t.status) || '',
        statusLabel: COMPLAINT_STATUS_LABELS[t && t.status] || '',
        action: (t && t.action) || 'none',
        actionLabel: COMPLAINT_ACTION_LABELS[t && t.action] || '',
        actor: (t && t.actor) || 'platform',
        at: (t && t.at) || '',
        note: (t && t.note) || '',
      })) : [],
    };
  }

  /** Whether a تظلم is still open to this complainant, per the published rule. */
  function canAppeal(c, now = new Date()) {
    if (!CLOSED_STATUSES.includes(c.status)) return false;
    if (c.status === 'withdrawn') return false;
    const closed = parseStamp(c.closedAt);
    if (!closed) return false;
    return now.getTime() - closed.getTime() <= APPEAL_WINDOW_DAYS * DAY_MS;
  }

  /** Meters a case action by address, and reads the pair out of the body. */
  async function openCase(req, res) {
    if (req.method !== 'POST') {
      res.status(405).json({success: false, error: 'method_not_allowed'});
      return null;
    }
    const body = req.body || {};
    const caseNumber = trimmed(body.caseNumber, 40).toUpperCase();
    const phone = complaintPhone(body.phone);
    if (!caseNumber || !phone) {
      res.status(400).json({success: false, error: 'invalid_request'});
      return null;
    }

    const quota = await checkIpQuota(callerIp(req), Date.now(), {
      collection: COMPLAINT_TRACK_IP_COLLECTION,
      perDay: MAX_TRACKS_PER_IP_PER_DAY,
      perHour: MAX_TRACKS_PER_IP_PER_HOUR,
    });
    if (!quota.allowed) {
      res.status(429).json({success: false, error: quota.error});
      return null;
    }

    const found = await findCase(caseNumber, phone);
    if (!found) {
      res.status(404).json({success: false, error: 'not_found'});
      return null;
    }
    return {...found, body, caseNumber, phone};
  }

  const trackComplaint = onRequest(
    {region, cors},
    async (req, res) => {
      try {
        const found = await openCase(req, res);
        if (!found) return;
        return res.json({success: true, complaint: publicView(found.data)});
      } catch (err) {
        console.error('trackComplaint failed', {detail: err.message});
        return res.status(500).json({success: false, error: 'lookup_failed'});
      }
    },
  );

  // -------------------------------------------------------- correspondence

  /**
   * The complainant answering us, on the case.
   *
   * Stage 2 of the published procedure commits us to asking for a clarification
   * when a complaint is incomplete. Without this endpoint that request has no
   * reply channel and the promise is decorative: the complainant would have to
   * telephone, and whatever they said would live in nobody's record.
   *
   * A reply also **restarts the SLA clock** — the time the case spent waiting
   * on them is banked into `slaPausedMs` and stops counting against us.
   */
  const respondToComplaint = onRequest(
    {region, cors, secrets},
    async (req, res) => {
      try {
        const found = await openCase(req, res);
        if (!found) return;

        const {ref, data} = found;
        const message = trimmed(found.body.message, COMPLAINT_LIMITS.message);
        if (message.length < 2) {
          return res.status(400).json({success: false, error: 'invalid_message'});
        }
        if (!OPEN_STATUSES.includes(data.status)) {
          return res.status(409).json({success: false, error: 'case_closed'});
        }

        const now = new Date();
        const stamp = riyadhStamp(now);
        const update = {
          timeline: FieldValue.arrayUnion({
            status: data.status === 'awaitingComplainant' ? 'inReview' : data.status,
            action: 'none',
            actor: 'complainant',
            at: stamp,
            note: message,
            by: '',
          }),
        };

        // Banking the pause, and only if the clock was actually paused.
        if (data.status === 'awaitingComplainant') {
          const since = parseStamp(data.slaPausedSince);
          update.status = 'inReview';
          update.slaPausedMs = (Number(data.slaPausedMs) || 0) +
            (since ? Math.max(0, now.getTime() - since.getTime()) : 0);
          update.slaPausedSince = '';
        }

        await ref.update(update);

        await Promise.all(moderatorPhones.map((p) => pushToUser(p, {
          title: `رد على الشكوى ${found.caseNumber}`,
          body: message.slice(0, 90),
          data: {
            type: 'complaintReply',
            targetType: 'complaint',
            targetId: found.caseNumber,
          },
        }).catch(() => 0)));

        console.log('respondToComplaint', {caseNumber: found.caseNumber});
        const fresh = (await ref.get()).data();
        return res.json({success: true, complaint: publicView(fresh)});
      } catch (err) {
        console.error('respondToComplaint failed', {detail: err.message});
        return res.status(500).json({success: false, error: 'update_failed'});
      }
    },
  );

  /**
   * A تظلم — asking us to look again at a case we closed.
   *
   * On the **original case number**, not as a new complaint that mentions the
   * old one. One grievance, one number, one history: a regulator reading this
   * register should be able to see that a case was closed, contested, and
   * closed again, without joining two rows together to find out.
   *
   * Bounded by the fifteen days the published procedure states, and refused on
   * a withdrawn case — a complainant who withdrew has nothing to appeal
   * against, and may simply file afresh.
   */
  const appealComplaint = onRequest(
    {region, cors, secrets},
    async (req, res) => {
      try {
        const found = await openCase(req, res);
        if (!found) return;

        const {ref, data} = found;
        const reason = trimmed(found.body.reason, COMPLAINT_LIMITS.message);
        if (reason.length < 10) {
          return res.status(400).json({success: false, error: 'invalid_reason'});
        }

        const now = new Date();
        if (!canAppeal(data, now)) {
          // One code for "still open", "withdrawn" and "too late": the page
          // already knows which, because `canAppeal` came back on the case it
          // is showing.
          return res.status(409).json({success: false, error: 'appeal_closed'});
        }

        const stamp = riyadhStamp(now);
        await ref.update({
          status: 'appealed',
          // A fresh clock: an appeal is new work, and inheriting the original
          // due date would mark it late the instant it was filed.
          dueAt: riyadhStamp(addBusinessDays(now, SLA_BUSINESS_DAYS)),
          closedAt: '',
          metSla: null,
          appealCount: (Number(data.appealCount) || 0) + 1,
          lastAction: 'none',
          timeline: FieldValue.arrayUnion({
            status: 'appealed',
            action: 'none',
            actor: 'complainant',
            at: stamp,
            note: `تظلم من نتيجة الشكوى: ${reason}`,
            by: '',
          }),
        });

        await Promise.all(moderatorPhones.map((p) => pushToUser(p, {
          title: `تظلم على الشكوى ${found.caseNumber}`,
          body: reason.slice(0, 90),
          data: {
            type: 'complaintAppeal',
            targetType: 'complaint',
            targetId: found.caseNumber,
          },
        }).catch(() => 0)));

        console.log('appealComplaint', {caseNumber: found.caseNumber});
        const fresh = (await ref.get()).data();
        return res.json({success: true, complaint: publicView(fresh)});
      } catch (err) {
        console.error('appealComplaint failed', {detail: err.message});
        return res.status(500).json({success: false, error: 'update_failed'});
      }
    },
  );

  /**
   * The complainant closing their own case.
   *
   * Someone who settled the matter privately should not have to leave a
   * grievance standing against a named person, and deleting the row is not an
   * option in a register. So withdrawal is a closure like any other: recorded,
   * dated, attributed to them, and visible.
   */
  const withdrawComplaint = onRequest(
    {region, cors, secrets},
    async (req, res) => {
      try {
        const found = await openCase(req, res);
        if (!found) return;

        const {ref, data} = found;
        if (!OPEN_STATUSES.includes(data.status)) {
          return res.status(409).json({success: false, error: 'case_closed'});
        }

        const reason = trimmed(found.body.reason, COMPLAINT_LIMITS.message);
        const now = new Date();
        const stamp = riyadhStamp(now);
        const processing = processingOf({...data, closedAt: stamp}, now);

        await ref.update({
          status: 'withdrawn',
          closedAt: stamp,
          processingMinutes: Math.round(processing.ms / MINUTE_MS),
          processingLabel: processing.label,
          // Not a service-level outcome either way: the case did not close on
          // our judgement, so scoring it for or against us would be noise in
          // the only number the register reports about itself.
          metSla: null,
          slaPausedSince: '',
          timeline: FieldValue.arrayUnion({
            status: 'withdrawn',
            action: 'none',
            actor: 'complainant',
            at: stamp,
            note: reason || 'سحب مقدم الشكوى شكواه.',
            by: '',
          }),
        });

        console.log('withdrawComplaint', {caseNumber: found.caseNumber});
        const fresh = (await ref.get()).data();
        return res.json({success: true, complaint: publicView(fresh)});
      } catch (err) {
        console.error('withdrawComplaint failed', {detail: err.message});
        return res.status(500).json({success: false, error: 'update_failed'});
      }
    },
  );

  // ------------------------------------------------------------- evidence

  /**
   * Attaching evidence to a registered case.
   *
   * Two-phase rather than part of the form, and the reason is the case number:
   * the file has to be stored *under* it, and it does not exist until the
   * complaint is registered. So the form registers first, then uploads — which
   * also means a complaint is never lost because an upload failed.
   *
   * The bytes come through this endpoint rather than straight to Cloud Storage
   * because the complainant may be signed out, and `storage.rules` has no way
   * to authorise an anonymous write to one specific prefix. A signed upload URL
   * would be the other route; it needs a service account with signing rights,
   * which is a deployment property that fails silently when it is missing. This
   * needs nothing but the function.
   *
   * Files land in `complaintEvidence/{caseNumber}/`, which no client can read:
   * this is a stranger's contract, receipt or ID photograph.
   */
  const attachComplaintEvidence = onRequest(
    {region, cors, memory: '512MiB'},
    async (req, res) => {
      try {
        const found = await openCase(req, res);
        if (!found) return;

        const {ref, data} = found;
        const files = Array.isArray(found.body.files) ? found.body.files : [];
        if (!files.length) {
          return res.status(400).json({success: false, error: 'no_files'});
        }

        const already = Array.isArray(data.evidence) ? data.evidence.length : 0;
        if (already + files.length > MAX_EVIDENCE_FILES) {
          return res.status(400).json({success: false, error: 'too_many_files'});
        }

        const bucket = storage.bucket();
        const stamp = riyadhStamp();
        const stored = [];

        for (const [i, file] of files.entries()) {
          const contentType = typeof file.contentType === 'string' ?
            file.contentType : '';
          if (!EVIDENCE_TYPES.includes(contentType)) {
            return res.status(400).json({success: false, error: 'bad_file_type'});
          }

          const base64 = typeof file.data === 'string' ? file.data : '';
          // Strip a data: URL prefix if the client sent one whole.
          const payload = base64.includes(',') ?
            base64.slice(base64.indexOf(',') + 1) : base64;
          const buffer = Buffer.from(payload, 'base64');
          if (!buffer.length || buffer.length > MAX_EVIDENCE_BYTES) {
            return res.status(400).json({success: false, error: 'file_too_large'});
          }

          // The stored name is ours, not theirs: a filename from an untrusted
          // client is a path-traversal question nobody needs to answer.
          const ext = contentType === 'application/pdf' ? 'pdf'
            : contentType === 'image/png' ? 'png'
              : contentType === 'image/webp' ? 'webp' : 'jpg';
          const path =
            `complaintEvidence/${found.caseNumber}/${already + i + 1}.${ext}`;

          await bucket.file(path).save(buffer, {
            contentType,
            resumable: false,
            metadata: {cacheControl: 'private, max-age=0'},
          });

          stored.push({
            path,
            name: trimmed(file.name, 120) || `مرفق ${already + i + 1}`,
            contentType,
            bytes: buffer.length,
            at: stamp,
          });
        }

        await ref.update({
          evidence: FieldValue.arrayUnion(...stored),
          timeline: FieldValue.arrayUnion({
            status: data.status,
            action: 'none',
            actor: 'complainant',
            at: stamp,
            note: stored.length === 1 ? 'أرفق مقدم الشكوى مستنداً.' :
              `أرفق مقدم الشكوى ${stored.length} مستندات.`,
            by: '',
          }),
        });

        console.log('attachComplaintEvidence', {
          caseNumber: found.caseNumber, files: stored.length,
        });
        return res.json({success: true, attached: stored.length});
      } catch (err) {
        console.error('attachComplaintEvidence failed', {detail: err.message});
        return res.status(500).json({success: false, error: 'upload_failed'});
      }
    },
  );

  // -------------------------------------------------------------- triggers

  /**
   * Rings the doorbell when a complaint is registered.
   *
   * The register is the durable record; this is only what stops it sitting
   * unread. It matters more here than for a content report, because the
   * published procedure commits us to a first response within one business day
   * — an SLA nobody meets by remembering to check a console.
   */
  const onComplaintCreated = onDocumentCreated(
    {document: 'complaints/{caseNumber}', region: triggerRegion},
    async (event) => {
      const snapshot = event.data;
      if (!snapshot) return;

      const c = snapshot.data() || {};
      const caseNumber = event.params.caseNumber;
      const category = c.category || 'other';
      const subject = typeof c.subject === 'string' ? c.subject.trim() : '';

      const results = await Promise.all(
        moderatorPhones.map((phone) => pushToUser(phone, {
          title: `شكوى جديدة ${caseNumber}`,
          body: subject ?
            `${COMPLAINT_CATEGORY_LABELS[category] || category} — ` +
            `${subject.slice(0, 80)}` :
            COMPLAINT_CATEGORY_LABELS[category] || category,
          data: {
            type: 'complaint',
            targetType: 'complaint',
            targetId: caseNumber,
            category,
          },
        }).catch((err) => {
          // One moderator's dead token must not stop the others being told.
          console.error('complaint push failed',
              {phone: maskPhone(phone), detail: err.message});
          return 0;
        })),
      );

      // Logged unconditionally, and this is the important half: if every
      // moderator has push disabled the complaint still leaves a trace with the
      // case number needed to find it. `delivered: 0` says the doorbell is
      // broken and the console is the only route left.
      console.log('onComplaintCreated', {
        caseNumber, category,
        delivered: results.reduce((sum, n) => sum + n, 0),
      });
    },
  );

  /**
   * Everything that happens *because* a moderator moved a case.
   *
   * `firestore.rules` lets a moderator write `status`, `resolvedBy`,
   * `resolvedAt`, `resolutionNote` and `lastAction`, and nothing else. This
   * function owns the consequences: the timeline stage, the SLA clock, the
   * processing duration, whether the commitment was met, and telling the
   * complainant. All of it is refused to every client, moderator included,
   * because an audit trail the audited party maintains is not evidence.
   *
   * Guarded on the status actually changing. Without that this function's own
   * append would re-trigger it forever, and it would file a stage every time a
   * moderator fixed a typo in a note — noise in the one record that has to stay
   * readable.
   */
  const onComplaintDecided = onDocumentWritten(
    {document: 'complaints/{caseNumber}', region: triggerRegion, secrets},
    async (event) => {
      const before = event.data && event.data.before;
      const after = event.data && event.data.after;
      if (!after || !after.exists) return;
      // A create arrives here too; `registerComplaint` already wrote the
      // `received` stage inside its transaction.
      if (!before || !before.exists) return;

      const prev = before.data() || {};
      const next = after.data() || {};
      const status = next.status || '';

      if (prev.status === status) return;
      if (!COMPLAINT_STATUSES.includes(status)) return;

      // The complainant's own actions — replying, appealing, withdrawing —
      // write their own stage inside the endpoint that performed them, and
      // must not be filed a second time here under the platform's name.
      const lastStage = Array.isArray(next.timeline) && next.timeline.length ?
        next.timeline[next.timeline.length - 1] : null;
      if (lastStage && lastStage.actor === 'complainant' &&
          lastStage.status === status) {
        return;
      }

      const caseNumber = event.params.caseNumber;
      const now = new Date();
      const stamp = riyadhStamp(now);
      const action = COMPLAINT_ACTIONS.includes(next.lastAction) ?
        next.lastAction : 'none';
      const note = trimmed(next.resolutionNote, COMPLAINT_LIMITS.note);

      const update = {
        timeline: FieldValue.arrayUnion({
          status,
          action,
          actor: 'platform',
          at: stamp,
          note,
          // Who signed the stage. Present in the register and stripped by
          // `publicView` before it reaches the complainant — they are owed the
          // decision and its date, not the moderator's phone number.
          by: next.resolvedBy || '',
        }),
      };

      // The clock stops while we are waiting on them, and starts again when
      // they answer (`respondToComplaint`) or when a moderator moves the case
      // on regardless.
      if (status === 'awaitingComplainant') {
        update.slaPausedSince = stamp;
      } else if (prev.status === 'awaitingComplainant') {
        const since = parseStamp(prev.slaPausedSince);
        update.slaPausedMs = (Number(prev.slaPausedMs) || 0) +
          (since ? Math.max(0, now.getTime() - since.getTime()) : 0);
        update.slaPausedSince = '';
      }

      // Closing freezes the duration onto the row. Computed live it would
      // shift every time the register was read, which is not what a record is.
      if (CLOSED_STATUSES.includes(status)) {
        const processing = processingOf({...next, ...update, closedAt: stamp}, now);
        const due = parseStamp(next.dueAt);
        update.closedAt = stamp;
        update.processingMinutes = Math.round(processing.ms / MINUTE_MS);
        update.processingLabel = processing.label;
        update.metSla = due ? now.getTime() <= due.getTime() : null;
        update.slaPausedSince = '';
      }

      try {
        await after.ref.update(update);
      } catch (err) {
        console.error('onComplaintDecided update failed',
          {caseNumber, detail: err.message});
        return;
      }

      // Stage 4 of the published procedure: "نبلغك بنتيجة الشكوى والإجراء
      // المتخذ على رقم الجوال المسجل". This is that sentence, kept.
      const phone = next.complainantPhone || '';
      const actionLine = action && action !== 'none' ?
        `\nالإجراء: ${COMPLAINT_ACTION_LABELS[action]}` : '';
      const noteLine = note ? `\n${note}` : '';

      if (status === 'awaitingComplainant') {
        await notify(phone,
          `شكواك ${caseNumber} بحاجة إلى إيضاح منك.${noteLine}\n\n` +
          `للرد على الطلب افتح:\n${trackingUrl()}`);
      } else if (CLOSED_STATUSES.includes(status)) {
        await notify(phone,
          `تم إغلاق شكواك ${caseNumber}.\n` +
          `النتيجة: ${COMPLAINT_STATUS_LABELS[status]}${actionLine}${noteLine}\n` +
          `مدة المعالجة: ${update.processingLabel}\n\n` +
          `للاطلاع على التفاصيل أو التظلم خلال ${APPEAL_WINDOW_DAYS} يوماً:\n` +
          `${trackingUrl()}`);
      } else {
        await notify(phone,
          `تحديث على شكواك ${caseNumber}.\n` +
          `الحالة: ${COMPLAINT_STATUS_LABELS[status]}${actionLine}${noteLine}\n\n` +
          `${trackingUrl()}`);
      }

      console.log('onComplaintDecided', {
        caseNumber,
        from: prev.status || '',
        to: status,
        action,
        by: next.resolvedBy || '',
      });
    },
  );

  return {
    submitComplaint,
    trackComplaint,
    respondToComplaint,
    appealComplaint,
    withdrawComplaint,
    attachComplaintEvidence,
    onComplaintCreated,
    onComplaintDecided,
    // Exported for the tests and for anything that needs to read the register
    // the way a complainant does.
    _internals: {registerComplaint, publicView, complaintPhone, findCase},
  };
}
