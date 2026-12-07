// منصة مقاولون — the background worker: the sweeps nothing else runs (plan §6, "C" rows).
//
//   DATABASE_URL=<the WORKER url> node backend/api/src/worker.ts
//
// What it replaces, and why each matters:
//   * property_licence_sweep   — Firebase's hourly `retireExpiredListings`: a property whose ad
//                                licence lapsed leaves the board, and its owner is told (0226).
//   * retire_expired_ads,
//     retire_expired_listings  — an advert past its end leaves the board. The views already
//                                hide it; the sweep keeps the partial indexes small, which is
//                                what keeps the boards fast (etl/src/sweep.mjs, measured).
//   * ended_runs_tell_owners   — an approved property, listing or sponsored ad whose run ended in the last
//                                seven days tells its owner, once per run (owner, 10 Nov: every action
//                                notifies; 0394). The sweeps above switch an advert off and tell nobody, and a
//                                property has no run sweep at all, so this reads the run's end itself.
//   * rating_reminders_sweep   — a hire that ended, or a property or goods deal confirmed, three to ten
//                                days ago asks each person who may rate it and has not, once (owner,
//                                14 Nov 2026: «Remind people to rate … One push about 3 days later»; 0453).
//   * suspension_end_sweep     — a fixed-term suspension ends, the adverts come back, and the
//                                person is told (owner, 17 September; 0211).
//   * conversation_opened_sweep — a chat somebody opened and nobody has written in for ten
//                                minutes tells the other person once, «تواصل جديد», opening it
//                                (owner, 16 Nov 2026: «tell everyone about evevrything»; 0477).
//   * session_expire_due       — a sign-in past its ninety days is marked expired, so "live"
//                                keeps meaning live (0020).
//   * view_digest_sweep        — each person whose property, listing, announcement or project others
//                                viewed the day before is told once, between 09:00 and 21:00 Riyadh, how
//                                many viewed it (owner, 16 Nov 2026: «tell everyone about evevrything»; 0473).
//   * the eight privacy sweeps — sign-in records are kept ninety days past their end (owner, 7 Dec 2026, the policy's «٩٠ يومًا»; 0540, 0541, 0543):
//                                `otp_requests_prune`, `signup_tickets_prune`, `rate_limits_prune` and `content_views_prune` (who viewed what) DELETE the
//                                rows; `session_traces_clear`, `moderator_elevation_ips_clear`, `nafath_transaction_ips_clear` and `complaint_intake_ips_clear`
//                                keep the row and clear its address (a session's user agent with it). They notify nobody: a record leaving is not news to anyone.
//   * complaints_undecided_alert — an open complaint no unlinked moderator may decide is raised,
//                                once a day per case (0165); and
//     owner_alerts_sweep       — that, a complaint decided by a linked moderator because nobody
//                                else could, and a suspension or its end by a moderator with a
//                                live link to the person, become notices to the owner's accounts
//                                (`is_platform`), never to the moderator who acted (the owner,
//                                12 Nov: «Notify me in the app»; 0431). Until then the three
//                                events were written and nothing read them.
//   * reports_undecided_alert  — a pending report of which nobody may decide, because every live moderator is a
//                                party of it himself (a party never decides, 0519), is raised once a day per
//                                report, and owner_alerts_sweep tells the owner's accounts the same way.
//   * verifications_undecided_alert — a pending verification request whose applicant is the ONLY live moderator
//                                (nobody may decide it: a moderator never decides his own, 0524) is raised once a
//                                day per request, and owner_alerts_sweep tells the owner's accounts the same way.
//   * the uploads sweep (19a)  — a signature nobody finished, AND (19c) a picture somebody
//                                replaced: the OBJECTS first — both addresses of a public
//                                image, since 0233 — and then the row (0231, 0235). Not in
//                                SWEEPS, because it is not one statement: it needs the store,
//                                and does nothing at all without one.
//
// And the queue (18b): every `notification.created` event becomes a push to the recipient's
// devices, through `push_job` (0228), which applies the block, the ceiling and the device
// list inside the database — the worker holds no privilege on an inbox or a device.
//
// NOT run, on purpose: `owner_visibility_sweep` — YOUR-STEPS AW says it is not scheduled and
// does not know about contractor profiles.
//
// Every sweep answers to the worker role only (`app_is_system()`), so this refuses to start
// on any other login: the app role would be refused sweep by sweep, and the owner role would
// work — which is the wrong reason to work. Each sweep runs in batches of 200 until it
// answers 0 (every one takes what it handles out of its own predicate, so the loop ends), in
// its own transaction, and one sweep failing does not stop the others: it is reported and
// tried again next round.

