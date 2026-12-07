// منصة مقاولون — 0339: a blank is what either client trims. `app_trim` removes the set the app's Dart trim() and the
// site's JavaScript trim() remove; the reviews doors trim, and test for blank, by it; and every other function that
// still trims by the space alone, in any spelling, is listed, so a new one fails and the list only shrinks.
//
// F3's answer over HTTP (a blank reply a 400, not a 500) is held in backend/api/test/reviews.db.test.ts.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { customer: '+966552160352', contractor: '+966552160353' };
let db, app, ids = {};
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  ids.customer = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'عميل', true) RETURNING id", [PH.customer])).rows[0].id;
  ids.contractor = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مقاول', true) RETURNING id", [PH.contractor])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.contractor]);
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return e.constraint ?? e.code; } };
let n = 0;
/** A hire through the doors (0271's test's way), ended by the customer's completion (a hire is rated once it has
 *  ended, 0389), and the customer's review of it: the review a reply answers. */
const reviewed = async (body = 'عمل متقن') => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `t0339-${++n}-${Date.now()}`])).rows[0].id;
  const q = (await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id",
    [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await finishAsHistory(db, req);   // an ended hire, as history (0491)
  return (await asApp(ids.customer, 'SELECT review_write($1, $2, 4.5, $3, NULL) AS id', [ids.contractor, req, body])).rows[0].id;
};
const reply = (review, text) => asApp(ids.contractor, 'SELECT review_reply($1, $2) AS at', [review, text]);

describe('0339 app_trim is the set the clients trim', () => {
  test('every code point of the Basic Multilingual Plane it trims to nothing is one JavaScript\'s trim() removes, or U+0085, which Dart\'s removes too', async () => {
    const js = [];
    for (let c = 1; c < 0x10000; c++) if ((c < 0xd800 || c > 0xdfff) && String.fromCharCode(c).trim() === '') js.push(c);
    assert.equal(js.length, 25, 'CONTROL: this runtime\'s trim() removes 25');
    const { rows } = await db.query(
      "SELECT c FROM generate_series(1, 65535) c WHERE (c < 55296 OR c > 57343) AND app_trim(chr(c)) = '' ORDER BY c");
    assert.deepEqual(rows.map((r) => r.c), [...js, 0x85].sort((a, b) => a - b));
  });

  test('both ends only, and NULL stays NULL, as btrim', async () => {
    const { rows: [r] } = await db.query("SELECT app_trim(U&'\\00A0 a\\0009b \\3000') AS v, app_trim(NULL) IS NULL AS n");
    assert.deepEqual([r.v, r.n], ['a\tb', true]);
  });

  // A sql body is parsed at the call, under the caller's settings: a U&'…' constant is refused with this one off. On a
  // NEW connection, set before its first call: a connection that has already called app_trim keeps the body it parsed
  // then (Postgres 18 caches a sql function's plan per session), so turning the setting off there tests nothing.
  test('the same with standard_conforming_strings off, on a connection that has not called it yet', async () => {
    const fresh = new pg.Client({ connectionString: OWNER_URL });
    await fresh.connect();
    try {
      await fresh.query('SET standard_conforming_strings = off');
      const { rows: [r] } = await fresh.query(
        "SELECT current_setting('standard_conforming_strings') AS s, app_trim(chr(12288) || 'a' || chr(133) || chr(65279)) AS v");
      assert.deepEqual([r.s, r.v], ['off', 'a']);
    } finally { await fresh.end(); }
  });
});

describe('0339 the reviews doors trim and refuse by it', () => {
  test('a reply of a newline and a tab, of spaces, or of an ideographic space is refused as blank, and nothing is stored', async () => {
    const id = await reviewed();
    for (const blank of ['\n\t', '   ', '　', ' \n']) assert.equal(await refusalOf(() => reply(id, blank)), 'reply_required', JSON.stringify(blank));
    assert.equal((await db.query('SELECT reply FROM reviews WHERE id = $1', [id])).rows[0].reply, null);
  });

  test('a reply wrapped in what the clients trim is stored without it', async () => {
    const id = await reviewed();
    await reply(id, ' 　شكرًا لك\n\t');
    assert.equal((await db.query('SELECT reply FROM reviews WHERE id = $1', [id])).rows[0].reply, 'شكرًا لك');
  });

  test('a review\'s body is trimmed by the same set', async () => {
    const id = await reviewed(' عمل متقن ');
    assert.equal((await db.query('SELECT body FROM reviews WHERE id = $1', [id])).rows[0].body, 'عمل متقن');
  });
});

describe('0339 the functions that still trim by the space alone', () => {
  // Read from the installed definitions, every call's arguments counted at the top level of its parentheses. Each
  // batch that moves a function to app_trim takes it off this list; a new trim by the space alone fails here, in any
  // spelling a definition can call it by: btrim, ltrim or rtrim with one argument, or SQL's
  // trim([both | leading | trailing] [FROM] x) naming no characters (none before FROM, and no second argument); in
  // any case, with a schema, with a comment between the name and its parenthesis, or as a quoted name ("btrim",
  // lower case: a quoted name is exact). The review's first form read `btrim(` alone, so `ltrim(x)` or
  // `trim(both from x)` in a new function passed unlisted. A call built as a string and EXECUTEd is a string here,
  // and is not read.
  // 0489: application_round left this list: its names and messages are read through app_trim.
  // 0521: application_decide, request_complete_tells_contractor, request_set_open and request_withdraw_tells_applicants left this list: the customer is named through notice_first_name (app_trim).
  // 0521 (B7 review B, NIT): application_visit and application_withdraw left it too: the contractor's name in their notices is read through app_trim, as every other notice's.
  // 0544: plan_accept left it, dropped with the payment plan (pathwalk D5b).
  const STILL = [
    'account_suspend', 'account_unsuspend', 'ad_review',
    'complaint_appeal', 'complaint_attach', 'complaint_decide', 'complaint_open', 'complaint_register',
    'complaint_respond', 'complaint_withdraw', 'content_view', 'listing_review', 'message_post', 'message_preview',
    'parse_loose_price', 'property_review', 'push_message_job', 'quote_filed_tells_customer',
    'request_complete', 'request_edit_tells_applicants', 'request_review',
    'verification_decide', 'verification_submit',
  ];
  // The definition with its comments gone and each string or quoted name emptied ('' and ""): a call written inside
  // either is not one, and a comma, a parenthesis or a FROM inside one does not move the count. E'' strings keep
  // their backslash escapes; $tag$ quotes are strings. A quoted name that IS one of the three functions is kept, as
  // its bare name, so "btrim"(x) is read as the call it is.
  const code = (src) => {
    let out = '', i = 0;
    while (i < src.length) {
      const c = src[i];
      if (src.startsWith('--', i)) { const j = src.indexOf('\n', i); i = j < 0 ? src.length : j; continue; }
      if (src.startsWith('/*', i)) {
        let d = 1; i += 2;
        while (i < src.length && d) {
          if (src.startsWith('/*', i)) { d++; i += 2; } else if (src.startsWith('*/', i)) { d--; i += 2; } else i++;
        }
        continue;
      }
      const tag = c === '$' && /^\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$/.exec(src.slice(i));
      if (tag) { const j = src.indexOf(tag[0], i + tag[0].length); i = j < 0 ? src.length : j + tag[0].length; out += "''"; continue; }
      if (c === "'" || c === '"') {
        const esc = c === "'" && /[eE]/.test(src[i - 1] ?? '') && !/\w/.test(src[i - 2] ?? '');
        let j = i + 1;
        for (; j < src.length; j++) {
          if (esc && src[j] === '\\') { j++; continue; }
          if (src[j] === c) { if (src[j + 1] === c) { j++; continue; } break; }
        }
        const name = src.slice(i + 1, j);
        out += c === '"' && /^[blr]trim$/.test(name) ? name : c + c; i = j + 1; continue;
      }
      out += c; i++;
    }
    return out;
  };
  const spaceOnly = (src) => {
    const s = code(src);
    let found = 0;
    for (const m of s.matchAll(/\b([blr]?trim)\s*\(/gi)) {
      let depth = 1, commas = 0, top = '', j = m.index + m[0].length;
      for (; j < s.length && depth; j++) {
        const c = s[j];
        if (c === '(') depth++; else if (c === ')') depth--;
        else if (depth === 1 && c === ',') commas++;
        if (depth === 1 && c !== '(') top += c;
      }
      if (commas) continue;   // the characters are named
      if (m[1].toLowerCase() !== 'trim') { found++; continue; }
      const from = /\bfrom\b/i.exec(top);
      if (!from || /^\s*(?:(?:both|leading|trailing)\s*)?$/i.test(top.slice(0, from.index))) found++;
    }
    return found;
  };
  test('exactly these', async () => {
    // Every function of public, not a prefilter on the raw text: a comment between the name and its parenthesis
    // hides the call from a pattern over the body, and the walker reads it once the comment is gone.
    const { rows } = await db.query(
      "SELECT p.proname, p.prosrc FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace");
    assert.ok(rows.some((r) => r.proname === 'app_trim') && rows.length > STILL.length,
      `CONTROL: the walk reads every function, app_trim's two-argument btrim among them (${rows.length})`);
    assert.deepEqual(rows.filter((r) => spaceOnly(r.prosrc) > 0).map((r) => r.proname).sort(), STILL);
  });
});
