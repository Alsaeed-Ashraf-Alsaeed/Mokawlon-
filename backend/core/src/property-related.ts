// منصة مقاولون — G2 and G6: the two property lists that are not the board.
//
// Both serve `PropertyCard`, both read `properties_live`, and neither takes a
// cursor. They are together because that is the whole of what they share with
// each other and with G1 — one reviewed column list, `CARD_COLUMNS`, which is
// the point of importing it rather than writing two more SELECTs. The view
// carries `contact_phone`, `owner_id` and `location`; the card is the list that
// says which columns a grid of adverts may publish, and it should be one list.
//
// ## What each is for
//
// G2 is the home strip — the newest live adverts, six of them, with no filter
// but the caller's own blocks (W-8a). It is the first thing a visitor sees and
// the reason `properties-are-the-lead-product` puts the board above the
// contractor directory.
//
// G6 is the rail under one advert: other properties of the same type, same
// offer group, same city. It exists because a buyer who has rejected this villa
// wants the next villa, not the next advert.
//
// ## Neither over-fetches, and that is the migration paying
//
// The Firestore versions both read more rows than they served and threw the
// rest away, because liveness could not be expressed in the query.
// `liveProperties` asked for `limit * 3` and filtered in JS; `similarProperties`
// asked for 5 to serve 4, then filtered. That is the `limit*2` pattern the plan
// names as a reason to leave — over-fetching is how you pay Firestore for a
// WHERE clause it cannot run.
//
// `properties_live` runs all seven liveness conditions inside the query, so
// `LIMIT n` returns n live rows and the multiplier is gone. G6 keeps a `+ 1`,
// and that is NOT the same thing: it excludes the subject property, which the
// database can only do after it has the row, so one extra row is the exact cost
// of `id <> $1` rather than a guess at how many will be filtered.
//
// ## The strip needed an index and the rail must NOT have one
//
// Every board index leads with `offer_group`, which is the one column G2
// deliberately does not filter on, so the strip read every live row and top-N
// sorted it: 20,000 rows and 1,779 buffers to return six. `0197` adds
// `properties_strip (posted_at DESC, id)` over the same partial predicate and
// takes it to 7 rows and 3 buffers. (`0321` turned its tiebreak to `id DESC`,
// the order G2 reads: inside a run of equal dates the ascending one sorted the run.)
//
// The rail looks like it wants the mirror of that — an index on its three match
// columns plus the date — and measured, that index makes it six times worse:
// 957 buffers against 36, because `city_id IS NOT DISTINCT FROM` is not
// btree-indexable, so the planner wins the predicate and loses the ORDERING it
// was relying on to stop at four. The reasoning and both plans are in the
// migration; the short version is that the absent rail index is a decision.
import {
  type Queryer, type PropertyCard, CARD_COLUMNS, card, PROPERTY_CARD_SCHEMA, withLicenceChecks,
} from './properties.ts';

/** Six, matching what the home page renders. Bounded so the route cannot ask for a board. */
export const STRIP_LIMIT = 6;
export const STRIP_MAX = 24;
/** Four, matching the rail. */
export const SIMILAR_LIMIT = 4;

/**
 * G2. The newest live adverts, across every offer group.
 *
 * NO OFFER FILTER, DELIBERATELY. The home strip is a sample of the board, not a
 * tab of it — a visitor who has not chosen «للبيع» or «للإيجار» should see
 * whichever adverts are newest. G1 is where the choice is made.
 *
 * As the caller, like G1 (W-8a): an advertiser the caller blocked is left out, as the app's strip left them out on
 * Firebase (PropertiesCubit.visibleStrip), in one direction, and a guest's strip is untouched.
 */
export async function propertyStrip(
  db: Queryer, limit: number = STRIP_LIMIT,
): Promise<PropertyCard[]> {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, STRIP_MAX) : STRIP_LIMIT;
  const { rows } = await db.query(
    `SELECT ${CARD_COLUMNS}
       FROM properties_live p
      WHERE NOT EXISTS (SELECT 1 FROM blocks bl
                       WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = p.owner_id)
      ORDER BY p.posted_at DESC, p.id DESC
      LIMIT $1`, [n]);
  return withLicenceChecks(db, rows.map(card));
}

/** How many adverts the sitemap names at most. */
export const SITEMAP_MAX = 5000;

/**
 * The live adverts' addresses for the website's sitemap (5f). Core-only: no route
 * serves it. The SLUG, never the uuid or a legacy id — a sitemap of addresses that
 * redirect is crawled as a sitemap of redirects — and only rows `properties_live`
 * shows, so a sitemap never lists a page that answers 404. Newest first, so the cap
 * drops the oldest.
 */
export async function propertySitemap(
  db: Queryer, limit: number = SITEMAP_MAX,
): Promise<{ slug: string; updatedAt: string }[]> {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, SITEMAP_MAX) : SITEMAP_MAX;
  const { rows } = await db.query(
    `SELECT p.slug, p.updated_at
       FROM properties_live p
      WHERE p.slug IS NOT NULL
      ORDER BY p.posted_at DESC, p.id DESC
      LIMIT $1`, [n]);
  return rows.map((r) => ({
    slug: String(r.slug),
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at ?? ''),
  }));
}

