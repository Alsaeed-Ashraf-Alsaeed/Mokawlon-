// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0090_listings.sql`.
//
// Two collections land in this table, so the ledger covers both: the `/listings`
// document and the older `users/{phone}/goods/{date}` one that
// `backend/tools/migrate_goods.mjs` moved 624 rows out of. `parse_loose_price` is
// tested against the JavaScript it was ported from, on the strings production
// actually holds.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let db, cols, riyadh;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
  riyadh = (await db.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const has = (t, c) => cols.get(t)?.has(c) ?? false;

let seq = 0;
const owner = async () => (await db.query(
  `INSERT INTO accounts (phone) VALUES ($1) RETURNING id`,
  [`+9665570${String(++seq).padStart(4, '0')}`])).rows[0].id;

async function listing(over = {}) {
  const o = over.owner_id ?? await owner();
  const base = { owner_id: o, slug: `l-${++seq}`, title: 'أسمنت مقاوم للكبريتات',
                 category_key: 'cement', offer_type: 'sale', offer_group: 'sale',
                 city_id: riyadh.id, region_id: riyadh.region_id, price: 22, ...over };
  const k = Object.keys(base);
  await db.query('BEGIN');
  try {
    const id = (await db.query(
      `INSERT INTO listings (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
      Object.values(base))).rows[0].id;
    if (base.offer_group !== 'wanted' && !base.migrated) {
      await db.query(
        `INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`,
        [id]);
    }
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const approve = (id, days = 90) => db.query(
  `UPDATE listings SET status='approved', reviewed_at=now(),
     expires_at = now() + make_interval(days => $2) WHERE id=$1`, [id, days]);

// ---------------------------------------------------------------------------

describe('parse_loose_price is the Dart it was ported from', () => {
  // NOT A REIMPLEMENTATION. This block used to hold a third `parseLoosePrice`,
  // written in JavaScript by somebody reading the Dart, and asserted that the
  // SQL agreed with IT — which `backend/db/README.md` carried as debt in these
  // words: «compares SQL against a reimplementation of the SQL». Two ports of
  // one function can be wrong the same way, and these were:
  //
  //   '5.000.000'  JS truncated at the first dot -> 5      Dart -> 5000000
  //   '1.2.3'      JS -> 1                                 Dart -> null
  //   '0'          JS -> 0                                 Dart -> null
  //
  // The SQL matched the Dart on all three and the comparison could not have
  // said so, because it was comparing the SQL to the wrong document. The
  // reimplementation ALSO carried the cap below, which is the one place the SQL
  // deliberately differs — so the only real divergence was the one the test was
  // built not to see.
  //
  // `test/dart/parse_loose_price_probe.dart` imports `json_parsing.dart` by
  // path and runs it. That file has no imports of its own, so no Flutter, no
  // pub, no package URI: one `dart run`, ~0.4s.
  //
  // THE ONE INTENDED DIVERGENCE, written down because an undocumented
  // difference between a port and its original is indistinguishable from a bug.
  // The SQL clamps at 1e11; the Dart does not. The Dart's consumer is a phone
  // screen and the SQL's is a `numeric(15,2)` column with a range CHECK, so the
  // clamp is the schema refusing to store a number nobody typed on purpose.
  const CAP = 100000000000;

  // Every branch of both implementations, plus the phrases the migration plan
  // lists as actually present in production. Asserted below to reach each
  // branch, so that a corpus quietly losing a case is a failure rather than a
  // narrower test.
  const CORPUS = [
    '', '   ',                              // empty
    'قابل للتفاوض', 'على السوم', 'عند الطلب', 'حسب الكمية', 'السعر بعد المعاينة',
    '22', '150 ريال', 'السعر 300', '0.5',
    '1,500', '2,500.75', '1,500,000',       // thousands comma
    '1,5',                                  // decimal comma
    '١٥٠', '۱۵۰', '٠',                      // Arabic-Indic and Eastern digits
    '١٫٥', '٥٬٠٠٠',                         // Arabic decimal and thousands marks
    "1'500",                                // apostrophe as a thousands mark
    '5.000.000', '1.2.3',                   // European thousands, and not-a-number
    '0', '-5',                              // zero is unpriced; a sign is not read
    'من 500 إلى 1000',                      // a range sorts by its lower bound
    '14/كيس',
    '100000000000', '100000000000000',      // at the cap and over it
    // THE THREE SHAPES THE DATA HAS AND THIS CORPUS DID NOT, found by
    // `mokawlon-3a` running all 226 distinct price-ish values in the export
    // through both implementations: zero disagreements, so these are a LATENT
    // gap rather than a live one — but if the two ports ever drifted on a bare
    // `.....` or a trailing currency symbol, the corpus as written would not
    // have said so.
    '.', '.....', '2000$',
    // A THIRD POPULATION: what a Saudi user could plausibly type that two ports
    // of an Arabic-aware parser would disagree about. `mokawlon-90` built 38 of
    // these adversarially — bidi marks, every separator, currency on both
    // sides, twenty-digit numbers — and 36 agreed exactly; the two that differ
    // are the 1e11 clamp, which is already the one permitted divergence.
    //
    // These four are the ones 90 said they would have bet on failing, which is
    // the only reason to keep four rather than all 38: a case somebody expected
    // to break and did not is worth pinning, and a variation on a case already
    // reasoned about is not.
    '1\u202F000',                            // narrow no-break space as a separator
    '\u200F1000\u200F',                     // digits wrapped in RIGHT-TO-LEFT MARKs
    'ريال 100',                             // the currency word LEADING the number
    '\u00A0250\u00A0',                      // ordinary no-break space padding
  ];
  // TWO POPULATIONS, AND THE ARGUMENT FOR EACH IS DIFFERENT. This corpus is
  // built from the BRANCHES of the two implementations; 3a's is built from the
  // INPUTS that exist. Neither subsumes the other: `'100000000000000'` and
  // `'1.2.3'` do not occur in the data and are exactly where two ports drift,
  // and `5.000.000` — the value that already bit — is a boundary case a
  // data-built corpus would only contain by luck. The three additions above are
  // the other direction of the same point.
  //
  // Worth recording that 3a also flagged their own extraction: matching field
  // names on /price/i caught `priceUnit`, so two of the shapes they first
  // reported as missing (`perDay`, `total`) are not prices at all. 90 then
  // replicated the whole measurement with a separate extraction and harness —
  // 196 distinct values, zero disagreements — so it is replicated rather than
  // reported.
  //
  // And 90's sentence is the one that settles why a data-built corpus cannot
  // stand alone: A CORPUS BUILT FROM PRODUCTION DATA IS A CORPUS BUILT FROM
  // WHAT SURVIVED. `5.000.000` is in the export because it was stored as five
  // — its presence is a consequence of the bug, not evidence against it.

  const dartRuns = (() => {
    try { execFileSync('dart', ['--version'], { stdio: 'ignore' }); return true; }
    catch { return false; }
  })();
  // A SKIP IS RIGHT ON A LAPTOP AND WRONG ON A RUNNER THAT WAS TOLD TO HAVE
  // DART. `mokawlon-40` measured what `dart-lang/setup-dart@v1` does and does
  // not buy: with the toolchain absent the job is still 834 pass, 0 fail, 2
  // skipped — green. So the guarantee rests on a STEP BEING PRESENT, and if it
  // is removed, reordered, renamed by the action or fails to install, the `db`
  // job returns to exactly the state it was in before: green, with the
  // differential and its anti-unfalsifiability guard both silently absent.
  //
  // Same shape as the drill's checks resting on a hook being installed, and as
  // `fixtures-vs-production` resting on an export existing — and in both the
  // answer here was to make the ABSENCE loud rather than to rely on the
  // presence. `MK_REQUIRE_DART=1` is set by the `db` job and by nothing else,
  // so a laptop without Dart still says so and carries on, and a runner that
  // was told to have it goes red instead of quiet. The idiom is `MK_FULL_SUITE`
  // one file over.
  const dartRequired = process.env.MK_REQUIRE_DART === '1';
  const noDart = (t) => {
    assert.ok(!dartRequired,
      'MK_REQUIRE_DART=1 and there is no `dart` on PATH. Something that was supposed '
      + 'to install the toolchain did not, and without it the SQL is compared to '
      + 'nothing while this file still reports green.');
    t.diagnostic('NO DART TOOLCHAIN — this check did NOT run.');
    t.diagnostic('The SQL was not compared to json_parsing.dart on this machine.');
    return t.skip('dart is not installed');
  };

  const askDart = () => JSON.parse(execFileSync('dart',
    ['run', join(REPO, 'backend/db/test/dart/parse_loose_price_probe.dart')],
    { input: JSON.stringify(CORPUS), encoding: 'utf8', cwd: REPO }));

  test('every string in the corpus parses to the same number in both', async (t) => {
    if (!dartRuns) return noDart(t);
    const dart = askDart();
    assert.equal(dart.length, CORPUS.length);
    const sql = (await db.query(
      'SELECT x, parse_loose_price(x) AS v FROM unnest($1::text[]) WITH ORDINALITY AS t(x, o) ORDER BY o',
      [CORPUS])).rows.map((r) => (r.v === null ? null : Number(r.v)));

    const differ = [];
    CORPUS.forEach((raw, i) => {
      const want = dart[i] === null ? null : Math.min(dart[i], CAP);
      if (sql[i] !== want) differ.push(`${JSON.stringify(raw)}  sql=${sql[i]}  dart=${dart[i]}`);
    });
    assert.deepEqual(differ, [],
      'the SQL and the Dart it was ported from disagree. The Dart is the original '
      + `and the only permitted difference is the ${CAP} clamp:\n  ${differ.join('\n  ')}`);
  });

  test('and the clamp is the only divergence, and it is exercised', async (t) => {
    if (!dartRuns) return noDart(t);
    // Without this, the `Math.min` above would be an unfalsifiable allowance:
    // a corpus with nothing over the cap agrees whether or not the clamp exists.
    const dart = askDart();
    const over = CORPUS.filter((_, i) => dart[i] !== null && dart[i] > CAP);
    assert.ok(over.length > 0,
      'no corpus entry exceeds the clamp, so the one permitted divergence is untested');
    assert.equal(Number(await one('SELECT parse_loose_price($1) AS v', [over[0]])), CAP);
    // And it is in the source, so removing it is a visible edit rather than a
    // test that quietly starts permitting a difference it was written to permit.
    assert.match(read('backend/db/migrations/0090_listings.sql'),
      new RegExp(`least\\(num::numeric, ${CAP}\\)`));
  });

  test('and the corpus reaches every branch of the parser', () => {
    // A corpus is a population, and a population that loses a case makes the
    // comparison above narrower without making it red.
    const has = (re) => CORPUS.some((x) => re.test(x));
    for (const [name, re] of [
      ['an empty string', /^\s*$/],
      ['text with no digits', /^[^0-9٠-٩۰-۹]+$/],
      ['a thousands comma', /\d,\d{3}/],
      ['a decimal comma', /^\d,\d{1,2}$/],
      ['Arabic-Indic digits', /[٠-٩]/],
      ['Eastern Arabic digits', /[۰-۹]/],
      ['the Arabic decimal mark', /٫/],
      ['the Arabic thousands mark', /٬/],
      ['an apostrophe separator', /'/],
      ['European dotted thousands', /^\d{1,3}(\.\d{3})+$/],
      ['a dotted non-number', /^\d\.\d\.\d$/],
      ['a zero', /^0$/],
      ['a leading sign', /^-/],
      ['a range', /من|إلى/],
      ['a number over the clamp', /^\d{12,}$/],
      ['punctuation with no digits', /^\.+$/],
      ['a trailing currency symbol', /\$/],
      ['a bidi mark', /[\u200E\u200F]/],
      ['a no-break space', /[\u00A0\u202F]/],
      ['a leading currency word', /^[\u0600-\u06FF]+\s+\d/],
    ]) assert.ok(has(re), `the corpus no longer contains ${name}`);
  });

  test('a comma with three digits after it is a thousands mark', async () => {
    assert.equal(Number(await one("SELECT parse_loose_price('1,500') AS v")), 1500);
    assert.equal(Number(await one("SELECT parse_loose_price('1,5') AS v")), 1.5);
  });

  test('Arabic-Indic digits and the Arabic decimal separator fold', async () => {
    assert.equal(Number(await one("SELECT parse_loose_price('١٥٠') AS v")), 150);
    assert.equal(Number(await one("SELECT parse_loose_price('١٫٥') AS v")), 1.5);
  });

  test('a range takes the lower bound, and words take nothing', async () => {
    assert.equal(Number(await one("SELECT parse_loose_price('من 500 إلى 1000') AS v")), 500);
    assert.equal(await one("SELECT parse_loose_price('قابل للتفاوض') AS v"), null);
  });

  test('it is IMMUTABLE, so a generated column can carry it', async () => {
    assert.equal(await one(
      "SELECT provolatile AS v FROM pg_proc WHERE proname='parse_loose_price'"), 'i');
  });

  test('and the field it exists for is still free text', async () => {
    // goodes_page.dart:40 said so — "price is stored as free text (production documents
    // hold «قابل للتفاوض» as well as numbers), so Firestore cannot order on it at all" —
    // until that page left the app with its Firebase build (API-ONLY, 2 Nov 2026). The
    // column that keeps the words is what says it now.
    assert.equal(await one(`SELECT format_type(atttypid, atttypmod) AS v FROM pg_attribute
       WHERE attrelid = 'listings'::regclass AND attname = 'price_text'`), 'text');
  });
});

describe('the board stops refining four filters in memory', () => {
  test('the fifteen-index arithmetic is still written down', () => {
    assert.match(read('webapp/src/lib/data/listings.ts'), /2 \(place or not\)/);
    assert.match(read('webapp/src/lib/data/listings.ts'), /would make it 24/);
  });

  test('condition, delivery and brand are queries now', async () => {
    const id = await listing({ condition: 'isNew', delivery_scope: 'city', brand: 'أسمنت اليمامة' });
    await approve(id);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM listings_live
        WHERE offer_group='sale' AND condition='isNew' AND delivery_available
          AND ar_fold(brand) LIKE '%' || ar_fold('اليمامه') || '%' AND id=$1`, [id]), 1);
  });

  test('delivery_available is derived, so it cannot disagree with the scope', async () => {
    const id = await listing({ delivery_scope: 'none' });
    assert.equal(await one('SELECT delivery_available AS v FROM listings WHERE id=$1', [id]), false);
    await db.query("UPDATE listings SET delivery_scope='kingdom' WHERE id=$1", [id]);
    assert.equal(await one('SELECT delivery_available AS v FROM listings WHERE id=$1', [id]), true);
  });

  test('a quantity window and a price range work together', async () => {
    // Firestore allows one range field per query; this needs two.
    const id = await listing({ quantity: 500, min_order: 50, price: 22 });
    await approve(id);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM listings_live
        WHERE quantity >= 100 AND price BETWEEN 10 AND 50 AND id=$1`, [id]), 1);
  });

  test('a unit must be one the category actually sells in', async () => {
    // listing_type_units is a composite key: cement is sold by كيس, طبلية, طن,
    // وحدة — not by the hour.
    const good = await listing({ unit_key: 'كيس' });
    assert.ok(good);
    await assert.rejects(() => listing({ unit_key: 'ساعة' }), (e) => e.code === '23503');
  });

  test('the type and the offer cannot disagree', async () => {
    await assert.rejects(() => listing({ offer_type: 'sale', offer_group: 'rent' }),
      (e) => e.code === '23503');
  });
});

describe('a listing is live, or it is not', () => {
  for (const [what, patch] of [
    ['not approved',    "status='pending', reviewed_at=NULL"],
    ['paused',          'is_active=false'],
    ['sold',            "deal_status='sold'"],
    ['run window over', "expires_at = now() - interval '1 day'"],
    ['deleted',         'deleted_at = now()'],
  ]) {
    test(`${what} is not live`, async () => {
      const id = await listing();
      await approve(id);
      await db.query(`UPDATE listings SET ${patch} WHERE id=$1`, [id]);
      assert.equal(await one('SELECT count(*)::int AS v FROM listings_live WHERE id=$1', [id]), 0);
    });
  }

  test('the four predicates are the four in the model', () => {
    const model = read('webapp/src/lib/models/listing.ts');
    const body = /export function isLive[\s\S]*?\n\}/.exec(model)[0];
    for (const p of ['status !== "approved"', '!l.isActive', 'dealStatus === "sold"', 'isRunEnded('])
      assert.ok(body.includes(p), `isLive should test ${p}`);
    // The run's end is a predicate of its own since PILL-SIBLINGS, as the property's is since PROP-RUN-END, so the
    // seller's label reads the board's definition: isLive asks it, and it asks the end. The field, not the word: its
    // local is named `expires`, which a check for that word would find anyway.
    const run = /export function isRunEnded[\s\S]*?\n\}/.exec(model)[0];
    assert.ok(run.includes('l.expiresAt'), 'isRunEnded should test l.expiresAt');
    // And no licence: a listing is not a regulated advertisement.
    assert.ok(!body.includes('Licence') && !body.includes('licence'));
  });

  test('the run window sweeper works', async () => {
    const id = await listing();
    await approve(id);
    await db.query("UPDATE listings SET expires_at = now() - interval '1 hour' WHERE id=$1", [id]);
    const rows = (await db.query('SELECT * FROM retire_expired_listings(200)')).rows;
    assert.ok(rows.some((r) => r.id === id));
    assert.equal(await one('SELECT is_active AS v FROM listings WHERE id=$1', [id]), false);
  });

  test('approving does not read as an edit', async () => {
    // The bug 0080 shipped with for one commit: leaving the moderation fields
    // in the "was this edited" diff means nothing can ever be approved.
    const id = await listing();
    await approve(id);
    assert.equal(await one('SELECT status AS v FROM listings WHERE id=$1', [id]), 'approved');
  });

  test('but an edit to the content does', async () => {
    const id = await listing();
    await approve(id);
    await db.query("UPDATE listings SET price = 25 WHERE id=$1", [id]);
    assert.equal(await one('SELECT status AS v FROM listings WHERE id=$1', [id]), 'pending');
  });
});

describe('the legacy goods land here too', () => {
  test('a client cannot author a migrated row', async () => {
    await assert.rejects(() => listing({ migrated: true, legacy_slug: '+966555000000__x' }),
      (e) => e.code === '42501');
  });

  test('but the ETL can, and it keeps the key the 624 links redirect through', async () => {
    const o = await owner();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group,
                             migrated, legacy_slug, price, price_text, price_negotiable)
       VALUES ($1,'l-legacy','شيول', 'excavator','sale','sale', true,
               -- NULL, not 0: words that do not parse are unpriced, and 0216 refuses a zero.
               '+966555000000__2025-03-02 10:00:00.000000', NULL, 'قابل للتفاوض', true)
       RETURNING id`, [o])).rows[0].id;
    await db.query('COMMIT');
    assert.ok(id);
    assert.equal(await one('SELECT price_negotiable AS v FROM listings WHERE id=$1', [id]), true);
  });

  test('the migrated row needs no photo, because a good often had none', async () => {
    // `imagesUrl` was a single optional string.
    assert.equal(await one(
      "SELECT count(*)::int AS v FROM listing_images WHERE listing_id=(SELECT id FROM listings WHERE slug='l-legacy')"),
      0);
  });

  test('and it may carry the short title a `name` field held', async () => {
    assert.equal(await one("SELECT length(title)::int AS v FROM listings WHERE slug='l-legacy'"), 4);
    // A published listing may not.
    await assert.rejects(() => listing({ title: 'شيول' }), (e) => e.code === '23514');
  });

  test('the holding categories are findable, because 60% were miscategorised', async () => {
    // listings_admin_page.dart:23 said: 624 listings, 60% miscategorised, one
    // account posted the same advert 43 times. That page left the app with its
    // Firebase build (API-ONLY, 2 Nov 2026); the count is the evidence's, not a
    // file's, so only the view is checked now.
    assert.ok(await one('SELECT count(*)::int AS v FROM listings_awaiting_category') >= 1);
  });

  test('every field of a good has somewhere to go', () => {
    const dart = read('mobile-app/lib/data/models/good_model.dart');
    const block = /Map<String, dynamic> toJson\(\)[\s\S]*?\n  \}/.exec(dart)[0];
    const fields = [...new Set([...block.matchAll(/'(\w+)':/g)].map((m) => m[1]))];
    const LANDS = {
      name: 'title', comment: 'description', price: 'price', phone: 'contact_phone',
      imagesUrl: null, wasLargeEquipment: 'category_key', location: 'city_id',
      date: 'posted_at', isAvailable: 'deal_status',
    };
    const DROPPED = { user: 'a snapshot of the seller name — JOIN' };
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, [], `good fields with nowhere to go: ${unaccounted.join(', ')}`);
    for (const [f, c] of Object.entries(LANDS)) {
      if (c) assert.ok(has('listings', c), `${f} -> listings.${c}`);
    }
    assert.ok(has('listing_images', 'url'), 'imagesUrl -> listing_images');
  });
});

