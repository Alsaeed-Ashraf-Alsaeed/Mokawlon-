// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The adversary for `packages/etl/src/place.mjs`.
//
// A location string becoming a city is the most transformed field in the
// migration — free Arabic text through `ar_fold`, `place_aliases`, and now a
// city-plus-district rule — and four callers defer to it: `accounts`,
// `listings`, `properties` and `ads` load through it, and `L1` verifies through
// it.
//
// It had no test. `L1` used to hold a second implementation, which is a bad
// adversary — it drifted and called thirteen correct rows wrong — but it was an
// adversary. Removing it was right and left the resolver with none, and the
// replacement offered was "read `place.mjs`", which is not a check.
// (`mokawlon-40`.)
//
// `phone-identity.test.mjs` is the shape being copied: a table of inputs and
// the answer each must give. That table is why the phone sweep could be
// confirmed rather than argued about, and it is what would have caught the `حي`
// strip being missing as a red test rather than as a count that did not move.
//
// It lives in `packages/db` because it needs the catalogue — 139 cities, 612
// districts, the aliases — which is this package's seed. `schema-audit` already
// reaches across into `packages/etl` the same way.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { placeResolver, isSentinel } from '../../etl/src/place.mjs';

const OWNER_URL = process.env.DATABASE_URL
  || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon';

let db, place;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  place = await placeResolver(db);
});
after(async () => { await db?.end(); });

/** The city id for a name, looked up rather than hard-coded: ids are identity
 *  keys and a seed re-run may renumber them. */
const cityId = async (name) =>
  (await db.query('SELECT id FROM cities WHERE name_ar = $1', [name])).rows[0]?.id;

