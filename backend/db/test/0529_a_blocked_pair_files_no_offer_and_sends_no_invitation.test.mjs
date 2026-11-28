// منصة مقاولون — 0529 (offrw, the block batch, BL2): a pair that blocks each other files no new offer and sends no invitation; the two refusals of the PAIR are lifted by an unblock, and what a block ended stays closed.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every write goes through the doors as the app role, signed in, in a transaction of its own, the way core makes it (the offer's INSERT is the gate's; the invitation is `request_invite`); the blocks are made through the block's own
// INSERT, so `trg_blocks_tell` (0528) runs; the loader is the control.
//
//   G     the gate (`trg_applications_gate`): `apply_blocked` (the customer blocked him), `apply_i_blocked` (he blocked the customer), the customer's first for a pair that blocks each other; asked last; a refused offer leaves nothing
//         behind; the controls; the loader; an unblock lifts both, and brings nothing back of the offer a block ended.
//   I     the invitation (`request_invite`): `invitation_blocked`, `invitation_blocked_them`, `invitation_quote_blocked` (before the generic refused one, never `quote_blocked`); nothing written, metered or told; the controls; an invitation sent
//         before the block is kept and not repeated; the ONE answer for a stranger.
//   RACE  F2's two orders (an offer in flight against a block, and the offer sent after it), the contractor's own block against his own offer, and an invitation against a block, both directions, both orders; the lock order is what is run.
//   G2    the two functions and their grants.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p529-${process.pid}-`;
let db, app, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id','',true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null, message: e.message }; } };
const named = (code, constraint) => ({ code, constraint });
const only = (r) => (r === null ? null : { code: r.code, constraint: r.constraint });
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE scope = 'invitation' AND key IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM request_invitations WHERE contractor_id IN (${mine})`,
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------------
/** An account; a contractor has a profile. A directory contractor (`shown`) is not a test account, since the directory leaves those out and the invitation door invites only one it shows. */
const mk = async (name, contractor = true, shown = false) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, $3) RETURNING id', [`${TAG}${++n}`, name, !shown])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const DETAILS = 'بناء فيلا دورين مع ملحق';
const project = async (customer, details = DETAILS) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`, details])).rows[0].id;
/** A customer, a contractor and an open project of the customer's. */
const pair = async (shown = false) => {
  const customer = await mk('سالم الحربي', false), contractor = await mk('مؤسسة البناء الحديث', true, shown);
  return { customer, contractor, req: await project(customer) };
};
/** The offer as core files it: the contractor's own INSERT, the gate on it (a pending offer with a message and a price). */
const APPLY = `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, app_account_id(), 'عرض بسعر مناسب وتنفيذ متقن', 150000) RETURNING id`;
const apply = (who, req) => asApp(who, APPLY, [req]);
const applyRefused = (who, req) => refusal(() => apply(who, req));
const BLOCK = 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)';
const block = (who, whom) => asApp(who, BLOCK, [whom]);
const unblock = (who, whom) => asApp(who, 'DELETE FROM blocks WHERE blocker_id = app_account_id() AND blocked_id = $1', [whom]);
const invite = (who, req, contractor) => asApp(who, 'SELECT request_invite($1, $2) AS v', [req, contractor]);
const inviteRefused = (who, req, contractor) => refusal(() => invite(who, req, contractor));
const INVITE = 'SELECT request_invite($1, $2) AS v';
const inbox = async (who) => (await db.query('SELECT title, body, actor_id FROM notifications WHERE account_id = $1 ORDER BY id', [who])).rows;
const offersOf = async (req, who) => (await db.query(
  `SELECT id, status::text AS status, closed_by_block_at IS NOT NULL AS blocked FROM applications WHERE request_id = $1 AND contractor_id = $2`, [req, who])).rows;
