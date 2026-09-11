// منصة مقاولون — the addresses the site already serves, and who they now belong to.
//
// A DERIVED loader: it reads no export collection. Every address it records is
// one that `webapp/src/app/sitemap.ts` publishes today, paired with the row that
// document became — which `migration_id_map` already knows. That is deliberate:
// the addresses have to be the ones the site actually serves, not the ones the
// schema wishes it served, or the redirects point at the right rows from the
// wrong keys.
//
// WHY IT MATTERS, in the order the consequences arrive:
//
//  1. With this table empty there are no 301s at all. `legacy_slugs`'s own
//     sentence is "they keep working, as 301s, for at least a year" — and with
//     zero rows every published address 404s on day one. No attacker required,
//     and it is the larger half. 3,071 contractor addresses, 624 marketplace
//     addresses, and the `{phone}__{date}` forms behind them.
//  2. `trg_slug_not_reserved` reads this table, so with it empty the guard
//     matches nothing and every published address can be adopted as a live
//     row's slug. `accounts.slug UNIQUE` hides this in casual testing, because
//     it refuses a squatter while the ORIGINAL row still holds the address —
//     so the protection is present whenever it is unnecessary and absent
//     exactly when the address outlives the row, which is the case the 301 is
//     for. (`mokawlon-3a` found the table empty; `mokawlon-90` proved the
//     trigger sound by populating it by hand and re-running the squat.)
//
// ON ORDERING. A reviewer argued this must load FIRST, before any loader that
// assigns a slug, or the reservation cannot protect rows already written. The
// timing is right and the conclusion does not follow here: `trg_slug_not_reserved`
// opens with `IF app_is_etl() THEN RETURN NEW`, so ETL-assigned slugs are never
// checked against this table whatever the order. The guard's job begins at
// cutover, against rows the application writes. It also CANNOT load first —
// `entity_id` is the uuid of a row that does not exist until its loader has run.
//
// What that trade costs is checked rather than assumed: `S` asserts no
// ETL-assigned slug collides with a reserved address, which is the one thing
// the bypass could hide.
//
// `entity_id` has NO foreign key, on purpose — a 301 has to outlive the row it
// points at, and an FK would delete the redirect along with the target. So
// nothing referential will catch a row pointing at nothing, and `L17` does it
// explicitly. (`mokawlon-90`, who found four rows surviving a
// `TRUNCATE accounts CASCADE` for exactly that reason.)
import { Quarantine } from '../quarantine.mjs';

export const id = 'legacy-slugs';
export const source = '(derived)';
export const sources = [];
/** No export collection is read: the denominator is what this derives. */
export const derived = true;
export const targets = ['legacy_slugs'];
export const entities = [];
export const after = ['accounts', 'requests', 'properties', 'listings', 'ads'];
export const REASONS_HERE = ['legacy_slug_unusable'];

/**
 * Each address the live site serves, and where it comes from.
 *
 * `entity` is `notification_target`, which is what `trg_slug_not_reserved`
 * casts the table name to — so the values here are the values the guard looks
 * for, not a parallel vocabulary that happens to read the same.
 */
const ADDRESSES = [
  {
    // `/contractor/{phone}` — 2,513 of these are in the sitemap, and the phone
    // IS the address. This is the set the migration is replacing with slugs,
    // so it is also the set whose inbound links are worth the most.
    entity: 'worker',
    // CONTRACTORS ONLY, and it is a security property rather than a tidy-up.
    //
    // `sitemap.ts:63` builds these from `allContractorPhones`, which filters
    // `wasCustomer == false` — so a customer's `/contractor/{phone}` was never
    // published. Including them meant 553 redirects for URLs the site never
    // served, and `slug_resolve('worker', X)` returning non-null for them is a
    // membership oracle: it turns a phone number into "this person has a
    // Mokawlon account" for anyone holding the app role. For a contractor that
    // is already public, because the sitemap says so. For everybody else it is
    // not.
    //
    // A contractor profile is the same discriminator one representation later,
    // so this asks the database what the sitemap asks Firestore. (`mokawlon-3a`,
    // who found it by reading what the sitemap publishes rather than assuming
    // the set was uniform — their own diagnosis of the recommendation that
    // caused the previous regression.)
    sql: `SELECT a.legacy_phone AS old_slug, a.id AS entity_id
            FROM accounts a
            JOIN contractor_profiles p ON p.account_id = a.id
           WHERE a.legacy_phone IS NOT NULL`,
  },
  {
    // `/properties/{firestoreId}` — the document id, straight from the path.
    entity: 'property',
    sql: `SELECT split_part(m.source_path, '/', 2) AS old_slug, m.entity_id
            FROM migration_id_map m
           WHERE m.entity = 'properties' AND m.source_path LIKE 'properties/%'`,
  },
  {
    // `/marketplace/{listingId}` — the current form.
    entity: 'listing',
    sql: `SELECT split_part(m.source_path, '/', 2) AS old_slug, m.entity_id
            FROM migration_id_map m
           WHERE m.entity = 'listings' AND m.source_path LIKE 'listings/%'`,
  },
  {
    // `/marketplace/{phone}__{date}` — the older form, still resolvable today
    // through `legacySlug` and deliberately no longer advertised in the sitemap
    // because emitting it would put a seller's phone back into it. Inbound
    // links and bookmarks are exactly what a 301 is for.
    entity: 'listing',
    sql: `SELECT legacy_slug AS old_slug, id AS entity_id
            FROM listings WHERE legacy_slug IS NOT NULL`,
  },
  {
    // `/requests/{date}` — `requestSlugFor` is `encodeURIComponent(date)`, so
    // the stored key is the raw date and the encoding belongs to the URL.
    entity: 'request',
    sql: `SELECT split_part(m.source_path, '/askedServices/', 2) AS old_slug, m.entity_id
            FROM migration_id_map m
           WHERE m.entity = 'requests' AND m.source_path LIKE '%/askedServices/%'`,
  },
  {
    // `/ads/{firestoreId}`.
    entity: 'sponsoredAd',
    sql: `SELECT split_part(m.source_path, '/', 2) AS old_slug, m.entity_id
            FROM migration_id_map m
           WHERE m.entity = 'sponsored_ads' AND m.source_path LIKE 'sponsoredAds/%'`,
  },
];

