// منصة مقاولون — C2, one contractor's public page.
//
// ## THIS ROUTE PUBLISHES THE CONTRACTOR'S PHONE, by owner decision
//
// YOUR-STEPS AQ, answered 14 September 2026. Asked "is a contractor's phone
// public?", answered yes. The migration had built the opposite — the view
// selected no phone, this interface declared none, and C9 was to be the only
// route to a number — while the live site has always put it on the profile, in
// the call button and in the structured data. The owner chose the live design.
//
// `0200_contractor_directory_phone.sql` carries the full argument, including why
// it is `accounts.phone` and not `contractor_profiles.contact_phone`: the
// Firestore source has a single phone per user.
//
// 0200's other reason — "nothing writes the two profile columns" — STOPPED BEING TRUE
// in batch 14: B2 (`PATCH /me`, `me.ts`) lets a contractor store a contact number, a
// WhatsApp number and a website. They are NOT published: this page still shows the
// login number, and none of the three. Publishing a typed number instead (0200's "that
// becomes the published number") is an owner decision not yet taken — a typed number
// has no proof it is the contractor's (docs/YOUR-STEPS.md, BE). 0200 is applied and its
// comment cannot change, so this is where the correction lives (mokawlon-a0).
//
// `0202` then took the column back OUT of the shared view and this route reads
// it from `accounts` directly. The reason is worth carrying here because it
// generalises: `contractor_directory` is `security_invoker`, `0020` hides
// `phone` from `mokawlon_ro`, and a caller lacking one column a view SELECTs is
// refused the view entire — so adding the column made a bare
// `count(*) FROM contractor_directory` fail for the reporting role
// (`mokawlon-2f` measured it). A shared view is the wrong place for a column not
// every reader of it may see.
//
// THIS IS NOT THE SELLER RULE REVERSED, and the distinction matters because the
// two look identical from a distance. `listing-detail.ts:228` refuses to fall
// back from a seller's published `contact_phone` to the number they log in with.
// That still holds and is untouched. A seller's advert either carries a number
// they chose or it carries none; a CONTRACTOR's account is itself the
// advertisement, and the owner has decided the number on it is public.
//
// ## The other two defences stand, and one of them now matters more
//
// The database applies its rules as the API's own login, and the response schema
// drops what it does not name. What has gone is the first of the three — the
// view no longer lacks a contact column — so the schema is now the only thing
// between `contractor_profiles.contact_phone`/`whatsapp_phone` and a response.
// The adversarial tests stay for exactly that reason: they put a phone in and
// watch something remove it, and there is one fewer layer to catch a mistake.
//
// THE LIST ROUTE IS NOT CHANGED. C1 selects its own columns from the same view
// and still publishes no number: a list returns many rows per request, so a
// phone there is a bulk-harvest surface in a way a detail page is not. A card
// links to the profile and the profile carries the number.
//
// WHAT IS NEW HERE IS THE ADDRESS. This route resolves three forms, and the
// third of them IS A PHONE NUMBER: the site's old contractor pages were
// `/contractor/+9665…`, and `legacy_slugs.old_slug` holds those verbatim so a
// year-old link still lands. That makes the input side of this route the only
// place in the read API where a phone number is a legitimate parameter, and it
// has consequences the canonical path does not have. They are set out at
// `resolveContractor` rather than here, because that is where they bite.
import { type Queryer } from './contractors.ts';
import { projectPhotosSql } from './portfolio-photos.ts';

/** How the caller's address matched. Anything but `slug` wants a 301. */
export type MatchedBy = 'id' | 'slug' | 'legacy';

export interface Trade { tradeId: number; ordinal: number; isPrimary: boolean }
export interface ServiceArea { cityId: number; isPrimary: boolean }

