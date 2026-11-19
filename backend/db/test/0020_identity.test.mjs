// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0020_identity.sql`.
//
// The first block is the one that matters most and is new here: a LEDGER over
// the live `users/{phone}` document. Every field the Dart model can read is
// listed as landing in a column, deferred to a named migration, or dropped
// with a reason — and a field that appears in the model and in none of those
// lists fails the test.
//
// That is the difference between "we think the schema is complete" and
// "nothing in the source has nowhere to go". It also catches the reverse: a
// field added to the app later cannot quietly have no home, because the ledger
// is read from the model rather than written down beside it.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

let db, app, columns;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  // Start from nothing. The fixtures below use fixed phone numbers, so a
  // second run would collide with the first — and `npm test` has to be
  // runnable twice without resetting the container. Reference data is not
  // reachable from `accounts`, so the cascade cannot touch the seed.
  // `accounts` does not reach these: signup tickets and rate limits carry no
  // foreign key to it by design — a limiter keyed on an IP has no account, and
  // a ticket exists precisely because there is not one yet.
  await db.query('TRUNCATE accounts, legacy_slugs, signup_tickets, rate_limits, otp_requests CASCADE');
  const { rows } = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'accounts'`);
  columns = new Set(rows.map((r) => r.column_name));
});
after(async () => { await db?.end(); await app?.end(); });

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0].v;

// ---------------------------------------------------------------------------

describe('every field of the user document has somewhere to go', () => {
  /** The fields `CompanyModel.fromJson` reads — the full document, not just the write shape. */
  const documentFields = () => {
    const dart = read('mobile-app/lib/data/models/company_model.dart');
    const from = /factory\s+\w+\.fromJson[\s\S]*?\n  \}/.exec(dart);
    assert.ok(from, 'CompanyModel.fromJson not found — renamed?');
    return new Set([...from[0].matchAll(/\[\s*'(\w+)'\s*\]/g)].map((m) => m[1]));
  };

  /** Document field -> the column in `accounts` that receives it. */
  const LANDS_HERE = {
    phone: 'phone',
    name: 'name',
    imageUrl: 'image_url',
    aboutMe: 'about_me',
    location: 'city_id',              // resolved; `location_raw` keeps what did not
    date: 'created_at',               // parsed; `legacy_date_text` keeps the stamp
    serial: 'legacy_serial',
    stars: 'legacy_stars',
    wasCustomer: 'signed_up_as',
    verificationStatus: 'verification_status',
    verifiedAt: 'verified_at',
    verificationNote: 'verification_note',
    nafathVerified: 'nafath_verified_at',   // boolean and stamp are one fact
    nafathVerifiedAt: 'nafath_verified_at',
    // Not document fields: the API adapter's keys (54b), read by `fromJson` from a card and
    // landing on the columns they came FROM — the uuid and the address (0020). A document
    // never carries them; `toJson` never writes them.
    apiId: 'id',
    slug: 'slug',
  };

  /** Document field -> the migration that takes it. */
  const DEFERRED = {
    services: '0030_contractors', jobsDone: '0030_contractors',
    hourlyRate: '0030_contractors', isAvailable: '0030_contractors',
    projects: '0030_contractors', comments: '0030_contractors',
    quoteResponses: '0030_contractors', quoteResponseMinutes: '0030_contractors',
    commulativeRating: '0030_contractors', ratingCount: '0030_contractors',
    ratingScore: '0030_contractors', criteriaAvg: '0030_contractors',
    jobsDoneCount: '0030_contractors',   // the API's count of `contractor_jobs_done` (54c); a document holds the list
    portfolioTotal: '0030_contractors',  // C2's count of `contractor_portfolio` (phone B2); `projects` is its first twelve
    whatsapp: '0030_contractors',        // C2's proved WhatsApp number, else the phone (phone B2); read, never written
    assessments: '0030_contractors',    // legacy embedded reviews, superseded by 0070
    goods: '0090_listings',             // the pre-migration embedded marketplace
    ratings: '0402_a_property_deal_is_rated_by_the_person_who_took_it', // S-R: GET /me's counts and averages of the three kinds, read from the counters table account_ratings; a document holds none
    overall: '0456_a_contractors_card_shows_the_overall_and_the_board_ranks_it_fairly', // C1's and C2's overall {count, avg}: contractor_profiles.rating_overall and rating_overall_count, kept by account_rating_add; a document holds none
    falVerified: '0484_a_publishers_licences_are_checked_at_rega', // GET /me's falVerified: account_fal_current(id), over account_fal_checks (0484), the «فال» mark on «حسابي» (19 Nov 2026); a document holds none
  };

  /** Document field -> why nothing stores it. */
  const DROPPED = {
    // Not a document field: the API adapter's mark that the model is C2's detail, the whole
    // public profile, so the profile page reads nothing more (contractorJsonFromApi with
    // `detail: true`; rev22, API-ONLY W-1). Said of a read, not stored; `toJson` never writes it.
    publicProfile: 'a read-side mark of C2\'s detail; no column holds it',
  };

  test('the ledger covers the document exactly', () => {
    const fields = documentFields();
    const unaccounted = [...fields].filter((f) =>
      !(f in LANDS_HERE) && !(f in DEFERRED) && !(f in DROPPED));
    assert.deepEqual(unaccounted, [],
      `these user-document fields have nowhere to go: ${unaccounted.join(', ')}`);
  });

  test('nothing in the ledger has been invented', () => {
    const fields = documentFields();
    const phantom = [...Object.keys(LANDS_HERE), ...Object.keys(DEFERRED), ...Object.keys(DROPPED)]
      .filter((f) => !fields.has(f));
    assert.deepEqual(phantom, [],
      `the ledger names fields the model does not read: ${phantom.join(', ')}`);
  });

  test('every column the ledger promises exists', () => {
    for (const [field, column] of Object.entries(LANDS_HERE)) {
      assert.ok(columns.has(column), `${field} was promised accounts.${column}`);
    }
    for (const extra of ['location_raw', 'legacy_date_text', 'name_folded'])
      assert.ok(columns.has(extra), `accounts.${extra}`);
  });

  test('the write shape the app sends is a subset of what we accept', () => {
    // `toJson` is narrower than `fromJson` on purpose: the server-owned fields
    // are absent, because including them made every profile save fail once a
    // contractor was verified.
    const dart = read('mobile-app/lib/data/models/company_model.dart');
    const toJson = /Map<String, dynamic> toJson\(\)[\s\S]*?\n  \}/.exec(dart)[0];
    const written = [...toJson.matchAll(/'(\w+)'\s*:/g)].map((m) => m[1]);
    for (const f of written) {
      assert.ok(f in LANDS_HERE || f in DEFERRED, `the app writes ${f} and nothing takes it`);
    }
  });
});

// ---------------------------------------------------------------------------

describe('an account is what it claims to be', () => {
  const mk = async (over = {}) => {
    const cols = { phone: `+96650${Math.floor(Math.random() * 1e7).toString().padStart(7, '0')}`,
                   name: 'مؤسسة الاختبار', ...over };
    const keys = Object.keys(cols);
    const { rows } = await db.query(
      `INSERT INTO accounts (${keys.join(',')}) VALUES (${keys.map((_, i) => `$${i + 1}`)}) RETURNING id`,
      Object.values(cols));
    return rows[0].id;
  };

  test('a phone must be E.164', async () => {
    await assert.rejects(() => mk({ phone: '0500000185' }), (e) => e.code === '23514');
    await assert.rejects(() => mk({ phone: '966500000185' }), (e) => e.code === '23514');
  });

  test('two accounts cannot hold one number', async () => {
    const phone = '+966555000111';
    await mk({ phone });
    await assert.rejects(() => mk({ phone }), (e) => e.code === '23505');
  });

  test('a city and its region must agree', async () => {
    const jeddah = await one("SELECT id AS v FROM cities WHERE name_ar = 'جدة'");
    const wrong = await one("SELECT id AS v FROM regions WHERE name_ar = 'الرياض'");
    // جدة is in مكـة المكرمة, so claiming الرياض must fail on the composite key.
    await assert.rejects(() => mk({ city_id: jeddah, region_id: wrong }),
      (e) => e.code === '23503');
  });

  test('a location is resolved or kept raw, never both', async () => {
    const riyadh = await one("SELECT id AS v FROM cities WHERE name_ar = 'الرياض'");
    await assert.rejects(() => mk({ city_id: riyadh, location_raw: 'الرياض' }),
      (e) => e.code === '23514');
    // The sentinel case: unresolved, kept as typed, and findable.
    const id = await mk({ location_raw: 'الكل' });
    assert.equal(await one('SELECT city_id AS v FROM accounts WHERE id = $1', [id]), null);
  });

  test('a pin outside the Kingdom is refused', async () => {
    await assert.rejects(() => db.query(
      `INSERT INTO accounts (phone, location) VALUES ('+966555000222', point(2.35, 48.85))`),
      (e) => e.code === '23514');   // Paris
  });

  test('verified means there is a moment it happened', async () => {
    await assert.rejects(() => mk({ verification_status: 'verified' }), (e) => e.code === '23514');
  });

  test('suspension detail cannot exist without a suspension', async () => {
    await assert.rejects(() => mk({ suspension_reason: 'إعلان مخالف' }), (e) => e.code === '23514');
  });

  test('the name folds for search, and finds a differently-spelled one', async () => {
    const id = await mk({ name: 'مؤسسة فوز المدنية الأولى' });
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM accounts WHERE id = $1 AND name_folded = ar_fold('مؤسسه فوز المدنيه الاولي')`,
      [id]), 1);
  });

  test('updated_at moves on its own', async () => {
    const id = await mk();
    const before = await one('SELECT updated_at AS v FROM accounts WHERE id = $1', [id]);
    await db.query("UPDATE accounts SET name = 'اسم جديد' WHERE id = $1", [id]);
    const after = await one('SELECT updated_at AS v FROM accounts WHERE id = $1', [id]);
    assert.ok(after > before);
  });
});

describe('server-owned columns are owned by the server', () => {
  for (const col of ['verification_status', 'verified_at', 'nafath_verified_at', 'phone',
                     'signed_up_as', 'suspended_at', 'is_canary', 'is_platform', 'slug', 'created_at',
                     'email_verified_at', 'terms_accepted_at', 'terms_version', 'privacy_accepted_at',
                     'privacy_version',
                     // 19c: the picture is written by `account_photo_set` from an upload the
                     // caller made and the store confirmed (0235) — never in a grant, so a
                     // handler bug cannot point it at somebody else's server.
                     'image_url', 'photo_upload_id']) {
    test(`the app role cannot UPDATE accounts.${col}`, async () => {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','accounts',$1,'UPDATE') AS v`, [col]), false);
    });
  }

  for (const col of ['name', 'about_me', 'city_id', 'email', 'locale']) {
    test(`but may UPDATE accounts.${col}`, async () => {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','accounts',$1,'UPDATE') AS v`, [col]), true);
    });
  }

  test('a handler cannot verify an account whatever its WHERE clause says', async () => {
    await assert.rejects(
      () => app.query("UPDATE accounts SET verification_status = 'verified' WHERE id = id"),
      (e) => e.code === '42501');
  });

  test('the analytics role never sees a phone number', async () => {
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_ro','accounts','phone','SELECT') AS v"), false);
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_ro','accounts','name','SELECT') AS v"), true);
  });

  test('and never sees the identity table at all', async () => {
    assert.equal(await one(
      "SELECT has_any_column_privilege('mokawlon_ro','account_identity','SELECT') AS v"), false);
  });
});

// ---------------------------------------------------------------------------