import pg from 'pg';
import { pushSenderFromEnv, type PushSender, type PushTarget } from './push-sender.ts';
import type { ObjectStore } from './object-store.ts';
import { RUNGS, rungKey } from '../../core/src/me.ts';
import { cutText } from '../../core/src/text.ts';
import { assertStandardStrings } from '../../core/src/connection.ts';

/** A dead token's reason as the database keeps it: push_tokens.dead_reason's CHECK (0160), and push_token_bury's own
 *  `left(…, 60)`. Cut here first, between characters, so the door's code-point cut never splits one. Held to the
 *  column's CHECK by push-delivery.db.test.ts. */
export const DEAD_REASON_MAX = 60;

export interface Sweep { name: string; sql: string }

/** In this order: the one that notifies first, so a slow round still tells owners promptly. */
export const SWEEPS: readonly Sweep[] = [
  { name: 'property_licence_sweep', sql: 'SELECT property_licence_sweep(200) AS n' },
  // 0484: a broker's FAL reminded 30 and 7 days before its end, then lapsed and their live adverts hidden; and an ad
  // licence ending within 7 days reminded once.
  { name: 'fal_expiry_sweep', sql: 'SELECT fal_expiry_sweep(200) AS n' },
  { name: 'property_licence_remind_sweep', sql: 'SELECT property_licence_remind_sweep(200) AS n' },
  { name: 'retire_expired_ads', sql: 'SELECT count(*)::int AS n FROM retire_expired_ads(200)' },
  { name: 'retire_expired_listings', sql: 'SELECT count(*)::int AS n FROM retire_expired_listings(200)' },
  { name: 'ended_runs_tell_owners', sql: 'SELECT ended_runs_tell_owners(200) AS n' },
  { name: 'rating_reminders_sweep', sql: 'SELECT rating_reminders_sweep(200) AS n' },
  { name: 'suspension_end_sweep', sql: 'SELECT suspension_end_sweep(200) AS n' },
  // A chat opened and not written in for ten minutes tells the other person, once (0477).
  { name: 'conversation_opened_sweep', sql: 'SELECT conversation_opened_sweep(200) AS n' },
  { name: 'session_expire_due', sql: 'SELECT session_expire_due(500) AS n' },
  // A نفاذ number nobody came back to closes as expired, its sealed identity erased, and the person is told (0483).
  { name: 'nafath_mfa_expire_sweep', sql: 'SELECT nafath_mfa_expire_sweep(200) AS n' },
  // An upload nothing has held for a day is LET GO here (0296) — only marked; `sweepUploads`
  // removes its object in a later round, behind the guard `uploads_detached` keeps.
  { name: 'uploads_let_go', sql: 'SELECT uploads_let_go(200) AS n' },
  // Yesterday's views, told once per person between 09:00 and 21:00 Riyadh (0473); outside those hours it answers 0 at once.
  { name: 'view_digest_sweep', sql: 'SELECT view_digest_sweep(200) AS n' },
  // The privacy sweeps (0540, 0541, 0543): what a sign-in leaves behind, and the log of who viewed what, is deleted, or loses its address, ninety days after it ended. After everything that
  // notifies, so the first round on a database with years of history (up to 500,000 rows a round, 500 a statement) never holds a notice back; before the
  // alerts, which the test below pins last. Each answers 0 at once when nothing is due: one probe of an index built for it.
  { name: 'otp_requests_prune', sql: 'SELECT otp_requests_prune(500) AS n' },
  { name: 'signup_tickets_prune', sql: 'SELECT signup_tickets_prune(500) AS n' },
  { name: 'rate_limits_prune', sql: 'SELECT rate_limits_prune(500) AS n' },
  { name: 'session_traces_clear', sql: 'SELECT session_traces_clear(500) AS n' },
  { name: 'moderator_elevation_ips_clear', sql: 'SELECT moderator_elevation_ips_clear(500) AS n' },
  { name: 'nafath_transaction_ips_clear', sql: 'SELECT nafath_transaction_ips_clear(500) AS n' },
  { name: 'complaint_intake_ips_clear', sql: 'SELECT complaint_intake_ips_clear(500) AS n' },
  { name: 'content_views_prune', sql: 'SELECT content_views_prune(500) AS n' },
  // Last, because it reads every open complaint and must not hold up the sweeps above; and the owner's
  // alerts right after it, so a case it raises reaches the owner in the same round (0431).
  { name: 'complaints_undecided_alert', sql: 'SELECT complaints_undecided_alert() AS n' },
  // A pending report every live moderator is a party of: nobody may decide it (0519), raised once a day like the complaint above.
  { name: 'reports_undecided_alert', sql: 'SELECT reports_undecided_alert() AS n' },
  // A pending verification request whose applicant is the only live moderator: nobody may decide it (0524), raised once a day too.
  { name: 'verifications_undecided_alert', sql: 'SELECT verifications_undecided_alert() AS n' },
  { name: 'owner_alerts_sweep', sql: 'SELECT owner_alerts_sweep(200) AS n' },
];

