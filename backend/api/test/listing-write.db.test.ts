// منصة مقاولون — H4 and H9 over HTTP, against the database (batch 20).
//
// The listing and its photographs go in one transaction, so a route that answered 200 and
// then failed the deferred photo floor at COMMIT would be a listing the seller believes in
// and nobody has. Every test here drives the real routes.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer, LISTING_CONDITIONS } from '../src/server.ts';
import { DEAL_STATUSES, DELIVERY_SCOPES, MODERATION_DECISIONS, MODERATION_STATUSES, PRICE_UNITS } from '../../core/src/listings.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
// Imported directly as well as driven through the routes: `core-coverage.test.ts` asks that
// a module running SQL be reached by a test with a real schema behind it, and going through
// HTTP alone does not satisfy that — nor should it, since the point is that these statements
// meet the real grants and the real triggers.
import { MAX_PENDING, PENDING_CAP_SQL, myListings } from '../../core/src/listing-write.ts';
import { withActor } from '../../core/src/actor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170078';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let city = 0;

const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake',
  async delete(key) { objects.delete(key); },
  async move(from, to) { const o = objects.get(from); if (o) { objects.set(to, o); objects.delete(from); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) {
    return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 };
  },
  async head(key) { return objects.get(key) ?? null; },
  publicUrl: (key) => `https://files.mokawlon.com/${key}`,
};

async function clean(): Promise<void> {
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'",
    [SELLER]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [SELLER]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, '+966552170080']]);
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    // An ordinary city. A region's own entry is a city too (0334), but a board asked for its name reads the
    // whole region; regionEntryWithADistrict() below takes one on purpose.
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع', true) RETURNING id`, [SELLER])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: SELLER }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: SELLER, code: sent.get(SELLER) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    await first.close();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

/** A picture all the way through U1 and U2, which is the only thing H4 accepts. */
async function uploaded(app: ReturnType<typeof buildServer>): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}
const post = (app: ReturnType<typeof buildServer>, payload: object) =>
  app.inject({ method: 'POST', url: '/api/v1/listings', payload, headers: me.headers });

describe('the write door speaks the database\'s words (53a)', () => {
  test('every vocabulary the route declares IS the enum, and a value outside it is 400 not 500', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // The pin: the four lists the schema refuses on are read off pg_enum, so a word the
      // route accepts is always a word the column takes — before this, `condition: 'good'`
      // passed the schema and died on `::listing_condition` (500), while `isNew`, the
      // enum's own word, was refused (400).
      for (const [type, words] of [['listing_condition', LISTING_CONDITIONS], ['price_unit', PRICE_UNITS], ['delivery_scope', DELIVERY_SCOPES], ['listing_deal_status', DEAL_STATUSES]] as const) {
        const { rows: [r] } = await owner!.query(`SELECT enum_range(NULL::${type})::text[] AS words`);
        assert.deepEqual([...words].sort(), [...(r.words as string[])].sort(), `${type}: the route's vocabulary is not the enum's`);
      }
      // The fifth vocabulary relates to its enum the other way: a deliberate SUBSET (c8) — pinned
      // as subset-with-count, since equality would be the wrong sentence.
      const { rows: [mod] } = await owner!.query("SELECT enum_range(NULL::moderation_status)::text[] AS words");
      assert.deepEqual([...MODERATION_STATUSES].sort(), [...(mod.words as string[])].sort());
      assert.ok(MODERATION_DECISIONS.every((w) => (mod.words as string[]).includes(w)) && MODERATION_DECISIONS.length === 2 && !MODERATION_DECISIONS.includes('pending' as never),
        'the decisions are two of the enum\'s words and never pending');
      const pic = await uploaded(app);
      const base = { title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [pic] };
      // `perUnit`, not `perMonth`: base is a SALE, and a time unit on a sale is refused by name (F42, below). The word still
      // passes the schema — 409 with the offer's reason, never a 400 — which is the pin this test is for.
      const ok = await post(app, { ...base, condition: 'isNew', priceUnit: 'perUnit', deliveryScope: 'kingdom' });
      assert.ok(ok.statusCode < 300, `the enum's own words were refused: ${ok.statusCode} ${ok.body}`);
      const timed = await post(app, { ...base, priceUnit: 'perMonth' });
      assert.deepEqual([timed.statusCode, timed.json().error.reason], [409, 'price_unit_not_for_offer'],
        `a time unit's word is the enum's, so the schema takes it; the sale refuses it by name: ${timed.statusCode} ${timed.body}`);
      for (const bad of [{ condition: 'good' }, { condition: 'new' }, { priceUnit: 'perSquareMetre' }, { deliveryScope: 'planet' }]) {
        const r = await post(app, { ...base, ...bad });
        assert.equal(r.statusCode, 400, `${JSON.stringify(bad)} answered ${r.statusCode}: ${r.body}`);
      }
      // The unit (53a fix, c8): the one vocabulary that is a TABLE, composite with the category.
      // Four arms — a unit cement sells in, a real unit cement does not sell in, a unit that is
      // nobody's, and the empty string (exempt from the key as NULL is not) — the last three 409
      // `unknown_unit` by name, where the foreign key answered 500.
      const { rows: [sold] } = await owner!.query("SELECT unit_key FROM listing_type_units WHERE type_key = 'cement' ORDER BY ordinal LIMIT 1");
      const { rows: [other] } = await owner!.query("SELECT u.key FROM listing_units u WHERE NOT EXISTS (SELECT 1 FROM listing_type_units t WHERE t.type_key = 'cement' AND t.unit_key = u.key) ORDER BY u.key LIMIT 1");
      assert.ok(sold && other, 'the seed has a unit cement sells in and one it does not');
      const withUnit = await post(app, { ...base, uploadIds: [await uploaded(app)], unitKey: sold.unit_key });
      assert.ok(withUnit.statusCode < 300, `a unit cement sells in was refused: ${withUnit.body}`);
      for (const unit of [other.key, 'no-such-unit', '']) {
        const r = await post(app, { ...base, unitKey: unit });
        assert.deepEqual([r.statusCode, r.json().error.reason, r.json().error.field], [409, 'unknown_unit', 'unitKey'], `unitKey=${JSON.stringify(unit)} answered ${r.statusCode}: ${r.body}`);
      }
      // And on the edit (H5), which writes the same column.
      const edited = await app.inject({ method: 'PUT', url: `/api/v1/listings/${withUnit.json().id}`, payload: { ...base, unitKey: other.key }, headers: me.headers });
      assert.deepEqual([edited.statusCode, edited.json().error.reason], [409, 'unknown_unit'], `the edit answered ${edited.statusCode}: ${edited.body}`);
    } finally { await app.close(); }
  });
});

