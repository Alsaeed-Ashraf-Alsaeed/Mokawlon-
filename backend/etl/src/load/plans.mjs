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
// bypass all three; for the STRUCTURE it does not, because a loader that writes
// those rows itself is a second implementation of the product's rules that
// agrees with them until it does not. Same reason `engagements` presents
// approvals instead of writing engagements.
//
// THE ONE EXCEPTION IS THE STATUS WRITE, and it is a choice rather than a
// necessity — worth stating precisely, because "the door refuses us" and "the
// door would let us in and lie about how we got there" are different arguments
// and only the second is true (`mokawlon-2f`). Every party guard in
// `plan_stage_move` is `IF NOT app_is_etl() AND …`, so the door would accept an
// ETL status write and skip the matrix, the acceptance check and the
// finished-project refusal. What it would not produce is history:
// `trg_plan_stage_move` returns early for the ETL, so no `plan_stage_events`
// row is written either way. The reason to write the status directly is
// fidelity of the events table, not admissibility — see the synthesis note
// below and the site at the write itself.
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
// THAT ORDER THREADS BETWEEN THREE TRIGGERS, NOT ONE, and they watch three
// different column sets (`mokawlon-2f`, read off the catalogue):
//
//   plan_stages_structure  ALWAYS  (plan_id, ordinal, stage_key, title, amount, due_at)
//   plan_stage_move        origin  (status)
//   plan_totals            origin  (plan_id, amount, status)
//
// So an ETL status write fires neither the structure trigger nor the history
// writer, and only `plan_totals` recounts. The next person to add a column to
// the structure trigger's list breaks this load order silently — there is no
// error, the acceptance simply stops surviving step 3.
//
// AND THE SAME THREADING HAPPENS ON `project_plans` (`mokawlon-2f`):
//
//   project_plans_version  ALWAYS  (structure_version)   NOT etl-exempt
//   project_plans_touch    origin  (all)                 etl-exempt
//
// which is why step 2's direct `UPDATE project_plans SET
// accepted_by_contractor_at` is safe — it does not name `structure_version`.
// Name that column in any SET list, even to itself, and the version moves. The
// non-exempt trigger is the one that would bite, so the ETL gets no relief
// from it.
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
// never-accepted schedule finishing a job on a zero floor. Let it run. A schedule it finishes here takes
// the last payment's time, the latest `updated_at` among the paid milestones as written below, never the
// load's clock (0329, LB-6d); the loader only counts it, `completed_by_schedule`.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';

export const id = 'plans';
export const source = '*/plan';
export const entities = ['project_plans'];
export const targets = ['project_plans', 'plan_stages', 'plan_stage_photos', 'plan_stage_events'];
// `engagements` as well as `requests`: a plan is opened against a live hire, and
// `plan_open` refuses without one.
export const after = ['requests', 'engagements'];
export const REASONS_HERE = ['plan_orphan', 'plan_no_hire', 'plan_no_stages',
                             'plan_overflow', 'plan_amount_unreadable',
                             'plan_duplicate_stage'];
export const FLAGS_HERE = ['bad_date', 'completed_by_schedule', 'partial_document', 'plan_time_assumed',
                           'stage_key_deduped'];
// `plan_stages` carries `plan_stage_move`, which fires on UPDATE OF status only; keyed by table and
// trigger. See `src/transitions.mjs`.
export const TRANSITIONS = { plan_stages: ['plan_stage_move'] };

const MAX_STAGES = 30, MAX_PHOTOS = 6;
const STAGE_STATUS = ['pending', 'inProgress', 'submitted', 'approved', 'paid'];

/** Whether two milestones say the same thing in every field that matters.
 *
 * TAKES SHAPED ENTRIES, NEVER RAW SOURCE ONES. Comparing the raw values answers
 * a neighbouring question, and every disagreement is one-sided toward inventing
 * a milestone — the failure this check exists to stop. Normalisation collapses
 * whole families of raw spellings into one loaded milestone, and each of these
 * pairs loads identically while comparing unequal on the raw form:
 *
 *   title  ''            vs '   '                  both become 'مرحلة'
 *   title  'X'           vs ' X '                  both trim to 'X'
 *   amount 150000000     vs 200000000              both clamp to the ceiling
 *   amount -5            vs -3                     both clamp to 0
 *   dueAt  '2026-01-01 00:00:00' vs the T form     one instant, then one date
 *   dueAt  an epoch number       vs its string     `parseDate` takes both
 *
 * The date row is the reachable one: two entries written by different app
 * builds is exactly where it bites. (`mokawlon-3a` enumerated these;
 * `mokawlon-2f` found the class.) */
