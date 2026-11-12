// منصة مقاولون — 0420 (M-SELF): a moderator who decides on their OWN project, property advertisement, goods listing or announcement is told
// the decision too, in the words anybody else gets, with no actor (the owner, 12 Nov 2026, first-hand: «send notifation»).
// What each door now does is asserted where its fixtures live, in the cases that used to say the opposite: 0243 (a listing), 0249 (a property),
// 0252 (an announcement), 0264 (a project). This file holds the rest:
//   M1  the four doors are 0408's statements with the COUNTED changes (0301's method, file against file), and the installed text is the last word;
//   M2  the grants are as 0408 left them: the application role alone, never PUBLIC, the worker or the read-only role.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_moderators_own_project_or_advert_is_told_its_decision.sql'));
const SIGS = {
  request_review: 'request_review(uuid,request_status,text)',
  ad_review: 'ad_review(uuid,moderation_status,text,integer)',
  listing_review: 'listing_review(uuid,moderation_status,text,integer)',
  property_review: 'property_review(uuid,moderation_status,text,integer)',
};

// ---- the counted changes: [from, to] — each `from` is in 0408's statement exactly once. Written here apart from the generator. --------------
const M = {
  request_review: [
    [`  -- The customer, unless the moderator is deciding on their own project (0243).
  IF r.customer_id <> me THEN
    IF p_status = 'open' THEN
      body_ := 'مشروعك "' || excerpt || '" ظاهر الآن للمقاولين، وسيصلك عرض قريبًا';
    ELSIF note_ <> '' THEN
      excerpt := CASE WHEN length(r.details) > 30 THEN left(r.details, 30) || '…' ELSE r.details END;
      body_ := 'مشروعك "' || excerpt || '": '
               || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
    ELSE
      body_ := 'مشروعك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
    END IF;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (r.customer_id, 'moderation',
            CASE WHEN p_status = 'open' THEN 'تم نشر مشروعك' ELSE 'لم يتم نشر مشروعك' END,
            body_, 'request', p_id, me, true);
  END IF;
`,
     `  -- The customer, the moderator too when the project is their own (0420; the owner, 12 Nov 2026: «send notifation»): 0243 left
  -- them out. A notice never names its receiver as its actor (notifications_check): then none.
  IF p_status = 'open' THEN
    body_ := 'مشروعك "' || excerpt || '" ظاهر الآن للمقاولين، وسيصلك عرض قريبًا';
  ELSIF note_ <> '' THEN
    excerpt := CASE WHEN length(r.details) > 30 THEN left(r.details, 30) || '…' ELSE r.details END;
    body_ := 'مشروعك "' || excerpt || '": '
             || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
  ELSE
    body_ := 'مشروعك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (r.customer_id, 'moderation',
          CASE WHEN p_status = 'open' THEN 'تم نشر مشروعك' ELSE 'لم يتم نشر مشروعك' END,
          body_, 'request', p_id, nullif(me, r.customer_id), true);
`]],
  ad_review: [
    [`  -- A moderator deciding on their own announcement already knows.
  IF row_.publisher_id = me THEN RETURN 'decided'; END IF;
`,
     `  -- A moderator deciding on their own announcement is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
`],
    [`  VALUES (row_.publisher_id, 'moderation', title_, body_, 'sponsoredAd', p_id, me, true);
`,
     `  VALUES (row_.publisher_id, 'moderation', title_, body_, 'sponsoredAd', p_id, nullif(me, row_.publisher_id), true);
`]],
  listing_review: [
    [`  -- A moderator deciding on their own listing already knows (Firebase did this too).
  IF row_.owner_id = me THEN RETURN 'decided'; END IF;
`,
     `  -- A moderator deciding on their own listing is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
`],
    [`  VALUES (row_.owner_id, 'moderation', title_, body_, 'listing', p_id, me, true);
`,
     `  VALUES (row_.owner_id, 'moderation', title_, body_, 'listing', p_id, nullif(me, row_.owner_id), true);
`]],
  property_review: [
    [`  -- A moderator deciding on their own advertisement already knows (Firebase did this too).
  IF row_.owner_id = me THEN RETURN 'decided'; END IF;
`,
     `  -- A moderator deciding on their own advertisement is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
`],
    [`  VALUES (row_.owner_id, 'moderation', title_, body_, 'property', p_id, me, true);
`,
     `  VALUES (row_.owner_id, 'moderation', title_, body_, 'property', p_id, nullif(me, row_.owner_id), true);
`]],
};

/** Every body `file` gives the function `name`: the text between the dollar quotes of each `CREATE [OR REPLACE] FUNCTION [public.]name(`. */
const bodies = (file, name) => {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  const out = [];
  for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
    assert.ok(open, `${file}: no body found after ${name}(`);
    const start = m.index + open.index + open[0].length;
    const end = sql.indexOf(open[1], start);
    assert.ok(end > start, `${file}: the body of ${name} is not closed`);
    out.push(sql.slice(start, end));
  }
  return out;
};
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;
const apply = (name, body, subs) => {
  let out = body;
  for (const [from, to] of subs) {
    assert.equal(occurrences(out, from), 1, `${name}: «${from.slice(0, 70)}» is in the previous body ${occurrences(out, from)} time(s), the list says 1`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, body, `${name}: the changes changed nothing`);
  return out;
};

let db;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: databaseUrl() }); await db.connect();
});
after(async () => { await db?.end(); });

describe('M1 the four doors are 0408\'s with the counted changes, and the installed text is the migrations\' last word', () => {
  test('the migration restates the four doors and nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]);
    assert.deepEqual(defined.sort(), Object.keys(M).sort());
    // No door returns before the notice for its own item any more, and each names no actor for its own receiver (the bodies, not the header).
    const code = Object.keys(M).map((n) => bodies(FILE, n).join('')).join('');
    assert.doesNotMatch(code, /= me THEN RETURN 'decided'/);
    assert.doesNotMatch(code, /customer_id <> me THEN/);
    assert.equal(occurrences(code, 'nullif(me, '), 4);
  });

  for (const [name, subs] of Object.entries(M)) {
    test(`${name}: the migration's body is 0408's with the changes; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `${name} has no earlier definition in the migrations`);
      assert.equal(earlier.file, '0408_a_decision_on_a_project_or_an_advert_is_a_moderation_notice.sql');
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], apply(name, earlier.body, subs), `${name}: ${FILE} is not ${earlier.file}'s body plus the listed changes — the restatement changed something else`);
      const last = lastDefinition(name, FILES);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
      assert.equal(rows.length, 1, `${name}: exactly one definition is installed`);
      assert.equal(rows[0].prosrc, last.body, `${name}: the installed text is not the last migration's (${last.file})`);
    });
  }
});

describe('M2 the grants are as 0408 left them', () => {
  test('each door: a security definer of the owner with search_path = public, executable by the application role alone', async () => {
    for (const sig of Object.values(SIGS)) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [sig]);
      assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: true, worker: false, ro: false, public: false }, sig);
    }
  });
});
