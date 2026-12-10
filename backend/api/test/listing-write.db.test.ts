// منصة مقاولون — H4 and H9 over HTTP, against the database (batch 20).
//
// The listing and its photographs go in one transaction, so a route that answered 200 and
// then failed the deferred photo floor at COMMIT would be a listing the seller believes in
// and nobody has. Every test here drives the real routes.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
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
/** A sale and a wish to buy are counted (goods B12a, 0574): cement by the sack, ten of them. Written out by hand, never read from the catalogue. */
const SACKS = { unitKey: 'كيس', quantity: 10 };
/** The sign door allows an account a hundred pictures a day (`upload_sign`); a describe that buys many starts with an empty meter. */
const freshUploadMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope = 'uploads' AND key = $1", [String(me.id)]);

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
      const base = { title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [pic] };
      // `perUnit`, not `perMonth`: base is a SALE, and a time unit on a sale is refused by name (F42, below). The word still
      // passes the schema — 409 with the offer's reason, never a 400 — which is the pin this test is for. And priced: a sale's
      // «per its unit» is its price's (0574), so `perUnit` with no price is refused too.
      const ok = await post(app, { ...base, condition: 'isNew', price: 22, priceUnit: 'perUnit', deliveryScope: 'kingdom' });
      assert.ok(ok.statusCode < 300, `the enum's own words were refused: ${ok.statusCode} ${ok.body}`);
      const timed = await post(app, { ...base, priceUnit: 'perMonth' });
      assert.deepEqual([timed.statusCode, timed.json().error.reason], [409, 'price_unit_not_for_offer'],
        `a time unit's word is the enum's, so the schema takes it; the sale refuses it by name: ${timed.statusCode} ${timed.body}`);
      for (const bad of [{ condition: 'good' }, { condition: 'new' }, { priceUnit: 'perSquareMetre' }, { deliveryScope: 'planet' }]) {
        const r = await post(app, { ...base, ...bad });
        assert.equal(r.statusCode, 400, `${JSON.stringify(bad)} answered ${r.statusCode}: ${r.body}`);
      }
      // The unit (53a fix, c8): the one vocabulary that is a TABLE, composite with the category.
      // Five arms — a unit cement sells in, a real unit cement does not sell in, a unit that is
      // nobody's, the empty string (exempt from the key as NULL is not), and a unit cement was sold
      // in and is no longer (retired by the reference seed, goods B12a) — the last four 409
      // `unknown_unit` by name, where the foreign key answered 500 and a retired unit was saved.
      const { rows: [sold] } = await owner!.query("SELECT unit_key FROM listing_type_units WHERE type_key = 'cement' AND NOT retired ORDER BY ordinal LIMIT 1");
      const { rows: [other] } = await owner!.query("SELECT u.key FROM listing_units u WHERE NOT EXISTS (SELECT 1 FROM listing_type_units t WHERE t.type_key = 'cement' AND t.unit_key = u.key) ORDER BY u.key LIMIT 1");
      assert.ok(sold && other, 'the seed has a unit cement sells in and one it does not');
      // CONTROL: «وحدة» is a pair of cement's, retired, so its refusal below is the flag's and not a pair that never was.
      assert.deepEqual((await owner!.query("SELECT retired FROM listing_type_units WHERE type_key = 'cement' AND unit_key = 'وحدة'")).rows, [{ retired: true }]);
      const withUnit = await post(app, { ...base, uploadIds: [await uploaded(app)], unitKey: sold.unit_key });
      assert.ok(withUnit.statusCode < 300, `a unit cement sells in was refused: ${withUnit.body}`);
      for (const unit of [other.key, 'no-such-unit', '', 'وحدة']) {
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
      offerType: 'sale', price: 22.5, priceUnit: 'perUnit', unitKey: 'طن', quantity: 50, cityId: city, uploadIds: [a, b],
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
    const base = { title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [pic] };
    const before = Number((await owner!.query('SELECT count(*) FROM listings WHERE owner_id = $1', [me.id])).rows[0].count);

    // Cement is not rented — `listing_type_offers` says which offers each type is listed under, and until 0239 nothing
    // referenced it. A rent in its own mode (a period, nothing counted), so the refusal is the pair's and no other rule's.
    const wrong = await post(app, { title: base.title, categoryKey: 'cement', offerType: 'rent', priceUnit: 'perDay', uploadIds: [pic] });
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
    const base = { title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [pic] };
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
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [pic],
    })).json();
    // Approved, so the edit has an approval to lose.
    await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now(), review_note = 'تمام' WHERE id = $1", [id]);

    const fresh = await uploaded(app);
    const edited = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: {
      title: 'أسمنت مقاوم محدّث', description: 'وصف جديد', categoryKey: 'cement',
      offerType: 'sale', unitKey: 'طن', quantity: 5, price: 19, priceUnit: 'perUnit', uploadIds: [fresh],
    }, headers: me.headers });
    assert.equal(edited.statusCode, 200);
    // THE NEW STATUS, said out loud: a seller not told will think it is still on the board.
    assert.equal(edited.json().status, 'pending');
    const row = (await owner!.query(
      'SELECT title, offer_type, unit_key, status, review_note, price FROM listings WHERE id = $1', [id])).rows[0];
    assert.deepEqual([row.title, row.offer_type, row.unit_key, row.status], ['أسمنت مقاوم محدّث', 'sale', 'طن', 'pending']);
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
      title: 'أسمنت مقاوم محدّث', categoryKey: 'cement', offerType: 'rent', priceUnit: 'perDay', uploadIds: [fresh],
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
      title: 'عنوان لا يجب أن يبقى', categoryKey: 'cement', offerType: 'sale', ...SACKS,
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
      title: 'أسمنت مسروق', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [fresh],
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
    const words = { title: 'أسمنت بورتلاندي عادي', categoryKey: 'cement', offerType: 'sale', ...SACKS };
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
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [pic],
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
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [pic],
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
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [pic],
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
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [pic],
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
        condition: 'isNew', unitKey: 'كيس', quantity: 40, price: 30, priceUnit: 'perUnit',
      })).json().id;
      const approvedOne = (await post(app, {
        title: 'رمل أبيض مغسول', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [await uploaded(app)],
      })).json().id;
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [approvedOne]);
      const withdrawn = (await post(app, {
        title: 'بلوك خرساني مفرغ', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [await uploaded(app)],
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
      assert.deepEqual([stated.condition, stated.quantity, stated.unitKey, stated.priceUnit], ['isNew', 40, 'كيس', 'perUnit']);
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

  // THE SELLER'S «نفاذ» ON THE MODERATORS' QUEUE (the owner, 21 Nov 2026: every viewer sees every badge, the review queue too).
  // The same account column the property queue reads for its publisher (`checks.nafathVerified`), on the account row the queue
  // already joins. Two sellers who are NOT the moderator, one verified and one not, so a flag read off the wrong account (the
  // moderator's own, here unverified) and a flag that is always one answer are each wrong for one of the two rows.
  test('the queue says whether each seller verified with نفاذ, waiting or decided, as a flag and never a number; a session that is no moderator is refused', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    // Declared in backend/etl/fixtures/known-numbers.txt.
    const VERIFIED = '+966552170085', PLAIN = '+966552170080';
    const seller = async (phone: string, name: string, verified: boolean): Promise<string> => {
      const who = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary, nafath_verified_at) VALUES ($1, $2, true, CASE WHEN $3::boolean THEN now() END)
         RETURNING id`, [phone, name, verified])).rows[0].id as string;
      // Row and photograph in one transaction: the photo floor is deferred to COMMIT.
      await owner!.query('BEGIN');
      const lid = (await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
         VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 30) RETURNING id`,
        [who, `go2-${process.pid}-${Math.random().toString(36).slice(2, 8)}`, `أسمنت ${name}`])).rows[0].id as string;
      await owner!.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/go2.webp')", [lid]);
      await owner!.query('COMMIT');
      return lid;
    };
    type Seen = { id: string; sellerName: string; sellerNafathVerified: boolean };
    const seen = async (url: string, id: string): Promise<Seen> => {
      const res = await app.inject({ method: 'GET', url, headers: me.headers });
      assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
      const row = (res.json().items as Seen[]).find((i) => i.id === id);
      assert.ok(row, `${url} did not carry the row`);
      return row;
    };
    try {
      await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[VERIFIED, PLAIN]]);
      const yes = await seller(VERIFIED, 'بائع موثّق', true);
      const no = await seller(PLAIN, 'بائع غير موثّق', false);

      // A SIGNED-IN SESSION THAT IS NO MODERATOR reaches neither tab, so the flag is a moderator's to read.
      for (const url of ['/api/v1/admin/listings', '/api/v1/admin/listings?status=all']) {
        const refused = await app.inject({ method: 'GET', url, headers: me.headers });
        assert.deepEqual([refused.statusCode, refused.json().error.reason], [403, 'not_elevated'], url);
        assert.ok(!/nafath/i.test(refused.body), `a refusal carried the flag: ${refused.body}`);
      }

      await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
      const session = (await owner!.query(
        'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [me.id])).rows[0].id;
      await owner!.query(
        `INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')`, [me.id, session]);
      try {
        // WAITING (H10): each seller's own answer, strictly a boolean.
        const waiting = '/api/v1/admin/listings';
        const a = await seen(waiting, yes), b = await seen(waiting, no);
        assert.deepEqual([a.sellerName, a.sellerNafathVerified], ['بائع موثّق', true], 'the verified seller is not marked');
        assert.deepEqual([b.sellerName, b.sellerNafathVerified], ['بائع غير موثّق', false], 'the unverified seller is marked');
        // A MARK, NEVER A NUMBER OR A DATE: the only key naming نفاذ is the flag itself.
        assert.deepEqual(Object.keys(a).filter((k) => /nafath/i.test(k)), ['sellerNafathVerified']);

        // DECIDED (G5): the same row on «الكل» and on «المنشورة», so a moderator reads one card in every tab.
        await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = ANY($1::uuid[])", [[yes, no]]);
        for (const tab of ['all', 'published']) {
          const url = `/api/v1/admin/listings?status=${tab}&limit=50`;
          assert.equal((await seen(url, yes)).sellerNafathVerified, true, `${tab}: the verified seller is not marked`);
          assert.equal((await seen(url, no)).sellerNafathVerified, false, `${tab}: the unverified seller is marked`);
        }

        // THE FLAG FOLLOWS THE ACCOUNT, not a copy made when the listing was posted: verified later, the card says so at once.
        await owner!.query('UPDATE accounts SET nafath_verified_at = now() WHERE phone = $1', [PLAIN]);
        assert.equal((await seen('/api/v1/admin/listings?status=all&limit=50', no)).sellerNafathVerified, true, 'a seller verified after posting is still unmarked');
      } finally {
        await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [me.id]);
        await owner!.query('DELETE FROM moderators WHERE account_id = $1', [me.id]);
      }
    } finally {
      await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[VERIFIED, PLAIN]]);
      await app.close();
    }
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
        price: 18, priceUnit: 'perUnit', unitKey: 'كيس', quantity: 20, cityId: city, contactPhone: '+966552170079', brand: 'الجزيرة',
        priceNegotiable: true, vatIncluded: true, priceText: 'للكيس', uploadIds: [a, b],
        specs: { brandOrigin: 'سعودي' },
      };
      const made = await post(app, draft);
      assert.equal(made.statusCode, 200, made.body);
      const { id } = made.json();
      const got = await mine(app, id);
      assert.equal(got.statusCode, 200, got.body);
      const d = got.json();
      for (const k of ['title', 'description', 'categoryKey', 'offerType', 'price', 'priceUnit', 'unitKey', 'quantity', 'cityId', 'contactPhone',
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
      const wanted = (n: number) => ({ title: `مطلوب أسمنت رقم ${n}`, categoryKey: 'cement', offerType: 'wantedBuy', ...SACKS, uploadIds: [] });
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
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, unit_key, quantity)
         SELECT $1, $2 || g, 'مطلوب أسمنت للقياس', 'cement', 'wantedBuy', 'wanted', 'كيس', 10 FROM generate_series(1, $3::int) g`,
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
    const made = await post(app, { title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [await uploaded(app)], cityId: seat.id, districtId: seat.district });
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
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [await uploaded(app)], cityId: city,
    })).json();
    const edited = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: {
      title: 'أسمنت مقاوم للكبريتات', categoryKey: 'cement', offerType: 'sale', ...SACKS, uploadIds: [await uploaded(app)],
      cityId: seat.id, districtId: seat.district,
    }, headers: me.headers });
    assert.equal(edited.statusCode, 200, JSON.stringify(edited.json()));
    const row = (await owner!.query('SELECT city_id, region_id, district_id FROM listings WHERE id = $1', [id])).rows[0];
    assert.deepEqual([Number(row.city_id), Number(row.region_id), Number(row.district_id)], [seat.id, seat.region, seat.district]);
    await app.close();
  });
});

// pathwalk F42 (the owner, 25 Nov 2026: «30-fix it» — per hour, day, week or month only when the listing is for rent), goods B1 (the two long
// periods), and since goods B12a (0574; the owner, 9 Dec 2026: «1-a») THE FOUR MODES: a sale and a wish to buy are counted in a unit of their
// type and priced per one unit, or not priced; a rent and a wish to rent are priced by one of the six periods, even with no price, and count
// nothing; and the six old offers are refused by name, whatever they carry. The door holds it, and so does the database (`listing_mode_problem`).
// EVERY ANSWER BELOW IS WRITTEN OUT BY HAND, never read from the door's `priceRefusal`, the database's function or the catalogue.
describe('a price per hour, day, week, month, six months or year is a hire\'s, and a good is priced as its mode says (pathwalk F42, goods B1 and B12a)', () => {
  // The grid saves a row for every cell a mode accepts (thirty, fifteen with a picture); the describes before it have bought some of the day's hundred.
  before(async () => { if (owner) await freshUploadMeter(); });
  // THE TEN OFFERS of the catalogue's table, with the group it gives each: the four modes, and the six old offers no app sends now (the
  // reference seed retires every pair of theirs, goods B12a). An eleventh is a new row here.
  const OFFERS: [offer: string, group: string][] = [
    ['sale', 'sale'], ['clearance', 'sale'], ['exchange', 'sale'],
    ['rent', 'rent'], ['dailyRent', 'rent'], ['weeklyRent', 'rent'], ['monthlyRent', 'rent'], ['withOperator', 'rent'],
    ['wantedBuy', 'wanted'], ['wantedRent', 'wanted'],
  ];
  const MODES = ['sale', 'wantedBuy', 'rent', 'wantedRent'];
  const OLD_OFFERS = ['clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator'];
  // The six periods of `price_unit` (the two long ones are goods batch B1's, 0516), and every price unit with them, and none.
  const TIMED = ['perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear'];
  const UNITS: (string | null)[] = ['total', 'perUnit', ...TIMED, 'unstated', null];
  // Each offer's good, written out: cement sold and wished for by the sack, an excavator hired and wished for. An old offer goes on a type the
  // old app offered it for (cement's «تصفية», an air conditioner's «تبادل», an excavator's four old hires), with what that app sent beside it.
  const GOOD: Record<string, Record<string, unknown>> = {
    sale: { categoryKey: 'cement', unitKey: 'كيس', quantity: 10 }, wantedBuy: { categoryKey: 'cement', unitKey: 'كيس', quantity: 10 },
    rent: { categoryKey: 'excavator' }, wantedRent: { categoryKey: 'excavator' },
    clearance: { categoryKey: 'cement', unitKey: 'كيس', quantity: 10 }, exchange: { categoryKey: 'airConditioner' },
    dailyRent: { categoryKey: 'excavator' }, weeklyRent: { categoryKey: 'excavator' }, monthlyRent: { categoryKey: 'excavator' },
    withOperator: { categoryKey: 'excavator', quantity: 1 },
  };
  // A photograph is a real upload only where the draft is meant to SAVE: a refusal answers before the photographs are read, and the sign door
  // meters an account, so a grid of refusals does not buy an upload each (`refused`: any well-formed id will do).
  const GHOST = '01a0c1d2-0000-7000-8000-00000000f00d';
  const draftOf = async (app: ReturnType<typeof buildServer>, offer: string, extra: object = {}, refused = false) => ({
    title: 'عرض لاختبار وحدة السعر', offerType: offer, price: 450, ...GOOD[offer],
    uploadIds: offer.startsWith('wanted') ? [] : [refused ? GHOST : await uploaded(app)], ...extra,
  });
  const edit = (app: ReturnType<typeof buildServer>, id: string, payload: object) =>
    app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload, headers: me.headers });
  const refusal = (r: { statusCode: number; json(): { error?: { reason?: string; field?: string } } }) =>
    [r.statusCode, r.json().error?.reason, r.json().error?.field];
  const row = async (id: string) =>
    (await owner!.query('SELECT offer_type, price_unit::text AS u, unit_key FROM listings WHERE id = $1', [id])).rows[0];
  // The answers: saved, or the refusal and the box it names.
  const SAVED = [200, undefined, undefined];
  const NOT_PER_UNIT = [409, 'unit_price_required', 'priceUnit'];
  const A_HIRES = [409, 'price_unit_not_for_offer', 'priceUnit'];
  const NO_PERIOD = [409, 'rent_period_required', 'priceUnit'];
  const OLD = [409, 'offer_not_for_category', 'offerType'];
  //                         total         perUnit       perHour  perDay   perWeek  perMonth perSixM  perYear  unstated      none
  const COUNTED_PRICED =   [NOT_PER_UNIT, SAVED,        A_HIRES, A_HIRES, A_HIRES, A_HIRES, A_HIRES, A_HIRES, NOT_PER_UNIT, NOT_PER_UNIT];
  const COUNTED_UNPRICED = [NOT_PER_UNIT, NOT_PER_UNIT, A_HIRES, A_HIRES, A_HIRES, A_HIRES, A_HIRES, A_HIRES, SAVED,        SAVED];
  const RENTED =           [NO_PERIOD,    NO_PERIOD,    SAVED,   SAVED,   SAVED,   SAVED,   SAVED,   SAVED,   NO_PERIOD,    NO_PERIOD];
  // Priced at 450, then with no price: a hire's period is asked either way.
  const ANSWERS: Record<string, [unknown[][], unknown[][]]> = {
    sale: [COUNTED_PRICED, COUNTED_UNPRICED], wantedBuy: [COUNTED_PRICED, COUNTED_UNPRICED], rent: [RENTED, RENTED], wantedRent: [RENTED, RENTED],
  };

  test('THE TEN OFFERS are the catalogue\'s, with the groups this table says (an eleventh is a new row here)', async (t) => {
    if (needDb(t)) return;
    const { rows } = await owner!.query('SELECT key, group_key FROM listing_offer_types ORDER BY key');
    assert.deepEqual(rows.map((r) => [r.key, r.group_key]), [...OFFERS].sort((a, b) => a[0].localeCompare(b[0])));
  });

  test('THE GOODS THIS GRID WRITES stand where it says: every mode\'s pair is offered, every old offer\'s is retired, and cement sells by the sack', async (t) => {
    if (needDb(t)) return;
    for (const [offer, good] of Object.entries(GOOD)) {
      const { rows } = await owner!.query('SELECT retired FROM listing_type_offers WHERE type_key = $1 AND offer_key = $2', [good.categoryKey, offer]);
      assert.deepEqual(rows, [{ retired: !MODES.includes(offer) }], `${String(good.categoryKey)} × ${offer}`);
    }
    assert.deepEqual((await owner!.query("SELECT retired FROM listing_type_units WHERE type_key = 'cement' AND unit_key = 'كيس'")).rows, [{ retired: false }]);
  });

  test('A CREATE: each mode answers each price unit as written out above, priced and not; every old offer is refused by name whatever it carries; a refusal leaves no row', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      let saved = 0;
      for (const offer of MODES) {
        for (const [p, price] of [450, null].entries()) {
          for (const [i, unit] of UNITS.entries()) {
            const want = ANSWERS[offer][p][i];
            const r = await post(app, await draftOf(app, offer, { price, priceUnit: unit }, want !== SAVED));
            assert.deepEqual(refusal(r), want, `${offer} + ${unit} at ${price}: ${r.statusCode} ${r.body}`);
            if (want !== SAVED) continue;
            saved++;
            const got = await row(r.json().id);
            assert.equal(got.offer_type, offer, `${offer} + ${unit} at ${price}`);
            if (unit === 'perUnit' || TIMED.includes(unit as string)) assert.equal(got.u, unit, `${offer} + ${unit} at ${price}: the unit as sent`);
            // Row by row: the cap of ten waiting is a different test's, and the grid saves more than ten.
            await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
          }
        }
      }
      // The grid is not all one answer: a sale and a wish to buy save three cells each (per unit at a price; «unstated» and none without),
      // a rent and a wish to rent twelve each (the six periods, priced and not).
      assert.equal(saved, 30, 'the cells saved are not the thirty written out above');
      for (const offer of OLD_OFFERS) {
        for (const unit of UNITS) {
          const r = await post(app, await draftOf(app, offer, { priceUnit: unit }, true));
          assert.deepEqual(refusal(r), OLD, `${offer} + ${unit}: ${r.statusCode} ${r.body}`);
        }
      }
      assert.equal((await owner!.query('SELECT count(*)::int AS n FROM listings WHERE owner_id = $1', [me.id])).rows[0].n, 0,
        'a refused create left a row behind');
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  // THE TWO COPIES OF THE RULES: the door asks them in TypeScript (`createListing`: the offer, the time unit, `priceRefusal`, the unit) and the
  // database in SQL (`listing_mode_problem`, which its trigger and the seed's and the fold's tests ask). 0574 says they name the same first
  // problem for every good; this is that sentence, held over a grid, by DIFFERENCE: neither side's answer is written here, only that they agree.
  test('THE DOOR AND THE DATABASE NAME THE SAME PROBLEM: over offers, types, units, quantities, lowest orders, prices and price units, the door\'s refusal is `listing_mode_problem`\'s answer, and a draft the door lets through is NULL (0574)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      // A unit of cement's, a unit retired for cement and live for an excavator, nobody's, none, and the seller's own words. Never a unit and
      // words together: the table's own CHECK refuses that pair (listings_check1), which is no mode's rule.
      const UNIT_PAIRS: [string | null, string | null][] = [[null, null], ['كيس', null], ['وحدة', null], ['', null], [null, 'رول']];
      type Cell = { offer: string; type: string; unitKey: string | null; unitRaw: string | null; quantity: number; minOrder: number; price: number | null; priceUnit: string | null };
      const cells: Cell[] = [];
      for (const offer of ['sale', 'wantedBuy', 'rent', 'wantedRent', 'clearance', 'dailyRent'])
        for (const type of ['cement', 'excavator'])
          for (const [unitKey, unitRaw] of UNIT_PAIRS)
            for (const quantity of [0, 5])
              for (const minOrder of [0, 3, 9])
                for (const price of [null, 450])
                  for (const priceUnit of [null, 'unstated', 'total', 'perUnit', 'perDay', 'perYear'])
                    cells.push({ offer, type, unitKey, unitRaw, quantity, minOrder, price, priceUnit });
      // The database's answer for every cell, in one round trip.
      const { rows: asked } = await owner!.query(
        `SELECT listing_mode_problem(c, o, uk, ur, q, m, p, pu::price_unit) AS problem
           FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::numeric[], $6::numeric[], $7::numeric[], $8::text[])
             WITH ORDINALITY AS g(c, o, uk, ur, q, m, p, pu, n)
          ORDER BY n`,
        [cells.map((c) => c.type), cells.map((c) => c.offer), cells.map((c) => c.unitKey), cells.map((c) => c.unitRaw),
          cells.map((c) => c.quantity), cells.map((c) => c.minOrder), cells.map((c) => c.price), cells.map((c) => c.priceUnit)]);
      assert.equal(asked.length, cells.length, 'the database did not answer every cell');
      const MODE_PROBLEMS = ['offer_not_for_category', 'price_unit_not_for_offer', 'rent_period_required', 'rent_has_no_quantity', 'unit_required',
        'quantity_required', 'wish_has_no_lowest_order', 'unit_price_required', 'min_order_above_quantity', 'unknown_unit'];
      const seen = new Map<string, number>();
      for (const [i, c] of cells.entries()) {
        const r = await post(app, {
          title: 'عرض لمقارنة الباب بالقاعدة', categoryKey: c.type, offerType: c.offer, unitKey: c.unitKey, unitRaw: c.unitRaw, quantity: c.quantity,
          minOrder: c.minOrder, price: c.price, priceUnit: c.priceUnit, uploadIds: c.offer.startsWith('wanted') ? [] : [GHOST],
        });
        const reason = r.statusCode === 409 ? (r.json().error.reason as string) : undefined;
        let door: string | null;
        if (r.statusCode === 200) {
          door = null;
          await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
        } else if (reason === 'unknown_photo') {
          door = null; // every rule of its mode passed, and only the ghost photograph is refused, after the row was written
        } else if (reason !== undefined && MODE_PROBLEMS.includes(reason)) {
          door = reason;
        } else {
          assert.fail(`${JSON.stringify(c)}: the door answered ${r.statusCode} ${r.body}, which is no mode's answer`);
        }
        assert.equal(door, asked[i].problem, `${JSON.stringify(c)}: the door says ${door}, the database ${asked[i].problem}`);
        seen.set(String(door), (seen.get(String(door)) ?? 0) + 1);
      }
      // Not all one answer: every one of the ten problems, and none, is somewhere in the grid.
      assert.deepEqual([...seen.keys()].sort(), [...MODE_PROBLEMS, 'null'].sort(), JSON.stringify(Object.fromEntries(seen)));
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  test('AN EDIT is asked as a create is: a sale is never given a time unit, a hire moved to a sale brings a unit and a quantity and leaves its period, a sale moved to a hire leaves its unit, and an old sale priced by a period keeps no exemption (0574)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      // A sale priced per sack, and a hire priced per day.
      const sale = (await post(app, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).json().id as string;
      const hire = (await post(app, await draftOf(app, 'rent', { priceUnit: 'perDay' }))).json().id as string;
      // (a) Giving the sale a time unit is refused, whichever one, and so is giving it an old offer; the row is as it was.
      for (const unit of TIMED) assert.deepEqual(refusal(await edit(app, sale, await draftOf(app, 'sale', { priceUnit: unit }, true))), A_HIRES, unit);
      for (const offer of OLD_OFFERS) assert.deepEqual(refusal(await edit(app, sale, await draftOf(app, offer, { priceUnit: 'perUnit' }, true))), OLD, offer);
      assert.deepEqual(await row(sale), { offer_type: 'sale', u: 'perUnit', unit_key: 'كيس' }, 'a refused edit changed the sale');
      // (b) The hire moved to a sale: keeping its period, with no unit, with no quantity, or priced as a whole, refused; in its mode, saved.
      for (const [over, want] of [
        [{ priceUnit: 'perDay' }, A_HIRES],
        [{ priceUnit: 'perUnit', unitKey: null }, [409, 'unit_required', 'unitKey']],
        [{ priceUnit: 'perUnit', quantity: 0 }, [409, 'quantity_required', 'quantity']],
        [{ priceUnit: 'total' }, NOT_PER_UNIT],
      ] as [object, unknown[]][]) {
        assert.deepEqual(refusal(await edit(app, hire, await draftOf(app, 'sale', over, true))), want, JSON.stringify(over));
      }
      assert.deepEqual(await row(hire), { offer_type: 'rent', u: 'perDay', unit_key: null }, 'a refused edit changed the hire');
      assert.equal((await edit(app, hire, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).statusCode, 200);
      assert.deepEqual(await row(hire), { offer_type: 'sale', u: 'perUnit', unit_key: 'كيس' });
      // (c) The sale moved to a hire: keeping its unit, or its quantity, refused; in its mode, saved. A hire then takes any of the six periods,
      // and never a plain unit.
      const toHire = await draftOf(app, 'rent', { priceUnit: 'perDay' }, true);
      assert.deepEqual(refusal(await edit(app, sale, { ...toHire, unitKey: 'كيس' })), [409, 'rent_has_no_quantity', 'unitKey']);
      assert.deepEqual(refusal(await edit(app, sale, { ...toHire, quantity: 10 })), [409, 'rent_has_no_quantity', 'quantity']);
      assert.equal((await edit(app, sale, await draftOf(app, 'rent', { priceUnit: 'perWeek' }))).statusCode, 200);
      assert.deepEqual(await row(sale), { offer_type: 'rent', u: 'perWeek', unit_key: null });
      for (const unit of TIMED) assert.equal((await edit(app, sale, await draftOf(app, 'rent', { priceUnit: unit }))).statusCode, 200, unit);
      for (const unit of ['total', 'perUnit', 'unstated', null]) {
        assert.deepEqual(refusal(await edit(app, sale, await draftOf(app, 'rent', { priceUnit: unit }, true))), NO_PERIOD, String(unit));
      }

      // (d) THE OLD SALE PRICED BY A PERIOD (the loader's «يومي» out of free text, backend/tools/migrate_goods.mjs's guessPriceUnit), written as
      // the loader writes it. 0574's fold makes every one a total and the app's form asks its price again, so an edit no longer keeps «perDay»
      // because the row holds it (goods B1's exemption is gone): kept, refused; the fold's own total, refused; the form's two saves, an emptied
      // price and a price per sack, saved.
      const legacy = (await post(app, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).json().id as string;
      await owner!.query("UPDATE listings SET price_unit = 'perDay' WHERE id = $1", [legacy]);
      assert.deepEqual(refusal(await edit(app, legacy, await draftOf(app, 'sale', { priceUnit: 'perDay', title: 'عنوان معدل للعرض القديم' }, true))), A_HIRES,
        'a time unit the row already holds is asked as a new one');
      assert.deepEqual(refusal(await edit(app, legacy, await draftOf(app, 'sale', { priceUnit: 'total' }, true))), NOT_PER_UNIT);
      assert.deepEqual(await row(legacy), { offer_type: 'sale', u: 'perDay', unit_key: 'كيس' }, 'a refused edit changed the row');
      assert.equal((await edit(app, legacy, await draftOf(app, 'sale', { price: null, priceUnit: null }))).statusCode, 200, 'the form\'s save of an emptied price');
      assert.deepEqual(await row(legacy), { offer_type: 'sale', u: null, unit_key: 'كيس' });
      assert.equal((await edit(app, legacy, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).statusCode, 200);
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  // The review of pwK, B1: «عروضي في السوق» (H9, /me/listings) carried NO unit at all, so a seller's own card read «2,990 ريال» for «2,990 ريال / طن»,
  // where the board, the page and the chat said the unit. The card carries what it is priced per and what the item is counted in.
  test('THE SELLER\'S OWN CARD (H9) carries what the price is per and the unit — the catalogue\'s, or the words an old good was moved with — and null where none was said', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      const sold = (await post(app, await draftOf(app, 'sale', { price: 2990, priceUnit: 'perUnit', quantity: 500 }))).json().id as string;
      const hired = (await post(app, await draftOf(app, 'rent', { price: 450, priceUnit: 'perDay' }))).json().id as string;
      // The seller's own unit words («رول») are written by no door now: only a good the old migration moved out of free text holds them, so
      // the owner writes them as it did, on a sale made through the door.
      const words = (await post(app, await draftOf(app, 'sale', { price: 18, priceUnit: 'perUnit' }))).json().id as string;
      await owner!.query("UPDATE listings SET unit_key = NULL, unit_raw = 'رول' WHERE id = $1", [words]);
      const bare = (await post(app, await draftOf(app, 'sale', { price: null }))).json().id as string;
      const cards = (await app.inject({ method: 'GET', url: '/api/v1/me/listings', headers: me.headers })).json().items as Record<string, unknown>[];
      const of = (id: string) => cards.find((c) => c.id === id)!;
      const unitsOf = (id: string) => [of(id).price, of(id).priceUnit, of(id).unitKey, of(id).unitRaw];
      assert.deepEqual(unitsOf(sold), [2990, 'perUnit', 'كيس', null]);
      assert.deepEqual(unitsOf(hired), [450, 'perDay', null, null]);
      assert.deepEqual(unitsOf(words), [18, 'perUnit', null, 'رول']);
      assert.deepEqual(unitsOf(bare), [null, null, 'كيس', null], 'a sale that names no price names no «per», and still what it is counted in');
      // THE WIRE SHAPE, written out: the app's «عروضي في السوق» test (mobile-app/test/goods_prices_test.dart, `_mineItem`) feeds the real reader
      // exactly these keys, so a key added here without it there is red, and the app is never tested against a card the API does not send.
      // Goods B3a: the board's card keys as well (brand … vatIncluded), held to the board's card key by key in mine-card.db.test.ts. Goods B3c:
      // the card's operator answer (`rentOperator`, card-operator.db.test.ts).
      assert.deepEqual(Object.keys(of(sold)).sort(), [
        'brand', 'categoryKey', 'cityId', 'condition', 'coverImage', 'dealStatus', 'deliveryAvailable', 'deliveryScope', 'description', 'districtId',
        'districtRaw', 'expiresAt', 'id', 'isActive', 'minOrder', 'model', 'mustRestate', 'offerGroup', 'offerType', 'ownerVisible', 'photos',
        'postedAt', 'price', 'priceNegotiable', 'priceText', 'priceUnit', 'quantity', 'regionId', 'rentOperator', 'reviewNote', 'slug',
        'soldQuantity', 'status', 'takenDown', 'takesInPart', 'title', 'unitKey', 'unitRaw', 'vatIncluded', 'views']);
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  test('A LISTING THAT IS NOT THE CALLER\'S answers as one that is not there: 404 to a draft in its mode, and the same refusal, word for word, to one that is not', async (t) => {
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
      // The draft is asked before the row is read, so a draft outside its mode is told the same thing for a stranger's row and for none.
      const told: string[] = [];
      for (const id of [theirs, '01a0c1d2-0000-7000-8000-00000000dead']) {
        const inMode = await edit(app, id, await draftOf(app, 'sale', { priceUnit: 'perUnit' }, true));
        assert.equal(inMode.statusCode, 404, `${id} in its mode: ${inMode.statusCode} ${inMode.body}`);
        const timed = await edit(app, id, await draftOf(app, 'sale', { priceUnit: 'perDay' }, true));
        assert.deepEqual(refusal(timed), A_HIRES, `${id} + perDay: ${timed.statusCode} ${timed.body}`);
        told.push(timed.body);
      }
      assert.equal(told[0], told[1], 'a stranger\'s listing and none were told apart');
    } finally {
      await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
      await app.close();
    }
  });

  // GOODS E18: a unit of the list AND the seller's own words beside it. A row holds one or the other (listings_check1, 0090), and the door let
  // the pair through to that CHECK, which answered 500. It is named now, before anything is written, on a create and on an edit.
  test('A UNIT OF THE LIST AND WORDS BESIDE IT are refused by name (409 unit_words_beside_unit, on the unit\'s box) on a create and an edit, a sale\'s and a wish\'s, the empty words included, and nothing is written (goods E18)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const BESIDE = [409, 'unit_words_beside_unit', 'unitKey'];
    try {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      for (const offer of ['sale', 'wantedBuy']) {
        for (const unitRaw of ['شيكارة', '']) {
          const r = await post(app, await draftOf(app, offer, { priceUnit: 'perUnit', unitRaw }, true));
          assert.deepEqual(refusal(r), BESIDE, `${offer} + «${unitRaw}»: ${r.statusCode} ${r.body}`);
        }
      }
      assert.equal((await owner!.query('SELECT count(*)::int AS n FROM listings WHERE owner_id = $1', [me.id])).rows[0].n, 0,
        'a refused create left a row behind');
      // An edit of a sale in its mode that sends words beside its unit: refused, and the row is as it was.
      const sale = (await post(app, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).json().id as string;
      const before = (await owner!.query('SELECT unit_key, unit_raw, updated_at FROM listings WHERE id = $1', [sale])).rows[0];
      const r = await edit(app, sale, await draftOf(app, 'sale', { priceUnit: 'perUnit', unitRaw: 'شيكارة' }, true));
      assert.deepEqual(refusal(r), BESIDE, `edit: ${r.statusCode} ${r.body}`);
      assert.deepEqual((await owner!.query('SELECT unit_key, unit_raw, updated_at FROM listings WHERE id = $1', [sale])).rows[0], before,
        'a refused edit changed the row');
      // CONTROL: the same edit with no words saves, so the words are what was refused.
      assert.equal((await edit(app, sale, await draftOf(app, 'sale', { priceUnit: 'perUnit' }))).statusCode, 200);
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });
});

// THE MODE RULES OF THE DOOR (goods plan B1b, owner GO 25 Nov 2026). The rows `rent` needs are 0517's, and 0517 acts only on a LOADED catalogue: on the
// shared server it has run over one; on the database this suite builds (migrations, THEN the reference seed) it ran over an empty one and added nothing.
// The seed now brings the OFFER (`rent`, the tenth, since goods B2), but not the two units nor the pairs that offer it to each type: those are the
// catalogue's own decision (B4). So this describe runs the migration's own file once more over the seeded catalogue — every statement of it is idempotent —
// and removes exactly what it added, recorded BEFORE it runs, row by row (the offer if it was not there, the units that were not there, and the
// `rent` pairs of the types that had none), so the reference suite's counts (the app's catalogue, 10 offers and 19 units, and its pairs) still hold afterwards.
// Since goods B12a (0574) the rules are four modes' and the database's too (`listing_mode_problem`): the old rents are refused by name, a sale
// and a wish to buy are counted, and the tests below that met an old offer or an uncounted sale say so.
describe('a rent is an offer of its own, and the door holds the mode rules (goods plan B1b)', () => {
  const MIGRATION = readdirSync(new URL('../../db/migrations/', import.meta.url)).find((f) => f.startsWith('0517_'))!;
  const added = { offer: false, units: [] as string[], pairsBefore: [] as string[] };
  const gone = async () => {
    await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
  };
  before(async () => {
    if (!pool || !owner) return;
    assert.ok(MIGRATION, 'migration 0517 is not where this test reads it');
    const had = async (table: string, key: string) =>
      (await owner!.query(`SELECT 1 FROM ${table} WHERE key = $1`, [key])).rowCount === 1;
    added.offer = !(await had('listing_offer_types', 'rent'));
    // The types that already offered `rent` before the migration ran: its pairs are theirs, and stay. (The seed brings the offer and none of these.)
    added.pairsBefore = (await owner.query("SELECT type_key FROM listing_type_offers WHERE offer_key = 'rent'")).rows.map((r: { type_key: string }) => r.type_key);
    for (const u of ['ملليلتر', 'برميل']) if (!(await had('listing_units', u))) added.units.push(u);
    const sql = readFileSync(new URL(`../../db/migrations/${MIGRATION}`, import.meta.url), 'utf8');
    await owner.query(sql);
    await gone();
    // The upload meter starts empty for this describe: the describes before it have bought most of the day's hundred.
    await freshUploadMeter();
  });
  after(async () => {
    if (!pool || !owner) return;
    try {
      await gone();
      // The pairs go on what was recorded, NOT on whether the offer row was added: the seed brings the offer row, so `added.offer` is false and the
      // migration still made a pair for every type that was rented (74 of them) — which an `if (added.offer)` left behind for every file after this one.
      await owner.query("DELETE FROM listing_type_offers WHERE offer_key = 'rent' AND NOT (type_key = ANY($1))", [added.pairsBefore]);
      if (added.offer) await owner.query("DELETE FROM listing_offer_types WHERE key = 'rent'");
      if (added.units.length) await owner.query('DELETE FROM listing_units WHERE key = ANY($1)', [added.units]);
      // The teardown is held to what it says: the pairs left are the ones there before, so a leak is a red here and not a count that is off in a file after this.
      const left = Number((await owner.query("SELECT count(*) FROM listing_type_offers WHERE offer_key = 'rent'")).rows[0].count);
      assert.equal(left, added.pairsBefore.length, 'the rent pairs this describe made are removed, and only those');
    } catch (err) { console.error('could not remove the rent catalogue rows this describe added:', err); throw err; }
  });

  const PERIODS = ['perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear'];
  // A real upload only where the draft is meant to SAVE (`real`): a refusal answers before the photographs are read, and the sign door allows an
  // account a hundred a day (`upload_sign`), which this file's earlier describes and this one together would overrun.
  const GHOST = '01a0c1d2-0000-7000-8000-00000000f00d';
  const rentBody = async (app: ReturnType<typeof buildServer>, over: Record<string, unknown> = {}, real = false) => ({
    title: 'حفارة كاتربيلر للإيجار', categoryKey: 'excavator', offerType: 'rent', uploadIds: [real ? await uploaded(app) : GHOST], cityId: city, ...over,
  });
  const rows = async () => Number((await owner!.query('SELECT count(*) FROM listings WHERE owner_id = $1', [me.id])).rows[0].count);
  const refused = (r: { statusCode: number; json(): { error?: { reason?: string; field?: string } } }) =>
    [r.statusCode, r.json().error?.reason, r.json().error?.field];
  const stored = async (id: string) => (await owner!.query(
    `SELECT offer_type, offer_group, price_unit::text AS price_unit, price, unit_key, quantity::float AS quantity, min_order::float AS min_order
       FROM listings WHERE id = $1`, [id])).rows[0];

  test('the catalogue this describe stands on: the offer, two units, and a pair for exactly the types that were rented', async (t) => {
    if (needDb(t)) return;
    const { rows: [offer] } = await owner!.query("SELECT group_key, label, price_unit_label FROM listing_offer_types WHERE key = 'rent'");
    assert.deepEqual([offer.group_key, offer.label, offer.price_unit_label], ['rent', 'للإيجار', '']);
    const units = (await owner!.query("SELECT key FROM listing_units WHERE key IN ('ملليلتر', 'برميل')")).rows.map((r) => r.key).sort();
    assert.deepEqual(units, ['برميل', 'ملليلتر'].sort());
    const { rows: [diff] } = await owner!.query(`
      SELECT (SELECT array_agg(type_key ORDER BY type_key) FROM listing_type_offers WHERE offer_key = 'rent') AS rent,
             (SELECT array_agg(DISTINCT type_key ORDER BY type_key) FROM listing_type_offers
               WHERE offer_key IN ('dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator')) AS rented`);
    assert.ok(diff.rented.length > 0, 'no type is rented, so the comparison below says nothing');
    assert.deepEqual(diff.rent, diff.rented);
    assert.ok(diff.rent.includes('excavator') && !diff.rent.includes('cement'));
  });

  test('a rent is accepted with each of the six periods, with a price and without one, and is stored as a rent with no unit and no amount', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      for (const period of PERIODS) {
        for (const price of [450.5, null]) {
          const r = await post(app, await rentBody(app, { priceUnit: period, price }, true));
          assert.equal(r.statusCode, 200, `${period} price ${price}: ${r.body}`);
          const row = await stored(r.json().id);
          assert.deepEqual(
            [row.offer_type, row.offer_group, row.price_unit, price === null ? row.price === null : Number(row.price) === price, row.unit_key, row.quantity, row.min_order],
            ['rent', 'rent', period, true, null, 0, 0], `${period} price ${price}`);
          await gone();
        }
      }
      // Zero and null are none: a client that sends them for a rent is not refused.
      const quiet = await post(app, await rentBody(app, { priceUnit: 'perDay', quantity: 0, minOrder: 0, unitKey: null, unitRaw: null }, true));
      assert.equal(quiet.statusCode, 200, quiet.body);
    } finally { await gone(); await app.close(); }
  });

  test('a rent with no period, or priced by anything that is not one, is refused by name with the field, 409, and nothing is written', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const before = await rows();
      // One reason for all of them (the lead's decision, 25 Nov): not a period is «اختر مدة الإيجار», whether none was said («unstated», null,
      // missing) or another way to price was (`total`, `perUnit`). pathwalk's `price_unit_not_for_offer` is for a time unit on a NON-hire only.
      for (const over of [{}, { priceUnit: null }, { priceUnit: 'unstated' }, { price: 450 }, { price: 450, priceUnit: 'unstated' },
        { priceUnit: 'total', price: 450 }, { priceUnit: 'perUnit', price: 450 }, { priceUnit: 'total' }, { priceUnit: 'perUnit' }]) {
        const r = await post(app, await rentBody(app, over));
        assert.deepEqual(refused(r), [409, 'rent_period_required', 'priceUnit'], `${JSON.stringify(over)}: ${r.body}`);
      }
      // A value outside the enum is still the schema's 400, not this door's.
      assert.equal((await post(app, await rentBody(app, { priceUnit: 'perFortnight' }))).statusCode, 400);
      assert.equal(await rows(), before, 'a refused rent left a row behind');
    } finally { await gone(); await app.close(); }
  });

  test('a rent has no unit and no amount: the unit and the seller\'s own unit words are named as `unitKey`, the quantity and the lowest order as `quantity`; and a rent of a type never rented is the type\'s refusal', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const before = await rows();
      // The unit is refused as a rent's, not as an unknown one: a real unit the type sells in, one it does not, a nobody's, and the empty string.
      for (const unitKey of ['وحدة', 'طن', 'no-such-unit', '']) {
        const r = await post(app, await rentBody(app, { priceUnit: 'perDay', unitKey }));
        assert.deepEqual(refused(r), [409, 'rent_has_no_quantity', 'unitKey'], `unitKey ${JSON.stringify(unitKey)}: ${r.body}`);
      }
      // The seller's own unit words are a unit too (`unitRaw`, «رول»): the same refusal on the same field, the empty string included.
      for (const unitRaw of ['رول', 'x', '']) {
        const r = await post(app, await rentBody(app, { priceUnit: 'perDay', unitRaw }));
        assert.deepEqual(refused(r), [409, 'rent_has_no_quantity', 'unitKey'], `unitRaw ${JSON.stringify(unitRaw)}: ${r.body}`);
      }
      for (const over of [{ quantity: 1 }, { quantity: 0.5 }, { minOrder: 1 }, { quantity: 3, minOrder: 2 }]) {
        const r = await post(app, await rentBody(app, { priceUnit: 'perDay', ...over }));
        assert.deepEqual(refused(r), [409, 'rent_has_no_quantity', 'quantity'], `${JSON.stringify(over)}: ${r.body}`);
      }
      const cement = await post(app, { title: 'أسمنت للإيجار', categoryKey: 'cement', offerType: 'rent', priceUnit: 'perDay', uploadIds: [GHOST] });
      assert.deepEqual(refused(cement), [409, 'offer_not_for_category', 'offerType'], cement.body);
      assert.equal(await rows(), before);
    } finally { await gone(); await app.close(); }
  });

  test('six months and the year are a hire\'s, by pathwalk\'s one rule for every time unit: a sale and a wish to buy are refused `price_unit_not_for_offer`; `rent` and a wish to rent take both; the four old rents are refused as the old offers they are (0574)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const before = await rows();
      // Each in its mode but for the period: counted in a unit of its type, one of it.
      for (const [categoryKey, offerType, unitKey] of [['cement', 'sale', 'كيس'], ['cement', 'wantedBuy', 'كيس'], ['excavator', 'sale', 'وحدة']]) {
        for (const priceUnit of ['perSixMonths', 'perYear']) {
          const r = await post(app, { title: 'عرض بسعر طويل', categoryKey, offerType, unitKey, quantity: 1, priceUnit, price: 10, uploadIds: [GHOST] });
          assert.deepEqual(refused(r), [409, 'price_unit_not_for_offer', 'priceUnit'], `${offerType} ${priceUnit}: ${r.body}`);
        }
      }
      // The four old rents were hires, and are old offers now: refused by name, whatever period they carry.
      for (const offerType of ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator']) {
        for (const priceUnit of ['perSixMonths', 'perYear']) {
          const r = await post(app, { title: 'حفارة للإيجار الطويل', categoryKey: 'excavator', offerType, priceUnit, price: 900, uploadIds: [GHOST] });
          assert.deepEqual(refused(r), [409, 'offer_not_for_category', 'offerType'], `${offerType} ${priceUnit}: ${r.body}`);
        }
      }
      assert.equal(await rows(), before);
      // …and the hires take both: «للإيجار» and a wish to rent.
      for (const offerType of ['rent', 'wantedRent']) {
        for (const priceUnit of ['perSixMonths', 'perYear']) {
          const body = { title: 'حفارة للإيجار الطويل', categoryKey: 'excavator', offerType, priceUnit, price: 900, uploadIds: offerType === 'wantedRent' ? [] : [await uploaded(app)] };
          const r = await post(app, body);
          assert.equal(r.statusCode, 200, `${offerType} ${priceUnit}: ${r.body}`);
          assert.equal((await stored(r.json().id)).price_unit, priceUnit, `${offerType} ${priceUnit}`);
          await gone();
        }
      }
    } finally { await gone(); await app.close(); }
  });

  test('a lowest order above the quantity is 409 `min_order_above_quantity` on `minOrder`, where the table\'s CHECK answered 500: a sale\'s, since a wish to buy has no lowest order and a hire counts nothing (0574)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const before = await rows();
      // The CHECK is real, and is what this door now answers for: the same row straight at the table is refused.
      let named = '';
      await assert.rejects(owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity, min_order)
         VALUES ($1, 'check-probe', 'أسمنت للاختبار', 'cement', 'wantedBuy', 'wanted', 5, 9)`, [me.id]),
        (e: { code?: string; constraint?: string }) => { named = e.constraint ?? ''; return e.code === '23514'; });
      assert.match((await owner!.query('SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = $1', [named])).rows[0].def,
        /min_order <= quantity/, 'the CHECK that answered 500 is no longer the lowest-order one');
      // Five of them lowest order 9 over a quantity of 5, each answered by its own mode's rule; and the sixth sale has no quantity at all.
      for (const [body, want] of [
        [{ categoryKey: 'cement', offerType: 'sale', unitKey: 'كيس', quantity: 5, minOrder: 9, uploadIds: [GHOST] }, [409, 'min_order_above_quantity', 'minOrder']],
        [{ categoryKey: 'cement', offerType: 'wantedBuy', unitKey: 'كيس', quantity: 5, minOrder: 9, uploadIds: [] }, [409, 'wish_has_no_lowest_order', 'minOrder']],
        [{ categoryKey: 'excavator', offerType: 'rent', priceUnit: 'perDay', quantity: 5, minOrder: 9, uploadIds: [GHOST] }, [409, 'rent_has_no_quantity', 'quantity']],
        [{ categoryKey: 'excavator', offerType: 'wantedRent', priceUnit: 'perDay', quantity: 5, minOrder: 9, uploadIds: [] }, [409, 'rent_has_no_quantity', 'quantity']],
        [{ categoryKey: 'cement', offerType: 'clearance', unitKey: 'كيس', quantity: 5, minOrder: 9, uploadIds: [GHOST] }, [409, 'offer_not_for_category', 'offerType']],
        [{ categoryKey: 'cement', offerType: 'sale', unitKey: 'كيس', quantity: 0, minOrder: 9, uploadIds: [GHOST] }, [409, 'quantity_required', 'quantity']],
      ] as [Record<string, unknown>, unknown[]][]) {
        const r = await post(app, { title: 'حديد تسليح للبيع', ...body });
        assert.deepEqual(refused(r), want, `${JSON.stringify(body)}: ${r.body}`);
      }
      assert.equal(await rows(), before);
      // The edges that pass: a sale's lowest order equal to its quantity, below it, and none; a wish to buy with none.
      for (const [offerType, minOrder] of [['sale', 5], ['sale', 1], ['sale', 0], ['wantedBuy', 0]] as [string, number][]) {
        const ok = await post(app, { title: 'أسمنت للمشروع', categoryKey: 'cement', offerType, unitKey: 'كيس', quantity: 5, minOrder,
          uploadIds: offerType === 'sale' ? [await uploaded(app)] : [] });
        assert.equal(ok.statusCode, 200, `${offerType} 5/${minOrder}: ${ok.body}`);
      }
    } finally { await gone(); await app.close(); }
  });

  test('the edit holds the same rules, and a refused edit changes nothing', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = await post(app, await rentBody(app, { priceUnit: 'perDay', price: 450 }, true));
      assert.equal(made.statusCode, 200, made.body);
      const id = made.json().id as string;
      const put = async (over: Record<string, unknown>, real = false) => app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: await rentBody(app, over, real), headers: me.headers });
      const before = await stored(id);
      for (const [over, want] of [
        [{}, [409, 'rent_period_required', 'priceUnit']],
        [{ priceUnit: 'perUnit' }, [409, 'rent_period_required', 'priceUnit']],
        [{ priceUnit: 'total' }, [409, 'rent_period_required', 'priceUnit']],
        [{ priceUnit: 'perDay', unitKey: 'وحدة' }, [409, 'rent_has_no_quantity', 'unitKey']],
        [{ priceUnit: 'perDay', unitRaw: 'رول' }, [409, 'rent_has_no_quantity', 'unitKey']],
        [{ priceUnit: 'perDay', quantity: 2 }, [409, 'rent_has_no_quantity', 'quantity']],
        [{ priceUnit: 'perDay', minOrder: 2 }, [409, 'rent_has_no_quantity', 'quantity']],
        // The rent moved to a sale: keeping its «لكل سنة» is pathwalk's refusal, whole pairing; with no unit, with no quantity, with a lowest
        // order above it, or priced as a whole, the sale's own (0574).
        [{ offerType: 'sale', priceUnit: 'perYear', price: 450 }, [409, 'price_unit_not_for_offer', 'priceUnit']],
        [{ offerType: 'sale', priceUnit: 'perUnit', price: 450 }, [409, 'unit_required', 'unitKey']],
        [{ offerType: 'sale', priceUnit: 'perUnit', price: 450, unitKey: 'وحدة' }, [409, 'quantity_required', 'quantity']],
        [{ offerType: 'sale', priceUnit: 'perUnit', price: 450, unitKey: 'وحدة', quantity: 2, minOrder: 3 }, [409, 'min_order_above_quantity', 'minOrder']],
        [{ offerType: 'sale', priceUnit: 'total', price: 450, unitKey: 'وحدة', quantity: 2 }, [409, 'unit_price_required', 'priceUnit']],
        // And an old rent, as an app built before the four modes sends it.
        [{ offerType: 'dailyRent', priceUnit: 'perDay' }, [409, 'offer_not_for_category', 'offerType']],
      ] as [Record<string, unknown>, unknown[]][]) {
        const r = await put(over);
        assert.deepEqual(refused(r), want, `${JSON.stringify(over)}: ${r.body}`);
      }
      assert.deepEqual(await stored(id), before, 'a refused edit changed the row');
      const ok = await put({ priceUnit: 'perYear', price: 90000 }, true);
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual([(await stored(id)).price_unit, Number((await stored(id)).price)], ['perYear', 90000]);
    } finally { await gone(); await app.close(); }
  });

  test('AN APP BUILT BEFORE THE FOUR MODES is answered by name: what it sends outside a mode is refused with the box to fix and writes nothing; what it sends in one is saved (0574)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const { rows: [swap] } = await owner!.query("SELECT type_key, retired FROM listing_type_offers WHERE offer_key = 'exchange' ORDER BY type_key LIMIT 1");
      // CONTROL: the old offer's pair exists and is retired, so its refusal below is the old offer's, not a pair that never was.
      assert.equal(swap?.retired, true, 'the seed has a type that was offered `exchange`, retired');
      const OLD = [409, 'offer_not_for_category', 'offerType'];
      const before = await rows();
      // What the old app's offer sheet sent (no real photograph: a refusal answers before the photographs are read).
      const outside: [string, Record<string, unknown>, unknown[]][] = [
        ['sale priced total', { categoryKey: 'cement', offerType: 'sale', price: 18000, priceUnit: 'total', quantity: 10, unitKey: 'طن', minOrder: 2, uploadIds: [GHOST] }, [409, 'unit_price_required', 'priceUnit']],
        ['wantedRent with no period', { categoryKey: 'excavator', offerType: 'wantedRent', price: 400, uploadIds: [] }, [409, 'rent_period_required', 'priceUnit']],
        ['dailyRent with a unit and a quantity', { categoryKey: 'excavator', offerType: 'dailyRent', price: 450, priceUnit: 'perDay', quantity: 3, unitKey: 'وحدة', minOrder: 1, uploadIds: [GHOST] }, OLD],
        ['weeklyRent', { categoryKey: 'excavator', offerType: 'weeklyRent', price: 2500, priceUnit: 'perWeek', uploadIds: [GHOST] }, OLD],
        ['monthlyRent priced total', { categoryKey: 'excavator', offerType: 'monthlyRent', price: 9000, priceUnit: 'total', uploadIds: [GHOST] }, OLD],
        ['withOperator', { categoryKey: 'excavator', offerType: 'withOperator', price: 700, priceUnit: 'perHour', quantity: 1, uploadIds: [GHOST] }, OLD],
        ['clearance', { categoryKey: 'cement', offerType: 'clearance', price: 12, uploadIds: [GHOST] }, OLD],
        ['exchange', { categoryKey: swap.type_key, offerType: 'exchange', uploadIds: [GHOST] }, OLD],
      ];
      for (const [what, body, want] of outside) {
        const r = await post(app, { title: 'عرض بالشكل القديم', cityId: city, ...body });
        assert.deepEqual(refused(r), want, `${what}: ${r.body}`);
      }
      assert.equal(await rows(), before, 'a refused old payload left a row behind');
      // …and what it sent in a mode is saved as it was sent: a wish to buy per unit, and a wish to rent with its period.
      for (const [what, body] of [
        ['wantedBuy per unit', { categoryKey: 'cement', offerType: 'wantedBuy', price: 20, priceUnit: 'perUnit', quantity: 50, unitKey: 'طن', uploadIds: [] }],
        ['wantedRent with a period', { categoryKey: 'excavator', offerType: 'wantedRent', price: 400, priceUnit: 'perDay', uploadIds: [] }],
      ] as [string, Record<string, unknown>][]) {
        const r = await post(app, { title: 'عرض بالشكل القديم', cityId: city, ...body });
        assert.equal(r.statusCode, 200, `${what}: ${r.body}`);
        assert.equal((await stored(r.json().id)).offer_type, body.offerType, what);
        await gone();
      }
    } finally { await gone(); await app.close(); }
  });

  test('an old offer is refused by its NAME, not only by its retired pair: with cement\'s «تصفية» live again, a create and an edit of it are still 409 `offer_not_for_category` on `offerType`, and write nothing (0574)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    // The seed retires every old pair; this test makes one live for itself alone and retires it again whatever happens, since the tests and
    // files after it read the seed's catalogue. Without it, every old offer above is refused by its retired pair, and a door that took the old
    // offers for modes again would still answer them all.
    const pairLive = (live: boolean) => owner!.query(
      "UPDATE listing_type_offers SET retired = $1 WHERE type_key = 'cement' AND offer_key = 'clearance'", [!live]);
    try {
      const wish = await post(app, { title: 'أسمنت مطلوب للمشروع', categoryKey: 'cement', offerType: 'wantedBuy', unitKey: 'كيس', quantity: 10, uploadIds: [] });
      assert.equal(wish.statusCode, 200, wish.body);
      const id = wish.json().id as string;
      const before = [await rows(), await stored(id)];
      // CONTROL: the pair exists, and is live now, so a refusal below is the offer's name and not its pair.
      assert.equal((await pairLive(true)).rowCount, 1, 'the seed has cement offered `clearance`');
      const clearance = { title: 'أسمنت للتصفية', categoryKey: 'cement', offerType: 'clearance', unitKey: 'كيس', quantity: 10, price: 12, priceUnit: 'perUnit', uploadIds: [GHOST] };
      const OLD = [409, 'offer_not_for_category', 'offerType'];
      const made = await post(app, clearance);
      assert.deepEqual(refused(made), OLD, `a create: ${made.body}`);
      const edited = await app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: clearance, headers: me.headers });
      assert.deepEqual(refused(edited), OLD, `an edit: ${edited.body}`);
      assert.deepEqual([await rows(), await stored(id)], before, 'a refused old offer wrote something');
    } finally { await pairLive(false); await gone(); await app.close(); }
  });

  test('WHAT IS RETIRED IS ASKED BY THE DOOR, a create and an edit alike: a pair of one of the four modes retired is 409 `offer_not_for_category` on `offerType`, and an edit into a retired unit 409 `unknown_unit` on `unitKey`, where the database\'s own rule would answer 500 (0574)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    // The seed retires only old offers' pairs, which the mode list refuses first, so without this test the door's own `NOT retired` on a pair
    // is never what answers. Cement wanted to buy is retired here for this test alone, and made live again whatever happens.
    const pairRetired = (retired: boolean) => owner!.query(
      "UPDATE listing_type_offers SET retired = $1 WHERE type_key = 'cement' AND offer_key = 'wantedBuy'", [retired]);
    try {
      const wish = { title: 'أسمنت مطلوب للمشروع', categoryKey: 'cement', offerType: 'wantedBuy', unitKey: 'كيس', quantity: 10, uploadIds: [] };
      const made = await post(app, wish);
      assert.equal(made.statusCode, 200, made.body);
      const id = made.json().id as string;
      const before = [await rows(), await stored(id)];
      const edit = (body: object) => app.inject({ method: 'PUT', url: `/api/v1/listings/${id}`, payload: body, headers: me.headers });
      // CONTROL: cement by «وحدة» exists, and the seed retires it, so the refusal is the flag's and not a unit that never was.
      const { rows: [unit] } = await owner!.query("SELECT retired FROM listing_type_units WHERE type_key = 'cement' AND unit_key = 'وحدة'");
      assert.equal(unit?.retired, true, 'the seed retires cement by وحدة');
      const inUnit = await edit({ ...wish, unitKey: 'وحدة' });
      assert.deepEqual(refused(inUnit), [409, 'unknown_unit', 'unitKey'], `an edit into a retired unit: ${inUnit.body}`);
      assert.equal((await pairRetired(true)).rowCount, 1, 'the seed has cement wanted to buy');
      const OFF = [409, 'offer_not_for_category', 'offerType'];
      const created = await post(app, wish);
      assert.deepEqual(refused(created), OFF, `a create on a retired pair: ${created.body}`);
      const edited = await edit(wish);
      assert.deepEqual(refused(edited), OFF, `an edit on a retired pair: ${edited.body}`);
      assert.deepEqual([await rows(), await stored(id)], before, 'a refused write changed something');
    } finally { await pairRetired(false); await gone(); await app.close(); }
  });
});