const countOf = async (req) => (await db.query('SELECT applications_count FROM requests WHERE id = $1', [req])).rows[0].applications_count;
const invitations = async (req) => (await db.query('SELECT contractor_id FROM request_invitations WHERE request_id = $1', [req])).rows;
const meter = async (who) => Number((await db.query("SELECT coalesce(max(day_count), 0) AS c FROM rate_limits WHERE scope = 'invitation' AND key = $1", [who])).rows[0].c);

// =====================================================================================================================================
describe('0529 G the gate: a pair that blocks each other files no new offer', () => {
  test('G: the customer blocked him: `apply_blocked`; he blocked the customer: `apply_i_blocked`; a pair that blocks each other is told the customer\'s block first; each refused offer leaves NOTHING behind', async () => {
    const t = await pair();
    const before = [await countOf(t.req), await inbox(t.customer), await inbox(t.contractor)];
    await block(t.customer, t.contractor);
    const haveContractor = (await inbox(t.contractor)).length;
    assert.deepEqual(only(await applyRefused(t.contractor, t.req)), named('23514', 'apply_blocked'), 'the customer blocked him');
    assert.deepEqual(await offersOf(t.req, t.contractor), [], 'no offer row');
    assert.equal(await countOf(t.req), before[0], 'the project\'s count did not move');
    assert.equal((await inbox(t.customer)).length, before[1].length, 'the customer was told of no new offer');
    assert.equal((await inbox(t.contractor)).length, haveContractor, 'and the contractor of nothing');
    await unblock(t.customer, t.contractor);
    await block(t.contractor, t.customer);
    assert.deepEqual(only(await applyRefused(t.contractor, t.req)), named('23514', 'apply_i_blocked'), 'he blocked the customer');
    assert.deepEqual(await offersOf(t.req, t.contractor), []);
    await block(t.customer, t.contractor);                                         // both directions stand
    assert.deepEqual(only(await applyRefused(t.contractor, t.req)), named('23514', 'apply_blocked'), 'both: the customer\'s block is told first');
  });

  test('G (controls): a third contractor files; the blocked contractor files on ANOTHER customer\'s project; the offer is filed and counted for the unblocked; a closed project and a project nobody may see answer as they always did', async () => {
    const t = await pair();
    const third = await mk('مقاول ثالث'), other = await mk('عميل آخر', false), otherReq = await project(other);
    await block(t.customer, t.contractor);
    assert.equal((await apply(third, t.req)).rowCount, 1, 'a third contractor files on the customer\'s project');
    assert.equal((await apply(t.contractor, otherReq)).rowCount, 1, 'the blocked contractor files on another customer\'s project');
    assert.equal(await countOf(t.req), 1); assert.equal(await countOf(otherReq), 1);
    // a closed project: the gate's older answer, asked before the block's
    const closed = await pair(); await block(closed.customer, closed.contractor);
    await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [closed.req]);
    const r = await applyRefused(closed.contractor, closed.req);
    assert.deepEqual(only(r), named('23514', null), `a closed project is still the gate's older, unnamed refusal, not the block's: ${JSON.stringify(r)}`);
    // a project its customer's suspension hides: `quote_project_shown`
    const hidden = await pair(); await block(hidden.customer, hidden.contractor);
    await inEtl('UPDATE requests SET owner_visible = false WHERE id = $1', [hidden.req]);
    assert.deepEqual(only(await applyRefused(hidden.contractor, hidden.req)), named('23514', 'quote_project_shown'));
  });

  test('G (the loader): a pair the LOADER blocked files and keeps its history (0261); an offer loaded for a blocked pair is neither refused nor told', async () => {
    const t = await pair();
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.customer, t.contractor]);
    const have = [(await inbox(t.customer)).length, (await inbox(t.contractor)).length];
    await inEtl("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض محمّل', 1000)", [t.req, t.contractor]);
    assert.equal((await offersOf(t.req, t.contractor)).length, 1);
    assert.deepEqual([(await inbox(t.customer)).length, (await inbox(t.contractor)).length], have, 'the loader tells nobody');
  });

  test('G (an unblock): lifts `apply_*` (a fact of the pair: he files on this customer\'s other projects at once) and brings back nothing of the offer the block ended (a fact of the offer: still `rejected`, closed for good)', async () => {
    const t = await pair(); const second = await project(t.customer, 'مشروع ثان للعميل');
    await apply(t.contractor, t.req);                                              // an offer waiting on the first project
    await block(t.customer, t.contractor);                                         // ends it
    const [ended] = await offersOf(t.req, t.contractor);
    assert.deepEqual([ended.status, ended.blocked], ['rejected', true]);
    assert.deepEqual(only(await applyRefused(t.contractor, second)), named('23514', 'apply_blocked'), 'while the block stands: refused on the other project too');
    await unblock(t.customer, t.contractor);
    assert.equal((await apply(t.contractor, second)).rowCount, 1, 'the unblock lifted the pair\'s refusal: he files on the customer\'s other project');
    const [still] = await offersOf(t.req, t.contractor);
    assert.deepEqual([still.status, still.blocked], ['rejected', true], 'and the ended offer stays ended');
    const again = await applyRefused(t.contractor, t.req);
    assert.equal(again.code, '23505', 'and he cannot file on the project the block ended him on: the row is there (core answers `quote_blocked` before the insert)');
  });
});

