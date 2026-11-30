// منصة مقاولون — 0528 (offrw, BL5a): the contractor's notice of an offer a block ended (S11) calls a project that has no text «مشروع», no longer «هذا المشروع» (the owner, 30 Nov 2026, «1-a»).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every write goes through the doors as the app role, signed in, in a transaction of its own (the way production makes it): the block is the block's own INSERT, so `trg_blocks_tell` runs, and the notices are read in
// the RECEIVER's `notifications` after it (never an ETL write, where every notice is skipped by design and a «tells nobody» or «says this» assertion stays green for the wrong reason). The loader is the control.
// The owner's WORDS are spelled out whole in this file, never built from the migration's pieces: a restated body that drifted would otherwise be read back as the answer.
//
//   B   the blank project: the contractor's pending offer ends and he reads «تم إلغاء عرضك على مشروع بسبب حظر {first name} لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع» (empty, spaces only, a newline and a tab alike).
//   V   a live visit (proposed, confirmed) puts «، وأُلغيت المعاينة» where 0525 puts it, for a blank project and for a labelled one.
//   L   a project WITH text is still «مشروع "…"» (cut at a word past 40 characters, as before), and a notice of each kind in one block reads its own project.
//   C   the customer's own notice (S14) is untouched: «أحد مشاريعك» for a blank project, «مشروع "…"» for a labelled one, with and without the visit clause; the plural notice (S15) carries no project word.
//   A   the app reads the same words: the contractor's inbox as core serves it.
//   F   the function: the live body holds the new constant and no longer the old one; owner, SECURITY DEFINER, search_path, the grants and the trigger binding are what 0525 left.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myNotifications } from '../../core/src/notifications.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p528-${process.pid}-`;
let db, app, n = 0;
const session = {};

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who, session[who] ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asQueryer = (c) => ({ query: async (sql, params = []) => ({ rows: (await c.query(sql, [...params])).rows }) });
/** The inbox as the app reads it: one transaction of `who`, core's own reader. */
const k1 = async (who) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return (await myNotifications(asQueryer(app), { limit: 50 })).items;
  } finally { await app.query('ROLLBACK'); }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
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
const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const DETAILS = 'بناء فيلا دورين مع ملحق';
/** A published, open project of `customer`. */
const project = async (customer, details = DETAILS) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, $3, 'open'::request_status, now(), now()) RETURNING id`,
  [customer, `${TAG}${++n}`, details])).rows[0].id;
const day = async (d) => (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [d])).rows[0].d;
const offer = async (req, contractor, price = 150000) => (await db.query(
  `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on) VALUES ($1, $2, 'عرض بسعر مناسب وتنفيذ متقن', $3, $3, $4, $5) RETURNING id`,
  [req, contractor, price, await day(10), await day(40)])).rows[0].id;
/** A customer (first name «سالم»), a contractor, an open project with `details` and the contractor's pending offer. */
async function talk(details = DETAILS, o = {}) {
  const customer = await mk(o.customerName ?? 'سالم الحربي', false), contractor = await mk(o.contractorName ?? 'مؤسسة البناء الحديث');
  const req = await project(customer, details);
  return { customer, contractor, req, q: await offer(req, contractor) };
}
const BLOCK = 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)';
const block = (who, whom) => asApp(who, BLOCK, [whom]);
const inbox = async (who) => (await db.query(
  `SELECT title, body, actor_id, target_type::text AS target_type, target_id, application_id, by_system, type::text AS type FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
const plantVisit = (q, by, status) => inEtl("UPDATE applications SET visit_status = $2::visit_status, visit_at = now() + interval '3 days', visit_proposed_by = $3 WHERE id = $1", [q, status, by]);
const status = async (q) => (await db.query('SELECT status::text AS s, visit_status::text AS v, closed_by_block_at IS NOT NULL AS by_block FROM applications WHERE id = $1', [q])).rows[0];