/**
 * How many distinct addresses the site serves, counted by Postgres.
 *
 * The runner calls this instead of taking `sourceRows` from the loop that
 * produced the rows. That is not ceremony: the previous version compared the
 * loader's number to itself, and a loader dropping every second address
 * reported five of ten with both controls green — the drop is upstream of the
 * row delta AND of the self-report, so neither could see it.
 *
 * It is the same queries `ADDRESSES` uses, unioned and counted DISTINCT, so it
 * moves with them. What it does not share is the JavaScript that iterates them,
 * which is where a `continue` hides. (`mokawlon-40`.)
 */
export async function denominator({ sql }) {
  const union = ADDRESSES.map((a) =>
    `SELECT ${"'"}${a.entity}${"'"} AS e, old_slug FROM (${a.sql}) x`).join(' UNION ');
  const { rows: [n] } = await sql.query(
    `SELECT count(DISTINCT (e, old_slug))::int AS n FROM (${union}) all_addresses`);
  return n.n;
}

export async function run({ sql, runId, log }) {
  const q = new Quarantine(sql, runId);
  void runId;
  let derivedRows = 0, loaded = 0;
  const counts = {};

  // Distinct addresses: two queries can derive the same one, and that is one
  // address rather than two. Counting both would put a number in `sourceRows`
  // that no count of rows could satisfy.
  const seen = new Set();

  for (const a of ADDRESSES) {
    const { rows } = await sql.query(a.sql);
    for (const r of rows) {
      const slug = String(r.old_slug ?? '').trim();
      // The key is injective ONLY because `entity` is a closed enum with no `|`
      // in any of its six labels: if the entities differ the strings differ
      // before the first `|`, and if they match then the slugs must too. A slug
      // MAY contain one — the CHECKs on `slug` exclude only slash and
      // whitespace, and `old_slug` restricts nothing — so the whole guarantee
      // rests on `notification_target`, which is defined in `0160`, three files
      // away. If that ever became text, two addresses would collide and one
      // would be dropped SILENTLY: the primary key only catches true duplicates
      // and never sees the one this discarded. (`mokawlon-90` and `mokawlon-3a`,
      // independently, on a concern I raised as a bug and which is not one.)
      const key = `${a.entity}|${slug}`;
      if (seen.has(key)) continue;              // the same address, derived twice
      seen.add(key);
      derivedRows++;
      // An address that cannot be stored is RECORDED, not flagged. A flag is a
      // count and is not one of the three terms of `source_rows = loaded_rows +
      // quarantined`, so a flagged address would sit in the denominator and in
      // neither of the others — making the run unclosable the moment one
      // appeared, with a failure that reads as a data problem. It is also
      // decidable: that URL is in the sitemap and nothing will answer for it.
      // (`mokawlon-90`.)
      if (!slug || slug.length > 200) {
        await q.add('(derived)', `${a.entity}/${slug.slice(0, 80) || '(empty)'}`,
                    'legacy_slug_unusable',
                    `a published ${a.entity} address that cannot be stored`,
                    JSON.stringify({ entity: a.entity, length: slug.length }));
        continue;
      }
      // `ON CONFLICT DO NOTHING` is a MECHANISM here, not an optimisation: a
      // listing reached by both its id and its `{phone}__{date}` form yields two
      // rows with the same (entity, old_slug) only if the two forms coincide,
      // and the first is the one the sitemap advertises.
      const res = await sql.query(
        `INSERT INTO legacy_slugs (entity, old_slug, entity_id)
         VALUES ($1::notification_target, $2, $3)
         ON CONFLICT (entity, old_slug) DO NOTHING`,
        [a.entity, slug, r.entity_id]);
      if (res.rowCount) { loaded++; counts[a.entity] = (counts[a.entity] ?? 0) + 1; }
    }
  }

  log(`  ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' ') || 'none'}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  // A derived loader's denominator is what it derived, and the three terms
  // partition it: every distinct address is either a row or a register entry.
  //
  // `loaded` was `derivedRows` here, with the honest count already in scope and
  // thrown away. The runner measures a row DELTA for a derived loader, so any
  // address that did not become a row would have failed the run — with a message
  // about identity-map rows, for the one loader that writes none.
  return { sourceRows: derivedRows, loaded, quarantined: q.total, flags: q.flags };
}
