// منصة مقاولون — the payment schedule, and the history the document never kept.
//
// `askedServices/{date}/plan/agreement` is a subcollection holding exactly one
// document: a 1:1 wearing a collection, because Firestore had no other way to
// put a differently-permitted document beside a request. It becomes
// `project_plans` (the header), `plan_stages` (the milestones), and
// `plan_stage_events` — a table with no source at all, because the document
// kept only where each milestone LANDED and never how it got there.
//
// ## Everything here goes through a door
//
// `plan_stages` has `REVOKE INSERT, UPDATE, DELETE ... FROM mokawlon_app`: every
// write to the money table is `plan_open`, `plan_save_structure` or
// `plan_stage_move`, all `SECURITY DEFINER`. The ETL runs as the owner and could
// bypass all three; it does not, because a loader that writes the rows itself is
// a second implementation of the product's rules that agrees with them until it
// does not. Same reason `engagements` presents approvals instead of writing
// engagements.
//
// ## THE ORDER IS LOAD-BEARING, and it is not the obvious one
//
//   1. every milestone in, through `plan_save_structure`
//   2. THEN the acceptance
//   3. THEN the statuses
//
// `trg_plan_stages_structure` is `ENABLE ALWAYS` on INSERT/DELETE/UPDATE OF
// (plan_id, stage_key, ordinal, title, amount, due_at) and nulls
// `accepted_by_contractor_at` for the whole plan on any of them, with no
// `app_is_etl` exemption. So an acceptance stamped before the milestones are in
// is silently wiped. `status` and `note` are outside that column list, which is
// exactly why step 3 can follow step 2 without undoing it.
//
// ## The history is synthesised, not replayed
//
// `src/transitions.mjs` said to move each milestone through the matrix "so
// `plan_stage_events` records how it got there". That is not what happens:
// `trg_plan_stage_move` opens with `IF app_is_etl() THEN RETURN NEW`, which
// returns BEFORE the `INSERT INTO plan_stage_events` at the end of it — so an
// ETL move writes no history at all. Measured rather than read: the db suite's
// own ETL-role test sets every stage `paid` through this path and asserts
// nothing about events, while every test that DOES assert an event row drives
// `moveAs(<a party>, ...)`.
//
// `0060_plans.sql` says the true thing at the table itself — "the ETL
// synthesises one row per non-pending stage so the history starts somewhere
// rather than empty" — and `from_status` is nullable with the comment "NULL for
// a synthesised opening row". That is what this does: one opening row per
// milestone that is not `pending`, `from_status` NULL, so a reader can tell a
// migrated starting point from a move somebody actually made.
//
// ## What it does not write
//
// `total_amount`, `paid_amount` and `completed_at` are `plan_recount`'s, fired
// by `plan_totals` on every stage write. A loader that set them would be a
// number the trigger is no longer tested on — and `plan_recount` carries the
// completion rule, including the `floor_ > 0` guard that stops an unpriced,
// never-accepted schedule finishing a job on a zero floor. Let it run.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';

export const id = 'plans';
export const source = '*/plan';
export const entities = ['project_plans'];
export const targets = ['project_plans', 'plan_stages', 'plan_stage_photos', 'plan_stage_events'];
// `engagements` as well as `requests`: a plan is opened against a live hire, and
// `plan_open` refuses without one.
export const after = ['requests', 'engagements'];
export const REASONS_HERE = ['plan_orphan', 'plan_no_hire', 'plan_no_stages', 'plan_overflow'];
// `plan_stages` carries `plan_stage_move`, which fires on UPDATE OF status only.
// See `src/transitions.mjs`.
export const TRANSITIONS = ['plan_stages'];

const MAX_STAGES = 30, MAX_PHOTOS = 6;
const STAGE_STATUS = ['pending', 'inProgress', 'submitted', 'approved', 'paid'];

