// منصة مقاولون — chats → conversations, and their messages.
//
// The document id is `{phoneA}_{phoneB}`, which is a composite key packed into
// a string — one of the clearest examples of the thing this migration exists
// to undo. It becomes `(party_low, party_high)` with `CHECK (party_low <
// party_high)` and a UNIQUE on the pair, so "one thread per pair, either order"
// is a constraint rather than a convention the client has to remember. Since
// 0436 the UNIQUE is the pair AND what the thread is about (one per advert,
// and one about nothing): a Firebase thread is about no advert, so each loads
// as the pair's general thread, and that is still one per pair.
//
// Two things are left to the database on purpose.
//
// `messages_fanout` maintains `last_message_text`, `last_message_at` and
// `last_message_sender` on every insert, so the loader does not write them —
// same rule as the counters. But the UNREAD counts are different and are set
// afterwards from the source: the fanout counts every message as unread by the
// recipient, which is only true if nobody ever opened the app. The source's
// `unread` map is what those two people actually see, and it is the authority.
//
// And a withdrawn message is inserted and then withdrawn. `messages_insert`
// refuses one born withdrawn — "a message is sent, not withdrawn" — though
// not under the pipeline, whose bypass returns before that check (0140). What
// the shape is for is `messages_withdrawn`, one of the six UPDATE-only
// triggers `transitions.mjs` plans for: the fanout makes every inserted message the
// preview, and only the withdrawal recounts, which is what makes
// `last_message_text` recompute — the `0150` defect where a taken-down message
// stayed as the conversation's preview.
//
// A TIME THE SOURCE NEVER READABLY RECORDED IS NO TIME (LB-6b). A message with
// no readable `sentAt`, and a conversation with no readable `lastMessageAt`,
// took the column's `DEFAULT now()`: the load's one instant, the newest in the
// table. They load at the stand-in, 1 January 2000, Riyadh, as LB-5 and LB-6a
// load an undated review or advert, flagged `sent_time_assumed`. A message is
// inserted in the order it was sent, the stand-in first, because its id
// (uuidv7) is the order a thread is read in (J3, J4) and the last one
// inserted is the preview: an undated message inserted last was the newest
// in its thread and its preview, at the load's clock. "The order it was
// sent" is the order of the instants, not of their text: `parseDate` writes
// one instant as `…Z` or as `…+03:00`, so a sort by the text put a message
// from 07:30Z after one from 08:00Z (mokawlon-2a's reviewer, F2).
//
// AND A MESSAGE IN NOBODY'S FIREBASE THREAD IS IN NOBODY'S THREAD HERE. Both
// threads read `orderBy('sentAt')` (the app's `chat_firestore.dart`, the
// site's `ChatRoom.tsx`), and such a query leaves out a document that has no
// `sentAt` field at all, so neither party saw one in a thread; only the push
// of its first 120 characters reached the recipient. It loads withdrawn, as
// it was sent, flagged `message_never_shown` (mokawlon-2a's reviewer, F5). A
// `sentAt` that is there but null or unreadable Firebase kept and showed.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';

export const id = 'chats';
export const source = 'chats';
// BOTH, because a message is a source DOCUMENT, not part of one.
//
// This declared only `chats`, so nine message documents were written to the
// database and appeared in no term of `source_rows = loaded_rows +
// quarantined`: not in the denominator, not counted as loaded, not parked.
// The identity-map gate balanced perfectly, because it compared five map rows
// against five conversations. A message that failed to insert would have left
// every number in the run identical. Worse than the filtered-out cases the
// other loaders had: those documents were excluded, these were WRITTEN.
// (`mokawlon-3a`, who went looking here after `requests` came out clean.)
export const sources = ['chats', '*/messages'];
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['conversations', 'messages'];
export const targets = ['conversations', 'messages'];
export const after = ['accounts'];
export const REASONS_HERE = ['chat_orphan', 'message_sender_not_party'];
// `messages` carries `messages_withdrawn`, which fires on UPDATE OF deleted_at only; keyed by table and
// trigger. See `src/transitions.mjs`.
export const TRANSITIONS = { messages: ['messages_withdrawn'] };
export const FLAGS_HERE = ['sent_time_assumed', 'withdrawn_time_assumed', 'message_never_shown'];