describe('publishing a listing (H4, H9)', () => {
  test('a listing is born pending, with its pictures, and the seller sees it waiting', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const a = await uploaded(app); const b = await uploaded(app);
    const made = await post(app, {
      title: 'أسمنت مقاوم للكبريتات', description: 'خمسون طنًا', categoryKey: 'cement',
      offerType: 'sale', price: 22.5, quantity: 50, cityId: city, uploadIds: [a, b],
      contactPhone: '+966552170079', specs: { brandOrigin: 'سعودي', notAKeyAnybodyDeclared: 'x' },
    });
    assert.equal(made.statusCode, 200);
    const { id, slug, status } = made.json();
    // PENDING, said out loud: a seller whose listing does not appear needs to know it is
    // waiting rather than lost.
    assert.equal(status, 'pending');
    assert.match(slug, /-[0-9a-z]{6}$/, 'the address is minted from the title with a random tail');

    const row = (await owner!.query(
      'SELECT status, offer_group, owner_id, specs, price, contact_phone FROM listings WHERE id = $1', [id])).rows[0];
    assert.equal(row.status, 'pending');
    // The GROUP is derived from the offer, never taken from the client.
    assert.equal(row.offer_group, 'sale');
    assert.equal(row.owner_id, me.id);
    assert.equal(Number(row.price), 22.5);
    assert.equal(row.contact_phone, '+966552170079');
    // The specs went through the READ side's own filter, so a key no page would show is not
    // stored at all.
    assert.ok(!('notAKeyAnybodyDeclared' in row.specs), 'an undeclared spec key was stored');

    const photos = (await owner!.query(
      'SELECT ordinal, upload_id FROM listing_images WHERE listing_id = $1 ORDER BY ordinal', [id])).rows;
    assert.deepEqual(photos.map((p) => p.upload_id), [a, b], 'the pictures, in the order they were sent');

    // SOMEBODY ELSE'S LISTING, approved, so the list has something to leak. `listings_board`
    // lets the app role SELECT every approved listing, so RLS does NOT scope `/me/listings`
    // — the WHERE in the query is the only layer, and a test with one seller's rows in it
    // cannot tell. (The same shape mokawlon-a0 found in the portfolio, 19d.)
    await owner!.query("DELETE FROM accounts WHERE phone = '+966552170080'");
    const stranger = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552170080', 'غريب', true) RETURNING id`)).rows[0].id;
    // Born pending and approved afterwards: `trg_listings_publish` refuses an insert that
    // claims to be approved, whoever is connected. Row and photograph in one transaction,
    // because the photo floor is deferred to COMMIT.
    await owner!.query('BEGIN');
    const theirs = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
       VALUES ($1, $2, 'أسمنت الغريب', 'cement', 'sale', 'sale', 30) RETURNING id`,
      [stranger, `غريب-${Date.now()}`])).rows[0].id;
    await owner!.query(
      "INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/theirs.webp')",
      [theirs]);
    await owner!.query('COMMIT');
    await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [theirs]);

    // H9 — the seller's own list shows it waiting, with its cover.
    const mine = await app.inject({ method: 'GET', url: '/api/v1/me/listings', headers: me.headers });
    assert.equal(mine.statusCode, 200);
    const items = mine.json().items as { id: string; status: string; photos: number; coverImage: string }[];
    const item = items.find((i) => i.id === id)!;
    assert.deepEqual([item.status, item.photos], ['pending', 2]);
    assert.ok(!items.some((i) => i.id === theirs), 'the list published another seller\'s listing');
    assert.match(item.coverImage, /^https:\/\/files\.mokawlon\.com\/public\/images\//);
    // AND IT IS NOT ON THE BOARD: the board reads `listings_live`, which is approved only.
    const board = await app.inject({ method: 'GET', url: '/api/v1/listings' });
    assert.ok(!(board.json().items as { id: string }[]).some((i) => i.id === id),
      'a listing nobody has reviewed is on the public board');
    await app.close();
  });

  test('a category that is not offered that way, and the other refusals, by name', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pic = await uploaded(app);
    const base = { title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [pic] };
    const before = Number((await owner!.query('SELECT count(*) FROM listings WHERE owner_id = $1', [me.id])).rows[0].count);

    // Cement is not rented by the day — `listing_type_offers` says which offers each type is
    // listed under, and until 0239 nothing referenced it.
    const wrong = await post(app, { ...base, offerType: 'dailyRent' });
    assert.deepEqual([wrong.statusCode, wrong.json().error.reason], [409, 'offer_not_for_category']);
    const noType = await post(app, { ...base, categoryKey: 'nothingLikeThis' });
    assert.deepEqual([noType.statusCode, noType.json().error.reason], [409, 'unknown_category']);
    const noOffer = await post(app, { ...base, offerType: 'nothingLikeThis' });
    assert.deepEqual([noOffer.statusCode, noOffer.json().error.reason], [409, 'unknown_offer']);
    // A city the catalogue does not hold. (A region's own entry IS a city, the owner, 22 October 2026: see
    // "a region's own entry is a city" below.) And a district must belong to the city named.
    const unknownCity = await post(app, { ...base, cityId: 32000 });
    assert.deepEqual([unknownCity.statusCode, unknownCity.json().error.reason], [409, 'unknown_city']);
    // Somebody else's picture is not the caller's to publish.
    // A finished picture belonging to somebody else. The key is made unique per run: a
    // fixed one collides with the row a previous run left behind, and the test then fails
    // on its own fixture rather than on what it is about.
    const strangerKey = `public/images/theirs-${Date.now()}.webp`;
    const strangerUpload = (await owner!.query(
      `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at, public_url)
       SELECT id, 'public_image', $2, 'image/webp', 64, now(), 'https://files.mokawlon.com/' || $2
         FROM accounts WHERE phone <> $1 AND deleted_at IS NULL LIMIT 1
       RETURNING id`, [SELLER, strangerKey])).rows[0].id;
    const notMine = await post(app, { ...base, uploadIds: [strangerUpload] });
    assert.deepEqual([notMine.statusCode, notMine.json().error.reason], [409, 'unknown_photo']);
    // A listing that is not `wanted` needs a photograph, and the floor would otherwise raise
    // at COMMIT — after the route had answered.
    const bare = await post(app, { ...base, uploadIds: [] });
    assert.deepEqual([bare.statusCode, bare.json().error.code], [422, 'needs_a_photo']);
    // `wanted` needs none.
    const wanted = await post(app, { ...base, offerType: 'wantedBuy', uploadIds: [] });
    assert.equal(wanted.statusCode, 200);

    // Every refusal above left nothing behind but the one `wanted` row.
    const after = Number((await owner!.query('SELECT count(*) FROM listings WHERE owner_id = $1', [me.id])).rows[0].count);
    assert.equal(after, before + 1, 'a refused listing was written anyway');
    await app.close();
  });

  test('the schema refuses what a seller may not decide at all', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pic = await uploaded(app);
    const base = { title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [pic] };
    for (const extra of [
      { status: 'approved' },            // the moderator's
      { expiresAt: '2030-01-01' },       // the moderator's, through listing_review
      { ownerId: '01890a5d-ac96-774b-bcce-b30209a00999' },
      { slug: 'chosen-by-the-client' },  // minted from the title
      { migrated: true },                // the loader's
      { reviewNote: 'looks fine to me' },
    ]) {
      const out = await post(app, { ...base, ...extra });
      assert.equal(out.statusCode, 400, `the route accepted ${JSON.stringify(extra)}`);
    }
    // And the shapes: a title too short for the table, zero as a price (0216: not a price),
    // eleven pictures, a made-up condition.
    assert.equal((await post(app, { ...base, title: 'أربع' })).statusCode, 400);
    assert.equal((await post(app, { ...base, price: 0 })).statusCode, 400);
    assert.equal((await post(app, { ...base, condition: 'immaculate' })).statusCode, 400);
    assert.equal((await post(app, {
      ...base, uploadIds: Array.from({ length: 11 }, (_, i) => `01890a5d-ac96-774b-bcce-b30209a0${String(i).padStart(4, '0')}`),
    })).statusCode, 400);
    await app.close();
  });

  test('myListings reads the base table as the app role, with the columns it may read', async (t) => {
    if (needDb(t)) return;
    // Straight at the core function, under a real actor: the app role cannot read
    // `legacy_slug`, `legacy_key`, `legacy_contact_phone` or `location_raw` at all (0090),
    // so a `SELECT *` here would not be a wrong shape — it would be a 42501.
    // The REAL session: `withActor` refuses a signed-in actor that does not name one, and
    // every signed-in transaction asserts the session is live (0221). A null here is not a
    // shortcut, it is a different code path.
    const session = (await owner!.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      [me.id])).rows[0].id as string;
    const { items: rows } = await withActor(pool!, { role: 'user', accountId: me.id, sessionId: session }, (tx) => myListings(tx, { limit: 50 }));
    assert.ok(Array.isArray(rows));
    for (const r of rows) {
      assert.equal(typeof r.status, 'string');
      assert.equal(typeof r.photos, 'number');
      assert.ok(Number.isFinite(r.photos), 'a count came back as something that is not a number');
    }
  });

  test('an edit goes back for review, and the seller is told so', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pic = await uploaded(app);
    const { id } = (await post(app, {
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [pic],
    })).json();
    // Approved, so the edit has an approval to lose.
    await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now(), review_note = 'تمام' WHERE id = $1", [id]);

    const fresh = await uploaded(app);
    const edited = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: {
      title: 'أسمنت مقاوم محدّث', description: 'وصف جديد', categoryKey: 'cement',
      offerType: 'clearance', price: 19, uploadIds: [fresh],
    }, headers: me.headers });
    assert.equal(edited.statusCode, 200);
    // THE NEW STATUS, said out loud: a seller not told will think it is still on the board.
    assert.equal(edited.json().status, 'pending');
    const row = (await owner!.query(
      'SELECT title, offer_type, status, review_note, price FROM listings WHERE id = $1', [id])).rows[0];
    assert.deepEqual([row.title, row.offer_type, row.status], ['أسمنت مقاوم محدّث', 'clearance', 'pending']);
    assert.equal(row.review_note, '', 'the old moderator note survived an edit');
    // The pictures are the new list, and the one it replaced was let go.
    const photos = (await owner!.query(
      'SELECT upload_id FROM listing_images WHERE listing_id = $1 ORDER BY ordinal', [id])).rows;
    assert.deepEqual(photos.map((p) => p.upload_id), [fresh]);
    assert.ok((await owner!.query('SELECT detached_at FROM uploads WHERE id = $1', [pic])).rows[0].detached_at,
      'the picture the edit removed is still nobody\'s to sweep');
    // A REFUSED edit changes nothing at all.
    const before = (await owner!.query('SELECT title, category_key FROM listings WHERE id = $1', [id])).rows[0];
    const bad = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: {
      title: 'أسمنت مقاوم محدّث', categoryKey: 'cement', offerType: 'dailyRent', uploadIds: [fresh],
    }, headers: me.headers });
    assert.deepEqual([bad.statusCode, bad.json().error.reason], [409, 'offer_not_for_category']);
    assert.deepEqual(
      (await owner!.query('SELECT title, category_key FROM listings WHERE id = $1', [id])).rows[0], before);
    // A REFUSAL AFTER THE UPDATE, which is the one the savepoint exists for. The refusals
    // above all happen BEFORE the row is touched, so they cannot tell whether the rollback
    // works — a mutant that removed it survived until this case existed. Here the draft is
    // good and the PICTURE is not, so the UPDATE has already run when the refusal comes.
    const wasTitle = (await owner!.query('SELECT title FROM listings WHERE id = $1', [id])).rows[0].title;
    const photoRefused = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: {
      title: 'عنوان لا يجب أن يبقى', categoryKey: 'cement', offerType: 'sale',
      uploadIds: ['01890a5d-ac96-774b-bcce-b30209a00999'],
    }, headers: me.headers });
    assert.deepEqual([photoRefused.statusCode, photoRefused.json().error.reason], [409, 'unknown_photo']);
    assert.equal(
      (await owner!.query('SELECT title FROM listings WHERE id = $1', [id])).rows[0].title, wasTitle,
      'a refused edit kept its new words: the savepoint did not roll the UPDATE back');
    // And the pictures it did have are untouched.
    assert.deepEqual(
      (await owner!.query('SELECT upload_id FROM listing_images WHERE listing_id = $1 ORDER BY ordinal', [id])).rows.map((r) => r.upload_id),
      [fresh], 'a refused edit changed the photographs');

    // Somebody else's listing is a 404, not a refusal that says it exists.
    const strangerId = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552170085', 'غريب', true)
       ON CONFLICT (phone) DO UPDATE SET name = 'غريب' RETURNING id`)).rows[0].id;
    await owner!.query('BEGIN');
    const theirs = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
       VALUES ($1, $2, 'أسمنت الغريب', 'cement', 'sale', 'sale', 30) RETURNING id`,
      [strangerId, `غريب-e-${Date.now()}`])).rows[0].id;
    await owner!.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/x.webp')", [theirs]);
    await owner!.query('COMMIT');
    const notMine = await app.inject({ method: 'PUT', url: `/api/v1/listings/${theirs}`, payload: {
      title: 'أسمنت مسروق', categoryKey: 'cement', offerType: 'sale', uploadIds: [fresh],
    }, headers: me.headers });
    assert.equal(notMine.statusCode, 404);
    assert.equal((await owner!.query('SELECT title FROM listings WHERE id = $1', [theirs])).rows[0].title, 'أسمنت الغريب');
    await owner!.query("DELETE FROM accounts WHERE phone = '+966552170085'");
    await app.close();
  });

  test('a photograph alone is an edit: changed, an approved listing goes back and off the board, and the seller is told; saved as it is, it keeps its approval (W-13c)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const [a, b] = [await uploaded(app), await uploaded(app)];
    const words = { title: 'أسمنت بورتلاندي عادي', categoryKey: 'cement', offerType: 'sale' };
    const { id } = (await post(app, { ...words, uploadIds: [a, b] })).json();
    const approve = () => owner!.query(
      "UPDATE listings SET status = 'approved', reviewed_at = now(), review_note = 'تمام' WHERE id = $1", [id]);
    await approve();
    // CONTROL: on the board before the edit, to a guest.
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/listings/${id}`, headers: APP })).statusCode, 200);
    // The same words, one photograph fewer.
    const edited = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: { ...words, uploadIds: [a] }, headers: me.headers });
    assert.equal(edited.statusCode, 200, edited.body);
    assert.equal(edited.json().status, 'pending', 'the seller was told a listing with a changed gallery is still approved');
    assert.deepEqual((await owner!.query('SELECT status, review_note FROM listings WHERE id = $1', [id])).rows[0],
      { status: 'pending', review_note: '' });
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/listings/${id}`, headers: APP })).statusCode, 404,
      'a gallery no moderator saw is on the board');
    // Approved again, and sent back exactly as it stands: nothing changed, so nothing is lost.
    await approve();
    const same = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: { ...words, uploadIds: [a] }, headers: me.headers });
    assert.equal(same.statusCode, 200, same.body);
    assert.equal(same.json().status, 'approved', 'an unchanged save lost its approval');
    await app.close();
  });

  test('pausing and selling do NOT send it back for review', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pic = await uploaded(app);
    const { id } = (await post(app, {
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [pic],
    })).json();
    await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);

    const paused = await app.inject({ method: 'PATCH', url: `/api/v1/listings/${id}/availability`, payload: { isActive: false }, headers: me.headers });
    assert.deepEqual([paused.statusCode, paused.json()], [200, { isActive: false, dealStatus: 'available' }]);
    const sold = await app.inject({ method: 'PATCH', url: `/api/v1/listings/${id}/availability`, payload: { dealStatus: 'sold', isActive: true }, headers: me.headers });
    assert.deepEqual([sold.statusCode, sold.json()], [200, { isActive: true, dealStatus: 'sold' }]);
    // THE APPROVAL SURVIVES — these columns are exempt from the re-review trigger, and a
    // seller marking something sold must not have to be approved again.
    assert.equal((await owner!.query('SELECT status FROM listings WHERE id = $1', [id])).rows[0].status, 'approved');
    // A sold listing is off the board all the same.
    assert.equal(Number((await owner!.query('SELECT count(*) FROM listings_live WHERE id = $1', [id])).rows[0].count), 0);
    // A made-up deal status, and an empty body, are 400s.
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/listings/${id}/availability`, payload: { dealStatus: 'haggling' }, headers: me.headers })).statusCode, 400);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/listings/${id}/availability`, payload: {}, headers: me.headers })).statusCode, 400);
    await app.close();
  });

  test('a listing whose run has ended cannot be switched back on, sold or not; paused and sold it still may be (rev22\'s N1)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pic = await uploaded(app);
    const { id } = (await post(app, {
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [pic],
    })).json();
    await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
    const patch = (payload: object) => app.inject({ method: 'PATCH', url: `/api/v1/listings/${id}/availability`, payload, headers: me.headers });
    const row = async () => (await owner!.query('SELECT is_active, deal_status::text AS deal FROM listings WHERE id = $1', [id])).rows[0];
    // THE CONTROL: on its run, switched off and on again.
    assert.equal((await patch({ isActive: false })).statusCode, 200);
    assert.equal((await patch({ isActive: true })).statusCode, 200);

    // Then its run ends: aged by hand, as the sweep finds it (the clock cannot be moved).
    await owner!.query("UPDATE listings SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
    // Off it may go, as the sweep would send it: that hides nothing the run has not hidden.
    const off = await patch({ isActive: false });
    assert.deepEqual([off.statusCode, off.json()], [200, { isActive: false, dealStatus: 'available' }]);
    // ON IT MAY NOT, and nothing is written: an edit sent for review brings it back, a switch cannot.
    const on = await patch({ isActive: true });
    assert.deepEqual([on.statusCode, on.json()], [422, { error: { code: 'run_ended' } }]);
    assert.deepEqual(await row(), { is_active: false, deal: 'available' });
    // A deal status beside it is refused with it: nothing half-applied.
    assert.equal((await patch({ isActive: true, dealStatus: 'sold' })).statusCode, 422);
    assert.deepEqual(await row(), { is_active: false, deal: 'available' });
    // The deal alone is free: sold past its run.
    const sold = await patch({ dealStatus: 'sold' });
    assert.deepEqual([sold.statusCode, sold.json()], [200, { isActive: false, dealStatus: 'sold' }]);
    // And sold, switched on, is the same refusal (the site's and the app's switch were offered there: rev22's F1).
    assert.deepEqual([(await patch({ isActive: true })).statusCode, await row()], [422, { is_active: false, deal: 'sold' }]);

    // In review, an old run is no run: the approval starts a new one (0349), and the switch is free until then.
    await owner!.query("UPDATE listings SET status = 'pending' WHERE id = $1", [id]);
    assert.equal((await patch({ isActive: true })).statusCode, 200);

    // Somebody else's ended listing is a 404, the same as none: the refusal says nothing about anyone else's.
    const strangerId = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552170085', 'غريب', true)
       ON CONFLICT (phone) DO UPDATE SET name = 'غريب' RETURNING id`)).rows[0].id;
    await owner!.query('BEGIN');
    const theirs = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
       VALUES ($1, $2, 'أسمنت الغريب', 'cement', 'sale', 'sale', 30) RETURNING id`,
      [strangerId, `غريب-n1-${Date.now()}`])).rows[0].id;
    await owner!.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/x.webp')", [theirs]);
    await owner!.query('COMMIT');
    await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now(), is_active = false, expires_at = now() - interval '1 minute' WHERE id = $1", [theirs]);
    const notMine = await app.inject({ method: 'PATCH', url: `/api/v1/listings/${theirs}/availability`, payload: { isActive: true }, headers: me.headers });
    assert.deepEqual([notMine.statusCode, notMine.json().error.code], [404, 'not_found']);
    await owner!.query("DELETE FROM accounts WHERE phone = '+966552170085'");
    await app.close();
  });

  test('withdrawing takes it off for good, and its picture with it', async (t) => {
    if (needDb(t)) return;
    const { sweepUploads } = await import('../src/worker.ts');
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pic = await uploaded(app);
    const { id } = (await post(app, {
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [pic],
    })).json();
    const key = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [pic])).rows[0].object_key;

    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/listings/${id}`, headers: me.headers })).statusCode, 204);
    // Twice is a 404, not an error: the same answer as a listing that was never there.
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/listings/${id}`, headers: me.headers })).statusCode, 404);
    // Off the seller's own list too, which is what they will look at next.
    const mine = (await app.inject({ method: 'GET', url: '/api/v1/me/listings', headers: me.headers })).json().items as { id: string }[];
    assert.ok(!mine.some((i) => i.id === id), 'a withdrawn listing is still in the seller\'s list');
    // And it cannot be edited or paused afterwards.
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/listings/${id}/availability`, payload: { isActive: true }, headers: me.headers })).statusCode, 404);

    // THE PICTURE GOES, an hour later, which is the whole reason withdrawal is a door.
    const worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    try {
      await owner!.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [pic]);
      await sweepUploads(worker, store);
      assert.equal(objects.has(key), false, 'a withdrawn listing\'s photograph is stored for ever');
    } finally {
      await worker.end();
    }
    await app.close();
  });

  // H10/H11 — the first /admin routes. The guard is elevation, not "is a moderator": the
  // elevation is per session and lasts twelve hours (A7), and `app_is_moderator()` is asked
  // of the database on every request rather than read from a claim.
  test('the queue and the decision answer only to an ELEVATED session', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const pic = await uploaded(app);
    const { id } = (await post(app, {
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [pic],
    })).json();

    // THE SELLER, signed in and not a moderator at all.
    const seen = await app.inject({ method: 'GET', url: '/api/v1/admin/listings', headers: me.headers });
    assert.deepEqual([seen.statusCode, seen.json().error.reason], [403, 'not_elevated']);
    const tried = await app.inject({ method: 'POST', url: `/api/v1/admin/listings/${id}/decision`, payload: { status: 'approved' }, headers: me.headers });
    assert.equal(tried.statusCode, 403);
    assert.equal((await owner!.query('SELECT status FROM listings WHERE id = $1', [id])).rows[0].status, 'pending');

    // NOW A MODERATOR — in `moderators`, with a live elevation bound to THIS session. The
    // elevation names the session and the family is derived by a trigger, so supplying the
    // family instead leaves it NULL and the join can never match.
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
    const session = (await owner!.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      [me.id])).rows[0].id;
    await owner!.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '12 hours')`, [me.id, session]);
    try {
      // A QUEUE NEEDS MORE THAN ONE ROW TO BE A QUEUE. With a single pending listing, its
      // ordering, its status filter and its exclusions are all unmeasurable — three mutants
      // survived until these existed. So: a second pending one that is NEWER, one already
      // approved, and one withdrawn.
      // The second states what an approval vouches for beside its photographs, so the queue's serving it is measured.
      const second = (await post(app, {
        title: 'حديد تسليح مقاس ١٢', categoryKey: 'cement', offerType: 'sale', uploadIds: [await uploaded(app)],
        condition: 'isNew', quantity: 40, price: 30, priceUnit: 'perUnit',
      })).json().id;
      const approvedOne = (await post(app, {
        title: 'رمل أبيض مغسول', categoryKey: 'cement', offerType: 'sale', uploadIds: [await uploaded(app)],
      })).json().id;
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [approvedOne]);
      const withdrawn = (await post(app, {
        title: 'بلوك خرساني مفرغ', categoryKey: 'cement', offerType: 'sale', uploadIds: [await uploaded(app)],
      })).json().id;
      await app.inject({ method: 'DELETE', url: `/api/v1/listings/${withdrawn}`, headers: me.headers });
      // `id` is the oldest pending one because it was made first, and nothing has touched it
      // since. NOT aged with an UPDATE: `listings_touch` sets `updated_at` to now() on every
      // update, so an attempt to backdate it makes the row the NEWEST — which is how this
      // assertion first failed, pointing at the code rather than at the fixture.

      const queue = await app.inject({ method: 'GET', url: '/api/v1/admin/listings', headers: me.headers });
      assert.equal(queue.statusCode, 200);
      const items = queue.json().items as { id: string; status: string; sellerName: string; photos: string[] }[];
      const mine = items.find((i) => i.id === id)!;
      assert.equal(mine.status, 'pending');
      // The queue carries what a moderator needs to judge without another request.
      assert.equal(mine.sellerName, 'بائع');
      assert.equal(mine.photos.length, 1);
      // And what an approval vouches for beside the photographs (W-12d): each key served, stated or null — the
      // second listing's as it stated them.
      for (const k of ['priceUnit', 'quantity', 'unitKey', 'unitRaw', 'condition']) assert.ok(k in mine, `the queue serves ${k}`);
      const stated = (items as unknown as Record<string, unknown>[]).find((i) => i.id === second)!;
      assert.deepEqual([stated.condition, stated.quantity, stated.priceUnit], ['isNew', 40, 'perUnit']);
      // PENDING ONLY, by default: an approved listing is not waiting for anybody.
      assert.ok(items.every((i) => i.status === 'pending'), 'the queue carries rows nobody is waiting on');
      assert.ok(!items.some((i) => i.id === approvedOne), 'an approved listing is in the pending queue');
      // A WITHDRAWN one is in no queue at all, whatever its status was.
      assert.ok(!items.some((i) => i.id === withdrawn), 'a withdrawn listing is still in the queue');
      // OLDEST FIRST — a queue somebody works through, not a board. Newest-first would leave
      // the first advert anybody posted at the bottom for ever.
      const order = items.map((i) => i.id);
      assert.ok(order.indexOf(id) < order.indexOf(second),
        'the queue is newest-first, so the longest-waiting listing is last');
      // PENDING ONLY in this order (0327): oldest first and unpaged. A decision's status is no tab; the history's tabs
      // («المنشورة», «المرفوضة», «الكل», G5) are admin-history.db.test.ts's.
      for (const s of ['approved', 'pending,approved'])
        assert.equal((await app.inject({ method: 'GET', url: `/api/v1/admin/listings?status=${s}`, headers: me.headers })).statusCode,
          400, `the queue accepted the status ${s}, not a tab`);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/listings?status=pending', headers: me.headers })).statusCode,
        200, 'pending, asked by name, is refused');

      // THE DECISION, and the seller is told in the same transaction.
      const decided = await app.inject({ method: 'POST', url: `/api/v1/admin/listings/${id}/decision`, payload: { status: 'rejected', note: 'الصور غير واضحة' }, headers: me.headers });
      assert.deepEqual([decided.statusCode, decided.json()], [200, { status: 'rejected' }]);
      const row = (await owner!.query('SELECT status, review_note FROM listings WHERE id = $1', [id])).rows[0];
      assert.deepEqual([row.status, row.review_note], ['rejected', 'الصور غير واضحة']);
      // A moderator deciding on their OWN listing is told too, like any seller (0420; the owner, 12 Nov 2026: «send
      // notifation») — which is this case, since the seller and the moderator are the same account here. A notice never
      // names its receiver as its actor, so it has none.
      assert.deepEqual(
        (await owner!.query("SELECT title, actor_id FROM notifications WHERE account_id = $1 AND type = 'moderation'", [me.id])).rows,
        [{ title: 'لم يتم نشر عرضك', actor_id: null }], 'a moderator was not told about their own decision, or was named its actor');

      // 0244 — A WITHDRAWN LISTING IS 404 AT THE DOOR, not a decision on a row nobody can
      // see. Before it, the moderator got 200 and the seller was told their withdrawn advert
      // had been published (a0, measured through these same routes).
      const gone = await app.inject({ method: 'POST', url: `/api/v1/admin/listings/${withdrawn}/decision`, payload: { status: 'approved' }, headers: me.headers });
      assert.equal(gone.statusCode, 404, 'a withdrawn listing was decided on');
      const goneRow = (await owner!.query('SELECT status, deleted_at FROM listings WHERE id = $1', [withdrawn])).rows[0];
      assert.equal(goneRow.status, 'pending', 'the withdrawn row moved to a state nobody can reach');
      assert.ok(goneRow.deleted_at);

      // A listing that does not exist is a 404, not a decision reported for nothing.
      assert.equal((await app.inject({ method: 'POST', url: '/api/v1/admin/listings/01890a5d-ac96-774b-bcce-b30209a00999/decision', payload: { status: 'approved' }, headers: me.headers })).statusCode, 404);
      // `pending` is not a decision a moderator may make: it is where an edit puts a listing.
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/admin/listings/${id}/decision`, payload: { status: 'pending' }, headers: me.headers })).statusCode, 400);
      // And a run window under a day is refused by the schema before the door sees it.
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/admin/listings/${id}/decision`, payload: { status: 'approved', runDays: 0 }, headers: me.headers })).statusCode, 400);
      // A status no listing has is refused as well.
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/listings?status=withdrawn', headers: me.headers })).statusCode, 400);

      // REVOKING THE ELEVATION takes effect on the very next request: nothing is cached, and
      // the token is unchanged.
      await owner!.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1', [me.id]);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/listings', headers: me.headers })).statusCode, 403);
    } finally {
      await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [me.id]);
      await owner!.query('DELETE FROM moderators WHERE account_id = $1', [me.id]);
    }
    await app.close();
  });

  test('signed out, none of it is reachable', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const anon = await app.inject({ method: 'POST', url: '/api/v1/listings', payload: { title: 'أسمنت مقاوم', categoryKey: 'cement', offerType: 'sale', uploadIds: [] }, headers: APP });
    assert.equal(anon.statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me/listings', headers: APP })).statusCode, 401);
    const someId = '01890a5d-ac96-774b-bcce-b30209a00001';
    assert.equal((await app.inject({ method: 'PUT', url: `/api/v1/listings/${someId}`, payload: { title: 'أسمنت مقاوم', categoryKey: 'cement', offerType: 'sale', uploadIds: [] }, headers: APP })).statusCode, 401);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/listings/${someId}/availability`, payload: { isActive: false }, headers: APP })).statusCode, 401);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/listings/${someId}`, headers: APP })).statusCode, 401);
    // The admin routes answer 401 to a stranger, not 403: not signed in is the earlier gate.
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/listings', headers: APP })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: `/api/v1/admin/listings/${someId}/decision`, payload: { status: 'approved' }, headers: APP })).statusCode, 401);
    await app.close();
  });
});

describe('the seller\'s own listing, whole — and a queue one seller cannot paper (H4a)', () => {
  type Server = ReturnType<typeof buildServer>;
  const mine = (app: Server, id: string) => app.inject({ method: 'GET', url: `/api/v1/me/listings/${id}`, headers: me.headers });
  // What H5 takes, by name — the read must answer every one of them in the same words.
  const DRAFT_KEYS = ['title', 'description', 'categoryKey', 'offerType', 'contactPhone', 'condition', 'brand', 'model',
    'quantity', 'minOrder', 'unitKey', 'unitRaw', 'price', 'priceUnit', 'priceNegotiable', 'priceText', 'vatIncluded',
    'cityId', 'districtId', 'locationUrl', 'deliveryScope', 'specs'] as const;
  const asDraft = (d: Record<string, unknown>) => ({
    ...Object.fromEntries(DRAFT_KEYS.map((k) => [k, d[k]])),
    uploadIds: (d.photos as { uploadId: string }[]).map((p) => p.uploadId),
  });

  test('every field the draft takes comes back in the draft\'s own words, each photograph with its upload — and sent back as it is, it saves unchanged', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const a = await uploaded(app); const b = await uploaded(app);
      const draft = {
        title: 'أسمنت أبيض للتشطيبات', description: 'عشرون كيسًا', categoryKey: 'cement', offerType: 'sale',
        price: 18, quantity: 20, cityId: city, contactPhone: '+966552170079', brand: 'الجزيرة',
        priceNegotiable: true, vatIncluded: true, priceText: 'للكيس', uploadIds: [a, b],
        specs: { brandOrigin: 'سعودي' },
      };
      const made = await post(app, draft);
      assert.equal(made.statusCode, 200, made.body);
      const { id } = made.json();
      const got = await mine(app, id);
      assert.equal(got.statusCode, 200, got.body);
      const d = got.json();
      for (const k of ['title', 'description', 'categoryKey', 'offerType', 'price', 'quantity', 'cityId', 'contactPhone',
        'brand', 'priceNegotiable', 'vatIncluded', 'priceText'] as const) {
        assert.deepEqual(d[k], draft[k], k);
      }
      assert.deepEqual([d.status, d.offerGroup], ['pending', 'sale']);
      // The specs as STORED — after the read side's own filter — not as sent.
      assert.deepEqual(d.specs, (await owner!.query('SELECT specs FROM listings WHERE id = $1', [id])).rows[0].specs);
      assert.deepEqual(d.photos.map((p: { uploadId: string }) => p.uploadId), [a, b], 'the photographs, in order, each with its upload');
      for (const p of d.photos) assert.match(p.url, /^https:\/\/files\.mokawlon\.com\/public\/images\//);
      for (const k of DRAFT_KEYS) assert.ok(k in d, `the read does not answer ${k}, which the edit takes`);
      // THE ROUND TRIP: what the read answers is a draft H5 accepts as it stands, and saving it
      // changes nothing the seller controls.
      const back = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: asDraft(d), headers: me.headers });
      assert.equal(back.statusCode, 200, back.body);
      const again = (await mine(app, id)).json();
      assert.deepEqual(asDraft(again), asDraft(d));
    } finally { await app.close(); }
  });

  test('somebody else\'s listing is 404 — approved, which the app role CAN read, or waiting — and so is one withdrawn; a migrated photograph has no upload', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query("DELETE FROM accounts WHERE phone = '+966552170080'");
      const stranger = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552170080', 'غريب', true) RETURNING id`)).rows[0].id;
      const listed = async (who: string, approved: boolean, photo = 'https://files.mokawlon.com/public/images/old.webp') => {
        await owner!.query('BEGIN');
        const lid = (await owner!.query(
          `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
           VALUES ($1, $2, 'أسمنت للبيع هنا', 'cement', 'sale', 'sale', 30) RETURNING id`,
          [who, `h4a-${process.pid}-${Math.random().toString(36).slice(2, 8)}`])).rows[0].id as string;
        await owner!.query('INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)', [lid, photo]);
        await owner!.query('COMMIT');
        if (approved) await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [lid]);
        return lid;
      };
      // THE WHERE IS THE ONLY LAYER for an approved one: `listings_board` lets the app role read it.
      const theirsApproved = await listed(stranger, true);
      const theirsWaiting = await listed(stranger, false);
      assert.equal((await pool!.query(
        "SELECT count(*)::int AS n FROM listings WHERE id = $1", [theirsApproved])).rows[0].n, 1,
        'the control: the app role can read the stranger\'s approved row, so only the query stands in the way');
      for (const lid of [theirsApproved, theirsWaiting]) {
        const r = await mine(app, lid);
        assert.deepEqual([r.statusCode, r.json()], [404, { error: { code: 'not_found' } }], `a stranger's listing was served (${lid})`);
        assert.ok(!r.body.includes('+966'), 'a number reached the answer');
      }
      // MY migrated listing: its photograph is an address with no upload behind it.
      const old = await listed(me.id, false);
      assert.deepEqual((await mine(app, old)).json().photos,
        [{ uploadId: null, url: 'https://files.mokawlon.com/public/images/old.webp' }]);
      // Withdrawn: off for good, and not an edit form either.
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/listings/${old}`, headers: me.headers })).statusCode, 204);
      assert.equal((await mine(app, old)).statusCode, 404);
    } finally { await app.close(); }
  });

  test('the eleventh listing waiting is refused by name; one decided frees a place; an edit is never counted', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // From an empty queue of my own: the earlier tests left listings waiting.
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      const wanted = (n: number) => ({ title: `مطلوب أسمنت رقم ${n}`, categoryKey: 'cement', offerType: 'wantedBuy', uploadIds: [] });
      const ids: string[] = [];
      for (let n = 1; n <= MAX_PENDING; n++) {
        const r = await post(app, wanted(n));
        assert.equal(r.statusCode, 200, `the ${n}th was refused: ${r.body}`);
        ids.push(r.json().id);
      }
      const eleventh = await post(app, wanted(11));
      assert.deepEqual([eleventh.statusCode, eleventh.json()], [409, { error: { code: 'conflict', reason: 'too_many_pending' } }]);
      assert.equal((await owner!.query("SELECT count(*)::int AS n FROM listings WHERE owner_id = $1", [me.id])).rows[0].n, MAX_PENDING,
        'a refused create left a row behind');
      // A WITHDRAWN one frees its place: off for good is not waiting.
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/listings/${ids[MAX_PENDING - 1]}`, headers: me.headers })).statusCode, 204);
      assert.equal((await post(app, wanted(11))).statusCode, 200, 'a withdrawn listing still counted as waiting');
      assert.equal((await post(app, wanted(12))).statusCode, 409, 'ten waiting again, and the next was taken');
      // So does a decision.
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [ids[0]]);
      assert.equal((await post(app, wanted(12))).statusCode, 200, 'a decided listing still counted as waiting');
      // Ten waiting again — and editing the approved one sends it back to wait as the eleventh,
      // which is allowed: an edit puts back a listing the seller already had.
      const detail = (await mine(app, ids[0])).json();
      const edited = await app.inject({ method: 'PUT', url: `/api/v1/listings/${ids[0]}`,
        payload: { ...asDraft(detail), title: 'مطلوب أسمنت مقاوم' }, headers: me.headers });
      assert.equal(edited.statusCode, 200, edited.body);
      assert.equal(edited.json().status, 'pending');
      assert.equal((await owner!.query(
        "SELECT count(*)::int AS n FROM listings WHERE owner_id = $1 AND status = 'pending' AND deleted_at IS NULL", [me.id])).rows[0].n,
        MAX_PENDING + 1);
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  test('the cap examines the seller\'s waiting rows and nothing else — measured as the app role, on a table big enough to have a choice (H4a-1, 0297)', async (t) => {
    if (needDb(t)) return;
    // H4a said "one probe, ten rows at most" and mokawlon-c8 measured it false: a LIMIT bounds the
    // rows RETURNED, and with no index of (owner, pending, live) the probe walked the seller's whole
    // catalogue — 300 rows removed by filter to answer zero — on every create. 0297 is that index.
    //
    // TWO THINGS THIS HAS TO GET RIGHT TO MEASURE ANYTHING. (1) THE ROLE: the audit's plans were the
    // OWNER's, and the owner is not under row security; the app role's rewritten query carries the
    // policy's OR, and an index the owner's plan uses can be one the app role's cannot. So the
    // EXPLAIN runs through `withActor`, as the create does. (2) THE TABLE: the first measurement was
    // taken on a table that held only the seller's 300 rows, and the planner rightly chose a
    // sequential scan for every role — a plan chosen over a table that small tells you nothing. So
    // a second seller with three thousand rows, a third of them waiting, makes the global queue
    // real and gives the planner a choice; the positive control below asserts that shape before
    // any plan is read.
    const BIG = '+966552170080';  // declared in backend/etl/fixtures/known-numbers.txt
    await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [BIG]);
    const big = (await owner!.query(
      "INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع كبير للقياس', true) RETURNING id", [BIG])).rows[0].id as string;
    const seed = async (who: string, n: number, tag: string) => {
      await owner!.query("SELECT set_config('app.account_id', $1, false)", [who]);
      await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group)
         SELECT $1, $2 || g, 'مطلوب أسمنت للقياس', 'cement', 'wantedBuy', 'wanted' FROM generate_series(1, $3::int) g`,
        [who, `cap-${tag}-${process.pid}-`, n]);
      await owner!.query("SELECT set_config('app.account_id', '', false)");
    };
    try {
      await seed(me.id, 300, 'me');
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE owner_id = $1", [me.id]);
      await seed(big, 3000, 'big');
      await owner!.query(
        "UPDATE listings SET status = 'approved', reviewed_at = now() WHERE owner_id = $1 AND id IN (SELECT id FROM listings WHERE owner_id = $1 ORDER BY slug LIMIT 1900)", [big]);
      await owner!.query('VACUUM ANALYZE listings');
      // POSITIVE CONTROL: the shape the plans below are only meaningful over.
      const shape = (await owner!.query(
        `SELECT (SELECT count(*)::int FROM listings) AS total,
                (SELECT count(*)::int FROM listings WHERE owner_id = $1 AND status = 'approved') AS mine_approved,
                (SELECT count(*)::int FROM listings WHERE owner_id = $1 AND status = 'pending') AS mine_pending,
                (SELECT count(*)::int FROM listings WHERE owner_id = $2 AND status = 'pending') AS big_pending`, [me.id, big])).rows[0];
      assert.ok(shape.total >= 3300 && shape.mine_approved === 300 && shape.mine_pending === 0 && shape.big_pending >= 1000,
        `the fixture is not the shape the measurement needs: ${JSON.stringify(shape)}`);

      const session = (await owner!.query(
        'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [me.id])).rows[0].id as string;
      const asMe = { role: 'user' as const, accountId: me.id, sessionId: session };
      const probe = () => withActor(pool!, asMe, async (tx) => {
        // THE INDEX IS THERE AND THE ROLE CAN SEE IT — else a "good" plan is the planner ignoring
        // an index it cannot use, which is the failure this test exists to notice.
        const idx = (await tx.query("SELECT indexdef FROM pg_indexes WHERE indexname = 'listings_owner_pending'")).rows;
        assert.equal(idx.length, 1, 'listings_owner_pending is not in the catalogue as the app role sees it');
        assert.match(String(idx[0].indexdef), /\(owner_id\) WHERE \(\(status = 'pending'::moderation_status\) AND \(deleted_at IS NULL\)\)/);
        const { rows } = await tx.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${PENDING_CAP_SQL}`, [MAX_PENDING]);
        const nodes: Array<Record<string, unknown>> = [];
        (function walk(x: Record<string, unknown>) { nodes.push(x); ((x.Plans as Array<Record<string, unknown>>) ?? []).forEach(walk); })(
          (rows[0]['QUERY PLAN'] as Array<{ Plan: Record<string, unknown> }>)[0].Plan);
        const scan = nodes.find((n) => n['Relation Name'] === 'listings');
        assert.ok(scan, 'no scan of listings in the plan');
        return scan;
      });

      // NONE WAITING: the answer is zero and it costs zero rows — not the catalogue.
      let scan = await probe();
      assert.equal(scan['Index Name'], 'listings_owner_pending',
        `the app role's probe read listings by ${scan['Node Type']} on ${scan['Index Name'] ?? 'no index'}, not the index of its waiting rows`);
      assert.equal(scan['Actual Rows'], 0);
      assert.equal(scan['Rows Removed by Filter'] ?? 0, 0,
        'the probe examined rows that were not waiting — the seller\'s catalogue, which is what the index was for');

      // TWELVE WAITING: ten examined, because now the LIMIT bounds what is examined too.
      await owner!.query(
        "UPDATE listings SET status = 'pending', reviewed_at = NULL WHERE id IN (SELECT id FROM listings WHERE owner_id = $1 ORDER BY slug LIMIT 12)", [me.id]);
      await owner!.query('VACUUM ANALYZE listings');
      scan = await probe();
      assert.equal(scan['Index Name'], 'listings_owner_pending');
      assert.equal(scan['Actual Rows'], MAX_PENDING, 'twelve waiting and the probe examined more than the ten it needs');
      assert.equal(scan['Rows Removed by Filter'] ?? 0, 0);
    } finally {
      await owner!.query("SELECT set_config('app.account_id', '', false)");
      await owner!.query('DELETE FROM listings WHERE owner_id = ANY($1)', [[me.id, big]]);
      await owner!.query('DELETE FROM accounts WHERE id = $1', [big]);
      await owner!.query('DELETE FROM rate_limits WHERE key = $1', [big]);
    }
  });
});