describe('0529 I the invitation: a pair that blocks each other sends no invitation', () => {
  test('I: the customer blocked him: `invitation_blocked`; he blocked the customer: `invitation_blocked_them`; both: the first; nothing written, metered or told', async () => {
    const t = await pair(true);
    // a refused invitation leaves nothing behind: no row, no meter, no notice to either side
    const refused = async (constraint, what) => {
      const have = [await meter(t.customer), (await invitations(t.req)).length, (await inbox(t.contractor)).length, (await inbox(t.customer)).length];
      assert.deepEqual(only(await inviteRefused(t.customer, t.req, t.contractor)), named('23514', constraint), what);
      assert.deepEqual([await meter(t.customer), (await invitations(t.req)).length, (await inbox(t.contractor)).length, (await inbox(t.customer)).length], have, `${what}: nothing written, metered or told`);
    };
    await block(t.customer, t.contractor);
    await refused('invitation_blocked', 'the customer blocked him');
    await unblock(t.customer, t.contractor);
    await block(t.contractor, t.customer);
    await refused('invitation_blocked_them', 'he blocked the customer');
    await block(t.customer, t.contractor);
    await refused('invitation_blocked', 'both: the customer\'s own block first');
    // an unblock of both lifts them: the pair invites again
    await unblock(t.customer, t.contractor); await unblock(t.contractor, t.customer);
    assert.equal((await invite(t.customer, t.req, t.contractor)).rows[0].v, true, 'the pair\'s refusals are lifted by the unblock');
  });

  test('I (a block-ended offer): while the block stands `invitation_blocked`; after the unblock `invitation_quote_blocked`, BEFORE the generic refused one, and never `quote_blocked`; a refused or a withdrawn offer keeps its own name', async () => {
    const t = await pair(true);
    await apply(t.contractor, t.req);
    await block(t.customer, t.contractor);                                         // ends his offer: rejected + closed_by_block_at
    assert.deepEqual(only(await inviteRefused(t.customer, t.req, t.contractor)), named('23514', 'invitation_blocked'), 'the block that stands is the pair\'s current fact');
    await unblock(t.customer, t.contractor);
    const r = only(await inviteRefused(t.customer, t.req, t.contractor));
    assert.deepEqual(r, named('23514', 'invitation_quote_blocked'), 'after the lift the ended offer still closes the invitation');
    assert.notEqual(r.constraint, 'quote_blocked');
    assert.deepEqual(await invitations(t.req), []);
    // the other two closed offers keep their names
    const u = await pair(true); await apply(u.contractor, u.req);
    await asApp(u.customer, "SELECT application_decide($1, 'rejected')", [(await offersOf(u.req, u.contractor))[0].id]);
    assert.deepEqual(only(await inviteRefused(u.customer, u.req, u.contractor)), named('23514', 'invitation_quote_refused'), 'a refusal by the customer is not a block');
    const w = await pair(true); await apply(w.contractor, w.req);
    await asApp(w.contractor, 'SELECT application_withdraw($1)', [(await offersOf(w.req, w.contractor))[0].id]);
    assert.deepEqual(only(await inviteRefused(w.customer, w.req, w.contractor)), named('23514', 'invitation_quote_withdrawn'));
  });

  test('I (controls and the one answer): an unblocked pair invites; another contractor invites although this one is blocked; a stranger\'s project is `invitation_request_yours` and an unknown contractor `invitation_contractor_shown`, blocks or none', async () => {
    const t = await pair(true), third = await mk('مقاول آخر', true, true);
    await block(t.customer, t.contractor);
    assert.equal((await invite(t.customer, t.req, third)).rows[0].v, true, 'another contractor is invited');
    const stranger = await mk('غريب', false);
    assert.deepEqual(only(await inviteRefused(stranger, t.req, t.contractor)), named('23503', 'invitation_request_yours'), 'a stranger is answered «no such project of yours», never the block');
    assert.deepEqual(only(await inviteRefused(t.customer, t.req, '01890a5d-ac96-774b-bcce-b30209a00999')), named('23503', 'invitation_contractor_shown'));
    assert.deepEqual(only(await inviteRefused(t.customer, t.req, t.customer)), named('23514', 'invitation_not_self'));
  });

  test('I (an invitation sent before the block): the row is KEPT by the block and not repeated; while blocked the re-invite is the block\'s refusal, after the unblock it is `false` (invited already), as 0345 had it', async () => {
    const t = await pair(true);
    assert.equal((await invite(t.customer, t.req, t.contractor)).rows[0].v, true);
    await block(t.customer, t.contractor);
    assert.equal((await invitations(t.req)).length, 1, 'the block does not delete an invitation (decision 7)');
    assert.deepEqual(only(await inviteRefused(t.customer, t.req, t.contractor)), named('23514', 'invitation_blocked'));
    await unblock(t.customer, t.contractor);
    assert.equal((await invite(t.customer, t.req, t.contractor)).rows[0].v, false);
    assert.equal((await invitations(t.req)).length, 1);
  });
});