/** `dueAt` as a date Postgres will take, or null. */
function dateOnly(raw) {
  const iso = parseDate(raw);
  return iso ? iso.slice(0, 10) : null;
}

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'project_plans');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const { rows: reqRows } = await sql.query(
    "SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'requests'");
  const requestOf = new Map(reqRows.map((r) => [r.source_path, r.entity_id]));

  const counts = { plans: 0, stages: 0, opened: 0, photos: 0 };

  for (const d of docs) {
    const data = d.data ?? {};
    // `users/{customer}/askedServices/{date}/plan/agreement` — the request's own
    // path is this one with the last two segments removed, which is what
    // `migration_id_map` holds for it.
    const requestPath = d.path.replace(/\/plan\/[^/]+$/, '');
    const request = requestOf.get(requestPath);
    if (!request) {
      await q.add(source, d.path, 'plan_orphan',
                  'its request did not load; see that request', JSON.stringify(data));
      continue;
    }

    const raw = Array.isArray(data.stages)
      ? data.stages.filter((s) => s && typeof s === 'object') : [];
    if (!raw.length) {
      await q.add(source, d.path, 'plan_no_stages',
                  'the agreement document carries no milestones', JSON.stringify(data));
      continue;
    }
    if (raw.length > MAX_STAGES) {
      await q.add(source, d.path, 'plan_overflow',
                  `${raw.length} milestones, and the column allows ${MAX_STAGES}`,
                  JSON.stringify(data));
      continue;
    }

    // `plan_open` refuses a request with no live engagement, or one not
    // `inProgress` — and that arm carries no `app_is_etl` exemption, so the ETL
    // is refused too. Asked here as a SELECT rather than caught as an exception:
    // the whole loader is one transaction, so a raise would abort every plan
    // loaded before this one, and a quarantine row is the point. If `plan_open`
    // still refuses after this passes, the two disagree and the run SHOULD fail
    // loudly rather than paper over it.
    const { rows: [hire] } = await sql.query(
      `SELECT e.id FROM engagements e JOIN requests r ON r.id = e.request_id
        WHERE e.request_id = $1 AND e.cancelled_at IS NULL AND e.completed_at IS NULL
          AND r.status = 'inProgress' AND r.deleted_at IS NULL`, [request]);
    if (!hire) {
      await q.add(source, d.path, 'plan_no_hire',
                  'no live hire on an in-progress project stands behind this schedule',
                  JSON.stringify(data));
      continue;
    }

    await sql.query('SELECT plan_open($1)', [request]);
    // `project_plans.request_id` IS the primary key, so the plan and the request
    // are one id. Every `plan_*` function takes it as `p_plan`.
    const plan = request;
    counts.opened++;

    // --- the milestones, through the door ----------------------------------
    // `stage_key` is UNIQUE per plan and the source id is not: the [doc] note on
    // the column records that it was derived from list position once, "which is
    // how two stages came to share one". A collision here would violate the
    // unique index and abort the whole run, so the duplicate is made unique and
    // said out loud rather than dropped — the milestone carries money.
    const seen = new Set();
    const payload = raw.map((s, i) => {
      let key = String(s.id ?? '').trim() || `stage-${i + 1}`;
      if (seen.has(key)) {
        q.flag('stage_key_deduped');
        let n = 2;
        while (seen.has(`${key}-${n}`)) n++;
        key = `${key}-${n}`;
      }
      seen.add(key);
      const amount = Number(s.amount);
      if (s.amount !== undefined && s.amount !== null && !Number.isFinite(amount)) {
        q.flag('price_is_words');
      }
      return {
        id: key.slice(0, 60),
        title: String(s.title ?? '').trim().slice(0, 120) || 'مرحلة',
        // Coerced here, not in SQL: `(e->>'amount')::numeric` RAISES on a value
        // that is not a number, and a raise inside this transaction takes every
        // plan with it.
        amount: Number.isFinite(amount) ? Math.min(Math.max(amount, 0), 100000000) : 0,
        dueAt: dateOnly(s.dueAt),
      };
    });
    await sql.query('SELECT plan_save_structure($1, $2::jsonb)', [plan, JSON.stringify(payload)]);
    counts.stages += payload.length;

    // --- THEN the acceptance, because every insert above cleared it ---------
    if (data.acceptedByContractor === true) {
      // `plan_accept` names the draft it accepts, and every milestone insert
      // moved the version — so the number is read now rather than remembered.
      const { rows: [v] } = await sql.query(
        'SELECT structure_version FROM project_plans WHERE request_id = $1', [plan]);
      await sql.query('SELECT plan_accept($1, $2)', [plan, v.structure_version]);
      // The door stamps `now()`, which is the honest answer for a live
      // acceptance and the wrong one for a replayed history. `accepted_total`
      // stays as the door computed it; only the moment is corrected, and
      // `accepted_by_contractor_at` is outside the structure trigger's column
      // list so writing it clears nothing.
      const at = parseDate(data.acceptedAt);
      if (at) {
        await sql.query(
          'UPDATE project_plans SET accepted_by_contractor_at = $2 WHERE request_id = $1',
          [plan, at]);
      } else if (data.acceptedAt) q.flag('bad_date');
    }

    // --- THEN the statuses, and the opening history row ---------------------
    const { rows: stageRows } = await sql.query(
      'SELECT id, stage_key FROM plan_stages WHERE plan_id = $1', [plan]);
    const stageOf = new Map(stageRows.map((r) => [r.stage_key, r.id]));

    for (let i = 0; i < payload.length; i++) {
      const src = raw[i];
      const stageId = stageOf.get(payload[i].id);
      if (!stageId) continue;
      const asked = String(src.status ?? '');
      const status = STAGE_STATUS.includes(asked) ? asked : 'pending';
      const note = String(src.note ?? '').trim().slice(0, 280);
      const movedAt = parseDate(src.updatedAt);
      if (src.updatedAt && !movedAt) q.flag('bad_date');

      if (status !== 'pending' || note) {
        // Written directly. `plan_stage_move` is the product's door and it
        // enforces the matrix; this is not a move, it is the state the document
        // already recorded, and replaying five moves to reach `paid` would
        // invent four transitions nobody made. `trg_plan_stage_move` returns
        // early for the ETL, so the supplied `updated_at` survives — which is
        // what `legacy_updated_text` beside it exists to corroborate.
        await sql.query(
          `UPDATE plan_stages
              SET status = $2::stage_status, note = $3,
                  updated_at = coalesce($4::timestamptz, updated_at),
                  legacy_updated_text = $5
            WHERE id = $1`,
          [stageId, status, note, movedAt,
           src.updatedAt ? String(src.updatedAt).slice(0, 60) : null]);
      }
      if (status !== 'pending') {
        await sql.query(
          `INSERT INTO plan_stage_events (stage_id, ordinal, from_status, to_status, at)
           VALUES ($1, 1, NULL, $2::stage_status, coalesce($3::timestamptz, now()))`,
          [stageId, status, movedAt]);
      }

      const photos = Array.isArray(src.photos)
        ? src.photos.filter((u) => typeof u === 'string' && u.startsWith('https://')) : [];
      let n = 0;
      for (const url of photos.slice(0, MAX_PHOTOS)) {
        await sql.query(
          'INSERT INTO plan_stage_photos (stage_id, ordinal, url) VALUES ($1,$2,$3)',
          [stageId, ++n, url.slice(0, 800)]);
        counts.photos++;
      }
      if (photos.length > MAX_PHOTOS) {
        await q.addPart(source, `${d.path}#stages[${i}].photos[${MAX_PHOTOS + 1}..]`,
                        'plan_overflow', `more than ${MAX_PHOTOS} photographs on one milestone`,
                        JSON.stringify(src.photos), 'partial_document');
      }
    }

    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'project_plans',$2,$3)`, [d.path, plan, runId]);
    counts.plans++;
  }

  log(`  ${Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ')}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  if (!docs.length) {
    log('  no payment schedule has ever been opened, which follows from the same');
    log('  zero as `engagements`: a plan belongs to a hire, and no application');
    log('  has ever been approved.');
  }
  return { sourceRows: docs.length, loaded: counts.plans,
           quarantined: q.total, flags: q.flags, rows: counts };
}
