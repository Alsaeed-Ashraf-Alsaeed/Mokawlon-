// منصة مقاولون — the contractor half of a user document.
//
// One Firestore document becomes up to seven rows across seven tables, which
// is the whole reason for the migration: `users/{phone}` carries a profile, a
// trade list, a service area, a portfolio, two kinds of legacy review and a
// per-criterion rating map, all as fields and arrays on one document, and
// every board that reads them scans the collection.
//
// Runs after `accounts` and in the same transaction, because it needs the
// uuids that loader wrote and because a half-migrated contractor is worse than
// none: a profile with no trades is a row that appears in the directory and
// matches no filter.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { readBool } from '../enum-read.mjs';
import { parseDate } from './accounts.mjs';
import { alreadyLoaded } from '../insert.mjs';
import { placeResolver } from '../place.mjs';
import { redactNationals } from '../phone-identity.mjs';

export const id = 'contractors';
export const source = 'users';
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['contractor_profiles'];
export const targets = ['contractor_profiles', 'contractor_trades', 'contractor_service_areas',
                        'contractor_portfolio', 'contractor_comments_legacy',
                        'contractor_legacy_assessments', 'contractor_criteria_avg'];
export const after = ['accounts'];
export const REASONS_HERE = ['third_party_number_redacted', 'account_not_loaded', 'services_overflow', 'bad_element',
                             'duplicate_service', 'freetext_overflow',
                             // The two `expected` reasons. They write register rows
                             // like any other, so they must be cleared like any other.
                             'customer', 'no_was_customer_flag'];

export const FLAGS_HERE = ['boolean_value_coerced', 'counter_disagrees', 'criterion_dropped', 'duplicate_dropped', 'field_truncated', 'partial_document',
                           'unknown_trade'];
const MAX_TRADES = 20;
/** `review_criterion` (0015): the four the app shows, by name. */
const CRITERIA = ['workmanship', 'punctuality', 'cleanliness', 'priceAccuracy'];

/**
 * The address the old site gave a photograph.
 *
 * A Firestore project entry has no id, so `photoIdFor`
 * (`webapp/src/lib/models/idea.ts`) made one out of the image URL —
 * `encodeURIComponent(imageUrl.trim())` — and that string IS `/ideas/{id}` on
 * the live site. This reproduces it, because there is nothing in the export to
 * carry, and `loaders.test.mjs` pins the two definitions against each other.
 *
 * NULL, NOT `''`, WHEN THERE IS NOTHING TO ENCODE. An entry with no image never
 * had a page — the gallery skipped it — and `''` would be the same non-address
 * on every such row, so `/ideas/` could resolve to a photograph. NULL also keeps
 * those rows out of `contractor_portfolio_legacy`, which is partial on NOT NULL.
 */
/**
 * WHEN A WORK PHOTOGRAPH HAS NO READABLE DATE: 1 January 2000, Riyadh — before anything the
 * platform could hold, so an undated old photograph sorts AFTER every dated one in the
 * gallery (owner, BD, 19 September 2026). It was the load's `now()`, which is one instant for
 * every undated row in the load's single transaction and the newest in the table, so they
 * led the gallery as "newest" (`mokawlon-47`, 10 audit). No page prints a photograph's
 * `created_at`, so no reader sees the year; the raw text stays in `legacy_date_text`.
 */
export const UNDATED_PHOTO_AT = '2000-01-01T00:00:00+03:00';

export function legacyPhotoIdFor(imageUrl) {
  const trimmed = String(imageUrl ?? '').trim();
  return trimmed === '' ? null : encodeURIComponent(trimmed);
}