/**
 * One photograph on the detail page's strip.
 *
 * FOUR FIELDS WERE REMOVED HERE, and the reason is one decision arriving late at
 * a third surface (`mokawlon-2f` found it). C4 and C7 publish a photograph too,
 * and a commit that made both of them describe one the same way missed this one —
 * so C2 served `tradeIds: []` and `cityId: null` for the very photograph the
 * other two described with the contractor's real trades and city.
 * THREE OF THEM HAVE SINCE COME BACK, and the round trip is the record.
 *
 * They were removed as redundant: this response already carries `trades` and
 * `cityId` for the ACCOUNT at the top level, and every photograph of one
 * contractor had the same values by definition — because the columns were a
 * stale copy of the account that nothing wrote.
 *
 * YOUR-STEPS AP answered "make them useful" and `0203` made them an OVERRIDE, so
 * "by definition" stopped being true: a photograph may now name its own trades
 * and city and disagree with its contractor. Redundant fields became meaningful
 * ones, and C2 publishes the effective value exactly as C4 and C7 do — otherwise
 * the three surfaces describe one photograph three ways, which is what this file
 * was fixed for in the first place.
 *
 * `completedOn` returns with them, for the same reason: it was null for every
 * row in existence, which was true of a column with no writer.
 *
 * `projectValue` DOES NOT. `0203` settled its unit as halalas with a ceiling — a
 * SCHEMA answer — and C7 withheld it because a bigint with no unit publishes a
 * number whose meaning nobody has settled. The unit is settled now and the
 * DISCLOSURE is not: whether a contractor's client wants the value of their
 * villa on a public page is a product question nobody has been asked.
 */
export interface PortfolioItem {
  id: string;
  ordinal: number;
  title: string;
  note: string;
  imageUrl: string;
  /** Every picture of the project in order, the cover first (0365); `[imageUrl]` for a one-picture project. */
  photos: string[];
  /** The photograph's own trades and city, falling back to the contractor's. */
  tradeIds: number[];
  cityId: number | null;
  completedOn: string | null;
}

export interface ContractorDetail {
  id: string;
  slug: string | null;
  matchedBy: MatchedBy;
  name: string;
  imageUrl: string;
  aboutMe: string;
  cityId: number | null;
  regionId: number | null;
  verified: boolean;
  nafathVerified: boolean;
  /**
   * The contractor's business contact. Public by owner decision (AQ) — see the
   * header. `''` when the account somehow has none, never a fallback to
   * anything else.
   */
  phone: string;
  /**
   * The number the WhatsApp button opens: the contractor's PROVED WhatsApp number, else
   * `phone`. Never an unproved typed number (owner decision BE, 0222).
   */
  whatsapp: string;
  joinedAt: string;
  isAvailable: boolean;
  ratingCount: number;
  ratingAvg: number | null;
  avgResponseMinutes: number | null;
  hourlyRateMinor: number | null;
  hourlyRateText: string;
  trades: Trade[];
  serviceAreas: ServiceArea[];
  portfolio: PortfolioItem[];
  portfolioTotal: number;
  jobsDoneCount: number;
}

/**
 * The detail page shows a strip, not an album. `contractor_portfolio.ordinal`
 * allows 200 rows and a response carrying all of them would be most of a
 * megabyte of URLs for a page that displays a dozen. C4 (`/photos`) is the
 * paged route for the rest, and `portfolioTotal` is what tells the client
 * whether to offer it.
 */