const sameMilestone = (a, b) =>
  a.title === b.title && a.amount === b.amount && a.dueAt === b.dueAt;

/** Whether ANY two milestones in one key's group are the same.
 *
 * Pairwise, not "the whole group matches the first". `every` required the
 * entire group identical, so a key appearing as A, A, B failed it, the document
 * was not parked, and suffixing kept the duplicated A as `s1` and `s1-2` — the
 * invented milestone, with the genuinely distinct B providing the cover. Refuse
 * the ambiguity, load the rest, which is the scoping this was supposed to be.
 * (`mokawlon-3a`.) */
const hasTwin = (g) => g.some((x, i) => g.slice(i + 1).some((y) => sameMilestone(x, y)));

/** `dueAt` as a date Postgres will take, or null: `parseDate`'s day, inside the range it reads (LB-6c R1).
 *  Exported for `load-values.test.mjs`, which holds it to the column's type. */
export function dateOnly(raw) {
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

    // AN AMOUNT THAT IS NOT A NUMBER IS NOT A ZERO, and the coercion below
    // cannot tell the difference — which is why this is decided here, before
    // anything is written. `plan_recount` sums these into what a contractor is
    // owed and into the floor a schedule may finish a job on, so a milestone
    // that quietly became 0 understates a debt and lowers that floor. The
    // schema's own attitude to an amount in doubt is to refuse: "a milestone
    // that has been started keeps the amount, title and date it was started
    // with". So the document is parked with its `source_json` intact and a
    // person decides, rather than loading a number nobody wrote.
    //
    // BEFORE `plan_open`, deliberately: bailing after it would leave a
    // `project_plans` header with no milestones and no identity-map row behind
    // in the same transaction.
    //
    // This was a `price_is_words` flag, which was wrong twice over
    // (`mokawlon-3a`). That flag is `ads.mjs`'s, and its vocabulary entry
    // describes the advert outcome — price NULL, the words kept in
    // `price_text`, unpriced adverts sorted last — ending "Nothing to fix."
    // None of that is true here: there is no `price_text`, nothing is sorted,
    // and the row loaded as zero. An operator reading the report would have
    // been told there was nothing to look at, about money.
    const unreadable = raw.filter((st) => st.amount !== undefined && st.amount !== null
                                          && !Number.isFinite(Number(st.amount)));
    if (unreadable.length) {
      await q.add(source, d.path, 'plan_amount_unreadable',
                  `${unreadable.length} milestone amount(s) are not numbers`,
                  JSON.stringify(data));
      continue;
    }

    // A COLLIDING KEY IS TWO DIFFERENT FACTS, and which one it is decides the
    // money in opposite directions (`mokawlon-2f`). The [doc] note on
    // `stage_key` records that the id was derived from list position in an old
    // build, so a collision can mean either:
    //
    //   two real milestones that happen to share an id — dropping one loses
    //     work the contractor did, and suffixing is right
    //   one milestone written twice — suffixing INVENTS a milestone, and
    //     `plan_totals` sums its amount, overstating the debt and RAISING the
    //     floor a schedule may finish a job on
    //
    // Mirror image of the unreadable amount, which understated a debt and
    // lowered that floor. Both silent, both in the same two quantities.
    //
    // The source can tell them apart in every case but one: entries that differ
    // in title, amount or date are plainly two milestones, and are suffixed
    // below. Entries IDENTICAL in all three are the case where no default is
    // safe — dropping loses real work if they were distinct, keeping invents it
    // if they were not, and the fact that decides it is not in the document. So
    // only that case is refused, rather than every collision.
    //
    // SHAPED ONCE, and read by both the twin test and the payload below, so the
    // two cannot answer different questions about the same pair. Amounts are
    // finite by now — an unreadable one parked the document above — and a
    // MISSING amount is a different thing that is legitimately 0, since the
    // column defaults to it and a milestone with no price is a real entry.
    const shaped = raw.map((st) => ({
      key: String(st.id ?? '').trim(),
      title: String(st.title ?? '').trim().slice(0, 120) || 'مرحلة',
      // Coerced here, not in SQL: `(e->>'amount')::numeric` RAISES on a value
      // that is not a number, and a raise inside this transaction takes every
      // plan with it.
      amount: Number.isFinite(Number(st.amount))
        ? Math.min(Math.max(Number(st.amount), 0), 100000000) : 0,
      dueAt: dateOnly(st.dueAt),
      status: st.status, note: st.note, updatedAt: st.updatedAt, photos: st.photos,
    }));
    const byKey = new Map();
    for (const st of shaped) {
      // AN ENTRY WITH NO ID IS NOT TWIN-TESTED, deliberately. It gets a
      // positional key below which cannot collide — and a source with no ids is
      // the old build whose keys came from list position, where two entries
      // really were two milestones. So two id-less entries identical in every
      // field load as two, unflagged. A decision, not an oversight, and the one
      // class the paragraph above does not cover. (`mokawlon-2f`.)
      if (!st.key) continue;
      if (!byKey.has(st.key)) byKey.set(st.key, []);
      byKey.get(st.key).push(st);
    }
    const twins = [...byKey.entries()].filter(([, g]) => g.length > 1 && hasTwin(g));
    if (twins.length) {
      await q.add(source, d.path, 'plan_duplicate_stage',
                  `${twins.length} milestone key(s) repeat with identical title, `
                  + 'amount and date', JSON.stringify(data));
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

    // WHEN THE SCHEDULE WAS DRAWN UP: the document's `createdAt`, which both apps write
    // (`project_plan_model.dart`, `PlanBoard.tsx`) and this loader never read, so every schedule
    // took `plan_open`'s `DEFAULT now()`. With none readable, the stand-in, 1 January 2000, Riyadh,
    // flagged `plan_time_assumed` (LB-6c). E1 serves it to both parties. Outside every trigger's
    // column list, so it moves nothing.
    const drawnUp = parseDate(data.createdAt);
    if (drawnUp === null) q.flag('plan_time_assumed');
    await sql.query('UPDATE project_plans SET created_at = $2 WHERE request_id = $1',
                    [plan, drawnUp ?? UNDATED_PHOTO_AT]);

    // --- the milestones, through the door ----------------------------------
    // `stage_key` is UNIQUE per plan and the source id is not: the [doc] note on
    // the column records that it was derived from list position once, "which is
    // how two stages came to share one". A collision here would violate the
    // unique index and abort the whole run, so the duplicate is made unique and
    // said out loud rather than dropped — the milestone carries money.
    const seen = new Set();
    const payload = shaped.map((st, i) => {
      let key = st.key || `stage-${i + 1}`;
      if (seen.has(key)) {
        // MILESTONES THAT DIFFER AS LOADED, by now — a key whose group held any
        // identical pair parked the document above, mixed groups included. So
        // suffixing preserves both rather than inventing one. The exception is
        // the id-less class named at the twin test, which never arrives here
        // with a colliding key at all.
        q.flag('stage_key_deduped');
        let n = 2;
        while (seen.has(`${key}-${n}`)) n++;
        key = `${key}-${n}`;
      }
      seen.add(key);
      return { id: key.slice(0, 60), title: st.title, amount: st.amount, dueAt: st.dueAt };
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
      //
      // ALWAYS corrected: with no readable `acceptedAt` the stamp stayed, the load's clock, and the
      // contractor accepted on the day of the migration. Now the stand-in, flagged
      // `plan_time_assumed` (LB-6c). Every door decides only on WHETHER a schedule is accepted
      // (`plan_stage_move`, `plan_recount`), never when, so what a door allows is the same either
      // way. E1 serves the time, and E3 hands it back to a contractor who accepts again, since
      // `plan_accept` keeps an acceptance already made. An unreadable one was flagged `bad_date`,
      // whose text puts the raw value in a `legacy_*_text` column beside it, and a schedule has
      // none; `plan_time_assumed` counts it.
      const at = parseDate(data.acceptedAt);
      if (at === null) q.flag('plan_time_assumed');
      await sql.query(
        'UPDATE project_plans SET accepted_by_contractor_at = $2 WHERE request_id = $1',
        [plan, at ?? UNDATED_PHOTO_AT]);
    }

    // --- THEN the statuses, and the opening history row ---------------------
    const { rows: stageRows } = await sql.query(
      'SELECT id, stage_key FROM plan_stages WHERE plan_id = $1', [plan]);
    const stageOf = new Map(stageRows.map((r) => [r.stage_key, r.id]));

    for (let i = 0; i < payload.length; i++) {
      const src = shaped[i];
      const stageId = stageOf.get(payload[i].id);
      if (!stageId) continue;
      const asked = String(src.status ?? '');
      const status = STAGE_STATUS.includes(asked) ? asked : 'pending';
      const note = String(src.note ?? '').trim().slice(0, 280);
      const movedAt = parseDate(src.updatedAt);
      if (src.updatedAt && !movedAt) q.flag('bad_date');
      // WHEN THE MILESTONE LAST CHANGED, and with no readable `updatedAt` the stand-in, never the
      // load's clock, which the insert's `now()` left on every milestone without one (LB-6c). Every
      // milestone, a pending one included: it never moved, and the document keeps no time for it.
      // Only a milestone that had moved is counted, `plan_time_assumed`, since only there does the
      // stand-in take the place of a move somebody made. E1 serves it to both parties.
      const changedAt = movedAt ?? UNDATED_PHOTO_AT;
      if (status !== 'pending' && movedAt === null) q.flag('plan_time_assumed');
      const legacyText = src.updatedAt ? String(src.updatedAt).slice(0, 60) : null;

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
                  updated_at = $4, legacy_updated_text = $5
            WHERE id = $1`,
          [stageId, status, note, changedAt, legacyText]);
      } else {
        // The time alone, so neither `plan_stage_move` nor `plan_totals` fires for a milestone the
        // document never moved: neither watches `updated_at`.
        await sql.query(
          'UPDATE plan_stages SET updated_at = $2, legacy_updated_text = $3 WHERE id = $1',
          [stageId, changedAt, legacyText]);
      }
      if (status !== 'pending') {
        await sql.query(
          `INSERT INTO plan_stage_events (stage_id, ordinal, from_status, to_status, at)
           VALUES ($1, 1, NULL, $2::stage_status, $3)`,
          [stageId, status, changedAt]);
      }

      // A PHOTOGRAPH HAS NO TIME IN THE DOCUMENT, only a place in its milestone's list, which
      // `ordinal` keeps. So the stand-in, never the column's `DEFAULT now()`, which dated every one
      // the day of the migration. Nothing reads it. Not counted: no photograph carries one (LB-6c).
      const photos = Array.isArray(src.photos)
        ? src.photos.filter((u) => typeof u === 'string' && u.startsWith('https://')) : [];
      let n = 0;
      for (const url of photos.slice(0, MAX_PHOTOS)) {
        await sql.query(
          'INSERT INTO plan_stage_photos (stage_id, ordinal, url, added_at) VALUES ($1,$2,$3,$4)',
          [stageId, ++n, url.slice(0, 800), UNDATED_PHOTO_AT]);
        counts.photos++;
      }
      if (photos.length > MAX_PHOTOS) {
        await q.addPart(source, `${d.path}#stages[${i}].photos[${MAX_PHOTOS + 1}..]`,
                        'plan_overflow', `more than ${MAX_PHOTOS} photographs on one milestone`,
                        JSON.stringify(src.photos), 'partial_document');
      }
    }

    // A SCHEDULE THAT FINISHES ITS PROJECT. The status writes above ran `plan_recount`, and the one that left
    // no milestone unpaid on a schedule meeting its rule finished it: the schedule, the hire, the request,
    // which moves from `inProgress` to `completed` where its document left it in progress, and the
    // contractor's completed job, each at the latest payment time that reads, else the stand-in (0329, LB-6d).
    // This backend finishes a schedule so live, at its last payment, without asking the customer. Firebase left
    // it to the customer's button, and only the app's newer builds did it at the last payment
    // (`_maybeRecordCompletedJob`); left in progress here, one already accepted could be finished from neither
    // client. So the load lets it; L3 expects it of this case alone. The session's decision, the owner's to
    // overturn (YOUR-STEPS, 12 October). Counted once per schedule.
    const { rows: [fin] } = await sql.query(
      'SELECT completed_at IS NOT NULL AS done FROM project_plans WHERE request_id = $1', [plan]);
    if (fin.done) q.flag('completed_by_schedule');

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
