// منصة مقاولون — `users/{subject}/reviews/{rater|projectDate}` → `reviews`.
//
// ## Every one of them loads as `legacy`, and that is a finding
//
// `reviews` carries a composite foreign key — (engagement_id, rater_id,
// subject_id) into `engagement_parties` — which says "you may only review
// someone who hired you, FOR THAT JOB" without a single read at write time. It
// replaced two billed `get()`s per review.
//
// It has never had a row to protect. An engagement is the consequence of an
// approved application, no application has ever been approved, so there are no
// engagements to attach a review to. `CHECK (legacy OR engagement_id IS NOT
// NULL)` is what lets these load anyway: `legacy` is the schema's word for a
// review the ETL could not attach, and the [derived] note on the column says
// why it is marked rather than quietly kept — the badge it would otherwise
// carry, "this person really did hire them", would not be true of it.
//
// `trg_reviews_gate` reserves that word to the migration: "only the migration
// may write a legacy review", refused for every other caller. This loader is
// the reason that branch exists.
//
// ## The reply is a transition, not a field
//
// `reviews_reply` fires on `UPDATE OF reply` and never on INSERT, so a review
// inserted with its reply already in place skips the trigger silently. The
// trigger also stamps `replied_at` — and its ETL bypass returns before doing
// so, so the loader supplies it, which `CHECK ((reply IS NULL) = (replied_at IS
// NULL))` then enforces.
//
// ## What it does not write
//
// `rating_count`, `rating_sum`, `rating_avg`, `rating_score` and every row of
// `contractor_criteria_avg` belong to `trg_reviews_aggregate` and
// `trg_review_criteria_touch`. They recompute from scratch per subject on every
// write, so they are correct by the end of the load without the loader touching
// them — and verifier H compares them against a from-scratch recompute, which a
// number the loader set would make vacuous. A subject none of whose reviews load
// fires neither trigger and keeps what the contractors loader carried from the
// users document; H then refuses the commit naming it, as L2 does when only some
// load, since the count no longer matches the source.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';

export const id = 'reviews';
export const source = '*/reviews';
export const entities = ['reviews'];
export const targets = ['reviews', 'review_criteria_scores'];
// `engagements` so that the day an approval exists, this runs after the hire it
// would attach to rather than marking it legacy for want of ordering.
export const after = ['accounts', 'engagements'];
export const REASONS_HERE = ['review_orphan_rater', 'review_orphan_subject',
                             'self_review', 'review_bad_rate', 'review_collision'];
export const FLAGS_HERE = ['bad_date', 'written_time_assumed'];
// `reviews` carries `reviews_reply`, which fires on UPDATE OF reply only; keyed by table and trigger.
export const TRANSITIONS = { reviews: ['reviews_reply'] };