interface Db { query(sql: string): Promise<{ rows: Record<string, unknown>[] }> }

export type Round = Record<string, number | { error: string }>;

/** One round: every sweep to exhaustion. Answers how many rows each handled, or its error. */
export async function runSweeps(db: Db, report: (line: string) => void = () => {}): Promise<Round> {
  const round: Round = {};
  for (const s of SWEEPS) {
    let total = 0;
    try {
      // A ceiling nobody should reach: 1,000 batches is 200,000 rows in one round.
      for (let batch = 0; batch < 1000; batch++) {
        const n = Number((await db.query(s.sql)).rows[0]?.n ?? 0);
        total += n;
        if (n === 0) break;
      }
      round[s.name] = total;
    } catch (err) {
      // The code and the sweep, never the message's values: a sweep's error is the database's,
      // and says nothing a log should not; the code is what an operator searches for.
      const why = errorClass(err);
      round[s.name] = { error: why };
      report(`worker: ${s.name} failed (${why}); it runs again next round`);
    }
  }
  return round;
}

/**
 * What kind of failure, never its values: the database's error code when it gave one, else
 * the error's class — a dropped connection has no code (pg: "Connection terminated
 * unexpectedly"), and "no code" alone was not enough to tell it from anything else (a0, 18a).
 */