describe('the listing document is fully covered', () => {
  const LANDS = {
    id: ['listings', 'legacy_key'], ownerPhone: ['listings', 'owner_id'],
    contactPhone: ['listings', 'contact_phone'], title: ['listings', 'title'],
    description: ['listings', 'description'], category: ['listings', 'category_key'],
    offerType: ['listings', 'offer_type'], offerGroup: ['listings', 'offer_group'],
    condition: ['listings', 'condition'], brand: ['listings', 'brand'],
    model: ['listings', 'model'], quantity: ['listings', 'quantity'],
    unit: ['listings', 'unit_key'], minOrder: ['listings', 'min_order'],
    price: ['listings', 'price'], priceUnit: ['listings', 'price_unit'],
    priceNegotiable: ['listings', 'price_negotiable'], priceText: ['listings', 'price_text'],
    vatIncluded: ['listings', 'vat_included'], region: ['listings', 'region_id'],
    city: ['listings', 'city_id'], district: ['listings', 'district_id'],
    lat: ['listings', 'location'], lng: ['listings', 'location'],
    locationUrl: ['listings', 'location_url'],
    deliveryAvailable: ['listings', 'delivery_available'],
    deliveryScope: ['listings', 'delivery_scope'], images: ['listing_images', 'url'],
    specs: ['listings', 'specs'], date: ['listings', 'posted_at'],
    expiresAt: ['listings', 'expires_at'], status: ['listings', 'status'],
    dealStatus: ['listings', 'deal_status'], reviewNote: ['listings', 'review_note'],
    reviewedAt: ['listings', 'reviewed_at'], reviewedBy: ['listings', 'reviewed_by'],
    isActive: ['listings', 'is_active'], views: ['content_view_counts', 'views'],
    legacySlug: ['listings', 'legacy_slug'],
  };
  const DROPPED = {
    ownerName:     'a snapshot of accounts.name — JOIN',
    ownerImageUrl: 'a snapshot of accounts.image_url — JOIN',
    placeTags:     'an index, not a field: city_id, region_id and district_id hold everything it did',
  };

  test('every field lands or is dropped with a reason', () => {
    const block = /export interface Listing \{([\s\S]*?)\n\}/.exec(read('webapp/src/lib/models/listing.ts'));
    const fields = [...block[1].matchAll(/^\s{2}(\w+)\s*[?:]/gm)].map((m) => m[1]);
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
    for (const [f, [t, c]] of Object.entries(LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
  });

  test('the caps are the ones the rules enforce', () => {
    const sql = read('backend/db/migrations/0090_listings.sql');
    assert.match(sql, /jsonb_key_count\(specs\) <= 60/);
    assert.match(sql, /length\(description\) <= 2000/);
    assert.match(sql, /length\(price_text\) <= 40/);
    assert.match(sql, /ordinal BETWEEN 1 AND 10/);
  });
});

describe('the number a buyer dials, and the one the seller typed', () => {
  // `contact_phone` is E.164 or nothing, which is right: a malformed number in
  // that column is a button that does not dial. But 48 of 623 real listings
  // carry one `norm_phone` refuses — «+966050 000 0311», the same trunk-zero
  // shape as the 626 accounts — and dropping it makes the advertisement
  // unreachable, which is most of what an advertisement is for.
  //
  // These tests exist because the column did not have any. A reviewer's
  // container ran 29 of this file's tests green against a schema that had no
  // `legacy_contact_phone` at all, since nothing mentioned it.

  test('all three advert tables keep the raw string beside the normalised one', () => {
    for (const t of ['listings', 'properties', 'sponsored_ads']) {
      assert.ok(has(t, 'contact_phone'), `${t}.contact_phone`);
      assert.ok(has(t, 'legacy_contact_phone'), `${t}.legacy_contact_phone`);
    }
  });

  test('the normalised column still refuses anything that is not E.164', async () => {
    const who = await owner();
    await assert.rejects(() => db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group,
                             contact_phone, status)
       VALUES ($1,'x-phone-1','بلك اسمنتي للبيع','cement','sale','sale','+966050 000 0311','pending')`,
      [who]), (e) => e.code === '23514',
      'a number with spaces was accepted into the column a buyer taps');
  });

  test('and the raw one accepts exactly what the normalised one refused', async () => {
    // Through the file's own fixture, which wraps the row and its photo in one
    // transaction — the photo floor is deferred, so it fires at the end of the
    // transaction and an advert inserted alone never reaches the assertion.
    await listing({ slug: 'x-phone-2',
                    contact_phone: null,
                    legacy_contact_phone: '+966050 000 0311' });
    // `norm_phone` refuses the trunk-zero shape, so the dialable column is
    // NULL and the evidence is still on the row rather than only in an export.
    assert.equal(await one("SELECT contact_phone AS v FROM listings WHERE slug='x-phone-2'"), null);
    assert.equal(await one("SELECT legacy_contact_phone AS v FROM listings WHERE slug='x-phone-2'"),
                 '+966050 000 0311');
    // And what the loader actually writes: the normalised value, from the
    // database's own function, against the same raw string.
    assert.equal(await one("SELECT norm_phone('+966050 000 0311') AS v"), null);
  });

  test('neither of them is readable by analytics', async () => {
    // A phone number is a phone number whichever column it sits in, and the
    // schema audit refused this addition until both were hidden.
    for (const t of ['listings', 'properties', 'sponsored_ads']) {
      for (const c of ['contact_phone', 'legacy_contact_phone']) {
        assert.equal(
          await one(`SELECT has_column_privilege('mokawlon_ro',$1,$2,'SELECT') AS v`, [t, c]),
          false, `${t}.${c} is readable by analytics`);
      }
    }
  });
});
