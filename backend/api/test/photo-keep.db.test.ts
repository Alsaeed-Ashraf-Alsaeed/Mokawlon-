// منصة مقاولون — H4i over HTTP: an edit keeps the photographs the migration carried over (0302).
//
// Every pre-cutover listing, advertisement, announcement and project holds its photographs as
// addresses with no upload behind them — the loaders mint none — and until H4i every edit door took
// uploads alone, so each one's first API edit was refused until its seller re-picked every
// photograph. These drive the real routes the way the app will: read the owner's detail, send each
// photograph back as its upload or as `{keep: url}`, in the order wanted, and read the detail again.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { adCheck } from './rega-checks.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const SELLER = '+966552160017';
const STRANGER = '+966552160018';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let stranger = '';
let city = 0, trade = 0, seq = 0;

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
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'",
    [[SELLER, STRANGER]]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[SELLER, STRANGER]]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, STRANGER]]);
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع', true) RETURNING id`, [SELLER])).rows[0].id as string;
    stranger = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`, [STRANGER])).rows[0].id as string;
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

type Server = ReturnType<typeof buildServer>;
type Photo = { uploadId: string | null; url: string };

/** A picture all the way through U1 and U2. */
async function uploaded(app: Server): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}
const publicUrl = async (u: string) => String((await owner!.query('SELECT public_url FROM uploads WHERE id = $1', [u])).rows[0].public_url);
/** An address the way the migration left one: a Firebase URL, no upload behind it. */
const MIGRATED = (what: string) => `https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fh4i-${what}-${process.pid}-${++seq}`;
const expiryIn = async (days: number) => String((await owner!.query(
  "SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int, 'YYYY-MM-DD') AS d", [days])).rows[0].d);
/** What the app's edit form sends: each photograph back as its upload, or kept by its address. */
const asPhotos = (photos: Photo[]) => photos.map((p) => (p.uploadId === null ? { keep: p.url } : { uploadId: p.uploadId }));
const refusal = (res: { statusCode: number; json(): { error: { code: string; field?: string; reason?: string } } }) => {
  const { code, field, reason } = res.json().error;
  return { status: res.statusCode, code, ...(field === undefined ? {} : { field }), ...(reason === undefined ? {} : { reason }) };
};

/** The three boards, each with the smallest draft its edit door accepts. */
const BOARD = {
  listing: {
    route: '/api/v1/listings', mine: '/api/v1/me/listings', child: 'listing_images', fk: 'listing_id', uploads: 1,
    draft: async () => ({ title: 'أسمنت أبيض للتشطيبات', categoryKey: 'cement', offerType: 'sale', unitKey: 'كيس', quantity: 10, cityId: city }),
  },
  property: {
    route: '/api/v1/properties', mine: '/api/v1/me/properties', child: 'property_images', fk: 'property_id', uploads: 3,
    draft: async () => ({
      title: 'فيلا واسعة في حي النرجس', propertyType: 'villa', offerType: 'sale', advertiserRole: 'owner',
      cityId: city, area: 400, price: 1800000, adLicenseExpiry: await expiryIn(365),
      // 0484: a licence of its own, checked at REGA, for every create and edit.
      ...(await adCheck(owner!, me.id, { cityId: city })),
    }),
  },
  ad: {
    route: '/api/v1/ads', mine: '/api/v1/me/ads', child: 'sponsored_ad_images', fk: 'ad_id', uploads: 1,
    draft: async () => ({ title: 'تشطيبات داخلية بالرياض', details: 'فريق كامل جاهز للتنفيذ خلال أسبوع', kind: 'offering', cityId: city }),
  },
} as const;
type Board = keyof typeof BOARD;

const detail = async (app: Server, board: Board, id: string): Promise<Photo[]> => {
  const r = await app.inject({ method: 'GET', url: `${BOARD[board].mine}/${id}`, headers: me.headers });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().photos as Photo[];
};
const edit = async (app: Server, board: Board, id: string, gallery: Record<string, unknown>) =>
  app.inject({ method: 'PUT', url: `${BOARD[board].route}/${id}`, payload: { ...(await BOARD[board].draft()), ...gallery }, headers: me.headers });
const rows = async (board: Board, id: string) => (await owner!.query(
  `SELECT ordinal, url, upload_id FROM ${BOARD[board].child} WHERE ${BOARD[board].fk} = $1 ORDER BY ordinal`, [id])).rows;

/** A row of `board` made through its real create door, then given the migration's photographs after its uploads. */
async function withMigrated(app: Server, board: Board, addresses: string[]): Promise<{ id: string; ups: string[] }> {
  const ups: string[] = [];
  for (let i = 0; i < BOARD[board].uploads; i++) ups.push(await uploaded(app));
  const made = await app.inject({ method: 'POST', url: BOARD[board].route, payload: { ...(await BOARD[board].draft()), uploadIds: ups }, headers: me.headers });
  assert.equal(made.statusCode, 200, made.body);
  const { id } = made.json() as { id: string };
  for (const [i, url] of addresses.entries()) {
    await owner!.query(`INSERT INTO ${BOARD[board].child} (${BOARD[board].fk}, ordinal, url) VALUES ($1, $2, $3)`, [id, ups.length + i + 1, url]);
  }
  return { id, ups };
}

describe('H4i: an edit keeps the photographs the migration carried over, over HTTP', () => {
  for (const board of Object.keys(BOARD) as Board[]) {
    test(`${board}: the migrated photograph is KEPT, where the list puts it — first is the cover — and the detail reads back exactly what was sent`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      try {
        const old = MIGRATED(board);
        const { id, ups } = await withMigrated(app, board, [old]);
        const before = await detail(app, board, id);
        assert.deepEqual(before.map((p) => p.uploadId), [...ups, null], 'the fixture is not a migrated photograph behind the uploads');
        assert.equal(before[before.length - 1].url, old);
        // The migrated one moved to the FRONT: the cover every card shows.
        const wanted = [before[before.length - 1], ...before.slice(0, -1)];
        const put = await edit(app, board, id, { photos: asPhotos(wanted) });
        assert.equal(put.statusCode, 200, put.body);
        assert.deepEqual(await detail(app, board, id), wanted, 'the gallery is not the list that was sent, in its order');
      } finally { await app.close(); }
    });
  }

  // EACH BOARD MAPS THE DOOR'S ANSWERS ITS OWN WAY — a core switch and a route switch apiece — so each
  // is driven here, rather than the listing standing in for the other two.
  for (const board of Object.keys(BOARD) as Board[]) {
    test(`${board}: another row's address is photo_gone, an upload's address photo_has_upload, a capitalised repeat duplicate_photo, a keep on a create photo_gone — each by name, none changing anything`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      try {
        const { id, ups } = await withMigrated(app, board, [MIGRATED(`${board}-mine`)]);
        const other = await withMigrated(app, board, [MIGRATED(`${board}-other`)]);
        const otherOld = (await detail(app, board, other.id)).find((p) => p.uploadId === null)!.url;
        const mine = await detail(app, board, id);
        const before = await rows(board, id);
        const answers = [
          [asPhotos([...mine.slice(0, -1), { uploadId: null, url: otherOld }]), { status: 409, code: 'conflict', reason: 'photo_gone', field: 'photos' }],
          [[...asPhotos(mine.slice(1)), { keep: await publicUrl(ups[0]) }], { status: 409, code: 'conflict', reason: 'photo_has_upload', field: 'photos' }],
          [[...asPhotos(mine), { uploadId: ups[0].toUpperCase() }], { status: 422, code: 'duplicate_photo', field: 'photos' }],
        ] as const;
        for (const [photos, want] of answers) {
          assert.deepEqual(refusal(await edit(app, board, id, { photos })), want, want.code === 'conflict' ? want.reason : want.code);
          assert.deepEqual(await rows(board, id), before, `${JSON.stringify(want)}: a refused save changed the gallery`);
        }
        // THE SAME REPEAT THROUGH `uploadIds`, which reaches the old `_set` door — the one that would
        // store it twice. Through `photos` above, a keep sends the list to `_put`, which refuses a
        // repeat by itself, so that case alone cannot show core's check is there.
        const repeated = [ups[0], ups[0].toUpperCase(), ...ups.slice(1)];
        assert.deepEqual(refusal(await edit(app, board, id, { uploadIds: repeated })), { status: 422, code: 'duplicate_photo', field: 'uploadIds' });
        assert.deepEqual(await rows(board, id), before, 'an uploadIds repeat changed the gallery');
        const fresh: string[] = [];
        for (let i = 0; i < BOARD[board].uploads; i++) fresh.push(await uploaded(app));
        const repeatedCreate = await app.inject({ method: 'POST', url: BOARD[board].route, headers: me.headers,
          payload: { ...(await BOARD[board].draft()), uploadIds: [fresh[0], fresh[0].toUpperCase(), ...fresh.slice(1)] } });
        assert.deepEqual(refusal(repeatedCreate), { status: 422, code: 'duplicate_photo', field: 'uploadIds' }, 'a create');
        const created = await app.inject({ method: 'POST', url: BOARD[board].route, headers: me.headers,
          payload: { ...(await BOARD[board].draft()), photos: [...fresh.map((uploadId) => ({ uploadId })), { keep: otherOld }] } });
        assert.deepEqual(refusal(created), { status: 409, code: 'conflict', reason: 'photo_gone', field: 'photos' });
      } finally { await app.close(); }
    });
  }

  test('project: an upload\'s address sent as a keep is photo_has_upload, by name', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const base = { details: 'إنشاء مظلة سيارات حديد مع تركيب الإنارة', cityId: city, tradeIds: [trade] };
      const s1 = await uploaded(app);
      const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: me.headers,
        payload: { ...base, siteUploadIds: [s1], inspirationUploadIds: [] } });
      assert.equal(made.statusCode, 200, made.body);
      // Only a project a moderator refused is edited (0511), and the edit is a replacement: the same refusal, by the same name.
      await owner!.query("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [made.json().id]);
      const r = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${made.json().id}`, headers: me.headers,
        payload: { ...base, sitePhotos: [{ keep: await publicUrl(s1) }], inspirationUploadIds: [] } });
      assert.deepEqual(refusal(r), { status: 409, code: 'conflict', reason: 'photo_has_upload' });
      assert.equal((await owner!.query('SELECT count(*)::int AS n FROM requests WHERE replaces = $1', [made.json().id])).rows[0].n, 0,
        'a refused replacement left a project behind');
    } finally { await app.close(); }
  });

  test('property: an advertisement whose three photographs are ALL migrated saves with three keeps — the floor counts kept and new together — and two keeps is still refused by name', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const olds = [MIGRATED('floor'), MIGRATED('floor'), MIGRATED('floor')];
      // Made the way the loader leaves one: no upload anywhere, the floor deferred to COMMIT.
      await owner!.query('BEGIN');
      const id = (await owner!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, ad_license_number, ad_license_expiry)
         VALUES ($1, $2, 'فيلا من المنصة السابقة', 'villa', 'sale', 'sale', 300, '7000099999', (now() AT TIME ZONE 'Asia/Riyadh')::date + 200)
         RETURNING id`, [me.id, `h4i-floor-${process.pid}-${++seq}`])).rows[0].id as string;
      for (const [i, url] of olds.entries()) await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)', [id, i + 1, url]);
      await owner!.query('COMMIT');
      const before = await rows('property', id);
      assert.deepEqual(refusal(await edit(app, 'property', id, { photos: olds.slice(0, 2).map((keep) => ({ keep })) })),
        { status: 422, code: 'needs_photos', field: 'photos' });
      assert.deepEqual(await rows('property', id), before, 'a refused save changed the gallery');
      const three = await edit(app, 'property', id, { photos: olds.map((keep) => ({ keep })) });
      assert.equal(three.statusCode, 200, three.body);
      assert.deepEqual((await rows('property', id)).map((r) => [r.url, r.upload_id]), olds.map((u) => [u, null]));
      // Two kept and one new is three: the one let go is gone, the new one carries its upload.
      const fresh = await uploaded(app);
      const mixed = await edit(app, 'property', id, { photos: [{ keep: olds[2] }, { uploadId: fresh }, { keep: olds[0] }] });
      assert.equal(mixed.statusCode, 200, mixed.body);
      assert.deepEqual((await rows('property', id)).map((r) => [r.url, r.upload_id]),
        [[olds[2], null], [await publicUrl(fresh), fresh], [olds[0], null]]);
    } finally { await app.close(); }
  });

  test('THE REFUSALS: both fields or neither is 400; an echoed read entry is 400; another row\'s address is photo_gone; an upload\'s address is photo_has_upload; a capitalised repeat is duplicate_photo in EITHER field; a create keeps nothing — and not one of them changes the gallery', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const old = MIGRATED('mine');
      const { id, ups: [u1] } = await withMigrated(app, 'listing', [old]);
      const other = await withMigrated(app, 'listing', [MIGRATED('my-other')]);
      const otherOld = (await detail(app, 'listing', other.id)).find((p) => p.uploadId === null)!.url;
      // A stranger's listing with a migrated photograph of its own.
      const strangersOld = MIGRATED('stranger');
      await owner!.query('BEGIN');
      const theirs = (await owner!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group)
         VALUES ($1, $2, 'أسمنت الغريب للبيع', 'cement', 'sale', 'sale') RETURNING id`,
        [stranger, `h4i-theirs-${process.pid}-${++seq}`])).rows[0].id as string;
      await owner!.query('INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)', [theirs, strangersOld]);
      await owner!.query('COMMIT');
      const before = await rows('listing', id);
      const bad = (status: number, code: string) => async (gallery: Record<string, unknown>, why: string) => {
        const r = await edit(app, 'listing', id, gallery);
        assert.deepEqual([r.statusCode, r.json().error?.code], [status, code], `${why}: ${r.body}`);
        assert.deepEqual(await rows('listing', id), before, `${why}: a refused save changed the gallery`);
      };
      const invalid = bad(400, 'validation_failed');
      // EXACTLY ONE WAY: the route's oneOf, before core's own throw could be reached.
      await invalid({ uploadIds: [u1], photos: [{ uploadId: u1 }] }, 'both fields');
      await invalid({}, 'neither field');
      // THE READ SIDE'S ENTRIES ARE NOT A WRITE: each branch forbids the other keys.
      await invalid({ photos: [{ uploadId: u1, url: await publicUrl(u1) }] }, 'an echoed upload entry');
      await invalid({ photos: [{ uploadId: null, url: old }] }, 'an echoed migrated entry');
      await invalid({ photos: [{ uploadId: u1, keep: old }] }, 'one entry naming both');
      // The schema says first what the door says again: its strict id, the tables' length rule, a repeat it can see.
      await invalid({ photos: [{ uploadId: '-'.repeat(36) }] }, 'an id of hyphens');
      await invalid({ photos: [{ keep: `https://x.test/${'a'.repeat(800)}` }] }, 'an address longer than any image row holds');
      await invalid({ photos: [{ keep: '' }] }, 'an empty address');
      await invalid({ photos: [{ keep: old }, { keep: old }] }, 'the same keep twice');
      // BY NAME, each told as «close the form and open it again».
      for (const [url, whose] of [[otherOld, 'my other listing\'s'], [strangersOld, 'a stranger\'s']] as const) {
        const r = await edit(app, 'listing', id, { photos: [{ uploadId: u1 }, { keep: url }] });
        assert.deepEqual(refusal(r), { status: 409, code: 'conflict', reason: 'photo_gone', field: 'photos' }, whose);
        assert.deepEqual(await rows('listing', id), before, `${whose}: a refused keep changed the gallery`);
      }
      const hasUpload = await edit(app, 'listing', id, { photos: [{ keep: await publicUrl(u1) }, { keep: old }] });
      assert.deepEqual(refusal(hasUpload), { status: 409, code: 'conflict', reason: 'photo_has_upload', field: 'photos' });
      assert.deepEqual(await rows('listing', id), before);
      // A CAPITALISED REPEAT — `uniqueItems` compares strings and cannot see it — in either field.
      // Before H4i the `uploadIds` one answered 200 and stored the photograph twice.
      for (const [gallery, field] of [[{ photos: [{ uploadId: u1 }, { uploadId: u1.toUpperCase() }] }, 'photos'],
        [{ uploadIds: [u1, u1.toUpperCase()] }, 'uploadIds']] as const) {
        assert.deepEqual(refusal(await edit(app, 'listing', id, gallery)), { status: 422, code: 'duplicate_photo', field }, field);
        assert.deepEqual(await rows('listing', id), before, `${field}: a refused repeat changed the gallery`);
      }
      // A CREATE HOLDS NOTHING TO KEEP: the keep is photo_gone, and no listing is left behind.
      const count = async () => Number((await owner!.query('SELECT count(*) AS n FROM listings WHERE owner_id = $1', [me.id])).rows[0].n);
      const listings = await count();
      const created = await app.inject({ method: 'POST', url: BOARD.listing.route, headers: me.headers,
        payload: { ...(await BOARD.listing.draft()), photos: [{ uploadId: await uploaded(app) }, { keep: old }] } });
      assert.deepEqual(refusal(created), { status: 409, code: 'conflict', reason: 'photo_gone', field: 'photos' });
      assert.equal(await count(), listings, 'a refused create left a listing behind');
      // A create through `photos` with uploads alone is the same create as through `uploadIds`.
      const plain = await app.inject({ method: 'POST', url: BOARD.listing.route, headers: me.headers,
        payload: { ...(await BOARD.listing.draft()), photos: [{ uploadId: await uploaded(app) }] } });
      assert.equal(plain.statusCode, 200, plain.body);
    } finally { await app.close(); }
  });

  test('ad: the ceiling of four counts kept and new together', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const olds = [MIGRATED('ad-cap'), MIGRATED('ad-cap')];
      const { id, ups } = await withMigrated(app, 'ad', olds);
      const more = [await uploaded(app), await uploaded(app)];
      const five = [...olds.map((keep) => ({ keep })), ...[...ups, ...more].map((uploadId) => ({ uploadId }))];
      assert.equal(five.length, 5);
      const r = await edit(app, 'ad', id, { photos: five });
      assert.deepEqual([r.statusCode, r.json().error.code], [400, 'validation_failed'], r.body);
      const four = await edit(app, 'ad', id, { photos: five.slice(0, 4) });
      assert.equal(four.statusCode, 200, four.body);
      assert.equal((await rows('ad', id)).length, 4);
    } finally { await app.close(); }
  });

  test('ONE ADDRESS HELD TWICE (rev, H4i (i)): keeping it twice is refused, and keeping it once — as the app sends it — saves one', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const old = MIGRATED('twice');
      const { id, ups: [u1] } = await withMigrated(app, 'listing', [old, old]);
      const before = await detail(app, 'listing', id);
      assert.deepEqual(before.map((p) => [p.uploadId, p.url]), [[u1, await publicUrl(u1)], [null, old], [null, old]],
        'the fixture does not hold the address twice');
      const twice = await edit(app, 'listing', id, { photos: asPhotos(before) });
      assert.deepEqual([twice.statusCode, twice.json().error.code], [400, 'validation_failed'], twice.body);
      // The app drops the later repeats when it builds the form (H4i-2).
      const once = await edit(app, 'listing', id, { photos: [{ uploadId: u1 }, { keep: old }] });
      assert.equal(once.statusCode, 200, once.body);
      assert.deepEqual((await detail(app, 'listing', id)).map((p) => [p.uploadId, p.url]), [[u1, await publicUrl(u1)], [null, old]]);
    } finally { await app.close(); }
  });

  test('project: each gallery keeps its OWN migrated photographs in its own order, each named its own way; a site photograph cannot reappear in the inspiration gallery; one address in both is a repeat', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const base = { details: 'ترميم واجهة المنزل الخارجية مع تغيير البلاط والدهان', cityId: city, tradeIds: [trade] };
      const s1 = await uploaded(app), i1 = await uploaded(app);
      const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: me.headers,
        payload: { ...base, siteUploadIds: [s1], inspirationUploadIds: [i1] } });
      assert.equal(made.statusCode, 200, made.body);
      // Only a project a moderator refused is edited (0511), and every successful save is a REPLACEMENT: a new project with a new
      // id, which this test follows, refused again by a moderator before the next save.
      let id = (made.json() as { id: string }).id;
      const refuse = () => owner!.query("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [id]);
      await refuse();
      const oldSite = MIGRATED('site'), oldIdea = MIGRATED('idea');
      await owner!.query("INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES ($1, 'site', 2, $2), ($1, 'inspiration', 2, $3)",
        [id, oldSite, oldIdea]);
      const read = async () => {
        const r = await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: me.headers });
        assert.equal(r.statusCode, 200, r.body);
        return r.json() as { sitePhotos: Photo[]; inspirationPhotos: Photo[] };
      };
      const patch = async (gallery: Record<string, unknown>) => {
        const r = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers, payload: { ...base, ...gallery } });
        if (r.statusCode === 200) { id = r.json().id as string; await refuse(); }
        return r;
      };
      const d = await read();
      assert.deepEqual([d.sitePhotos.map((p) => p.uploadId), d.inspirationPhotos.map((p) => p.uploadId)], [[s1, null], [i1, null]]);
      // Each migrated one moved to the front of its own gallery.
      const site = [d.sitePhotos[1], d.sitePhotos[0]], ideas = [d.inspirationPhotos[1], d.inspirationPhotos[0]];
      const kept = await patch({ sitePhotos: asPhotos(site), inspirationPhotos: asPhotos(ideas) });
      assert.equal(kept.statusCode, 200, kept.body);
      assert.deepEqual(await read().then((x) => [x.sitePhotos, x.inspirationPhotos]), [site, ideas]);
      const photos = async () => (await owner!.query(
        'SELECT kind::text, ordinal, url, upload_id FROM request_photos WHERE request_id = $1 ORDER BY kind, ordinal', [id])).rows;
      const before = await photos();
      // The site's address in the inspiration gallery: the door keeps the kinds apart. No field —
      // the door does not say which gallery, and naming one would be a guess.
      const crossed = await patch({ sitePhotos: [{ uploadId: s1 }], inspirationPhotos: [{ keep: oldSite }, { uploadId: i1 }] });
      assert.deepEqual(refusal(crossed), { status: 409, code: 'conflict', reason: 'photo_gone' });
      // One address in both galleries is one photograph twice: the reference gallery's repeat (the
      // site's came first), named the way this body named it (15 Nov 2026: the form turns it red).
      const both = await patch({ sitePhotos: [{ keep: oldSite }], inspirationPhotos: [{ keep: oldSite }] });
      assert.deepEqual(refusal(both), { status: 422, code: 'duplicate_photo', field: 'inspirationPhotos' });
      // Each gallery named exactly one way, and the two ways are per gallery.
      for (const [gallery, why] of [[{ siteUploadIds: [s1], sitePhotos: [{ uploadId: s1 }], inspirationUploadIds: [i1] }, 'site named twice'],
        [{ sitePhotos: asPhotos(site) }, 'inspiration named neither way']] as const) {
        const r = await patch(gallery);
        assert.deepEqual([r.statusCode, r.json().error.code], [400, 'validation_failed'], why);
      }
      assert.deepEqual(await photos(), before, 'a refused save changed a gallery');
      // Mixed is allowed — the site by its uploads (so its migrated photograph goes), the inspiration kept.
      const mixed = await patch({ siteUploadIds: [s1], inspirationPhotos: asPhotos(ideas) });
      assert.equal(mixed.statusCode, 200, mixed.body);
      assert.deepEqual(await read().then((x) => [x.sitePhotos.map((p) => p.url), x.inspirationPhotos]), [[await publicUrl(s1)], ideas]);
    } finally { await app.close(); }
  });
});

describe('H4i-1c: a malformed id is refused by the schema for a signed-in caller — never a 500', () => {
  test('on a path, in a body list, in a project gallery: 400 validation_failed, where the loose pattern let the uuid cast answer 500', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const hyphens = '-'.repeat(36), hex = 'a'.repeat(36);
      const answers = [
        await app.inject({ method: 'GET', url: `/api/v1/me/listings/${hex}`, headers: me.headers }),
        await app.inject({ method: 'POST', url: BOARD.listing.route, headers: me.headers,
          payload: { ...(await BOARD.listing.draft()), uploadIds: [hyphens] } }),
        await app.inject({ method: 'POST', url: '/api/v1/requests', headers: me.headers,
          payload: { details: 'تركيب مكيفات سبليت لثلاث غرف مع التمديدات', cityId: city, siteUploadIds: [hex], inspirationUploadIds: [] } }),
      ];
      for (const r of answers) assert.deepEqual([r.statusCode, r.json().error?.code], [400, 'validation_failed'], r.body);
    } finally { await app.close(); }
  });
});