export const PORTFOLIO_PREVIEW = 12;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * An address to an account id, by the cheapest route that can answer.
 *
 * ORDER MATTERS, AND NOT ONLY FOR SPEED. `id` and `slug` are answered by one
 * query against the directory view, which already excludes deleted, suspended
 * and canary accounts. The legacy form is tried ONLY when that misses, and that
 * ordering is the whole of the mitigation available today:
 *
 *   - `slug_resolve` is `SECURITY DEFINER` over a table no role may read, and
 *     0170 argues the case for it at length — one address in, one row out, no
 *     way to enumerate, and no authorisation check, because following a
 *     year-old link is what an anonymous visitor does. That reasoning is about
 *     the FUNCTION and it is sound.
 *   - Over HTTP it is also a question with a yes/no answer about a phone
 *     number, asked as fast as a caller can ask it. `mokawlon-3a` established
 *     the scope: the loader inserts worker addresses for CONTRACTORS ONLY, so a
 *     customer's number resolves to nothing, and the site already published
 *     these addresses in its sitemap. So the set at risk is the contractors the
 *     sitemap did not publish — not zero, and much smaller than the table.
 *   - THE SET DIFFERENCE IS UNMEASURED and cannot be measured here, because
 *     `legacy_slugs` is empty on a development build. The reconciliation that
 *     settles it belongs to whoever runs the cutover:
 *
 *         SELECT count(*) FROM legacy_slugs WHERE entity = 'worker'
 *
 *     against what the sitemap actually published. Any excess is the list to
 *     look at. The two predicates differ in form — the sitemap asks Firestore
 *     for `wasCustomer == false` under a `limit(5000)`, this asks Postgres for
 *     a contractor profile — and nothing yet shows they select the same people.
 *   - AND THE GAP GROWS ON ITS OWN past 5,000 contractors, which is the half
 *     worth acting on before cutover rather than at it. `allContractorPhones`
 *     in `webapp/src/lib/data/contractors.ts` caps at 5,000; `siteStats` shares
 *     its predicate and carries no cap; and the resolvable set here has no
 *     bound at all. So the published set truncates silently while this one does
 *     not, with no error anywhere. It is testable WITHOUT production — if the
 *     returned page is exactly `max` the query truncated — which is what makes
 *     it a fixable bound rather than a cutover surprise. (`mokawlon-3a`, who
 *     traced both call sites and cannot take the work: their remit here is
 *     review, and they write nothing to the repository.)
 *   - AND ONE THING CHANGES AT DAY 90, which is the same list's second entry
 *     (`mokawlon-2f`). This route maps a phone to an identity, and nothing else
 *     in the read API does — `contractor_directory` has no phone column, so the
 *     reverse direction is not otherwise available. That is acceptable today
 *     only because the live site answers the same question at the same
 *     addresses; when Firebase is archived, this becomes the sole answerer and
 *     it is unmetered. Retire the legacy addresses or meter them, at cutover,
 *     and decide it there rather than inheriting it.
 *   - **There is no metering anywhere in this service yet**, so nothing here
 *     bounds how many such questions one caller may ask. Rate limiting arrives
 *     with the rest of Phase D. It cannot be substituted with a vaguer answer,
 *     because the difference between "moved here" and "no such page" IS what
 *     the endpoint is for.
 *
 * Returns `null` when the address matches nothing the public may see, which is
 * the same answer for a customer, a suspended contractor and a stranger — the
 * caller cannot tell those apart, and should not be able to.
 */
export async function resolveContractor(
  db: Queryer, address: string,
): Promise<{ id: string; slug: string | null; matchedBy: MatchedBy } | null> {
  // A malformed uuid must not reach a `::uuid` cast: Postgres answers 22P02 and
  // the route would turn a typo into a 500. Tested in JS so the round trip is
  // never made rather than made and recovered from.
  const seen = (r: Record<string, unknown>, matchedBy: MatchedBy) => ({
    id: String(r.id),
    slug: r.slug === null || r.slug === undefined ? null : String(r.slug),
    matchedBy,
  });

  if (UUID.test(address)) {
    const { rows } = await db.query(
      'SELECT id, slug FROM contractor_directory WHERE id = $1::uuid', [address]);
    return rows.length > 0 ? seen(rows[0], 'id') : null;
  }

  const { rows } = await db.query(
    'SELECT id, slug FROM contractor_directory WHERE slug = $1', [address]);
  if (rows.length > 0) return seen(rows[0], 'slug');

  // Only now, and only through the door. `slug_resolve` answers for rows the
  // directory hides — a since-suspended contractor's old address resolves to an
  // id that the detail query then declines to serve. That is the right split:
  // the redirect table records where an address WENT, and whether the
  // destination may be shown is the view's question, asked separately below.
  const legacy = await db.query(
    "SELECT slug_resolve('worker'::notification_target, $1) AS id", [address]);
  const id = legacy.rows[0]?.id;
  if (id === null || id === undefined) return null;

  // The redirect table records where an address WENT. Whether the destination
  // may be shown is a different question and the view answers it, so this last
  // lookup is not a formality: a since-suspended contractor's old address
  // resolves to an id the directory declines, and the answer must be 404 rather
  // than a redirect to a page that would itself 404.
  // DO NOT SIMPLIFY THIS AWAY ON THE GROUND THAT THE LOADER ONLY INSERTS
  // CONTRACTORS. It is tempting — the ETL's worker addresses come from a JOIN on
  // `contractor_profiles`, so nothing it writes can be a customer — and it is
  // the wrong reading of where the protection lives. `mokawlon-2f` measured it
  // rather than argued it, by planting a customer with a 'worker' address in a
  // container of their own:
  //
  //     has a contractor_profile?              no
  //     in contractor_directory?               no
  //     does slug_resolve find it?             YES, returns the account id
  //     resolveContractor, with this lookup    null -> 404
  //     resolveContractor, without it          the customer's account id
  //
  // `slug_resolve` is a bare `SELECT entity_id FROM legacy_slugs WHERE …` with
  // no contractor filter, and the table carries none either — no trigger, and
  // not one constraint that mentions `contractor_profiles`. So the loader's JOIN
  // governs what is INSERTED and says nothing about what is in the table an hour
  // later: a repair script, a second loader, a backfill or a hand-written row
  // would each be answered by the door and refused only here.
  //
  // AND IT MUST READ THE VIEW, not a predicate that happens to exclude
  // customers. That is the stronger form of the rule and it is `mokawlon-2f`'s:
  // `contractor_directory` carries FOUR exclusions — a contractor profile
  // exists, not deleted, not suspended, not canary — and substituting
  // `accounts` here drops all four at once. One test catches that. What one
  // test would NOT catch is the narrow repair: bolting
  // `AND EXISTS (SELECT 1 FROM contractor_profiles …)` onto an `accounts` query
  // makes the customer red go green while a deleted contractor's old address
  // still resolves. So the argument is not "do not simplify this line" — it is
  // that the subject must be the view, because the view carries the whole set
  // and stays correct when a fifth exclusion is added to it.
  //
  // Four tests hold it, one named for it and one — in the db suite — planting a
  // deleted contractor precisely to red on that narrow repair.
  const dest = await db.query(
    'SELECT id, slug FROM contractor_directory WHERE id = $1', [id]);
  return dest.rows.length > 0 ? seen(dest.rows[0], 'legacy') : null;
}