/** A region's own entry that has districts, with one of them: «الرياض» and its 112 are the first in the seeds. */
async function regionEntryWithADistrict(): Promise<{ id: number; region: number; district: number }> {
  const { rows: [r] } = await owner!.query(
    `SELECT c.id, c.region_id, (SELECT d.id FROM districts d WHERE d.city_id = c.id ORDER BY d.id LIMIT 1) AS district
       FROM cities c WHERE c.is_region AND EXISTS (SELECT 1 FROM districts d WHERE d.city_id = c.id) ORDER BY c.id LIMIT 1`);
  assert.ok(r?.district, 'the seeds hold no region entry with districts, so this measures nothing'); // CONTROL
  return { id: Number(r.id), region: Number(r.region_id), district: Number(r.district) };
}

describe("a region's own entry is a city (the owner, 22 October 2026)", () => {
  // Both apps' pickers offer each region's entry as its seat city, the old data holds it, and districts hang
  // off it (254 of 612). Every write refused it until 0334; now it is a place like any other city.
  test('posted in one, with one of its districts, the place is that entry, its region and the district', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const seat = await regionEntryWithADistrict();
    const made = await post(app, { title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [await uploaded(app)], cityId: seat.id, districtId: seat.district });
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    const row = (await owner!.query('SELECT city_id, region_id, district_id FROM listings WHERE id = $1', [made.json().id])).rows[0];
    assert.deepEqual([Number(row.city_id), Number(row.region_id), Number(row.district_id)], [seat.id, seat.region, seat.district]);
    await app.close();
  });

  test('and an edit may move a listing into one: the edit checks its place on its own, so it is held on its own', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const seat = await regionEntryWithADistrict();
    const { id } = (await post(app, {
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [await uploaded(app)], cityId: city,
    })).json();
    const edited = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: {
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', uploadIds: [await uploaded(app)],
      cityId: seat.id, districtId: seat.district,
    }, headers: me.headers });
    assert.equal(edited.statusCode, 200, JSON.stringify(edited.json()));
    const row = (await owner!.query('SELECT city_id, region_id, district_id FROM listings WHERE id = $1', [id])).rows[0];
    assert.deepEqual([Number(row.city_id), Number(row.region_id), Number(row.district_id)], [seat.id, seat.region, seat.district]);
    await app.close();
  });
});