// The owner's words, whole. S10/S12 are the titles; S11 is the contractor's body, S14 the customer's.
const S10 = 'تم إلغاء عرضك بسبب الحظر', S12 = 'تم إلغاء عرض بسبب الحظر', S13 = 'تم إلغاء عروض بسبب الحظر';
const BLANK_S11 = 'تم إلغاء عرضك على مشروع بسبب حظر سالم لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const BLANK_S11_VISIT = 'تم إلغاء عرضك على مشروع بسبب حظر سالم لك، وأُلغيت المعاينة، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const LABELLED_S11 = 'تم إلغاء عرضك على مشروع "بناء فيلا دورين مع ملحق" بسبب حظر سالم لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const LABELLED_S11_VISIT = 'تم إلغاء عرضك على مشروع "بناء فيلا دورين مع ملحق" بسبب حظر سالم لك، وأُلغيت المعاينة، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const S14_TAIL = '. لن يعود العرض إن ألغيت الحظر، ولا يمكن دعوة هذا الحساب إلى هذا المشروع مرة أخرى';

/** After a block the contractor's inbox holds exactly one notice, the offer's (S10 + body), told by the system and for that offer. */
async function contractorReads(t, body) {
  const rows = await inbox(t.contractor);
  assert.equal(rows.length, 1, 'ONE notice reaches the contractor: the offer\'s (the anonymous «تم حظرك» is only for a block that ended no offer)');
  assert.equal(rows[0].title, S10);
  assert.equal(rows[0].body, body);
  assert.equal(rows[0].type, 'applicationUpdate');
  assert.equal(rows[0].target_type, 'request'); assert.equal(rows[0].target_id, t.req); assert.equal(rows[0].application_id, t.q);
  assert.equal(rows[0].actor_id, null); assert.equal(rows[0].by_system, true);
  return rows[0];
}

// =====================================================================================================================================
describe('0528 B: a project with no text is «مشروع» to the contractor whose offer a block ended', () => {
  test('B: blank details: the offer ends, closed for good, and the contractor reads «على مشروع بسبب حظر سالم لك»', async () => {
    const t = await talk('');
    await block(t.customer, t.contractor);
    assert.deepEqual(await status(t.q), { s: 'rejected', v: 'none', by_block: true }, 'CONTROL: the block ended the offer');
    await contractorReads(t, BLANK_S11);
  });

  test('B: every blank is blank: spaces only, a newline and a tab, a no-break space', async () => {
    for (const details of ['   ', '\n', '\t \n', ' ']) {
      const t = await talk(details);
      const stored = (await db.query('SELECT nullif(notice_cut(app_trim(details), 40), \'\') IS NULL AS blank FROM requests WHERE id = $1', [t.req])).rows[0].blank;
      assert.equal(stored, true, `CONTROL: ${JSON.stringify(details)} is a project with no text to the notice`);
      await block(t.customer, t.contractor);
      await contractorReads(t, BLANK_S11);
    }
  });

  test('B: it never again says «على هذا المشروع بسبب» (the old fallback), and the tail is the one the owner approved', async () => {
    const t = await talk('');
    await block(t.customer, t.contractor);
    const body = (await inbox(t.contractor))[0].body;
    assert.ok(!body.includes('على هذا المشروع بسبب'), body);
    assert.ok(!body.includes('المشروع بسبب'), 'nor «المشروع» with the article, in front of the reason');
    assert.ok(body.endsWith('، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع'), 'the tail is unchanged');
  });
});

describe('0528 V: the visit clause sits where 0525 put it', () => {
  test('V: a blank project with a visit proposed or confirmed: «لك، وأُلغيت المعاينة، فلا يمكن»', async () => {
    for (const visit of ['proposed', 'confirmed']) {
      const t = await talk('');
      await plantVisit(t.q, t.contractor, visit);
      await block(t.customer, t.contractor);
      assert.equal((await status(t.q)).v, 'none', `CONTROL: the ${visit} visit ended`);
      await contractorReads(t, BLANK_S11_VISIT);
    }
  });

  test('V: a labelled project with a live visit: the clause is there too, and the label is kept', async () => {
    const t = await talk();
    await plantVisit(t.q, t.customer, 'proposed');
    await block(t.customer, t.contractor);
    await contractorReads(t, LABELLED_S11_VISIT);
  });
});