function detail(r: Record<string, unknown>, matchedBy: MatchedBy): ContractorDetail {
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  return {
    id: String(r.id),
    slug: r.slug === null || r.slug === undefined ? null : String(r.slug),
    matchedBy,
    name: String(r.name ?? ''),
    imageUrl: String(r.image_url ?? ''),
    aboutMe: String(r.about_me ?? ''),
    cityId: num(r.city_id),
    regionId: num(r.region_id),
    // Only `verified` earns the badge, as in the list. `pending` is between the
    // contractor and the platform and must not render as a half-badge.
    verified: r.verification_status === 'verified',
    // A timestamp, not a date, and the client needs neither — whether the
    // account passed Nafath is the whole of the public fact, and the WHEN is
    // nobody's business.
    nafathVerified: r.nafath_verified_at !== null && r.nafath_verified_at !== undefined,
    phone: String(r.proved_contact ?? r.login_phone ?? ''),
    whatsapp: String(r.proved_whatsapp ?? r.proved_contact ?? r.login_phone ?? ''),
    // The Riyadh DAY, never the instant — as C1's card (`contractors.ts` says why). The
    // card rounded it and this page, one link away, still published the instant to the
    // microsecond (`mokawlon-47`, 8a verification).
    joinedAt: r.joined_on === null || r.joined_on === undefined ? '' : String(r.joined_on),
    isAvailable: r.is_available === true,
    ratingCount: Number(r.rating_count ?? 0),
    ratingAvg: num(r.rating_avg),
    avgResponseMinutes: num(r.avg_response_minutes),
    hourlyRateMinor: num(r.hourly_rate_minor),
    hourlyRateText: String(r.hourly_rate_text ?? ''),
    trades: (r.trades as Trade[] | null) ?? [],
    serviceAreas: (r.service_areas as ServiceArea[] | null) ?? [],
    portfolio: (r.portfolio as PortfolioItem[] | null) ?? [],
    portfolioTotal: Number(r.portfolio_total ?? 0),
    jobsDoneCount: Number(r.jobs_done_count ?? 0),
  };
}

/**
 * C2's body, for an id the caller has already resolved.
 *
 * SPLIT FROM THE RESOLVE ON PURPOSE, so the HTTP route can answer a legacy
 * address with a redirect and never run this at all. `mokawlon-e6`'s argument
 * is that a crawler or an app following a year-old link needs the REDIRECT, and
 * returning a full profile keyed by a phone number is strictly more than the
 * redirect needs — the surface that would matter most if the loader's
 * contractors-only filter ever stopped holding. So the route 301s and the
 * canonical address serves the body.
 *
 * `matchedBy: 'legacy'` therefore never appears in an HTTP response. It stays in
 * the type because `getContractor` below is also what the website calls
 * directly — the architecture has Next importing this rather than making an HTTP
 * hop — and there a redirect is a page-level concern, decided by the caller.
 */
