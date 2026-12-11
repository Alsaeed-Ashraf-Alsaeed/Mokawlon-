// منصة مقاولون — 0576 (legal issue 20): «a fake business» is a reason to report, of its own.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What 0576 holds, and what it must not: the enum value, after `impersonation`, and NOTHING that uses it. A value added by
// ALTER TYPE cannot be used in the transaction that adds it, and every deploy applies its pending files in one transaction, so a
// statement here (or a CHECK, a default, an index) naming `fakeBusiness` would roll the whole deploy back (0516, docs/LESSONS.md
// 15 Nov 2026). The reason's row comes from the reference seed (0120's test holds it to the app); a report giving it is filed in
// the API's own test (backend/api/test/reports.db.test.ts), as production files it.
//
// Reads only: nothing is written.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = readdirSync(MIGRATIONS).find((f) => /^\d{4}_a_fake_business_is_a_reason_to_report\.sql$/.test(f));
let db;

before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
});
after(() => db?.end());

describe('0576: the vocabulary, and only the vocabulary', () => {
  test('the file is found by its name', () => assert.ok(FILE, 'no migration named a_fake_business_is_a_reason_to_report'));

  test('its one statement adds the value after `impersonation`; nothing else in it runs', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    const statements = sql.split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    assert.deepEqual(statements, ["ALTER TYPE report_reason ADD VALUE 'fakeBusiness' AFTER 'impersonation'"]);
  });

  test('the enum reads in the sheet\'s order, with «سبب آخر» last', async () => {
    const { rows: [r] } = await db.query('SELECT enum_range(NULL::report_reason)::text[] AS v');
    assert.deepEqual(r.v, ['spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'fakeBusiness', 'other']);
  });

  test('and once the seed has run, the reason has its row and its words, the ones a moderator\'s queue shows', async () => {
    const { rows } = await db.query("SELECT ordinal, label_ar FROM report_reasons WHERE reason = 'fakeBusiness'");
    assert.deepEqual(rows, [{ ordinal: 6, label_ar: 'نشاط تجاري وهمي أو بيانات منشأة غير صحيحة' }]);
  });
});