describe('0528 L: a project with text is still «مشروع "…"»', () => {
  test('L: details «بناء فيلا دورين مع ملحق»: the label is quoted, as before', async () => {
    const t = await talk();
    await block(t.customer, t.contractor);
    await contractorReads(t, LABELLED_S11);
  });

  test('L: details longer than 40 characters are cut at a word and marked, as before', async () => {
    const t = await talk('هذه الوصف طويل جداً ' + 'كلمة '.repeat(20));
    await block(t.customer, t.contractor);
    const label = (await db.query('SELECT notice_cut(app_trim(details), 40) AS l FROM requests WHERE id = $1', [t.req])).rows[0].l;
    assert.ok(label.endsWith('…') && label.length <= 41, `CONTROL: the label is cut at a word: ${label}`);
    await contractorReads(t, `تم إلغاء عرضك على مشروع "${label}" بسبب حظر سالم لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع`);
  });

  test('L: one contractor, two projects of the customer, one blank and one labelled: each notice reads its own project', async () => {
    const customer = await mk('سالم الحربي', false), contractor = await mk('مؤسسة البناء الحديث');
    const blank = await project(customer, ''), labelled = await project(customer, DETAILS);
    const qb = await offer(blank, contractor), ql = await offer(labelled, contractor);
    await block(customer, contractor);
    const rows = await inbox(contractor);
    assert.equal(rows.length, 2, 'one notice per ended offer');
    const byApp = Object.fromEntries(rows.map((r) => [r.application_id, r]));
    assert.equal(byApp[qb].body, BLANK_S11); assert.equal(byApp[ql].body, LABELLED_S11);
    assert.equal(byApp[qb].target_id, blank); assert.equal(byApp[ql].target_id, labelled);
  });
});

describe('0528 C: the customer\'s own notice is not S11\'s fallback', () => {
  test('C: a blank project: the customer still reads «على أحد مشاريعك» (S14), with and without the visit clause', async () => {
    const t = await talk('');
    await block(t.customer, t.contractor);
    const rows = await inbox(t.customer);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, S12);
    assert.equal(rows[0].body, `تم إلغاء عرض مؤسسة البناء الحديث على أحد مشاريعك بسبب حظرك لهذا الحساب${S14_TAIL}`);
    assert.equal(rows[0].target_type, 'request'); assert.equal(rows[0].target_id, t.req); assert.equal(rows[0].application_id, t.q);
    assert.equal(rows[0].actor_id, null); assert.equal(rows[0].by_system, true);

    const v = await talk('', { contractorName: 'مقاول الأعمال' });
    await plantVisit(v.q, v.contractor, 'confirmed');
    await block(v.customer, v.contractor);
    assert.equal((await inbox(v.customer))[0].body, `تم إلغاء عرض مقاول الأعمال على أحد مشاريعك بسبب حظرك لهذا الحساب، وأُلغيت المعاينة${S14_TAIL}`);
  });

  test('C: a labelled project: the customer reads «مشروع "…"» (S14), with and without the visit clause', async () => {
    const t = await talk();
    await block(t.customer, t.contractor);
    assert.equal((await inbox(t.customer))[0].body, `تم إلغاء عرض مؤسسة البناء الحديث على مشروع "${DETAILS}" بسبب حظرك لهذا الحساب${S14_TAIL}`);
    const v = await talk(DETAILS, { contractorName: 'مقاول الأعمال' });
    await plantVisit(v.q, v.contractor, 'proposed');
    await block(v.customer, v.contractor);
    assert.equal((await inbox(v.customer))[0].body, `تم إلغاء عرض مقاول الأعمال على مشروع "${DETAILS}" بسبب حظرك لهذا الحساب، وأُلغيت المعاينة${S14_TAIL}`);
  });

  test('C: two offers, one blank: the customer is told ONCE for the block (S13/S15), which names no project', async () => {
    const customer = await mk('سالم الحربي', false), contractor = await mk('مؤسسة البناء الحديث');
    const blank = await project(customer, ''), labelled = await project(customer, DETAILS);
    await offer(blank, contractor); await offer(labelled, contractor);
    await block(customer, contractor);
    const rows = await inbox(customer);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, S13);
    assert.equal(rows[0].body, 'تم إلغاء عروض مؤسسة البناء الحديث على مشاريعك بسبب حظرك لهذا الحساب. لن تعود العروض إن ألغيت الحظر، ولا يمكن دعوة هذا الحساب إلى هذه المشاريع مرة أخرى');
  });
});