export async function contractorById(
  db: Queryer, id: string, matchedBy: MatchedBy,
): Promise<ContractorDetail | null> {
  const hit = { id, matchedBy };
  // ONE STATEMENT. The four collections are correlated sub-selects rather than
  // follow-up queries: a detail page that costs five round trips costs five
  // again on the next contractor, and the reviewer checklist calls an N+1 in a
  // loop a finding for exactly that reason.
  //
  // `json_agg` needs the coalesce — over no rows it is NULL, not `[]`, and a
  // client that trusted the declared array type would read `null.length`.
  const { rows } = await db.query(
    `SELECT d.id, d.slug, d.name, d.image_url, d.about_me, d.city_id, d.region_id,
            -- THE PHONE COMES FROM accounts, NOT FROM THE VIEW, and that is
            -- not a style choice. 0200 put it in contractor_directory and made
            -- the whole view unreadable to mokawlon_ro: 0020 hides phone from
            -- the reporting role, the view is security_invoker, and a caller who
            -- lacks ONE column a view selects is refused the view entire, bare
            -- count included. 0202 took it back out.
            --
            -- A shared view is the wrong place for a column not every reader
            -- may see. This subquery is one primary-key lookup on the single row
            -- this route already fetched, and only mokawlon_app can run it.
            (SELECT a.phone FROM accounts a WHERE a.id = d.id) AS login_phone,
            -- A TYPED NUMBER ONLY ONCE PROVED (owner decision BE, 0222): a code sent to it
            -- came back. Unproved, the page keeps the login number, as it always has; a
            -- changed number is unproved again by 0222's trigger.
            (SELECT CASE WHEN p.contact_phone_proved_at IS NOT NULL THEN p.contact_phone END
               FROM contractor_profiles p WHERE p.account_id = d.id) AS proved_contact,
            (SELECT CASE WHEN p.whatsapp_phone_proved_at IS NOT NULL THEN p.whatsapp_phone END
               FROM contractor_profiles p WHERE p.account_id = d.id) AS proved_whatsapp,
            d.verification_status, d.nafath_verified_at,
            to_char(d.created_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS joined_on,
            d.is_available, d.rating_count, d.rating_avg,
            -- THE SAME EVIDENCE FLOOR AS C1's CARD: three answered quotes, or no
            -- response time at all. The view carries the average and not how many
            -- answers it averages, so the counter is read from the profile, as C1 does.
            -- Without it the page published a response time from one answer, beside a
            -- card for the same contractor that showed none (8c).
            (SELECT CASE WHEN p.quote_responses >= 3 THEN d.avg_response_minutes END
               FROM contractor_profiles p WHERE p.account_id = d.id) AS avg_response_minutes,
            d.hourly_rate_minor, d.hourly_rate_text,
            (SELECT coalesce(json_agg(json_build_object(
                      'tradeId', t.trade_id, 'ordinal', t.ordinal,
                      'isPrimary', t.is_primary) ORDER BY t.ordinal), '[]'::json)
               FROM contractor_trades t WHERE t.account_id = d.id) AS trades,
            (SELECT coalesce(json_agg(json_build_object(
                      'cityId', s.city_id, 'isPrimary', s.is_primary)
                      ORDER BY s.is_primary DESC, s.city_id), '[]'::json)
               FROM contractor_service_areas s WHERE s.account_id = d.id) AS service_areas,
            -- NOT c.is_hidden ON BOTH, AND IT WAS MISSING FROM BOTH. This is a
            -- public page and is_hidden is the contractor's own switch for a
            -- photograph they no longer want shown; C4 and C7 have written the
            -- clause out from the start and this route never had it, so hidden
            -- work was published here and counted in the total. Since 0201 RLS
            -- hides a hidden row from everyone but its owner (contractor_portfolio_read
            -- is NOT is_hidden; contractor_portfolio_own shows the owner their own),
            -- so this clause is what keeps a contractor's own view of their page
            -- equal to everyone's. The count needs the clause as much as the strip does -- a total
            -- that includes what the strip may not show sends the reader to a
            -- paged route (C4) that will serve them fewer.
            (SELECT coalesce(json_agg(p), '[]'::json) FROM (
               SELECT c.id, c.ordinal, c.title, c.note, c.image_url AS "imageUrl",
                      -- Every picture of the project, the cover first (0365): the strip shows the cover, a tile opens
                      -- the album.
                      ${projectPhotosSql('c')} AS photos,
                      -- ::text, AND THIS ONE WAS NEVER AT RISK, which is worth
                      -- a line because C4 and C7 were and the three look alike.
                      -- This column is inside json_agg, so POSTGRES serialises
                      -- it and node-postgres never sees a DATE to parse:
                      -- measured, json_agg yields the string 2026-02-01 under
                      -- UTC and under Asia/Riyadh alike. The cast is belt to
                      -- that brace — explicit, and harmless if json_agg ever
                      -- changes. C4 and C7 select the column directly and
                      -- genuinely needed it. (mokawlon-2f drew the distinction.)
                      c.completed_on::text AS "completedOn",
                      -- The photograph's own, falling back to the account's, as
                      -- C4 and C7 do. See 0203: an override, not a copy, which is
                      -- why these are per-photo again after being removed as
                      -- redundant with the account fields above.
                      CASE WHEN c.trade_ids <> '{}' THEN c.trade_ids
                           ELSE (SELECT coalesce(array_agg(t2.trade_id ORDER BY t2.ordinal), '{}')
                                   FROM contractor_trades t2
                                  WHERE t2.account_id = d.id) END AS "tradeIds",
                      coalesce(c.city_id, d.city_id) AS "cityId"
                 FROM contractor_portfolio c
                WHERE c.account_id = d.id AND NOT c.is_hidden
                ORDER BY c.ordinal
                LIMIT ${PORTFOLIO_PREVIEW}) p) AS portfolio,
            (SELECT count(*) FROM contractor_portfolio c
              WHERE c.account_id = d.id AND NOT c.is_hidden)::int AS portfolio_total,
            (SELECT count(*) FROM contractor_jobs_done j
              WHERE j.account_id = d.id)::int AS jobs_done_count
       FROM contractor_directory d
      WHERE d.id = $1`,
    [hit.id]);

  // Resolved and then declined by the view — a row that vanished between the
  // two statements, or an id a caller supplied directly. 404 either way.
  return rows.length === 0 ? null : detail(rows[0], hit.matchedBy);
}

