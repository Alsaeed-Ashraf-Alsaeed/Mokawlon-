// منصة مقاولون — a publisher posts a sponsored announcement (I3), and edits it (I4).
//
// The READ side is `ads.ts`, which reads the live board. This module writes, and it is the
// first thing in the codebase that does: until now only the ETL ever made a `sponsored_ads`
// row.
//
// It is the third of a family — `listing-write.ts`, `property-write.ts`, this — and the
// SHAPE is deliberately the same. What differs is small and worth naming up front, because
// each difference is a thing the other two do that this must not:
//
//   * THE OWNER COLUMN IS `publisher_id`, not `owner_id`. Every policy on this table and both
//     doors say so.
//   * THERE IS NO CATALOGUE PAIR TO CHECK. A listing's category must admit its offer and a
//     property's type must admit its offer; an announcement has a `kind` (offering/seeking)
//     and a list of trades, and no pair rule between them.
//   * THERE IS NO PHOTO FLOOR. An announcement with no pictures is allowed — `sponsored_ads`
//     carries no floor trigger, unlike the other two — so the row and its pictures do NOT
//     have to go in one transaction for that reason. They still do, because a refused save
//     must leave nothing.
//   * THE PRICE IS NOT WRITTEN. `price` is `GENERATED ALWAYS AS (parse_loose_price(price_text))
//     STORED` (0100), so a client sends TEXT and the database derives the number — «١٢٥٠ ريال
//     قابل للتفاوض» becomes 1250.00 without anybody parsing it here. The app role holds no
//     grant on `price` and needs none. Measured before writing this, because the grant list
//     looks identical to a deliberate lock and is not one.
//   * THE TRADES ARE WRITTEN DIRECTLY, not through a door. `sponsored_ad_trades` carries no
//     upload and no secret: its `_own` policy (0240) scopes writes to the parent's publisher,
//     so RLS is the whole guard and a definer would add nothing.

import type { Queryer } from './properties.ts';
import { slugFor } from './auth.ts';

/** What a client may send. Anything else is the database's or a trigger's to decide. */
export interface AdDraft {
  title: string;
  details?: string;
  kind: 'offering' | 'seeking';
  contactPhone?: string | null;
  cityId?: number | null;
  districtId?: number | null;
  locationUrl?: string;
  /** Free text. The numeric `price` is derived from this by the database, never sent. */
  priceText?: string;
  /** Trade ids from the catalogue, at most three — `ordinal BETWEEN 1 AND 3` (0100). */
  tradeIds?: number[];
  /** At most four — `ordinal BETWEEN 1 AND 4` (0100). None is allowed. */
  uploadIds: string[];
}

export type Refusal =
  | 'unknown_city' | 'unknown_trade' | 'too_many_trades' | 'duplicate_trade'
  | 'unknown_photo' | 'too_many_photos';

export type CreateOutcome = { outcome: 'created'; id: string; slug: string } | { outcome: Refusal };
export type EditOutcome = { outcome: 'saved'; status: string } | { outcome: Refusal | 'unknown' };

const SLUG_ATTEMPTS = 3;
const MAX_TRADES = 3;
const MAX_PHOTOS = 4;

interface Checked { cityId: number | null; regionId: number | null; tradeIds: number[] }