export async function run({ sql, dir, runId, log }) {
  const places = await placeResolver(sql);
  const done = await alreadyLoaded(sql, 'contractor_profiles');
  // EVERY user document, not the ones this loader likes.
  //
  // This was `.filter(d => !done.has(d.path) && d.data?.wasCustomer === false)`,
  // and the length of what survived became `sourceRows`. So the gate
  // `source_rows = loaded_rows + quarantined` was reconciling a population the
  // loader had already chosen: `2521 = 2518 + 3` balances whatever the filter
  // dropped. The runner refuses to take the loader's word for `loaded` and was
  // still taking its word for the denominator — the tautology surviving in the
  // operand nobody changed. (`mokawlon-3a`, who checked that one.)
  //
  // And `=== false` / `=== true` partition nothing: five documents matched
  // neither, because an absent field satisfies neither, and left the arithmetic
  // on neither side. They are junk in this export. That is a fact about this
  // export, not a property of the pipeline.
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  // Clear the open rows for these documents before re-creating them, so a
  // re-run replaces its own register entries instead of adding copies.
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  // The identity map, not a recomputation of it. Every later loader turns a
  // source path into a uuid this way rather than by knowing how phones become
  // accounts — one definition, written by the loader that owns it.
  const { rows: idRows } = await sql.query(
    `SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'accounts'`);
  const accountOf = new Map(idRows.map((r) => [r.source_path, r.entity_id]));

  // Trades resolved by the database's own fold, for the same reason the city
  // was: `ar_fold` is already defined and already tested there.
  const { rows: tradeRows } = await sql.query(
    `SELECT id, label, label_folded FROM trades`);
  const tradeExact = new Map(tradeRows.map((t) => [t.label, t.id]));
  const tradeFolded = new Map(tradeRows.map((t) => [t.label_folded, t.id]));

  const counts = { profiles: 0, trades: 0, areas: 0, portfolio: 0,
                   comments: 0, assessments: 0, criteria: 0, freetext: 0 };

  for (const d of docs) {
    const data = d.data ?? {};
    // `wasCustomer === false` is the discriminator the rules used and the one
    // `0030_contractors.sql` turns into a row: a contractor is an account with
    // a profile. Absent means customer — an account that predates the field is
    // not in the directory, and `paginateAllWorkers` never returned it either.
    // Recorded, not filtered. "This user is a customer" is a decision, and a
    // decision that leaves no row is a subtraction nobody can audit. Both land
    // as `kind='expected'`, so they count toward the arithmetic without burying
    // the handful of rows a person actually has to read.
    if (data.wasCustomer !== false) {
      // TWO calls with LITERAL reasons rather than one with a ternary. The
      // declaration test reads these statically and cannot verify a computed
      // reason — which is the right rule: a reason that is only knowable at
      // run time cannot be checked against what the loader declares it clears.
      const src = JSON.stringify({ wasCustomer: data.wasCustomer ?? null,
                                  name: data.name ?? null });
      if (data.wasCustomer === true) {
        await q.expected(source, d.path, 'customer',
                         'wasCustomer is true — no directory profile to build', src);
      } else {
        await q.expected(source, d.path, 'no_was_customer_flag',
                         'wasCustomer is neither true nor false; treated as a customer, '
                         + 'which is what the old filter did without saying so', src);
      }
      continue;
    }
    const account = accountOf.get(d.path);
    if (!account) {
      // NOT a silent `continue`. The first version of this line skipped these
      // and counted them nowhere, so `loaded` came up three short of
      // `considered` and `migration_runs_check` refused the run — which is the
      // gate doing precisely the job the previous commit had accidentally made
      // impossible for it. A document this loader was asked about and did not
      // load is quarantined, with the reason pointing at the row that explains
      // it rather than restating it.
      await q.add(source, d.path, 'account_not_loaded',
                  'its accounts row was quarantined; see that reason',
                  JSON.stringify({ wasCustomer: data.wasCustomer }));
      continue;
    }

    // THE RATING, as the source counted it, with the score the database computes from it (LB-2c). The
    // insert wrote the count, the sum and the average and no score, and `(rating_count = 0) =
    // (rating_score IS NULL)` (0030) refused every rated contractor: the first rating anybody gave
    // before the cutover would have stopped the whole load. The score is `rating_score()`'s, the
    // function the review trigger uses. A count whose average is not a rating (not a number, or
    // outside 1..5) cannot be stored at all (`rating_avg` 1..5), nor can a count that is not a whole
    // number (`int`), nor a sum `rating_sum` (numeric(10,2)) cannot hold: each was a cast error that
    // rolled back the whole load. Any of them loads unrated, flagged `counter_disagrees`, and the
    // profile verifier names the document: it compares the count with the source.
    //
    // `commulativeRating` is the AVERAGE, whatever its name says: `onReviewWritten` (backend/functions)
    // writes the aggregation query's `average('rate')` there, and the old client wrote a sum over a
    // count before it. This read it as the sum and divided it by the count again, so a contractor rated
    // 4.5 by two people loaded at 2.25, and one rated by five loaded unrated. The sum `rating_sum` holds
    // is the average times the count, to the column's two places: whole stars over whole reviews make
    // a whole sum, and the float product lands a hair off it.
    const ratingCount = Number(data.ratingCount ?? 0);
    const ratingAvg = ratingCount > 0 ? Number(data.commulativeRating ?? 0) : null;
    const ratingSum = ratingCount > 0 ? Math.round(ratingAvg * ratingCount * 100) / 100 : 0;
    // An average of at least 1 keeps the count at or below the sum, so the sum's bound is the count's.
    const rated = Number.isInteger(ratingCount) && ratingCount > 0 && Number.isFinite(ratingAvg)
      && ratingAvg >= 1 && ratingAvg <= 5 && ratingSum <= 99999999.99;
    if (ratingCount !== 0 && !rated) q.flag('counter_disagrees');
    // Open for work, read as both apps read it (`asBool`): `0` and "false" are closed (rev, LB-1b).
    const available = readBool(data.isAvailable, true);
    if (available.unknown) q.flag('boolean_value_coerced');
    // THE PROFILE IS THE ACCOUNT'S OWN DOCUMENT, so it was created when the account was, as far as the
    // export can say: the same `date`, read the same way, the stand-in when it does not parse (LB-6c).
    // It took the column's `DEFAULT now()`. Nothing reads it yet — C1 orders by the ACCOUNT's
    // `created_at`, and `contractor_profiles_newest` has no consumer (0030) — and the account's flag,
    // `joined_time_assumed`, already counts the document, so it is not counted twice here.
    await sql.query(
      `INSERT INTO contractor_profiles (
         account_id, is_available, hourly_rate_text, rating_count, rating_sum,
         rating_avg, rating_score, quote_responses, quote_response_minutes, services_freetext,
         created_at)
       VALUES ($1,$2,$3,$4,$5,$6,rating_score($4::int, $6::numeric),$7,$8,$9,$10)`,
      [account,
       available.value,
       rateText(data.hourlyRate, q),
       // Every one of these is 0 across all 3,053 documents that have them —
       // nobody has ever been rated. Carried anyway rather than defaulted,
       // because "the source said zero" and "we assumed zero" are different
       // claims and only one of them survives somebody asking later.
       rated ? ratingCount : 0,
       rated ? ratingSum : 0,
       rated ? ratingAvg : null,
       // NOT `data.quoteResponses`. `trg_applications_count` increments this
       // for every application that loads, so seeding it from the source makes
       // the final value source + loaded — double-counted. The schema's own
       // rule is that counters are maintained rather than counted, and the
       // trigger is the maintainer. Verifier G checks the result against a
       // from-scratch recompute.
       //
       // The Firestore number is not simply discarded: where it disagrees with
       // what the trigger builds, that difference is applications filed and
       // later deleted, which is a fact worth seeing rather than a value worth
       // overwriting. `counter_disagrees` flags it and the export keeps both.
       0, 0,
       [],
       parseDate(data.date) ?? UNDATED_PHOTO_AT]);
    // One identity-map row per source document this loader landed. It is what
    // `L2` joins through, and it is now also what the runner counts to check
    // this loader's own arithmetic — a loader does not get to both do the work
    // and report on it.
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'contractor_profiles',$2,$3)`, [d.path, account, runId]);
    if (Number(data.quoteResponses ?? 0) > 0) q.flag('counter_disagrees');
    counts.profiles++;

    // --- trades -----------------------------------------------------------
    const services = Array.isArray(data.services) ? data.services : [];
    const freetext = [];
    let ordinal = 0;
    const usedTrade = new Set();
    // Indexed, because a dropped service now records WHICH one it was.
    for (const [i, raw] of services.entries()) {
      const name = String(raw ?? '').trim();
      if (!name) continue;
      if (ordinal >= MAX_TRADES) {
        await q.addPart(source, `${d.path}#services[${MAX_TRADES + 1}..]`, 'services_overflow',
                        `more than ${MAX_TRADES} services; the whole list is in source_json`,
                        JSON.stringify(services), 'partial_document');
        break;
      }
      let tradeId = tradeExact.get(name);
      if (tradeId === undefined) {
        const { rows: [f] } = await sql.query('SELECT ar_fold($1) AS f', [name]);
        tradeId = tradeFolded.get(f.f);
      }
      if (tradeId === undefined) { freetext.push(name); q.flag('unknown_trade'); continue; }
      if (usedTrade.has(tradeId)) {
        // The same trade twice — deduplicated by TRADE, so two spellings of one
        // trade land here as well. Correct to drop, and it was dropped SILENTLY:
        // "2 services became 1 trade" then had no explanation, and the
        // strengthened L2 could not tell it from a service going missing. A
        // `continue` that is right still has to say so.
        await q.addPart(source, `${d.path}#services[${i + 1}]`, 'duplicate_service',
                        'this contractor already has that trade', JSON.stringify(name),
                        'duplicate_dropped');
        continue;
      }
      usedTrade.add(tradeId);
      ordinal++;
      await sql.query(
        `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
         VALUES ($1,$2,$3,$4)`, [account, tradeId, ordinal, ordinal === 1]);
      counts.trades++;
    }
    if (freetext.length) {
      // `services_freetext` is capped at 20 by a CHECK. `.slice(0, 20)` dropped
      // the rest silently AND `counts.freetext` counted them as loaded, so the
      // verifier was told about services that are not in the row.
      const kept = freetext.slice(0, 20);
      for (const [k, extra] of freetext.slice(20).entries()) {
        await q.addPart(source, `${d.path}#services[over:${k + 21}]`, 'freetext_overflow',
                        'past the twentieth free-text service', JSON.stringify(extra),
                        'partial_document');
      }
      await sql.query('UPDATE contractor_profiles SET services_freetext = $2 WHERE account_id = $1',
                      [account, kept]);
      counts.freetext += kept.length;
    }

    // --- service area -----------------------------------------------------
    // The account already resolved its city; reusing that resolution rather
    // than repeating it means the two cannot disagree.
    //
    // A location naming several cities is served in each, the first as primary
    // (owner decision A, YOUR-STEPS, 11 September 2026). The first still comes
    // from the account row, so the account and its areas cannot disagree about
    // which city leads.
    const { rows: [acc] } = await sql.query(
      'SELECT city_id FROM accounts WHERE id = $1', [account]);
    if (acc.city_id !== null) {
      const named = (await places.city(data.location)).cities;
      const areas = named && named[0] === acc.city_id ? named : [acc.city_id];
      for (const [k, cityId] of areas.entries()) {
        await sql.query(
          `INSERT INTO contractor_service_areas (account_id, city_id, is_primary)
           VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [account, cityId, k === 0]);
        counts.areas++;
      }
    }

    // --- portfolio, comments, assessments ---------------------------------
    //
    // `legacy_photo_id` IS THE ADDRESS THE OLD SITE GAVE THE PHOTOGRAPH, and it
    // is computed here because it was computed there: a project entry has no id
    // of its own, so `photoIdFor` (`webapp/src/lib/models/idea.ts`) made one out
    // of the image URL — `encodeURIComponent(imageUrl.trim())` — and that string
    // is the whole of `/ideas/{id}` on the live site. Reproduced rather than
    // carried because there is nothing in the export to carry.
    //
    // TRIMMED, AND NULL WHEN THERE IS NOTHING TO ENCODE. `photoIdFor` trims, so
    // an untrimmed copy would mint an address that does not match the live one
    // for any entry with stray whitespace. And an entry with no image never had
    // a page at all — the gallery skipped it — so an empty URL must store NULL
    // rather than `''`: the empty string is not an address, it would be the SAME
    // non-address on every such row, and `/ideas/` could then resolve to a
    // photograph. NULL also keeps those rows out of the partial index.
    //
    // Without this column C8's legacy arm is a door onto an empty room: the
    // query is correct, the index is there, and nothing has ever matched it.
    counts.portfolio += await loadArray(sql, q, d, data.projects, 'projects', async (p, i) => {
      const imageUrl = String(p.imageUrl ?? '');
      return sql.query(
        `INSERT INTO contractor_portfolio
           (account_id, ordinal, title, note, image_url, legacy_date_text, created_at,
            legacy_photo_id)
         VALUES ($1,$2,$3,$4,$5,$6, coalesce($7::timestamptz, $9::timestamptz), $8)`,
        [account, i, String(p.name ?? '').slice(0, 120), String(p.comment ?? '').slice(0, 2000),
         imageUrl, p.date ?? null, parseDate(p.date), legacyPhotoIdFor(imageUrl), UNDATED_PHOTO_AT]);
    });

    counts.comments += await loadArray(sql, q, d, data.comments, 'comments', async (c, i) => {
      // A phone number in an author's name is somebody else's: measured, all
      // seven were a third account's. Blanked on load and each one recorded,
      // without the digits (owner decision D, YOUR-STEPS, 11 September 2026).
      const author = redactNationals(String(c.commenterName ?? ''));
      if (author.redacted) {
        await q.addPart(source, `${d.path}#comments[${i}].commenterName`, 'third_party_number_redacted',
                        `${author.redacted} phone number(s) blanked from a comment author's name`,
                        JSON.stringify({ field: 'commenterName', numbers: author.redacted }));
      }
      // NO READABLE DATE IS NO TIME: NULL, which this column allows and defaults to nothing, never the
      // load's clock, which it took (`coalesce(…, now())`). Not the stand-in either: that is for a
      // column that must hold a time, and NULL here means only "none". Nothing reads it; the raw text
      // stays in `legacy_date_text` (LB-6c). Nothing stands in, so nothing is flagged.
      return sql.query(
        `INSERT INTO contractor_comments_legacy
           (account_id, ordinal, body, author_name, author_image_url, legacy_date_text, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::timestamptz)`,
        [account, i, String(c.body ?? '').slice(0, 2000), author.text.slice(0, 120),
         c.commenterImageUrl ?? '', c.date ?? null, parseDate(c.date)]);
    });

    counts.assessments += await loadArray(sql, q, d, data.assessments, 'assessments', async (a, i) =>
      sql.query(
        `INSERT INTO contractor_legacy_assessments (account_id, ordinal, payload, legacy_date_text)
         VALUES ($1,$2,$3,$4)`, [account, i, JSON.stringify(a), a.date ?? null]));

    // --- the per-criterion averages ---------------------------------------
    // As the app read them (`review_widgets.dart`): the four criteria by name, a number above zero,
    // held to 1..5. Anything else was never shown. An average also needs its count above zero
    // (`score_count > 0`, 0030), and the count is the contractor's rating count. Before LB-2c a fifth
    // name failed the enum cast, and a zero count or an average out of range failed a CHECK, and either
    // rolled back the whole load (`ON CONFLICT DO NOTHING` catches neither). Such an entry is skipped,
    // flagged `criterion_dropped`.
    // The criteria's count is the rating's, so a profile that loaded unrated carries none.
    const criteriaCount = rated ? ratingCount : 0;
    for (const [criterion, avg] of Object.entries(data.criteriaAvg ?? {})) {
      if (!CRITERIA.includes(criterion) || typeof avg !== 'number' || !Number.isFinite(avg) || avg <= 0
          || !(criteriaCount > 0)) {
        q.flag('criterion_dropped');
        continue;
      }
      await sql.query(
        `INSERT INTO contractor_criteria_avg (account_id, criterion, avg_score, score_count)
         VALUES ($1,$2::review_criterion,$3,$4) ON CONFLICT DO NOTHING`,
        [account, criterion, Math.min(5, Math.max(1, avg)), criteriaCount]);
      counts.criteria++;
    }
  }

  log(`  ${Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ')}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);

  // `loaded` is COUNTED, not derived.
  //
  // The first version returned `docs.length - q.total`, which makes
  // `migration_runs_check` — `source_rows = loaded_rows + quarantined` —
  // arithmetically true for every possible input:
  //
  //     docs.length = (docs.length − q.total) + q.total
  //
  // So the strongest control in this pipeline could not fail for this loader.
  // Inserting zero profiles, throwing partway through a document and
  // swallowing it, skipping every document missing a field: all of them
  // commit. The check was real and its two sides were the same number.
  // (`mokawlon-40`.)
  //
  // A source document that is a customer is neither loaded nor quarantined —
  // it has no contractor row by design — so it is subtracted from the source
  // count rather than counted as loaded. That keeps the arithmetic honest in
  // both directions: `considered` is what this loader was actually asked about.
  // `docs` is already only the contractor documents this run had to consider,
  // so the source count is its length rather than a second filter that could
  // disagree with the loop above it.
  return { sourceRows: docs.length, loaded: counts.profiles, quarantined: q.total,
           flags: q.flags, rows: counts };
}

/**
 * `hourlyRate` is free text and people put things in it. 80 of the 87
 * non-empty values are a bare number; one is 215 characters of «السلام عليكم»
 * — a greeting typed into a rate field. The column caps at 40, so the choice
 * is truncate or refuse, and refusing loses a contractor over a field nobody
 * reads. Truncated and flagged, with the full value still in the export.
 */
function rateText(v, q) {
  if (v == null || v === '') return null;
  const s = String(v);
  if (s.length <= 40) return s;
  q.flag('field_truncated');
  return s.slice(0, 40);
}

/** An array of maps becomes rows. A non-map element is parked, not skipped. */
async function loadArray(sql, q, doc, arr, field, insert) {
  if (!Array.isArray(arr)) return 0;
  let n = 0, ordinal = 0;
  for (const el of arr) {
    ordinal++;
    if (!el || typeof el !== 'object' || Array.isArray(el)) {
      await q.addPart('users', `${doc.path}#${field}[${ordinal}]`, 'bad_element',
                      `${field}[${ordinal}] is ${el === null ? 'null' : typeof el}, not a map`,
                      JSON.stringify(el), 'partial_document');
      continue;
    }
    await insert(el, ordinal);
    n++;
  }
  return n;
}
