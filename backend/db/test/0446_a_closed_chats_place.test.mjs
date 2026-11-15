// منصة مقاولون — 0446 (closed chats, step 1 of 2): «مغلقة» on the chats page is a place a notice opens, `myClosedChats`. 0447's sync
// names it on every notice that a chat closed with its listing; the rows are asserted there, in the receivers' inboxes.
//
//   the place sits right after `myChats`, among the reader's own lists, and `ratings` stays the last place (0410's test and the app's
//   pin of core's list both read it as the last); core's NOTIFICATION_PLACES holds the same names in the same order (0374's test
//   compares the whole list; this one reads the neighbours); the file is that one statement and nothing else.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(HERE, '..', 'migrations');
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).find((f) => f.endsWith('_a_closed_chats_place.sql'));
const CORE = readFileSync(join(HERE, '..', '..', 'core', 'src', 'notifications.ts'), 'utf8');

let db;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
});
after(async () => { await db?.end(); });

test('the place is right after myChats, once, and ratings stays after the reader\'s own lists', async () => {
  const places = (await db.query('SELECT unnest(enum_range(NULL::notification_place))::text AS p')).rows.map((r) => r.p);
  // 0451 put `myOffers` right after it, the last of the reader's own lists; `ratings` follows, and 0459 appended `ratingGiven`.
  assert.deepEqual(places.slice(-5), ['myChats', 'myClosedChats', 'myOffers', 'ratings', 'ratingGiven']);
  assert.equal(places.filter((p) => p === 'myClosedChats').length, 1);
});

test('core names it in the same place, so the API reports it and the site\'s map is held to it', () => {
  const core = /NOTIFICATION_PLACES = \[([\s\S]*?)\] as const/.exec(CORE)[1].match(/'([a-zA-Z]+)'/g).map((s) => s.slice(1, -1));
  assert.deepEqual(core.slice(-5), ['myChats', 'myClosedChats', 'myOffers', 'ratings', 'ratingGiven']);
});

test('the file is that one statement and its comments', () => {
  const code = readFileSync(join(MIGRATIONS, FILE), 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n').trim();
  assert.equal(code, "ALTER TYPE notification_place ADD VALUE 'myClosedChats' AFTER 'myChats';");
});