describe('sessions can be ended, which is the point of having them', () => {
  let account;
  before(async () => {
    account = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966555777888','جلسات') RETURNING id`)).rows[0].id;
  });

  const mkSession = async (over = {}) => (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, coalesce($2, gen_random_uuid()), sha256($3::bytea), now() + interval '90 days')
     RETURNING id, family_id`,
    [account, over.family ?? null, Buffer.from(over.token ?? String(Math.random()))])).rows[0];

  test('a refresh token is stored hashed, never in the clear', async () => {
    const s = await mkSession({ token: 'secret-token' });
    const stored = await one('SELECT encode(refresh_hash,\'hex\') AS v FROM sessions WHERE id = $1', [s.id]);
    assert.equal(stored.length, 64);
    assert.ok(!stored.includes(Buffer.from('secret-token').toString('hex')));
  });

  test('one token cannot be registered twice', async () => {
    await mkSession({ token: 'duplicate' });
    await assert.rejects(() => mkSession({ token: 'duplicate' }), (e) => e.code === '23505');
  });

  test('revoking needs a reason, and a reason needs a revocation', async () => {
    const s = await mkSession();
    await assert.rejects(() => db.query(
      'UPDATE sessions SET revoked_at = now() WHERE id = $1', [s.id]), (e) => e.code === '23514');
    await db.query(
      "UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1", [s.id]);
    assert.equal(await one('SELECT revoked_reason AS v FROM sessions WHERE id = $1', [s.id]), 'logout');
  });

  test('a whole rotation family can be revoked at once — the reuse case', async () => {
    // Presenting a token that already has a successor means it was captured.
    // Revoking only that token lets the thief and the owner take turns.
    const first = await mkSession({ token: 'r1' });
    const second = await mkSession({ token: 'r2', family: first.family_id });
    await db.query('UPDATE sessions SET replaced_by = $1 WHERE id = $2', [second.id, first.id]);
    const n = (await db.query(
      `UPDATE sessions SET revoked_at = now(), revoked_reason = 'reuse'
        WHERE family_id = $1 AND revoked_at IS NULL`, [first.family_id])).rowCount;
    assert.equal(n, 2, 'both generations should be revoked, not just the reused one');
  });

  test('deleting the account takes its sessions with it', async () => {
    const gone = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555777999') RETURNING id`)).rows[0].id;
    await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256('x'::bytea), now() + interval '1 day')`, [gone]);
    await db.query('DELETE FROM accounts WHERE id = $1', [gone]);
    assert.equal(await one('SELECT count(*)::int AS v FROM sessions WHERE account_id = $1', [gone]), 0);
  });
});

describe('a changed email is an unverified email', () => {
  // `mokawlon-3a`: `email` is the person's own to change and `email_verified_at`
  // is locked from them, so nothing cleared it — the first verified user to
  // change their email kept the flag on an address nobody verified.
  let seq = 0;
  const person = async () => {
    const n = String(++seq).padStart(5, '0');
    const id = (await db.query(
      `INSERT INTO accounts (phone, email, email_verified_at) VALUES ($1, $2, now()) RETURNING id`,
      [`+9665594${n}`, `first${n}@mokawlon.example`])).rows[0].id;
    return { id, email: `first${n}@mokawlon.example`, n };
  };
  const asOwnerOf = async (id, sql, params) => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [id]);
      const r = await app.query(sql, params);
      await app.query('COMMIT');
      return r;
    } catch (e) { await app.query('ROLLBACK'); throw e; }
  };
  const verified = (id) => one('SELECT email_verified_at IS NOT NULL AS v FROM accounts WHERE id = $1', [id]);
  // The ETL runs as `mokawlon_owner` with `app.role = 'etl'`, so `app_is_etl()`
  // is true; `db` is that role, and the GUC must be transaction-local so it
  // survives to the UPDATE (an autocommit statement would revert it first).
  const asEtl = async (sql, params) => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      const r = await db.query(sql, params);
      await db.query('COMMIT');
      return r;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };

  test('changing the address clears its verification', async () => {
    const p = await person();
    assert.equal(await verified(p.id), true);
    await asOwnerOf(p.id, 'UPDATE accounts SET email = $2 WHERE id = $1', [p.id, `second${p.n}@mokawlon.example`]);
    assert.equal(await verified(p.id), false, 'a verified flag survived a change of address');
  });

  test('but writing the same address back, or changing something else, leaves it', async () => {
    const p = await person();
    await asOwnerOf(p.id, `UPDATE accounts SET email = $2, name = 'مؤسسة الاختبار' WHERE id = $1`, [p.id, p.email]);
    assert.equal(await verified(p.id), true, 'an unchanged address lost its verification');
  });

  test('and the statement that verifies a new address as it sets it keeps the stamp', async () => {
    // The verification step itself: only a definer can write
    // `email_verified_at`, and it sets both at once.
    const p = await person();
    await db.query('UPDATE accounts SET email = $2, email_verified_at = now() WHERE id = $1',
      [p.id, `third${p.n}@mokawlon.example`]);
    assert.equal(await verified(p.id), true);
  });

  test('and an old stamp carried across to a new address is not a verification of it', async () => {
    // A row copy, or an ORM writing every column, sets the new address and writes
    // the old stamp back beside it. Only a newer stamp counts (`mokawlon-2f`).
    const p = await person();
    await db.query('UPDATE accounts SET email = $2, email_verified_at = email_verified_at WHERE id = $1',
      [p.id, `fourth${p.n}@mokawlon.example`]);
    assert.equal(await verified(p.id), false, 'the old verification was carried to a new address');
    const q = await person();
    await db.query(`UPDATE accounts SET email = $2, email_verified_at = email_verified_at - interval '1 day'
                     WHERE id = $1`, [q.id, `fifth${q.n}@mokawlon.example`]);
    assert.equal(await verified(q.id), false, 'an older stamp verified a new address');
  });

  test('but the ETL correcting an address keeps the authoritative stamp beside it', async () => {
    // The same not-strictly-newer stamp that is refused above from any other
    // writer must be KEPT from the ETL: it is the authoritative importer, and a
    // delta sync or backfill correcting an email carries Firebase's own
    // verification rather than a row-copy to re-clear. Reds if the `app_is_etl()`
    // bypass on the trigger is removed — the thing every sibling guard has and
    // this one was missing (`mokawlon-e6`).
    const p = await person();
    await asEtl('UPDATE accounts SET email = $2, email_verified_at = email_verified_at WHERE id = $1',
      [p.id, `etl${p.n}@mokawlon.example`]);
    assert.equal(await verified(p.id), true, 'the ETL correction wiped an authoritative verification');
  });

  test('and even a strictly older authoritative stamp, because the importer is the source', async () => {
    // The bypass is "equal-or-older", not just equal: the importer's stamp is the
    // truth regardless of the row's current value, so an older one is kept too.
    const p = await person();
    await asEtl(`UPDATE accounts SET email = $2, email_verified_at = email_verified_at - interval '1 day'
                   WHERE id = $1`, [p.id, `etlold${p.n}@mokawlon.example`]);
    assert.equal(await verified(p.id), true, 'the ETL lost a strictly older authoritative stamp');
  });

  test('but a person who merely sets app.role=etl does not get the exemption', async () => {
    // `app.role` is a GUC any role may set; the bypass is safe only because
    // `app_is_etl()` ALSO demands `session_user = 'mokawlon_owner'`, which no
    // function body can change. On the app connection session_user is
    // `mokawlon_app`, so setting app.role='etl' cannot buy the importer's
    // exemption and the verification still clears. This reds if the predicate is
    // ever weakened to `app_role() = 'etl'` alone — which would hand any caller
    // the bypass and reintroduce the `mokawlon-3a` bug this trigger exists to fix
    // (`mokawlon-2f`).
    const p = await person();
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [p.id]);
      await app.query('UPDATE accounts SET email = $2 WHERE id = $1', [p.id, `spoof${p.n}@mokawlon.example`]);
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    assert.equal(await verified(p.id), false, 'setting app.role=etl on the app connection kept a verification');
  });
});

describe('an account is made for a number that proved itself, and by nothing else', () => {
  // The app used to INSERT an account naming its own id, for any number, stamped
  // verified whenever it said so, and the number's owner later signed in to a
  // profile somebody else had chosen (`mokawlon-2f`). The chain is checked here
  // link by link: a code, a ticket, the account, the sign-in.
  let seq = 0;
  const number = () => `+9665597${String(++seq).padStart(5, '0')}`;
  const bytes = async () => (await db.query('SELECT gen_random_bytes(32) AS v')).rows[0].v;
  const asApp = async (who, sql, params = []) => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role', $1, true)", [who ? 'user' : 'anon']);
      if (who) await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
      const r = await app.query(sql, params);
      await app.query('COMMIT');
      return r;
    } catch (e) { await app.query('ROLLBACK'); throw e; }
  };
  // A code for the number, issued and verified through the real functions. It
  // returns the proof the verification minted, which only this caller holds.
  const prove = async (phone, proof = null) => {
    const code = await bytes();
    const minted = proof ?? await bytes();
    assert.equal((await asApp(null,
      `SELECT outcome FROM otp_issue($1, $2, 'whatsapp', interval '5 minutes', interval '60 seconds')`,
      [phone, code])).rows[0].outcome, 'sent');
    assert.equal((await asApp(null, 'SELECT outcome FROM otp_verify($1, $2, sha256($3))', [phone, code, minted]))
      .rows[0].outcome, 'ok');
    return minted;
  };
  // A ticket asked for with a proof, or, without one, with a proof nobody minted.
  const ticketFor = async (phone, proof = null) => {
    const t = await bytes();
    await asApp(null, 'SELECT signup_ticket_issue($1, sha256($2), sha256($3))', [phone, proof ?? await bytes(), t]);
    return t;
  };
  const register = async (t, as = 'customer', slug = null) =>
    (await asApp(null, 'SELECT account_register(sha256($1), $2, $3) AS v', [t, as, slug])).rows[0].v;
  // Time passing, for a number's code and every ticket it proved.
  const later = async (phone, by) => {
    await db.query(`UPDATE otp_requests SET verified_at = verified_at - $2::interval,
                                            expires_at = expires_at - $2::interval,
                                            last_sent_at = last_sent_at - $2::interval
                     WHERE phone = $1`, [phone, by]);
    await db.query(`UPDATE signup_tickets SET created_at = created_at - $2::interval,
                                              expires_at = expires_at - $2::interval
                     WHERE phone = $1`, [phone, by]);
  };
  const ticketInvalid = (e) => e.code === '42501' && /ticket_invalid/.test(e.message);

  test('the app makes no account by INSERT, and deletes none, not even its own', async () => {
    const fresh = await one('SELECT uuidv7() AS v');
    await assert.rejects(() => asApp(fresh, 'INSERT INTO accounts (id, phone) VALUES ($1, $2)', [fresh, number()]),
      (e) => e.code === '42501', 'the app inserted an account');
    const mine = (await db.query('INSERT INTO accounts (phone) VALUES ($1) RETURNING id', [number()])).rows[0].id;
    await assert.rejects(() => asApp(mine, 'DELETE FROM accounts WHERE id = $1', [mine]),
      (e) => e.code === '42501', 'an account deleted itself');
    assert.equal(await one('SELECT count(*)::int AS v FROM accounts WHERE id = $1', [mine]), 1);
  });

  test('a ticket needs a token hash of the right size, and says so before looking anything up',
    async () => {
      // Two things at once. The refusal is NAMED, rather than falling through to
      // `token_hash`'s NOT NULL as a raw 23502 or its length CHECK as a raw
      // 23514 (`mokawlon-2f`). And it happens BEFORE the proof lookup, which is
      // the half that is not error hygiene: underneath it, a null ticket
      // answered 23502 for a number holding a live verified proof and 42501 for
      // one that was not — so a caller supplying no ticket at all could tell
      // those two apart, on any number they chose.
      //
      // THE FIXTURE CARRIES A REAL PROOF, and the control at the end spends it.
      // Without that, this test passes whenever the proof check refuses first —
      // which is exactly how it would pass on the build it exists to catch
      // (`mokawlon-2f` measured that, on their own probe, before I wrote it).
      const phone = number();
      const proof = await prove(phone);
      const malformed = (e) => e.code === '22023' && /32-byte token hash/.test(e.message);
      await assert.rejects(
        () => asApp(null, 'SELECT signup_ticket_issue($1, sha256($2), NULL)', [phone, proof]),
        malformed, 'a null token hash fell through to the column');
      await assert.rejects(
        () => asApp(null, 'SELECT signup_ticket_issue($1, sha256($2), $3)',
                    [phone, proof, Buffer.from([1, 2, 3])]),
        malformed, 'a token hash of the wrong size fell through to the CHECK');
      assert.ok((await asApp(null, 'SELECT signup_ticket_issue($1, sha256($2), sha256($3)) AS v',
                             [phone, proof, await bytes()])).rows[0].v,
        'the control did not issue, so the two refusals above proved nothing');
    });

  test('a ticket is issued only to the caller holding a fresh, unspent verification’s proof', async () => {
    const noProof = (e) => e.code === '42501' && /proof_missing/.test(e.message);
    await assert.rejects(() => ticketFor(number()), noProof, 'a ticket for a number that never answered a code');
    const stale = number();
    const staleProof = await prove(stale);
    await later(stale, '16 minutes');
    await assert.rejects(() => ticketFor(stale, staleProof), noProof, 'a ticket on a code verified sixteen minutes ago');
    const spent = number();
    const spentProof = await prove(spent);
    await db.query('UPDATE otp_requests SET consumed_at = now() WHERE phone = $1', [spent]);
    await assert.rejects(() => ticketFor(spent, spentProof), noProof, 'a ticket on a code already spent on a sign-in');
    const fresh = number();
    const freshProof = await prove(fresh);
    // Somebody who never saw the code, while the owner's verification is live
    // (`mokawlon-2f`, `mokawlon-e6`).
    await assert.rejects(() => ticketFor(fresh), noProof, 'a ticket for a number somebody else verified');
    await later(fresh, '5 minutes');
    const t = await ticketFor(fresh, freshProof);
    // Its life is counted from the code, not from the moment it was asked for.
    assert.equal(await one(
      `SELECT abs(extract(epoch FROM t.expires_at - (o.verified_at + interval '15 minutes'))) < 1 AS v
         FROM signup_tickets t JOIN otp_requests o ON o.phone = t.phone
        WHERE t.token_hash = sha256($1)`, [t]), true, 'a ticket lived from its issue, not from its code');
  });

  test('a code verifies once: a second verify is refused and does not replace the first proof', async () => {
    // 0220 (mokawlon-47): the retry 0020 kept minted a second ticket and killed the first.
    const phone = number();
    const code = await bytes();
    const [first, second] = [await bytes(), await bytes()];
    await asApp(null, `SELECT outcome FROM otp_issue($1, $2, 'whatsapp', interval '5 minutes', interval '60 seconds')`,
      [phone, code]);
    const verify = async (proof) =>
      (await asApp(null, 'SELECT outcome FROM otp_verify($1, $2, sha256($3))', [phone, code, proof])).rows[0].outcome;
    assert.equal(await verify(first), 'ok');
    assert.equal(await verify(second), 'no_pending_code', 'a verified code verified again');
    await assert.rejects(() => ticketFor(phone, second), (e) => /proof_missing/.test(e.message),
      'a refused verify still issued a ticket');
    assert.ok(await ticketFor(phone, first), 'the refused verify killed the first proof');
    // And a verified row cannot be without its proof, for anybody.
    await assert.rejects(() => db.query('UPDATE otp_requests SET proof_hash = NULL WHERE phone = $1', [phone]),
      (e) => e.code === '23514', 'a verified row lost its proof');
  });

  test('registration spends the ticket and makes the account for its number, proved now, as what it chose', async () => {
    const phone = number();
    const t = await ticketFor(phone, await prove(phone));
    const slug = `مقاول-${seq}`;
    const id = await register(t, 'contractor', slug);
    assert.deepEqual((await db.query(
      `SELECT phone, signed_up_as::text AS role, slug, verification_status::text AS status,
              abs(extract(epoch FROM now() - phone_verified_at)) < 60 AS fresh
         FROM accounts WHERE id = $1`, [id])).rows[0],
      { phone, role: 'contractor', slug, status: 'unverified', fresh: true });
    assert.equal(await one('SELECT used_at IS NOT NULL AS v FROM signup_tickets WHERE token_hash = sha256($1)', [t]), true);
    await assert.rejects(() => register(t), ticketInvalid, 'one ticket made a second registration');
    // What it chose is not the app's to change afterwards.
    await assert.rejects(() => asApp(id, `UPDATE accounts SET signed_up_as = 'customer' WHERE id = $1`, [id]),
      (e) => e.code === '42501');
    await assert.rejects(() => asApp(id, `UPDATE accounts SET slug = 'x' WHERE id = $1`, [id]),
      (e) => e.code === '42501');
  });

  test('a ticket past fifteen minutes from its code makes nothing, even one asked for at the fourteenth', async () => {
    const phone = number();
    const proof = await prove(phone);
    await later(phone, '14 minutes');
    const t = await ticketFor(phone, proof);
    await later(phone, '2 minutes');
    await assert.rejects(() => register(t), ticketInvalid, 'a registration outlived the code that proved its number');
    assert.equal(await one('SELECT count(*)::int AS v FROM accounts WHERE phone = $1', [phone]), 0);
  });

  test('a registration that fails leaves its ticket, and a number that has an account is told to sign in', async () => {
    const phone = number();
    const proof = await prove(phone);
    const first = await ticketFor(phone, proof);
    const second = await ticketFor(phone, proof);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','anon',true)");
      await app.query('SELECT account_register(sha256($1), $2)', [first, 'customer']);
    } finally { await app.query('ROLLBACK'); }
    assert.equal(await one('SELECT used_at IS NULL AS v FROM signup_tickets WHERE token_hash = sha256($1)', [first]), true,
      'a rolled-back registration spent its ticket');
    assert.ok(await register(first));
    // One proof, two tickets: one account, and the second is refused on purpose.
    await assert.rejects(() => register(second),
      (e) => e.code === '23505' && /already_registered/.test(e.message), 'a number made a second account');
    assert.equal(await one('SELECT used_at IS NULL AS v FROM signup_tickets WHERE token_hash = sha256($1)', [second]), true,
      'a refused registration spent its ticket');
    assert.equal(await one('SELECT count(*)::int AS v FROM accounts WHERE phone = $1', [phone]), 1);
  });

  test('and a number’s owner signs in to what they chose, never to a row made before they proved it', async () => {
    const phone = number();
    await assert.rejects(() => ticketFor(phone), (e) => e.code === '42501');
    const squat = await one('SELECT uuidv7() AS v');
    await assert.rejects(() => asApp(squat,
      `INSERT INTO accounts (id, phone, name, signed_up_as) VALUES ($1, $2, 'منتحل', 'contractor')`,
      [squat, phone]), (e) => e.code === '42501');
    const proof = await prove(phone);
    const t = await ticketFor(phone, proof);
    let id;
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','anon',true)");
      id = (await app.query('SELECT account_register(sha256($1), $2) AS v', [t, 'customer'])).rows[0].v;
      await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [id]);
      await app.query(`UPDATE accounts SET name = 'صاحب الرقم' WHERE id = $1`, [id]);
      // A3 holds the ticket, not the code, so the spent ticket is the sign-in's proof.
      const s = (await app.query('SELECT session_id FROM session_start($1, sha256($2))', [await bytes(), t]))
        .rows[0].session_id;
      await app.query('COMMIT');
      assert.ok(s, 'the registration could not sign in');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    assert.deepEqual((await db.query(
      'SELECT name, signed_up_as::text AS role FROM accounts WHERE phone = $1', [phone])).rows,
      [{ name: 'صاحب الرقم', role: 'customer' }]);
    // That verification has signed in once: not again with the ticket, nor with its proof.
    for (const again of [t, proof]) {
      await assert.rejects(async () => asApp(id, 'SELECT * FROM session_start($1, sha256($2))', [await bytes(), again]),
        (e) => e.code === '42501', 'one verification signed in twice');
    }
  });

  test('a ticket signs in only the number it registered, from the verification that issued it', async () => {
    const refused = (e) => e.code === '42501';
    const startWith = async (who, proof) =>
      asApp(who, 'SELECT * FROM session_start($1, sha256($2))', [await bytes(), proof]);
    // Unspent, for a number that has an account some other way.
    const held = number();
    const unspent = await ticketFor(held, await prove(held));
    const heldId = (await db.query('INSERT INTO accounts (phone) VALUES ($1) RETURNING id', [held])).rows[0].id;
    await assert.rejects(() => startWith(heldId, unspent), refused, 'an unspent ticket signed in');
    // Spent, for another number, even where a careless API gave both numbers one proof.
    const shared = await bytes();
    const mine = number();
    const yours = number();
    await prove(mine, shared);
    await prove(yours, shared);
    const minesTicket = await ticketFor(mine, shared);
    await register(minesTicket);
    const yoursId = (await db.query('INSERT INTO accounts (phone) VALUES ($1) RETURNING id', [yours])).rows[0].id;
    await assert.rejects(() => startWith(yoursId, minesTicket), refused, 'another number’s ticket signed this account in');
    // Its own, spent, but on a later verification: the ticket signed in once, and a new code is its own.
    const back = number();
    const ticket = await ticketFor(back, await prove(back));
    const backId = await register(ticket);
    assert.ok((await startWith(backId, ticket)).rows[0].session_id);
    await db.query(`UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1`, [back]);
    const again = await prove(back);
    await assert.rejects(() => startWith(backId, ticket), refused, 'a ticket signed in on a later verification');
    assert.ok((await startWith(backId, again)).rows[0].session_id, 'the owner could not sign in with the new code');
  });

  test('after registering, the same code verified again is refused, and the ticket signs in once', async () => {
    // 0220: a client that lost an answer asks for a new code; it does not verify the old one again.
    const phone = number();
    const code = await bytes();
    const [older, newer] = [await bytes(), await bytes()];
    await asApp(null, `SELECT outcome FROM otp_issue($1, $2, 'whatsapp', interval '5 minutes', interval '60 seconds')`,
      [phone, code]);
    await asApp(null, 'SELECT outcome FROM otp_verify($1, $2, sha256($3))', [phone, code, older]);
    const t = await ticketFor(phone, older);
    const id = await register(t);
    assert.equal((await asApp(null, 'SELECT outcome FROM otp_verify($1, $2, sha256($3))', [phone, code, newer]))
      .rows[0].outcome, 'no_pending_code');
    const startWith = async (proof) => asApp(id, 'SELECT * FROM session_start($1, sha256($2))', [await bytes(), proof]);
    await assert.rejects(() => startWith(newer), (e) => e.code === '42501', 'a refused verify signed in');
    assert.ok((await startWith(t)).rows[0].session_id, 'the ticket could not sign in');
    await assert.rejects(() => startWith(t), (e) => e.code === '42501', 'the ticket signed in twice');
  });

  test('an address that cannot be one, or is taken, is refused by name, and the ticket stays', async () => {
    // A constraint's name is not an answer a client can show (`mokawlon-2f`).
    const invalid = (e) => e.code === '22023' && /slug_invalid/.test(e.message);
    const taken = (e) => e.code === '23505' && /slug_taken/.test(e.message);
    const takenSlug = `مأخوذ-${seq}`;
    const first = number();
    await register(await ticketFor(first, await prove(first)), 'customer', takenSlug);
    const reserved = `محجوز-${seq}`;
    await db.query(`INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('worker', $1, uuidv7())`, [reserved]);
    const phone = number();
    const t = await ticketFor(phone, await prove(phone));
    for (const [slug, refusal] of [['has/slash', invalid], ['', invalid], ['Not A Slug!', invalid],
                                   [takenSlug, taken], [reserved, taken]]) {
      await assert.rejects(() => register(t, 'customer', slug), refusal, JSON.stringify(slug));
      assert.equal(await one('SELECT used_at IS NULL AS v FROM signup_tickets WHERE token_hash = sha256($1)', [t]), true,
        `a refused address spent the ticket: ${JSON.stringify(slug)}`);
    }
    assert.ok(await register(t, 'customer', `مقبول-${seq}`));
  });
});

describe('a session is made, rotated and ended by functions, and written by nothing else', () => {
  let seq = 0;
  const account = async () => (await db.query(
    'INSERT INTO accounts (phone) VALUES ($1) RETURNING id',
    [`+9665593${String(++seq).padStart(5, '0')}`])).rows[0].id;
  const phoneOf = (id) => one('SELECT phone AS v FROM accounts WHERE id = $1', [id]);
  const token = async () => (await db.query('SELECT gen_random_bytes(32) AS v')).rows[0].v;
  // A request context on the app role, committed: these functions are the
  // writes under test.
  const asApp = async ({ account: who = null, session = null } = {}, sql, params = []) => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role', $1, true)", [who ? 'user' : 'anon']);
      if (who) await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
      if (session) await app.query("SELECT set_config('app.session_id', $1, true)", [session]);
      const r = await app.query(sql, params);
      await app.query('COMMIT');
      return r;
    } catch (e) { await app.query('ROLLBACK'); throw e; }
  };
  const issue = (phone, code) => asApp({},
    `SELECT outcome FROM otp_issue($1, $2, 'whatsapp', interval '5 minutes', interval '60 seconds')`,
    [phone, code]);
  // What a sign-in route does before `session_start`: a code for the account's
  // own number, issued and verified through the real functions. It returns the
  // proof that verification minted, which only this caller holds.
  const verify = async (who) => {
    const phone = await phoneOf(who);
    await db.query(
      `UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1`, [phone]);
    const code = await token();
    const proof = await token();
    assert.equal((await issue(phone, code)).rows[0].outcome, 'sent');
    assert.equal((await asApp({}, 'SELECT outcome FROM otp_verify($1, $2, sha256($3))', [phone, code, proof]))
      .rows[0].outcome, 'ok');
    return proof;
  };
  const start = async (who, tok = null) => {
    const proof = await verify(who);
    const t = tok ?? await token();
    return (await asApp({ account: who }, 'SELECT * FROM session_start($1, sha256($2))', [t, proof]))
      .rows[0].session_id;
  };
  const rotate = async (presented, next) =>
    (await asApp({}, 'SELECT * FROM session_rotate($1, $2)', [presented, next])).rows[0];
  const moderator = async () => {
    const m = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [m]);
    return m;
  };
  const elevateOn = (m, session) => db.query(
    `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
     VALUES ($1, $2, now() + interval '1 hour')`, [m, session]);
  const moderatorOn = async (m, session) => {
    await db.query('BEGIN');
    try {
      await db.query(
        "SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
        [m, session]);
      return (await db.query('SELECT app_is_moderator() AS v')).rows[0].v;
    } finally { await db.query('ROLLBACK'); }
  };
  const familyOf = (session) => one('SELECT family_id AS v FROM sessions WHERE id = $1', [session]);
  const liveIn = (family) => one(
    'SELECT count(*)::int AS v FROM sessions WHERE family_id = $1 AND revoked_at IS NULL', [family]);
  // Two app connections doing the same thing at the same moment.
  const atOnce = async (work) => {
    const clients = await Promise.all([0, 1].map(async () => {
      const c = new pg.Client({ connectionString: APP_URL });
      await c.connect();
      return c;
    }));
    try {
      return await Promise.allSettled(clients.map(async (c, k) => {
        await c.query('BEGIN');
        try {
          const r = await work(c, k);
          await c.query('COMMIT');
          return r;
        } catch (e) { await c.query('ROLLBACK'); throw e; }
      }));
    } finally { await Promise.all(clients.map((c) => c.end())); }
  };

  test('the app role cannot write a session row: one naming an elevated family was a moderator without a code', async () => {
    // `mokawlon-2f`: in a second sign-in's context the app role inserted a row
    // into the first sign-in's elevated family, and `app_is_moderator()` was
    // true on it — no challenge, no code — and, being the newest live row, it
    // outlived the real device's logout.
    const m = await moderator();
    const s1 = await start(m);
    await elevateOn(m, s1);
    const s2 = await start(m);
    const family = await familyOf(s1);
    const writes = [
      ['insert a row into an elevated family',
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, $2, gen_random_bytes(32), now() + interval '30 days')`, [m, family]],
      ['revoke a session',
        `UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1`, [s1]],
      ['link a session', 'UPDATE sessions SET replaced_by = $1 WHERE id = $2', [s2, s1]],
      ['delete a session', 'DELETE FROM sessions WHERE id = $1', [s1]],
    ];
    for (const [what, sql, params] of writes) {
      await assert.rejects(() => asApp({ account: m, session: s2 }, sql, params),
        (e) => e.code === '42501', `the app role could ${what}`);
    }
    assert.equal(await liveIn(family), 1, 'a refused write left something behind');
    assert.equal(await moderatorOn(m, s1), true, 'the real elevation is gone');
    assert.equal(await moderatorOn(m, s2), false);
    assert.deepEqual((await db.query(
      `SELECT a.attname FROM pg_attribute a
        WHERE a.attrelid = 'sessions'::regclass AND a.attnum > 0 AND NOT a.attisdropped
          AND (has_column_privilege('mokawlon_app', 'sessions', a.attname, 'INSERT')
            OR has_column_privilege('mokawlon_app', 'sessions', a.attname, 'UPDATE'))`)).rows, []);
  });

  test('and the stored hash cannot be read back, because presenting it is a refresh', async () => {
    // `mokawlon-2f`: `session_rotate` finds a row by that hash with no account
    // context, so a hash one user-context query could read was a bearer token.
    const a = await account();
    const s = await start(a);
    await assert.rejects(
      () => asApp({ account: a, session: s }, 'SELECT refresh_hash FROM sessions WHERE id = $1', [s]),
      (e) => e.code === '42501', 'the app role read a refresh hash');
    // The rest of your own sessions stays readable: that is the devices list.
    const mine = (await asApp({ account: a, session: s },
      'SELECT id, platform, created_at, last_used_at, expires_at FROM sessions')).rows;
    assert.deepEqual(mine.map((r) => r.id), [s]);
    for (const role of ['mokawlon_app', 'mokawlon_worker']) {
      assert.equal(await one(
        `SELECT has_column_privilege($1, 'sessions', 'refresh_hash', 'SELECT') AS v`, [role]),
        false, `${role} can read the refresh hash`);
    }
  });

  test('signing in needs a code the account’s own number just verified, and each one signs in once', async () => {
    // `mokawlon-2f`: a request context is whatever the API set, so one bug in a
    // sign-in route minted a login for any account it named. And the number
    // having verified was then the whole proof, so a caller who never saw the
    // code signed in inside the fifteen minutes after the owner did (`mokawlon-2f`).
    const t1 = await token();
    const t2 = await token();
    const startWith = (who, t, proof) =>
      asApp({ account: who }, 'SELECT * FROM session_start($1, sha256($2))', [t, proof]);
    await assert.rejects(() => asApp({}, 'SELECT * FROM session_start($1, sha256($2))', [t1, t1]),
      (e) => e.code === '42501', 'a session was made for nobody');
    const a = await account();
    await assert.rejects(() => startWith(a, t1, t2), (e) => e.code === '42501',
      'a session was made without a verified code');
    const b = await account();
    const theirs = await verify(b);
    await assert.rejects(() => startWith(a, t1, theirs), (e) => e.code === '42501',
      'another number’s verified code signed this account in');
    const proof = await verify(a);
    await assert.rejects(() => startWith(a, t1, t2), (e) => e.code === '42501',
      'a caller without the proof signed in on the owner’s verification');
    // ...which that failure left unspent, so the owner still signs in with it.
    const x = (await asApp({ account: a }, 'SELECT * FROM session_start($1, sha256($2), $3, $4, $5, $6)',
      [t1, proof, 'android', 34, 'Mokawlon/34', '10.0.0.7'])).rows[0].session_id;
    await assert.rejects(() => startWith(a, t2, proof), (e) => e.code === '42501',
      'one verification signed in twice');
    const stale = await verify(a);
    await db.query(
      `UPDATE otp_requests SET verified_at = now() - interval '16 minutes' WHERE phone = $1`,
      [await phoneOf(a)]);
    await assert.rejects(() => startWith(a, t2, stale), (e) => e.code === '42501',
      'a verification sixteen minutes old signed in');
    const y = (await startWith(a, t2, await verify(a))).rows[0].session_id;
    const rows = (await db.query(
      `SELECT id, family_id, expires_at - created_at = interval '90 days' AS ninety,
              platform::text, app_build, user_agent, host(ip) AS ip
         FROM sessions WHERE id = ANY($1)`, [[x, y]])).rows;
    assert.equal(rows.length, 2);
    assert.notEqual(rows[0].family_id, rows[1].family_id, 'two sign-ins share a family');
    assert.ok(rows.every((r) => r.ninety), 'the ninety days were not decided by the server');
    const xr = rows.find((r) => r.id === x);
    assert.deepEqual([xr.platform, xr.app_build, xr.user_agent, xr.ip],
      ['android', 34, 'Mokawlon/34', '10.0.0.7']);
  });

  test('two sign-ins racing on one verification make one session', async () => {
    // `mokawlon-e6`: a double tap, or a retry, must not open two families from
    // one code. Checked and spent in one statement.
    const a = await account();
    const proof = await verify(a);
    const toks = [await token(), await token()];
    const results = await atOnce(async (c, k) => {
      await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [a]);
      return (await c.query('SELECT * FROM session_start($1, sha256($2))', [toks[k], proof])).rows[0];
    });
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1, 'one code signed in twice');
    assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === '42501'));
    assert.equal(await one('SELECT count(*)::int AS v FROM sessions WHERE account_id = $1', [a]), 1);
  });

  test('a number the API did not normalise is refused when the code is issued, not at sign-in', async () => {
    // `mokawlon-2f`: the proof compares the account's number with the verified
    // one, so two spellings of one number would read as no proof. They cannot
    // both be stored: `otp_issue` refuses anything not in E.164.
    const a = await account();
    const digits = (await phoneOf(a)).slice(1);
    for (const spelling of [`0${digits.slice(3)}`, digits]) {
      const code = await token();
      await assert.rejects(() => issue(spelling, code), (e) => e.code === '23514',
        `${spelling.length}-digit spelling was accepted for a code`);
    }
    // ...and the E.164 spelling of the same number goes on to sign in.
    assert.ok(await start(a));
  });

  test('a refresh is the one way into a family: same family, same expiry, and the elevation with it', async () => {
    const m = await moderator();
    const t0 = await token();
    const s0 = await start(m, t0);
    await elevateOn(m, s0);
    const r = await rotate(t0, await token());
    assert.equal(r.outcome, 'rotated');
    assert.equal(r.account_id, m);
    const row = async (id) => (await db.query(
      'SELECT family_id, expires_at, replaced_by, rotated_from, revoked_at FROM sessions WHERE id = $1',
      [id])).rows[0];
    const parent = await row(s0);
    const child = await row(r.session_id);
    assert.equal(child.family_id, parent.family_id);
    assert.equal(child.rotated_from, s0);
    assert.equal(child.expires_at.getTime(), parent.expires_at.getTime(), 'a refresh slid the ninety days');
    assert.equal(new Date(r.valid_until).getTime(), parent.expires_at.getTime());
    assert.equal(parent.replaced_by, r.session_id);
    assert.equal(parent.revoked_at, null, 'rotation revoked the parent');
    assert.equal(await moderatorOn(m, r.session_id), true, 'a refresh dropped the elevation');
  });

  test('presenting a token again after its refresh is a theft: the whole sign-in ends, elevation and all', async () => {
    const m = await moderator();
    const t0 = await token();
    const s0 = await start(m, t0);
    await elevateOn(m, s0);
    const r = await rotate(t0, await token());
    await db.query(`UPDATE sessions SET created_at = created_at - interval '31 seconds' WHERE id = $1`,
      [r.session_id]);
    const again = await rotate(t0, await token());
    assert.equal(again.outcome, 'reuse');
    assert.equal(again.session_id, null, 'a captured token was given a session');
    const family = await familyOf(s0);
    assert.equal(await liveIn(family), 0);
    assert.equal(await one(
      "SELECT count(*)::int AS v FROM sessions WHERE family_id = $1 AND revoked_reason = 'reuse'",
      [family]), 2);
    assert.equal(await moderatorOn(m, r.session_id), false);
    assert.equal(await one('SELECT count(*)::int AS v FROM sessions WHERE account_id = $1', [m]), 2,
      'a reuse minted a session');
  });

  test('the same refresh arriving twice at once is not a theft: a sibling, not a sign-out', async () => {
    // `mokawlon-e6`: a retry after a lost response, or a page whose parallel
    // requests carry one refresh cookie, presents a token that was just
    // replaced. Two connections, one token, at the same moment.
    const a = await account();
    const t0 = await token();
    const s0 = await start(a, t0);
    const nexts = [await token(), await token()];
    const settled = await atOnce(async (c, k) =>
      (await c.query('SELECT * FROM session_rotate($1, $2)', [t0, nexts[k]])).rows[0]);
    const results = settled.map((r) => r.value);
    assert.deepEqual(results.map((r) => r?.outcome), ['rotated', 'rotated']);
    assert.notEqual(results[0].session_id, results[1].session_id);
    const family = await familyOf(s0);
    assert.equal(await liveIn(family), 3, 'the parent and both successors should be live');
    // The parent still names the FIRST successor, and the window is counted from
    // it; once it is thirty seconds old, the same token is a theft.
    const link = await one('SELECT replaced_by AS v FROM sessions WHERE id = $1', [s0]);
    assert.ok(results.some((r) => r.session_id === link), 'the parent names neither successor');
    await db.query(`UPDATE sessions SET created_at = created_at - interval '31 seconds' WHERE id = $1`,
      [link]);
    assert.equal((await rotate(t0, await token())).outcome, 'reuse');
    assert.equal(await liveIn(family), 0);
  });

  test('and forgives at most two duplicates: the next inside the window is a theft', async () => {
    // `mokawlon-2f`, `mokawlon-e6`: uncapped, a token replayed inside the window
    // minted as many live sessions as it was presented.
    const a = await account();
    const t0 = await token();
    const s0 = await start(a, t0);
    const outcomes = [];
    for (let i = 0; i < 4; i++) outcomes.push((await rotate(t0, await token())).outcome);
    assert.deepEqual(outcomes, ['rotated', 'rotated', 'rotated', 'reuse']);
    assert.equal(await liveIn(await familyOf(s0)), 0);
  });

  test('but a sign-in holding a live elevation forgives nothing: a second presentation ends it', async () => {
    // `mokawlon-2f`: a sibling is a moderator the moment it exists, so a window
    // would hand moderator access, without a code, to whoever replays inside it.
    const m = await moderator();
    const t0 = await token();
    const s0 = await start(m, t0);
    await elevateOn(m, s0);
    const r = await rotate(t0, await token());
    assert.equal(r.outcome, 'rotated');
    assert.equal((await rotate(t0, await token())).outcome, 'reuse');
    assert.equal(await liveIn(await familyOf(s0)), 0);
    assert.equal(await moderatorOn(m, r.session_id), false);
  });

  test('using one sibling retires the others, and presenting a retired one is a theft', async () => {
    // `mokawlon-e6`: reuse detection fires only on a replaced token presented
    // again, and a sibling nobody holds is never presented.
    const m = await moderator();
    const t0 = await token();
    await start(m, t0);
    const tA = await token();
    const tB = await token();
    const A = (await rotate(t0, tA)).session_id;
    const B = (await rotate(t0, tB)).session_id;
    await elevateOn(m, A);
    const r = await rotate(tA, await token());
    assert.equal(r.outcome, 'rotated');
    assert.equal(await one('SELECT revoked_reason AS v FROM sessions WHERE id = $1', [B]), 'superseded');
    assert.equal(await one('SELECT revoked_at IS NULL AS v FROM sessions WHERE id = $1', [r.session_id]), true);
    assert.equal(await moderatorOn(m, r.session_id), true, 'retiring a sibling ended the elevation');
    // Only a second holder of the parent can present the sibling that lost, so
    // presenting it is the theft: the whole family goes, the chain that won
    // with it (`mokawlon-e6`). Answered as merely 'revoked', the real client
    // was the one signed out and the thief kept the family.
    assert.equal((await rotate(tB, await token())).outcome, 'reuse');
    assert.equal(await liveIn(await familyOf(A)), 0);
    assert.equal(await moderatorOn(m, r.session_id), false);
  });

  test('and a token whose successor has already been refreshed is a theft, however soon', async () => {
    const a = await account();
    const t0 = await token();
    const s0 = await start(a, t0);
    const t1 = await token();
    await rotate(t0, t1);
    assert.equal((await rotate(t1, await token())).outcome, 'rotated');
    assert.equal((await rotate(t0, await token())).outcome, 'reuse');
    assert.equal(await liveIn(await familyOf(s0)), 0);
  });

  test('a refresh with a revoked, expired or unknown token writes nothing', async () => {
    const a = await account();
    const revokedTok = await token();
    const sR = await start(a, revokedTok);
    await db.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1`, [sR]);
    const expiredTok = await token();
    const sE = await start(a, expiredTok);
    await db.query(
      `UPDATE sessions SET created_at = now() - interval '91 days', expires_at = now() - interval '1 day'
        WHERE id = $1`, [sE]);
    const count = () => one('SELECT count(*)::int AS v FROM sessions WHERE account_id = $1', [a]);
    const before = await count();
    const unknownTok = await token();
    for (const [presented, expected] of [
      [revokedTok, 'revoked'], [expiredTok, 'expired'], [unknownTok, 'unknown']]) {
      const r = await rotate(presented, await token());
      assert.deepEqual([r.outcome, r.session_id, r.account_id], [expected, null, null]);
    }
    assert.equal(await count(), before, 'a refused refresh minted a session');
    await assert.rejects(() => asApp({}, 'SELECT * FROM session_rotate($1, NULL)', [revokedTok]),
      (e) => e.code === '22023');
  });

  test('signing out ends every row of the sign-in, from whichever row the token names, and twice is not an error', async () => {
    // An access token minted before a refresh names the replaced row. Revoking
    // only that row left the head live and elevated; revoking only the head
    // left the older row live, and elevatable again inside its fifteen minutes
    // (`mokawlon-e6`).
    const m = await moderator();
    const t0 = await token();
    const s0 = await start(m, t0);
    await elevateOn(m, s0);
    const head = (await rotate(t0, await token())).session_id;
    const family = await familyOf(s0);
    const other = await account();
    await assert.rejects(() => asApp({ account: other, session: head }, 'SELECT session_logout()'),
      (e) => e.code === '42501' && /session_invalid/.test(e.message),
      'somebody else’s session id signed them out');
    assert.equal(await liveIn(family), 2);
    await assert.rejects(() => asApp({ account: m }, 'SELECT session_logout()'),
      (e) => e.code === '42501');
    assert.equal((await asApp({ account: m, session: s0 }, 'SELECT session_logout() AS v')).rows[0].v, 2);
    assert.equal(await liveIn(family), 0);
    assert.equal(await moderatorOn(m, head), false);
    assert.equal(await moderatorOn(m, s0), false);
    assert.equal((await asApp({ account: m, session: head }, 'SELECT session_logout() AS v')).rows[0].v,
      0, 'a second sign-out was not a quiet 0');
    // A purged row is refused rather than signing nobody out in silence
    // (`mokawlon-2f`).
    await db.query('DELETE FROM sessions WHERE id = $1', [s0]);
    await assert.rejects(() => asApp({ account: m, session: s0 }, 'SELECT session_logout()'),
      (e) => /session_invalid/.test(e.message));
  });

  test('signing out everywhere needs a live session of your own, and ends only that account’s sign-ins', async () => {
    const a = await account();
    const b = await account();
    const sa = await start(a);
    await start(a);
    const sb = await start(b);
    await assert.rejects(() => asApp({ account: a }, 'SELECT session_logout_all()'),
      (e) => e.code === '42501', 'an account context with no session signed every device out');
    await assert.rejects(() => asApp({ account: a, session: sb }, 'SELECT session_logout_all()'),
      (e) => e.code === '42501', 'somebody else’s session signed this account out everywhere');
    assert.equal((await asApp({ account: a, session: sa }, 'SELECT session_logout_all() AS v'))
      .rows[0].v, 2);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM sessions WHERE account_id = $1 AND revoked_at IS NULL', [a]), 0);
    assert.equal(await one(
      "SELECT count(*)::int AS v FROM sessions WHERE account_id = $1 AND revoked_reason = 'logout_all'",
      [a]), 2);
    assert.equal(await liveIn(await familyOf(sb)), 1);
  });

  test('the worker marks expired sessions in bounded batches, and the app role cannot', async () => {
    // A reason in the CHECK with no writer is a promise nobody keeps
    // (`mokawlon-e6`). The worker's own login, as in production.
    const a = await account();
    const due = [await start(a), await start(a)];
    const fresh = await start(a);
    await db.query(
      `UPDATE sessions SET created_at = now() - interval '91 days', expires_at = now() - interval '1 day'
        WHERE id = ANY($1)`, [due]);
    await assert.rejects(() => asApp({ account: a, session: fresh }, 'SELECT session_expire_due(10)'),
      (e) => e.code === '42501', 'the app role ran the sweep');
    const worker = new pg.Client({ connectionString: APP_URL.replace('mokawlon_app', 'mokawlon_worker') });
    await worker.connect();
    try {
      await assert.rejects(() => worker.query('SELECT session_expire_due(NULL)'),
        (e) => e.code === '22023');
      assert.equal((await worker.query('SELECT session_expire_due(1) AS v')).rows[0].v, 1,
        'a batch of one marked more than one');
      await worker.query('SELECT session_expire_due(100000)');
    } finally { await worker.end(); }
    assert.deepEqual((await db.query(
      'SELECT revoked_reason FROM sessions WHERE id = ANY($1)', [due])).rows.map((r) => r.revoked_reason),
      ['expired', 'expired']);
    assert.equal(await one('SELECT revoked_at IS NULL AS v FROM sessions WHERE id = $1', [fresh]), true);
  });
});

describe('the second factor is per session, not per account', () => {
  let mod, sessionA, sessionB;
  before(async () => {
    mod = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966559020008','مشرف') RETURNING id`)).rows[0].id;
    await db.query(`INSERT INTO moderators (account_id) VALUES ($1)`, [mod]);
    const mk = async () => (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '90 days') RETURNING id`,
      [mod, Buffer.from(String(Math.random()))])).rows[0].id;
    sessionA = await mk(); sessionB = await mk();
  });

  // As a moderator on a particular sign-in: the second factor belongs to the
  // session's family, so the database has to be told which session is asking.
  const asAccount = async (id, sql, session = null) => {
    await db.query('BEGIN');
    await db.query(
      "SELECT set_config('app.account_id', $1, true), set_config('app.role','moderator',true), set_config('app.session_id', $2, true)",
      [id, session ?? '']);
    const v = await one(sql);
    await db.query('ROLLBACK');
    return v;
  };

  test('being on the list is not enough', async () => {
    assert.equal(await asAccount(mod, 'SELECT app_is_moderator() AS v', sessionA), false);
  });

  test('a live elevation makes it true', async () => {
    await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '12 hours')`, [mod, sessionA]);
    assert.equal(await asAccount(mod, 'SELECT app_is_moderator() AS v', sessionA), true);
    // On THAT sign-in. Another session of the same account — a second device,
    // or a number taken over and signed in afresh — is not elevated by it, and
    // neither is a request that names no session (`mokawlon-2f`, `mokawlon-e6`).
    assert.equal(await asAccount(mod, 'SELECT app_is_moderator() AS v', sessionB), false);
    assert.equal(await asAccount(mod, 'SELECT app_is_moderator() AS v'), false);
  });

  test('an elevation cannot outlast twelve hours', async () => {
    await assert.rejects(() => db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '13 hours')`, [mod, sessionB]), (e) => e.code === '23514');
  });

  test('an expired one stops counting', async () => {
    // Backdating `expires_at` is refused by the CHECK, correctly: an elevation
    // ends by being revoked, not by being rewritten. So end it that way, then
    // insert one that already elapsed and confirm it never counted.
    await db.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1', [mod]);
    assert.equal(await asAccount(mod, 'SELECT app_is_moderator() AS v', sessionA), false);
    await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, elevated_at, expires_at)
       VALUES ($1, $2, now() - interval '13 hours', now() - interval '1 hour')`, [mod, sessionA]);
    assert.equal(await asAccount(mod, 'SELECT app_is_moderator() AS v', sessionA), false);
  });

  test('deleting a session row leaves its elevation bound to the sign-in, not the row', async () => {
    // A purge of rotated rows must not end a live elevation on the family's
    // newest session (`mokawlon-2f`), so the elevation outlives the row it was
    // made on and keeps its family.
    const family = await one('SELECT family_id AS v FROM sessions WHERE id = $1', [sessionB]);
    const e = (await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '1 hour') RETURNING id`, [mod, sessionB])).rows[0].id;
    await db.query('DELETE FROM sessions WHERE id = $1', [sessionB]);
    const row = (await db.query(
      'SELECT session_id, family_id FROM moderator_elevations WHERE id = $1', [e])).rows[0];
    assert.deepEqual([row.session_id, row.family_id], [null, family]);
  });

  test('a refresh keeps the elevation, whatever order it writes in, and signing out ends it', async () => {
    // The sign-in is the family: a refresh mints a successor and stamps
    // `replaced_by`, so an elevation bound to the row would die at every refresh
    // (`mokawlon-e6`, `mokawlon-2f`, before it landed). And signing out REVOKES
    // rather than deletes, which is how the elevation used to outlive it.
    const family = await one('SELECT family_id AS v FROM sessions WHERE id = $1', [sessionA]);
    await db.query(
      'UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL',
      [mod]);
    await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '1 hour')`, [mod, sessionA]);
    const mint = async () => (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, $2, sha256(gen_random_bytes(16)), now() + interval '90 days') RETURNING id`,
      [mod, family])).rows[0].id;
    const link = (parent, next) =>
      db.query('UPDATE sessions SET replaced_by = $1 WHERE id = $2', [next, parent]);
    const revoke = (row, reason) => db.query(
      'UPDATE sessions SET revoked_at = now(), revoked_reason = $1 WHERE id = $2', [reason, row]);
    const elevatedOn = (session) => asAccount(mod, 'SELECT app_is_moderator() AS v', session);

    let head = await mint();
    await link(sessionA, head);
    assert.equal(await elevatedOn(head), true, 'an ordinary refresh dropped the elevation');

    // Retiring a REPLACED row ends nothing, whatever the reason — a sweep marking
    // it expired (`mokawlon-e6`), or a refresh revoking the parent as it mints
    // the successor (`mokawlon-2f` measured that as 'logout') — and whatever
    // order the refresh writes the link and the revocation in. Revoke-then-link
    // used to end it (`mokawlon-2f`, `mokawlon-e6`). Every reason is read from
    // the table, so one added later is covered the day it is added.
    const reasons = (await db.query(
      `SELECT m[1] AS v FROM pg_constraint c,
              regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') AS m
        WHERE c.conname = 'sessions_revoked_reason_check'`)).rows.map((r) => r.v);
    assert.ok(reasons.length >= 8 && reasons.includes('expired') && reasons.includes('logout'),
      `the reasons were not read from the table: ${reasons}`);
    const orders = {
      'link, then revoke': async (parent, next, reason) => {
        await link(parent, next); await revoke(parent, reason);
      },
      'revoke, then link': async (parent, next, reason) => {
        await revoke(parent, reason); await link(parent, next);
      },
      'one statement': (parent, next, reason) => db.query(
        `UPDATE sessions SET replaced_by = $1, revoked_at = now(), revoked_reason = $2
          WHERE id = $3`, [next, reason, parent]),
    };
    const shapes = Object.keys(orders);
    for (const [n, reason] of reasons.entries()) {
      const shape = shapes[n % shapes.length];
      const parent = head;
      head = await mint();
      await orders[shape](parent, head, reason);
      assert.equal(await elevatedOn(head), true,
        `a refresh writing '${shape}', revoking the parent as '${reason}', ended the elevation`);
    }

    // Two rows born in one transaction share `created_at`, and the later one is
    // still the newer: the uuidv7 id breaks the tie.
    await db.query('BEGIN');
    let twin;
    try {
      twin = await mint();
      await link(head, twin);
      const younger = await mint();
      await link(twin, younger);
      await db.query('COMMIT');
      [head, twin] = [younger, twin];
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await one(
      'SELECT count(DISTINCT created_at)::int AS v FROM sessions WHERE id IN ($1, $2)', [twin, head]), 1);
    await revoke(twin, 'logout');
    assert.equal(await elevatedOn(head), true, 'a row born in the same transaction was not the newer');

    // sessionA was replaced but never revoked — an access token minted before
    // the first refresh is still inside its fifteen minutes — so it carries the
    // elevation until the sign-in ends, and then it must not.
    assert.equal(await elevatedOn(sessionA), true);
    await revoke(head, 'logout');
    assert.equal(await elevatedOn(head), false);
    assert.equal(await elevatedOn(sessionA), false,
      'the older row of a signed-out sign-in still carried the elevation');
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM moderator_elevations WHERE family_id = $1 AND revoked_at IS NULL',
      [family]), 0, 'signing out left the elevation live in the table');
  });

  test('an elevation made on an older row after the head signed out ends when that row does', async () => {
    // Why the link is not a filter on the revocation. P0 -> P1 -> H, nothing
    // revoked on rotation, and H signs out. P1 is still live for its access
    // token's minutes and can be elevated again. Revoking P1 must end that, but
    // P1 HAS a successor, so "only a row with no `replaced_by`" kept it — live
    // on P0 as well.
    const family = await one('SELECT gen_random_uuid() AS v');
    const mint = async () => (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, $2, sha256(gen_random_bytes(16)), now() + interval '90 days') RETURNING id`,
      [mod, family])).rows[0].id;
    const p0 = await mint();
    const p1 = await mint();
    const h = await mint();
    await db.query('UPDATE sessions SET replaced_by = $1 WHERE id = $2', [p1, p0]);
    await db.query('UPDATE sessions SET replaced_by = $1 WHERE id = $2', [h, p1]);
    const elevate = (session) => db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '1 hour')`, [mod, session]);
    const elevatedOn = (session) => asAccount(mod, 'SELECT app_is_moderator() AS v', session);
    const logout = (row) => db.query(
      `UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1`, [row]);
    await db.query(
      'UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL',
      [mod]);
    await elevate(h);
    await logout(h);
    assert.equal(await elevatedOn(p0), false);
    await elevate(p1);
    assert.equal(await elevatedOn(p0), true);
    await logout(p1);
    assert.equal(await elevatedOn(p0), false,
      'the elevation outlived the row it was made on, with the head already signed out');
  });

  test('someone not on the list is never a moderator', async () => {
    const nobody = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555111222') RETURNING id`)).rows[0].id;
    assert.equal(await asAccount(nobody, 'SELECT app_is_moderator() AS v'), false);
  });

  test('the app role holds no read of the list, which never showed it a row', async () => {
    // 0020 gave the app every column but the secret, meaning "the app may see
    // who a moderator is". It never could: row security is on for the list and
    // no policy exists, so the app read no row, and who is a moderator reaches it
    // through the definers that ask. 0332 revoked the read (GR-1 F2), so a query
    // is refused instead of answering an empty list.
    assert.equal(await one(
      "SELECT has_any_column_privilege('mokawlon_app','moderators','SELECT') AS v"), false);
    await assert.rejects(() => app.query('SELECT account_id FROM moderators'),
      (e) => e.code === '42501' && e.message === 'permission denied for table moderators');
  });

  test('and may never see the secret that makes being one mean something', async () => {
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','moderators','totp_secret_enc','SELECT') AS v"), false);
    await assert.rejects(() => app.query('SELECT totp_secret_enc FROM moderators'),
      (e) => e.code === '42501');
    await assert.rejects(() => app.query('SELECT * FROM moderators'), (e) => e.code === '42501');
  });

  // NOR MAY EITHER OF THE OTHER TWO LOGINS, which is a separate test because for
  // the whole life of the assertion above it was false of one of them. That test
  // asked `has_column_privilege('mokawlon_app', …)`, the migration said "the app
  // role", and `app_hide_cols` names ONE role — three artefacts agreeing with each
  // other and none of them covering `mokawlon_worker`, which read
  // `totp_secret_enc` at 9bb41f7 and at 342d386. Line 52 of `0020_identity.sql`
  // names this same column as the discovery that a column REVOKE needs
  // `app_hide_cols`; the mechanism was right both times and the ROLE SET was short.
  //
  // THIS TEST DELIBERATELY NAMES NO MECHANISM, which is the part worth keeping.
  // The worker is denied today because `bootstrap.sql` stopped granting it a
  // blanket default SELECT, not because anything hides this column from it — and
  // the obvious-looking fix, `app_hide_cols('moderators', 'mokawlon_worker', …)`,
  // would REVERSE SIGN under that same change and hand the worker the other seven
  // columns it now holds none of (measured: 7 gained). So what is pinned here is
  // the property, for every login that is not the owner, and it survives whichever
  // mechanism is carrying it.
  test('and neither may the worker or analytics — every login that is not the owner',
    async () => {
      for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
        assert.equal(await one(
          `SELECT has_column_privilege($1,'moderators','totp_secret_enc','SELECT') AS v`, [role]),
          false, `${role} may read moderators.totp_secret_enc`);
      }

      // DISCRIMINATION CONTROL. Every assertion above is a false, and a predicate
      // that answers false for everything — a misspelled column, a table renamed
      // out from under it — passes all three. The owner reads this same column
      // through the same predicate, so a false above is about the role rather
      // than about the question failing to land. (Until 0332 the control was the
      // app's read of the column next to it, which 0332 revoked.)
      assert.equal(await one(
        "SELECT has_column_privilege('mokawlon_owner','moderators','totp_secret_enc','SELECT') AS v"),
        true, 'the privilege predicate answers false for everything');

      // AND THE BIT IS NOT THE CLAIM — the claim is that the role, connected as
      // itself, is refused. `mokawlon_worker` is exactly the login a test in this
      // repository once believed it was using while connected as something else,
      // so `current_user` is asserted before anything is read.
      const worker = new pg.Client({
        connectionString: APP_URL.replace('mokawlon_app', 'mokawlon_worker') });
      await worker.connect();
      try {
        assert.equal((await worker.query('SELECT current_user AS v')).rows[0].v,
          'mokawlon_worker', 'the URL substitution did not produce the worker login');
        await assert.rejects(() => worker.query('SELECT totp_secret_enc FROM moderators'),
          (e) => e.code === '42501', 'the worker read the moderator secret');
        await assert.rejects(() => worker.query('SELECT * FROM moderators'),
          (e) => e.code === '42501');
      } finally { await worker.end(); }
    });
});

