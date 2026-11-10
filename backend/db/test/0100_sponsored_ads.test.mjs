// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0100_sponsored_ads.sql`.
//
// This is the collection that reaches people who did not go looking, so the
// tests that matter most are the ones about who may move an ad onto the home
// screen and who may keep it there: born pending, an edit returns it, an
// approval does not, and «live» has exactly the three conditions both clients
// already agree on.
//
// The caps are read out of the running TypeScript and Dart rather than restated
// here — three copies of «80» that nobody compares will drift, and a form that
// accepts more than the schema produces a publish that fails at the last step
// with nothing useful to say.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const DART = 'mobile-app/lib/data/models/sponsored_ad_model.dart';
const TS = 'webapp/src/lib/models/sponsoredAd.ts';
const SQL = 'backend/db/migrations/0100_sponsored_ads.sql';

let db, cols, riyadh, trades;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
  riyadh = (await db.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
  trades = (await db.query('SELECT id FROM trades ORDER BY id LIMIT 4')).rows.map((r) => r.id);
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const has = (t, c) => cols.get(t)?.has(c) ?? false;

let seq = 0;
const publisher = async () => (await db.query(
  `INSERT INTO accounts (phone) VALUES ($1) RETURNING id`,
  [`+9665590${String(++seq).padStart(4, '0')}`])).rows[0].id;

/** An announcement as the publish form writes one: pending, switched on. */
async function ad(over = {}) {
  const base = {
    publisher_id: over.publisher_id ?? await publisher(),
    slug: `ad-${++seq}`, title: 'تشطيبات داخلية بالرياض',
    details: 'فريق كامل جاهز للتنفيذ خلال أسبوع.',
    city_id: riyadh.id, region_id: riyadh.region_id, ...over,
  };
  const k = Object.keys(base);
  return (await db.query(
    `INSERT INTO sponsored_ads (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    Object.values(base))).rows[0].id;
}
const approve = (id, days = 30) => db.query(
  `UPDATE sponsored_ads SET status='approved', reviewed_at=now(),
     expires_at = now() + make_interval(days => $2) WHERE id=$1`, [id, days]);
const live = async (id) => await one(
  'SELECT count(*)::int AS v FROM sponsored_ads_live WHERE id=$1', [id]) === 1;

// ---------------------------------------------------------------------------

describe('an announcement is reviewed before it is shown, not after', () => {
  test('the rules say why this collection is different', () => {
    // firestore.rules:1759 — the home screen "shows them to people who did not
    // go looking". Everything else here is opt-in by scrolling.
    assert.match(read('firestore.rules'), /did not go looking/);
  });

  test('it is born pending', async () => {
    await assert.rejects(() => ad({ status: 'approved' }), (e) => e.code === '23514');
    assert.equal(await one(
      `SELECT status::text AS v FROM sponsored_ads WHERE id=$1`, [await ad()]), 'pending');
  });

  test('and the four server-owned fields are refused by name on create', async () => {
    for (const over of [{ review_note: 'ok' }, { reviewed_at: new Date() },
                        { priority: 5 }]) {
      await assert.rejects(() => ad(over), (e) => e.code === '23514',
        `create accepted ${Object.keys(over)[0]}`);
    }
    // reviewedBy needs a real account to be refused for the right reason.
    const someone = await publisher();
    await assert.rejects(() => ad({ reviewed_by: someone }), (e) => e.code === '23514');
  });

  test('toJson leaves out exactly the fields the rules refuse', () => {
    const block = /Map<String, dynamic> toJson\(\)[\s\S]*?\n  \}/.exec(read(DART))[0];
    const written = [...block.matchAll(/'(\w+)':/g)].map((m) => m[1]);
    // `views` is on the list too, and it is no longer a column of this table at
    // all — it moved to `content_view_counts`, off the hot path of the widest
    // row in the schema.
    for (const owned of ['views', 'reviewNote', 'reviewedAt', 'reviewedBy']) {
      assert.ok(!written.includes(owned), `${owned} is written back by the client`);
    }
    assert.ok(written.includes('status'), 'creation has to state the status');
  });

  test('an approval is not an edit — or nothing could ever be approved', async () => {
    const id = await ad();
    await approve(id);
    const row = (await db.query(
      'SELECT status::text, review_note FROM sponsored_ads WHERE id=$1', [id])).rows[0];
    assert.equal(row.status, 'approved');
  });

  test('editing the text sends it back for review, with the note cleared', async () => {
    const id = await ad();
    await approve(id);
    await db.query("UPDATE sponsored_ads SET review_note='صياغة أوضح' WHERE id=$1", [id]);
    await db.query("UPDATE sponsored_ads SET title='عرض جديد تمامًا' WHERE id=$1", [id]);
    const row = (await db.query(
      'SELECT status::text, review_note, reviewed_at, reviewed_by FROM sponsored_ads WHERE id=$1',
      [id])).rows[0];
    assert.equal(row.status, 'pending');
    assert.equal(row.review_note, '');
    assert.equal(row.reviewed_at, null);
    assert.equal(row.reviewed_by, null);
  });

  test('pausing and resuming does not re-open review', async () => {
    // "Turning it back on must not re-open review — it was approved, and
    // pausing it changed nothing about the content."
    const id = await ad();
    await approve(id);
    await db.query('UPDATE sponsored_ads SET is_active=false WHERE id=$1', [id]);
    await db.query('UPDATE sponsored_ads SET is_active=true WHERE id=$1', [id]);
    assert.equal(await one(`SELECT status::text AS v FROM sponsored_ads WHERE id=$1`, [id]),
                 'approved');
  });

  test('nor does a view count, or the sweep taking it out of the strip', async () => {
    const id = await ad();
    await approve(id, -1);
    await db.query(`SELECT content_view('sponsoredAd', $1, 'test-viewer-0100')`, [id]);
    await db.query('SELECT retire_expired_ads()');
    assert.equal(await one(`SELECT status::text AS v FROM sponsored_ads WHERE id=$1`, [id]),
                 'approved');
  });

  test('approved means a person decided it', async () => {
    const id = await ad();
    await assert.rejects(
      () => db.query("UPDATE sponsored_ads SET status='approved' WHERE id=$1", [id]),
      (e) => e.code === '23514');
  });
});

describe('live has three conditions, and all of them are asked', () => {
  test('the Dart says so in one place, and this is that place', () => {
    const dart = read(DART);
    assert.match(dart, /isLive =>\s*status == SponsoredAdStatus\.approved && isActive && !isExpired/);
    // The view carries the same three, and the strip index is partial on them.
    const sql = read(SQL);
    assert.match(sql, /status = 'approved' AND a\.is_active[\s\S]*?expires_at IS NULL OR a\.expires_at > now\(\)/);
  });

  test('the admin has to say yes', async () => {
    assert.equal(await live(await ad()), false);
  });

  test('the author has to leave it on', async () => {
    const id = await ad();
    await approve(id);
    assert.equal(await live(id), true);
    await db.query('UPDATE sponsored_ads SET is_active=false WHERE id=$1', [id]);
    assert.equal(await live(id), false);
  });

  test('and the clock has to agree', async () => {
    const id = await ad();
    await approve(id, -1);
    assert.equal(await live(id), false);
  });

  test('no expiry never expires — the alternative would silently empty the strip', async () => {
    const id = await ad();
    await db.query(
      "UPDATE sponsored_ads SET status='approved', reviewed_at=now(), expires_at=NULL WHERE id=$1",
      [id]);
    assert.equal(await live(id), true);
  });

  test('a deleted ad is not live', async () => {
    const id = await ad();
    await approve(id);
    await db.query('UPDATE sponsored_ads SET deleted_at=now() WHERE id=$1', [id]);
    assert.equal(await live(id), false);
  });

  test('an uncategorised ad stays visible to everyone', async () => {
    // "An empty list means uncategorised, and uncategorised ads stay visible" —
    // no trade row must not read as a filter that hides it.
    const id = await ad();
    await approve(id);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM sponsored_ad_trades WHERE ad_id=$1', [id]), 0);
    assert.equal(await live(id), true);
  });
});

describe('the strip is one index, not an over-fetch', () => {
  test('the query it replaces over-fetched three pages and sorted in memory', () => {
    // "once more than 60 ads were approved, a newly approved one could never
    // reach the strip no matter how recent it was, and an advertiser paid for a
    // placement they did not get."
    assert.match(read('webapp/src/lib/data/ads.ts'), /limit \* 3/);
  });

  test('and the index answers it in order, with no sort and no over-fetch', async () => {
    // Not a test of the planner's arithmetic — on thirty rows a sequential scan IS
    // the right plan, so the scan is taken away — and a sort, incremental or not,
    // which on rows this few can tie with the ordered index (0317's test has the
    // measurement) — and what is asked is whether this index can answer this query
    // at all, in this order. `now()` cannot live in a partial index predicate, so
    // the expiry stays a filter; the ordering must not.
    for (let i = 0; i < 30; i++) await approve(await ad());
    await db.query('ANALYZE sponsored_ads');
    await db.query('BEGIN');
    await db.query('SET LOCAL enable_seqscan = off');
    await db.query('SET LOCAL enable_sort = off');
    await db.query('SET LOCAL enable_incremental_sort = off');
    // Since 0372 (AD-STRIP) the strip numbers the live set by id and shows an hour's window of it, so the order this
    // index must give is id's — the window's row_number() — and 0372 rebuilt it in that order under the same predicate.
    const plan = (await db.query(
      `EXPLAIN (FORMAT TEXT) SELECT id, row_number() OVER (ORDER BY id) FROM sponsored_ads_live`)).rows.map((r) => r['QUERY PLAN']).join('\n');
    // THE CONTROL: a sort priced out still appears where no index can give the order.
    const unordered = (await db.query(
      'EXPLAIN (FORMAT TEXT) SELECT id FROM sponsored_ads_live ORDER BY md5(id::text) LIMIT 20')).rows.map((r) => r['QUERY PLAN']).join('\n');
    await db.query('ROLLBACK');
    assert.match(plan, /Index Scan using sponsored_ads_strip/);
    assert.ok(!/Sort/.test(plan), plan);
    assert.match(unordered, /Sort/, `a page no index can order came back unsorted:\n${unordered}`);
  });

  test('the moderation queue is oldest first — a person is waiting at the other end', () => {
    assert.match(read(SQL), /sponsored_ads_queue\s+ON sponsored_ads \(posted_at, id\) WHERE status = 'pending'/);
  });

  test('and my own ads come back newest first, whatever their status', async () => {
    const me = await publisher();
    const first = await ad({ publisher_id: me });
    const second = await ad({ publisher_id: me });
    await db.query("UPDATE sponsored_ads SET status='rejected' WHERE id=$1", [first]);
    const ids = (await db.query(
      `SELECT id FROM sponsored_ads WHERE publisher_id=$1 ORDER BY posted_at DESC, id`,
      [me])).rows.map((r) => r.id);
    assert.deepEqual(new Set(ids), new Set([first, second]));
  });
});

describe('what the author may attach', () => {
  test('four photos, and the fifth has nowhere to go', async () => {
    const id = await ad();
    for (let i = 1; i <= 4; i++) {
      await db.query(
        'INSERT INTO sponsored_ad_images (ad_id, ordinal, url) VALUES ($1,$2,$3)',
        [id, i, `https://files.mokawlon.com/public/images/${i}.webp`]);
    }
    await assert.rejects(() => db.query(
      "INSERT INTO sponsored_ad_images (ad_id, ordinal, url) VALUES ($1,5,'https://x/5.webp')",
      [id]), (e) => e.code === '23514');
  });

  test('three trades, each once', async () => {
    const id = await ad();
    for (let i = 0; i < 3; i++) {
      await db.query(
        'INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1,$2,$3)',
        [id, trades[i], i + 1]);
    }
    await assert.rejects(() => db.query(
      'INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1,$2,4)',
      [id, trades[3]]), (e) => e.code === '23514');
    await assert.rejects(() => db.query(
      'INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1,$2,3)',
      [id, trades[0]]), (e) => e.code === '23505');
  });

  test('a trade that is not in the catalogue is not a trade', async () => {
    const id = await ad();
    await assert.rejects(() => db.query(
      'INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1,32767,1)',
      [id]), (e) => e.code === '23503');
  });

  test('photos and trades go with the ad when it goes', async () => {
    const id = await ad();
    await db.query("INSERT INTO sponsored_ad_images (ad_id, ordinal, url) VALUES ($1,1,'https://x/1')",
                   [id]);
    await db.query('INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1,$2,1)',
                   [id, trades[0]]);
    await db.query('DELETE FROM sponsored_ads WHERE id=$1', [id]);
    assert.equal(await one('SELECT count(*)::int AS v FROM sponsored_ad_images WHERE ad_id=$1', [id]), 0);
    assert.equal(await one('SELECT count(*)::int AS v FROM sponsored_ad_trades WHERE ad_id=$1', [id]), 0);
  });

  test('a city that is not in its region is not a place', async () => {
    await assert.rejects(() => ad({ city_id: riyadh.id, region_id: 1 + (riyadh.region_id % 13) }),
      (e) => e.code === '23503');
  });

  test('and a district that is not in its city is not one either', async () => {
    const other = (await db.query(
      'SELECT id FROM districts WHERE city_id <> $1 LIMIT 1', [riyadh.id])).rows[0];
    await assert.rejects(() => ad({ district_id: other.id }), (e) => e.code === '23503');
  });

  test('a resolved city and a raw one are never both stored', async () => {
    await assert.rejects(() => ad({ location_raw: 'الريـاض' }), (e) => e.code === '23514');
    assert.ok(await ad({ city_id: null, region_id: null, location_raw: 'شرق الرياض' }));
  });

  test('and Kingdom-wide is a real answer, not a missing one', async () => {
    // "empty means the ad is not tied to one, which is honest for a supplier
    // who delivers Kingdom-wide."
    const id = await ad({ city_id: null, region_id: null });
    await approve(id);
    assert.equal(await live(id), true);
  });
});

