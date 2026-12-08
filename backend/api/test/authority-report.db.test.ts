// منصة مقاولون — legal issue 8: the real lookup (migration 0560) through the real report (src/authority-report.ts): the ID
// number Nafath's door sealed is opened by the key that sealed it, and only by that key and for that account.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The seal is made the way the Nafath routes make it (sealSecret under NID_ENC_KEY, the account's own AAD), so a drift
// between the door that seals and the report that opens fails here. The lookup's own cases are db/test/0560_*.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { authorityReport } from '../src/authority-report.ts';
import { NAFATH_AAD } from '../src/nafath-routes.ts';
import { sealSecret } from '../src/totp.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt. The ID starts with 0, which no Saudi ID does: nobody's.
const PHONE = '+966552185909';
const NATIONAL = '0000000561';
const KEY = Buffer.alloc(32, 6);
let id = '';

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM authority_requests WHERE reference = 'REGA/0560-api'");
  await owner!.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
}
before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(why); return; }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    await clean();
    id = (await owner.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'معلن', true) RETURNING id", [PHONE])).rows[0].id;
    await owner.query("INSERT INTO account_identity (account_id, national_id_hmac, national_id_enc, full_name_ar) VALUES ($1, $2, $3, 'الاسم من النفاذ')",
      [id, Buffer.alloc(32, 2), sealSecret(KEY, NAFATH_AAD(id), NATIONAL)]);
  } catch (err) {
    owner = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner) await clean(); } finally { await owner?.end(); } });

const lookup = async () => (await owner!.query(
  "SELECT authority_lookup('phone', $1, 'REGA/0560-api', 'المالك') AS r", [PHONE])).rows[0].r as Record<string, unknown>;

test('the lookup\'s record, through the report: the ID the Nafath door sealed, opened by its key', async (t) => {
  if (!owner) { t.skip(`no database: ${why}`); return; }
  const out = authorityReport(await lookup(), KEY);
  for (const line of [`رقم الهوية الوطنية / الإقامة: ${NATIONAL}`, 'الاسم كما أعاده النفاذ الوطني: الاسم من النفاذ',
    `رقم الجوال: ${PHONE}`, 'مرجع الطلب: REGA/0560-api', `معرّف الحساب لدينا: ${id}`]) {
    assert.ok(out.includes(line), `missing: ${line}\n${out}`);
  }
});

test('another key, or the seal moved to another account, opens nothing', async (t) => {
  if (!owner) { t.skip(`no database: ${why}`); return; }
  assert.ok(!authorityReport(await lookup(), Buffer.alloc(32, 7)).includes(NATIONAL));
  // Sealed for another account's id (any id: the seal binds the one it was made for), stored on this one.
  const elsewhere = '01890a5d-ac96-774b-bcce-b30209a00562';
  try {
    await owner!.query('UPDATE account_identity SET national_id_enc = $1 WHERE account_id = $2',
      [sealSecret(KEY, NAFATH_AAD(elsewhere), NATIONAL), id]);
    const out = authorityReport(await lookup(), KEY);
    assert.ok(out.includes('رقم الهوية الوطنية / الإقامة: تعذّر فتحه بهذا المفتاح') && !out.includes(NATIONAL), out);
  } finally {
    await owner!.query('UPDATE account_identity SET national_id_enc = $1 WHERE account_id = $2', [sealSecret(KEY, NAFATH_AAD(id), NATIONAL), id]);
  }
});