describe('one identity, one account', () => {
  test('the same national id cannot be asserted twice', async () => {
    const [a, b] = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555333444'), ('+966555333555') RETURNING id`)).rows;
    const hmac = 'sha256(\'1234567890\'::bytea)';
    await db.query(`INSERT INTO account_identity (account_id, national_id_hmac) VALUES ($1, ${hmac})`, [a.id]);
    await assert.rejects(() => db.query(
      `INSERT INTO account_identity (account_id, national_id_hmac) VALUES ($1, ${hmac})`, [b.id]),
      (e) => e.code === '23505');
  });

  test('a nafath handshake is single-use by construction', async () => {
    const acct = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555444555') RETURNING id`)).rows[0].id;
    await db.query(
      `INSERT INTO nafath_transactions (account_id, state, nonce, expires_at)
       VALUES ($1, 'state-abcdefghijklmnop', 'nonce-abcdefghijklmnop', now() + interval '10 minutes')`,
      [acct]);
    await assert.rejects(() => db.query(
      `INSERT INTO nafath_transactions (account_id, state, nonce, expires_at)
       VALUES ($1, 'state-abcdefghijklmnop', 'other-nonce-1234567', now() + interval '10 minutes')`,
      [acct]), (e) => e.code === '23505');
  });
});

describe('the OTP ceilings are the ones backend/functions/index.js enforces', () => {
  test('the constants have not moved', () => {
    const js = read('backend/functions/index.js');
    assert.match(js, /CODE_TTL_MS\s*=\s*5\s*\*\s*60\s*\*\s*1000|CODE_TTL_MS\s*=\s*300000/);
    assert.match(js, /RESEND_COOLDOWN_MS|COOLDOWN/);
    assert.match(js, /MAX_ATTEMPTS\s*=\s*5|attemptsRemaining/);
  });

  test('one pending code per number, by primary key', async () => {
    await db.query(
      `INSERT INTO otp_requests (phone, code_hash, expires_at)
       VALUES ('+966555666777', sha256('1'::bytea), now() + interval '5 minutes')`);
    await assert.rejects(() => db.query(
      `INSERT INTO otp_requests (phone, code_hash, expires_at)
       VALUES ('+966555666777', sha256('2'::bytea), now() + interval '5 minutes')`),
      (e) => e.code === '23505');
  });

  test('the rate limiter holds a rolling window and a Riyadh day at once', async () => {
    // Both kinds exist: 12 OTP sends per IP per hour, 40 per IP per day.
    await db.query(
      `INSERT INTO rate_limits (scope, key, window_count, day_count)
       VALUES ('otp_send_ip', '203.0.113.7', 1, 1)
       ON CONFLICT (scope, key) DO UPDATE
         SET window_count = rate_limits.window_count + 1,
             day_count    = rate_limits.day_count + 1`);
    await db.query(
      `INSERT INTO rate_limits (scope, key, window_count, day_count)
       VALUES ('otp_send_ip', '203.0.113.7', 1, 1)
       ON CONFLICT (scope, key) DO UPDATE
         SET window_count = rate_limits.window_count + 1,
             day_count    = rate_limits.day_count + 1`);
    assert.equal(await one(
      `SELECT window_count AS v FROM rate_limits WHERE scope='otp_send_ip' AND key='203.0.113.7'`), 2);
  });

  test('a signup ticket is single-use and expires', async () => {
    await db.query(
      `INSERT INTO signup_tickets (token_hash, phone, expires_at, proof_hash)
       VALUES (sha256('t'::bytea), '+966555888999', now() + interval '15 minutes', sha256('p'::bytea))`);
    await assert.rejects(() => db.query(
      `INSERT INTO signup_tickets (token_hash, phone, expires_at, proof_hash)
       VALUES (sha256('t'::bytea), '+966555888000', now() + interval '15 minutes', sha256('p'::bytea))`),
      (e) => e.code === '23505');
  });
});

