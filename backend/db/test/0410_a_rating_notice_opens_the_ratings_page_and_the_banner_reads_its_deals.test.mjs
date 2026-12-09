// منصة مقاولون — 0409 and 0410: the ratings page is a place a notice opens, the two notices a rating causes open it, and the two reads
// the apps now make (S-R's list, S-H's banner) have their indexes. The notices' rows are asserted by value where each door is tested
// (0271's test for `newRating`, 0402's for `propertyRated`); the routes and what they read are backend/api/test/ratings.db.test.ts and
// deal-tasks.db.test.ts. This file holds what only the catalogue can: the place's position, the indexes' exact shape, the grants a
// replaced definer must get back (the event trigger strips them), and that each door's body changed in its notice and nowhere else.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
let db;
const HERE = new URL('.', import.meta.url);
const MIGRATION = readFileSync(new URL('../migrations/0410_a_rating_notice_opens_the_ratings_page_and_the_banner_reads_its_deals.sql', HERE), 'utf8');

before(async () => { db = new pg.Client({ connectionString: OWNER_URL }); await db.connect(); });
after(async () => { await db?.end(); });

const indexdef = async (name) => (await db.query('SELECT indexdef FROM pg_indexes WHERE schemaname = $1 AND indexname = $2', ['public', name])).rows[0]?.indexdef ?? null;
const def = async (sig) => (await db.query('SELECT pg_get_functiondef($1::regprocedure) AS d', [sig])).rows[0].d;
const can = async (role, sig) => (await db.query("SELECT has_function_privilege($1, $2, 'EXECUTE') AS v", [role, sig])).rows[0].v;

describe('0409/0410 a rating notice opens the ratings page, and the banner reads its deals', () => {
  test('`ratings` is after the reader\'s own lists, and only 0459\'s `ratingGiven` after it', async () => {
    const places = (await db.query('SELECT unnest(enum_range(NULL::notification_place))::text AS p')).rows.map((r) => r.p);
    // 0446 put `myClosedChats` after `myChats`, among the reader's own lists, and 0451 `myOffers` after it, the last of them;
    // `ratings` stayed last until 0459 appended `ratingGiven`, a rating the reader gave.
    assert.deepEqual(places.slice(-5), ['myChats', 'myClosedChats', 'myOffers', 'ratings', 'ratingGiven']);
    assert.equal(places.filter((p) => p === 'ratings').length, 1);
  });

  test('the three indexes, each exactly the shape its query walks', async () => {
    assert.equal(await indexdef('property_reviews_subject'),
      'CREATE INDEX property_reviews_subject ON public.property_reviews USING btree (subject_id, written_at DESC, id DESC) WHERE (deleted_at IS NULL)');
    // One per state, the state never a column: enum equality is not leakproof, so under row security it never reaches an index
    // condition, and a (taker_id, state, …) index would be walked by taker_id alone, out of order.
    assert.equal(await indexdef('property_deals_taker_proposed'),
      "CREATE INDEX property_deals_taker_proposed ON public.property_deals USING btree (taker_id, proposed_at DESC, id DESC) WHERE (state = 'proposed'::property_deal_state)");
    // 0570 (wanted properties) replaced the confirmed one by the RATER's, the same shape: the «to rate» list asks by rater (a sale's
    // taker, a wanted post's customer). 0570's test holds it; the shape this test asks of it is unchanged.
    assert.equal(await indexdef('property_deals_rater_confirmed'),
      "CREATE INDEX property_deals_rater_confirmed ON public.property_deals USING btree (rater_id, proposed_at DESC, id DESC) WHERE (state = 'confirmed'::property_deal_state)");
    assert.equal((await db.query("SELECT p.proleakproof AS v FROM pg_proc p WHERE p.proname = 'enum_eq'")).rows[0].v, false,
      'CONTROL: enum equality became leakproof, and the reason for two indexes went with it');
    // The foreign key's referencing side for an account's deletion still sees every state.
    assert.equal(await indexdef('property_deals_taker'), 'CREATE INDEX property_deals_taker ON public.property_deals USING btree (taker_id)');
  });

  test('the two replaced doors are the app\'s and nobody else\'s, as before', async () => {
    for (const sig of ['property_review_write(uuid,numeric,text)', 'review_write(uuid,uuid,numeric,text,jsonb)']) {
      assert.deepEqual(
        [await can('public', sig), await can('mokawlon_app', sig), await can('mokawlon_worker', sig), await can('mokawlon_ro', sig)],
        [false, true, false, false], sig);
    }
  });

  test('each door\'s notice opens `ratings` with no target type, and nothing else in either body moved', async () => {
    const pr = await def('property_review_write(uuid,numeric,text)');
    const rw = await def('review_write(uuid,uuid,numeric,text,jsonb)');
    // The notice statements, read from the live bodies. 0458 gave each the id of the rating it wrote (`target_id`), and 0461
    // wrote it only to a live account (an INSERT … SELECT over the recipient), the two changes to them since; those files' tests
    // hold each body to its last statement with its changes and no other.
    assert.match(pr, /INSERT INTO notifications \(account_id, type, title, body, opens, target_id, actor_id, by_system\)\s+SELECT a\.id, 'propertyRated',[\s\S]*?'ratings', review_id, me, false\s+FROM accounts a WHERE a\.id = d\.rated_id AND a\.deleted_at IS NULL;/);
    assert.match(rw, /INSERT INTO notifications \(account_id, type, title, body, opens, target_id, actor_id, by_system\)\s+SELECT a\.id, 'newRating',[\s\S]*?'ratings', rid, me, false\s+FROM accounts a WHERE a\.id = p_subject AND a\.deleted_at IS NULL;/);
    assert.doesNotMatch(rw, /target_type|'request', p_request/, 'the project notice still names a target');
    assert.doesNotMatch(pr, /'account', me/, 'the property notice still opens the profile');
    // The rest of each body is what 0406 and 0389 left: their rules, in order (a body cut short would lose one of these).
    // 0570: the deal's RATED (the owner, or the person who met a wanted post) is told and locked, by the same statements.
    for (const rule of ["outcome := 'bad_rate'", "outcome := 'unknown'", 'FROM accounts WHERE id = v_rated FOR KEY SHARE',
      'FROM properties WHERE id = v_property FOR UPDATE', "outcome := 'not_confirmed'", 'ON CONFLICT DO NOTHING', "outcome := 'already_rated'",
      "outcome := 'written'"]) assert.ok(pr.includes(rule), rule);
    for (const rule of ["CONSTRAINT = 'review_required'", "CONSTRAINT = 'review_rate'", "CONSTRAINT = 'review_self'", "CONSTRAINT = 'criteria_unknown'",
      "CONSTRAINT = 'not_hired'", "CONSTRAINT = 'job_not_ended'", "CONSTRAINT = 'already_reviewed'", 'INSERT INTO review_criteria_scores',
      'IF app_is_etl() THEN RETURN rid; END IF;']) assert.ok(rw.includes(rule), rule);
  });

  test('the migration names the query above each index it creates', () => {
    for (const name of ['property_reviews_subject', 'property_deals_taker_proposed', 'property_deals_taker_confirmed']) {
      const at = MIGRATION.indexOf(`CREATE INDEX ${name}`);
      assert.ok(at > 0, name);
      const above = MIGRATION.slice(Math.max(0, MIGRATION.lastIndexOf('\n\n', at)), at);
      assert.match(above, /WHERE .* ORDER BY .*DESC/, `${name} has no query named above it`);
    }
  });
});
