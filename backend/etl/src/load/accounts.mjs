// منصة مقاولون — users → accounts. The first loader, and the one every other
// one depends on: `migration_id_map` is written here, and after this every
// later loader turns a phone number into a uuid by looking it up rather than
// by knowing how.
//
// Two rules it follows deliberately.
//
// **Normalisation happens in SQL, not here.** `norm_phone()` and `ar_fold()`
// already exist in the database and are already tested there. A second
// implementation in JavaScript would agree with them until the day it did not,
// which is precisely how `parse_loose_price` shipped parsing «5.000.000» as 5
// against a test comparing the port to a second port. So the phone is
// normalised inside the INSERT and the city is resolved by a query.
//
// **The document id is authoritative over `data.phone`.** The id is what every
// other collection references — `applications/{contractorPhone}`,
// `users/{phone}/goods/…` — so a row where they disagree must key on the one
// the rest of the database uses.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { slugify } from '../slug.mjs';
import { alreadyLoaded } from '../insert.mjs';
import { placeResolver } from '../place.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';

export const id = 'accounts';
export const source = 'users';
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['accounts'];
export const targets = ['accounts'];
// The reasons this loader can produce, and therefore the only ones it may
// clear from a previous run. Declared rather than inferred, so a loader can
// never wipe another's rows for a document they both read.
export const REASONS_HERE = ['phone_duplicate',
                             'location_unresolved'];