/** Everything a create and an edit ask in common, in one place and in one order. */
async function check(tx: Queryer, draft: AdDraft): Promise<Checked | { refusal: Refusal }> {
  // A place is a real city with its own region, and a district of that city. `city_id` and
  // `region_id` are a composite foreign key, so the region is read rather than asked for.
  let cityId: number | null = null, regionId: number | null = null;
  if (draft.cityId !== undefined && draft.cityId !== null) {
    const { rows: [city] } = await tx.query(
      'SELECT region_id FROM cities WHERE id = $1 AND NOT is_region', [draft.cityId]);
    if (!city) return { refusal: 'unknown_city' };
    cityId = draft.cityId; regionId = Number(city.region_id);
  }
  if (draft.districtId !== undefined && draft.districtId !== null) {
    if (cityId === null) return { refusal: 'unknown_city' };
    const { rows: [d] } = await tx.query(
      'SELECT 1 AS ok FROM districts WHERE id = $1 AND city_id = $2', [draft.districtId, cityId]);
    if (!d) return { refusal: 'unknown_city' };
  }

  // THE TRADES. A repeat is REFUSED, not collapsed — and the first version collapsed it.
  //
  // `mokawlon-a0` measured the two doors disagreeing about what a repeat MEANS: the HTTP
  // schema's `uniqueItems` made `[x,x]` a 400, while core silently de-duplicated it and
  // created the announcement. Worse, core de-duplicated BEFORE counting, so `[x,x,x,x]` was
  // one trade to core and four to the schema. AGENTS.md specifies both doors as live — the
  // website's server code calls core in-process with no HTTP hop — so that is two answers to
  // one input, waiting for the first webapp caller.
  //
  // Refusing is the right half to keep. A client sending the same trade twice has made a
  // mistake, and silently accepting a corrected version of what somebody sent is the shape
  // `a-schema-that-strips-cannot-refuse` warns about. The count is taken on what was SENT.
  const tradeIds = draft.tradeIds ?? [];
  if (new Set(tradeIds).size !== tradeIds.length) return { refusal: 'duplicate_trade' };
  if (tradeIds.length > MAX_TRADES) return { refusal: 'too_many_trades' };
  if (tradeIds.length > 0) {
    const { rows } = await tx.query(
      'SELECT id FROM trades WHERE id = ANY($1::smallint[])', [tradeIds]);
    // The foreign key would refuse an unknown id with a 23503; asking first gives it a name.
    if (rows.length !== tradeIds.length) return { refusal: 'unknown_trade' };
  }
  if (draft.uploadIds.length > MAX_PHOTOS) return { refusal: 'too_many_photos' };
  return { cityId, regionId, tradeIds };
}

/** The columns a client may set, in one place, so the create and the edit cannot drift apart. */
const WRITTEN = `title = $2, details = $3, kind = $4::ad_kind, contact_phone = $5,
                 city_id = $6, region_id = $7, district_id = $8, location_url = $9,
                 price_text = $10`;
const values = (draft: AdDraft, c: Checked): unknown[] => [
  draft.title, draft.details ?? '', draft.kind, draft.contactPhone ?? null,
  c.cityId, c.regionId, draft.districtId ?? null, draft.locationUrl ?? '',
  draft.priceText ?? '',
];

/** The trades, replaced wholesale — the same rule the pictures follow. */
async function setTrades(tx: Queryer, id: string, tradeIds: number[]): Promise<void> {
  await tx.query('DELETE FROM sponsored_ad_trades WHERE ad_id = $1', [id]);
  if (tradeIds.length === 0) return;
  await tx.query(
    `INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal)
     SELECT $1, t.id, t.n::smallint FROM unnest($2::smallint[]) WITH ORDINALITY AS t(id, n)`,
    [id, tradeIds]);
}

/** The pictures, through the door (0251). Returns the refusal, or null when they are set. */
async function setPhotos(tx: Queryer, id: string, uploadIds: string[]): Promise<Refusal | null> {
  const { rows: [set] } = await tx.query(
    'SELECT outcome, photos FROM ad_photos_set($1, $2::uuid[])', [id, uploadIds]);
  switch (set?.outcome) {
    case 'set': return null;
    case 'unknown_photo': return 'unknown_photo';
    case 'too_many_photos': return 'too_many_photos';
    // The announcement was read or made by this same transaction, so `unknown` is not
    // reachable through either route — handled because the door may answer it.
    case 'unknown': return 'unknown_photo';
    default: throw new Error(`ad_photos_set answered '${String(set?.outcome)}'`);
  }
}

/**
 * I3. One transaction: the row, then its trades, then its pictures.
 *
 * The address is minted here from the title, the way a registration mints one from the name
 * (`slugFor`), and a taken one is tried again inside a savepoint because the refusal aborts
 * whatever it runs in.
 */
