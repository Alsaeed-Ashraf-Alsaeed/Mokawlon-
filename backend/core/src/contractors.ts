// منصة مقاولون — the public contractor directory, C1.
//
// The first endpoint that serves real data, and the first where a mistake is a
// privacy failure rather than an availability one. Three things stand between a
// phone number and the response, and they are deliberately independent:
//
//   1. THE VIEW. `contractor_directory` selects nineteen columns from
//      `accounts` JOIN `contractor_profiles` and none of them is a phone, an
//      email, a suspension reason or a deletion stamp. It also FILTERS —
//      `deleted_at IS NULL AND NOT account_is_suspended(a.*) AND NOT is_canary`
//      — so an absent column is not the only protection; the rows are gone too.
//   2. ROW-LEVEL SECURITY. The view is `security_invoker`, so the policies run
//      as `mokawlon_app` rather than as the view's owner. `app.role` defaults to
//      `anon` on that login, so a public read needs no transaction and no
//      `set_config`: measured from a real pool, `session_user=mokawlon_app`,
//      `app.role=anon`, rows returned.
//   3. THE RESPONSE SCHEMA. Fastify serialises through the declared schema and
//      DROPS anything not in it. Measured, with a control: the same handler
//      without a schema returns the extra field.
//
// Three, because any one of them can be got wrong by an ordinary edit — a
// `SELECT *`, a policy relaxed for a moderator screen, a field added to a
// shared shape. None of them is load-bearing alone.
//
// AND NONE OF THEM IS A PERMISSION. This is the part to carry to the next
// route. `contractor_profiles.contact_phone` and `whatsapp_phone` sit on the
// very table this view INNER JOINs, and `mokawlon_app` holds SELECT on both —
// as it does on `accounts.phone`, `accounts.email`, and contact columns across
// `listings`, `properties`, `sponsored_ads` and `complaints`. So the boundary
// between a phone number and a response is a DESIGN boundary — which columns a
// view selects, which properties a schema declares — with no grant underneath
// to fail closed when somebody gets it wrong. (`mokawlon-2f`, who enumerated
// every relation the app role can read that carries one.)
//
// Which is why the tests here are adversarial rather than assertive, and the
// reason is sharper than "be careful". A route that accidentally SELECTS
// `contact_phone` without declaring it produces a correct-looking 200 with the
// phone stripped by the serialiser; one that accidentally DECLARES it produces
// a correct-looking 200 with the phone in it. From outside, both are 200 with a
// plausible body. Only a test that puts a phone in and watches something remove
// it tells them apart.
//
// If there is a set of phone columns the API never needs, a column-level REVOKE
// is the only one of these layers that fails closed — but that needs knowing
// which routes legitimately want a contact number (OTP does; a "contact this
// contractor" flow may) and is a decision for when more of them exist.
// THE GENERATED SCHEMA IS NOT IMPORTED, and the reason changed under me. An
// earlier probe showed `import type { DB } from '…/backend/db/schema.ts'`
// working — measured, and true at the time. Adding `erasableSyntaxOnly` made it
// false: a type-only import still pulls the file into the PROGRAM, and
// `schema.ts` is generated with runtime enums, so every one of them is now a
// compile error even though none of them is ever loaded. The flag is right and
// the import is the thing that goes.
//
// AND THERE IS A SECOND, INDEPENDENT WALL, which matters because fixing only
// the first would look like a fix and change nothing. `schema.ts` imports
// `kysely` and `postgres-interval` at its top, and `backend/api` has neither — so
// pulling the file into the program also produces TS2307, and regenerating
// without runtime enums clears TS1294 and leaves that exactly where it was,
// with the original cause now invisible because it was fixed. Type-reachability
// would need BOTH: no runtime enums, and those two packages resolvable here as
// devDependencies. (`mokawlon-3a`, who measured the two error classes
// separately rather than reading the first and stopping.)
//
// The row shape is therefore declared here and held to the database by the
// db-backed test, which is the same arrangement the package README already
// prescribes for runtime values.
//
// WHAT THAT COSTS, since it is now the only thing standing here: there is no
// compile-time link between these row types and the schema they describe, so a
// column renamed in a migration cannot red this file. The db-backed test is the
// whole of the mitigation, which is why it has to be one that can actually
// fail rather than one that passes on an empty result.