describe('0528 A: the app reads the same words', () => {
  test('A: the contractor\'s inbox as core serves it holds the body, for a blank project and a labelled one', async () => {
    const t = await talk(''), u = await talk(DETAILS);
    await block(t.customer, t.contractor); await block(u.customer, u.contractor);
    const a = (await k1(t.contractor)).find((x) => x.title === S10), b = (await k1(u.contractor)).find((x) => x.title === S10);
    assert.equal(a?.body, BLANK_S11); assert.equal(b?.body, LABELLED_S11);
  });
});

describe('0528 F: the function is the one 0525 left, with one word changed', () => {
  test('F: the live body holds the new constant and no longer the old; the migration says so too', async () => {
    const def = (await db.query("SELECT pg_get_functiondef('trg_blocks_tell'::regproc) AS d")).rows[0].d;
    assert.match(def, /no_text_ constant text := 'مشروع';/);
    assert.ok(!def.includes("no_text_ constant text := 'هذا المشروع'"), 'the old constant is gone from the live body');
    assert.ok(def.includes('«مشروع»') && def.includes('30 Nov 2026') && def.includes('1-a'), 'the comment above it names the owner\'s answer');
    const dir = new URL('../migrations/', import.meta.url);
    const file = readdirSync(dir).find((f) => f.endsWith('_the_contractors_block_notice_calls_a_project_with_no_text_a_project.sql'));
    assert.ok(file, 'the migration file is there');
    assert.match(readFileSync(new URL(file, dir), 'utf8'), /no_text_ constant text := 'مشروع';/);
  });

  test('F: owner, SECURITY DEFINER, search_path, no EXECUTE for anybody but the owner, and the trigger still bound', async () => {
    const p = (await db.query(
      `SELECT pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig, p.proacl::text AS acl, p.prorettype::regtype::text AS ret, l.lanname
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = 'trg_blocks_tell'::regproc`)).rows[0];
    assert.equal(p.owner, 'mokawlon_owner'); assert.equal(p.prosecdef, true); assert.deepEqual(p.proconfig, ['search_path=public']);
    assert.equal(p.ret, 'trigger'); assert.equal(p.lanname, 'plpgsql');
    assert.equal(p.acl, '{mokawlon_owner=X/mokawlon_owner}', 'PUBLIC, the app, the worker and analytics hold no EXECUTE');
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro', 'public']) {
      const can = role === 'public'
        ? (await db.query("SELECT has_function_privilege('public', 'trg_blocks_tell()'::regprocedure, 'EXECUTE') AS c")).rows[0].c
        : (await db.query('SELECT has_function_privilege($1, \'trg_blocks_tell()\'::regprocedure, \'EXECUTE\') AS c', [role])).rows[0].c;
      assert.equal(can, false, `${role} cannot execute it`);
    }
    const trg = (await db.query(`SELECT tgname, tgrelid::regclass::text AS tbl, pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgfoid = 'trg_blocks_tell'::regproc AND NOT tgisinternal`)).rows;
    assert.deepEqual(trg.map((x) => [x.tgname, x.tbl]), [['blocks_tell', 'blocks']]);
    assert.match(trg[0].def, /AFTER INSERT OR DELETE ON (public\.)?blocks FOR EACH ROW EXECUTE FUNCTION trg_blocks_tell\(\)/);
  });

  test('F (the loader is the control): a block written by the loader tells nobody, and nothing of S11 is written', async () => {
    const t = await talk('');
    const have = (await inbox(t.contractor)).length;
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.customer, t.contractor]);
    assert.equal((await inbox(t.contractor)).length, have, 'ETL mode: every notice is skipped by design');
    assert.equal((await status(t.q)).s, 'pending', 'and the loader ends no offer');
  });
});
