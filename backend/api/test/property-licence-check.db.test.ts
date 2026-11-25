// منصة مقاولون — «إعلان موثّق» on a property CARD stands on the REGA check, over the real routes and the real schema (pathwalk F31,
// the owner on 25 Nov 2026: «ad should be verified to display it is verified»). The unit file beside it (property-licence-check.test.ts)
// holds what each producer asks; this one holds that the question is the right one against real rows: a typed licence number with no
// check behind it reads `adLicenceChecked: false` on the board, the strip, the similar rail and the detail, and the same advert with its
// check reads true, so the card and the moderator's «✗ ترخيص الإعلان لدى الهيئة» can never disagree again.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const O = '+966590023001';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
let ownerId = '';
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });

async function inEtl(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); const r = await owner!.query(sql, params); await owner!.query('COMMIT'); return r; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await inEtl('DELETE FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1)', [O]);
  await inEtl('DELETE FROM rega_checks WHERE account_id IN (SELECT id FROM accounts WHERE phone = $1)', [O]);
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'", [O]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [O]);
  await inEtl('DELETE FROM accounts WHERE phone = $1', [O]);
}

let n = 0;
/** One live advert of the owner's: `checked` gives it a REGA check, otherwise it holds only a typed number. */
async function advert(opts: { checked: boolean; title: string }): Promise<string> {
  let id = '';
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    id = (await owner!.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', 3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
      [ownerId, `licence-${process.pid}-${++n}`, opts.title])).rows[0].id as string;
    await owner!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  if (opts.checked) {
    const check = (await inEtl(
      `INSERT INTO rega_checks (account_id, kind, number, property_type, city_id, outcome, expires_on)
       VALUES ($1, 'ad', '7200012345', 'apartment', 3, 'valid', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`, [ownerId])).rows[0].id as string;
    await inEtl('UPDATE properties SET ad_licence_check_id = $2 WHERE id = $1', [id, check]);
  }
  return id;
}

before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, c) => { sent.set(p, c); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    ownerId = (await owner.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [O, 'ناشر العقار'])).rows[0].id as string;
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(c: { skip(r: string): void }): boolean { if (pool) return false; c.skip(`no database: ${why}`); return true; }

type Card = { id: string; adLicenseNumber: string | null; adLicenceChecked: boolean };
const find = (cards: Card[], id: string): Card => {
  const c = cards.find((x) => x.id === id);
  assert.ok(c, `the advert ${id} is not in the page`);
  return c;
};

describe('a card says «checked at REGA» only for an advert whose check is on file', () => {
  test('the board, the strip and the similar rail: the checked advert is true and the one with a typed number alone is false, and both still carry the number', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const unchecked = await advert({ checked: false, title: 'شقة بترخيص مكتوب فقط' });
      const checked = await advert({ checked: true, title: 'شقة موثقة لدى الهيئة' });
      const board = (await app.inject({ method: 'GET', url: '/api/v1/properties?limit=50', headers: APP }));
      assert.equal(board.statusCode, 200, board.body);
      const items = board.json().items as Card[];
      assert.equal(find(items, checked).adLicenceChecked, true, 'the board: an advert with its check was not marked');
      assert.equal(find(items, unchecked).adLicenceChecked, false, 'the board: an advert nobody checked was marked (the defect)');
      // THE NUMBER STAYS on every advert (the owner, 18 Nov 2026): the mark is the check's, the number is the advert's.
      assert.equal(find(items, unchecked).adLicenseNumber, '7200012345');

      const strip = (await app.inject({ method: 'GET', url: '/api/v1/properties/strip?limit=24', headers: APP })).json().items as Card[];
      assert.equal(find(strip, checked).adLicenceChecked, true, 'the strip');
      assert.equal(find(strip, unchecked).adLicenceChecked, false, 'the strip');

      // The similar rail of a third advert of the same kind: both are its lookalikes.
      const subject = await advert({ checked: false, title: 'شقة ثالثة' });
      const rail = (await app.inject({ method: 'GET', url: `/api/v1/properties/${subject}/similar`, headers: APP })).json().items as Card[];
      assert.equal(find(rail, checked).adLicenceChecked, true, 'the rail');
      assert.equal(find(rail, unchecked).adLicenceChecked, false, 'the rail');

      // The detail's own word (0484) is the same fact: the card and the page cannot disagree.
      const page = async (id: string) => (await app.inject({ method: 'GET', url: `/api/v1/properties/${id}`, headers: APP })).json().adLicenceChecked;
      assert.equal(await page(checked), true);
      assert.equal(await page(unchecked), false);
    } finally { await app.close(); }
  });

  test('a check removed after the card was read is read again: the mark follows the column, never a copy of it', async (c) => {
    if (needDb(c)) return;
    const app = serve();
    try {
      const id = await advert({ checked: true, title: 'شقة تفقد توثيقها' });
      const read = async () => find((await app.inject({ method: 'GET', url: '/api/v1/properties?limit=50', headers: APP })).json().items as Card[], id).adLicenceChecked;
      assert.equal(await read(), true, 'CONTROL: the checked advert reads true first');
      await inEtl('UPDATE properties SET ad_licence_check_id = NULL WHERE id = $1', [id]);
      assert.equal(await read(), false, 'the check left the row and the card still says it was checked');
    } finally { await app.close(); }
  });
});
