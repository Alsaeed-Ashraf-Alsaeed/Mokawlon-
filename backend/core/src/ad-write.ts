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
//   * THE TRADES GO THROUGH A DOOR, `ad_trades_set` (0347, W-13c). They carry no upload and no
//     secret, and `_own` (0240) scopes a write to the parent's publisher — but a changed list
//     sends an approved announcement back for review, as a changed word does, and that is a
//     write to `status`, which this role does not hold and must not.

import { historyPage, inOrder, type HistoryTab } from './queue-history.ts';
import type { Queryer } from './properties.ts';
import { slugFor } from './auth.ts';
import { moderationState } from './moderation-state.ts';
import { requireNafath } from './nafath.ts';
import { RUN_ENDED_SQL } from './listing-write.ts';
import { BadCursorError, afterNewest, cursorFor } from './cursor.ts';
import {
  photoList, keeps, uploadIdsOf, putJson, repeatsAPhoto, type DraftPhoto, type KeepRefusal,
} from './photo-list.ts';
export { BadCursorError };

/** A page of the owner's own list: its rows, and the cursor for the next page, null after the last. */
export interface Page<T> { items: T[]; nextCursor: string | null }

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
  /** At most four — `ordinal BETWEEN 1 AND 4` (0100). None is allowed. Exactly one of this and `photos`. */
  uploadIds?: string[];
  /** One ordered list of uploads and kept addresses (H4i, 0302): an edit keeping a migrated photograph. */
  photos?: DraftPhoto[];
}

export type Refusal =
  | 'unknown_city' | 'unknown_trade' | 'too_many_trades' | 'duplicate_trade' | 'trade_retired'
  | 'unknown_photo' | 'too_many_photos' | KeepRefusal;

export type CreateOutcome = { outcome: 'created'; id: string; slug: string } | { outcome: Refusal };
export type EditOutcome = { outcome: 'saved'; status: string } | { outcome: Refusal | 'unknown' };

const SLUG_ATTEMPTS = 3;
const MAX_TRADES = 3;
const MAX_PHOTOS = 4;

interface Checked { cityId: number | null; regionId: number | null; tradeIds: number[] }

/** Everything a create and an edit ask in common, in one place and in one order. */
async function check(tx: Queryer, draft: AdDraft): Promise<Checked | { refusal: Refusal }> {
  // A place is a city of the catalogue, a region's own entry included (the owner, 22 October 2026: it is
  // the region's seat, as both apps' pickers offer it), and a district of that city. `city_id` and
  // `region_id` are a composite foreign key, so the region is read rather than asked for.
  let cityId: number | null = null, regionId: number | null = null;
  if (draft.cityId !== undefined && draft.cityId !== null) {
    const { rows: [city] } = await tx.query(
      'SELECT region_id FROM cities WHERE id = $1', [draft.cityId]);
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
      'SELECT id, retired FROM trades WHERE id = ANY($1::smallint[])', [tradeIds]);
    // The foreign key would refuse an unknown id with a 23503; asking first gives it a name.
    if (rows.length !== tradeIds.length) return { refusal: 'unknown_trade' };
    // A trade the app no longer offers (0575, legal issue 19: «عامل»); the trigger under it says the same.
    if (rows.some((r) => r.retired === true)) return { refusal: 'trade_retired' };
  }
  // KEPT AND NEW TOGETHER (H4i). Unreachable over HTTP — `maxItems` refuses a fifth first — and both
  // doors refuse a fifth by themselves, so a version counting uploads alone gives the same answer
  // everywhere: an equivalent mutant, measured. It is here to refuse before the row is written.
  if (photoList(draft).length > MAX_PHOTOS) return { refusal: 'too_many_photos' };
  if (repeatsAPhoto(photoList(draft))) return { refusal: 'duplicate_photo' };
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

/**
 * The trades, replaced wholesale — the same rule the pictures follow, and through a door for the
 * same reason (0347): a changed list goes back for review. `check` has refused every list the door
 * would, by the same names, and the row is the caller's, so anything but `set` is a defect here.
 */
async function setTrades(tx: Queryer, id: string, tradeIds: number[]): Promise<void> {
  const { rows: [r] } = await tx.query('SELECT ad_trades_set($1, $2::smallint[]) AS outcome', [id, tradeIds]);
  if (r?.outcome !== 'set') throw new Error(`ad_trades_set answered '${String(r?.outcome)}'`);
}

/**
 * The pictures, through the door: `ad_photos_set` (0251) for uploads alone, and `ad_photos_put`
 * (0302) when the list keeps a migrated photograph's address. Returns the refusal, or null when
 * they are set.
 */