/**
 * G6. Other adverts like this one.
 *
 * THE SUBJECT IS READ FROM THE DATABASE, NOT FROM THE CALLER. The Firestore
 * version took a whole `Property` and read `p.city`, `p.offerGroup` and
 * `p.propertyType` off it, because the caller already had the document. Here the
 * caller has an id, and taking the three match keys as arguments would let a
 * client ask "what is similar to a villa in Riyadh" for a property it never
 * loaded — a different endpoint, and one nobody asked for. The subject is looked
 * up in `properties_live`, so a property the caller may not see seeds nothing.
 *
 * ## TWO STATEMENTS, AND THE FIRST VERSION'S ARGUMENT FOR ONE WAS WRONG
 *
 * This was a single statement with the subject in a CTE, justified as leaving no
 * window in which the subject is live and the neighbours are read against a
 * later state.
 *
 * THE CTE DID BUY AN ATOMICITY. Saying otherwise was this comment's first
 * correction and it overshot — `mokawlon-e6` refuted it in one reading, which is
 * the trouble with a claim that strong. The CTE folded the subject's match-key
 * read and the neighbour read into one statement, so they shared a snapshot and
 * the rail was SELF-consistent: the neighbours reflected the subject's type,
 * offer group and city as of a single instant.
 *
 * What never existed is the consistency the sentence implied. A reader hears
 * "the subject" as the property whose page this is, and the handler resolved
 * THAT at an earlier snapshot: `resolveProperty` selects `id, slug` and nothing
 * else — never the match keys. So the page's subject and the rail's subject were
 * always separate reads, CTE or not, and no arrangement of this function could
 * have joined them.
 *
 * So the CTE bought a real property that protects nobody: rail-self-consistency,
 * whose only failure mode is the subject's type changing in the microseconds
 * between two queries and producing a cosmetically stale rail. Trading that for
 * a measured index reach is a good trade — and the reason it is a good trade is
 * "self-consistency is not page-consistency, and the former is worth less than
 * an unindexed table walk", not "the CTE was atomic against nothing".
 *
 * THAT IS A THIRD CATEGORY, and this file's own lesson had collapsed it into the
 * second. A reason that SOUNDS like a safety property and is not one is worse
 * than no reason. A reason that IS a real safety property but a valueless one is
 * different again — and it has to be retired on its value, because retiring it
 * on its existence invites the next reader to reinstate it by exhibiting the
 * atomicity, which is there.
 *
 * `mokawlon-2f` measured the cost, and it is unbounded rather than merely large.
 * The CTE's values are not known at plan time, so the planner cannot use them as
 * an index condition; it walks `properties_strip` in date order and applies the
 * match as a FILTER, stopping only when it has four. The rarer the combination,
 * the further it walks — and for a combination no other advert shares, it walks
 * the entire live table to return nothing. Measured at 40,000 live rows, on the
 * 7th execution of a prepared statement so the plan is the generic one:
 *
 *     CTE, rare subject       40,000 rows examined, 2,022 buffers, 0 returned
 *     two queries, rare            1 row  examined,     4 buffers, 0 returned
 *     two queries, common        100 rows examined,    27 buffers, 4 returned
 *
 * Unauthenticated, on the detail page of every property, and worst for exactly
 * the advert a buyer is most curious about — a `palace` in a small city is rare
 * by construction. That is the shape to refuse: work proportional to the table
 * for a request whose answer is four rows.
 *
 * AND IT NEEDS NO NEW INDEX, which is the part worth checking before writing a
 * migration. Bound values turn the match into an index condition, and
 * `properties_board_type (offer_group, property_type, posted_at DESC, id DESC)` —
 * built for G1, its tiebreak turned by `0321` to the order G1 and this read —
 * already provides both the condition and the ordering. 2f
 * proposed an application change plus an index and I measured the index out: the
 * existing one serves it, and `0197`'s note that the board's four "serve G1
 * alone" is wrong in the direction that saves work.
 *
 * The staleness this admits is a rail computed from an advert that went non-live
 * between the two reads. It shows one extra card on a page that has already been
 * decided to exist, which is why the atomicity was never worth a plan.
 */
export async function similarProperties(
  db: Queryer, id: string, limit: number = SIMILAR_LIMIT,
): Promise<PropertyCard[]> {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, STRIP_MAX) : SIMILAR_LIMIT;
  const subject = await db.query(
    `SELECT property_type, offer_group, city_id
       FROM properties_live WHERE id = $1::uuid`, [id]);
  const s = subject.rows[0];
  if (s === undefined) return [];

  const { rows } = await db.query(
    `SELECT ${CARD_COLUMNS}
       FROM properties_live p
      WHERE p.id <> $1::uuid
        AND p.property_type = $2
        AND p.offer_group   = $3
        -- IS NOT DISTINCT FROM rather than a plain equals. city_id is nullable
        -- -- the ETL leaves it null for «الكل» and for a city it could not fold
        -- -- and equality would make every such advert similar to nothing,
        -- including to the other adverts with no city. The Firestore version
        -- returned [] outright when the subject had no city; matching null to
        -- null is strictly more useful and cannot widen the rail, because a
        -- null matches only a null.
        --
        -- It is also the one term the index cannot take, which is why it is
        -- third: the first two are the index condition and this filters the
        -- handful of rows they return, in date order, stopping at the limit.
        AND p.city_id IS NOT DISTINCT FROM $4
      ORDER BY p.posted_at DESC, p.id DESC
      LIMIT $5`,
    [id, s.property_type, s.offer_group, s.city_id, n]);
  return withLicenceChecks(db, rows.map(card));
}

/**
 * The response schemas.
 *
 * A BARE ARRAY, NOT `{items}`. Neither of these pages, so there is no cursor to
 * carry and no envelope to put one in. G1 returns `{items, nextCursor}` because
 * it has a second thing to say; saying `{items}` here would imply a `nextCursor`
 * is coming.
 */
export const PROPERTY_LIST_SCHEMA = {
  type: 'object',
  properties: { items: { type: 'array', items: PROPERTY_CARD_SCHEMA } },
  required: ['items'],
} as const;