// =====================================================================================================================================
// The two-connection harness (as 0528's): `a` runs and stays open, `b` is started and must QUEUE behind it, then `a` commits and `b` settles.
const begin = async (c, who) => { await c.query('BEGIN'); await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id','',true)", [who]); };
const pidOf = async (c) => (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p;
const queued = async (pid) => {
  for (let i = 0; i < 125; i++) {
    await sleep(40);
    if ((await db.query('SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND pid = $1', [pid])).rows[0].n > 0) return true;
  }
  return false;
};
const failed = (e) => ({ code: e.code, constraint: e.constraint ?? null });
/** Statements are `{ who, sql, params }` (the APPLY, INVITE and BLOCK above); a statement that failed rolls its transaction back. */
async function race(first, second) {
  // `owner: true` runs a statement as the owner's session signed in as `who` (account_delete is the owner's alone: the app reaches it through account_delete_confirm, 0224).
  const ca = await connect(first.owner ? OWNER_URL : APP_URL), cb = await connect(second.owner ? OWNER_URL : APP_URL);
  try {
    await begin(ca, first.who);
    const outA = await ca.query(first.sql, first.params ?? []).then(() => 'ok', failed);
    await begin(cb, second.who);
    const bPid = await pidOf(cb);
    const going = cb.query(second.sql, second.params ?? []).then(() => 'ok', failed);
    assert.ok(await queued(bPid), 'the second statement queued behind the first\'s locks');
    await ca.query(outA === 'ok' ? 'COMMIT' : 'ROLLBACK');
    const outB = await going;
    await cb.query(outB === 'ok' ? 'COMMIT' : 'ROLLBACK');
    return { outA, outB };
  } finally { await ca.query('ROLLBACK').catch(() => {}); await cb.query('ROLLBACK').catch(() => {}); await ca.end(); await cb.end(); }
}
const SEND = 'SELECT quote_send_lock($1)';
/** The offer as core files it: `quote_send_lock` (the caller's account FOR SHARE, the project FOR NO KEY UPDATE), then the INSERT the gate watches. */
async function sendOffer(c, who, req) {
  await c.query(SEND, [req]);
  return c.query(APPLY, [req]);
}
/** The first statement of a send is the lock; the INSERT follows on the same connection once it is granted. */
async function raceSend(offerFirst, t, blocker, blocked) {
  const ca = await connect(APP_URL), cb = await connect(APP_URL);
  const BLK = { sql: BLOCK, params: [blocked] };
  try {
    if (offerFirst) {
      await begin(ca, t.contractor); await sendOffer(ca, t.contractor, t.req);                 // in flight: the contractor's account FOR SHARE, the project, the row
      await begin(cb, blocker); const bPid = await pidOf(cb);
      const blocking = cb.query(BLK.sql, BLK.params).then(() => 'ok', failed);
      assert.ok(await queued(bPid), 'the block waits for the offer in flight');
      await ca.query('COMMIT');
      const out = await blocking; await cb.query(out === 'ok' ? 'COMMIT' : 'ROLLBACK');
      return { first: 'ok', second: out };
    }
    await begin(cb, blocker); await cb.query(BLK.sql, BLK.params);                              // the block, uncommitted: both accounts FOR NO KEY UPDATE
    await begin(ca, t.contractor); const aPid = await pidOf(ca);
    const sending = sendOffer(ca, t.contractor, t.req).then(() => 'ok', failed);
    assert.ok(await queued(aPid), 'the offer waits for the block in flight');
    await cb.query('COMMIT');
    const out = await sending; await ca.query(out === 'ok' ? 'COMMIT' : 'ROLLBACK');
    return { first: 'ok', second: out };
  } finally { await ca.query('ROLLBACK').catch(() => {}); await cb.query('ROLLBACK').catch(() => {}); await ca.end(); await cb.end(); }
}

describe('0529 RACE a block against an offer or an invitation, both orders, both directions', () => {
  test('F2: the customer\'s block and the contractor\'s offer, in BOTH id orders of the pair: offer first, the block waits and ENDS it; block first, the offer waits and is REFUSED `apply_blocked` (and leaves nothing behind)', async () => {
    for (const idOrder of ['contractor first', 'customer first']) {
      let customer, contractor;
      if (idOrder === 'contractor first') { contractor = await mk('مقاول أول'); customer = await mk('عميل ثان', false); } else { customer = await mk('عميل أول', false); contractor = await mk('مقاول ثان'); }
      const t = { customer, contractor, req: await project(customer) };
      let r = await raceSend(true, t, customer, contractor);
      assert.equal(r.second, 'ok', idOrder);
      const [ended] = await offersOf(t.req, contractor);
      assert.deepEqual([ended.status, ended.blocked], ['rejected', true], `${idOrder}: offer first: the block ended the offer it could not see`);
      await unblock(customer, contractor);
      const u = { customer, contractor, req: await project(customer, 'مشروع للسباق الثاني') };
      r = await raceSend(false, u, customer, contractor);
      assert.deepEqual(r.second, named('23514', 'apply_blocked'), `${idOrder}: block first: the offer is refused by the gate`);
      assert.deepEqual(await offersOf(u.req, contractor), [], `${idOrder}: and left no row`);
      assert.equal(await countOf(u.req), 0, `${idOrder}: nor a count`);
    }
  });

  test('F2 (his own block): the contractor\'s block and his own offer: offer first, the block waits and WITHDRAWS it (step 8); block first, the offer is refused `apply_i_blocked`', async () => {
    const t = await pair();
    let r = await raceSend(true, t, t.contractor, t.customer);
    assert.equal(r.second, 'ok');
    assert.equal((await offersOf(t.req, t.contractor))[0].status, 'withdrawn', 'his block withdrew the offer it found');
    await unblock(t.contractor, t.customer);
    const u = { ...t, req: await project(t.customer, 'مشروع ثان') };
    r = await raceSend(false, u, t.contractor, t.customer);
    assert.deepEqual(r.second, named('23514', 'apply_i_blocked'));
    assert.deepEqual(await offersOf(u.req, t.contractor), []);
  });

  test('K10: an invitation and the customer\'s block: invitation first, the block waits (the contractor\'s account FOR SHARE) and stands beside the invitation, which it keeps; block first, the invitation waits and is refused `invitation_blocked`, leaving nothing', async () => {
    let t = await pair(true);
    let r = await race({ who: t.customer, sql: INVITE, params: [t.req, t.contractor] }, { who: t.customer, sql: BLOCK, params: [t.contractor] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.equal((await invitations(t.req)).length, 1, 'invitation first: it stands'); assert.equal((await db.query('SELECT count(*)::int AS c FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [t.customer, t.contractor])).rows[0].c, 1);
    t = await pair(true);
    const haveMeter = await meter(t.customer);
    r = await race({ who: t.customer, sql: BLOCK, params: [t.contractor] }, { who: t.customer, sql: INVITE, params: [t.req, t.contractor] });
    assert.equal(r.outA, 'ok'); assert.deepEqual(r.outB, named('23514', 'invitation_blocked'));
    assert.deepEqual(await invitations(t.req), [], 'block first: no invitation row'); assert.equal(await meter(t.customer), haveMeter, 'and no meter spent');
    assert.equal((await inbox(t.contractor)).filter((x) => x.title === 'دعوة لتقديم عرض').length, 0, 'and no invitation notice');
  });

  test('K10 (his own block): an invitation and the contractor\'s block of the customer: invitation first, both stand; block first, the invitation is refused `invitation_blocked_them`', async () => {
    let t = await pair(true);
    let r = await race({ who: t.customer, sql: INVITE, params: [t.req, t.contractor] }, { who: t.contractor, sql: BLOCK, params: [t.customer] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.equal((await invitations(t.req)).length, 1);
    t = await pair(true);
    r = await race({ who: t.contractor, sql: BLOCK, params: [t.customer] }, { who: t.customer, sql: INVITE, params: [t.req, t.contractor] });
    assert.equal(r.outA, 'ok'); assert.deepEqual(r.outB, named('23514', 'invitation_blocked_them'));
    assert.deepEqual(await invitations(t.req), []);
  });

  test('K10-1 (the review): an invitation that queues behind the contractor\'s OPEN account deletion reads the directory AGAIN once it holds his account, so it does not invite a deleted account: refused `invitation_contractor_shown`, no row', async () => {
    const t = await pair(true);
    const r = await race({ who: t.contractor, owner: true, sql: 'SELECT account_delete($1)', params: [t.contractor] }, { who: t.customer, sql: INVITE, params: [t.req, t.contractor] });
    assert.equal(r.outA, 'ok'); assert.deepEqual(r.outB, named('23503', 'invitation_contractor_shown'));
    assert.ok((await db.query('SELECT deleted_at IS NOT NULL AS g FROM accounts WHERE id = $1', [t.contractor])).rows[0].g, 'CONTROL: the deletion committed');
    assert.deepEqual(await invitations(t.req), [], 'no invitation row for a deleted account');
  });

  test('K10-1 (a suspension in flight, the same shape): an invitation that queues behind the contractor\'s open SUSPENSION is refused `invitation_contractor_shown` once it commits, no row', async () => {
    const t = await pair(true);
    const r = await race({ who: t.contractor, owner: true, sql: "UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '7 days' WHERE id = $1", params: [t.contractor] }, { who: t.customer, sql: INVITE, params: [t.req, t.contractor] });
    assert.equal(r.outA, 'ok'); assert.deepEqual(r.outB, named('23503', 'invitation_contractor_shown'));
    assert.deepEqual(await invitations(t.req), []);
  });

  test('K10 (where the lock sits): an invitation that names an account the directory does NOT show locks nobody: it is refused `invitation_contractor_shown` AT ONCE while another transaction holds that account\'s row, and does not queue behind it', async () => {
    const t = await pair(true), hidden = await mk('حساب لا يظهر في الدليل', false);       // a customer-only account: no contractor profile, so not in the directory
    const holder = await connect(OWNER_URL), cb = await connect(APP_URL);
    try {
      await holder.query('BEGIN'); await holder.query("UPDATE accounts SET about_me = 'تعديل مفتوح' WHERE id = $1", [hidden]);      // its row held FOR NO KEY UPDATE, uncommitted
      await begin(cb, t.customer);
      const going = cb.query(INVITE, [t.req, hidden]).then(() => 'ok', failed);
      const settled = await Promise.race([going, sleep(1500).then(() => 'still waiting')]);
      assert.notEqual(settled, 'still waiting', 'the invitation queued behind a lock on an account the directory does not show: the lock is taken before the directory is asked');
      assert.deepEqual(settled, named('23503', 'invitation_contractor_shown'));
    } finally { await holder.query('ROLLBACK').catch(() => {}); await cb.query('ROLLBACK').catch(() => {}); await holder.end(); await cb.end(); }
  });

  test('F2 (no deadlock, six rounds fired together): an offer, an invitation and a block of one pair started at once settle without a 40P01', async () => {
    for (let i = 0; i < 6; i++) {
      const t = await pair(true);
      const cs = [await connect(APP_URL), await connect(APP_URL), await connect(APP_URL)];
      try {
        await begin(cs[0], t.contractor); await begin(cs[1], t.customer); await begin(cs[2], t.customer);
        const go = async (c, fn) => { const o = await fn(c).then(() => 'ok', failed); await c.query(o === 'ok' ? 'COMMIT' : 'ROLLBACK'); return o; };
        const outs = await Promise.all([go(cs[0], (c) => sendOffer(c, t.contractor, t.req)), go(cs[1], (c) => c.query(INVITE, [t.req, t.contractor])), go(cs[2], (c) => c.query(BLOCK, [t.contractor]))]);
        for (const o of outs) assert.ok(o === 'ok' || (o.code !== '40P01' && ['apply_blocked', 'invitation_blocked'].includes(o.constraint)), `round ${i}: ${JSON.stringify(o)}`);
      } finally { for (const c of cs) { await c.query('ROLLBACK').catch(() => {}); await c.end(); } }
      // whatever order they ran in, the offer is not left pending beside the block
      assert.ok((await offersOf(t.req, t.contractor)).every((o) => o.status !== 'pending'), `round ${i}: no pending offer beside the block`);
    }
  });
});

describe('0529 G2 the two functions', () => {
  test('G2: the gate\'s function is nobody\'s and the door is the app\'s alone; the gate is still a BEFORE INSERT trigger', async () => {
    const acl = (await db.query("SELECT proname, proacl::text AS a FROM pg_proc WHERE proname IN ('trg_applications_gate', 'request_invite') ORDER BY 1")).rows;
    assert.match(acl.find((r) => r.proname === 'trg_applications_gate').a, /^\{mokawlon_owner=X\/mokawlon_owner\}$/);
    assert.match(acl.find((r) => r.proname === 'request_invite').a, /mokawlon_app=X/); assert.ok(!/mokawlon_worker|mokawlon_ro|,=/.test(acl.find((r) => r.proname === 'request_invite').a));
    const trg = (await db.query("SELECT pg_get_triggerdef(oid) AS d FROM pg_trigger WHERE tgname = 'applications_gate'")).rows[0].d;
    assert.match(trg, /BEFORE INSERT ON public\.applications/);
  });
});