/** Just enough of a client to run a read. Injected, so tests need no database. */
import {
  encodeCursor as encode, decodeOrder, cursorFor, BadCursorError, type OrderKey,
} from './cursor.ts';
import { TALLY_SCHEMA, type RatingTally } from './ratings.ts';
export interface Queryer {
  query(sql: string, params?: readonly unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

/**
 * The sort orders this endpoint offers.
 *
 * Declared here as a union rather than imported from the generated schema:
 * `backend/db/schema.ts` is reachable as types only, because its `export enum`s
 * cannot load under strip-only mode. `DB` above is a type import and erases.
 */
export type Sort = 'newest' | 'rating';
export const SORTS: readonly Sort[] = ['newest', 'rating'];

export interface ListQuery {
  trade?: number;
  city?: number;
  /**
   * A whole region — the website's place filter names a province as often as a city
   * (8a). On C1's querystring since 54a (the phone is a caller that cannot ask core in
   * process), and in CONTRACTOR_FILTERS, which C6's disclosure invariant reads: C6 may
   * now group by region and still does not — that is a second decision (Elsaid, 23 Sep).
   * A region bucket would be an exact sum of the city counts C6 already publishes.
   */
  region?: number;
  /**
   * Accounts created after this INSTANT — the directory's «انضم خلال» control (8a). On
   * C1's querystring since 54a as `format: 'date-time'`, never a bare date: a bare date
   * against a timestamptz resolves by the SESSION's TimeZone, so the same string is a
   * different instant per connection (seven hours of spread, measured by c8) and the box
   * this ships to keeps Riyadh time. Every caller sends Riyadh midnight with its offset.
   * The website offers it under the newest order only, as the Firestore board did.
   */
  joinedAfter?: string;
  verified?: boolean;
  /**
   * A floor on the STARS THE CARD SHOWS: the overall rating, the average of the three kinds
   * (`overall.avg`, `rating_overall`, 0456). The owner, asked which number «٤٫٥ نجوم فأعلى»
   * should read, 15 Nov 2026: «use the starts on hte cards and this should be the over all
   * rating which is the avrage of the three ratings types». It read the Bayesian score the
   * order sorts by before (`mokawlon-47`, 8b audit, as the live Firestore filter did), so a
   * card showing 5.0 from four reviews was left out of «٤٫٥»; the owner chose the card's
   * number. The few-ratings caution is the ORDER's now: inside a floor the list keeps the
   * fair order (`rating_fair`), so one five-star rating clears «٤٫٥» and sorts below twenty
   * at 4.9. An unrated contractor has no overall and meets no floor.
   */
  minRating?: number;
  sort?: Sort;
  limit?: number;
  cursor?: string;
}

/** What a caller is allowed to see. Mirrored by the route's response schema. */
export interface ContractorCard {
  id: string;
  slug: string | null;
  name: string;
  imageUrl: string;
  aboutMe: string;
  cityId: number | null;
  regionId: number | null;
  verified: boolean;
  isAvailable: boolean;
  /** The PROJECT rating's count and average (the profile's cache), which the contractor's page shows as «تقييم المشاريع». */
  ratingCount: number;
  ratingAvg: number | null;
  /**
   * THE CARD'S STARS (owner, 15 Nov 2026): the overall rating, the average of the kinds' own
   * averages over the kinds that have a rating, and the count of every rating of every kind —
   * the same figure as a profile's «التقييم العام» (ratings.ts), stored on the profile by
   * 0456. One decimal; `avg` null at a count of 0. The rating sort and the star filter read it.
   */
  overall: RatingTally;
  /**
   * What the website's card shows beside the name (8a), each already on the public
   * Firestore card today:
   *  - `trades`: the trade ids the contractor offers, primary first then their order —
   *    the card's chips. Ids, because a label is the catalogue's to give.
   *  - `portfolioCount`: how many portfolio projects — «٣ أعمال سابقة». The count, never
   *    the photos.
   *  - `responseMinutes`: the average time to answer a quote request — «يرد خلال ساعة» —
   *    and NULL below THREE answered quotes. That floor is the product's rule
   *    (`responseMinutes` in the website's user model: "one fast answer is luck and two is
   *    a coincidence", shown to customers choosing who to call), and the view's own
   *    `avg_response_minutes` has no floor — it averages from the first answer. So the
   *    floor is applied here, where both clients read it, rather than trusted to each.
   *  - `joinedAt`: the DAY the account was created, in Riyadh — «انضم منذ سنة» — as
   *    `YYYY-MM-DD`, never the instant. The ETL writes the ORIGINAL Firestore date into
   *    `accounts.created_at` — with none readable, the stand-in, 1 January 2000, which
   *    every undated account shares (LB-6c) — so a dated account's instant is real and
   *    exact, and a near-unique key that joins against any other published timestamp. The
   *    card reads a relative phrase; no caller gets more than the card needs
   *    (`mokawlon-47`, 8a audit). The NEWEST sort still orders by the exact instant, but
   *    its cursor carries only the id (see `listContractors`).
   *
   *    WHAT THE ROUNDING DOES NOT COVER: `id` is a uuidv7, whose first 48 bits are the
   *    millisecond it was minted. A migrated account's id was minted at load time and says
   *    nothing about when it joined; an account created after launch has an id minted AT
   *    signup (measured by the reviewer: within 5 ms of `created_at`), and C1, C2 and the
   *    cursor all publish it. The owner was asked and answered "leave it" (BA, 19 September
   *    2026, `docs/YOUR-STEPS.md`): the ids stay, and the rounding stays, because it covers
   *    every migrated account.
   */
  trades: number[];
  portfolioCount: number;
  responseMinutes: number | null;
  joinedAt: string;
}

export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 15;

/**
 * A cursor is the sort key and the id of the last row, and it names its sort.
 *
 * Naming the sort matters: a cursor minted under `rating` replayed against
 * `newest` compares a score to a timestamp, which either errors or silently
 * pages through nothing. Refused rather than coerced.
 */
// THE MECHANISM MOVED TO `cursor.ts`, and these are typed wrappers over it. It
// was duplicated here and in `requests.ts`, and the truncation defect was earned
// separately in both — the second time by the same hand that had written and
// commented the fix in the first. A comment explains a decision to a reader of
// its own file; a new route is a new file.
//
// The shared decode is STRICTER than what stood here: it requires the id to be a
// uuid. This route's predicate casts it, so a cursor carrying `'; DROP--`
// reached `::uuid` and Postgres answered 22P02 — measured, and since the error
// handler landed that is a 500 saying only `internal` for a caller's typo.
//
// The key is read as its order casts it: a number under `rating`, which went to
// `::numeric` unread (F1's set, 1 Nov), and nothing under `newest`, whose key
// `listContractors` reads back by the id and never takes from the cursor. A null
// key is the rating order's unrated tail. Under `newest` a null is the key the
// cursor never carries, taken like any, so that entry names no NullKey: it said
// `'refused'`, which nothing did, and `OrderKey` now takes none for `unread`
// (rev11's NIT on F1's set b). Each sort is written out, so a third is a type
// error until it says: under the ternary this replaced it took `unread`, and
// only `newest` reads its key back (rev11's NIT-1).
const ORDER_KEYS: Record<Sort, OrderKey> = {
  newest: ['unread'], rating: ['number', 'tail'],
};

export const encodeCursor = (sort: Sort, key: string | null, id: string): string =>
  encode(sort, key, id);

export const decodeCursor = (raw: string, sort: Sort): { key: string | null; id: string } | null =>
  decodeOrder(raw, sort, ORDER_KEYS);

export interface Page { items: ContractorCard[]; nextCursor: string | null }

/**
 * Every column a card carries, shared by C1's directory and the saved list's read by id (`saved-cards.ts`, W-2w):
 * `card()` below maps this list, and a second SELECT of its own would hand the same mapper a row with columns
 * missing, each arriving as `null` or `''` rather than as an error — `listings.ts` argues the same for its strip.
 */
export const CARD_COLUMNS = `d.id, d.slug, d.name, d.image_url, d.about_me, d.city_id, d.region_id,
            d.verification_status, d.is_available, d.rating_count, d.rating_avg,
            d.rating_overall, d.rating_overall_count,
            -- The directory view carries the average but not how many answers it is an
            -- average OF, so the evidence floor reads the counter from the profile, on the
            -- primary key of a row the view already admits. The lasting fix is for the
            -- view to carry quote_responses itself; that replace must restate
            -- security_invoker in its WITH clause (a bare CREATE OR REPLACE drops it) and
            -- lands with the catalogue pin that holds it. Not done here: a view six routes
            -- read is its own batch. The rating sort's plan cost was found in the
            -- directory audit to predate these subqueries; it is not changed here.
            (SELECT CASE WHEN p.quote_responses >= 3 THEN d.avg_response_minutes END
               FROM contractor_profiles p WHERE p.account_id = d.id) AS avg_response_minutes,
            to_char(d.created_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS joined_on,
            -- Per-row aggregates, not joins: a contractor has up to twenty trades and a
            -- portfolio, and a join would return the row once per child, so a page would
            -- carry duplicates and the keyset would step over rows it had shown.
            COALESCE((SELECT array_agg(t.trade_id ORDER BY t.is_primary DESC, t.ordinal)
                        FROM contractor_trades t WHERE t.account_id = d.id), '{}') AS trades,
            -- NO is_hidden FILTER HERE, AND THAT IS RIGHT: row security already hides a
            -- hidden portfolio item from mokawlon_app, so the count is of what the public
            -- may see (the reviewer measured it in the directory audit: three items, one hidden,
            -- reads two). Reading the table as the owner would count the hidden ones. The
            -- reviewer is not named here: a test that no filter value appears in the SQL
            -- reads comments too, and a session name carries digits.
            (SELECT count(*) FROM contractor_portfolio p WHERE p.account_id = d.id) AS portfolio_count`;

/**
 * One page of the directory.
 *
 * Every value is a bound parameter. The only strings interpolated into SQL are
 * chosen from constants in this file — the sort's column and its direction —
 * and never from the request.
 */
export async function listContractors(db: Queryer, q: ListQuery = {}): Promise<Page> {
  const sort: Sort = SORTS.includes(q.sort as Sort) ? (q.sort as Sort) : 'newest';
  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  // `created_at` here is the ACCOUNT's, which is what the view exposes — not
  // `contractor_profiles.created_at`, whose index shares the name and does not
  // back this sort.
  //
  // THE RATING ORDER IS THE FAIR SCORE OF THE OVERALL (owner, 15 Nov 2026: «one with 5 ratings can be on top of one
  // with 20 rating with 4.9 right»): `rating_fair` = rating_score(every rating, the overall), the Bayesian average
  // (C 4.0, m 5) that pulls few ratings toward four, so five at 5.0 (4.50) sort below twenty at 4.9 (4.72). Stored and
  // indexed by 0456 (`contractor_profiles_fair`). It was the project-only `rating_score`, on the same 1-5 scale, so a
  // cursor minted before 0456 still casts and lands in the right region of the new order.
  const keyCol = sort === 'rating' ? 'rating_fair' : 'created_at';

  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };

  if (q.trade !== undefined) {
    add('EXISTS (SELECT 1 FROM contractor_trades t WHERE t.account_id = d.id AND t.trade_id = ?)', q.trade);
  }
  if (q.city !== undefined) add('d.city_id = ?', q.city);
  if (q.region !== undefined) add('d.region_id = ?', q.region);
  if (q.joinedAfter !== undefined) {
    // No finer than the field it filters (54a fix, mokawlon-c8): the card publishes the
    // Riyadh DAY (`joined_on`), because the exact creation instant is a near-unique key —
    // and a WHERE discloses a value as surely as a SELECT does, one bit per request. Filtering
    // on the raw instant let a stranger bisect it to the millisecond in ~37 public requests.
    // So the instant the caller sends is truncated to its Riyadh day first; a constant
    // expression of the parameter, still a sargable range on `accounts_created`. The
    // website's Riyadh midnight truncates to itself.
    add("d.created_at > (date_trunc('day', ?::timestamptz AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')", q.joinedAfter);
  }
  if (q.verified) where.push("d.verification_status = 'verified'");
  // The stars the card shows (`ListQuery.minRating` says why), not the score the order sorts by.
  if (q.minRating !== undefined) add('d.rating_overall >= ?', q.minRating);
  // THE VIEWER'S OWN BLOCKS (W-8b): a contractor the caller blocked is off their directory, as the app's directory
  // left them out on Firebase (UsersCubit's worker lists, by the worker's number). The API sends a card no phone, so
  // the filter is here or it is lost. The request board's rule and reasons (requests.ts, H5-0b-1; W-8a for the
  // property board): ONE DIRECTION, so a contractor cannot learn they were blocked by comparing their directory with
  // a visitor's (row security keeps the block out of their sight anyway: blocks_own); NULL for a guest
  // (`app_account_id()`), so a guest's directory, and the website's shared one, is untouched.
  where.push('NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = d.id)');
  // THE PUBLIC DIRECTORY, WHOEVER ASKS. Read as nobody, row security alone kept a hidden profile out
  // (`contractor_profiles_read`: `owner_visible`). Read as the caller, which the blocks above need, its own arm
  // admits a contractor's hidden profile to themselves and its moderator's arm admits every hidden profile to an
  // elevated moderator, so the public set is stated here (0338 puts the flag on the view), never inherited.
  where.push('d.owner_visible');

  // A CURSOR THIS ROUTE DID NOT MINT IS REFUSED, `BadCursorError` and the route's 400 `bad_cursor`, as on every other
  // paged route (NIT-2b). It answered page one, which the app appends under «عرض المزيد» with no dedupe, so the
  // directory repeated from the top and its next cursor carried on from there; the site's board stopped the append
  // (`restartedAtPageOne`), the app had nothing to stop it with.
  let cursor = q.cursor ? decodeCursor(q.cursor, sort) : null;
  if (q.cursor && !cursor) throw new BadCursorError();
  // THE NEWEST CURSOR CARRIES ONLY THE ID. Its key would be the account's exact creation
  // instant, which the card rounds to a day on purpose: C1 takes `limit=1`, so a key in the
  // cursor would hand out every contractor's instant one page at a time (`mokawlon-47`,
  // 8a verification). So the key is read back here by primary key and never leaves the
  // server. A cursor whose contractor has since left the directory has no key to read, and
  // is refused as an unreadable one is (NIT-2b), where it started again at page one. Reading
  // the departed account's instant instead would answer, for any account's id, the page after
  // its creation: an oracle on when anyone joined. A cursor minted before the key left the
  // cursor still carries one; it is ignored.
  if (cursor && sort === 'newest') {
    const { rows: [at] } = await db.query(
      'SELECT created_at::text AS k FROM contractor_directory WHERE id = $1', [cursor.id]);
    if (!at) throw new BadCursorError();
    cursor = { key: String(at.k), id: cursor.id };
  }
  if (cursor) {
    // Keyset, not OFFSET: a page that moves under the reader repeats or skips
    // rows, and OFFSET pays for every row it steps over. NULLS LAST on the
    // rating sort, so unrated contractors come last and page correctly.
    params.push(cursor.key, cursor.id);
    const k = `$${params.length - 1}`, i = `$${params.length}`;
    // THREE TERMS FOR THE RATING SORT, and two of them were wrong.
    //
    // `NULLS LAST` puts every unrated contractor after every rated one, so the
    // walk has three states and the predicate needs one term each:
    //
    //   1. still inside the rated region        (score, id) < (key, id)
    //   2. inside the tail, continuing down it  score IS NULL AND id < cursor id
    //   3. CROSSING from rated into the tail    key IS NOT NULL AND score IS NULL
    //
    // Term 2 read `d.id > ` under `ORDER BY d.id DESC`, so the tail re-served
    // the row it had just given out and then stopped. Term 3 did not exist at
    // all, and it is the one that matters most: arriving with a key of '2.0000',
    // an unrated row fails term 1 (its score is NULL) and fails term 2 (the key
    // is not NULL), so the tail was UNREACHABLE. Paging ended one page early
    // and returned a null cursor, which is indistinguishable from the end of
    // the list.
    //
    // At cutover almost every contractor is unrated, so that silently hid most
    // of the directory behind the handful with reviews. Measured before the fix
    // as three rows served of the eight visible — eight because the container
    // held one row the fixture did not create; on a clean build the same run is
    // three of seven. The figure is a property of that database, not of the
    // defect, and the reproducible fact is that rows went missing. (`mokawlon-2f` found all three and
    // corrected their own first fix, which was necessary and not sufficient.)
    //
    // `AND` binds tighter than `OR`, so the outer parentheses carry it.
    where.push(sort === 'rating'
      ? `(d.${keyCol} IS NOT NULL AND (d.${keyCol}, d.id) < (${k}::numeric, ${i}::uuid)
         OR d.${keyCol} IS NULL AND (${k}::numeric IS NULL AND d.id < ${i}::uuid)
         OR (${k}::numeric IS NOT NULL AND d.${keyCol} IS NULL))`
      : `(d.${keyCol}, d.id) < (${k}::timestamptz, ${i}::uuid)`);
  }

  params.push(limit + 1);
  const rows = (await db.query(
    `SELECT ${CARD_COLUMNS},
            ${sort === 'rating' ? 'd.rating_fair::text' : 'NULL::text'} AS sort_key
       FROM contractor_directory d
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY d.${keyCol} DESC ${sort === 'rating' ? 'NULLS LAST' : ''}, d.id DESC
      LIMIT $${params.length}`, params)).rows;

  // `::text` ON THE SORT KEY, AND NOT `toISOString()`. `pg` parses a
  // `timestamptz` into a JS `Date`, and `String(date)` produces
  // "Sat Sep 12 2026 19:58:36 GMT+0300 (Eastern European Summer Time)" — which
  // page two casts back to `timestamptz` and Postgres refuses with
  // `time zone "gmt+0300" not recognized`. `newest` is the default sort, so
  // that was the first "next page" any caller would ask for.
  //
  // AND THE OBVIOUS REPAIR IS WORSE THAN THE BUG. `toISOString()` emits
  // milliseconds where the column holds microseconds, so a key truncated from
  // `…46.811123` to `…46.811` excludes every remaining row inside that
  // millisecond — measured by `mokawlon-2f` as four rows of seven silently
  // absent. A 500 announces itself; a short page does not.
  //
  // That matters most exactly at cutover: the importer wraps every loader in
  // ONE transaction, so `now()` is identical for every row it writes and
  // `newest` paging lands almost entirely inside a single timestamp, where
  // correctness rests wholly on the id tiebreak and an exact key.
  //
  // `::text` keeps full precision and round-trips verbatim, and
  // `rating_fair::text` still casts cleanly to `numeric`.
  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return {
    items: page.map(card),
    nextCursor: more && last
      ? cursorFor(last, sort)
      : null,
  };
}

/** How many contractors the website's sitemap names at most — the other boards' cap, and
 *  the Firestore sitemap's (`allContractorPhones` caps at 5,000). */
export const SITEMAP_MAX = 5000;

/**
 * The directory's addresses for the website's sitemap (8d). Core-only: no route serves it.
 * The NAME SLUG, never the uuid and never the old `/contractor/+9665…` form, which WAS the
 * phone: a sitemap of those is a sitemap of redirects, and of numbers, and no address on the
 * new platform carries one (owner, 18 September 2026). Only rows `contractor_directory`
 * shows, so a suspended, deleted, canary or customer account is never listed and the
 * sitemap never names a 404. Newest first, so the cap drops the oldest.
 *
 * `truncated` SAYS WHEN THE CAP LEFT SOMEBODY OUT, and nothing else would: C2's header
 * records that the Firestore sitemap truncated silently at 5,000 while the resolvable set
 * had no bound. One row past the cap is asked for, so a directory of exactly the cap is not
 * truncated and one of cap + 1 is (`mokawlon-47`, 8d audit: `>=` on the returned length
 * warned at exactly 5,000). The website logs it (`contractorSitemapPaths`).
 * `requestSitemap`, `listingSitemap` and `propertySitemap` are the twins; none of them makes
 * a claim about truncation.
 */
export async function contractorSitemap(
  db: Queryer, limit: number = SITEMAP_MAX,
): Promise<{ items: { slug: string }[]; truncated: boolean }> {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, SITEMAP_MAX) : SITEMAP_MAX;
  const { rows } = await db.query(
    // THE TIEBREAK RUNS ASCENDING because it measured cheaper, not because an index serves
    // it. mokawlon-47, as the app role over 10,000 contractors and 40,000 newer customers:
    // the DESC tiebreak read 62,625 buffers in 200-370 ms; this one plans as a Merge Join
    // through accounts_pkey and read 31,974. Neither uses accounts_created: row security on
    // accounts keeps that index from serving the order either way, so every directory row is
    // read and top-N sorted. Linear in contractors, fine behind an hourly revalidate, to
    // revisit near 100,000. A sitemap needs a stable order, not a newest one. Pinned in
    // contractors.test.ts, since nothing else would notice it flipped back.
    `SELECT d.slug FROM contractor_directory d
      WHERE d.slug IS NOT NULL
      ORDER BY d.created_at DESC, d.id
      LIMIT $1`, [n + 1]);
  return {
    items: rows.slice(0, n).map((r) => ({ slug: String(r.slug) })),
    truncated: rows.length > n,
  };
}