// ---------------------------------------------------------------------------
describe('`created_at` is history and `row_created_at` is arrival', () => {
  // `mokawlon-90` found the restore drill's count floor asking the primary
  // `count(*) WHERE created_at <= target` and called it "how many accounts
  // existed at the target". It is not: the ETL writes the original Firestore
  // date into `created_at`, so for a migrated account it predates Postgres by
  // years. A point-in-time restore to just before the migration — what you run
  // to get behind a bad one — had the primary answering ~3,000 against a
  // correctly restored zero, failing a perfect restore.
  //
  // So the two columns mean different things, and the difference is only safe
  // while nothing can write the second one.

  test('a historical created_at does not move row_created_at', async () => {
    const { rows: [r] } = await db.query(
      `INSERT INTO accounts (phone, name, created_at)
       VALUES ('+966555901001', 'مهاجر', '2021-03-04 09:00:00+03')
       RETURNING created_at, row_created_at,
                 row_created_at - now() BETWEEN '-10 seconds' AND '10 seconds' AS arrived_now`);
    assert.equal(r.created_at.toISOString(), new Date('2021-03-04T06:00:00Z').toISOString());
    assert.equal(r.arrived_now, true,
      'row_created_at must be when the row landed, not the date the ETL carried over');
  });

  test('the ETL cannot set it, and the ETL is the one that would', async () => {
    // `mokawlon-90`, on the commit that added this column: it was locked
    // against `mokawlon_app`, which was never going to write it, and not
    // against the ETL, which populates every migrated row. The guarantee the
    // restore drill's floor rests on held only because no loader happened to
    // name the column — and the mistake is the natural one, since `created_at`
    // and `row_created_at` sit adjacent and every other such pair in the
    // loaders is set from the source date for symmetry.
    //
    // The first version of this test asserted that no file under
    // `backend/etl/src` contains the string. That is a text assertion about
    // code that might be written differently, which is the kind this repository
    // spent the day removing. This one names the column and watches what the
    // database does with it.
    // In a transaction, because `SET LOCAL` outside one is silently a no-op —
    // the first version of this test ran as an ordinary owner session, so
    // adding the very `app_is_etl()` bypass it exists to forbid left it green.
    // A test that cannot reach the branch it is about is the same failure as
    // the code it is testing for.
    await db.query('BEGIN');
    await db.query(`SET LOCAL app.role = 'etl'`);
    const { rows: [e] } = await db.query('SELECT app_is_etl() AS yes');
    assert.equal(e.yes, true, 'this test must actually be the ETL to mean anything');
    const { rows: [r] } = await db.query(
      `INSERT INTO accounts (phone, name, created_at, row_created_at)
       VALUES ('+966555901002', 'مهاجر', '2020-01-01+03', '2020-01-01+03')
       RETURNING created_at, row_created_at,
                 row_created_at > now() - interval '1 minute' AS forced_to_now`);
    assert.equal(r.created_at.toISOString(), new Date('2019-12-31T21:00:00Z').toISOString(),
      'created_at is history and the ETL still writes it');
    assert.equal(r.forced_to_now, true,
      'the ETL named row_created_at outright and the row kept the load time');

    const { rows: [u] } = await db.query(
      `UPDATE accounts SET row_created_at = '2019-01-01+03' WHERE phone = '+966555901002'
       RETURNING row_created_at > now() - interval '1 minute' AS still_now`);
    assert.equal(u.still_now, true, 'an UPDATE may not move it either');
    await db.query('COMMIT');
  });

  test('mokawlon_app cannot write it', async () => {
    // By any grant or inherited membership: `column_privileges` read for the app by name dropped
    // PUBLIC's and an inherited one (LB-6g).
    for (const p of ['INSERT', 'UPDATE']) {
      assert.equal(await one(
        "SELECT has_column_privilege('mokawlon_app','accounts','row_created_at',$1) AS v", [p]), false,
        `row_created_at is the drill floor's only honest input; the API may not ${p} it`);
    }
  });
});