/**
 * When a message was sent: the first of its `sentAt` and its `createdAt` that parses (L15 always read the
 * second when the first was missing; no writer of a message's `createdAt` is known), or the stand-in when
 * neither does (mokawlon-2a's reviewer, F6). One definition, for this loader and for L15, which read an
 * undated message two ways — the load's clock against `createdAt`, or against nothing — so every undated
 * message stopped the commit.
 */
export function sentAtOf(d) {
  const read = parseDate(d?.sentAt) ?? parseDate(d?.createdAt);
  return { at: read ?? UNDATED_PHOTO_AT, assumed: read === null };
}

/** A `deletedAt` that is there at all: absent, null, a blank or `false` is not. */
const present = (v) => v !== null && v !== undefined && v !== false && String(v).trim() !== '';

/** Whether a message has a `sentAt` field at all, null and unreadable included: the ones Firebase showed. */
const shownInFirebase = (d) => d !== null && typeof d === 'object' && Object.hasOwn(d, 'sentAt');

/**
 * When a message was withdrawn, or null, and whether Firebase's threads ever held it. One definition, for
 * this loader and for L15.
 *
 * `deletedAt`: no code of either app or of the functions wrote or read it, and `firestore.rules` lets no
 * one change a message once it is sent — but the create rule checks only the sender, the thread, the size
 * and the types of `text` and `imageUrl` (and before 2 September not even the sender), so the field came
 * from a hand edit or from whoever created the message, sending it from a client other than the two apps
 * (mokawlon-2a's reviewer, F4). Firebase still showed such a message, since nothing read the field — unless
 * it had no `sentAt` either. It is withdrawn, the session's decision for the owner to overturn (YOUR-STEPS,
 * 12 October). One whose time does not parse is withdrawn at the stand-in, flagged: this loader read it as
 * not withdrawn, and L15, which read the field's presence, refused it, so it stopped the load (LB-6b).
 *
 * No `sentAt` field at all: in nobody's Firebase thread (the header), so it is withdrawn — as it was sent,
 * when no `deletedAt` says otherwise — the same section's second decision. `neverShown` is computed for
 * every message, whichever branch withdraws it, so `message_never_shown` counts every one: it once left the
 * chain at a `deletedAt` and was never counted (mokawlon-2a's reviewer, G1).
 */