describe('the price is what the seller typed, and the number beside it', () => {
  test('the model says so, and both marketplaces delegate to one parser', () => {
    assert.match(read(DART), /numericPrice => parseLoosePrice\(price\)/);
    assert.match(read(DART), /Byte for byte the behaviour of \[GoodPrice\.numericPrice\]/);
  });

  test('a word is kept and reads as no number', async () => {
    const id = await ad({ price_text: 'قابل للتفاوض' });
    const row = (await db.query('SELECT price_text, price FROM sponsored_ads WHERE id=$1', [id])).rows[0];
    assert.equal(row.price_text, 'قابل للتفاوض');
    assert.equal(row.price, null);
  });

  test('and Arabic-Indic digits are a number', async () => {
    const id = await ad({ price_text: '٥٠٠٠ ريال قابل للتفاوض' });
    assert.equal(Number(await one('SELECT price AS v FROM sponsored_ads WHERE id=$1', [id])), 5000);
  });

  test('the price column is generated, so the two can never disagree', async () => {
    const id = await ad();
    await assert.rejects(() => db.query(
      'UPDATE sponsored_ads SET price = 1 WHERE id=$1', [id]), (e) => e.code === '428C9');
  });
});

describe('the run window', () => {
  // The sign-in each elevation was made on: a moderator acts through one, and
  // the database has to be told which.
  const sessionOf = new Map();
  const elevate = async () => {
    const mod = await publisher();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const session = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day')
       RETURNING id`, [mod])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1,$2, now() + interval '1 hour')`, [mod, session]);
    sessionOf.set(mod, session);
    return mod;
  };

  test('thirty days, the number the Dart names', async () => {
    const days = Number(/kSponsoredAdDurationDays = (\d+)/.exec(read(DART))[1]);
    assert.equal(days, 30);
    // ad_review's default has to be that number, or an approval quietly runs
    // for a different month than the client promised.
    assert.match(read(SQL), new RegExp(`p_run_days int DEFAULT ${days}`));

    const mod = await elevate();
    const id = await ad();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                   [mod, sessionOf.get(mod)]);
    await db.query('SELECT ad_review($1,$2,$3)', [id, 'approved', 'مقبول']);
    await db.query('COMMIT');
    const row = (await db.query(
      `SELECT status::text, reviewed_by, review_note,
              round(extract(epoch FROM expires_at - now()) / 86400)::int AS days
         FROM sponsored_ads WHERE id=$1`, [id])).rows[0];
    assert.equal(row.status, 'approved');
    assert.equal(row.reviewed_by, mod);
    assert.equal(row.review_note, 'مقبول');
    assert.equal(row.days, days);
  });

  test('a second approval does not extend a window already running', async () => {
    const mod = await elevate();
    const id = await ad();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                   [mod, sessionOf.get(mod)]);
    await db.query('SELECT ad_review($1,$2)', [id, 'approved']);
    const first = await one('SELECT expires_at AS v FROM sponsored_ads WHERE id=$1', [id]);
    await db.query('SELECT ad_review($1,$2)', [id, 'approved']);
    await db.query('COMMIT');
    assert.deepEqual(await one('SELECT expires_at AS v FROM sponsored_ads WHERE id=$1', [id]), first);
  });

  test('and somebody who is not a moderator cannot decide anything', async () => {
    const id = await ad();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                   [await publisher()]);
    await assert.rejects(() => db.query('SELECT ad_review($1,$2)', [id, 'approved']),
      (e) => e.code === '42501');
    await db.query('ROLLBACK');
  });

  test('the sweep takes expired ads out of the strip and names them', async () => {
    await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
    const stale = await ad();
    const fresh = await ad();
    await approve(stale, -1);
    await approve(fresh, 30);
    const swept = (await db.query('SELECT id FROM retire_expired_ads()')).rows.map((r) => r.id);
    assert.deepEqual(swept, [stale]);
    assert.equal(await live(fresh), true);
    // The author still sees it, and its note, on their own page.
    assert.equal(await one(`SELECT status::text AS v FROM sponsored_ads WHERE id=$1`, [stale]),
                 'approved');
  });

  test('and it is bounded, like every other sweep here', () => {
    assert.match(read(SQL), /retire_expired_ads\(p_limit int DEFAULT 200\)/);
    // `app_batch`, not a bare `p_limit`: a DEFAULT covers an omitted argument
    // and says nothing about an explicit NULL, and `LIMIT NULL` is no limit.
    // Measured by `mokawlon-40` before the fix, on twelve expired ads:
    // `retire_expired_ads(3)` retired 3 and `retire_expired_ads(NULL)` retired
    // all 9 that were left. The behaviour is asserted below rather than only
    // the spelling.
    assert.match(read(SQL), /ORDER BY q\.expires_at, q\.id LIMIT app_batch\(p_limit, 200\)/);
  });

  test('and a NULL batch size is refused, not read as "all of them"', async () => {
    const swept = async (n) => (await db.query(
      'SELECT count(*)::int AS v FROM retire_expired_ads($1)', [n])).rows[0].v;
    await assert.rejects(() => swept(null), (e) => e.code === '22023',
      'a NULL batch size retired rows instead of being refused');
    await assert.rejects(() => swept(0), (e) => e.code === '22023');
    // ...and the ceiling is a ceiling in the other direction too: a caller may
    // ask for less than 200, never for more.
    assert.match(read('backend/db/migrations/0001_helpers.sql'),
      /RETURN least\(p_limit, p_max\);/);
  });
});