/**
 * Whether the directory holds anybody rated — the board offers its rating sort and its
 * rating floor only then (8a). Before the first review every rating query matches nobody,
 * and a directory that dead-ends on its own sort tab is a board that looks broken. One
 * EXISTS over the view, so a suspended or deleted contractor's reviews do not switch the
 * sort on for a board that would show none of them.
 *
 * RATED OF ANY KIND, since the sort is the overall's (0456): a contractor rated only on a
 * property is in the rated region of that order. Asked as `rating_fair IS NOT NULL`, which
 * is the same set (the fair score is NULL exactly at no rating: 0456's CHECK and the
 * generation) in the form the order's own index answers from its first entry.
 */
export async function anyRatedContractor(db: Queryer): Promise<boolean> {
  const { rows } = await db.query(
    'SELECT EXISTS (SELECT 1 FROM contractor_directory WHERE rating_fair IS NOT NULL) AS rated');
  return rows[0]?.rated === true;
}

/** One row, reduced to what a caller may see. */
export function card(r: Record<string, unknown>): ContractorCard {
  return {
    id: String(r.id),
    slug: r.slug === null || r.slug === undefined ? null : String(r.slug),
    name: String(r.name ?? ''),
    imageUrl: String(r.image_url ?? ''),
    aboutMe: String(r.about_me ?? ''),
    cityId: r.city_id === null || r.city_id === undefined ? null : Number(r.city_id),
    regionId: r.region_id === null || r.region_id === undefined ? null : Number(r.region_id),
    // Only `verified` earns the badge. `pending` is between the contractor and
    // the platform and must not render as a half-badge to a customer.
    verified: r.verification_status === 'verified',
    isAvailable: r.is_available === true,
    ratingCount: Number(r.rating_count ?? 0),
    ratingAvg: r.rating_avg === null || r.rating_avg === undefined ? null : Number(r.rating_avg),
    overall: {
      count: Number(r.rating_overall_count ?? 0),
      avg: r.rating_overall === null || r.rating_overall === undefined ? null : Number(r.rating_overall),
    },
    trades: Array.isArray(r.trades) ? r.trades.map((t) => Number(t)) : [],
    portfolioCount: Number(r.portfolio_count ?? 0),
    responseMinutes: r.avg_response_minutes === null || r.avg_response_minutes === undefined
      ? null : Number(r.avg_response_minutes),
    joinedAt: r.joined_on === null || r.joined_on === undefined ? '' : String(r.joined_on),
  };
}