describe('a location string becomes a city, or says why not', () => {
  test('the catalogue is loaded, or this whole file asserts nothing', async () => {
    // Every case below reads the seed. Against an empty catalogue they would
    // all resolve to null and every "unresolved" expectation would pass for the
    // wrong reason — which is the vacuity this suite has grown three detectors
    // for elsewhere.
    const { rows: [n] } = await db.query(
      'SELECT (SELECT count(*) FROM cities) AS c, (SELECT count(*) FROM districts) AS d');
    assert.ok(Number(n.c) > 100, `only ${n.c} cities seeded`);
    assert.ok(Number(n.d) > 500, `only ${n.d} districts seeded`);
  });

  test('an exact name, and the fold that makes ه and ة the same letter', async () => {
    const jeddah = await cityId('جدة');
    assert.equal((await place.city('جدة')).city, jeddah);
    // `جده` is the MAJORITY spelling in production and not the catalogue's, so
    // this is the fold doing the work the alias table was built for.
    assert.equal((await place.city('جده')).city, jeddah);
  });

  test('an alias, including the one three contractors needed', async () => {
    // `جيزان` is not in `cities`; `جازان` is, and `ar_fold` does not bridge
    // ا and ي. Three contractors in Jazan were invisible to a Jazan filter
    // until `place_aliases` learned it. (`mokawlon-3a`.)
    const jazan = await cityId('جازان');
    assert.ok(jazan, 'جازان should be a city');
    assert.equal((await place.city('جيزان')).city, jazan);
    assert.equal((await place.city('جازان')).city, jazan);
  });

  test('a city followed by one of its OWN districts resolves to both', async () => {
    const jeddah = await cityId('جدة');
    const hit = await place.city('جده حي البوادي');
    assert.equal(hit.city, jeddah);
    assert.ok(hit.district, 'the district should come back too');
    assert.equal(hit.recoveredFrom, 'city_and_district');

    // `حي` is the word "neighbourhood", not part of the name: the catalogue
    // stores `البوادي` and people write `حي البوادي`. Without stripping it the
    // recovery matched nothing — and the symptom was a count that did not move,
    // which reads as the feature being off rather than the string not matching.
    const bare = await place.city('جده البوادي');
    assert.equal(bare.city, jeddah);
    assert.equal(bare.district, hit.district);

    // Runs of whitespace are one separator.
    assert.equal((await place.city('جده  حي  البوادي')).city, jeddah);
  });

  test('TWO CITIES resolve to both, the first leading, and that is the product decision', async () => {
    // This test held them unresolved until the owner decided whether a
    // contractor serves one city or several, and said that if it ever started
    // passing, somebody had answered that question in code. The owner answered
    // it on 11 September 2026 (YOUR-STEPS, item A): several. The account takes
    // the first city named, and the contractor is served in each. It went red
    // when that landed, which is what it was for, and it landed red because the
    // push hook does not run this suite.
    const id = {};
    for (const name of ['جدة', 'مكـة المكرمة', 'الدمام', 'الخبر', 'الرياض', 'الخرج']) {
      id[name] = await cityId(name);
      assert.ok(id[name] != null, `the catalogue has no ${name}`);
    }
    for (const [s, want] of [
      ['جده ومكه', ['جدة', 'مكـة المكرمة']], ['الدمام الخبر', ['الدمام', 'الخبر']],
      ['الرياض الخرج', ['الرياض', 'الخرج']], ['مكه جده', ['مكـة المكرمة', 'جدة']],
    ]) {
      const hit = await place.city(s);
      assert.equal(hit.city, id[want[0]], `${s} leads with the first city it names`);
      assert.deepEqual(hit.cities, want.map((n) => id[n]), `${s} resolves to every city it names, in order`);
    }
  });

  test('and so does a city followed by something that is not a district', async () => {
    for (const s of ['الرياض وماحولها', 'الرياض ونعمل بكافه مدن المملكة']) {
      assert.equal((await place.city(s)).city, null, s);
    }
  });

  test('a bare district is not a city', async () => {
    // `districts` is keyed `(id, city_id)` — a district means nothing without
    // its city, and guessing which `البوادي` was meant is exactly the kind of
    // invention this resolver refuses elsewhere.
    assert.equal((await place.city('حي البوادي')).city, null);
  });

  test('a Latin transliteration resolves to nothing, deliberately', async () => {
    // Sixteen documents in production say `Riyadh`, `Jeddah`, `Dammam`,
    // `jeddah`. `place_aliases` holds folded ARABIC, so no Latin spelling can
    // ever match, and the fix is four alias rows plus a policy about how many
    // transliterations the product supports — which is the owner's.
    //
    // Asserted as the CURRENT answer rather than the right one: when those rows
    // are added this test should change with them.
    for (const s of ['Riyadh', 'Jeddah', 'Dammam', 'jeddah']) {
      assert.equal((await place.city(s)).city, null, s);
    }
  });

  test('the sentinel is not a failure to resolve', async () => {
    // Blank and «الكل» are an ANSWER — "everywhere", or "not said" — and
    // folding them in with the unresolved is what made the first register
    // report 599 unresolved locations when 145 people had typed something.
    for (const s of ['', '   ', 'الكل']) {
      const hit = await place.city(s);
      assert.equal(hit.sentinel, true, `${JSON.stringify(s)} should be the sentinel`);
      assert.equal(hit.city, null);
      assert.ok(isSentinel(s));
    }
    assert.equal(isSentinel('جدة'), false);
  });

  test('a district resolves only inside its own city', async () => {
    const jeddah = await cityId('جدة');
    const riyadh = await cityId('الرياض');
    // ORDERED. The first version was `LIMIT 1` with no ORDER BY, which picks an
    // arbitrary district — and district names recur across cities, so whether
    // the chosen one also existed in Riyadh varied between runs. It passed, then
    // failed, on identical code. That is the same defect as "a schema test read
    // whichever row came back first", in the test written to be the adversary.
    const { rows: [d] } = await db.query(
      'SELECT name_ar FROM districts WHERE city_id = $1 ORDER BY name_ar LIMIT 1', [jeddah]);
    const inJeddah = await place.district(d.name_ar, jeddah);
    assert.ok(inJeddah, 'a district of Jeddah should resolve under Jeddah');

    // The real property is not that the name is absent elsewhere — `العزيزية`
    // is a district of several cities — it is that the ANSWER is scoped. Under
    // another city the same name is either a different district or none, and
    // never Jeddah's. That is what the composite foreign key from a board
    // enforces, and what guessing would break.
    const inRiyadh = await place.district(d.name_ar, riyadh);
    assert.notEqual(inRiyadh, inJeddah,
      'the same district name under a different city must not return the same district');

    // And with no city there is nothing to scope to, so there is no answer.
    assert.equal(await place.district(d.name_ar, null), null);
  });
});