/** Address to body in one call, for callers with no redirect to perform. */
export async function getContractor(
  db: Queryer, address: string,
): Promise<ContractorDetail | null> {
  const hit = await resolveContractor(db, address);
  return hit === null ? null : contractorById(db, hit.id, hit.matchedBy);
}

/** The response schema. Fastify drops every property this does not name. */
export const CONTRACTOR_DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    slug: { type: ['string', 'null'] },
    matchedBy: { type: 'string', enum: ['id', 'slug', 'legacy'] },
    name: { type: 'string' },
    imageUrl: { type: 'string' },
    aboutMe: { type: 'string' },
    cityId: { type: ['integer', 'null'] },
    regionId: { type: ['integer', 'null'] },
    verified: { type: 'boolean' },
    nafathVerified: { type: 'boolean' },
    phone: { type: 'string' },
    whatsapp: { type: 'string' },
    joinedAt: { type: 'string' },
    isAvailable: { type: 'boolean' },
    ratingCount: { type: 'integer' },
    ratingAvg: { type: ['number', 'null'] },
    avgResponseMinutes: { type: ['number', 'null'] },
    hourlyRateMinor: { type: ['integer', 'null'] },
    hourlyRateText: { type: 'string' },
    trades: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tradeId: { type: 'integer' }, ordinal: { type: 'integer' },
          isPrimary: { type: 'boolean' },
        },
        required: ['tradeId'],
      },
    },
    serviceAreas: {
      type: 'array',
      items: {
        type: 'object',
        properties: { cityId: { type: 'integer' }, isPrimary: { type: 'boolean' } },
        required: ['cityId'],
      },
    },
    portfolio: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' }, ordinal: { type: 'integer' },
          title: { type: 'string' }, note: { type: 'string' },
          imageUrl: { type: 'string' },
          // Every picture of the project, the cover first (0365).
          photos: { type: 'array', items: { type: 'string' } },
          tradeIds: { type: 'array', items: { type: 'integer' } },
          cityId: { type: ['integer', 'null'] },
          completedOn: { type: ['string', 'null'] },

        },
        required: ['id', 'imageUrl', 'photos'],
      },
    },
    portfolioTotal: { type: 'integer' },
    jobsDoneCount: { type: 'integer' },
  },
  required: ['id', 'matchedBy', 'name', 'verified'],
} as const;