export const FLAGS_HERE = ['city_unmapped', 'joined_time_assumed', 'phone_invalid', 'sentinel_city'];
/** «الكل» and the empty string are placeholders the picker wrote, not places. */
const SENTINEL = new Set(['', 'الكل', 'كل المدن', 'all']);

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'accounts');
  // A resumed run reports on what it processed, not on what exists. Counting
  // skipped documents as source rows would make the arithmetic describe a
  // load that did not happen this time.
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  // Clear the open rows for these documents before re-creating them, so a
  // re-run replaces its own register entries instead of adding copies.
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  // Every distinct location resolved once, by the database, using the same
  // `ar_fold` the schema's generated columns are built on. Exact name first,
  // then a listed alias, then a fold of the city name — the order
  // `city-aliases-drift` tests and `normalize_cities.js` used.
  const places = [...new Set(docs.map((d) => (d.data.location ?? '').trim()))]
    .filter((p) => !SENTINEL.has(p));
  const cityOf = new Map();
  if (places.length) {
    const { rows } = await sql.query(`
      WITH want(raw) AS (SELECT unnest($1::text[]))
      SELECT w.raw, c.id, c.region_id
        FROM want w
        LEFT JOIN LATERAL (
          SELECT c.id, c.region_id FROM cities c WHERE c.name_ar = w.raw
          UNION ALL
          SELECT c.id, c.region_id FROM place_aliases a JOIN cities c ON c.id = a.city_id
           WHERE a.alias_folded = ar_fold(w.raw)
          UNION ALL
          SELECT c.id, c.region_id FROM cities c WHERE c.name_folded = ar_fold(w.raw)
          LIMIT 1
        ) c ON true`, [places]);
    for (const r of rows) if (r.id !== null) cityOf.set(r.raw, { city: r.id, region: r.region_id });

    // Whatever the batch could not place goes to the shared resolver, which
    // knows one more rule: a city followed by one of its own districts.
    //
    // NOT re-implemented here. The batch above is a fast path for the common
    // case and the resolver is the definition; adding a fourth UNION arm would
    // make the two disagree the first time either changed, which is the
    // `parse_loose_price` lesson. There are ~115 distinct unplaced strings, so
    // the individual queries cost nothing.
    const fallback = await placeResolver(sql);
    for (const raw of places) {
      if (cityOf.has(raw)) continue;
      const hit = await fallback.city(raw);
      if (hit.city !== null) cityOf.set(raw, { city: hit.city, region: hit.region });
    }
  }

  // Parking a row looks like this, and the drift test reads the source rather
  // than the comments, so an example here is an example:
  //     await q.add(source, d.path, 'phone_duplicate', 'why', json)
  let loaded = 0;
  // Seeded from the database, not empty.
  //
  // A quarantined document is retried on a resume, which is right — a fix to
  // `norm_phone` or a merge decision could make it loadable. But the duplicate
  // check only remembered phones seen in THIS run, so on the second run the
  // three `phone_duplicate` documents no longer looked like duplicates and
  // collided with the rows loaded the first time. The unique index caught it,
  // which is the index doing its job and the loader not doing its own.
  const { rows: have } = await sql.query(
    'SELECT phone FROM accounts WHERE phone IS NOT NULL');
  const seen = new Set(have.map((r) => r.phone));
  for (const d of docs) {
    const raw = d.id;                       // the document id, authoritative
    const data = d.data ?? {};
    const place = (data.location ?? '').trim();

    // Normalised by the database so there is one definition of a phone number.
    const { rows: [norm] } = await sql.query('SELECT norm_phone($1) AS p', [raw]);
    const phone = norm.p;

    if (!phone) q.flag('phone_invalid');
    else if (seen.has(phone)) {
      await q.add(source, d.path, 'phone_duplicate',
                  `normalises to a phone already loaded from another document`,
                  JSON.stringify(data));
      continue;
    }
    if (phone) seen.add(phone);

    let city = null, region = null;
    if (SENTINEL.has(place)) q.flag('sentinel_city');
    else if (cityOf.has(place)) ({ city, region } = cityOf.get(place));
    else {
      q.flag('city_unmapped');
      // And WHICH string, not only how many. The count was always here; the
      // strings were not, so "which aliases are missing" needed the export
      // re-read. Recorded only when somebody TYPED something — the sentinel
      // (blank, `الكل`) is an answer, not a failure to resolve one. The part-row
      // carries no flag of its own: the `q.flag` above is the count, and the two
      // together counted every unmapped city twice (LB).
      await q.addPart(source, `${d.path}#location`, 'location_unresolved',
                      String(data.location ?? ''),
                      JSON.stringify({ location: data.location ?? null }));
    }

    // WHEN THE ACCOUNT JOINED, and with no readable `date` the loader's stand-in, 1 January 2000,
    // Riyadh — never the load's clock, which this once took (`coalesce(…, now())`). The load is one
    // transaction, so every undated account joined at its one instant, the newest in the table: at
    // the head of the directory's newest order (C1) and inside every «انضم خلال», among the twelve
    // newest per trade a newly published project is announced to (`request_review`), and printed as
    // joined that day. At the stand-in it is last in each, as Firebase's string order put the empty
    // `date` the app wrote for every customer it signed up until 16 August 2026 (0adc5e63); a document
    // with no `date` at all was left out of `orderBy('date')`. Flagged `joined_time_assumed` (LB-6c).
    const joined = parseDate(data.date);
    if (joined === null) q.flag('joined_time_assumed');
    const { rows: [row] } = await sql.query(
      `INSERT INTO accounts (
         phone, legacy_phone, name, slug, city_id, region_id, location_raw,
         image_url, about_me, signed_up_as, legacy_serial, legacy_stars,
         legacy_date_text, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING id`,
      [phone, raw, (data.name ?? '').slice(0, 120),
       // The slug needs the uuid the row is about to get, and the row does not
       // exist yet. A placeholder here and a rewrite below is one extra
       // statement per row and keeps the suffix derived from the real id
       // rather than from something that only usually matches it.
       `pending-${d.id.replace(/\W/g, '').slice(0, 40)}-${loaded}`,
       city, region, SENTINEL.has(place) ? null : (city ? null : place),
       data.imageUrl ?? '', (data.aboutMe ?? '').slice(0, 2000),
       data.wasCustomer === false ? 'contractor' : 'customer',
       data.serial ?? null, data.stars ?? null, data.date ?? null,
       joined ?? UNDATED_PHOTO_AT]);

    await sql.query('UPDATE accounts SET slug = $2 WHERE id = $1',
                    [row.id, slugify(data.name, row.id)]);
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'accounts',$2,$3)`, [d.path, row.id, runId]);
    loaded++;
  }

  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  return { sourceRows: docs.length, loaded, quarantined: q.total, flags: q.flags };
}

// Firestore's Timestamp range, which `parseDate` reads inside (below).
const FIRST_INSTANT = Date.parse('0001-01-01T00:00:00.000Z');
const LAST_INSTANT = Date.parse('9999-12-31T23:59:59.999Z');
const held = (ms) => Number.isFinite(ms) && ms >= FIRST_INSTANT && ms <= LAST_INSTANT;

/**
 * The four date shapes this data uses, per the migration plan: a Dart
 * `DateTime.now().toString()` with no zone (41 call sites), an ISO string with
 * one, a Firestore Timestamp already flattened to `{$ts}` by the exporter, and
 * epoch milliseconds. Anything else returns null and the raw text survives in
 * `legacy_date_text`, which is why nothing is lost by failing here.
 *
 * AND ONLY AN INSTANT FIRESTORE COULD HOLD: 1 January 0001 to 31 December 9999,
 * UTC, the range of its Timestamp, inside what Postgres takes for `timestamptz`
 * and `date` alike. Each shape could yield one outside it, and Postgres refused
 * that row and stopped the whole load, in every loader that reads a time: a year
 * 0000 (`22008`), a year past 9999, which `toISOString` writes `+010000-…`
 * (`22009`), a negative year (a syntax error), and an epoch number past the
 * Date's own range, where `toISOString` threw a RangeError before Postgres was
 * asked (mokawlon-2a's reviewer, LB-6c R1). A no-zone value goes to Postgres as
 * written, so it must also read back as written: V8 rolls 30 February over to
 * 2 March and Postgres refuses it.
 */
export function parseDate(v) {
  if (v == null) return null;
  if (typeof v === 'object' && v.$ts) {
    const ms = Date.parse(v.$ts);
    return held(ms) ? new Date(ms).toISOString() : null;
  }
  if (typeof v === 'number') {
    const ms = v < 1e11 ? v * 1000 : v;
    return held(ms) ? new Date(ms).toISOString() : null;
  }
  const s = String(v).trim();
  if (!s) return null;
  // `2026-07-15 19:33:53.661033` — no zone, written by a server in Riyadh.
  //
  // `[T ]`, NOT A SPACE. Dart's `DateTime.toString()` writes the space form and
  // `toIso8601String()` writes the same instant with a `T`, and only the first
  // reached this line. The second fell through to `new Date(s)`, which the ES
  // spec parses as LOCAL time when a date-time form carries no zone — the
  // machine's local time, not Riyadh's. So the answer depended on where the ETL
  // ran, which is recorded nowhere.
  //
  // `mokawlon-3a` measured it over all 1,960 distinct no-zone values in the
  // export, hashing the parsed instants:
  //
  //     TZ=UTC                current 5856695c    fixed 2aba47ad
  //     TZ=Asia/Riyadh        current 2aba47ad    fixed 2aba47ad
  //     TZ=America/New_York   current 6625255a    fixed 2aba47ad
  //
  // Three answers for the same input, and the fixed digest equals the current
  // RIYADH one — the change does not move the correct answer, it makes the
  // correct answer machine-independent. Five values were affected and three of
  // them are `applications.visitAt`: the time a contractor and a customer
  // agreed to meet, shown to both. Loaded on a UTC runner — which is what a
  // container defaults to — a 10:00 appointment becomes 13:00 Riyadh, and the
  // row says the person who turned up on time is the one who is wrong.
  //
  // AND ANCHORED AT THE END, which the space-separated version did not need to
  // be and this one does. `[T ]` alone matches the PREFIX of every ISO string
  // that carries a zone, so `2026-09-07T17:00:00.000Z` became
  // `2026-09-07T17:00:00.000Z+03:00` and `…+03:00` became `…+03:00+03:00` —
  // 3,060 values in the export carry a zone, and all of them would have been
  // corrupted by the one-character fix that repaired five. Caught by the third
  // case of `parse-date-tz.test.mjs`, which exists because a parser that agrees
  // across timezones is also what a parser that pins EVERYTHING to Riyadh looks
  // like, and that fails by three hours in one direction for every row.
  //
  // `s.replace(' ', 'T')` is left alone deliberately: a no-op on a string that
  // already carries the `T`, and spelling it as a conditional would be two ways
  // of saying one thing.
  const local = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(\.\d+)?$/.exec(s);
  if (local) {
    const out = s.replace(' ', 'T') + '+03:00';
    const ms = Date.parse(out);
    return held(ms) && new Date(ms + 3 * 3600e3).toISOString().slice(0, 19) === `${local[1]}T${local[2]}`
      ? out : null;
  }
  const d = new Date(s);
  return held(d.getTime()) ? d.toISOString() : null;
}