// ---------------------------------------------------------------------------
describe('the OTP flow is functions, and the tables are nobody else’s to touch', () => {
  // `mokawlon-40` demonstrated what the first attempt at this permitted: as an
  // anonymous `mokawlon_app` caller, read a `code_hash`, reset `attempts` to
  // zero, push `expires_at` to 2036, and delete the rate-limit row. A six-digit
  // code with a resettable attempt counter and a deletable rate limit is a few
  // seconds of guessing, for any phone, from an unauthenticated session.
  //
  // The tables now belong to the functions, as `push_quota` does to
  // `push_quota_take`. These tests are the ceilings from `backend/functions/index.js`,
  // which used to live only in the API that does not exist yet.
  const PHONE = '+966555880001';
  const H = (x) => `sha256('${x}')`;

  const reset = async () => {
    await db.query('DELETE FROM otp_requests WHERE phone = $1', [PHONE]);
    // The daily meters live in `rate_limits` now, not on the request row —
    // precisely so a sweeper deleting the row cannot reset them.
    await db.query('DELETE FROM rate_limits WHERE key = $1', [PHONE]);
  };
  before(reset);
  after(reset);

  test('the application cannot touch any of the three tables', async () => {
    for (const t of ['otp_requests', 'rate_limits', 'signup_tickets']) {
      for (const q of [`SELECT * FROM ${t}`, `DELETE FROM ${t}`]) {
        await assert.rejects(() => app.query(q), (e) => e.code === '42501',
          `the app can still ${q.split(' ')[0]} ${t}`);
      }
    }
  });

  test('a code is issued, and a resend inside the cooldown is refused with a wait', async () => {
    const first = (await db.query(
      `SELECT * FROM otp_issue($1, ${H('a')}, 'whatsapp', interval '5 min',
                                     interval '60 sec')`, [PHONE])).rows[0];
    assert.equal(first.outcome, 'sent');
    assert.ok(first.expires_at > new Date());

    const again = (await db.query(
      `SELECT * FROM otp_issue($1, ${H('b')}, 'whatsapp', interval '5 min',
                                     interval '60 sec')`, [PHONE])).rows[0];
    assert.equal(again.outcome, 'cooldown');
    assert.ok(again.retry_after > 0 && again.retry_after <= 60,
      `retryAfterSeconds was ${again.retry_after}`);
  });

  test('and the daily cap, which a sweeper cannot reset', async () => {
    // `mokawlon-40`: it was `sent_count_today` on the request row, so the
    // expired-OTP sweeper nobody has written would have handed every phone a
    // fresh ten sends by deleting a row whose expiry says it is finished with
    // — and sends is the outer factor of `sends_per_day × max_attempts`. Third
    // time this week a guard's second job was invisible from where the edit
    // would be made.
    await reset();
    const cap = Number(await one('SELECT otp_max_sends_per_day() AS v'));
    let sent = 0, stopped = null;
    for (let i = 0; i < cap + 2; i++) {
      const o = (await db.query(
        `SELECT outcome FROM otp_issue($1, ${H('c')}, 'whatsapp', interval '5 min',
                                       interval '0 sec')`, [PHONE])).rows[0].outcome;
      if (o !== 'sent') { stopped = o; break; }
      sent++;
    }
    assert.deepEqual([sent, stopped], [cap, 'daily_limit']);

    // And the sweeper a tidy commit would write.
    await db.query('DELETE FROM otp_requests WHERE expires_at < now() OR phone = $1', [PHONE]);
    assert.equal((await db.query(
      `SELECT outcome FROM otp_issue($1, ${H('d')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE])).rows[0].outcome,
      'daily_limit', 'deleting the request row handed the phone a fresh daily budget');
  });

  test('a refused take does not count itself, or the meter runs away', async () => {
    // `push_quota_take` had this right with the reason in a test — "otherwise
    // the meter runs away and a quiet day never lets anyone back under" — and
    // `rate_limit_take` charged first and decided after, so five calls against
    // a cap of three left the counter at five.
    //
    // Harmless there only because `rate_limits` has no upper CHECK.
    // `mokawlon-90` found the same inversion in the demo meter while it lived
    // on `otp_requests`, where there WAS one: 960 refused guesses drove it into
    // `CHECK (demo_attempts BETWEEN 0 AND 1000)`, and a reviewer submitting the
    // CORRECT code then got a database exception rather than a session — a
    // denial of service on the one login path that exists for app review.
    await db.query(`DELETE FROM rate_limits WHERE scope = 'probe'`);
    const takes = [];
    for (let i = 0; i < 5; i++) {
      takes.push(await one(`SELECT rate_limit_take('probe','runaway',NULL,NULL,3) AS v`));
    }
    assert.deepEqual(takes, [true, true, true, false, false]);
    assert.equal(Number(await one(
      `SELECT day_count AS v FROM rate_limits WHERE scope='probe' AND key='runaway'`)), 3,
      'the meter counted the calls it refused, so it climbs without bound');
  });

  test('a meter with no ceiling is refused, loudly, on the first call', async () => {
    // `p_per_day < 1` was the guard, and NULL < 1 is NULL — so a NULL ceiling
    // fell through, and then the INSERT path (which has no WHERE to satisfy)
    // allowed the FIRST take of the day and the `ON CONFLICT … WHERE` refused
    // every one after it forever. "The first login attempt of the day works and
    // nothing after it does", from an unset environment variable arriving as
    // NULL. (`mokawlon-90`, in a guard added one commit earlier to fix a meter.)
    //
    // Loud rather than safe: a daily meter with no daily cap is a programming
    // error, and returning false would silently throttle a scope to zero.
    await assert.rejects(
      () => db.query(`SELECT rate_limit_take('nullprobe','k',NULL,NULL,NULL)`),
      (e) => e.code === '22023', 'a NULL daily ceiling was accepted');
    await assert.rejects(
      () => db.query(`SELECT rate_limit_take('nullprobe','k',NULL,NULL,0)`),
      (e) => e.code === '22023');

    // And the fourth combination of the two nullable ceilings: a per-window cap
    // with no window never resets, so the counter climbs to the cap and the
    // scope is locked out permanently. `mokawlon-40` pushed `window_start` back
    // ten years and it was still refused.
    await assert.rejects(
      () => db.query(`SELECT rate_limit_take('nullprobe','k',3,NULL,10)`),
      (e) => e.code === '22023', 'a per-window cap with no window was accepted');
  });

  test('and a day-only meter leaves the window columns alone', async () => {
    // So a row says which kind of meter it is. They used to climb for a scope
    // with no window, and an operator reading `rate_limits` saw what looked
    // like a window meter and was not one. (`mokawlon-40`.)
    await db.query(`DELETE FROM rate_limits WHERE scope = 'dayonly'`);
    for (let i = 0; i < 3; i++) {
      await db.query(`SELECT rate_limit_take('dayonly','k',NULL,NULL,10)`);
    }
    const r = (await db.query(
      `SELECT window_count, day_count FROM rate_limits WHERE scope='dayonly'`)).rows[0];
    assert.equal(Number(r.dayCount ?? r.day_count), 3);
    assert.equal(Number(r.windowCount ?? r.window_count), 0,
      'a day-only meter is keeping a window counter nothing resets');
  });

  test('a cooldown may not outlive the code it guards', async () => {
    // The cooldown stays on the request row, and the reason is that a row is
    // swept only once expired, and an expired row is one whose cooldown has
    // passed. That holds when the TTL is at least the cooldown, and both are
    // arguments — `mokawlon-40` inverted them, swept, and the cooldown was
    // gone. Nobody would pass that pair, which is what made it worth closing:
    // it is a bound stated in prose resting on a relationship nobody checks,
    // the same shape as "the column grants bound these tables".
    await assert.rejects(
      () => db.query(`SELECT otp_issue($1, ${H('x')}, 'whatsapp',
                                       interval '1 s', interval '1 hour')`, [PHONE]),
      (e) => e.code === '22023');

    // And NULL on either side, because the guard shipped without `IS NULL` and
    // carried the bug it was added to prevent: `last_sent_at > now() - NULL` is
    // NULL, so the cooldown check never fired and there was no cooldown at all
    // — silently, since the mechanism works for every value that is not NULL.
    // Fourth instance of that shape in three days, and the second in a guard
    // written to fix the previous one. (`mokawlon-40`, who asked for the line
    // and then asked what it does when either side is NULL.)
    for (const [ttl, cooldown] of [["interval '5 min'", 'NULL'],
                                   ['NULL', "interval '60 sec'"],
                                   ['NULL', 'NULL']]) {
      await assert.rejects(
        () => db.query(`SELECT otp_issue($1, ${H('x')}, 'whatsapp', ${ttl}, ${cooldown})`, [PHONE]),
        (e) => e.code === '22023', `otp_issue accepted ttl=${ttl} cooldown=${cooldown}`);
    }
  });

  test('a wrong code counts, a right one verifies, and a repeat is refused without a count', async () => {
    await reset();
    await db.query(`SELECT otp_issue($1, ${H('right')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE]);
    const wrong = (await db.query(
      `SELECT * FROM otp_verify($1, ${H('wrong')}, ${H('proof')})`, [PHONE])).rows[0];
    assert.deepEqual([wrong.outcome, wrong.attempts_remaining], ['wrong_code', 4]);

    assert.equal((await db.query(
      `SELECT outcome FROM otp_verify($1, ${H('right')}, ${H('proof')})`, [PHONE])).rows[0].outcome, 'ok');
    // 0220 reverses `backend/functions/index.js:1079-1100`'s idempotent retry: one verification
    // per code, right or wrong, and the refusal is answered before the hash is compared.
    for (const h of [H('right'), H('wrong')]) {
      assert.equal((await db.query(
        `SELECT outcome FROM otp_verify($1, ${h}, ${H('proof2')})`, [PHONE])).rows[0].outcome, 'no_pending_code');
    }
    assert.equal(await one('SELECT attempts AS v FROM otp_requests WHERE phone=$1', [PHONE]), 2,
      'a verify of a used code was counted');
  });

  test('a NULL hash is not a wrong code, and it was a login', async () => {
    // The worst bug of the migration, and it was found while arguing about a
    // lint rather than while looking for a hole. `IF cur.code_hash <> p_hash
    // THEN outcome := 'wrong_code'; RETURN; END IF;` — and `x <> NULL` is NULL,
    // so with a NULL hash the wrong-code branch did not fire and execution fell
    // through to `SET verified_at = now()` and `outcome := 'ok'`.
    //
    // Measured before the fix: `otp_verify(phone, NULL)` returned ok and marked
    // the row verified, for any phone with a pending code. `otp_verify` is
    // granted to `mokawlon_app`. That is the whole of login, for anybody.
    // (`mokawlon-90`, listing the eight guards their own lint could not see.)
    await reset();
    await db.query(`SELECT otp_issue($1, ${H('secret')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE]);
    await assert.rejects(() => db.query(`SELECT otp_verify($1, NULL, ${H('proof')})`, [PHONE]),
      (e) => e.code === '22023', 'a NULL hash verified a code');
    await assert.rejects(() => db.query(`SELECT otp_verify(NULL, ${H('secret')}, ${H('proof')})`),
      (e) => e.code === '22023');
    await assert.rejects(() => db.query(`SELECT otp_verify($1, ${H('secret')}, NULL)`, [PHONE]),
      (e) => e.code === '22023', 'a verification was recorded with no proof to show for it');
    assert.equal(await one(
      'SELECT (verified_at IS NOT NULL) AS v FROM otp_requests WHERE phone=$1', [PHONE]), false,
      'the row was marked verified by a call that supplied no hash');
    // ...and the real code still works, so the guard has not eaten the feature.
    assert.equal((await db.query(
      `SELECT outcome FROM otp_verify($1, ${H('secret')}, ${H('proof')})`, [PHONE])).rows[0].outcome, 'ok');
  });

  test('the attempt ceiling is a ceiling, and it is not resettable from outside', async () => {
    await reset();
    await db.query(`SELECT otp_issue($1, ${H('right')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE]);
    for (let i = 0; i < 5; i++) {
      await db.query(`SELECT outcome FROM otp_verify($1, ${H('wrong')}, ${H('proof')})`, [PHONE]);
    }
    const done = (await db.query(
      `SELECT * FROM otp_verify($1, ${H('right')}, ${H('proof')})`, [PHONE])).rows[0];
    assert.deepEqual([done.outcome, done.attempts_remaining], ['too_many_attempts', 0],
      'the correct code was accepted after the attempt budget was spent');
  });

  test('a re-issued code never inherits the previous verification', async () => {
    // Otherwise a resend hands back a verified session for a code nobody typed.
    await reset();
    await db.query(`SELECT otp_issue($1, ${H('one')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE]);
    await db.query(`SELECT otp_verify($1, ${H('one')}, ${H('proof')})`, [PHONE]);
    await db.query(`SELECT otp_issue($1, ${H('two')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE]);
    const r = (await db.query(
      `SELECT verified_at, attempts, proof_hash FROM otp_requests WHERE phone = $1`, [PHONE])).rows[0];
    assert.equal(r.verified_at, null, 'a resend carried the old verification forward');
    assert.equal(r.attempts, 0);
    assert.equal(r.proof_hash, null, 'a resend carried the old proof forward');
  });

  test('an expired code says so, and an unknown phone says something different', async () => {
    await reset();
    assert.equal((await db.query(
      `SELECT outcome FROM otp_verify($1, ${H('x')}, ${H('proof')})`, [PHONE])).rows[0].outcome,
      'no_pending_code');
    await db.query(`SELECT otp_issue($1, ${H('x')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE]);
    await db.query(`UPDATE otp_requests SET expires_at = now() - interval '1 s' WHERE phone=$1`, [PHONE]);
    assert.equal((await db.query(
      `SELECT outcome FROM otp_verify($1, ${H('x')}, ${H('proof')})`, [PHONE])).rows[0].outcome, 'expired');
  });

  test('the attempt ceiling is the database’s number, pinned to the JS', async () => {
    // `MAX_VERIFY_ATTEMPTS = 5` decides how many guesses a six-digit code
    // survives, which is the authentication decision rather than a policy about
    // cost — so it is not the caller's to choose, and the caller here is the
    // role that serves anonymous login requests. (`mokawlon-90`.)
    const js = Number(/MAX_VERIFY_ATTEMPTS\s*=\s*(\d+)/.exec(read('backend/functions/index.js'))[1]);
    assert.equal(Number(await one('SELECT otp_max_attempts() AS v')), js);
  });

  test('a code that has expired can no longer be bound to an account', async () => {
    // The two halves of `backend/functions/index.js:1085-1099` were split, and the
    // argument that made the first safe lives in the second: the replay window
    // is safe only because it is the window the code was already valid for.
    // Nothing deletes an `otp_requests` row, so without the expiry check a code
    // verified last month is still bindable. (`mokawlon-90`.)
    await reset();
    await db.query(`SELECT otp_issue($1, ${H('ok')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE]);
    await db.query(`SELECT otp_verify($1, ${H('ok')}, ${H('proof')})`, [PHONE]);
    const acct = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555880009') RETURNING id`)).rows[0].id;
    assert.equal(await one('SELECT otp_bind_account($1,$2) AS v', [PHONE, acct]), true);

    await db.query('UPDATE otp_requests SET expires_at = now() - interval \'1 s\' WHERE phone=$1', [PHONE]);
    assert.equal(await one('SELECT otp_bind_account($1,$2) AS v', [PHONE, acct]), false,
      'a verification outlived the window the code was valid for');
    await db.query('DELETE FROM accounts WHERE id = $1', [acct]);
  });

  test('and a NULL account binds nothing, rather than binding nothing and saying yes', async () => {
    // `verified_account IS NULL OR verified_account = p_account` matched every
    // unbound row when `p_account` was NULL, wrote NULL over NULL, and RETURNING
    // reported a row — so a caller that had lost its account id was told the
    // verification was bound to it. The function was `LANGUAGE sql` and could
    // not raise; it is plpgsql now, because `false` here means «there was no
    // verified code to bind», which is a thing a caller retries.
    //
    // Found by the one-NULL probe: the suite binds real account ids, so the
    // fixture was already there and only the argument was wrong.
    await reset();
    await db.query(`SELECT otp_issue($1, ${H('ok')}, 'whatsapp', interval '5 min',
                                     interval '0 sec')`, [PHONE]);
    await db.query(`SELECT otp_verify($1, ${H('ok')}, ${H('proof')})`, [PHONE]);
    for (const args of [[PHONE, null], [null, null]]) {
      await assert.rejects(() => db.query('SELECT otp_bind_account($1::text,$2::uuid)', args),
        (e) => e.code === '22023', 'a NULL account was accepted');
    }
    assert.equal(await one(
      'SELECT (verified_account IS NULL) AS v FROM otp_requests WHERE phone=$1', [PHONE]), true);
    // ...and a real one still binds, so the guard has not eaten the feature.
    const a2 = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555880010') RETURNING id`)).rows[0].id;
    assert.equal(await one('SELECT otp_bind_account($1,$2) AS v', [PHONE, a2]), true);
    await db.query('DELETE FROM accounts WHERE id = $1', [a2]);
  });

  test('the rate limit counts per window and per day, and refuses past either', async () => {
    const take = async (perWindow, perDay) => (await db.query(
      `SELECT rate_limit_take('probe', $1, $2, interval '1 hour', $3) AS v`,
      [PHONE, perWindow, perDay])).rows[0].v;
    await db.query(`DELETE FROM rate_limits WHERE scope='probe' AND key=$1`, [PHONE]);
    assert.equal(await take(2, 10), true);
    assert.equal(await take(2, 10), true);
    assert.equal(await take(2, 10), false, 'the third use inside a window was allowed past two');
    // A refusal does NOT count, which is `push_quota_take`'s rule and the
    // original's order — `backend/functions/index.js:681` checks before it writes.
    // This test asserted the opposite until the inversion was found, and the
    // sentence it carried ("a refusal still counts, which is what makes a
    // ceiling a ceiling") was a plausible argument for the wrong behaviour: a
    // meter that counts its own refusals climbs without bound, so a quiet day
    // never lets anyone back under, and where there is an upper CHECK it
    // becomes a denial of service.
    assert.equal(Number((await db.query(
      `SELECT window_count AS v FROM rate_limits WHERE scope='probe' AND key=$1`,
      [PHONE])).rows[0].v), 2);
  });
});

// ---------------------------------------------------------------------------
describe('a demo number pays no cooldown, and is metered instead', () => {
  // `backend/functions/index.js:666-671` names the hole this closes, in the original's
  // own words: "The demo path deliberately skips the `otp_requests` record …
  // so a demo number could be guessed at without limit, and a hit minted a
  // session for a real, listed account." The port arrived with the exemption
  // that makes the hole and without `countDemoAttempt`, which is what closed
  // it. `mokawlon-90` spent 200 guesses on a demo number to show it.
  const DEMO = '+966555881001';
  const H = (x) => `sha256('${x}')`;

  before(async () => {
    await db.query('DELETE FROM otp_requests WHERE phone = $1', [DEMO]);
    await db.query(
      `INSERT INTO demo_accounts (phone, note) VALUES ($1, 'store review')
       ON CONFLICT DO NOTHING`, [DEMO]);
  });
  after(async () => {
    await db.query('DELETE FROM demo_accounts WHERE phone = $1', [DEMO]);
    await db.query('DELETE FROM otp_requests WHERE phone = $1', [DEMO]);
  });

  test('which number is a demo number is a fact, not an argument', async () => {
    // It was a boolean the caller passed, and it skipped both the cooldown and
    // the daily cap — six sends against a cap of one. Worse, the exemption read
    // the STORED value, so one demo call left the row flagged and the next
    // honest call was bypassed too. (`mokawlon-40`.)
    const args = (await one(
      `SELECT pg_get_function_identity_arguments(oid) AS v
         FROM pg_proc WHERE proname = 'otp_issue'`));
    assert.ok(!/boolean/.test(args), `otp_issue still takes a flag: ${args}`);
    // And the list is nobody's to read but the owner's: the numbers that skip
    // the rate limit are worth as much to an attacker as to a reviewer.
    await assert.rejects(() => app.query('SELECT * FROM demo_accounts'),
      (e) => e.code === '42501');
  });

  test('it is exempt from the cooldown, which is the point', async () => {
    for (const c of ['a', 'b', 'c']) {
      assert.equal((await db.query(
        `SELECT outcome FROM otp_issue($1, ${H(c)}, 'whatsapp', interval '5 min',
                                       interval '60 sec')`, [DEMO])).rows[0].outcome, 'sent',
        'a reviewer cannot receive a Saudi SMS and cannot wait a minute between tries');
    }
  });

  test('and metered per day instead, because a free resend resets attempts', async () => {
    const js = Number(/MAX_DEMO_ATTEMPTS_PER_DAY\s*=\s*(\d+)/.exec(read('backend/functions/index.js'))[1]);
    assert.equal(Number(await one('SELECT otp_demo_max_attempts_per_day() AS v')), js);

    await db.query('DELETE FROM rate_limits WHERE key = $1', [DEMO]);
    let stopped = null, guesses = 0;
    for (let round = 0; round < 40 && !stopped; round++) {
      const issued = (await db.query(
        `SELECT outcome FROM otp_issue($1, ${H('real')}, 'whatsapp', interval '5 min',
                                       interval '60 sec')`, [DEMO])).rows[0].outcome;
      if (issued !== 'sent') { stopped = issued; break; }
      for (let g = 0; g < 5; g++) {
        guesses++;
        const o = (await db.query(
          `SELECT outcome FROM otp_verify($1, ${H('guess')}, ${H('proof')})`, [DEMO])).rows[0].outcome;
        if (o === 'too_many_attempts') { stopped = o; break; }
      }
    }
    assert.equal(stopped, 'too_many_attempts',
      `forty free resends were accepted: a demo code can be guessed at without limit`);
    assert.ok(guesses <= js + 5, `${guesses} guesses spent against a ceiling of ${js}`);
  });
});

describe('the second factor is a counted attempt, spent once, by the sign-in that asked', () => {
  // Every moderator here is ENROLLED, and enrolling is the moderator's own act,
  // so it is done as them. A fresh account per case, because every challenge is
  // charged against the account and a shared one would carry its count across.
  let n = 0;
  const as = async (account, session, body) => {
    await db.query('BEGIN');
    try {
      await db.query(
        "SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
        [account, session]);
      const r = await body();
      await db.query('COMMIT');
      return r;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  const signIn = async (account) => (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(16)), now() + interval '90 days')
     RETURNING id`, [account])).rows[0].id;
  const enrolled = async () => {
    const id = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ($1,'مشرف') RETURNING id`,
      [`+9665591${String(++n).padStart(5, '0')}`])).rows[0].id;
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
    const s1 = await signIn(id);
    await as(id, s1, () => db.query(`SELECT moderator_enrol(sha256('an authenticator'::bytea))`));
    return { id, s1, s2: await signIn(id) };
  };
  const challenge = async (m, session) => (await as(m.id, session, () =>
    db.query('SELECT * FROM moderator_totp_challenge()'))).rows[0];
  const elevate = (m, session, ch, step) => as(m.id, session, () =>
    db.query('SELECT moderator_elevate($1, $2)', [ch, step]));
  const moderatorOn = (m, session) => as(m.id, session, () => one('SELECT app_is_moderator() AS v'));
  const clockStep = async () => Number(await one(
    'SELECT floor(extract(epoch FROM now()) / 30)::bigint AS v'));
  const live = (m) => one(
    'SELECT count(*)::int AS v FROM moderator_elevations WHERE account_id = $1 AND revoked_at IS NULL',
    [m.id]);

  test('the challenge returns ciphertext only, and a code elevates only the sign-in that asked', async () => {
    const m = await enrolled();
    // Every login that is not the owner, not just the app: this guard exists to
    // say the challenge is the ONLY route to the ciphertext, and a route open to
    // `mokawlon_worker` is as much a second route as one open to `mokawlon_app`.
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      assert.equal(await one(
        `SELECT has_column_privilege($1,'moderators','totp_secret_enc','SELECT') AS v`, [role]),
        false, `the secret is readable by ${role} some other way than through the challenge`);
    }
    const c = await challenge(m, m.s1);
    assert.ok(Buffer.isBuffer(c.secret_enc) && c.secret_enc.length > 0);
    const step = await clockStep();
    // Another sign-in of the same account cannot spend it: the session is the
    // context's, never an argument (`mokawlon-2f`).
    await assert.rejects(() => elevate(m, m.s2, c.challenge, step),
      (e) => e.code === '42501' && /challenge_invalid/.test(e.message));
    await elevate(m, m.s1, c.challenge, step);
    assert.equal(await moderatorOn(m, m.s1), true);
    assert.equal(await moderatorOn(m, m.s2), false, 'the other sign-in was elevated too');
  });

  test('a time step already used is refused, on any sign-in of the moderator', async () => {
    // RFC 6238 §5.2 (`mokawlon-2f`): six digits stay valid for their step and the
    // drift either side, so a code seen over a shoulder would elevate a second
    // sign-in inside that minute.
    const m = await enrolled();
    const step = await clockStep();
    await db.query('UPDATE moderators SET totp_last_step = $1 WHERE account_id = $2', [step, m.id]);
    const c = await challenge(m, m.s2);
    await assert.rejects(() => elevate(m, m.s2, c.challenge, step),
      (e) => e.code === '42501' && /code_reused/.test(e.message));
    assert.equal(await moderatorOn(m, m.s2), false);
    await elevate(m, m.s2, c.challenge, step + 1);
    assert.equal(await moderatorOn(m, m.s2), true);
  });

  test('a step outside the database’s clock is refused, and moves nothing', async () => {
    // The last step only rises, so a far-future step would refuse every real
    // code for days (`mokawlon-2f`).
    const m = await enrolled();
    const c = await challenge(m, m.s1);
    const far = (await clockStep()) + 5;
    await assert.rejects(() => elevate(m, m.s1, c.challenge, far),
      (e) => e.code === '42501' && /step_out_of_window/.test(e.message));
    assert.equal(await one('SELECT totp_last_step AS v FROM moderators WHERE account_id = $1', [m.id]),
      null);
  });

  test('one challenge cannot elevate twice, even at the same moment', async () => {
    // Two connections. The second waits on the first's row, then finds the
    // challenge spent — or, if it arrives after the commit, the sign-in already
    // elevated. Either way one challenge makes one elevation (`mokawlon-2f`).
    const m = await enrolled();
    const c = await challenge(m, m.s1);
    const step = await clockStep();
    const ctx = "SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)";
    await db.query('BEGIN');
    await db.query(ctx, [m.id, m.s1]);
    await app.query('BEGIN');
    await app.query(ctx, [m.id, m.s1]);
    try {
      await db.query('SELECT moderator_elevate($1, $2)', [c.challenge, step]);
      // The outcome is captured when the query starts. The handler used to be
      // attached only after the COMMIT, so the rejection could arrive first on
      // the other socket, and node:test failed a test the database had passed
      // (`mokawlon-2f`).
      const second = app.query('SELECT moderator_elevate($1, $2)', [c.challenge, step])
        .then(() => null, (e) => e);
      await new Promise((resolve) => setTimeout(resolve, 150));
      await db.query('COMMIT');
      const err = await second;
      assert.ok(err && /challenge_invalid|already_elevated/.test(err.message),
        `the second elevation was not refused: ${err}`);
    } finally {
      await db.query('ROLLBACK').catch(() => {});
      await app.query('ROLLBACK').catch(() => {});
    }
    assert.equal(await live(m), 1);
  });

  test('five recorded failures lock the account out of further attempts', async () => {
    const m = await enrolled();
    for (let i = 0; i < 5; i++) {
      const c = await challenge(m, m.s1);
      await as(m.id, m.s1, () => db.query('SELECT moderator_totp_fail($1)', [c.challenge]));
    }
    await assert.rejects(() => challenge(m, m.s1),
      (e) => e.code === '54000' && /too_many_attempts/.test(e.message));
  });

  test('and a failure is recorded only by the sign-in the challenge was issued to', async () => {
    const m = await enrolled();
    const c = await challenge(m, m.s1);
    await assert.rejects(() => as(m.id, m.s2, () => db.query('SELECT moderator_totp_fail($1)', [c.challenge])),
      (e) => e.code === '42501' && /challenge_invalid/.test(e.message));
    await as(m.id, m.s1, () => db.query('SELECT moderator_totp_fail($1)', [c.challenge]));
  });

  test('an unsettled challenge counts as a failure from the moment it is issued', async () => {
    // The API may never report a wrong code — it crashed, or forgot — and the
    // database does not depend on being told. Counting only challenges past
    // their ninety seconds let an API hold five fresh ones open and check five
    // codes on top of any recorded failures (`mokawlon-2f`). A correct flow
    // settles each challenge before asking for the next, so it never trips this.
    const m = await enrolled();
    for (let i = 0; i < 5; i++) await challenge(m, m.s1);
    await assert.rejects(() => challenge(m, m.s1),
      (e) => e.code === '54000' && /too_many_attempts/.test(e.message));
  });

  test('and the lockout holds against a burst of simultaneous attempts', async () => {
    // The count was an unlocked read: at four failures, six parallel requests
    // all saw four and six challenges were issued (`mokawlon-2f`). The account's
    // row is locked first now, so they queue and count each other. Queued, the
    // last can wait past the app role's fifteen-second statement timeout on a
    // loaded machine, which fails as a timeout rather than as the lockout
    // (`mokawlon-e6`), so each attempt here may wait a minute.
    const m = await enrolled();
    for (let i = 0; i < 4; i++) {
      const c = await challenge(m, m.s1);
      await as(m.id, m.s1, () => db.query('SELECT moderator_totp_fail($1)', [c.challenge]));
    }
    const clients = await Promise.all(Array.from({ length: 6 }, async () => {
      const c = new pg.Client({ connectionString: APP_URL });
      await c.connect();
      return c;
    }));
    try {
      const results = await Promise.allSettled(clients.map(async (c) => {
        await c.query('BEGIN');
        try {
          await c.query(
            "SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
            [m.id, m.s1]);
          await c.query("SET LOCAL statement_timeout = '60s'");
          const r = await c.query('SELECT * FROM moderator_totp_challenge()');
          await c.query('COMMIT');
          return r.rows[0];
        } catch (e) { await c.query('ROLLBACK'); throw e; }
      }));
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1,
        'more than one challenge was issued past the lockout');
      assert.ok(results.filter((r) => r.status === 'rejected')
        .every((r) => /too_many_attempts/.test(r.reason.message)));
    } finally { await Promise.all(clients.map((c) => c.end())); }
  });

  test('and a challenge past its ninety seconds cannot be spent', async () => {
    // Removing the freshness clause left every test green (`mokawlon-e6`). A
    // challenge the lockout already counts must not later elevate.
    const m = await enrolled();
    const c = await challenge(m, m.s1);
    await db.query(
      `UPDATE moderator_totp_challenges SET issued_at = now() - interval '2 minutes' WHERE id = $1`,
      [c.challenge]);
    const step = await clockStep();
    await assert.rejects(() => elevate(m, m.s1, c.challenge, step),
      (e) => e.code === '42501' && /challenge_invalid/.test(e.message));
    assert.equal(await live(m), 0);
  });

  test('and a family revoked for token reuse takes the elevation with it', async () => {
    const m = await enrolled();
    const c = await challenge(m, m.s1);
    await elevate(m, m.s1, c.challenge, await clockStep());
    assert.equal(await live(m), 1);
    await db.query(
      `UPDATE sessions SET revoked_at = now(), revoked_reason = 'reuse'
        WHERE family_id = (SELECT family_id FROM sessions WHERE id = $1)`, [m.s1]);
    assert.equal(await live(m), 0);
    assert.equal(await moderatorOn(m, m.s1), false);
  });
});
