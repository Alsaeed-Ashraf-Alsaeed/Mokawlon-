// منصة مقاولون — 0522: an approved advert's notice says it shows among the properties, the projects and the goods.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 27 Nov 2026, first-hand: the adverts leave the top of the home page for the boards, one after every five listings,
// and «2-appproved» for the sentences that replace «أعلى الصفحة الرئيسية». What the publisher reads in their inbox after a real
// approval is held by 0252 (approved and live, and the forty-code-point cut) and 0349 (approved but paused, and a renewal): both
// approve through the app role with a moderator's session, the way production does, and read the notice back.
//
// This file holds the two things those cannot: that 0522 is 0454's statement with ONLY the two sentences changed (a rewording
// that also dropped a guard would pass every notice test), and that the definition the database runs is 0522's.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const migration = (name) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8');
// One statement, from its CREATE to the GRANT that closes it.
const statement = (sql) => {
  const from = sql.indexOf('CREATE OR REPLACE FUNCTION public.ad_review(');
  assert.ok(from >= 0, 'no ad_review statement in the file');
  const grant = 'GRANT EXECUTE ON FUNCTION ad_review(uuid, moderation_status, text, integer) TO mokawlon_app;';
  const to = sql.indexOf(grant, from);
  assert.ok(to > from, 'the statement has no closing GRANT');
  return sql.slice(from, to + grant.length);
};

const OLD_LIVE = 'ظاهر الآن أعلى الصفحة الرئيسية';
const NEW_LIVE = 'ظاهر الآن بين العقارات والمشاريع والمنتجات';
const OLD_PAUSED = 'شغّله ليظهر أعلى الصفحة الرئيسية';
const NEW_PAUSED = 'شغّله ليظهر بين العقارات والمشاريع والمنتجات';

describe('0522 is 0454\'s ad_review with two sentences reworded, and nothing else', () => {
  const was = statement(migration('0454_a_notice_quotes_a_title_cut_at_a_word.sql'));
  const now = statement(migration('0522_an_advert_is_shown_among_the_listings_not_at_the_top_of_home.sql'));

  test('each old sentence was there once, and each new one is there once', () => {
    for (const [text, where, n] of [[OLD_LIVE, was, 1], [OLD_PAUSED, was, 1], [NEW_LIVE, now, 1], [NEW_PAUSED, now, 1],
                                    [OLD_LIVE, now, 0], [OLD_PAUSED, now, 0], ['الصفحة الرئيسية', now, 0]]) {
      assert.equal(where.split(text).length - 1, n, `«${text}» ${n} time(s)`);
    }
  });

  test('putting the two old sentences back gives 0454\'s statement byte for byte', () => {
    assert.equal(now.replace(NEW_LIVE, OLD_LIVE).replace(NEW_PAUSED, OLD_PAUSED), was);
  });
});

describe('the database runs 0522\'s definition', () => {
  let db;
  before(async () => {
    db = new pg.Client({ connectionString: databaseUrl() });
    await db.connect();
  });
  after(async () => { await db?.end(); });

  test('ad_review says the boards, and never the top of the home page', async () => {
    const { rows } = await db.query(
      `SELECT prosrc FROM pg_proc WHERE proname = 'ad_review' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'one ad_review');
    const src = rows[0].prosrc;
    assert.ok(src.includes(NEW_LIVE) && src.includes(NEW_PAUSED), 'the installed ad_review is not 0522\'s');
    assert.ok(!src.includes('الصفحة الرئيسية'), 'the installed ad_review still names the home page');
  });
});
