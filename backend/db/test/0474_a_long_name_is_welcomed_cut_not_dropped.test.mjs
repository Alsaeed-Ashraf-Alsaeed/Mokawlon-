// منصة مقاولون — 0474: a new account with a long name is welcomed, its name cut at 40, at a word, with «…».
//
// Before, the whole name went into the title: past 99 characters the title's CHECK (at most 120, 0160) refused the insert,
// and the sign-up's savepoint swallowed it, so the account began with an empty inbox. A3's half (over HTTP, the route's
// 120-character name) is in backend/api/test/register-welcome.db.test.ts; this file holds the door's.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Declared in backend/etl/fixtures/known-numbers.txt.
const P = '+966552160053';
const PREFIX = 'أهلًا بك في مقاولون، ';
let db;
const forget = async () => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query('DELETE FROM accounts WHERE phone = $1', [P]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
before(async () => { db = new pg.Client({ connectionString: databaseUrl() }); await db.connect(); await forget(); });
after(async () => { try { if (db) await forget(); } finally { await db?.end(); } });

/** One sign-up transaction, as A3 makes it: the account, then the door as that account; what it answered and the inbox. */
async function signUp(name, calls = 1) {
  await db.query('BEGIN');
  try {
    const id = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [P, name])).rows[0].id;
    await db.query("SELECT set_config('app.account_id', $1, true)", [id]);
    const out = [];
    for (let i = 0; i < calls; i++) out.push((await db.query('SELECT account_welcome() AS n')).rows[0].n);
    await db.query('COMMIT');
    const titles = (await db.query('SELECT title FROM notifications WHERE account_id = $1', [id])).rows.map((r) => r.title);
    await forget();
    return { out, titles };
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

describe('0474 a long name is welcomed, cut, not dropped', () => {
  test('a name of 120 characters, the register route\'s most, is welcomed with the name cut at a word, with «…», once', async () => {
    const name = 'مؤسسة عبدالرحمن بن سليمان للمقاولات العامة والترميم والتشطيبات والديكور الداخلي والخارجي وأعمال الكهرباء والسباكة والتكييف والعزل'.slice(0, 120);
    assert.equal([...name].length, 120, 'CONTROL: the name is the route\'s most');
    assert.ok([...(PREFIX + name)].length > 120, 'CONTROL: the whole name would not fit a title');
    const r = await signUp(name, 2);
    assert.deepEqual(r.out, [1, 0], 'welcomed once, however often the door is called');
    assert.deepEqual(r.titles, [PREFIX + 'مؤسسة عبدالرحمن بن سليمان للمقاولات…']);
  });

  test('forty characters stay whole; forty-one of one word are cut inside it, with «…»; marks are counted as the server counts them', async () => {
    assert.deepEqual((await signUp('ب'.repeat(40))).titles, [PREFIX + 'ب'.repeat(40)]);
    assert.deepEqual((await signUp('ب'.repeat(41))).titles, [PREFIX + 'ب'.repeat(40) + '…']);
    // 104 code points, most of them the vowel marks a careful name carries: cut at a word, under the title's 120.
    const voweled = 'مُحَمَّد عَبْدُالرَّحْمَن بْن سُلَيْمَان الْمُقَاوِل الْعَامّ لِلتَّرْمِيم وَالتَّشْطِيبَات وَالدِّيكُور';
    assert.deepEqual((await signUp(voweled)).titles, [PREFIX + 'مُحَمَّد عَبْدُالرَّحْمَن بْن سُلَيْمَان…']);
  });

  test('a short name is as before, whole, and a blank one is still «أحد المستخدمين»', async () => {
    assert.deepEqual((await signUp('بدر')).titles, [PREFIX + 'بدر']);
    assert.deepEqual((await signUp('\n  ')).titles, [PREFIX + 'أحد المستخدمين']);
  });
});