// pathwalk F42 (the owner, 25 Nov 2026: «30-fix it» — per hour, day, week or month only when the listing is for rent). The goods form
// stopped offering a time unit on an item for sale; the door refuses one too, so a client that is not the form, or an old build, cannot
// file «٤٥ ريال / ساعة» on a bag of cement. THE NINE OFFER TYPES are written out below, not read from `takesTimedPrice`.
describe('a price per hour, day, week or month is a hire\'s (pathwalk F42)', () => {
  /** The offers, with the group the catalogue gives each, and whether its price may count time. */
  const OFFERS: [offer: string, group: string, timed: boolean][] = [
    ['sale', 'sale', false], ['clearance', 'sale', false], ['exchange', 'sale', false],
    ['dailyRent', 'rent', true], ['weeklyRent', 'rent', true], ['monthlyRent', 'rent', true], ['withOperator', 'rent', true],
    ['wantedBuy', 'wanted', false], ['wantedRent', 'wanted', true],
  ];
  const TIMED = ['perHour', 'perDay', 'perWeek', 'perMonth'];
  const PLAIN = ['total', 'perUnit'];

  /** A category that takes [offer], from the catalogue's own table. */
  async function categoryFor(offer: string): Promise<string> {
    const { rows: [r] } = await owner!.query('SELECT type_key FROM listing_type_offers WHERE offer_key = $1 ORDER BY type_key LIMIT 1', [offer]);
    assert.ok(r, `no category takes ${offer}`);
    return String(r.type_key);
  }
  // A photograph is a real upload only where the draft is meant to SAVE: a refusal answers before the photographs are read, and the
  // sign door meters an account, so a grid of refusals does not buy an upload each (`refused`: any well-formed id will do).
  const GHOST = '01a0c1d2-0000-7000-8000-00000000f00d';
  const draftOf = async (app: ReturnType<typeof buildServer>, offer: string, extra: object = {}, refused = false) => ({
    title: 'عرض لاختبار وحدة السعر', categoryKey: await categoryFor(offer), offerType: offer, price: 450,
    uploadIds: offer.startsWith('wanted') ? [] : [refused ? GHOST : await uploaded(app)], ...extra,
  });
  const edit = (app: ReturnType<typeof buildServer>, id: string, payload: object) =>
    app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload, headers: me.headers });
  const refusal = (r: { statusCode: number; json(): { error: { reason?: string; field?: string } } }) =>
    [r.statusCode, r.json().error.reason, r.json().error.field];

  test('THE NINE OFFERS are the catalogue\'s nine, with the groups this table says (a tenth is a new row here)', async (t) => {
    if (needDb(t)) return;
    const { rows } = await owner!.query('SELECT key, group_key FROM listing_offer_types ORDER BY key');
    assert.deepEqual(rows.map((r) => [r.key, r.group_key]), [...OFFERS].map(([o, g]) => [o, g]).sort((a, b) => a[0].localeCompare(b[0])));
  });

  test('A CREATE: every offer takes the plain units; a time unit only a rent and a wish to rent — every other answers 409 by name, and leaves no row', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      for (const [offer, , timedOffer] of OFFERS) {
        for (const unit of [...PLAIN, ...TIMED, null]) {
          const isTimedUnit = unit !== null && TIMED.includes(unit);
          const refused = isTimedUnit && !timedOffer;
          const r = await post(app, await draftOf(app, offer, { priceUnit: unit }, refused));
          if (refused) {
            assert.deepEqual(refusal(r), [409, 'price_unit_not_for_offer', 'priceUnit'], `${offer} + ${unit}: ${r.statusCode} ${r.body}`);
          } else {
            assert.equal(r.statusCode, 200, `${offer} + ${unit} was refused: ${r.body}`);
            // Row by row: the cap of ten waiting is a different test's, and a hire's grid is bigger than ten.
            await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
          }
        }
      }
      assert.equal((await owner!.query('SELECT count(*)::int AS n FROM listings WHERE owner_id = $1', [me.id])).rows[0].n, 0,
        'a refused create left a row behind');
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  test('AN EDIT: a sale cannot be given a time unit, nor a hire moved to a sale carrying its «لكل يوم»; an unchanged one a migrated sale already holds is left alone', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      // A sale priced per unit, and a daily hire priced per day.
      const sale = (await post(app, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).json().id as string;
      const hire = (await post(app, await draftOf(app, 'dailyRent', { priceUnit: 'perDay' }))).json().id as string;
      // (a) Giving the sale a time unit is refused, whichever one, and the row is as it was.
      for (const unit of TIMED) {
        const r = await edit(app, sale, await draftOf(app, 'sale', { priceUnit: unit }, true));
        assert.deepEqual(refusal(r), [409, 'price_unit_not_for_offer', 'priceUnit'], `${unit}: ${r.statusCode} ${r.body}`);
      }
      assert.equal((await owner!.query('SELECT price_unit::text AS u FROM listings WHERE id = $1', [sale])).rows[0].u, 'perUnit');
      // (b) A hire moved to a sale WITH its period is a new combination: refused. Without it, saved.
      const moved = await edit(app, hire, await draftOf(app, 'sale', { priceUnit: 'perDay' }, true));
      assert.deepEqual(refusal(moved), [409, 'price_unit_not_for_offer', 'priceUnit'], `${moved.statusCode} ${moved.body}`);
      assert.equal((await owner!.query('SELECT offer_type FROM listings WHERE id = $1', [hire])).rows[0].offer_type, 'dailyRent');
      assert.equal((await edit(app, hire, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).statusCode, 200);
      // (c) A hire stays a hire: any period, any plain unit.
      const stillHire = (await post(app, await draftOf(app, 'monthlyRent', { priceUnit: 'perMonth' }))).json().id as string;
      for (const unit of [...TIMED, ...PLAIN]) {
        const r = await edit(app, stillHire, await draftOf(app, 'weeklyRent', { priceUnit: unit }));
        assert.equal(r.statusCode, 200, `${unit}: ${r.body}`);
      }

      // (d) THE MIGRATED SALE that read «يومي» out of its free text (backend/tools/migrate_goods.mjs's guessPriceUnit): written as the
      // loader writes it, a sale holding «perDay». An edit that leaves the unit alone saves; any other time unit is refused; a plain one saves.
      const legacy = (await post(app, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).json().id as string;
      await owner!.query("UPDATE listings SET price_unit = 'perDay' WHERE id = $1", [legacy]);
      const kept = await edit(app, legacy, await draftOf(app, 'sale', { priceUnit: 'perDay', title: 'عنوان معدل للعرض القديم' }));
      assert.equal(kept.statusCode, 200, `an unchanged unit on a row that already holds it was refused: ${kept.body}`);
      const other = await edit(app, legacy, await draftOf(app, 'sale', { priceUnit: 'perHour' }, true));
      assert.deepEqual(refusal(other), [409, 'price_unit_not_for_offer', 'priceUnit'], `another time unit: ${other.statusCode} ${other.body}`);
      // …and the exemption is the PAIRING's, not the unit's (the review of pwK, N1): the row moved to another offer — «تصفية», another sale,
      // or «مطلوب للشراء», which takes no time unit either — and still carrying «perDay» is a new pairing and is refused. Same unit, same offer,
      // saves; and so does the move once the unit goes (perUnit, below). The row is as it was after each refusal.
      for (const other of ['clearance', 'exchange', 'wantedBuy']) {
        const r = await edit(app, legacy, await draftOf(app, other, { priceUnit: 'perDay' }, true));
        assert.deepEqual(refusal(r), [409, 'price_unit_not_for_offer', 'priceUnit'], `sale + perDay moved to ${other}: ${r.statusCode} ${r.body}`);
      }
      assert.deepEqual((await owner!.query('SELECT offer_type, price_unit::text AS u FROM listings WHERE id = $1', [legacy])).rows[0], { offer_type: 'sale', u: 'perDay' });
      assert.equal((await edit(app, legacy, await draftOf(app, 'sale', { priceUnit: 'perDay' }))).statusCode, 200, 'the same offer and the same unit is still saved');
      const fresh = (await post(app, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).json().id as string;
      assert.deepEqual(refusal(await edit(app, fresh, await draftOf(app, 'sale', { priceUnit: 'perDay' }, true))), [409, 'price_unit_not_for_offer', 'priceUnit'],
        'the legacy row\'s exemption leaked to another row');
      assert.equal((await edit(app, legacy, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).statusCode, 200);
      // Once moved off it, the time unit is not kept: putting it back is refused like any new one.
      assert.deepEqual(refusal(await edit(app, legacy, await draftOf(app, 'sale', { priceUnit: 'perDay' }, true))), [409, 'price_unit_not_for_offer', 'priceUnit']);
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  // The review of pwK, B1: «عروضي في السوق» (H9, /me/listings) carried NO unit at all, so a seller's own card read «2,990 ريال» for «2,990 ريال / طن»,
  // where the board, the page and the chat said the unit. The card carries what it is priced per and what the item is counted in.
  test('THE SELLER\'S OWN CARD (H9) carries what the price is per and the unit — the catalogue\'s, or the seller\'s own words — and null where none was said', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      const { rows: [u] } = await owner!.query('SELECT unit_key FROM listing_type_units WHERE type_key = $1 ORDER BY ordinal LIMIT 1', [await categoryFor('sale')]);
      const unit = String(u.unit_key);
      const sold = (await post(app, await draftOf(app, 'sale', { price: 2990, priceUnit: 'perUnit', unitKey: unit, quantity: 500 }))).json().id as string;
      const words = (await post(app, await draftOf(app, 'dailyRent', { price: 450, priceUnit: 'perDay', unitRaw: 'رول' }))).json().id as string;
      const bare = (await post(app, await draftOf(app, 'sale', { price: null }))).json().id as string;
      const cards = (await app.inject({ method: 'GET', url: '/api/v1/me/listings', headers: me.headers })).json().items as Record<string, unknown>[];
      const of = (id: string) => cards.find((c) => c.id === id)!;
      const unitsOf = (id: string) => [of(id).price, of(id).priceUnit, of(id).unitKey, of(id).unitRaw];
      assert.deepEqual(unitsOf(sold), [2990, 'perUnit', unit, null]);
      assert.deepEqual(unitsOf(words), [450, 'perDay', null, 'رول']);
      assert.deepEqual(unitsOf(bare), [null, null, null, null], 'a listing that names no price names no unit');
      // THE WIRE SHAPE, written out: the app's «عروضي في السوق» test (mobile-app/test/goods_prices_test.dart, `_mineItem`) feeds the real reader
      // exactly these keys, so a key added here without it there is red, and the app is never tested against a card the API does not send.
      assert.deepEqual(Object.keys(of(sold)).sort(), [
        'categoryKey', 'coverImage', 'dealStatus', 'expiresAt', 'id', 'isActive', 'offerGroup', 'offerType', 'ownerVisible', 'photos', 'postedAt',
        'price', 'priceText', 'priceUnit', 'reviewNote', 'slug', 'status', 'takenDown', 'title', 'unitKey', 'unitRaw', 'views']);
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  test('A LISTING THAT IS NOT THE CALLER\'S answers 404 as it always did, with a time unit or without — the refusal does not speak for it', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const STRANGER = '+966552170080'; // declared in backend/etl/fixtures/known-numbers.txt
    try {
      await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
      const stranger = (await owner!.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id", [STRANGER])).rows[0].id;
      await owner!.query('BEGIN');
      const theirs = (await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, price_unit)
         VALUES ($1, $2, 'أسمنت الغريب', 'cement', 'sale', 'sale', 30, 'perDay') RETURNING id`, [stranger, `غريب-${Date.now()}`])).rows[0].id as string;
      await owner!.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/theirs.webp')", [theirs]);
      await owner!.query('COMMIT');
      for (const id of [theirs, '01a0c1d2-0000-7000-8000-00000000dead']) {
        for (const unit of ['perDay', 'perUnit']) {
          const r = await edit(app, id, await draftOf(app, 'sale', { priceUnit: unit }, true));
          assert.equal(r.statusCode, 404, `${id} + ${unit}: ${r.statusCode} ${r.body}`);
        }
      }
    } finally {
      await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
      await app.close();
    }
  });
});