/** The response schema. Fastify drops every property this does not name. */
export const CONTRACTOR_PAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' }, slug: { type: ['string', 'null'] },
          name: { type: 'string' }, imageUrl: { type: 'string' },
          aboutMe: { type: 'string' },
          cityId: { type: ['integer', 'null'] }, regionId: { type: ['integer', 'null'] },
          verified: { type: 'boolean' }, isAvailable: { type: 'boolean' },
          ratingCount: { type: 'integer' }, ratingAvg: { type: ['number', 'null'] },
          overall: TALLY_SCHEMA,
          trades: { type: 'array', items: { type: 'integer' } },
          portfolioCount: { type: 'integer' },
          responseMinutes: { type: ['number', 'null'] },
          joinedAt: { type: 'string' },
        },
        // Not the four new fields, nor `overall` (0456): fast-json-stringify refuses a response
        // missing a required property (7a's lesson), so naming them in `properties` keeps them;
        // `ContractorCard`'s type is what makes `card()` build each.
        required: ['id', 'name', 'verified'],
      },
    },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
} as const;

/**
 * C1's querystring — the declared filters, hoisted so another endpoint can ask.
 *
 * IT LIVES HERE BECAUSE C6 DEPENDS ON IT. `contractor-geo.ts` may group only by
 * dimensions this route can FILTER — the disclosure invariant its header sets
 * out — and the honest way to check that is to read this declaration rather than
 * a list written beside C6.
 *
 * `sort`, `limit` and `cursor` are in it and are not filters; the invariant asks
 * whether a dimension can NARROW the population, and paging cannot. The test
 * that consumes this knows the difference and says so.
 */
export const CONTRACTOR_QUERY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    trade: { type: 'integer', minimum: 1 },
    city: { type: 'integer', minimum: 1 },
    region: { type: 'integer', minimum: 1 },
    verified: { type: 'boolean' },
    minRating: { type: 'number', minimum: 1, maximum: 5 },
    // An instant with its offset (RFC 3339); a bare date is refused — see `ListQuery.joinedAfter`.
    joinedAfter: { type: 'string', format: 'date-time' },
    sort: { type: 'string', enum: [...SORTS] },
    limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT },
    cursor: { type: 'string', maxLength: 200 },
  },
} as const;

/**
 * The subset of the above that NARROWS the population, as opposed to paging it. `region`
 * and `joinedAfter` joined in 54a; C6 keeps grouping by city and city×trade (its
 * `GROUPED_BY`), and the invariant is GROUPED_BY ⊆ this list, so adding a filter never
 * loosens it — adding a GROUP BY would.
 */
export const CONTRACTOR_FILTERS = ['trade', 'city', 'region', 'verified', 'minRating', 'joinedAfter'] as const;