export function withdrawnAtOf(d) {
  const neverShown = !shownInFirebase(d);
  const read = parseDate(d?.deletedAt);
  if (read !== null) return { at: read, assumed: false, neverShown };
  if (present(d?.deletedAt)) return { at: UNDATED_PHOTO_AT, assumed: true, neverShown };
  if (neverShown) return { at: sentAtOf(d).at, assumed: false, neverShown };
  return { at: null, assumed: false, neverShown };
}

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'conversations');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  const msgs = load('*/messages', dir);
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const { rows: accs } = await sql.query(
    'SELECT legacy_phone, id FROM accounts WHERE legacy_phone IS NOT NULL');
  const byPhone = new Map(accs.map((a) => [a.legacy_phone, a.id]));

  let loaded = 0, messages = 0, withdrawn = 0;
  const convOf = new Map();

  for (const d of docs) {
    const data = d.data ?? {};
    const parties = Array.isArray(data.participants) ? data.participants : [];
    const ids = parties.map((p) => byPhone.get(p));
    if (ids.length !== 2 || ids.some((x) => !x) || ids[0] === ids[1]) {
      await q.add(source, d.path, 'chat_orphan',
                  ids.length !== 2 ? `${ids.length} participants, not two`
                                   : 'one of the two people did not load',
                  JSON.stringify({ participants: parties.length }));
      continue;
    }

    // The pair, ordered — which is what makes the UNIQUE mean "one general
    // thread per pair" rather than "one per pair per direction".
    const [low, high] = ids[0] < ids[1] ? ids : [ids[1], ids[0]];
    const lowPhone = byPhone.get(parties[0]) === low ? parties[0] : parties[1];
    const highPhone = lowPhone === parties[0] ? parties[1] : parties[0];
    const startedRead = parseDate(data.lastMessageAt);
    const started = startedRead ?? UNDATED_PHOTO_AT;

    const row = await insertRow(sql, 'conversations', {
      party_low: low, party_high: high,
      // No `|| null`: the column is NOT NULL DEFAULT '', so passing null made
      // `insertRow` omit it and the default supplied '' anyway. Same stored
      // value — but the line read as though a missing summary were storable as
      // NULL, and a verifier written from that reading disagreed with the row.
      project_summary: String(data.projectSummary ?? '').slice(0, 200),
      legacy_key: d.id,
      // Firestore keeps no time a thread began; the time of its last message is the nearest it has, and
      // the stand-in when that does not parse. J1 orders by it while the thread has no message (0348:
      // the last message's time, else this), which is Firebase's own order: both clients write
      // `lastMessageAt` when they open a thread, and the inbox orders by it. A thread with messages is
      // ordered by the last one's time, which the messages below write.
      created_at: started,
      // last_message_* deliberately absent: `messages_fanout` writes them.
    }, 'id');
    if (startedRead === null) q.flag('sent_time_assumed');

    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'conversations',$2,$3)`, [d.path, row.id, runId]);
    convOf.set(d.path, { id: row.id, low, high, lowPhone, highPhone, unread: data.unread ?? {} });
    loaded++;
  }

  // Messages, in the order they were sent, so the fanout leaves the LAST one
  // as the preview rather than whichever happened to be inserted last — and so
  // their ids, which a thread is read by, run in that order. An undated one is
  // at the stand-in, the earliest time in the table, so it is inserted first.
  // (It sorted LAST while it had no time: `String(null)` is 'null', after every
  // digit.) By the instant, and stable, so a tie keeps the export's order.
  const ordered = msgs
    .map((m) => ({ m, sent: sentAtOf(m.data) }))
    .sort((a, b) => Date.parse(a.sent.at) - Date.parse(b.sent.at));

  for (const { m, sent } of ordered) {
    const parent = m.path.replace(/\/messages\/[^/]+$/, '');
    const conv = convOf.get(parent)
      ?? await resume(sql, parent, convOf);
    if (!conv) {
      await q.add('*/messages', m.path, 'chat_orphan',
                  'its conversation did not load', JSON.stringify(m.data));
      continue;
    }
    const sender = byPhone.get(m.data?.senderPhone);
    if (!sender || (sender !== conv.low && sender !== conv.high)) {
      await q.add('*/messages', m.path, 'message_sender_not_party',
                  sender ? 'the sender is not one of the two people in this thread'
                         : 'the sender did not load',
                  JSON.stringify(m.data));
      continue;
    }
    const inserted = await insertRow(sql, 'messages', {
      conversation_id: conv.id, sender_id: sender,
      text: String(m.data?.text ?? '') || null,
      image_url: m.data?.imageUrl || null,
      sent_at: sent.at, legacy_key: m.path,
      // NOT deleted_at: a withdrawn one is inserted and then withdrawn below,
      // so that the withdrawal recounts the preview (the header).
    }, 'id');
    messages++;
    if (sent.assumed) q.flag('sent_time_assumed');
    // One map row per message document, so it is joinable, checkable, and
    // inside the arithmetic. `requests` already did this for applications;
    // the two nested loaders disagreed, and this was the one that was wrong.
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'messages',$2,$3) ON CONFLICT (source_path, entity) DO NOTHING`,
      [m.path, inserted.id, runId]);

    const gone = withdrawnAtOf(m.data);
    if (gone.at) {
      await sql.query('UPDATE messages SET deleted_at = $2 WHERE id = $1', [inserted.id, gone.at]);
      withdrawn++;
      if (gone.assumed) q.flag('withdrawn_time_assumed');
      if (gone.neverShown) q.flag('message_never_shown');
    }
  }

  // The unread counts, last, from the source. The fanout has by now counted
  // every message as unread by its recipient, which is only true if neither
  // person ever opened the app.
  for (const c of convOf.values()) {
    await sql.query(
      'UPDATE conversations SET unread_low = $2, unread_high = $3 WHERE id = $1',
      [c.id, Number(c.unread?.[c.lowPhone] ?? 0), Number(c.unread?.[c.highPhone] ?? 0)]);
  }

  // AND THE READ MARKERS THE COUNTS IMPLY, which Firestore does not have and
  // the schema cannot do without.
  //
  // `conversation_recount()` derives unread as "messages from the other party
  // sent after the read marker", and the loader was writing the counter and not
  // the marker — so both markers stayed at their `-infinity` default and every
  // message ever sent was after it. The two agreed only until something
  // recounted. `mokawlon-3a` measured the disagreement on three of the five
  // real conversations, and found the reachable path: `trg_messages_withdrawn`
  // fires on `messages.deleted_at`, which is what `report_resolve` does for a
  // `chatMessage` takedown. A moderator acting on one reported message
  // resurfaces every message in that thread as unread, for the party who did
  // not send them, on threads read years ago — and it hits precisely the
  // conversations under scrutiny.
  //
  // `-infinity` is the wrong default for exactly the reason it looks like the
  // right one. It means "has read nothing"; the state of a migrated thread is
  // "has read everything except what the counter says". The safe-looking
  // default is the one that maximises unread.
  //
  // Firestore has no marker to carry, but its counter implies one: if a party
  // has N unread, the marker sits at the `sent_at` of the (N+1)-th most recent
  // message from the OTHER party — and at the most recent when N is 0, which
  // is "I have read all of these". Fewer than N+1 such messages means every one
  // of them is unread, and `-infinity` is then the honest answer rather than
  // the default one.
  //
  // Derived in SQL from the rows just written rather than from the source,
  // because what the marker has to satisfy is `conversation_recount`'s
  // arithmetic over THESE messages.
  await sql.query(`
    WITH ranked AS (
      SELECT m.conversation_id, m.sender_id, m.sent_at,
             row_number() OVER (PARTITION BY m.conversation_id, m.sender_id
                                    ORDER BY m.sent_at DESC) AS rn
        FROM messages m WHERE m.deleted_at IS NULL)
    UPDATE conversations c SET
      read_low_at = coalesce((SELECT r.sent_at FROM ranked r
                               WHERE r.conversation_id = c.id
                                 AND r.sender_id = c.party_high
                                 AND r.rn = c.unread_low + 1), '-infinity'),
      read_high_at = coalesce((SELECT r.sent_at FROM ranked r
                                WHERE r.conversation_id = c.id
                                  AND r.sender_id = c.party_low
                                  AND r.rn = c.unread_high + 1), '-infinity')`);

  log(`  conversations=${loaded} messages=${messages} withdrawn=${withdrawn}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  // `loaded` counts BOTH kinds, because both are mapped now and the runner
  // counts map rows. A conversation and a message are each one source
  // document that landed.
  return { sourceRows: docs.length + msgs.length, loaded: loaded + messages,
           quarantined: q.total, flags: q.flags };
}

/** A conversation loaded by an earlier run, for a message loading now. */
async function resume(sql, parent, cache) {
  const { rows: [r] } = await sql.query(
    `SELECT c.id, c.party_low, c.party_high, a.legacy_phone AS low_phone, b.legacy_phone AS high_phone
       FROM migration_id_map m
       JOIN conversations c ON c.id = m.entity_id
       JOIN accounts a ON a.id = c.party_low
       JOIN accounts b ON b.id = c.party_high
      WHERE m.entity = 'conversations' AND m.source_path = $1`, [parent]);
  if (!r) return null;
  const out = { id: r.id, low: r.party_low, high: r.party_high,
                lowPhone: r.low_phone, highPhone: r.high_phone, unread: {} };
  cache.set(parent, out);
  return out;
}