export async function createAd(
  tx: Queryer, draft: AdDraft, mint: () => string = () => crypto.randomUUID(),
): Promise<CreateOutcome> {
  const c = await check(tx, draft);
  if ('refusal' in c) return { outcome: c.refusal };

  // EVERYTHING FROM HERE IS ONE UNIT. The row goes in before its children — it has to, they
  // reference it — so a refusal after the insert would leave a half-made announcement.
  await tx.query('SAVEPOINT ad_write');
  let made: { id: string; slug: string } | null = null;
  for (let attempt = 1; made === null; attempt++) {
    await tx.query('SAVEPOINT ad_address');
    try {
      const slug = slugFor(draft.title, mint());
      const { rows: [row] } = await tx.query(
        `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, contact_phone,
                                    city_id, region_id, district_id, location_url, price_text)
         VALUES (app_account_id(), $1, $2, $3, $4::ad_kind, $5, $6, $7, $8, $9, $10)
         RETURNING id, slug`,
        [slug, ...values(draft, c)]);
      made = { id: String(row.id), slug: String(row.slug) };
      await tx.query('RELEASE SAVEPOINT ad_address');
    } catch (err) {
      await tx.query('ROLLBACK TO SAVEPOINT ad_address');
      const message = err instanceof Error ? err.message : '';
      // A taken address, from this table or from a retired one somebody else holds (0170).
      const taken = /sponsored_ads_slug_key|legacy_slugs_reserved/.test(message);
      if (attempt >= SLUG_ATTEMPTS || !taken) throw err;
    }
  }

  await setTrades(tx, made.id, c.tradeIds);
  if (draft.uploadIds.length > 0) {
    const refusal = await setPhotos(tx, made.id, draft.uploadIds);
    if (refusal) {
      await tx.query('ROLLBACK TO SAVEPOINT ad_write');
      return { outcome: refusal };
    }
  }
  await tx.query('RELEASE SAVEPOINT ad_write');
  return { outcome: 'created', ...made };
}

/**
 * I4. An edit sends the announcement as it now stands — every field, the trades and the
 * pictures as lists — so this REPLACES rather than patches.
 *
 * AN EDIT SENDS IT BACK FOR REVIEW, and that is the database's doing: `trg_sponsored_ads_publish`
 * resets `status` to pending on any change outside its exemption list. The caller is TOLD the
 * new status rather than left to assume the announcement is still on the strip.
 */
export async function editAd(tx: Queryer, id: string, draft: AdDraft): Promise<EditOutcome> {
  const c = await check(tx, draft);
  if ('refusal' in c) return { outcome: c.refusal };

  await tx.query('SAVEPOINT ad_edit');
  // THE WHERE CARRIES THE PUBLISHER AS WELL AS THE POLICY. `sponsored_ads_own` refuses
  // another account's row today and this clause is redundant — disclosed, not hidden, the
  // same as on the other two doors. It stays because the ALL policy is the layer that grows,
  // and `sponsored_ads_board` already carries the `app_is_moderator()` arm it does not.
  const { rows: [row] } = await tx.query(
    `UPDATE sponsored_ads SET ${WRITTEN}
      WHERE id = $1 AND publisher_id = app_account_id() AND deleted_at IS NULL
      RETURNING status::text AS status`,
    [id, ...values(draft, c)]);
  if (!row) {
    await tx.query('ROLLBACK TO SAVEPOINT ad_edit');
    return { outcome: 'unknown' };
  }

  await setTrades(tx, id, c.tradeIds);
  const refusal = await setPhotos(tx, id, draft.uploadIds);
  if (refusal) {
    await tx.query('ROLLBACK TO SAVEPOINT ad_edit');
    return { outcome: refusal };
  }
  await tx.query('RELEASE SAVEPOINT ad_edit');
  return { outcome: 'saved', status: String(row.status) };
}