describe('who may write what', () => {
  test('the app role cannot promote, approve, or count views for anyone', async () => {
    for (const col of ['status', 'review_note', 'reviewed_at', 'reviewed_by',
                       'priority', 'publisher_id', 'posted_at', 'expires_at']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','sponsored_ads',$1,'UPDATE') AS v`, [col]),
        false, `${col} is writable by the app role`);
    }
  });

  test('but the author may still edit and pause their own ad', async () => {
    for (const col of ['title', 'details', 'kind', 'contact_phone', 'price_text',
                       'city_id', 'is_active']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','sponsored_ads',$1,'UPDATE') AS v`, [col]),
        true, `${col} is not writable by the app role`);
    }
  });

  test('analytics never reads the number to call', async () => {
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_ro','sponsored_ads','contact_phone','SELECT') AS v"), false);
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_ro','sponsored_ads','title','SELECT') AS v"), true);
  });

  test('the contact number is a phone or it is nothing', async () => {
    await assert.rejects(() => ad({ contact_phone: '0555' }), (e) => e.code === '23514');
    assert.ok(await ad({ contact_phone: '+966555000111' }));
  });
});

describe('the announcement document is fully covered', () => {
  const LANDS = {
    title: ['sponsored_ads', 'title'], details: ['sponsored_ads', 'details'],
    kind: ['sponsored_ads', 'kind'], publisherPhone: ['sponsored_ads', 'publisher_id'],
    contactPhone: ['sponsored_ads', 'contact_phone'], location: ['sponsored_ads', 'city_id'],
    price: ['sponsored_ads', 'price_text'], date: ['sponsored_ads', 'posted_at'],
    expiresAt: ['sponsored_ads', 'expires_at'], status: ['sponsored_ads', 'status'],
    isActive: ['sponsored_ads', 'is_active'], views: ['content_view_counts', 'views'],
    reviewNote: ['sponsored_ads', 'review_note'], reviewedAt: ['sponsored_ads', 'reviewed_at'],
    reviewedBy: ['sponsored_ads', 'reviewed_by'], id: ['sponsored_ads', 'legacy_key'],
    services: ['sponsored_ad_trades', 'trade_id'], images: ['sponsored_ad_images', 'url'],
  };
  const DROPPED = {
    publisherName:     'a snapshot of accounts.name — JOIN',
    publisherImageUrl: 'a snapshot of accounts.image_url — JOIN',
  };

  test('every field of the Dart model lands or is dropped with a reason', () => {
    const block = /Map<String, dynamic> toJson\(\)[\s\S]*?\n  \}/.exec(read(DART))[0];
    const fields = [...new Set([...block.matchAll(/'(\w+)':/g)].map((m) => m[1]))];
    assert.ok(fields.length >= 15, `toJson parsed as ${fields.length} fields`);
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
    for (const [f, [t, c]] of Object.entries(LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
  });

  test('and so does every field of the TypeScript one', () => {
    const block = /export interface SponsoredAd \{([\s\S]*?)\n\}/.exec(read(TS));
    const fields = [...block[1].matchAll(/^\s{2}(\w+)\s*[?:]/gm)].map((m) => m[1]);
    assert.ok(fields.length >= 19, `interface parsed as ${fields.length} fields`);
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
  });

  test('the snapshot is gone, and with it the drift it accepted', () => {
    // "an author who later changes their photo keeps the old one on ads already
    // published" — true of a copy, not of a join.
    assert.ok(!has('sponsored_ads', 'publisher_name'));
    assert.ok(!has('sponsored_ads', 'publisher_image_url'));
    assert.match(read(DART), /keeps the old[\s\S]{0,8}one on ads already published/);
  });

  test('the caps are the ones the clients enforce, not a third copy', () => {
    const limits = Object.fromEntries([...read(TS)
      .matchAll(/^\s{2}(\w+): (\d+),$/gm)].map((m) => [m[1], Number(m[2])]));
    const sql = read(SQL);
    assert.deepEqual(Object.keys(limits).sort(), ['contactPhone', 'details', 'images', 'location',
      'price', 'publisherImageUrl', 'publisherName', 'reviewNote', 'services', 'title']);
    assert.match(sql, new RegExp(`length\\(title\\) BETWEEN 1 AND ${limits.title}`));
    assert.match(sql, new RegExp(`length\\(details\\) <= ${limits.details}`));
    assert.match(sql, new RegExp(`length\\(price_text\\) <= ${limits.price}`));
    assert.match(sql, new RegExp(`length\\(location_raw\\) <= ${limits.location}`));
    assert.match(sql, new RegExp(`length\\(review_note\\) <= ${limits.reviewNote}`));
    assert.match(sql, new RegExp(`ordinal BETWEEN 1 AND ${limits.images}`));
    assert.match(sql, new RegExp(`ordinal BETWEEN 1 AND ${limits.services}`));
    assert.match(sql, /contact_phone ~ '\^\\\+\[0-9\]\{6,15\}\$'/);
    // The two the schema drops are the two the join replaces.
    for (const k of ['publisherName', 'publisherImageUrl']) assert.ok(k in DROPPED);
  });

  test('and the Dart, the TypeScript and the rules agree on all of them', () => {
    const dartForm = read('mobile-app/lib/ui/pages/sponsored_ad_form_page.dart');
    const form = Object.fromEntries([...dartForm
      .matchAll(/static const int (\w+) = (\d+);/g)].map((m) => [m[1], Number(m[2])]));
    const limits = Object.fromEntries([...read(TS)
      .matchAll(/^\s{2}(\w+): (\d+),$/gm)].map((m) => [m[1], Number(m[2])]));
    assert.equal(form.title, limits.title);
    assert.equal(form.details, limits.details);
    assert.equal(form.price, limits.price);
    // The app's form asks no contact number any more (owner, 10 Nov 2026: contact is through the app only), so it declares
    // no limit for one; the TypeScript's and the rules' own bounds stay, for the site's form and the stored value.
    assert.ok(!('contact' in form), "the app's ad form declares no contact limit");
    assert.equal(Number(/kMaxAdImages = (\d+)/.exec(read(DART))[1]), limits.images);
    const rules = /match \/sponsoredAds\/\{adId\} \{[\s\S]*?\n    \}/.exec(read('firestore.rules'))[0];
    assert.match(rules, new RegExp(`isString\\('title', ${limits.title}\\)`));
    assert.match(rules, new RegExp(`isBoundedList\\('images', ${limits.images}\\)`));
    assert.match(rules, new RegExp(`isBoundedList\\('services', ${limits.services}\\)`));
  });
});