// `review_criterion`, and the enum is the tighter bound: the rules allow eight
// map keys and only these four are scoreable. Unknown keys are dropped the same
// way the Dart model drops them, so a criterion added in a later build cannot
// make this throw.
const CRITERIA = ['workmanship', 'punctuality', 'cleanliness', 'priceAccuracy'];

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'reviews');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const { rows: idRows } = await sql.query(
    "SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'accounts'");
  const accountOf = new Map(idRows.map((r) => [r.source_path, r.entity_id]));

  const counts = { reviews: 0, criteria: 0, replies: 0 };
  const keys = new Set();

  for (const d of docs) {
    const data = d.data ?? {};
    // The subject owns the subcollection, so the path names them; the rater is
    // in the document. `raterPhone` is the wire name this build writes and
    // `rateAdderPhone` is what migrated rows carry, exactly as the Dart model
    // reads both.
    const subjectPhone = d.path.split('/')[1];
    const subject = accountOf.get(`users/${subjectPhone}`);
    if (!subject) {
      await q.add(source, d.path, 'review_orphan_subject',
                  'the contractor this review is about did not load; see that account',
                  JSON.stringify(data));
      continue;
    }
    const raterPhone = String(data.raterPhone ?? data.rateAdderPhone ?? '').trim();
    const { rows: [r] } = raterPhone
      ? await sql.query('SELECT id FROM accounts WHERE phone = norm_phone($1)', [raterPhone])
      : { rows: [] };
    const rater = r?.id;
    if (!rater) {
      await q.add(source, d.path, 'review_orphan_rater',
                  'the author of this review did not load; see that account',
                  JSON.stringify(data));
      continue;
    }
    if (rater === subject) {
      await q.add(source, d.path, 'self_review',
                  'the author and the contractor are the same account',
                  JSON.stringify(data));
      continue;
    }

    // Half stars are real — the picker is `flutter_rating_bar` — so this is not
    // rounded, only bounded. Outside 1..5 the CHECK refuses it, and a refusal
    // inside this transaction would take every review with it.
    const rate = Number(data.rate);
    if (!Number.isFinite(rate) || rate < 1 || rate > 5) {
      await q.add(source, d.path, 'review_bad_rate',
                  `the rating is ${JSON.stringify(data.rate)}, and the column allows 1 to 5`,
                  JSON.stringify(data));
      continue;
    }

    // THE WHOLE PATH, not the document id. The id is `{rater}|{projectDate}`,
    // which is unique inside ONE contractor's subcollection and not across the
    // collection group: the same person reviewing two contractors for work on
    // the same date produces the same id twice. `reviews_legacy_key` is a
    // UNIQUE index, so that collision would abort the run.
    const legacyKey = d.path.slice(0, 200);
    if (keys.has(legacyKey)) {
      await q.add(source, d.path, 'review_collision',
                  'two source documents claim the same identity', JSON.stringify(data));
      continue;
    }
    keys.add(legacyKey);

    // A REVIEW WITH NO READABLE DATE takes the loader's stand-in, 1 January 2000, Riyadh, never the
    // column's `DEFAULT now()`, which `insertRow` let fill the null it drops (LB-5; rev, IX-1c). The load
    // is one transaction, so every such review shared the NEWEST instant: first on the contractor's list
    // (C3), and served as the day it was written. At the stand-in it sorts after every dated review, and
    // a screen prints no date for it (YOUR-STEPS, 11 October). The source's text stays in
    // `legacy_date_text`. Counted once per review, with its reply's below.
    const written = parseDate(data.date);
    if (data.date && !written) q.flag('bad_date');
    let assumed = !written;
    const row = await insertRow(sql, 'reviews', {
      subject_id: subject,
      rater_id: rater,
      // No engagement exists to attach to. The day one does, this is where it
      // is resolved from `projectDate` and `legacy` stops being true.
      legacy: true,
      rate,
      body: String(data.body ?? '').slice(0, 400),
      written_at: written ?? UNDATED_PHOTO_AT,
      legacy_date_text: data.date ? String(data.date).slice(0, 60) : null,
      legacy_key: legacyKey,
    }, 'id');

    // --- the reply, as the transition the trigger is written for ------------
    const reply = String(data.reply ?? '').trim().slice(0, 300);
    if (reply) {
      // `replied_at` is normally the trigger's, and its ETL bypass returns
      // before setting it. Falling back to the review's own date rather than
      // `now()`: a reply stamped today on a review from last year sorts wrong
      // and reads as new, and the CHECK refuses NULL beside a reply.
      const at = parseDate(data.replyDate);
      if (data.replyDate && !at) q.flag('bad_date');
      // Both apps write `replyDate` beside every reply they write; one without stands in the review's time.
      if (!at) assumed = true;
      await sql.query(
        'UPDATE reviews SET reply = $2, replied_at = coalesce($3::timestamptz, written_at) WHERE id = $1',
        [row.id, reply, at]);
      counts.replies++;
    }
    if (assumed) q.flag('written_time_assumed');

    // --- the criteria map becomes rows --------------------------------------
    const criteria = data.criteria && typeof data.criteria === 'object' ? data.criteria : {};
    for (const c of CRITERIA) {
      const score = Number(criteria[c]);
      if (!Number.isFinite(score) || score <= 0) continue;
      await sql.query(
        `INSERT INTO review_criteria_scores (review_id, criterion, score)
         VALUES ($1,$2::review_criterion,$3)`,
        [row.id, c, Math.min(Math.max(score, 1), 5)]);
      counts.criteria++;
    }

    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'reviews',$2,$3)`, [d.path, row.id, runId]);
    counts.reviews++;
  }

  log(`  ${Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ')}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  if (!docs.length) {
    log('  no review has ever been written, and that is the same zero as');
    log('  `engagements`: the review gate opens on an approved application.');
  }
  return { sourceRows: docs.length, loaded: counts.reviews,
           quarantined: q.total, flags: q.flags, rows: counts };
}