export function errorClass(err: unknown): string {
  try {
    const e = err as { code?: unknown; name?: unknown; message?: unknown } | null;
    if (typeof e?.code === 'string') return e.code;
    if (typeof e?.message === 'string' && /connection terminated|ECONNRESET|ECONNREFUSED/i.test(e.message)) return 'connection';
    return typeof e?.name === 'string' ? e.name : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** What one delivery round did. Every claimed event ends in exactly one of these. */
export interface Delivered {
  claimed: number;
  /** Events whose push was sent (to at least one device). */
  sent: number;
  /** Too old to buzz anybody about: acknowledged, and the inbox keeps the notification. */
  stale: number;
  /** Beyond this recipient's pushes for this round: acknowledged, the notification stays. */
  coalesced: number;
  /** The database had nothing to send: read, blocked, no device, over the ceiling, gone. */
  nothing: number;
  /** Left for the next round (the gateway's weather), by pg code or sender reason. */
  retried: number;
  /** Dead tokens retired (uninstalled, replaced). */
  retired: number;
  /** The actor is at its sixty for the day: finished unsent, and the inbox keeps it. */
  overCeiling: number;
}

export interface DeliverOptions {
  /** How many events to claim in one round. */
  batch?: number;
  /** Older than this and the push is dropped, not sent: nobody wants yesterday's buzz. */
  maxAgeHours?: number;
  /** At most this many pushes to ONE recipient in one round: 450 lapsed licences are 450
   *  notifications by design, and must not be 450 buzzes (mokawlon-a0, 18a). */
  perRecipient?: number;
  /** Who has been pushed to so far, kept by the CALLER across several calls that make up one round — the push
   *  loop's passes and lanes share one, or the cap above would reset at every pass of a fast drain and a
   *  recipient with a burst would be buzzed three times per pass instead of three times in all. */
  pushedTo?: Map<string, number>;
}

/**
 * One delivery round. Claims `notification.created` AND `message.created` events BY KIND
 * (0228, 0273), asks the database for each one's message and devices — `push_job` for a
 * notification, `push_message_job` for a chat message, which writes no inbox row — sends, and
 * then acknowledges, so an event is finished only once it has been sent, dropped for a stated
 * reason, or left for the next round.
 */
export async function deliverPushes(
  db: Db, sender: PushSender | null, report: (line: string) => void = () => {}, opts: DeliverOptions = {},
): Promise<Delivered> {
  const out: Delivered = { claimed: 0, sent: 0, stale: 0, coalesced: 0, nothing: 0, retried: 0, retired: 0, overCeiling: 0 };
  if (!sender) {
    report('worker: no push sender configured; the queue is left alone');
    return out;
  }
  const batch = opts.batch ?? 20;
  const maxAgeMs = (opts.maxAgeHours ?? 24) * 3600_000;
  const perRecipient = opts.perRecipient ?? 3;
  const { rows: events } = await db.query(
    `SELECT id, event_type, aggregate_id, created_at, attempts FROM outbox_claim_kinds(ARRAY['notification.created', 'message.created'], ${Number(batch) | 0})`);
  out.claimed = events.length;
  const pushedTo = opts.pushedTo ?? new Map<string, number>();
  for (const e of events) {
    const id = String(e.id);
    const age = Date.now() - new Date(String(e.created_at)).getTime();
    // A push is about now. An event older than the cutoff is acknowledged unsent: the
    // notification is in the inbox either way, and a worker started after a week away must
    // not deliver a week of buzzes at once (mokawlon-a0, 18a).
    if (age > maxAgeMs) {
      await db.query(`SELECT outbox_ack(${literal(id)})`);
      out.stale++;
      continue;
    }
    // The two jobs answer the same columns for the same reasons (a blocked pair, a recipient
    // who is not live, no device, already read → nothing), from two tables.
    const { rows: job } = String(e.event_type) === 'message.created'
      ? await db.query(`SELECT * FROM push_message_job(${literal(String(e.aggregate_id))})`)
      : await db.query(`SELECT * FROM push_job(${literal(String(e.aggregate_id))})`);
    if (job.length === 0) { await db.query(`SELECT outbox_ack(${literal(id)})`); out.nothing++; continue; }
    const recipient = String(job[0].recipient);
    const already = pushedTo.get(recipient) ?? 0;
    // The cap BEFORE the meter, so a push that will not be sent costs the sender nothing
    // (mokawlon-a0, 18b: ten notices with a cap of three charged all ten).
    if (already >= perRecipient) { await db.query(`SELECT outbox_ack(${literal(id)})`); out.coalesced++; continue; }
    // The sixty-a-day ceiling, taken here rather than in `push_job` (0229), and only on an
    // event's FIRST attempt: a refusing gateway charged four times for one notification.
    //
    // TAKEN BEFORE THE SEND, NOT AFTER IT, and the difference is a decision. Taking it after
    // a device accepts would spend the ceiling only on a push that arrived (mokawlon-a0's
    // property, 18b) — but `push_quota_take` is the only check there is, and it charges as it
    // checks, so "after" means the sixty-first push goes out and is refused afterwards. This
    // way the ceiling is enforced before anything is sent, and the cost is one unit for a
    // notification whose devices were all unreachable: at most one per notification, never
    // one per attempt. a0 measured that cost as 1 against 8 for a notification that died
    // after nine rounds.
    if (Number(e.attempts ?? 1) <= 1) {
      const actor = job[0].actor === null || job[0].actor === undefined ? null : String(job[0].actor);
      // A chat message is never the system's: the sender's sixty-a-day is what it spends.
      const { rows: [meter] } = await db.query(
        `SELECT push_quota_take(${actor === null ? 'NULL' : literal(actor)}::uuid, 60, ${job[0].by_system === true}) AS ok`);
      if (meter?.ok !== true) { await db.query(`SELECT outbox_ack(${literal(id)})`); out.overCeiling++; continue; }
    }
    const targets: PushTarget[] = job.map((r) => ({ token: String(r.token), platform: String(r.platform) }));
    const message = {
      title: String(job[0].title ?? ''), body: String(job[0].body ?? ''),
      // A place (0374) when the notice is about no content row: the clients open a push as they open a tap.
      targetType: job[0].opens !== null && job[0].opens !== undefined ? String(job[0].opens)
        : job[0].target_type === null || job[0].target_type === undefined ? null : String(job[0].target_type),
      targetId: job[0].target_id === null || job[0].target_id === undefined ? null : String(job[0].target_id),
      // The notice's type (0416), which the app reads on a push that arrives while it is open: the mute it honours and
      // what a deal push makes it read again. A chat message has no notice; `newMessage` is the type the clients give it.
      type: String(e.event_type) === 'message.created' ? 'newMessage'
        : job[0].type === null || job[0].type === undefined ? null : String(job[0].type),
      // The notice's own id, so a tap on the push marks THAT notice read (the owner, 14 Nov 2026). A `notification.created`
      // event's aggregate IS the notice's id (0160's trigger), the one push_job just read. One event is one notice and one
      // push: the cap above acknowledges an extra notice's event unsent, it never folds two notices into one push, so the id
      // is never shared. A chat message writes no notice, so its push names none.
      notificationId: String(e.event_type) === 'message.created' ? null : String(e.aggregate_id),
      // The offer a notice about an offer is about (0537), so a tap on the push opens the offers list at that offer as the inbox
      // row does. `push_job` answers it for a notice (null when the notice names none); a chat message's job comes from
      // `push_message_job`, which has no such column, so it reads as undefined here and as null in the message.
      applicationId: job[0].application_id === null || job[0].application_id === undefined ? null : String(job[0].application_id),
    };
    let results;
    try {
      results = await sender.send(targets, message);
    } catch (err) {
      // The gateway refused the batch: the event is the next round's.
      await db.query(`SELECT outbox_fail(${literal(id)}, ${literal(errorClass(err))})`);
      out.retried++;
      continue;
    }
    for (const r of results) {
      if (r.ok || !r.dead) continue;
      // Dead by the gateway's word: retire it, so the next push is not sent into the dark.
      await db.query(`SELECT push_token_bury(${literal(r.token)}, ${literal(cutText(r.why, DEAD_REASON_MAX))})`);
      out.retired++;
    }
    if (results.some((r) => r.ok)) {
      await db.query(`SELECT outbox_ack(${literal(id)})`);
      out.sent++;
      pushedTo.set(recipient, already + 1);
    } else {
      // Every device refused, and not because the tokens are dead: try the event again.
      const why = results.find((r) => !r.ok && !r.dead);
      const reason = why && !why.ok ? cutText(why.why, 200) : 'every device refused';
      await db.query(`SELECT outbox_fail(${literal(id)}, ${literal(reason)})`);
      out.retried++;
    }
  }
  const said = Object.entries(out).filter(([, v]) => v > 0);
  if (said.length) report(`worker: pushes ${said.map(([k, v]) => `${k}=${v}`).join(' ')}`);
  return out;
}

/**
 * Writes a value as a SQL string constant that means the value whatever
 * `standard_conforming_strings` is: quotes doubled, and a value holding a backslash written as an
 * E'' string with each backslash doubled too — libpq's PQescapeLiteral, as node-pg's
 * escapeLiteral ports it, and held to that by a test. Quote doubling alone was right only with the
 * setting on: off, a backslash in '…' is an escape, so a value ending in a backslash closed its
 * string early and the rest of it ran as a second statement (the review of W-7c, N1, measured
 * through push_token_bury). The boot refuses that setting (`assertWorkerConnection`); this is what
 * still holds when a role's setting changes after the boot, which reaches a pooled session
 * behind pgbouncer without a restart.
 *
 * It is the ONLY thing standing between a value and the statement, because this module's `Db`
 * takes one string, and EVERY value the worker splices goes through it: a push token, a
 * provider-supplied name off the outbox (`bindIdentities`, 50 fix, c8), and an event's
 * `aggregate_id`, which is text of up to 200 characters (0160), not a uuid — besides the ids
 * the database itself answered.
 */
export const literal = (v: string): string =>
  v.includes('\\') ? `E'${v.replace(/\\/g, '\\\\').replace(/'/g, "''")}'` : `'${v.replace(/'/g, "''")}'`;

/**
 * Signatures nobody finished: the OBJECT first, then the row (0231). A row deleted before
 * its object leaves a key nobody remembers; an object deleted before its row leaves a row
 * whose next sweep deletes nothing. With no store configured this does nothing at all —
 * forgetting the row would strand the object for ever (mokawlon-a0, 19a).
 */
export async function sweepUploads(
  db: Db, store: ObjectStore | null, report: (line: string) => void = () => {},
): Promise<{ swept: number; failed: number }> {
  const out = { swept: 0, failed: 0 };
  if (!store) return out;
  // TWO LISTS, one rule. `uploads_stale` is a signature nobody finished; `uploads_detached`
  // (0235) is an upload LET GO — finished, and referenced by nothing: a picture somebody
  // replaced, or, since 0296, one nothing had held for a day (never attached, or dropped by a
  // cascade), which `uploads_let_go` marks in the sweeps above. The second exists because the
  // first cannot see it: its predicate is `completed_at IS NULL`, and a replaced profile photo
  // is completed. Without it every person who changes their picture leaves the old one served
  // at its public address for ever.
  const { rows: abandoned } = await db.query('SELECT id, object_key, public_key, rungs FROM uploads_stale(200)');
  const { rows: letGo } = await db.query('SELECT id, object_key, NULL AS public_key, rungs FROM uploads_detached(200)');
  for (const row of [...abandoned, ...letGo]) {
    try {
      // BOTH ADDRESSES (0233). The row names where the bytes were signed to; if this process
      // died between the move and the completion they are at the public one instead, and that
      // is the copy that must not survive. `delete` is idempotent, so removing an address
      // nothing ever reached costs one call and is not an error.
      const keys = [String(row.object_key)];
      if (row.public_key !== null && row.public_key !== undefined) keys.push(String(row.public_key));
      // AND EVERY SIZE beside each (0295): a photo signed with its sizes owns their keys too, and
      // a sweep that deleted only the full size would leave the smaller ones served for ever.
      for (const key of row.rungs === true ? [...keys] : []) {
        for (const { suffix } of RUNGS) keys.push(rungKey(key, suffix));
      }
      for (const key of keys) await store.delete(key);
    } catch (err) {
      out.failed++;
      report(`worker: an abandoned upload could not be removed from the store (${errorClass(err)}); its row stays`);
      continue;
    }
    await db.query(`SELECT upload_forget(${literal(String(row.id))})`);
    out.swept++;
  }
  if (out.swept || out.failed) report(`worker: uploads swept=${out.swept} failed=${out.failed}`);
  return out;
}

/**
 * The evidence sweep (0277): a complainant's signature nobody finished within an hour is
 * listed by the register, its object removed from the store, then the row forgotten — the
 * same order as the uploads sweep, for the same reason: a row that outlives its object is
 * inside the sweep, an object that outlives its row is outside everything.
 */
export async function sweepEvidence(
  db: Db, store: ObjectStore | null, report: (line: string) => void = () => {},
): Promise<{ swept: number; failed: number }> {
  const out = { swept: 0, failed: 0 };
  if (!store) return out;
  const { rows } = await db.query('SELECT complaint_id, ordinal, object_path FROM complaint_evidence_stale(200)');
  for (const row of rows) {
    try { await store.delete(String(row.object_path)); }
    catch (err) { out.failed++; report(`worker: an unfinished evidence file could not be removed from the store (${errorClass(err)}); its row stays`); continue; }
    await db.query(`SELECT complaint_evidence_forget(${literal(String(row.complaint_id))}, ${Number(row.ordinal) | 0})`);
    out.swept++;
  }
  if (out.swept || out.failed) report(`worker: evidence swept=${out.swept} failed=${out.failed}`);
  return out;
}

/**
 * The bindings (0293): a verified نفاذ handshake the API settled becomes an identity claim
 * only here, as the worker, through `nafath_bind` → `nafath_assert` — one identity, one
 * account. The payload carries the keyed hash and the sealed id, never the digits; the
 * worker forwards them and reads the verdict, which the door has already written back and
 * told the person about.
 */
export async function bindIdentities(db: Db, report: (line: string) => void = () => {}, batch = 20): Promise<{ bound: number; refused: number; nothing: number; failed: number }> {
  const out = { bound: 0, refused: 0, nothing: 0, failed: 0 };
  const { rows: events } = await db.query(`SELECT id, payload, attempts FROM outbox_claim_kinds(ARRAY['nafath.assert'], ${Number(batch) | 0})`);
  for (const e of events) {
    const id = String(e.id);
    const p = (e.payload ?? {}) as { transaction?: string; hmac?: string; enc?: string; name?: string };
    // The worker's Db takes one string (see `literal`): every payload field is checked to its
    // shape — a uuid, hex, base64 — and every one of them, the name too, goes through `literal`.
    const shaped = typeof p.transaction === 'string' && /^[0-9a-f-]{36}$/i.test(p.transaction)
      && typeof p.hmac === 'string' && /^[0-9a-f]{64}$/i.test(p.hmac)
      && typeof p.enc === 'string' && /^[A-Za-z0-9+/=]{1,4096}$/.test(p.enc);
    if (!shaped) { await db.query(`SELECT outbox_ack(${literal(id)})`); out.nothing++; continue; }
    try {
      const { rows: [r] } = await db.query(
        `SELECT nafath_bind(${literal(String(p.transaction))}, decode(${literal(String(p.hmac))}, 'hex'), decode(${literal(String(p.enc))}, 'base64'), ${typeof p.name === 'string' ? literal(cutText(p.name, 200)) : 'NULL'}) AS verdict`);
      const verdict = String(r?.verdict ?? 'nothing');
      await db.query(`SELECT outbox_ack(${literal(id)})`);
      if (verdict === 'verified') out.bound++; else if (verdict === 'nothing') out.nothing++; else out.refused++;
    } catch (err) {
      out.failed++;
      await db.query(`SELECT outbox_fail(${literal(id)}, ${literal(errorClass(err))})`);
    }
  }
  if (out.bound || out.refused || out.failed) report(`worker: identities bound=${out.bound} refused=${out.refused} failed=${out.failed}`);
  return out;
}

/** Refuses anything but the worker login: see the header. */
export async function assertWorkerRole(db: Db): Promise<void> {
  const who = String((await db.query('SELECT current_user AS u')).rows[0]?.u);
  if (who !== 'mokawlon_worker') {
    throw new Error(`the worker must connect as mokawlon_worker, not ${who}`);
  }
}

/**
 * What the boot asserts: the worker login, and then standard strings (core's
 * `refuseNonstandardStrings`, the API's check, with this login named in its remedy). The role
 * first, as the API orders its checks: the wrong login is the greater reason.
 */
export async function assertWorkerConnection(db: Db): Promise<void> {
  await assertWorkerRole(db);
  await assertStandardStrings(db, 'mokawlon_worker');
}

/**
 * Runs a round now and then every `everyMs`. Rounds never overlap: the next is scheduled when
 * the last one ends. Answers a stop function.
 */
export function startWorker(
  db: Db, everyMs: number, report: (line: string) => void, push: PushSender | null = null,
  store: ObjectStore | null = null,
): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  const tick = async () => {
    if (stopped) return;
    // A round that throws — only `report` can, since each sweep is caught — must not end
    // the process as an unhandled rejection, nor stop the schedule (a0, 18a).
    try {
      const round = await runSweeps(db, report);
      const handled = Object.entries(round).filter(([, v]) => typeof v === 'number' && v > 0);
      if (handled.length) report(`worker: ${handled.map(([k, v]) => `${k}=${v}`).join(' ')}`);
      // The sweeps write notifications; delivering them in the same round means an expiry
      // notice reaches the phone in this round rather than the next. Only with a sender of the
      // round's own: the worker's main hands the round none, because its pushes go through
      // startPushLoop every few seconds, and asking anyway logged «no push sender configured»
      // every round on a server whose pushes were going out (phone, 12 Nov 2026).
      if (push) await deliverPushes(db, push, report);
      await sweepUploads(db, store, report);
      await sweepEvidence(db, store, report);
      await bindIdentities(db, report);
    } catch {
      /* the next round is still scheduled below */
    }
    if (!stopped) timer = setTimeout(tick, everyMs);
  };
  void tick();
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}

export interface PushLoopOptions {
  /** How long to rest when the queue is drained. */
  everyMs?: number;
  /** Claims run side by side in one pass; the claims are disjoint (SKIP LOCKED), so no event is sent twice. */
  lanes?: number;
  /** Events one lane claims per pass. */
  batch?: number;
  /** A tick stops draining after this many passes and rests, so a flood cannot hold the loop for good. */
  maxPasses?: number;
}

/**
 * The pushes' own clock. `startWorker` sweeps every five minutes, and a push that waits for the sweep reaches a
 * closed app up to five minutes late — not "like a normal notification" (owner, 10 Nov) — with twenty events a
 * round besides, so a project announced to a thousand contractors took most of a day to go out. This claims often,
 * and when a claim comes back full it claims again at once until the queue is drained.
 *
 * One `pushedTo` per tick, shared by every pass and lane: the per-recipient cap (`perRecipient`) is a cap on a burst,
 * and it must hold across the passes of one drain. Rounds never overlap. Answers a stop function.
 */
export function startPushLoop(
  db: Db, push: PushSender, report: (line: string) => void, o: PushLoopOptions = {},
): () => void {
  const everyMs = o.everyMs ?? 5_000, lanes = o.lanes ?? 4, batch = o.batch ?? 50, maxPasses = o.maxPasses ?? 40;
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  const tick = async () => {
    if (stopped) return;
    try {
      const pushedTo = new Map<string, number>();
      const total: Record<string, number> = {};
      for (let pass = 0; pass < maxPasses && !stopped; pass++) {
        const rounds = await Promise.all(Array.from({ length: lanes }, () => deliverPushes(db, push, () => {}, { batch, pushedTo })));
        for (const r of rounds) for (const [k, v] of Object.entries(r)) total[k] = (total[k] ?? 0) + v;
        // Every lane came back short of a full claim: the queue is drained for now.
        if (rounds.every((r) => r.claimed < batch)) break;
      }
      const said = Object.entries(total).filter(([, v]) => v > 0);
      if (said.length) report(`worker: pushes ${said.map(([k, v]) => `${k}=${v}`).join(' ')}`);
    } catch {
      /* the next tick is still scheduled below */
    }
    if (!stopped) timer = setTimeout(tick, everyMs);
  };
  void tick();
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}

/**
 * Nafath's binding on a clock of its own. `startWorker` binds in its five-minute round, and the app's Nafath sheet waits
 * on the binding: «تمت الموافقة، جارٍ إكمال التوثيق…» stayed up to five minutes after Nafath approved, and past four and a
 * half the sheet said the request had expired (the owner, 19 Nov 2026: «the sheet does not go»; on the test server the
 * three bindings of 11:41-11:42 all landed at 11:44:39). This claims the binding events every few seconds; the round's
 * own call stays as a backstop, and the two never take one event twice (the claim is SKIP LOCKED). Rounds never overlap.
 * Answers a stop function.
 */
export function startBindLoop(db: Db, report: (line: string) => void, everyMs = 3_000): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  const tick = async () => {
    if (stopped) return;
    try {
      await bindIdentities(db, report);
    } catch {
      /* the next tick is still scheduled below */
    }
    if (!stopped) timer = setTimeout(tick, everyMs);
  };
  void tick();
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('DATABASE_URL is required: this never guesses a database'); process.exit(2); }
  const every = Number(process.env.WORKER_EVERY_SECONDS ?? 300) * 1000;
  if (!Number.isFinite(every) || every < 10_000) { console.error('WORKER_EVERY_SECONDS must be 10 or more'); process.exit(2); }
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  // A pool's idle-client error is an event, not a rejection: heard, or it ends the process raw.
  pool.on('error', () => console.error('worker: a pooled connection failed; it will be replaced'));
  await assertWorkerConnection(pool);
  // PUSH_SENDER=fcm in production (FCM v1, the service account read from FCM_SERVICE_ACCOUNT_FILE), `log` for development
  // only: a log line is not a push, and a queue marked sent by nobody is worse than a queue left alone. A setting the
  // sender cannot honour ends the boot here — a worker that started without it would look healthy and deliver nothing.
  let push: PushSender | null;
  try {
    push = pushSenderFromEnv(process.env, (line) => console.log(line));
  } catch (err) {
    console.error(`worker: ${err instanceof Error ? err.message : 'the push sender could not be set up'}`);
    process.exit(2);
  }
  if (!push) console.log('worker: PUSH_SENDER is not set to a sender this build has; nothing is pushed');
  // The sweeps keep their five-minute clock; the pushes get a faster one of their own (startPushLoop).
  const pushEvery = Number(process.env.PUSH_EVERY_SECONDS ?? 5) * 1000;
  const lanes = Number(process.env.PUSH_LANES ?? 4);
  if (!Number.isFinite(pushEvery) || pushEvery < 1_000 || pushEvery > 300_000) { console.error('PUSH_EVERY_SECONDS must be 1 to 300'); process.exit(2); }
  if (!Number.isInteger(lanes) || lanes < 1 || lanes > 16) { console.error('PUSH_LANES must be 1 to 16'); process.exit(2); }
  // Nafath's binding gets a clock of its own too: the app's sheet waits on it (startBindLoop).
  const bindEvery = Number(process.env.NAFATH_BIND_EVERY_SECONDS ?? 3) * 1000;
  if (!Number.isFinite(bindEvery) || bindEvery < 1_000 || bindEvery > 300_000) { console.error('NAFATH_BIND_EVERY_SECONDS must be 1 to 300'); process.exit(2); }
  const stopSweeps = startWorker(pool, every, (line) => console.log(line), null);
  const stopPushes = push ? startPushLoop(pool, push, (line) => console.log(line), { everyMs: pushEvery, lanes }) : () => {};
  const stopBinds = startBindLoop(pool, (line) => console.log(line), bindEvery);
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => { stopSweeps(); stopPushes(); stopBinds(); void pool.end().then(() => process.exit(0)); });
  }
}