async function setPhotos(tx: Queryer, id: string, list: DraftPhoto[]): Promise<Refusal | null> {
  const { rows: [set] } = keeps(list)
    ? await tx.query('SELECT outcome, photos FROM ad_photos_put($1, $2::jsonb)', [id, putJson(list)])
    : await tx.query('SELECT outcome, photos FROM ad_photos_set($1, $2::uuid[])', [id, uploadIdsOf(list)]);
  switch (set?.outcome) {
    case 'set': return null;
    case 'unknown_photo': return 'unknown_photo';
    case 'too_many_photos': return 'too_many_photos';
    // Only `ad_photos_put` answers these (see `property-write.ts`).
    case 'photo_gone': return 'photo_gone';
    case 'photo_has_upload': return 'photo_has_upload';
    case 'duplicate_photo': return 'duplicate_photo';
    // The announcement was read or made by this same transaction, so `unknown` is not
    // reachable through either route — handled because the door may answer it.
    case 'unknown': return 'unknown_photo';
    default: throw new Error(`the ad photo door answered '${String(set?.outcome)}'`);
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
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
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
  if (photoList(draft).length > 0) {
    const refusal = await setPhotos(tx, made.id, photoList(draft));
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
 * resets `status` to pending on any change outside its exemption list, and the trades' and the
 * gallery's doors do the same when their lists change (0347, W-13c). The caller is TOLD the new
 * status — read once all three have run — rather than left to assume the announcement is still
 * on the strip.
 */
export async function editAd(tx: Queryer, id: string, draft: AdDraft): Promise<EditOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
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
      RETURNING id`,
    [id, ...values(draft, c)]);
  if (!row) {
    await tx.query('ROLLBACK TO SAVEPOINT ad_edit');
    return { outcome: 'unknown' };
  }

  await setTrades(tx, id, c.tradeIds);
  const refusal = await setPhotos(tx, id, photoList(draft));
  if (refusal) {
    await tx.query('ROLLBACK TO SAVEPOINT ad_edit');
    return { outcome: refusal };
  }
  await tx.query('RELEASE SAVEPOINT ad_edit');
  // AFTER the trades and the gallery, either of which may send the announcement back (0347).
  const { rows: [now] } = await tx.query('SELECT status::text AS status FROM sponsored_ads WHERE id = $1', [id]);
  return { outcome: 'saved', status: String(now.status) };
}

// ---------------------------------------------------------------------------------------
// I5–I11 — the announcement's life after it is posted (batch 27)

export type ActiveOutcome = { outcome: 'saved'; isActive: boolean } | { outcome: 'unknown' | 'run_ended' };

/**
 * I5. Pausing an announcement, or switching it back on.
 *
 * NOT AN EDIT: `is_active` is on `trg_sponsored_ads_publish`'s exemption list, so a publisher
 * pausing their advertisement keeps the approval they waited for.
 *
 * AND THERE IS NO SECOND FIELD. Its siblings take `dealStatus` too — a listing is sold, a
 * property is closed — and `sponsored_ads` has no such column. A paid placement is on or off.
 * There is no licence to have lapsed, as a property's can.
 *
 * SWITCHING ON AN ENDED RUN IS REFUSED (`run_ended`, rev11's S-a on SWITCH-RUN: N1's loop, on the third switch). It
 * answered 200, `sponsored_ads_live` still hid the ad, and `retire_expired_ads` switched it off again at the next sweep.
 * The predicate is that sweep's (0349) less `is_active`, `RUN_ENDED_SQL`, in the UPDATE's own WHERE, so nothing is
 * written; which of the two a row-less answer was is asked of the same row after it, as `setAvailability` does. Its
 * way back is the renewal (I12), never an edit (owner, 30 Oct 2026), so the route answers it with a code of its own.
 */
export async function setAdActive(tx: Queryer, id: string, isActive: boolean): Promise<ActiveOutcome> {
  // 0498: switching an ad back on puts it back before the public, so it asks for Nafath first; switching it off never does.
  if (isActive) await requireNafath(tx);
  // THE PUBLISHER CLAUSE IS REDUNDANT TODAY and is kept, same as in `editAd` and both sibling
  // modules: `sponsored_ads_own` is the only policy governing an UPDATE here and it already
  // refuses another account's row, so a mutant removing this survives. Disclosed rather than
  // hidden — and it came to light late, because until batch 27 NO TEST HAD EVER TRIED TO
  // PAUSE SOMEBODY ELSE'S ANNOUNCEMENT. The mutant surviving was correct; the missing case
  // was the real gap, and it is pinned now.
  const { rows: [row] } = await tx.query(
    `UPDATE sponsored_ads SET is_active = $2
      WHERE id = $1 AND publisher_id = app_account_id() AND deleted_at IS NULL
        AND NOT ($2::boolean AND ${RUN_ENDED_SQL})
      RETURNING is_active`, [id, isActive]);
  if (row) return { outcome: 'saved', isActive: row.is_active === true };
  if (isActive) {
    const { rows: [ended] } = await tx.query(
      `SELECT 1 FROM sponsored_ads WHERE id = $1 AND publisher_id = app_account_id() AND deleted_at IS NULL AND ${RUN_ENDED_SQL}`, [id]);
    if (ended) return { outcome: 'run_ended' };
  }
  return { outcome: 'unknown' };
}

/** I6. Off the strip for good, and its pictures let go with it (0252). */
export async function withdrawAd(tx: Queryer, id: string): Promise<'withdrawn' | 'unknown'> {
  const { rows: [r] } = await tx.query('SELECT ad_withdraw($1) AS outcome', [id]);
  if (r?.outcome !== 'withdrawn' && r?.outcome !== 'unknown') {
    throw new Error(`ad_withdraw answered '${String(r?.outcome)}'`);
  }
  return r.outcome;
}

/**
 * I12. An approved announcement whose run has ENDED runs again: back for review with no run held, switched on, its
 * place in the strip kept, and the new thirty days given at APPROVAL (owner, 30 Oct 2026; 0349). Not an edit — nothing
 * is sent and nothing it says changes. Anything but approved-and-ended is `not_renewable`: pending (renewed already, or
 * an edit waiting), rejected, still running, or never expiring.
 */
export async function renewAd(tx: Queryer, id: string): Promise<'renewed' | 'not_renewable' | 'unknown'> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  const { rows: [r] } = await tx.query('SELECT ad_renew($1) AS outcome', [id]);
  if (r?.outcome !== 'renewed' && r?.outcome !== 'not_renewable' && r?.outcome !== 'unknown') {
    throw new Error(`ad_renew answered '${String(r?.outcome)}'`);
  }
  return r.outcome;
}

/** One of the caller's own announcements, in whatever state it is in. */
/// A photograph beside the upload behind it (H4f-1): I4 replaces the announcement, so the edit form
/// needs both. `uploadId` null is one the migration carried over as an address, which an edit keeps
/// as `{keep: url}` in its ordered `photos` (H4i, 0302) — the shape H4a and H4e-1 set.
export interface MyAdPhoto { uploadId: string | null; url: string }
export interface MyAd {
  id: string;
  slug: string;
  title: string;
  details: string;
  kind: string;
  priceText: string;
  price: number | null;
  status: string;
  reviewNote: string;
  isActive: boolean;
  ownerVisible: boolean;
  cityId: number | null;
  tradeIds: number[];
  photos: MyAdPhoto[];
  /** VIEW-COUNTS: the strip's counter (`content_view_counts`, I7), 0 when nobody has counted one. */
  views: number;
  postedAt: string;
  expiresAt: string | null;
  /**
   * The number on the advert, E.164, or null for none: the publisher's own, for the edit form, which sends it back
   * (W-5b). It is the number the live page dials (I2 publishes it), never the login number.
   */
  contactPhone: string | null;
  /** TAKEDOWN-RO (0384): hidden by a report's takedown — kept in its owner's list, read-only («أُخفي بعد مراجعة بلاغ»).
   *  Only the list reads it; the one-row read takes no hidden row, so there it is always false. */
  takenDown: boolean;
  /**
   * The publisher's display name (owner, 25 Nov 2026, item 37: «the advertiser's real display name everywhere»): on `/me/ads` and
   * the one-row read it is the caller's own, read from their own account row; on the queue it is the row's publisher, as it
   * always was. '' for an account with no name.
   */
  publisherName: string;
}

/** The columns `/me/ads` and the queue both read. The app role cannot SELECT
 *  `legacy_key`, `legacy_contact_phone` or `location_raw` at all (0100), so `SELECT *` fails. */
const AD_COLUMNS = `a.id, a.slug, a.title, a.details, a.kind::text AS kind, a.price_text,
            a.price, a.status::text AS status, a.review_note, a.is_active, a.owner_visible,
            a.city_id, a.posted_at, a.expires_at, a.contact_phone,
            coalesce((SELECT json_agg(json_build_object('uploadId', i.upload_id, 'url', i.url) ORDER BY i.ordinal)
                        FROM sponsored_ad_images i WHERE i.ad_id = a.id), '[]'::json) AS photos,
            coalesce((SELECT array_agg(t.trade_id ORDER BY t.ordinal)
                        FROM sponsored_ad_trades t WHERE t.ad_id = a.id), '{}') AS trade_ids,
            COALESCE((SELECT v.views FROM content_view_counts v WHERE v.target = 'sponsoredAd' AND v.content_id = a.id), 0) AS views`;

const myAd = (r: Record<string, unknown>): MyAd => ({
  id: String(r.id),
  slug: String(r.slug),
  title: String(r.title),
  details: String(r.details ?? ''),
  kind: String(r.kind),
  priceText: String(r.price_text ?? ''),
  price: r.price === null || r.price === undefined ? null : Number(r.price),
  status: String(r.status),
  reviewNote: String(r.review_note ?? ''),
  isActive: r.is_active === true,
  ownerVisible: r.owner_visible === true,
  cityId: r.city_id === null || r.city_id === undefined ? null : Number(r.city_id),
  tradeIds: ((r.trade_ids as number[] | null) ?? []).map(Number),
  photos: ((r.photos as { uploadId: string | null; url: string }[] | null) ?? [])
    .map((p) => ({ uploadId: p.uploadId === null ? null : String(p.uploadId), url: String(p.url) })),
  views: Number(r.views ?? 0),
  postedAt: new Date(r.posted_at as string).toISOString(),
  expiresAt: r.expires_at === null || r.expires_at === undefined
    ? null : new Date(r.expires_at as string).toISOString(),
  contactPhone: r.contact_phone === null || r.contact_phone === undefined ? null : String(r.contact_phone),
  takenDown: r.taken_down === true,
  publisherName: String(r.publisher_name ?? '').trim(),
});

/**
 * The caller's own display name, for the lists that answer only their own adverts (`accounts_read`'s own-row arm). Looked up on
 * `app_account_id()`, not on the row's `publisher_id`: both doors already hold `a.publisher_id = app_account_id()`, so it is the same name,
 * and an uncorrelated lookup is an InitPlan run once for the page, where a correlated one runs the row policy once per row
 * (`ad-own-name-plan.db.test.ts`).
 */
const OWN_NAME = `(SELECT p.name FROM accounts p WHERE p.id = app_account_id()) AS publisher_name`;

/**
 * I8. NOT the live strip — the whole point is the rows that are not live: pending, rejected
 * with the moderator's note, paused, or past their run.
 *
 * PAGED (MINE-CURSOR): fifty at most to a page, newest first, and the next page by cursor.ts's keyset cursor on
 * `(posted_at, id)` (afterNewest), minted from the stored key (`sort_key`). Rows past the fiftieth were reachable
 * nowhere, on either front end.
 *
 * TAKEDOWN-RO (0384): one a report's takedown hid stays here, `takenDown`, in its place in the order; one the owner
 * withdrew does not. It is read-only: myAd_ and every write door take only a row with no `deleted_at`.
 */
export async function myAds(
  tx: Queryer, opts: { cursor?: string | null; limit?: number } = {},
): Promise<Page<MyAd>> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 50);
  const after = afterNewest(opts.cursor, 'I8');
  const { rows } = await tx.query(
    `SELECT ${AD_COLUMNS}, ${OWN_NAME}, a.deleted_at IS NOT NULL AS taken_down, a.posted_at::text AS sort_key FROM sponsored_ads a
      WHERE a.publisher_id = app_account_id()
        AND (a.deleted_at IS NULL OR my_content_taken_down('sponsoredAd', a.id, a.deleted_at))
        AND ($2::uuid IS NULL OR (a.posted_at, a.id) < ($3::timestamptz, $2::uuid))
      ORDER BY a.posted_at DESC, a.id DESC
      LIMIT $1`, [limit + 1, after?.id ?? null, after?.key ?? null]);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { items: page.map(myAd), nextCursor: rows.length > limit && last ? cursorFor(last, 'I8') : null };
}

/** I9. One of the caller's own, by id. `null` is "not yours or not there" — one answer. */
export async function myAd_(tx: Queryer, id: string): Promise<MyAd | null> {
  const { rows: [row] } = await tx.query(
    `SELECT ${AD_COLUMNS}, ${OWN_NAME} FROM sponsored_ads a
      WHERE a.id = $1 AND a.publisher_id = app_account_id() AND a.deleted_at IS NULL`, [id]);
  return row ? myAd(row) : null;
}

/**
 * publisherImageUrl (S-C3b, 0432): the publisher's picture, null when none; the queue's avatar opens their profile by publisherId (by-account).
 *
 * districtId, districtRaw, locationUrl (goods E2b, the G7 lesson): the advert's page publishes all three the moment it is approved
 * (ads.ts adById: the card's district, the typed district, the maps link the advertiser chose), so the moderator reads them here first.
 * The row carried none, and nothing a moderator opened drew them, so a link went public unread.
 */
export interface QueuedAd extends MyAd {
  publisherId: string; publisherName: string; publisherImageUrl: string | null; updatedAt: string;
  districtId: number | null; districtRaw: string; locationUrl: string;
}

/** The row every view of the queue reads (adQueue, adHistory): its columns and joins, before the WHERE. */
const AD_QUEUE_SELECT = `SELECT ${AD_COLUMNS}, a.updated_at, p.id AS publisher_id, p.name AS publisher_name,
       nullif(app_trim(p.image_url), '') AS publisher_image,
       a.district_id, a.district_raw, a.location_url
       FROM sponsored_ads a JOIN accounts p ON p.id = a.publisher_id`;
/** One queue row as the routes answer it. */
const queuedAd = (r: Record<string, unknown>): QueuedAd => ({
    ...myAd(r),
    publisherId: String(r.publisher_id),
    publisherName: String(r.publisher_name ?? ''),
    publisherImageUrl: r.publisher_image === null || r.publisher_image === undefined ? null : String(r.publisher_image),
    updatedAt: new Date(r.updated_at as string).toISOString(),
    districtId: r.district_id === null || r.district_id === undefined ? null : Number(r.district_id),
    districtRaw: String(r.district_raw ?? ''),
    locationUrl: String(r.location_url ?? ''),
  });

/**
 * I10. What is waiting. OLDEST FIRST — a queue a moderator works through, not a board.
 *
 * Only a moderator sees it: the ROUTE's guard plus `sponsored_ads_board`'s
 * `OR app_is_moderator()` arm. No publisher filter here, because this is the one reader that
 * is meant to see everybody's.
 *
 * PENDING ONLY (0327). This order, oldest first and at most fifty rows, is a queue's and no history's:
 * an approved list in it could only ever show the fifty oldest approvals. The history — «المنشورة», «المرفوضة»,
 * «الكل», newest first and paged, as the app's admin screens show it — is `adHistory` below (G5, 0379).
 */
export async function adQueue(
  tx: Queryer, opts: { limit?: number } = {},
): Promise<QueuedAd[]> {
  const { rows } = await tx.query(
    `${AD_QUEUE_SELECT}
      WHERE a.deleted_at IS NULL AND a.status = 'pending'
      ORDER BY a.updated_at, a.id
      LIMIT $1`,
    [Math.min(Math.max(opts.limit ?? 25, 1), 50)]);
  return rows.map(queuedAd);
}

/**
 * G5: adQueue's history — «المنشورة», «المرفوضة» or «الكل», newest changed first, keyset-paged (queue-history.ts, 0379) —
 * the same row, so a moderator reads one card in every tab.
 */
export async function adHistory(
  tx: Queryer, tab: HistoryTab, opts: { cursor?: string | null; limit?: number } = {},
): Promise<{ items: QueuedAd[]; nextCursor: string | null }> {
  const page = await historyPage(tx, 'sponsored_ads', tab, opts);
  if (page.ids.length === 0) return { items: [], nextCursor: page.nextCursor };
  const { rows } = await tx.query(`${AD_QUEUE_SELECT}
      WHERE a.id = ANY($1::uuid[])`, [page.ids]);
  return { items: inOrder(page.ids, rows).map(queuedAd), nextCursor: page.nextCursor };
}

/**
 * I11. The decision, and the publisher is told in the same transaction (0253).
 *
 * `runDays` defaults to THIRTY — 0100's number, not one chosen here. The three boards differ
 * on purpose: 90 on the marketplace, 60 on the property board, 30 for a paid placement.
 */
export async function decideAd(
  tx: Queryer, id: string, status: 'approved' | 'rejected' | 'pending',
  note?: string | null, runDays = 30, seen?: string,
): Promise<'decided' | 'unknown' | 'state_changed'> {
  // pwR5-Q3a: the press says what the moderator SAW; an item that moved since is refused before the door writes (a caller that says nothing is not asked).
  if (seen !== undefined) {
    const held = await moderationState(tx, 'ad', id, seen, { status });
    if (held === 'changed') return 'state_changed';
    if (held === 'same') return 'decided';
  }
  const { rows: [r] } = await tx.query(
    'SELECT ad_review($1, $2::moderation_status, $3, $4) AS outcome',
    [id, status, note ?? null, runDays]);
  if (r?.outcome !== 'decided' && r?.outcome !== 'unknown') {
    throw new Error(`ad_review answered '${String(r?.outcome)}'`);
  }
  return r.outcome;
}
