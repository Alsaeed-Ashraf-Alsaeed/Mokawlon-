// منصة مقاولون — the checks that decide whether a load may be called finished.
//
// Written BEFORE the loaders, deliberately. A loader that silently skips rows
// produces a database that looks complete, and the only thing that can tell
// the difference is a check written without the loader in front of it — one
// asking "what would wrong look like", rather than one written afterwards by
// somebody who already believes the load worked.
//
// Every verifier here has a test in `test/verifiers.test.mjs` that breaks the
// data in the exact way that verifier exists to catch, and asserts it goes red.
// A verifier nobody has seen fail is a verifier that agrees with you.
//
// Each returns { ok, detail, counts? }. `ok: false` fails the pipeline.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { complaintDigest, digest, shape } from './canonical.mjs';
// The loader's own field definitions, so L9 compares against the thing that
// wrote the row rather than against a second reading of it.
import { FIELDS, build } from './load/social.mjs';
import { normaliseGood, modeAsSent, foldModes, loadedKeys } from './load/listings.mjs';
import { catalogueKeys as propertyKeys } from './load/properties.mjs';
import { FIELDS as NOTIF_FIELDS } from './load/notifications.mjs';
import { FIELDS as MOD_FIELDS } from './load/moderation.mjs';
import { sentAtOf, withdrawnAtOf } from './load/chats.mjs';
import { parseDate } from './load/accounts.mjs';
import { UNDATED_PHOTO_AT } from './load/contractors.mjs';
import { placeResolver } from './place.mjs';
import { nationalsIn, identitiesIn, SQL_NUMBER_PREFILTER, titleCarriesNumber, digitsOf } from './phone-identity.mjs';
import { NOT_YET_LOADED, NO_TRANSITION } from './transitions.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
// ONE ANSWER TO «WHERE IS THE DATA», re-exported rather than restated. There
// were two, and they disagreed: this one honoured `EXPORT_DIR` and the copy in
// `phone-census.mjs` did not, so every `L` verifier read an export the PII
// census then reported as absent — a silent skip on the half of that check
// which can tell a real number from an invented one. (`mokawlon-3a`, running
// the suite from a worktree with the variable set.)
export { EXPORT_DIR } from './phone-census.mjs';
import { EXPORT_DIR } from './phone-census.mjs';

/** One collection's exported documents, as objects. */
export function load(name, dir = EXPORT_DIR) {
  const file = join(dir, `${name.replace(/[*/]/g, '_')}.jsonl`);
  if (!existsSync(file)) throw new Error(`no export for ${name} at ${file}`);
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
export const manifest = (dir = EXPORT_DIR) =>
  JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

// ---------------------------------------------------------------------------
// Export-side. These need no database and run the moment an export exists,
// which is what makes them worth having: they fail before a loader is written
// rather than after one has run.
// ---------------------------------------------------------------------------

/**
 * F — every document still hashes to the digest recorded beside it.
 *
 * The export is the input to everything downstream, so "these bytes are the
 * bytes that came out of Firestore" is the assumption every later check rests
 * on. A truncated write, a half-finished run, an edited line: all of them look
 * like ordinary data to a loader.
 */
export const exportIntact = {
  id: 'F', name: 'every exported document hashes to its recorded digest',
  run({ dir }) {
    const m = manifest(dir);
    const bad = [];
    let checked = 0;
    for (const name of Object.keys(m.collections)) {
      for (const doc of load(name, dir)) {
        const { digest: recorded, ...rest } = doc;
        checked++;
        if (digest(rest) !== recorded) bad.push(`${shape(doc.path)}: recorded ${recorded?.slice(0, 12)}, recomputed ${digest(rest).slice(0, 12)}`);
      }
    }
    return { ok: bad.length === 0, counts: { checked }, detail: bad.slice(0, 5) };
  },
};

/**
 * S — the export holds as many documents as Firestore says it has.
 *
 * The member this set did not have. `A` and `F` both derive from the same
 * walk: `A` compares a count taken inside the paging loop against the lines
 * that loop wrote, and `F` recomputes digests the exporter made from the same
 * in-memory objects. Together they answer "is this file the one we wrote?" and
 * never "is what we wrote what Firestore has?" — so a document the walk never
 * visited leaves both short, both agreeing, and both green.
 *
 * The `serverCount` in the manifest comes from an aggregate query rather than
 * the walk, which is what makes this independent rather than a third opinion
 * from the same source. (`mokawlon-40`.)
 *
 * A mismatch is not a bug to debug — it means the collection changed while it
 * was being read. Re-export it.
 */
export const sourceParity = {
  id: 'S', name: 'the export holds as many documents as Firestore reports',
  run({ dir }) {
    const m = manifest(dir);
    const bad = [];
    let compared = 0;
    for (const [name, meta] of Object.entries(m.collections)) {
      if (typeof meta.serverCount !== 'number') {
        // An unavailable count is not a pass. This check has one job and it
        // did not do it.
        bad.push(`${name}: no independent count (${meta.serverCount ?? 'absent'})`);
        continue;
      }
      compared++;
      if (meta.serverCount !== meta.count) {
        bad.push(`${name}: walked ${meta.count}, Firestore reports ${meta.serverCount}`
                 + ' — the collection changed under the export; re-run it');
      }
    }
    return { ok: bad.length === 0, counts: { compared }, detail: bad.slice(0, 8) };
  },
};

/**
 * A — the manifest's count is the file's count.
 *
 * Separate from F on purpose: a file that lost its last 200 lines has every
 * remaining digest correct. Only the count knows.
 */
export const exportComplete = {
  id: 'A', name: 'every collection holds as many documents as the manifest claims',
  run({ dir }) {
    const m = manifest(dir);
    const bad = [];
    for (const [name, meta] of Object.entries(m.collections)) {
      const actual = load(name, dir).length;
      if (actual !== meta.count) bad.push(`${name}: manifest ${meta.count}, file ${actual}`);
    }
    return { ok: bad.length === 0, counts: { collections: Object.keys(m.collections).length }, detail: bad };
  },
};

/**
 * D+F(complaints) — the register recomputes.
 *
 * `complaint_digest()` in `0130_complaints.sql:436` is
 * `sha256(concat_ws(E'\n', name, phone, email, category, subject, details,
 * reference, against))`. A complaint whose digest does not recompute from the
 * exported intake is a complaint that cannot be shown to be the one that was
 * filed, and the register is the one table whose rows are evidence.
 */
export const complaintsRecompute = {
  id: 'D', name: 'every complaint digest recomputes from its exported intake',
  run({ dir }) {
    const rows = load('complaints', dir);
    const bad = [];
    for (const r of rows) {
      const d = r.data;
      const mine = complaintDigest({
        name: d.complainantName, phone: d.complainantPhone, email: d.complainantEmail,
        category: d.category, subject: d.subject, details: d.details,
        reference: d.reference, against: d.againstPhone,
      });
      // The source has no digest of its own — Firestore never stored one — so
      // this asserts the inputs are ALL PRESENT and the computation is
      // possible, which is what the loader will depend on. The comparison
      // against the stored value happens database-side after the load.
      const missing = ['complainantName', 'complainantPhone', 'category', 'subject', 'details']
        .filter((k) => d[k] === undefined || d[k] === null);
      if (missing.length) bad.push(`${shape(r.id)}: cannot compute a digest, missing ${missing.join(', ')}`);
      else if (!/^[0-9a-f]{64}$/.test(mine)) bad.push(`${shape(r.id)}: digest is not a sha256`);
    }
    return { ok: bad.length === 0, counts: { complaints: rows.length }, detail: bad };
  },
};

/**
 * B — every `goods` document becomes exactly one listing row, or is a
 * duplicate of one that already exists.
 *
 * The first version of this check asserted that no goods document is also a
 * listing, went red on 623 of 624, and was wrong: `backend/tools/migrate_goods.mjs`
 * already migrated them, every listing carries a `legacySlug` of
 * `{phone}__{date}` naming the good it came from, and the overlap IS the
 * migration. A check that calls the correct state a failure is worse than no
 * check, because the first person to see it red will make it green.
 *
 * What is actually worth asserting is the plan's sentence: never both, never
 * neither. So — every listing's `legacySlug` names a real good, and the goods
 * with no listing are counted, because that count is exactly what the loader
 * has to handle and getting it wrong is silent either way. Loading them all
 * duplicates 623 items; loading none loses whatever was created after the
 * migration ran.
 *
 * Today that number is 1: a good created two days after the last migration.
 */
export const goodsAccountedFor = {
  id: 'B', name: 'every listing came from a good, and the unmigrated goods are counted',
  run({ dir }) {
    const goods = load('*/goods', dir);
    const listings = load('listings', dir);
    const keyOf = (g) => `${g.path.split('/')[1]}__${g.id}`;
    const goodKeys = new Set(goods.map(keyOf));

    const bad = [];
    const noSlug = listings.filter((l) => !l.data.legacySlug);
    for (const l of noSlug.slice(0, 5)) bad.push(`listing ${shape(l.id)} carries no legacySlug`);

    // A legacySlug naming a good that does not exist is the dangerous
    // direction: the loader would skip a good it cannot find, and nothing
    // downstream counts what was skipped.
    const dangling = listings.filter((l) => l.data.legacySlug && !goodKeys.has(l.data.legacySlug));
    for (const l of dangling.slice(0, 5)) bad.push(`listing ${shape(l.id)} points at a good that is not there: ${shape(l.data.legacySlug)}`);

    const slugs = new Set(listings.map((l) => l.data.legacySlug).filter(Boolean));
    const unmigrated = goods.filter((g) => !slugs.has(keyOf(g)));

    return {
      ok: bad.length === 0,
      counts: { goods: goods.length, listings: listings.length,
                unmigrated: unmigrated.length, danglingSlugs: dangling.length },
      detail: bad.length ? bad
        : [`${unmigrated.length} good(s) with no listing — the loader must create exactly these`,
           ...unmigrated.slice(0, 3).map((g) => `  ${shape(g.path)}`)],
    };
  },
};

/**
 * J — no phone number becomes part of a public URL.
 *
 * `firestore.rules:577` is the whole reason phones stop being identifiers:
 * `/contractor/+966…` published 2,513 numbers as sitemap entries. The slug is
 * generated at load time, so this is a check on the loader rather than on the
 * source — and it belongs in the list that runs before a load is accepted,
 * because the failure is public and permanent.
 */
export const noPhoneInSlugs = {
  id: 'J', name: 'no generated slug contains a phone number',
  async run({ sql, ran }) {
    // NOT `{ ok: true }`. A gate that reports green having checked nothing is
    // the exact shape `.github/workflows/ci.yml` was corrected for, and it is
    // worse here: `verify.mjs` exists to be read by an exit code rather than by
    // a person, so the printed word "skipped" is invisible to its only reader.
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    // Precise about both halves. `LIKE '%966%'` flagged a slug whose random
    // base32 suffix happened to contain 966 — the alphabet includes 2-9, so
    // that is an ordinary event, and a check that cries wolf gets deleted.
    // Meanwhile a number written with spaces has no run of seven digits, so
    // the digit-run test alone missed «+966 55 123 4567» entirely.
    //
    // So: drop the six-character suffix this package generates, drop every
    // separator from what is left, and ask whether seven digits remain
    // adjacent. That is a phone number and nothing else is.
    const bad = [];
    for (const t of ['accounts', 'requests', 'properties', 'listings']) {
      // Uuids stripped BEFORE the digits are fused.
      //
      // Fusing is deliberate and load-bearing: it is what catches
      // `duha-966-50-123-4567`, which a raw `[0-9]{9,}` match misses entirely.
      // But a uuid survives fusing as seventeen adjacent digits, so any slug
      // containing one matched — including `req-<uuid>` written by
      // `as-the-app-role.test.mjs`, which means this verifier failed on every
      // developer's database and on CI's, since both run the db suite.
      //
      // A verifier that fails on a correct database is one people learn to
      // scroll past, and what this one guards is public and permanent.
      //
      // `mokawlon-40` found it, and nearly proposed narrowing the match to the
      // raw slug instead — then tested and found that removes the separated-
      // phone case the check was built for. Stripping uuids keeps every true
      // positive, including a phone sitting next to a uuid.
      const { rows } = await sql.query(
        `SELECT slug FROM ${t}
          WHERE regexp_replace(
                  regexp_replace(
                    regexp_replace(slug,
                      '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '', 'g'),
                    '-[a-z0-9]{6}$', ''),
                  '[^0-9]', '', 'g')
                ~ '[0-9]{7,}'
          LIMIT 5`);
      for (const r of rows) bad.push(`${t}.slug = ${shape(r.slug)}`);
    }
    return { ok: bad.length === 0, detail: bad };
  },
};

/**
 * L1 — every loaded account says what its source document said.
 *
 * The loader's `S`. `migration_runs_check` — `source_rows = loaded_rows +
 * quarantined`, enforced in-transaction — is a strong control and it answers
 * one question: is every source row accounted for. It never asks whether a
 * loaded row is RIGHT. A loader that wrote the name into the wrong column,
 * mapped every account to one city, truncated every name at the schema limit,
 * or normalised the wrong field satisfies that CHECK perfectly and commits,
 * because the counts were never the thing at risk.
 *
 * That is the A-and-F gap moved one stage down the pipeline: a check comparing
 * the loader's tally against the loader's own output. So this derives the
 * answer a second way — from the export, through `migration_id_map`, without
 * importing anything the loader used to decide.
 *
 * It DOES call the database's `norm_phone()`, which is not a second
 * implementation but the same one the loader called. That is deliberate: the
 * failure being hunted is "the loader normalised the wrong field", and
 * re-normalising the right field catches it. Writing a JavaScript
 * normalisation to compare against would be the `parse_loose_price` mistake —
 * two ports agreeing until they do not. (`mokawlon-40`.)
 *
 * And it reads when an account joined with the loader's own `parseDate` and stand-in, for the
 * same reason (LB-6c): the failure hunted is the wrong field read, or the load's clock kept, and
 * a second date parser here would be a second port.
 */
export const accountsMatchSource = {
  id: 'L1', entity: 'accounts', name: 'every loaded account matches the document it came from',
  covers: ['accounts'],
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: mapped } = await sql.query(
      `SELECT m.source_path, a.id, a.phone, a.legacy_phone, a.name, a.city_id,
              a.location_raw, a.signed_up_as::text AS signed_up_as, a.slug, a.created_at
         FROM migration_id_map m JOIN accounts a ON a.id = m.entity_id
        WHERE m.entity = 'accounts'`);
    if (!mapped.length) return emptyMeans(ran, ['accounts'], 'accounts');

    // An inner join through the identity map is always a silent filter: a map
    // row whose domain row is missing is dropped by the join, `checked` comes
    // out quietly lower, and nothing fails. Two accidental properties make
    // that unreachable today — the load is one transaction, and no mapped
    // insert uses `ON CONFLICT` — and neither is written down as a
    // requirement. `ON CONFLICT DO NOTHING` is an ordinary thing to add for
    // idempotency, and it already appears on the array tables in
    // `contractors.mjs`, so this stops being latent the moment somebody makes
    // a mapped insert idempotent. (`mokawlon-40`.)
    //
    // So the count is asserted rather than the guarantee assumed.
    const { rows: [mapped_n] } = await sql.query(
      `SELECT count(*)::int n FROM migration_id_map WHERE entity = 'accounts'`);
    if (mapped.length !== mapped_n.n) {
      return { ok: false, counts: { mapRows: mapped_n.n, followed: mapped.length },
               detail: [`${mapped_n.n - mapped.length} identity-map row(s) point at an `
                        + 'accounts row that is not there'] };
    }

    const source = new Map(load('users', dir).map((d) => [d.path, d]));
    const bad = [];
    const place_ = await placeResolver(sql);
    let checked = 0, resolved = 0, sentinel = 0, unmapped = 0;

    for (const row of mapped) {
      const doc = source.get(row.source_path);
      if (!doc) { bad.push(`${shape(row.source_path)}: loaded from a document not in the export`); continue; }
      checked++;
      const d = doc.data ?? {};

      // The id is what every other collection references, so this is the
      // mapping everything downstream rests on.
      if (row.legacy_phone !== doc.id) bad.push(`${shape(doc.path)}: legacy_phone is not the document id`);

      const { rows: [n] } = await sql.query('SELECT norm_phone($1) AS p', [doc.id]);
      if (row.phone !== n.p) bad.push(`${shape(doc.path)}: phone is ${shape(row.phone)}, norm_phone(id) is ${shape(n.p)}`);

      const expectName = (d.name ?? '').slice(0, 120);
      if (row.name !== expectName) bad.push(`${shape(doc.path)}: name does not match the source`);

      const expectRole = d.wasCustomer === false ? 'contractor' : 'customer';
      if (row.signed_up_as !== expectRole) bad.push(`${shape(doc.path)}: signed_up_as is ${row.signed_up_as}, wasCustomer says ${expectRole}`);

      // The slug is a public URL and `J` polices its content; this polices that
      // it exists and is this row's, since the loader writes a placeholder
      // first and rewrites it, and a crash between the two leaves the placeholder.
      if (!row.slug || row.slug.startsWith('pending-')) bad.push(`${shape(doc.path)}: slug is still the placeholder`);

      // When it joined: the `date` that parses, else the stand-in — never the load's clock, which the
      // directory's newest order, «انضم خلال» and a project's announcement all read (LB-6c). By
      // `parseDate`, the loader's own reading, as `norm_phone` above is its own normalisation, and
      // compared as instants: the column comes back a Date, the reading a string with an offset.
      const joined = parseDate(d.date) ?? UNDATED_PHOTO_AT;
      if (new Date(row.created_at).getTime() !== new Date(joined).getTime()) {
        bad.push(`${shape(doc.path)}: created_at is neither the source's date nor, with none readable, the stand-in`);
      }

      // The city contract, stated by the flags: every account is resolved,
      // sentinel, or unmapped, and a resolved one folds back to its source.
      const place = (d.location ?? '').trim();
      if (row.city_id !== null) {
        resolved++;
        // Through the loader's OWN resolver, not a second copy of its rules.
        //
        // This held its own exact/fold/alias query — the second implementation
        // this file keeps warning about — and it went red the moment the
        // resolver learned a rule it did not: a city followed by one of its own
        // districts. Thirteen accounts resolved correctly and this called all
        // thirteen wrong.
        //
        // Location is the most transformed field in the migration, free Arabic
        // text through `ar_fold` and `place_aliases`, and it was the only
        // significant one with no comparison against its source at all. What
        // this asserts is that the stored city is the one the resolver produces
        // from the stored string; whether the resolver is RIGHT is answered by
        // reading `place.mjs`, which is now the only place to read it.
        // (`mokawlon-3a`, who raised the gap three times.)
        const want = await place_.city(place);
        if (want.city !== row.city_id) {
          bad.push(`${shape(doc.path)}: city_id is not what the resolver produces from `
                   + 'its own location string');
        }
        // AND THE OTHER DIRECTION, which is the one a regression lives in.
        //
        // The branch above fires only when `city_id` is NOT NULL, so a row that
        // SHOULD resolve and does not was counted and never failed. That is the
        // shape the district recovery regresses in: if the rule breaks, the
        // loader and this check both ask the same resolver, both say null, and
        // this stays green while thirteen contractors leave the city filter.
        // `got > want` a third time — L2's arrays, L17's coverage, here.
        // (`mokawlon-40`, who ran both directions rather than reading one.)
      } else if (place === '' || place === 'الكل') sentinel++;
      else if ((await place_.city(place)).city !== null) {
        bad.push(`${shape(doc.path)}: the resolver places this location and the row has `
                 + 'no city — a resolution that used to work has stopped');
      }
      else unmapped++;
    }

    return { ok: bad.length === 0,
             counts: { checked, resolved, sentinel, unmapped },
             detail: bad.slice(0, 8) };
  },
};

/**
 * L2 — every contractor's seven tables say what their one document said.
 *
 * `contractors` writes seven tables from one source document, and the run's
 * arithmetic is over documents — so it cannot see a portfolio that lost its
 * images, a trade written against the wrong account, or a service area that
 * silently became somebody else's city. That is `L1`'s argument applied to a
 * loader that fans out instead of mapping one-to-one, and the fan-out is
 * exactly what makes it need one more.
 *
 * Derived from the export through `migration_id_map`, importing nothing the
 * loader used to decide — except, as L1 does, the readings that would be a second port
 * if written again here: the place resolver, and `parseDate` with the stand-in for when
 * the profile was made (LB-6c).
 */
export const contractorsMatchSource = {
  id: 'L2', entity: 'contractor_profiles', name: 'every contractor row matches the document it came from',
  covers: ['contractors'],
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: [{ n }] } = await sql.query('SELECT count(*)::int n FROM contractor_profiles');
    if (!n) return emptyMeans(ran, ['contractors'], 'contractor profiles');

    const { rows } = await sql.query(
      `SELECT m.source_path, p.account_id,
              p.is_available, p.hourly_rate_text, p.rating_count, p.rating_sum,
              p.quote_responses, cardinality(p.services_freetext) AS freetext, p.created_at,
              (SELECT count(*)::int FROM contractor_trades   x WHERE x.account_id = p.account_id) AS trades,
              (SELECT count(*)::int FROM contractor_portfolio x WHERE x.account_id = p.account_id) AS portfolio,
              (SELECT count(*)::int FROM contractor_comments_legacy x WHERE x.account_id = p.account_id) AS comments,
              (SELECT count(*)::int FROM contractor_legacy_assessments x WHERE x.account_id = p.account_id) AS assessments,
              (SELECT count(*)::int FROM contractor_service_areas x WHERE x.account_id = p.account_id) AS areas
         FROM contractor_profiles p
         JOIN migration_id_map m ON m.entity_id = p.account_id
                                 AND m.entity = 'contractor_profiles'`);

    // Same guard, same reason: this join is a filter too, and `count(*) FROM
    // contractor_profiles` above is only a skip test.
    const { rows: [mapped_n] } = await sql.query(
      `SELECT count(*)::int n FROM migration_id_map WHERE entity = 'contractor_profiles'`);
    if (rows.length !== mapped_n.n) {
      return { ok: false, counts: { mapRows: mapped_n.n, followed: rows.length },
               detail: [`${mapped_n.n - rows.length} identity-map row(s) point at a `
                        + 'contractor_profiles row that is not there'] };
    }

    // The export is read AFTER the guard: it is the expensive half, and a
    // check that cannot pass should not do the expensive half first.
    const source = new Map(load('users', dir).map((d) => [d.path, d]));
    const bad = [];
    let checked = 0, arrays = 0;
    // Every parked PART, keyed by the document and the array it came out of.
    //
    // This used to be one `count(*)` over the whole table, reported in `counts`
    // and compared to nothing — a number in a report that the comment above it
    // called a check. Per document and per array is what makes "fewer elements
    // than the source had" answerable: the deficit either equals the parts
    // parked for that array, or an element went missing and nobody said so.
    const { rows: partRows } = await sql.query(`
      SELECT split_part(source_path, '#', 1) AS doc,
             split_part(split_part(source_path, '#', 2), '[', 1) AS field,
             count(*)::int AS n
        FROM migration_quarantine
       WHERE collection = 'users' AND NOT counts_as_document
         AND reason IN ('bad_element', 'services_overflow',
                    'duplicate_service', 'freetext_overflow')
       GROUP BY 1, 2`);
    const parkedParts = new Map(partRows.map((x) => [`${x.doc}#${x.field}`, x.n]));
    const places = await placeResolver(sql);

    for (const r of rows) {
      const doc = source.get(r.source_path);
      if (!doc) { bad.push(`${shape(r.source_path)}: a profile whose source document is not in the export`); continue; }
      const d = doc.data ?? {};
      checked++;

      // A customer must not have a profile: it is what puts a row in the
      // directory, and `firestore.rules:618` refuses exactly that.
      if (d.wasCustomer !== false) bad.push(`${shape(doc.path)}: a profile for an account that is not a contractor`);

      if (r.is_available !== asBoolRule(d.isAvailable, true))
        bad.push(`${shape(doc.path)}: is_available disagrees with the source`);
      if (Number(r.rating_count) !== Number(d.ratingCount ?? 0))
        bad.push(`${shape(doc.path)}: rating_count is ${r.rating_count}, source says ${d.ratingCount}`);
      // `commulativeRating` is the source's AVERAGE (`onReviewWritten`), so the sum it stands for is that
      // times the count, to `rating_sum`'s two places. A count that is no number stands for no sum; the
      // count's own line names the document.
      const sourceCount = Number(d.ratingCount ?? 0);
      const sourceSum = sourceCount > 0 ? Math.round(Number(d.commulativeRating ?? 0) * sourceCount * 100) / 100 : 0;
      if (Number(r.rating_sum) !== sourceSum)
        bad.push(`${shape(doc.path)}: rating_sum disagrees with commulativeRating`);
      // `quote_responses` is deliberately NOT compared to the source: it is
      // maintained by `trg_applications_count`, so its correct value is what
      // the loaded applications add up to. Verifier G checks that instead —
      // comparing it here would assert the loader had overwritten a trigger.

      // The profile is half of the account's own document, so it was made when the account was: the
      // same `date`, read as L1 reads it for the account, the stand-in when it does not parse (LB-6c).
      // Held to the source, not to the account row, so a profile and an account that both kept the
      // load's clock cannot agree each other into a pass. It took the column's `DEFAULT now()`.
      const joined = parseDate(d.date) ?? UNDATED_PHOTO_AT;
      if (new Date(r.created_at).getTime() !== new Date(joined).getTime()) {
        bad.push(`${shape(doc.path)}: the profile's created_at is neither the source's date nor, with none readable, the stand-in`);
      }


      // Each array became rows, and the count is the contract: a portfolio of
      // nine that loaded eight is the failure this exists for, and it is
      // invisible to anything counting documents.
      const arr = (x) => (Array.isArray(x) ? x.length : 0);
      // The fourth column is the SOURCE field name, because that is what a parked
      // path carries: `{doc}#projects[3]`, not `#portfolio[3]`.
      const cmp = [['portfolio', r.portfolio, arr(d.projects), 'projects'],
                   ['comments', r.comments, arr(d.comments), 'comments'],
                   ['assessments', r.assessments, arr(d.assessments), 'assessments']];
      for (const [what, got, want, field] of cmp) {
        arrays++;
        // BOTH directions, and the downward one is the whole point.
        //
        // This read `if (got > want)` four lines under a comment saying "a
        // portfolio of nine that loaded eight is the failure this exists for".
        // Nine that loaded eight is `got < want`. It tested the only direction
        // that cannot happen — the loader inserts one row per element and never
        // invents one — so two thirds of a contractor's portfolio could be
        // dropped with every verifier green. Shown by mutation: three elements
        // loading as one, passing. (`mokawlon-3a`, who watched it fail rather
        // than reading that it would.)
        //
        // Fewer is acceptable only when the register says where they went, so the
        // deficit is compared against the parts parked for THIS document and THIS
        // array — not against a total printed at the bottom of the report.
        const parked = parkedParts.get(`${doc.path}#${field}`) ?? 0;
        if (got > want) {
          bad.push(`${shape(doc.path)}: ${got} ${what} rows from ${want} source elements`);
        } else if (want - got !== parked) {
          bad.push(`${shape(doc.path)}: ${want} source ${field} became ${got} ${what} rows `
                   + `with ${parked} parked — ${want - got - parked} element(s) vanished`);
        }
      }

      // Trades plus free text must account for every service named. Neither
      // alone does: a trade that failed to resolve goes to free text, and the
      // two counts moving in opposite directions is precisely the silent case.
      const services = arr(d.services);
      const named = r.trades + (r.freetext ?? 0);
      const parkedServices = parkedParts.get(`${doc.path}#services`) ?? 0;
      // The same asymmetry: `>` alone passes a contractor whose nine services
      // became four trades and no free text. Overflow parks ONE row covering a
      // range (`#services[4..]`), so a row count cannot give the number dropped —
      // the assertion is therefore "all accounted for, OR the register says why
      // not", which is exact in the direction that matters and honest about the
      // other.
      // `services_overflow` parks ONE row for a whole range (`#services[21..]`), so
      // once it is present the arithmetic cannot be exact and the assertion drops
      // back to "the register says why". Without it, it IS exact: every service is
      // a trade, a free-text entry, or a parked part.
      const overflowed = parkedServices > 0 && arr(d.services) > 20;
      if (named > services) {
        bad.push(`${shape(doc.path)}: ${r.trades} trades + ${r.freetext} freetext from ${services} services`);
      } else if (!overflowed && named + parkedServices !== services) {
        bad.push(`${shape(doc.path)}: ${services} services became ${named} trades+freetext `
                 + `with ${parkedServices} parked — ${services - named - parkedServices} unaccounted for`);
      }

      // One area per city the location names (owner decision A, 11 September
      // 2026): a list of cities is served in each, anything else in one at most.
      const several = (await places.city(d.location)).cities;
      if (several ? r.areas !== several.length : r.areas > 1) {
        bad.push(`${shape(doc.path)}: ${r.areas} service areas from a location naming `
                 + (several ? `${several.length} cities` : 'one city'));
      }
    }

    return { ok: bad.length === 0,
             counts: { checked, arraysCompared: arrays,
                       partsParked: [...parkedParts.values()].reduce((a, b) => a + b, 0) },
             detail: bad.slice(0, 8) };
  },
};

/**
 * G — every maintained counter equals a from-scratch recompute.
 *
 * `applications_count` on a request and `quote_responses` on a profile are
 * maintained by `trg_applications_count`, which is the schema's rule: counters
 * are maintained, never counted, because `COUNT(*)` on a hot path is a scan.
 * A maintained counter is a cached answer, and a cache that nothing checks is
 * a number that drifts quietly — the ETL is exactly when it would, because it
 * writes thousands of rows through the trigger in one transaction.
 */
export const countersRecompute = {
  id: 'G', name: 'every maintained counter equals a recount',
  async run({ sql, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const bad = [];
    const { rows: reqs } = await sql.query(
      `SELECT r.id, r.applications_count AS held,
              (SELECT count(*)::int FROM applications a WHERE a.request_id = r.id) AS actual
         FROM requests r
        WHERE r.applications_count <> (SELECT count(*) FROM applications a WHERE a.request_id = r.id)`);
    for (const r of reqs.slice(0, 5))
      bad.push(`request ${r.id.slice(0, 8)}: applications_count says ${r.held}, there are ${r.actual}`);

    // A contractor's replies, and their minutes, recounted by the reply clock's rule (0324): a quote on a
    // published project, filed at or after the publication, with neither end at the loader's stand-in.
    // The minutes are what the contractor card shows as an average; they were not compared before, and
    // the count compared every quote, though the clock had never counted one on an unpublished project.
    // numeric(14,2) rounds the running total at every reply, so the total is the sum of each reply's
    // minutes to the cent, which is what is summed here.
    const { rows: profs } = await sql.query(
      `SELECT p.account_id, p.quote_responses AS held, p.quote_response_minutes::text AS held_minutes,
              r.n AS actual, r.minutes::text AS actual_minutes
         FROM contractor_profiles p
         CROSS JOIN LATERAL (
           SELECT count(*)::int AS n,
                  coalesce(sum(round(extract(epoch FROM a.filed_at - q.published_at) / 60, 2)), 0) AS minutes
             FROM applications a JOIN requests q ON q.id = a.request_id
            WHERE a.contractor_id = p.account_id AND q.published_at IS NOT NULL AND a.filed_at >= q.published_at
              AND q.published_at <> timestamptz '2000-01-01 00:00:00+03'
              AND a.filed_at <> timestamptz '2000-01-01 00:00:00+03') r
        WHERE p.quote_responses <> r.n OR p.quote_response_minutes <> r.minutes`);
    for (const r of profs.slice(0, 5))
      bad.push(`profile ${r.account_id.slice(0, 8)}: quote_responses says ${r.held} over ${r.held_minutes} minutes, `
               + `the replies recount to ${r.actual} over ${r.actual_minutes}`);

    // AND THE UNREAD COUNTERS, WHICH ARE DERIVED FROM SOMETHING THE SOURCE DOES
    // NOT HAVE. `conversation_recount()` computes unread as "messages from the
    // other party after the read marker", and Firestore has a counter and no
    // marker — so the loader wrote one and not the other, both markers stayed
    // at `-infinity`, and every message ever sent was after it.
    //
    // The two agreed until something recounted, and the path is ordinary
    // moderation: `trg_messages_withdrawn` fires on `messages.deleted_at`,
    // which is `report_resolve` taking down a reported message. A moderator
    // acting on one message resurfaced every message in that thread as unread,
    // for the party who did not send them. (`mokawlon-3a`, who compared by
    // CALLING the schema's own function rather than writing a second definition
    // of unread — their first attempt used `count(*) FROM messages` and
    // reported a drift that meant nothing, because unread is not "all
    // messages".)
    //
    // Asserted the same way: the recount is run against a copy and compared,
    // so this checks the loader against the SCHEMA rather than against a second
    // implementation of the same arithmetic living here.
    const { rows: convs } = await sql.query(`
      WITH ranked AS (
        SELECT m.conversation_id, m.sender_id, m.sent_at,
               row_number() OVER (PARTITION BY m.conversation_id, m.sender_id
                                      ORDER BY m.sent_at DESC) AS rn
          FROM messages m WHERE m.deleted_at IS NULL)
      SELECT c.id, c.unread_low, c.unread_high,
             (SELECT count(*)::int FROM messages m
               WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
                 AND m.sender_id = c.party_high AND m.sent_at > c.read_low_at) AS recount_low,
             (SELECT count(*)::int FROM messages m
               WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
                 AND m.sender_id = c.party_low AND m.sent_at > c.read_high_at) AS recount_high
        FROM conversations c`);
    for (const c of convs) {
      if (c.unread_low !== c.recount_low || c.unread_high !== c.recount_high) {
        bad.push(`conversation ${c.id.slice(0, 8)}: unread ${c.unread_low}/${c.unread_high} `
                 + `but a recount gives ${c.recount_low}/${c.recount_high} — the read markers `
                 + 'and the counters disagree, so the first takedown in this thread resurfaces it');
      }
    }

    const { rows: [n] } = await sql.query(
      `SELECT (SELECT count(*)::int FROM requests) AS requests,
              (SELECT count(*)::int FROM contractor_profiles) AS profiles,
              (SELECT count(*)::int FROM conversations) AS conversations`);
    return { ok: bad.length === 0,
             counts: { requests: n.requests, profiles: n.profiles,
                       conversations: n.conversations },
             detail: bad.slice(0, 8) };
  },
};

/**
 * H — every contractor's rating and criteria averages, and every account's rating counters (0402), equal a recount of the reviews that
 * loaded; and every contractor's stored overall (the card's stars, 0456) equals its counters' overall.
 *
 * `trg_reviews_aggregate` and `trg_review_criteria_touch` maintain them, with no ETL guard today, so
 * the load recomputes each subject as its reviews arrive, from scratch. This repo adds `IF
 * app_is_etl()` to triggers as a pattern (0288, 0298, 0320); one added to either would leave every
 * rating at what the contractors loader seeded and every criteria average at the users document's,
 * and nothing would notice. `load/reviews.mjs` already said this verifier compared them; until LB-2c
 * none did (rev). The recount is the trigger's own arithmetic over live reviews: the count, the sum,
 * the average to three places, `rating_score()`, and per criterion the average and the count.
 *
 * It waits for the reviews loader, as `emptyMeans` waits for a table's. A partial run that loads
 * contractors without their reviews leaves seeded ratings nothing could have recounted yet, and
 * refusing that commit would refuse a staged load. Outside the runner `ran` is undefined, and there
 * is no partial run to allow for.
 */
export const ratingsRecount = {
  id: 'H', name: 'every rating aggregate equals a recount of the reviews that loaded',
  async run({ sql, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    if (ran && !ran.has('reviews')) return { skipped: true, detail: ['no reviews loaded in this run yet'] };
    const bad = [];
    const { rows: profiles } = await sql.query(
      `SELECT p.account_id, p.rating_count, p.rating_sum::text AS sum, p.rating_avg::text AS avg,
              p.rating_score::text AS score, r.n, r.s::text AS want_sum,
              (CASE WHEN r.n > 0 THEN round(r.a, 3) END)::text AS want_avg, rating_score(r.n, r.a)::text AS want_score
         FROM contractor_profiles p
         CROSS JOIN LATERAL (SELECT count(*)::int AS n, coalesce(sum(rate), 0) AS s, avg(rate) AS a
                               FROM reviews WHERE subject_id = p.account_id AND deleted_at IS NULL) r
        WHERE p.rating_count <> r.n OR p.rating_sum <> r.s
           OR p.rating_avg IS DISTINCT FROM (CASE WHEN r.n > 0 THEN round(r.a, 3) END)
           OR p.rating_score IS DISTINCT FROM rating_score(r.n, r.a)`);
    for (const r of profiles) {
      bad.push(`profile ${r.account_id.slice(0, 8)}: rating ${r.rating_count}/${r.sum}/${r.avg ?? '–'}/${r.score ?? '–'} `
               + `but a recount of its reviews gives ${r.n}/${r.want_sum}/${r.want_avg ?? '–'}/${r.want_score ?? '–'}`);
    }
    const { rows: criteria } = await sql.query(
      `WITH want AS (
         SELECT r.subject_id AS account_id, c.criterion, round(avg(c.score), 3) AS avg_score, count(*)::int AS score_count
           FROM review_criteria_scores c JOIN reviews r ON r.id = c.review_id
          WHERE r.deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM contractor_profiles p WHERE p.account_id = r.subject_id)
          GROUP BY 1, 2)
       SELECT coalesce(h.account_id, w.account_id) AS account_id, coalesce(h.criterion, w.criterion)::text AS criterion,
              h.avg_score::text AS held, w.avg_score::text AS want
         FROM contractor_criteria_avg h FULL JOIN want w USING (account_id, criterion)
        WHERE h.account_id IS NULL OR w.account_id IS NULL
           OR h.avg_score <> w.avg_score OR h.score_count <> w.score_count`);
    for (const c of criteria) {
      bad.push(`profile ${c.account_id.slice(0, 8)}: ${c.criterion} is ${c.held ?? 'absent'} `
               + `but a recount of its reviews gives ${c.want ?? 'none'}`);
    }
    // THE COUNTERS BY DELTA (S-B, 0402): `account_ratings` is kept by trigger from the reviews and the property reviews, for EVERY
    // subject (a customer too, which the contractor cache is not). A trigger that stood aside for the loader (`IF app_is_etl()`)
    // would leave every counter at nothing while the load looked fine, so the recount is made here as well: the live (not taken
    // down) rows, per subject, against the row held. A held row at zero beside no reviews is right, and so is no row.
    const { rows: counters } = await sql.query(
      `WITH want AS (
         SELECT account_id, sum(pc)::int AS project_count, sum(ps) AS project_sum, sum(rc)::int AS property_count, sum(rs) AS property_sum
           FROM (SELECT subject_id AS account_id, count(*) AS pc, sum(rate) AS ps, 0 AS rc, 0::numeric AS rs
                   FROM reviews WHERE deleted_at IS NULL GROUP BY 1
                 UNION ALL
                 SELECT subject_id, 0, 0::numeric, count(*), sum(rate) FROM property_reviews WHERE deleted_at IS NULL GROUP BY 1) u
          GROUP BY 1)
       SELECT coalesce(h.account_id, w.account_id) AS account_id,
              coalesce(h.project_count, 0) AS hpc, coalesce(h.project_sum, 0)::numeric(12,1)::text AS hps,
              coalesce(h.property_count, 0) AS hrc, coalesce(h.property_sum, 0)::numeric(12,1)::text AS hrs,
              coalesce(w.project_count, 0) AS wpc, coalesce(w.project_sum, 0)::numeric(12,1)::text AS wps,
              coalesce(w.property_count, 0) AS wrc, coalesce(w.property_sum, 0)::numeric(12,1)::text AS wrs
         FROM account_ratings h FULL JOIN want w USING (account_id)
        WHERE coalesce(h.project_count, 0) <> coalesce(w.project_count, 0) OR coalesce(h.project_sum, 0) <> coalesce(w.project_sum, 0)
           OR coalesce(h.property_count, 0) <> coalesce(w.property_count, 0) OR coalesce(h.property_sum, 0) <> coalesce(w.property_sum, 0)`);
    for (const c of counters) {
      // the WHOLE id: the first eight characters of a uuidv7 are its creation minute, shared by every account a load made in that minute
      bad.push(`account ${c.account_id}: counters ${c.hpc}/${c.hps} projects and ${c.hrc}/${c.hrs} properties `
               + `but a recount gives ${c.wpc}/${c.wps} and ${c.wrc}/${c.wrs}`);
    }
    // THE CARD'S STARS (0456): every contractor profile's stored overall and its count, which the directory shows, sorts by (through
    // the generated rating_fair) and filters on, against the overall of its account's counters, by the function account_rating_add
    // writes it with. account_rating_add keeps it as each rating loads, and a profile born after its ratings reads them; one that
    // stood aside for the loader would leave every contractor «جديد» on a board that looked fine. A profile with no counter row is
    // checked against no ratings.
    const { rows: overall } = await sql.query(
      `SELECT p.account_id, p.rating_overall::text AS held, p.rating_overall_count AS held_n,
              rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum)::text AS want,
              coalesce(r.project_count + r.property_count + r.good_count, 0) AS want_n
         FROM contractor_profiles p LEFT JOIN account_ratings r ON r.account_id = p.account_id
        WHERE p.rating_overall IS DISTINCT FROM
              rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum)
           OR p.rating_overall_count <> coalesce(r.project_count + r.property_count + r.good_count, 0)`);
    for (const o of overall) {
      bad.push(`profile ${o.account_id}: the card's overall is ${o.held ?? 'none'} of ${o.held_n} `
               + `but its counters give ${o.want ?? 'none'} of ${o.want_n}`);
    }
    return { ok: bad.length === 0,
             counts: { profilesOff: profiles.length, criteriaOff: criteria.length, countersOff: counters.length, overallOff: overall.length },
             detail: bad.slice(0, 8) };
  },
};

/**
 * L — an engagement has exactly two parties, and they are not the same person.
 *
 * The migration plan's verifier L. `engagement_parties` is what a review's
 * composite foreign key points at, so an engagement with one party, three, or
 * two of the same role is not a shape the review gate can stand on. The
 * schema forbids most of it with keys and a CHECK; this asserts the ETL did
 * not find a way to satisfy every constraint individually and still produce a
 * pair that means nothing.
 *
 * It passes vacuously today because there are no engagements, and that is
 * recorded rather than hidden: `engagements=0` is the number the plan
 * predicted and the reason the review gate has never been exercised.
 */
export const engagementsWellFormed = {
  id: 'L', name: 'every engagement has two parties with distinct roles',
  async run({ sql, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const bad = [];
    const { rows: counts } = await sql.query(
      `SELECT e.id, count(p.*)::int AS parties, count(DISTINCT p.role)::int AS roles
         FROM engagements e LEFT JOIN engagement_parties p ON p.engagement_id = e.id
        GROUP BY e.id HAVING count(p.*) <> 2 OR count(DISTINCT p.role) <> 2`);
    for (const r of counts.slice(0, 5))
      bad.push(`engagement ${r.id.slice(0, 8)}: ${r.parties} parties, ${r.roles} distinct roles`);

    const { rows: self } = await sql.query(
      `SELECT id FROM engagements WHERE customer_id = contractor_id LIMIT 5`);
    for (const r of self) bad.push(`engagement ${r.id.slice(0, 8)}: hired themselves`);

    // THE ARM THAT MAKES THIS STOP PASSING BY ITSELF.
    //
    // Everything above is quantified over rows that exist, so with no
    // engagements both loops are empty and `ok` is true — and nothing would
    // ever change that. If engagements silently stopped being created, this
    // verifier would pass over zero rows exactly as it does today, and
    // `engagements=0` would read as the expected number it currently is.
    //
    // The plan's prediction — zero, because approving an application is what
    // opens the review gate and nobody has ever done it — is the checkable
    // part, and it was prose. `trg_application_approval` creates exactly one
    // engagement per approved application (`ON CONFLICT (request_id,
    // contractor_id) DO UPDATE`), so the relation is one-to-one: true today at
    // 0 = 0, true tomorrow at 2 = 2, and false the moment they diverge,
    // without anybody remembering to arm it. (`mokawlon-40`.)
    //
    // It is not hypothetical. The trigger fires on `UPDATE OF status`, not on
    // INSERT, so a loader that inserts an application already `approved` gets
    // no engagement and no error — measured: 1 approved, 0 engagements. This
    // arm is what turns that into a failure.
    const { rows: [rel] } = await sql.query(
      `SELECT (SELECT count(*)::int FROM engagements) AS engagements,
              (SELECT count(*)::int FROM applications WHERE status = 'approved') AS approved`);
    if (rel.engagements !== rel.approved) {
      bad.push(`${rel.approved} approved application(s) but ${rel.engagements} engagement(s) — `
               + 'an approval that produced no engagement is an approval the review gate '
               + 'cannot stand on');
    }

    // And the direction the schema already forbids, said where a reader sees
    // it: a review points at `engagement_parties` through a composite foreign
    // key, so reviews without engagements is not a state that can exist.
    const { rows: [rv] } = await sql.query(
      `SELECT count(*)::int n FROM reviews WHERE NOT legacy`);
    if (rv.n > 0 && rel.engagements === 0) {
      bad.push(`${rv.n} non-legacy review(s) with no engagements at all — the composite `
               + 'foreign key should have made this impossible');
    }

    const { rows: [n] } = await sql.query(
      `SELECT (SELECT count(*)::int FROM engagements) AS engagements,
              (SELECT count(*)::int FROM reviews) AS reviews`);
    return { ok: bad.length === 0, counts: n, detail: bad };
  },
};

/**
 * T — the database's trigger list agrees with what the ETL believes about it.
 *
 * `test/loaders.test.mjs` parses `CREATE TRIGGER` out of the migrations, which
 * is a regex over text and can be fooled by formatting — it already was, by
 * an uppercase-only character class that found nothing and reported the four
 * triggers had vanished. I cross-checked it against `pg_trigger` and wrote
 * "both say applications, messages, plan_stages, reviews" in a COMMENT: an
 * observation a person made once, guarding the check that guards the other
 * checks. Which is the distinction this package keeps drawing, arriving one
 * level further out again. (`mokawlon-40`.)
 *
 * So the two witnesses are both automated and neither is alone. The text parse
 * keeps the no-database test useful; this keeps the text parse honest.
 *
 * And it reads all three of `transitions.mjs`'s lists. It read two: from 0318 the
 * one trigger excused BY NAME in `NO_TRANSITION`, `accounts_poster_first_name`,
 * made it refuse every full load's commit over `accounts`, a table the text parse
 * already accepted, and its own tests fed it a stub that left `accounts` out, so
 * nothing ran it against the trigger list the migrations build (LB-6f).
 *
 * WHAT ITS SET IS. Every trigger that fires on UPDATE and never on INSERT, read
 * from `pg_trigger.tgtype`'s bits, Postgres's own definition: forty-one at
 * 0373, forty-two at 0396, forty-four at 0402, forty-six at 0413, forty-seven at 0424, fifty-one at 0447, fifty-six at 0472, fifty-seven at 0476, fifty-eight at 0479, fifty-nine at 0487, sixty-five at 0498, sixty-six at 0503. It was the ones whose definition reads `UPDATE OF`, seven, which left a
 * transition written with `WHEN` alone outside it (LB-6f F2). And it is checked a
 * TRIGGER at a time, as `table.trigger`, where the plan was a table at a time and
 * a second such trigger on a planned table passed (LB-6f F1).
 */
// `src/include/catalog/pg_trigger.h`: TRIGGER_TYPE_INSERT (1 << 2), TRIGGER_TYPE_UPDATE (1 << 4).
const TRIGGER_TYPE_INSERT = 1 << 2, TRIGGER_TYPE_UPDATE = 1 << 4;
export const triggersAsExpected = {
  id: 'T', name: 'the triggers that fire on UPDATE and never on INSERT are the ones the ETL plans for or excuses',
  // `loaderPlans`: the loaders' TRANSITIONS, read from src/load/ unless a test hands them in.
  async run({ sql, ran, loaderPlans }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows } = await sql.query(
      `SELECT rel.relname AS tbl, t.tgname, t.tgtype, p.proname AS fn
         FROM pg_trigger t
         JOIN pg_class rel ON rel.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = rel.relnamespace
         JOIN pg_proc p ON p.oid = t.tgfoid
        WHERE NOT t.tgisinternal AND n.nspname = 'public'`);
    // The bits are Postgres's, so this cannot be fooled the way parsing the migrations can, nor by how
    // a definition happens to spell its events.
    const onUpdateNeverInsert = rows.filter((r) => (r.tgtype & TRIGGER_TYPE_UPDATE) !== 0
                                                   && (r.tgtype & TRIGGER_TYPE_INSERT) === 0);
    const key = (r) => `${r.tbl}.${r.tgname}`;
    // EXCUSED BY NAME: a trigger `NO_TRANSITION` declares, with its reason, as having nothing to
    // present on load. Keyed by table AND trigger, as `test/loaders.test.mjs` reads it, so a second
    // such trigger on the same table is not excused by the first; and by the FUNCTION the reason is
    // about, so a trigger re-pointed at another function is not excused by what the old one did.
    const excuse = (r) => (Object.hasOwn(NO_TRANSITION, r.tbl) && Object.hasOwn(NO_TRANSITION[r.tbl], r.tgname)
      ? NO_TRANSITION[r.tbl][r.tgname] : null);
    const excused = onUpdateNeverInsert.filter((r) => excuse(r)?.fn === r.fn);
    const repointed = onUpdateNeverInsert.filter((r) => excuse(r) && excuse(r).fn !== r.fn)
      .map((r) => `${key(r)} is excused in transitions.mjs for what ${excuse(r).fn} does, but runs ${r.fn}`);
    const live = onUpdateNeverInsert.filter((r) => !excuse(r)).map(key).sort();
    // And an exemption outliving its trigger would excuse whatever trigger lands on that table next.
    const stale = Object.entries(NO_TRANSITION).flatMap(([tbl, byTrigger]) => Object.keys(byTrigger)
      .filter((tg) => !onUpdateNeverInsert.some((r) => r.tbl === tbl && r.tgname === tg)).map((tg) => `${tbl}.${tg}`));
    // WHAT THE ETL PLANS FOR, READ FROM WHERE IT IS DECLARED. This was a
    // hardcoded four. When `sessions` gained `sessions_revoke_elevations`,
    // `transitions.mjs` and the migrations test both learned the fifth while
    // this list did not, so a dry load refused to commit over a table the ETL
    // had already written down as never loaded. The plan is what the loaders
    // declare in `TRANSITIONS` plus what `NOT_YET_LOADED` excuses, both keyed by
    // table and trigger, like `NO_TRANSITION`, read above. A list of its own was
    // one more copy to forget.
    const planned = new Set();
    const plan = (byTable) => {
      for (const [tbl, triggers] of Object.entries(byTable ?? {})) for (const tg of triggers) planned.add(`${tbl}.${tg}`);
    };
    plan(Object.fromEntries(Object.entries(NOT_YET_LOADED).map(([tbl, byTrigger]) => [tbl, Object.keys(byTrigger)])));
    if (loaderPlans) loaderPlans.forEach(plan);
    else {
      const dir = new URL('./load/', import.meta.url);
      for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) plan((await import(new URL(f, dir))).TRANSITIONS);
    }
    const expected = [...planned].sort();
    // Planned AND excused is one or the other: read as a plan, it said "the database has no such
    // trigger" of one the database holds (mokawlon-2a's reviewer, T-2 F3).
    const both = expected.filter((k) => onUpdateNeverInsert.some((r) => key(r) === k && excuse(r)));
    const missing = expected.filter((t) => !live.includes(t) && !both.includes(t));
    const extra = live.filter((t) => !expected.includes(t));
    const bad = [];
    if (extra.length) bad.push(`${extra.join(', ')} fires on UPDATE and never on INSERT, and no loader plans `
                               + 'for it — see src/transitions.mjs before writing one');
    if (missing.length) bad.push(`${missing.join(', ')} is planned for, but the database has no such trigger, `
                                 + 'so transitions.mjs describes a hazard that is gone');
    if (both.length) bad.push(`${both.join(', ')} is both planned for and excused in transitions.mjs; `
                              + 'it is one or the other');
    if (stale.length) bad.push(`${stale.join(', ')} is excused in transitions.mjs, but the database has `
                               + 'no such trigger firing on UPDATE and never on INSERT');
    bad.push(...repointed);
    return { ok: bad.length === 0,
             counts: { onUpdateNeverInsert: onUpdateNeverInsert.length, planned: live.length - extra.length,
                       excused: excused.length },
             detail: bad };
  },
};

/**
 * The shape L1 and L2 arrived at, made reusable — for the four loaders that
 * came after them without one.
 *
 * Everything it does is what those two do by hand: assert the identity-map
 * count against what the join could follow (an inner join through the map is a
 * silent filter), then compare each loaded row against its source document.
 * The COMPARISONS stay explicit per verifier, because a generic field map
 * would be one more list that drifts from the code it describes.
 */
/**
 * One side of a fidelity disagreement, readable and safe.
 *
 * `shape()` turns every digit into a 9, which is right for a path whose
 * segments are phone numbers and actively misleading for a number: L10's first
 * real finding printed "price is 99999, source says 99999", which reads as a
 * broken verifier rather than a changed price. A check whose output looks like
 * its own bug gets ignored, and then it may as well not exist.
 *
 * So a plain number goes through. A number is not an identifier here — the
 * columns compared numerically are prices, counts, durations and rates — and
 * anything long enough to BE a phone is masked anyway, which costs nothing
 * because no quantity in this schema needs nine digits to be discussed.
 */
function value(v) {
  if (v === null || v === undefined) return 'null';
  const s = String(v);
  if (/^-?\d{1,8}(\.\d+)?$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) return s.slice(0, 30);
  return shape(s).slice(0, 44);
}

/**
 * What an empty table MEANS, which depends on whether its loader has run.
 *
 * `if (!count) return { skipped: true }` is the natural first line of any of
 * these checks, and it inverts the meaning wherever empty is the failure rather
 * than the baseline. `L17` opened that way, and an empty `legacy_slugs` is the
 * exact catastrophe it exists to catch — every published address 404ing on day
 * one — reported as "not applicable". A skip looks like a pass.
 *
 * So: skip while the loader has not gone (a partial run, genuinely nothing to
 * check), and FAIL once it has and the table is still empty. The runner passes
 * the set of loaders that completed. (`mokawlon-90`, who found it in L17 and
 * pointed out the opening is available in all of them.)
 *
 * `ran` is undefined when a verifier is called outside the runner — from a test,
 * say — and then the old behaviour is right: nothing has run, so nothing can be
 * concluded from empty.
 */
function emptyMeans(ran, covers, what) {
  const loaded = (covers ?? []).some((c) => ran?.has(c));
  if (!loaded) return { skipped: true, detail: [`no ${what} loaded yet`] };
  return {
    ok: false,
    detail: [`${(covers ?? []).join(', ')} ran and ${what} is EMPTY.`,
             'Either the loader wrote nothing, or it wrote to somewhere else. '
             + 'An empty table is not "nothing to check" once its loader has gone.'],
  };
}

/**
 * A field name, or a function of the document.
 *
 * `L5` needs the second: a `listings` document names its city `city` and a
 * `goods` document names it `location`, and the loader maps one to the other
 * when it builds a listing from a good. A single field name cannot follow both
 * shapes, and the alternative — skipping the place comparison for documents
 * from `sourceExtra` — leaves the one listing built from an unmigrated good
 * unchecked, which is the row with the most transformation behind it.
 */
const pick = (d, f) => (typeof f === 'function' ? f(d) : d[f]);

/**
 * A source document in the shape its loader sees.
 *
 * A `goods` document reaches the listings loader through `normaliseGood`, which
 * renames `location` to `city` among other things. A verifier comparing the
 * loaded row has to see the same shape — and the version that guessed the
 * mapping guessed it wrong, preferring a field the loader never reads.
 *
 * One entry, because there is one foreign shape. If a second appears it belongs
 * here beside it rather than inside whichever verifier meets it first.
 */
function normaliseDoc(doc) {
  if (doc.path?.includes('/goods/')) return normaliseGood(doc);
  return doc.data ?? {};
}

function fidelity({ id, name, covers, entity, sourceCollection, sourceExtra = [],
                   sql: query, compare, placeFrom = null, prepare = null }) {
  return {
    // `entity` is exposed, not just closed over: `loaders.test.mjs` requires
    // every entity a loader maps to be claimed by some verifier, and a claim
    // nothing can read is not a claim.
    // `compare` is exposed for the same reason, and the reason arrived as a
    // blocked migration. It is a PURE function — a database row and a source
    // document in, field tuples out — yet it was reachable only through `run()`,
    // which needs a database AND a real load. So nothing tested it: `ab941ed`
    // added three timestamp comparisons to L10, reported «98 tests, 0 fail»
    // from a suite with no database in it, and the comparison had never met a
    // row. `mokawlon-3a` ran the whole load against the real export and it
    // refused to commit, every time, on every machine. A verifier that only a
    // real load can execute is tested by nothing but a real load.
    id, name, covers, entity, compare,
    async run({ sql, dir, ran }) {
      if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
      const { rows: [n] } = await sql.query(
        'SELECT count(*)::int n FROM migration_id_map WHERE entity = $1', [entity]);
      if (!n.n) return emptyMeans(ran, covers, entity);

      const { rows } = await sql.query(query);
      if (rows.length !== n.n) {
        return { ok: false, counts: { mapRows: n.n, followed: rows.length },
                 detail: [`${n.n - rows.length} identity-map row(s) point at a ${entity} row `
                          + 'that is not there'] };
      }

      // More than one source collection, because a table can be fed by two:
      // `listings` comes from `listings` AND from the goods no listing claims.
      // The first version of L5 scoped its query to `listings/%` and excluded
      // the single row this loader builds from scratch — the one with the most
      // transformation behind it and, until the map-count guard fired, nothing
      // verifying it. Paths are unique across collections, so merging is safe.
      const source = new Map();
      for (const coll of [].concat(sourceCollection, sourceExtra)) {
        for (const d of load(coll, dir)) source.set(d.path, d);
      }
      // LOCATION, resolved up front so a synchronous `compare` can see it.
      //
      // `place.city()` is async and `compare` is not, which is why the boards
      // had no city comparison at all — the most transformed field in the
      // migration, unchecked on properties, listings and adverts long after
      // accounts had it. Resolving the distinct strings first costs nothing:
      // there are about 115 of them across the whole export.
      //
      // `district` too, which until now was compared on no loaded row anywhere.
      const places = new Map();
      if (placeFrom) {
        const resolver = await placeResolver(sql);
        for (const doc of source.values()) {
          const d = normaliseDoc(doc);
          // Keyed on BOTH, because the district depends on both. Keyed on the
          // city alone, two properties in one city with different districts
          // shared a cache entry and the second was compared against the
          // first's district — a verifier failing on its own memo.
          const city = String(pick(d, placeFrom.city) ?? '').trim();
          const dist = placeFrom.district
            ? String(pick(d, placeFrom.district) ?? '').trim() : '';
          const key = `${city}\u0000${dist}`;
          if (places.has(key)) continue;
          const hit = await resolver.city(city);
          // A city-plus-district string carries its own district; otherwise the
          // document's district field is resolved inside the city it named.
          const district = !placeFrom.district ? null
            : (hit.district ?? await resolver.district(dist, hit.city));
          places.set(key, { ...hit, districtOf: district });
        }
      }
      // WHAT ELSE `compare` NEEDS FROM THE DATABASE, read up front for the same reason as the places: L5's
      // folded modes (goods B12c). Asked only of the documents a row was loaded from, which the loader's
      // own statements have already read, so nothing the load skipped can stop the check.
      const ctx = prepare
        ? await prepare(sql, rows.map((r) => source.get(r.source_path)).filter(Boolean))
        : undefined;

      const bad = [];
      let checked = 0;
      for (const row of rows) {
        const doc = source.get(row.source_path);
        if (!doc) {
          bad.push(`${shape(row.source_path)}: loaded from a document not in the export`);
          continue;
        }
        checked++;
        if (placeFrom) {
          const d = normaliseDoc(doc);
          const want = places.get(
            `${String(pick(d, placeFrom.city) ?? '').trim()}\u0000`
            + (placeFrom.district ? String(pick(d, placeFrom.district) ?? '').trim() : ''));
          // A CACHE MISS IS A FAILURE, not a skip.
          //
          // `want` being undefined means the preload and the comparison disagree
          // about what a document is — which is exactly the bug class this
          // verifier exists to catch, and the one state in which it could not.
          // It cannot happen today: both sides call `normaliseDoc`, the
          // normaliser is pure, and the keys are computed identically. It is
          // here because "treat not-found as a pass" is the rule the trigger
          // guards were just fixed for, inside the check that was just fixed for
          // being a no-op. (`mokawlon-90`.)
          if (!want) {
            bad.push(`${shape(row.source_path)}: this document was not in the place `
                     + 'preload — the two sides disagree about its shape');
          }
          if (want && want.city !== row.city_id) {
            bad.push(`${shape(row.source_path)}: city_id is not what the resolver produces `
                     + 'from its own location string');
          }
          // AND THE DISTRICT, which was computed, cached, selected — and never
          // read. The commit that added the city comparison said district was
          // covered too. It was not: `districtOf` appeared once, on the line
          // that writes it. (`mokawlon-40`, who mutation-tested all three cases
          // and found the wrong-district row passing.)
          //
          // The composite FK `(district_id, city_id)` already refuses a district
          // belonging to another city. What this adds is the wrong district
          // within the RIGHT city — a property on the board under the wrong
          // neighbourhood filter, which is the whole point of comparing it.
          //
          // `?? null` on both sides: a document with no district resolves to
          // null and the column is null, and those must compare equal rather
          // than failing every row that never had one.
          if (want && placeFrom.district
              && (want.districtOf ?? null) !== (row.district_id ?? null)) {
            bad.push(`${shape(row.source_path)}: district_id is not what the resolver `
                     + 'produces from its own district string');
          }
        }
        for (const [label, got, want] of compare(row, doc.data ?? {}, doc, ctx)) {
          // `!=` deliberately: a numeric column comes back as a string from
          // `pg`, and `0 !== '0'` would fail every row for the wrong reason.
          /* eslint-disable-next-line eqeqeq */
          if (got != want) {
            bad.push(`${shape(doc.path)}: ${label} is ${value(got)}, source says ${value(want)}`);
          }
        }
      }
      return { ok: bad.length === 0, counts: { checked }, detail: bad.slice(0, 8) };
    },
  };
}

/** L3 — requests. */
export const requestsMatchSource = fidelity({
  id: 'L3', name: 'every request matches the document it came from',
  covers: ['requests'], entity: 'requests', sourceCollection: '*/askedServices',
  sql: `SELECT m.source_path, r.legacy_key, r.details, r.status::text AS status,
               r.is_urgent, r.budget_min, r.budget_max, r.slug,
               EXISTS (SELECT 1 FROM applications a WHERE a.request_id = r.id AND a.status = 'approved') AS hired
          FROM requests r
          JOIN migration_id_map m ON m.entity_id = r.id AND m.entity = 'requests'`,
  compare: (r, d) => [
    ['legacy_key', r.legacy_key, d.date ?? null],
    // The status publishes a project, and nothing compared it (LB-1b). Written out beside the
    // loader's `statusOf`: a string the readers knew, trimmed, else what `isOpen` says, read as both apps
    // read it (absent as open). The boards filtered on `isOpen`, so a status of open beside an explicit
    // `isOpen` that says not loads closed (rev, LB-1b). A hire then moves an open project under way,
    // which `application_approval` does on the ETL path too. (A schedule the load found paid in full also
    // finished a project under way, through `plan_recount`, until the payment plan and its loader were retired:
    // pathwalk D5a. Nothing in the load finishes a project now, so its status is the document's.)
    ['status', r.status, ((written, open) => {
      const known = ['pending', 'open', 'inProgress', 'completed', 'closed', 'rejected'].includes(written);
      let want = known ? written : open ? 'open' : 'closed';
      if (known && want === 'open' && d.isOpen !== undefined && d.isOpen !== null && !open) want = 'closed';
      if (r.hired === true && want === 'open') want = 'inProgress';
      return want;
    })(enumText(d.status), asBoolRule(d.isOpen, true))],
    ['details', r.details, String(d.serviceDetails ?? '').slice(0, 4000)],
    ['is_urgent', r.is_urgent, d.isUrgent === true],
    // `budget_min` is NOT NULL with a default, so an absent source budget
    // becomes 0 — which is the default doing its job, not a lost value.
    ['budget_min', Number(r.budget_min), Number(d.budgetMin ?? 0)],
    ['budget_max', Number(r.budget_max), Number(d.budgetMax ?? 0)],
    ['slug is real', r.slug?.startsWith('pending-') ? 'placeholder' : 'ok', 'ok'],
  ],
});

/** L4 — properties. The board REGA regulates, so the licence fields are named. */
export const propertiesMatchSource = fidelity({
  id: 'L4', name: 'every property matches the document it came from',
  placeFrom: { city: 'city', district: 'district' },
  covers: ['properties'], entity: 'properties', sourceCollection: 'properties',
  sql: `SELECT m.source_path, p.legacy_key, p.title, p.status::text AS status,
               p.city_id, p.district_id,
               p.property_type, p.offer_type, p.offer_group, p.area, p.price,
               p.ad_license_number, p.has_disputes, p.slug,
               (SELECT count(*)::int FROM property_images i WHERE i.property_id = p.id) AS images
          FROM properties p
          JOIN migration_id_map m ON m.entity_id = p.id AND m.entity = 'properties'`,
  compare: (r, d) => [
    ['legacy_key', r.legacy_key, d.id ?? r.legacy_key],
    ['title', r.title, String(d.title ?? '').slice(0, 200)],
    // As Firebase read it, written out rather than imported from the loader, for the reason the
    // price line below gives: an approval only when exact — a padded ` approved ` was never on a
    // board — a pending or a rejection trimmed, as the app trimmed them, and pending for anything else.
    ['status', r.status, d.status === 'approved' ? 'approved'
      : ['pending', 'rejected'].includes(enumText(d.status)) ? enumText(d.status) : 'pending'],
    ['property_type', r.property_type, d.propertyType || null],
    ['offer_type', r.offer_type, d.offerType || null],
    ['offer_group', r.offer_group, d.offerGroup || null],
    ['area', Number(r.area), Number(d.area ?? 0)],
    // NOT `Number(r.price)` against `Number(d.price ?? 0)`: Number(null) is 0, so that
    // compared a NULL price and a zero price as equal — exactly the two values a zero
    // from Firestore must not be confused between. Written out here rather than
    // imported from `price.mjs`, so the check does not share the loader's rule.
    ['price', r.price === null ? null : Number(r.price),
     typeof d.price === 'number' && d.price > 0 ? d.price : null],
    // REGA asks about this one by name.
    ['ad_license_number', r.ad_license_number ?? '', d.adLicenseNumber ?? ''],
    ['has_disputes', r.has_disputes, asBoolRule(d.hasDisputes, false)],
    ['images', r.images, (d.images ?? []).filter((u) => typeof u === 'string' && u).length],
    ['slug is real', r.slug?.startsWith('pending-') ? 'placeholder' : 'ok', 'ok'],
  ],
});

/** A listing's condition as the wire writes it, as its `listing_condition` label. */
const CONDITION_LABEL = { new: 'isNew', likeNew: 'likeNew', used: 'used', refurbished: 'refurbished', scrap: 'scrap' };

/**
 * L5's mode tuples (goods B12c): each column the fold decides, against the fold of what the document states.
 * A document the preload does not hold is a failure, never a pass: the places' rule (a cache miss means
 * the two sides disagree about what a document is). Quantities are stored to the thousandth
 * (numeric(14,3), 0090), so a difference the column's own rounding makes is no fault.
 */
function modeTuples(r, m) {
  if (m === undefined) return [['mode', 'not in the fold preload', 'in it']];
  const thousandth = (got, want) => {
    if (got === null || got === undefined || want === null || want === undefined) return [got ?? null, want ?? null];
    return Math.abs(Number(got) - Number(want)) <= 0.0005 + 1e-9 ? [Number(got), Number(got)] : [Number(got), Number(want)];
  };
  return [
    ['offer_type', r.offer_type, m.offerType],
    ['price_unit', r.price_unit, m.priceUnit],
    ['unit_key', r.unit_key, m.unitKey],
    ['quantity', ...thousandth(r.quantity, m.quantity)],
    ['min_order', ...thousandth(r.min_order, m.minOrder)],
    ['specs', r.specs, m.specs],
  ];
}

/** L5 — listings. The largest loader and the one with the most transformation. */
export const listingsMatchSource = fidelity({
  id: 'L5', name: 'every listing matches the document it came from',
  // `city` for BOTH shapes now, because the loader's goods→listing mapping is a
  // function this file calls rather than a branch it guesses. `normaliseDoc`
  // below applies it; the field name is then the same on either side.
  placeFrom: { city: 'city', district: 'district' },
  covers: ['listings'], entity: 'listings', sourceCollection: 'listings',
  sourceExtra: ['*/goods'],
  sql: `SELECT m.source_path, l.legacy_slug, l.title, l.status::text AS status,
               l.city_id, l.district_id,
               l.category_key, l.offer_type, l.migrated, l.price_text, l.price,
               l.price_unit::text AS price_unit, l.unit_key, l.quantity, l.min_order, l.specs::text AS specs,
               l.condition::text AS condition, l.delivery_available,
               round(parse_loose_price(l.price_text), 2)::text AS words_price,
               l.was_large_equipment, l.legacy_contact_phone, l.slug,
               (SELECT count(*)::int FROM listing_images i WHERE i.listing_id = l.id) AS images
          FROM listings l
          JOIN migration_id_map m ON m.entity_id = l.id AND m.entity = 'listings'`,
  // THE MODE (goods B12c): the loader stores the fold of what the document states, by the database's own
  // `listing_mode_folded`, so the check asks the same function of the same `modeAsSent`, once for every row.
  prepare: async (sql, docs) => {
    const modes = await foldModes(sql, docs.map((doc) => modeAsSent(normaliseDoc(doc))));
    return new Map(docs.map((doc, i) => [doc.path, modes[i]]));
  },
  compare: (r, d, doc, modes) => {
    const mode = modeTuples(r, modes?.get(doc.path));
    // A listing built from a good compares against the GOOD's fields, which
    // are different fields. Branching on the path rather than sniffing the
    // shape, because the path is what says where the row came from.
    if (doc.path.includes('/goods/')) {
      const heavy = d.wasLargeEquipment === true;
      return [
        ['title', r.title, String(d.name ?? '').slice(0, 200)],
        ['category_key', r.category_key, heavy ? 'excavator' : 'cement'],
        ['was_large_equipment', r.was_large_equipment, heavy],
        ['migrated', r.migrated, true],
        ['offer_type', r.offer_type, 'sale'],
        ...mode,
        ['legacy_slug', r.legacy_slug, `${doc.path.split('/')[1]}__${doc.id}`],
        ['images', r.images, d.imagesUrl ? 1 : 0],
        // A good's price is a number or words. Words go to `price_text`, and when they
        // parse the number is theirs (listings_check5); `words_price` is that parse of the
        // loaded text, whose own fidelity is not compared on this branch.
        ['price', r.price === null ? null : Number(r.price),
         r.words_price !== null && r.words_price !== undefined ? Number(r.words_price)
           : (typeof d.price === 'number' && d.price > 0 ? d.price : null)],
        ['delivery_available', r.delivery_available, false],
        ['slug is real', r.slug?.startsWith('pending-') ? 'placeholder' : 'ok', 'ok'],
      ];
    }
    return [
      ['legacy_slug', r.legacy_slug, d.legacySlug || null],
      ['title', r.title, String(d.title ?? '').slice(0, 200)],
      // As Firebase read it — L4's rule, written out again rather than imported: an approval only
      // when exact, a pending or a rejection trimmed, and pending for anything else (LB).
      ['status', r.status, d.status === 'approved' ? 'approved'
        : ['pending', 'rejected'].includes(enumText(d.status)) ? enumText(d.status) : 'pending'],
      ['category_key', r.category_key, d.category || null],
      // The offer, its price's period, the unit, the quantities and the seller's fields, as folded.
      ...mode,
      // `specs.migrated` became a column; the flag must have survived the move.
      ['migrated', r.migrated, d.specs?.migrated === true],
      ['price_text', r.price_text ?? '', d.priceText ?? ''],
      // The one wire name that is not its enum label (`new` → `isNew`), written out here
      // rather than read from the loader's ENUM_WIRE; anything else unknown loads NULL.
      ['condition', r.condition,
       typeof d.condition === 'string' && Object.hasOwn(CONDITION_LABEL, d.condition) ? CONDITION_LABEL[d.condition] : null],
      // Zero is «السعر عند الطلب» on Firestore and NULL here; see L4's note.
      // Words that parse set the number (listings_check5); `price_text` is compared above.
      ['price', r.price === null ? null : Number(r.price),
       r.words_price !== null && r.words_price !== undefined ? Number(r.words_price)
         : (typeof d.price === 'number' && d.price > 0 ? d.price : null)],
      // Firestore's card and filter followed the boolean; Postgres can say "delivers" only
      // through a delivering scope, so both halves must hold.
      ['delivery_available', r.delivery_available,
       d.deliveryAvailable === true && ['city', 'region', 'kingdom'].includes(d.deliveryScope)],
      // The raw number is kept whether or not it normalises.
      ['legacy_contact_phone', r.legacy_contact_phone ?? '', d.contactPhone ?? ''],
      ['images', r.images, (d.images ?? []).filter((u) => typeof u === 'string' && u).length],
      ['slug is real', r.slug?.startsWith('pending-') ? 'placeholder' : 'ok', 'ok'],
    ];
  },
});

/** L6 — sponsored ads. */
export const adsMatchSource = fidelity({
  id: 'L6', name: 'every sponsored advert matches the document it came from',
  placeFrom: { city: 'location' },
  covers: ['ads'], entity: 'sponsored_ads', sourceCollection: 'sponsoredAds',
  sql: `SELECT m.source_path, a.legacy_key, a.title, a.details, a.kind::text AS kind,
               a.city_id,
               a.status::text AS status, a.is_active, a.price_text, a.price, a.slug,
               a.expires_at,
               (SELECT count(*)::int FROM sponsored_ad_images i WHERE i.ad_id = a.id) AS images,
               (SELECT count(*)::int FROM sponsored_ad_trades t WHERE t.ad_id = a.id) AS trades
          FROM sponsored_ads a
          JOIN migration_id_map m ON m.entity_id = a.id AND m.entity = 'sponsored_ads'`,
  compare: (r, d) => [
    ['legacy_key', r.legacy_key, d.id ?? r.legacy_key],
    ['title', r.title, String(d.title ?? '').slice(0, 200)],
    ['details', r.details, String(d.details ?? '').slice(0, 2000)],
    // Both as Firebase read them (LB), written out rather than imported: a kind trimmed, offering for
    // anything else (`_kindFrom`); the status L4's rule, an approval only when exact.
    ['kind', r.kind, ['offering', 'seeking'].includes(enumText(d.kind)) ? enumText(d.kind) : 'offering'],
    ['status', r.status, d.status === 'approved' ? 'approved'
      : ['pending', 'rejected'].includes(enumText(d.status)) ? enumText(d.status) : 'pending'],
    // The loader's expiry sweep (sweep.mjs) retires an APPROVED advert past its end, so
    // for THAT advert either value is right: swept, or not reached yet. An advert the
    // source switched off must still be off, and any other — a pending one past its end
    // included, which the sweep never touches — must be as the source says. Decided here,
    // from the row's own status and expiry, where a unit test reaches it (mokawlon-47).
    // THE CLOCK IS JS's, read after the sweep, whose now() is the transaction's start: on
    // one machine that only widens "may have been swept". Under clock SKEW — a loader whose
    // clock is behind the database's by more than the load takes — an advert expiring inside
    // the skew is swept, read here as not sweepable, and the load FAILS: closed and loud.
    ['is_active', r.is_active,
     asBoolRule(d.isActive, true) === false ? false
       : (r.status === 'approved' && r.expires_at !== null && r.expires_at !== undefined
          && new Date(r.expires_at).getTime() <= Date.now() ? r.is_active : true)],
    ['price_text', r.price_text ?? '', d.price ?? ''],
    ['images', r.images, (d.images ?? []).filter((u) => typeof u === 'string' && u).length],
    ['slug is real', r.slug?.startsWith('pending-') ? 'placeholder' : 'ok', 'ok'],
  ],
});

/**
 * L7 — the register, which is the one table whose rows are evidence.
 *
 * More is asserted here than for any other loader, because REGA can ask to see
 * this and «المادة الثامنة/٨» names what it must contain: the case number, its
 * date, the actions taken and how long they took.
 *
 * Three of these are not "did the field copy across":
 *
 * The GENERATED `case_number` must reproduce the string the complainant holds,
 * character for character. It is built from `reg_year`, `reg_seq` and
 * `case_token`, so this proves the parse rather than the copy — a register
 * that altered a number in a migration cannot answer for it.
 *
 * `source_digest` must recompute from the intake as exported. That is the
 * whole mechanism by which a row can be shown to be the complaint that was
 * filed, and it is worthless if nothing ever recomputes it.
 *
 * And `complaint_counters` must sit at or past the highest sequence loaded.
 * Left behind, the next complainant is handed a number already in the
 * register — numbers are never reused, which is most of what a register is.
 */
export const complaintsMatchSource = {
  id: 'L7', entity: 'complaints', name: 'the register answers for every number it carries',
  covers: ['complaints'],
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: [n] } = await sql.query(
      "SELECT count(*)::int n FROM migration_id_map WHERE entity = 'complaints'");
    if (!n.n) return emptyMeans(ran, ['complaints'], 'complaints');

    const { rows } = await sql.query(
      `SELECT m.source_path, c.id, c.case_number, c.reg_year, c.reg_seq,
              c.complainant_name, c.subject, c.details, c.status::text AS status,
              encode(c.source_digest, 'hex') AS digest,
              (SELECT count(*)::int FROM complaint_timeline t WHERE t.complaint_id = c.id) AS timeline,
              (SELECT count(*)::int FROM complaint_evidence e WHERE e.complaint_id = c.id) AS evidence
         FROM complaints c
         JOIN migration_id_map m ON m.entity_id = c.id AND m.entity = 'complaints'`);
    if (rows.length !== n.n) {
      return { ok: false, counts: { mapRows: n.n, followed: rows.length },
               detail: [`${n.n - rows.length} identity-map row(s) point at a complaint that is `
                        + 'not there'] };
    }

    const source = new Map(load('complaints', dir).map((d) => [d.path, d]));
    const bad = [];
    let checked = 0, digests = 0;

    for (const r of rows) {
      const doc = source.get(r.source_path);
      if (!doc) { bad.push(`${shape(r.source_path)}: a complaint not in the export`); continue; }
      const d = doc.data ?? {};
      checked++;

      // The number the complainant quotes.
      const original = d.caseNumber ?? doc.id;
      if (r.case_number !== original) {
        bad.push(`case number changed: the register holds ${shape(r.case_number)} for a `
                 + `complaint filed as ${shape(original)}`);
      }

      // The digest, recomputed by the database's own function from the export.
      const { rows: [dig] } = await sql.query(
        `SELECT encode(complaint_digest($1,$2,$3,$4::complaint_category,$5,$6,$7,$8),'hex') AS v`,
        [d.complainantName ?? '', d.complainantPhone ?? '', d.complainantEmail ?? '',
         d.category, d.subject ?? '', d.details ?? '', d.reference ?? '', d.againstPhone ?? '']);
      digests++;
      if (dig.v !== r.digest) {
        bad.push(`${shape(original)}: source_digest does not recompute from the intake — this `
                 + 'row cannot be shown to be the complaint that was filed');
      }

      if (r.complainant_name !== (d.complainantName ?? null)) bad.push(`${shape(original)}: complainant name`);
      if (r.subject !== (d.subject ?? null)) bad.push(`${shape(original)}: subject`);
      if (r.details !== (d.details ?? null)) bad.push(`${shape(original)}: details`);
      // As the app read it (LB-2d), written out rather than imported: a status the app names, EXACTLY
      // as written (every Firebase reader matched it exactly; rev), and `received` for anything else.
      const statuses = ['received', 'inReview', 'awaitingComplainant', 'appealed', 'resolved', 'rejected', 'withdrawn'];
      const wantStatus = typeof d.status === 'string' && statuses.includes(d.status) ? d.status : 'received';
      if (r.status !== wantStatus) bad.push(`${shape(original)}: status`);

      // «الإجراءات التي تمت بشأنها» — the actions taken. A timeline that lost
      // an entry is a register that cannot show what was done.
      const wantT = (d.timeline ?? []).filter((x) => x && typeof x === 'object').length;
      const wantE = (d.evidence ?? []).filter((x) => x && typeof x === 'object').length;
      if (r.timeline !== wantT) bad.push(`${shape(original)}: ${r.timeline} timeline rows from ${wantT} entries`);
      if (r.evidence !== wantE) bad.push(`${shape(original)}: ${r.evidence} evidence rows from ${wantE} files`);
    }

    // Numbers are never reused.
    const { rows: counters } = await sql.query(
      `SELECT c.reg_year, c.seq,
              (SELECT max(reg_seq) FROM complaints x WHERE x.reg_year = c.reg_year) AS highest
         FROM complaint_counters c`);
    for (const c of counters) {
      if (c.highest !== null && c.seq < c.highest) {
        bad.push(`the ${c.reg_year} counter is at ${c.seq} but the register already holds `
                 + `${c.highest} — the next complainant would be given a number that exists`);
      }
    }
    // And a year with complaints but no counter row at all.
    const { rows: missing } = await sql.query(
      `SELECT DISTINCT reg_year FROM complaints c
        WHERE NOT EXISTS (SELECT 1 FROM complaint_counters k WHERE k.reg_year = c.reg_year)`);
    for (const m of missing) {
      bad.push(`${m.reg_year} has complaints and no counter row — the next number for that `
               + 'year would be 1');
    }

    return { ok: bad.length === 0,
             counts: { checked, digestsRecomputed: digests, counters: counters.length },
             detail: bad.slice(0, 8) };
  },
};

/**
 * L8 — conversations and their messages.
 *
 * The pair is the interesting part. Firestore packed it into the document id
 * as `{phoneA}_{phoneB}` and enforced nothing; the schema has
 * `CHECK (party_low < party_high)` and a UNIQUE on the pair, so one thread per
 * pair is a constraint rather than a convention. This checks the two people in
 * the row are the two people in the document, whichever order the id had them.
 *
 * `last_message_text` is asserted against the LAST message by time rather than
 * against the source's copy of it, because that is what `messages_fanout`
 * computes and what the thread list shows — and because a taken-down message
 * left as the preview is the `0150` defect this schema fixed.
 */
export const chatsMatchSource = {
  id: 'L8', entity: 'conversations', name: 'every thread holds the two people and the messages it came with',
  covers: ['chats'],
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: [n] } = await sql.query(
      "SELECT count(*)::int n FROM migration_id_map WHERE entity = 'conversations'");
    if (!n.n) return emptyMeans(ran, ['chats'], 'conversations');

    const { rows } = await sql.query(
      `SELECT m.source_path, c.id, c.unread_low, c.unread_high, c.last_message_text,
              a.legacy_phone AS low_phone, b.legacy_phone AS high_phone,
              c.party_low, c.party_high, c.project_summary,
              (SELECT count(*)::int FROM messages x WHERE x.conversation_id = c.id) AS messages,
              -- Through message_preview, the same function the fanout uses.
              -- A message with a picture and no words previews as the image
              -- placeholder, which is ChatFirestore.imagePreviewText moved
              -- server-side, so comparing the raw text asserts the trigger is
              -- broken. The first version did exactly that and failed on the
              -- one thread whose newest message is image-only.
              (SELECT message_preview(x.text, x.image_url) FROM messages x
                WHERE x.conversation_id = c.id AND x.deleted_at IS NULL
                ORDER BY x.sent_at DESC, x.id DESC LIMIT 1) AS newest
         FROM conversations c
         JOIN migration_id_map m ON m.entity_id = c.id AND m.entity = 'conversations'
         JOIN accounts a ON a.id = c.party_low
         JOIN accounts b ON b.id = c.party_high`);
    if (rows.length !== n.n) {
      return { ok: false, counts: { mapRows: n.n, followed: rows.length },
               detail: [`${n.n - rows.length} identity-map row(s) point at a conversation that `
                        + 'is not there'] };
    }

    const source = new Map(load('chats', dir).map((d) => [d.path, d]));
    const msgs = load('*/messages', dir);
    const perChat = new Map();
    for (const m of msgs) {
      const parent = m.path.replace(/\/messages\/[^/]+$/, '');
      perChat.set(parent, (perChat.get(parent) ?? 0) + 1);
    }

    const bad = [];
    let checked = 0;
    for (const r of rows) {
      const doc = source.get(r.source_path);
      if (!doc) { bad.push(`${shape(r.source_path)}: a thread not in the export`); continue; }
      const d = doc.data ?? {};

      // The label on the thread, and the only column of this table nothing
      // compared — which is how it stayed uncompared: every other field here is
      // a count or an invariant and this one is text, so it read as scenery.
      // (`mokawlon-3a`.)
      const wantSummary = String(d.projectSummary ?? '').slice(0, 200);
      if (r.project_summary !== wantSummary) {
        bad.push(`${shape(r.source_path)}: project_summary is ${value(r.project_summary)}, `
                 + `source says ${value(wantSummary)}`);
      }
      checked++;

      // The two people, whichever order the document id had them in.
      const want = new Set(d.participants ?? []);
      if (want.size !== 2 || !want.has(r.low_phone) || !want.has(r.high_phone)) {
        bad.push(`${shape(doc.id)}: the thread holds ${shape(r.low_phone)} and `
                 + `${shape(r.high_phone)}, the document says ${want.size} other people`);
      }
      if (!(r.party_low < r.party_high)) {
        bad.push(`${shape(doc.id)}: the pair is not ordered, so a second thread for the same `
                 + 'two people would not collide with it');
      }

      const wantMsgs = perChat.get(r.source_path) ?? 0;
      if (r.messages !== wantMsgs) {
        bad.push(`${shape(doc.id)}: ${r.messages} messages from ${wantMsgs} in the export`);
      }

      // Unread is the source's, not the fanout's — the trigger counts every
      // message as unread by its recipient, which is only true if neither
      // person ever opened the app.
      const u = d.unread ?? {};
      if (Number(r.unread_low) !== Number(u[r.low_phone] ?? 0)
          || Number(r.unread_high) !== Number(u[r.high_phone] ?? 0)) {
        bad.push(`${shape(doc.id)}: unread is ${r.unread_low}/${r.unread_high}, the source says `
                 + `${u[r.low_phone] ?? 0}/${u[r.high_phone] ?? 0}`);
      }

      // The preview is the newest message that has not been withdrawn. A
      // taken-down message left showing is the defect `0150` fixed.
      if (r.messages > 0 && r.newest !== null && r.last_message_text !== r.newest) {
        bad.push(`${shape(doc.id)}: the thread preview is not its newest visible message`);
      }
    }
    return { ok: bad.length === 0, counts: { checked }, detail: bad.slice(0, 8) };
  },
};

export const EXPORT_VERIFIERS = [sourceParity, exportComplete, exportIntact, complaintsRecompute, goodsAccountedFor];
/**
 * L9 — ideabooks, and the first fidelity check whose comparison is not written
 * by hand.
 *
 * Every `compare` above is a SECOND implementation of its loader's
 * transformation, written by somebody reading the first. A reviewer session
 * demonstrated what that costs by auditing the existing loaders' field fidelity
 * that way: their probe was wrong three times before it was right once —
 * comparing `p.title` where the source key is `name`, then missing the loader's
 * `.slice(0, 120)`, then trimming before slicing where the loader slices before
 * storing. Every wrong version produced a plausible finding.
 *
 * So this one imports `FIELDS` from the loader and applies the same functions
 * to the source document. It cannot be one `.trim()` out of step, because there
 * is nothing for it to be out of step WITH. What it still checks is real: that
 * the row in the database holds what those functions produce from the document
 * the identity map says it came from — so a value mangled between build and
 * insert, or by a trigger, or by a column's own CHECK, is caught.
 *
 * What it deliberately does NOT check is whether the transformation is the
 * right one. Nothing automatic can: that is a question about intent, and it is
 * answered by reading `FIELDS`, which is now the only place to read.
 * (`mokawlon-3a`.)
 */
/**
 * L10 — applications. The second collection of a composite loader, and the one
 * nothing was checking.
 *
 * `requests` loads two collections and L3 declares `entity: 'requests'`, so ten
 * mapped application documents carried `price`, four `cost_*` columns, `vat`,
 * `vat_rate`, `duration_days`, `materials` and `visit_at` with nothing
 * comparing any of them to the source. A reviewer changed a price by 777 and
 * every verifier passed.
 *
 * It matters more than most fields now: `4911319` scoped the quote to its two
 * parties, so a wrong price is visible to exactly the two people least able to
 * tell it is wrong, and invisible to everyone who could. (`mokawlon-3a`.)
 *
 * `status` is deliberately absent from the comparison: the loader inserts every
 * application `pending` and then transitions it, because `trg_application_approval`
 * fires on UPDATE and not INSERT. Comparing the column to the source would
 * assert that the loader had bypassed the trigger it exists to trigger.
 */
/** Milliseconds since the epoch, or null. Two timestamps that mean the same
 *  instant are equal however they are spelled, and `2026-09-07T17:00:00+03:00`
 *  and `2026-09-07T14:00:00Z` are the same instant. */
const instant = (v) => {
  if (v == null || v === '') return null;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? `unparseable: ${v}` : t;
};

// A quote's number as the app read it (`ServiceApplication.fromJson` through `asNum`), for L10: a
// boolean as 1 or 0, a string trimmed, anything else 0; then nothing at or below zero, and no more than
// the ceiling; money and the rate to the cent, as JavaScript rounds it. Written here, not imported from
// the loader (LB-3).
// An enum's text, as the loaders read it (`enum-read.mjs`): a string trimmed, and nothing for anything
// else, so a list holding a label is not that label (LB-1b). Written here, not imported.
const enumText = (v) => (typeof v === 'string' ? v.trim() : '');
/** A boolean as both apps' `asBool` read it, written out here rather than imported (LB-1b). */
const asBoolRule = (v, fallback) => {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v !== 0 : fallback;
  const words = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return words === 'true' ? true : words === 'false' ? false : fallback;
};
const quoteBounded = (v, max) => {
  const n = typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v)
    : typeof v === 'string' && v.trim() !== '' ? Number(v.trim()) : 0;
  return !Number.isFinite(n) || n <= 0 ? 0 : Math.min(n, max);
};
const quoteCents = (n) => Math.round(n * 100) / 100;
// The maps among a quote's list, as the app read it (`if (raw is Map)`), up to the app's own `take`.
const quoteMaps = (list, max) => (Array.isArray(list) ? list : [])
  .filter((x) => x !== null && typeof x === 'object' && !Array.isArray(x)).slice(0, max);
const quoteText = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v)
  : typeof v === 'boolean' ? String(v) : '').trim();
// A quote's status as the loader reads it (`enum-read.mjs`: trimmed, an approval only when exact), and the
// time a decision or a withdrawal is given when the source has none: the filing time, else 1 January
// 2000 (LB-3b). Written here, not imported from the loader.
const quoteStatus = (d) => {
  const text = typeof d.status === 'string' ? d.status : '';
  const raw = text.trim();
  return ['pending', 'approved', 'rejected', 'withdrawn'].includes(raw) && !(raw === 'approved' && raw !== text) ? raw : 'pending';
};
const quoteStandIn = (d) => parseDate(d.date) ?? '2000-01-01T00:00:00+03:00';
const quoteMoney = (v) => quoteCents(quoteBounded(v, 100000000));

export const applicationsMatchSource = fidelity({
  id: 'L10', name: 'every application matches the document it came from',
  covers: ['requests'], entity: 'applications', sourceCollection: '*/applications',
  sql: `SELECT m.source_path, a.message, a.price, a.duration_days, a.valid_days,
               a.materials, a.vat, a.vat_rate, a.cost_labour, a.cost_materials,
               a.cost_equipment, a.cost_other, a.visit_status::text AS visit_status,
               a.negotiation::text AS negotiation,
               a.legacy_date_text,
               (SELECT count(*)::int FROM negotiation_rounds n WHERE n.application_id = a.id) AS rounds,
               (SELECT count(*)::int FROM proposed_stages s WHERE s.application_id = a.id) AS stages,
               to_char(a.visit_at,  'YYYY-MM-DD"T"HH24:MI:SS.USTZH:TZM') AS visit_at,
               to_char(a.filed_at,  'YYYY-MM-DD"T"HH24:MI:SS.USTZH:TZM') AS filed_at,
               to_char(a.decided_at,'YYYY-MM-DD"T"HH24:MI:SS.USTZH:TZM') AS decided_at,
               to_char(a.withdrawn_at,'YYYY-MM-DD"T"HH24:MI:SS.USTZH:TZM') AS withdrawn_at
          FROM applications a
          JOIN migration_id_map m ON m.entity_id = a.id AND m.entity = 'applications'`,
  compare: (r, d) => [
    ['message', r.message, String(d.message ?? '').slice(0, 1000)],
    // The money. `price` is NOT NULL with a default, so an absent source price
    // is 0 — the default doing its job, not a lost number. Every number as the
    // app showed it (LB-3), written out rather than imported: nothing at or
    // below zero, the app's ceiling above it, whole days, and the rate to the
    // column's two places.
    ['price', Number(r.price ?? 0), quoteMoney(d.price)],
    ['cost_labour', Number(r.cost_labour ?? 0), quoteMoney(d.costLabour)],
    ['cost_materials', Number(r.cost_materials ?? 0), quoteMoney(d.costMaterials)],
    ['cost_equipment', Number(r.cost_equipment ?? 0), quoteMoney(d.costEquipment)],
    ['cost_other', Number(r.cost_other ?? 0), quoteMoney(d.costOther)],
    ['vat_rate', Number(r.vat_rate ?? 0), quoteCents(quoteBounded(d.vatRate, 15))],
    ['duration_days', Number(r.duration_days ?? 0), Math.trunc(quoteBounded(d.durationDays, 3650))],
    ['valid_days', Number(r.valid_days ?? 0), Math.trunc(quoteBounded(d.validDays, 3650))],
    // The rounds and the milestones that loaded, against what the app showed: the first eight maps of
    // the rounds, every one of them, and of the first twelve maps of the milestones each one whose key
    // (its id, else its title) is there and not already used. Eight, not 0489's twenty: Firebase's own rule
    // bounds the source's rounds at eight (load/requests.mjs, MAX_ROUNDS).
    ['rounds', r.rounds, quoteMaps(d.rounds, 8).length],
    ['stages', r.stages, new Set(quoteMaps(d.proposedStages, 12)
      .map((x) => (quoteText(x.id) || quoteText(x.title)).slice(0, 60)).filter(Boolean)).size],
    // Where the negotiation stands, as the app read it, written out (LB-3).
    ['negotiation', r.negotiation, ['none', 'countered', 'agreed', 'declined'].includes(enumText(d.negotiation))
      ? enumText(d.negotiation) : 'none'],
    // Three enums whose column default IS the answer when the source is silent.
    // `quote_vat` has no key in the source at all — Firestore never stored one —
    // so `unspecified` is the schema saying "not stated" rather than a value
    // going missing. Comparing against '' fails every row for the wrong reason,
    // which is what the first run of this did.
    // As the app read them (LB-2c), written out rather than imported: a known value trimmed, the
    // column's own default for anything else, and no visit without a visit time.
    ['materials', r.materials, ['unspecified', 'included', 'excluded'].includes(enumText(d.materials))
      ? enumText(d.materials) : 'unspecified'],
    ['vat', r.vat, ['unspecified', 'excluded', 'included'].includes(enumText(d.vat)) ? enumText(d.vat) : 'unspecified'],
    ['visit_status', r.visit_status, r.visit_at === null ? 'none'
      : ['none', 'proposed', 'confirmed', 'declined'].includes(enumText(d.visitStatus)) ? enumText(d.visitStatus) : 'none'],
    ['legacy_date_text', r.legacy_date_text ?? '', d.date ?? ''],
    // THE TIMESTAMPS, and the reason they were missing is not «visit_at was
    // overlooked» — it is that AN APPLICATION TIMESTAMP WAS NEVER COMPARED.
    // `filed_at`, `decided_at` and `visit_at` were absent for one reason, and
    // `filed_at` feeds `quote_response_minutes`, so a wrong one moves a number
    // on a contractor's public profile. (`mokawlon-3a`, who found the class by
    // finding `parseDate` reading a zoneless `T` form as LOCAL time — three
    // `visitAt` values, each an appointment two people agreed to keep, moving
    // by three hours on a UTC runner with nothing here to notice.)
    //
    // Compared as INSTANTS rather than as text: the column is `timestamptz` and
    // the source is a string, so the only honest comparison is what each one
    // means. `null` on both sides is equal, which is the ordinary case —
    // `visit_at` is set on perhaps one application in ten.
    ['visit_at', instant(r.visit_at), instant(parseDate(d.visitAt))],
    // The filing time as the loader reads it: `date`, else its stand-in (LB-3b). No Firebase writer ever
    // stored a quote's `filedAt`, so the fallback to it is gone.
    ['filed_at', instant(r.filed_at), instant(quoteStandIn(d))],
    // A decision's time: the recorded one, else the loader's stand-in; a withdrawal's: the stand-in, since
    // Firebase records none (LB-3b). Nothing for the rest. It expected the absent `decidedAt` before.
    ['decided_at', instant(r.decided_at), instant(['approved', 'rejected'].includes(quoteStatus(d))
      ? parseDate(d.decidedAt) ?? quoteStandIn(d) : null)],
    ['withdrawn_at', instant(r.withdrawn_at), instant(quoteStatus(d) === 'withdrawn' ? quoteStandIn(d) : null)],
  ],
});

/**
 * A fidelity check built FROM a loader's own field map.
 *
 * `fidelity()` above takes a hand-written `compare`, which is a second
 * implementation of the loader's transformation written by somebody reading the
 * first — the shape that cost a reviewer three wrong probes before one right
 * one. Where a loader exports `FIELDS`, there is nothing to re-implement: apply
 * the same functions to the source document and compare column by column.
 *
 * The trade is stated so nobody mistakes what this proves. It cannot tell you
 * the transformation is RIGHT — only that the row holds what the transformation
 * produces from the document the identity map says it came from. That still
 * catches a value mangled between build and insert, by a trigger, or by a
 * column's own CHECK, which is three of the four things that have actually gone
 * wrong here. Whether the transformation is correct is answered by reading
 * `FIELDS`, which is now the only place to read it.
 */
function mapFidelity({ id, name, covers, entity, sourceCollection, sourceExtra = [],
                       table, joinOn = 'id', fields, only = null }) {
  const cols = only ?? Object.keys(fields);
  return {
    // `entity` is exposed, not just closed over: `loaders.test.mjs` requires
    // every entity a loader maps to be claimed by some verifier, and a claim
    // nothing can read is not a claim.
    id, name, covers, entity,
    async run({ sql, dir, ran }) {
      if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
      const { rows: [n] } = await sql.query(
        'SELECT count(*)::int n FROM migration_id_map WHERE entity = $1', [entity]);
      if (!n.n) return emptyMeans(ran, covers, entity);

      const { rows } = await sql.query(
        `SELECT m.source_path, ${cols.map((c) => `t.${c}`).join(', ')}
           FROM ${table} t
           JOIN migration_id_map m ON m.entity_id = t.${joinOn} AND m.entity = '${entity}'`);

      const source = new Map();
      for (const coll of [].concat(sourceCollection, sourceExtra)) {
        for (const d of load(coll, dir)) source.set(d.path, d);
      }
      const bad = [];
      let checked = 0;
      for (const row of rows) {
        const doc = source.get(row.source_path);
        if (!doc) {
          bad.push(`${shape(row.source_path)}: loaded from a document not in the export`);
          continue;
        }
        checked++;
        const data = doc.data ?? {};
        for (const col of cols) {
          const want = fields[col](data);
          if (!same(row[col], want)) {
            bad.push(`${shape(row.source_path)}: ${table}.${col} is ${value(row[col])}, `
                     + `the loader's own definition produces ${value(want)}`);
          }
        }
      }
      return { ok: bad.length === 0, counts: { checked }, detail: bad.slice(0, 12) };
    },
  };
}

/** L11 — notifications. 232 rows, and the largest per-person table in the load. */
export const notificationsMatchSource = mapFidelity({
  id: 'L11', name: 'every notification matches the document it came from',
  covers: ['notifications'], entity: 'notifications',
  sourceCollection: '*/notifications',
  table: 'notifications', fields: NOTIF_FIELDS.notifications,
});

/** L12 — verification requests. The registration numbers. */
export const verificationMatchSource = mapFidelity({
  id: 'L12', name: 'every verification request matches the document it came from',
  covers: ['moderation'], entity: 'verification_requests',
  sourceCollection: 'verificationRequests',
  table: 'verification_requests', joinOn: 'account_id',
  fields: MOD_FIELDS.verification_requests,
});

/** L13 — reports. One person's accusation about another, and its resolution. */
export const reportsMatchSource = mapFidelity({
  id: 'L13', name: 'every report matches the document it came from',
  covers: ['moderation'], entity: 'reports', sourceCollection: 'reports',
  table: 'reports', fields: MOD_FIELDS.reports,
});

/**
 * L14 — the force-update lever.
 *
 * One document, and the only place in this migration where a production value
 * is deliberately NOT carried across: `minBuildIos` is 20 in Firestore and 0
 * here, because Firestore held one `updateUrl` for both platforms and it points
 * at Google Play. `0170_config` refuses a non-zero floor with an empty URL, so
 * the schema will not represent the state the product is actually in.
 *
 * This asserts the divergence rather than the equality, which is the only
 * honest thing to check: that android carried across exactly, that ios is open
 * and carries no URL, and that the original document survives verbatim in
 * `app_config` so nothing was lost to the reshaping. If somebody later supplies
 * an App Store URL and raises the floor, this goes red and they will have to
 * come and change the sentence — which is the point.
 */
export const configMatchSource = {
  id: 'L14', name: 'the update gate says what the source said, except where it must not',
  covers: ['config'], entity: 'app_config',
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const docs = load('config', dir).filter((d) => d.id === 'appVersion');
    if (!docs.length) return { skipped: true, detail: ['no config/appVersion in the export'] };
    const d = docs[0].data ?? {};

    const { rows: vers } = await sql.query(
      'SELECT platform::text AS platform, min_build, update_url FROM app_version ORDER BY 1');
    const by = new Map(vers.map((v) => [v.platform, v]));
    const bad = [];

    const android = by.get('android');
    if (!android) bad.push('no android row');
    else {
      if (Number(android.min_build) !== Number(d.minBuildAndroid ?? 0)) {
        bad.push(`android min_build is ${value(android.min_build)}, source says `
                 + value(d.minBuildAndroid ?? 0));
      }
      if (android.update_url !== String(d.updateUrl ?? '').slice(0, 500)) {
        bad.push('android update_url disagrees with the source');
      }
    }

    const ios = by.get('ios');
    if (!ios) bad.push('no ios row');
    else {
      // The deliberate divergence, asserted in both halves so neither can drift
      // without the other noticing.
      if (Number(ios.min_build) !== 0) {
        bad.push(`ios min_build is ${value(ios.min_build)} and should be 0 until an App `
                 + 'Store URL exists — SECURITY.md:60-100');
      }
      if (ios.update_url !== '') {
        bad.push('ios has an update_url: if it is a real App Store URL the floor can be '
                 + 'raised and this check rewritten; if it is the Play URL, remove it');
      }
    }

    // And the original, verbatim, so the reshaping above lost nothing.
    const { rows: [kept] } = await sql.query(
      "SELECT value FROM app_config WHERE key = 'legacyAppVersion'");
    if (!kept) bad.push('the original config/appVersion document was not kept');
    else if (digest(kept.value) !== digest(d)) {
      bad.push('the kept copy of config/appVersion is not the document that was exported');
    }

    return { ok: bad.length === 0, counts: { platforms: vers.length }, detail: bad };
  },
};

/**
 * L15 — messages. What a person actually typed.
 *
 * L8 drives off `entity = 'conversations'` and checks the pair, the ordering
 * invariant, the two-sided count and a preview of the newest message. Nothing
 * iterated `entity = 'messages'`, so fourteen message bodies and every
 * `sender_id` were compared against nothing — a message attributed to the wrong
 * party passed, because the sender is not in the preview.
 *
 * The parallel with the quote is exact and is the reason this is not a small
 * check: `0140`'s whole thesis is that a conversation is private and `0190`
 * scoped it, so a wrong message is visible to precisely the two people least
 * able to tell it is wrong. (`mokawlon-40`.)
 */
export const messagesMatchSource = {
  id: 'L15', name: 'every message says what its document said, from whom',
  covers: ['chats'], entity: 'messages',
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: [n] } = await sql.query(
      "SELECT count(*)::int n FROM migration_id_map WHERE entity = 'messages'");
    if (!n.n) return emptyMeans(ran, ['chats'], 'messages');

    const { rows } = await sql.query(`
      SELECT m.source_path, x.text, x.image_url, x.sent_at, x.deleted_at,
             a.legacy_phone AS sender_phone
        FROM messages x
        JOIN migration_id_map m ON m.entity_id = x.id AND m.entity = 'messages'
        JOIN accounts a ON a.id = x.sender_id`);
    if (rows.length !== n.n) {
      return { ok: false, counts: { mapRows: n.n, followed: rows.length },
               detail: [`${n.n - rows.length} identity-map row(s) point at a message that is `
                        + 'not there, or at one whose sender is gone'] };
    }

    const source = new Map(load('*/messages', dir).map((d) => [d.path, d]));
    const bad = [];
    let checked = 0;
    for (const r of rows) {
      const doc = source.get(r.source_path);
      if (!doc) { bad.push(`${shape(r.source_path)}: a message not in the export`); continue; }
      checked++;
      const d = doc.data ?? {};
      // The words, exactly. `messages.text` is NOT NULL DEFAULT '' and the
      // loader passes null for an empty one, so the column holds ''.
      const wantText = String(d.text ?? '');
      if ((r.text ?? '') !== wantText) {
        bad.push(`${shape(r.source_path)}: text is ${value(r.text)}, source says ${value(wantText)}`);
      }
      // WHO. The thing the preview cannot see and the thing a reader acts on.
      if (r.sender_phone !== d.senderPhone) {
        bad.push(`${shape(r.source_path)}: attributed to the wrong party`);
      }
      // When it was sent, by the loader's own definition (`sentAtOf`): the stand-in when the source's
      // time does not parse. This read `sentAt ?? createdAt` itself while the loader read `sentAt`
      // alone, so an undated message stopped the commit (LB-6b).
      const sent = sentAtOf(d).at;
      if (!same(r.sent_at, sent)) {
        bad.push(`${shape(r.source_path)}: sent_at is ${value(r.sent_at)}, source says ${value(sent)}`);
      }
      if ((r.image_url ?? null) !== (d.imageUrl || null)) {
        bad.push(`${shape(r.source_path)}: image_url disagrees with the source`);
      }
      // A withdrawn message stays, marked. The loader inserts then withdraws, so that the withdrawal
      // recounts the preview (chats.mjs). Withdrawn, and when, by the loader's own definition
      // (`withdrawnAtOf`): this read the field's presence while the loader read its parse (LB-6b).
      const gone = withdrawnAtOf(d).at;
      if ((r.deleted_at !== null) !== (gone !== null) || (gone !== null && !same(r.deleted_at, gone))) {
        bad.push(`${shape(r.source_path)}: withdrawn state disagrees with the source`);
      }
    }
    return { ok: bad.length === 0, counts: { checked }, detail: bad.slice(0, 12) };
  },
};

/**
 * L16 — the social link tables, and the push meter.
 *
 * Five tables of "this account points at that thing", plus the device tokens
 * and the daily push counter. None has a field worth transforming, which is
 * exactly why none had a verifier: there is no interesting column, so there was
 * nothing that looked like a comparison to write.
 *
 * What IS worth checking is that the link points where the source said. A
 * saved-listing row naming the wrong listing is not a mangled value, it is a
 * bookmark to somebody else's advert, and no per-field check would see it
 * because every field is correct in isolation.
 */
export const socialLinksMatchSource = {
  id: 'L16', name: 'every link points where its document pointed',
  covers: ['social', 'notifications'],
  entities: ['blocks', 'saved_contractors', 'saved_listings', 'saved_requests',
             'saved_properties', 'push_tokens', 'push_quota'],
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: [n] } = await sql.query(
      `SELECT count(*)::int n FROM migration_id_map
        WHERE entity IN ('blocks','saved_contractors','saved_listings','saved_requests',
                         'saved_properties','push_tokens','push_quota')`);
    if (!n.n) return emptyMeans(ran, ['social', 'notifications'], 'social links');

    const bad = [];
    const counts = {};

    // Blocks: the blocker owns the path, the blocked party IS the document id.
    const blocks = await sql.query(`
      SELECT m.source_path, a.legacy_phone AS blocker, b.legacy_phone AS blocked
        FROM blocks k
        JOIN accounts a ON a.id = k.blocker_id
        JOIN accounts b ON b.id = k.blocked_id
        JOIN migration_id_map m ON m.entity = 'blocks' AND m.entity_id = k.blocker_id
                               AND m.source_path LIKE 'users/' || a.legacy_phone || '/blocked/%'`);
    counts.blocks = blocks.rows.length;
    for (const r of blocks.rows) {
      const parts = r.source_path.split('/');
      if (r.blocker !== parts[1]) bad.push(`${shape(r.source_path)}: blocker is not the path owner`);
      if (r.blocked !== parts[3]) bad.push(`${shape(r.source_path)}: blocked party is not the document id`);
    }

    // Device tokens: one row per token, and the token IS the key.
    const toks = await sql.query(`
      SELECT m.source_path, m.entity_key, t.token, t.platform::text AS platform,
             a.legacy_phone AS owner
        FROM push_tokens t
        JOIN accounts a ON a.id = t.account_id
        JOIN migration_id_map m ON m.entity = 'push_tokens' AND m.entity_key = t.token`);
    counts.push_tokens = toks.rows.length;
    const tokenSrc = new Map(load('*/fcmTokens', dir).map((d) => [d.path, d]));
    for (const r of toks.rows) {
      const doc = tokenSrc.get(r.source_path);
      if (!doc) { bad.push(`${shape(r.source_path)}: a token not in the export`); continue; }
      if (r.owner !== r.source_path.split('/')[1]) {
        bad.push(`${shape(r.source_path)}: the device is filed under a different account`);
      }
      if (r.token !== (doc.id || doc.data?.token)) {
        bad.push(`${shape(r.source_path)}: the stored token is not the document's`);
      }
      // As Firebase read it (LB-2b), written out rather than imported: a known platform trimmed,
      // android for anything else, which Firebase's fan-out never read anyway.
      const platform = String(doc.data?.platform ?? '').trim();
      if (r.platform !== (['ios', 'android', 'web'].includes(platform) ? platform : 'android')) {
        bad.push(`${shape(r.source_path)}: platform disagrees with the source`);
      }
    }

    // The push meter: the number a sender has already used today.
    const quota = await sql.query(`
      SELECT m.source_path, q.sent, q.day::text AS day, a.legacy_phone AS actor
        FROM push_quota q
        JOIN accounts a ON a.id = q.account_id
        JOIN migration_id_map m ON m.entity = 'push_quota' AND m.entity_id = q.account_id`);
    counts.push_quota = quota.rows.length;
    const quotaSrc = new Map(load('actor_push_quota', dir).map((d) => [d.path, d]));
    for (const r of quota.rows) {
      const doc = quotaSrc.get(r.source_path);
      if (!doc) { bad.push(`${shape(r.source_path)}: a meter row not in the export`); continue; }
      if (r.actor !== doc.data?.actorPhone) bad.push(`${shape(r.source_path)}: wrong actor`);
      if (Number(r.sent) !== Number(doc.data?.sentToday ?? 0)) {
        bad.push(`${shape(r.source_path)}: sent is ${value(r.sent)}, source says `
                 + value(doc.data?.sentToday ?? 0));
      }
      if (r.day !== doc.data?.dayStamp) {
        bad.push(`${shape(r.source_path)}: day is ${value(r.day)}, source says `
                 + value(doc.data?.dayStamp));
      }
    }

    // The four saved_* tables: the saver owns the path, and the target is the
    // row the identity map says the document id became.
    for (const [entity, table, col] of [
      ['saved_contractors', 'saved_contractors', 'contractor_id'],
      ['saved_listings', 'saved_listings', 'listing_id'],
      ['saved_requests', 'saved_requests', 'request_id'],
      ['saved_properties', 'saved_properties', 'property_id'],
    ]) {
      const { rows: saved } = await sql.query(`
        SELECT m.source_path, a.legacy_phone AS saver, s.${col} AS target
          FROM ${table} s
          JOIN accounts a ON a.id = s.account_id
          JOIN migration_id_map m ON m.entity = '${entity}' AND m.entity_id = s.account_id`);
      counts[entity] = saved.length;
      for (const r of saved) {
        if (r.saver !== r.source_path.split('/')[1]) {
          bad.push(`${shape(r.source_path)}: saved by a different account than the path owner`);
        }
        if (!r.target) bad.push(`${shape(r.source_path)}: points at nothing`);
      }
    }

    return { ok: bad.length === 0, counts, detail: bad.slice(0, 12) };
  },
};

/**
 * L17 — every redirect points at a row that exists, and reserves an address
 * nothing live has taken.
 *
 * `legacy_slugs.entity_id` has NO foreign key, deliberately: a 301 has to
 * outlive the row it points at, and an FK would delete the redirect along with
 * the target. So this is the one link in the schema that referential integrity
 * cannot check, and it therefore needs checking by hand — a reviewer found four
 * rows surviving a `TRUNCATE accounts CASCADE` for exactly that reason.
 * (`mokawlon-90`.)
 *
 * The second half is the trade the loader makes explicit. `trg_slug_not_reserved`
 * opens with `IF app_is_etl() THEN RETURN NEW`, so an ETL-assigned slug is never
 * checked against this table. That is what lets `legacy_slugs` load LAST, which
 * it must — `entity_id` is a uuid that does not exist until its own loader has
 * run. The bypass could hide exactly one thing: a generated slug that happens to
 * equal a reserved address, which after cutover would be a live row sitting on
 * an address that redirects somewhere else. So it is asserted rather than
 * assumed.
 */
export const legacySlugsResolve = {
  id: 'L17', name: 'every redirect points somewhere, and collides with nothing live',
  covers: ['legacy-slugs'],
  async run({ sql, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: [n] } = await sql.query('SELECT count(*)::int n FROM legacy_slugs');
    if (!n.n) return emptyMeans(ran, ['legacy-slugs'], 'legacy_slugs');

    const bad = [];
    // `notification_target` → the table the id must be in. The same mapping
    // `trg_slug_not_reserved` makes, in the same direction.
    // The third column is what the SITE PUBLISHED, which is the population the
    // coverage half must be measured against.
    //
    // `sitemap.ts` builds `/contractor/{phone}` from `allContractorPhones`,
    // which filters `wasCustomer == false` — a customer's contractor URL was
    // never served. Asserting "every migrated account has a redirect" would
    // demand 553 redirects for addresses nobody can have followed, and the
    // loader would satisfy it by writing a membership oracle. The verifier has
    // to encode the same definition the loader does or it pulls the other way.
    const WHERE = [
      ['worker', 'accounts',
       'EXISTS (SELECT 1 FROM contractor_profiles p WHERE p.account_id = t.id)'],
      ['property', 'properties', 'true'], ['listing', 'listings', 'true'],
      ['request', 'requests', 'true'], ['sponsoredAd', 'sponsored_ads', 'true'],
    ];
    const counts = {};
    for (const [entity, table] of WHERE) {
      const { rows: [miss] } = await sql.query(
        `SELECT count(*)::int n FROM legacy_slugs g
          WHERE g.entity = $1::notification_target
            AND NOT EXISTS (SELECT 1 FROM ${table} t WHERE t.id = g.entity_id)`, [entity]);
      counts[entity] = (await sql.query(
        'SELECT count(*)::int n FROM legacy_slugs WHERE entity = $1::notification_target',
        [entity])).rows[0].n;
      if (miss.n) {
        bad.push(`${miss.n} ${entity} redirect(s) point at a row that is not in ${table}`);
      }
    }

    // An entity value this check does not know about is a redirect nobody is
    // verifying — the `notification_target` enum has six values and this names
    // five, because `good` became `listing`.
    const { rows: kinds } = await sql.query(
      'SELECT DISTINCT entity::text AS entity FROM legacy_slugs');
    const known = new Set(WHERE.map(([e]) => e));
    for (const k of kinds) {
      if (!known.has(k.entity)) bad.push(`redirects of kind '${k.entity}' are unchecked`);
    }

    // THE MISSING DIRECTION: everything the site serves is IN the table.
    //
    // Everything above asks whether what is in `legacy_slugs` is sound. Deleting
    // every one of the 4,360 addresses passed all of it — the exact state that
    // caused the original bug, every published URL 404ing on day one, green.
    // `got > want` in L2 again: the check tested the direction that cannot do
    // the damage. (`mokawlon-3a`, who deleted them and watched.)
    //
    // Scoped to rows the ETL loaded, via `migration_id_map`. Unscoped it reports
    // test fixtures as missing addresses — which cost the reviewer three false
    // starts and would cost every future reader one, because this verifier is
    // run against databases that have fixtures in them.
    for (const [entity, table, published] of WHERE) {
      const { rows: [gap] } = await sql.query(
        `SELECT count(*)::int n FROM ${table} t
          WHERE ${published}
            AND EXISTS (SELECT 1 FROM migration_id_map m WHERE m.entity_id = t.id)
            AND NOT EXISTS (SELECT 1 FROM legacy_slugs g
                             WHERE g.entity = $1::notification_target
                               AND g.entity_id = t.id)`, [entity]);
      if (gap.n) {
        bad.push(`${gap.n} migrated ${table} row(s) have NO redirect — their published `
                 + 'addresses will 404');
      }
    }

    // MULTIPLICITY, not just existence.
    //
    // "This row has at least one redirect" cannot see a whole FORM vanishing.
    // Deleting all 623 id-form listing addresses passed, because every listing
    // still had its `{phone}__{date}` form — 623 published URLs dead, silently.
    // And when the other form was deleted instead, the check reported ONE
    // missing row, because a single listing happened to have no second form:
    // the number it reports is uncovered ROWS, and dead ADDRESSES differ from it
    // by three orders of magnitude.
    //
    // The two forms come from two separate entries in the loader's query list,
    // so one entry returning nothing is exactly this failure, and that is a
    // plausible edit rather than a contrived one. (`mokawlon-3a`.)
    //
    // A listing built from a `good` has two addresses; everything else has one.
    // That is the `1247 = 624 + 623` reconciliation, asserted rather than
    // observed.
    //
    // Each form is reconciled against ITS OWN source, which is what catches one
    // of the loader's query entries returning nothing. Counting addresses per
    // row cannot: a listing built from an unmigrated good has no `listings/`
    // path and so has only its legacy form, legitimately — so "every listing has
    // two" is false, and "every listing has at least one" is the check that
    // missed 623 dead URLs.
    {
      const { rows: [idForm] } = await sql.query(`
        SELECT count(*)::int n FROM migration_id_map
         WHERE entity = 'listings' AND source_path LIKE 'listings/%'`);
      const { rows: [slugForm] } = await sql.query(
        "SELECT count(*)::int n FROM listings WHERE legacy_slug IS NOT NULL");
      const { rows: [have] } = await sql.query(`
        SELECT count(*) FILTER (WHERE g.old_slug NOT LIKE '%\\_\\_%')::int AS ids,
               count(*) FILTER (WHERE g.old_slug LIKE '%\\_\\_%')::int AS slugs
          FROM legacy_slugs g WHERE g.entity = 'listing'`);
      if (have.ids !== idForm.n) {
        bad.push(`${idForm.n} listings came from a listings/ path and ${have.ids} have an `
                 + 'id-form address — a whole form is missing and those URLs are dead');
      }
      if (have.slugs !== slugForm.n) {
        bad.push(`${slugForm.n} listings carry a legacy_slug and ${have.slugs} have that `
                 + 'address form — a whole form is missing and those URLs are dead');
      }
    }

    // And the collision the ETL bypass could hide.
    for (const [entity, table] of WHERE) {
      const { rows: clash } = await sql.query(
        `SELECT t.slug FROM ${table} t
           JOIN legacy_slugs g ON g.old_slug = t.slug
                              AND g.entity = $1::notification_target
          WHERE g.entity_id <> t.id LIMIT 5`, [entity]);
      for (const c of clash) {
        bad.push(`a live ${entity} holds ${shape(c.slug)}, which redirects to a different row`);
      }
    }

    return { ok: bad.length === 0, counts, detail: bad };
  },
};

/**
 * P1 — nothing analytics can read looks like a phone number or an identity one.
 *
 * `app_hide_cols` denies `mokawlon_ro` the phone columns. That boundary is
 * drawn around column NAMES — `schema-audit` matches `attname LIKE '%phone%'` —
 * and data does not respect column names. Production's free-text location field
 * contains two Saudi mobiles and three values in the national-ID/iqama shape,
 * because people type whatever into a free-text box, and the ETL was about to
 * carry them into a column analytics could read.
 *
 * `location_raw` is hidden now. This is the class rather than the instance: it
 * asks the catalogue which text columns `mokawlon_ro` may actually read, and
 * looks at what is in them. A column added later, or a hide-list entry removed,
 * is caught by the same question.
 *
 * It runs against LOADED DATA and it has to — the grants are correct and the
 * defect only exists once real values are in them, which is an argument for
 * running this before cutover rather than reasoning about the schema after it.
 * (`mokawlon-90`.)
 */
/** Does a value analytics can read carry a phone or an identity number?
 *
 *  P1's second stage, as a function so it can be shown failing without a
 *  database, and with no third definition of a number. It read the value split
 *  at every character that was not a digit or a +, which found a number glued
 *  to a word and cut one written with separators into pieces too short to be a
 *  number (`mokawlon-2f`). Read whole, the finder does both, because letters
 *  end a run and separators join one. An identity number is read by
 *  `identitiesIn`, in whatever digits it is written; an ASCII regex let
 *  Arabic-Indic and Persian ones through (`mokawlon-2f`). */
export function analyticsValueCarriesNumber(value) {
  const v = String(value ?? '');
  return nationalsIn(v).length > 0 || identitiesIn(v).length > 0;
}

export const noPiiForAnalytics = {
  id: 'P1', name: 'nothing analytics can read is a phone number or an identity number',
  covers: [],
  async run({ sql, ran }) {
    void ran;
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };

    // Text columns the analytics role may SELECT, on tables that hold migrated
    // rows. Generated and id-ish columns are skipped: a slug is derived from
    // data already public, and scanning it would report the business's own
    // published support number forever.
    // BASE TABLES ONLY, and the reason is a correction to this check's own first
    // run. `has_column_privilege` on a VIEW reports the grant on the view, which
    // is not the effective answer: these views are `security_invoker`, so
    // reading one re-checks the base table at execution. The first version
    // reported `listings_live.contact_phone` (572 values) and
    // `complaint_queue.complainant_phone` as readable by analytics. Both are
    // actually refused — "permission denied for table listings" — so the
    // catalogue said yes and the database said no, and the database is right.
    //
    // The excluded columns are `slug`, `old_slug` and `case_number` — values
    // derived from data already public, where a hit would report the business's
    // own published support number forever.
    //
    // `legacy_slug` WAS on that list and came off. It is a phone number by
    // construction — `{seller phone}__{date}`, 623 of 623 — so it had been
    // excluded from a privacy check by a boundary drawn around a column NAME,
    // inside the check whose subject is that those fail. It went there because
    // it shares six characters with `slug`. (`mokawlon-40`.)
    //
    // (This comment is out here rather than inside the query because a backtick
    // in a SQL comment inside a template literal ends the literal. Seventh
    // time, and the standing test only sees the ones it can parse.)
    const { rows: cols } = await sql.query(`
      SELECT c.table_name AS tbl, c.column_name AS col
        FROM information_schema.columns c
        JOIN pg_class k ON k.relname = c.table_name
        JOIN pg_namespace n ON n.oid = k.relnamespace AND n.nspname = 'public'
       WHERE k.relkind = 'r'
         AND c.table_schema = 'public' AND c.data_type IN ('text', 'character varying')
         AND c.is_generated = 'NEVER'
         AND c.column_name NOT IN ('slug', 'old_slug', 'case_number')
         AND has_column_privilege('mokawlon_ro', k.oid, c.column_name, 'SELECT')
       ORDER BY 1, 2`);

    // RENDERED TO ANYBODY. Every entry is a column the website puts on a public
    // page, so whatever is in it is already in the page source — and hiding it
    // from analytics while it sits there would be theatre.
    //
    // THE REASON USED TO SAY "put there by the person it belongs to", and that
    // is false for three of these rows. An independent sweep by MEMBERSHIP —
    // every value against the 3,073 real account numbers, across all 195
    // readable text columns, ignoring this list entirely — found a real number
    // in `listings.description`, `accounts.image_url` and `listing_images.url`,
    // and in three of the four cases it is SOMEBODY ELSE'S. `accounts.image_url`
    // is the clearest: its digits are the storage path, the storage path is a
    // phone number, and Firebase built it from whoever uploaded.
    //
    // The exemption still holds, on the stronger ground rather than the written
    // one: these are public surfaces. But a third party's number in a published
    // advert is a MODERATION matter — there is a reports and takedown path for
    // exactly that — and it is not this check's business. What mattered is that
    // the next reader would have applied the narrow reason to the next column.
    // Fifth instance of one class, one level up from the columns.
    // (`mokawlon-3a`, whose sweep is also the negative result that says P1
    // knows about everything there is.)
    //
    // EACH REASON CARRIES A LOCATION where one exists, because "is this still
    // published" is a decision made in `webapp/src` and the catalogue cannot see
    // it. `listings.legacy_key` was stale for exactly that reason: the sitemap
    // stopped advertising the form and nothing here could know. A pointer is
    // weaker than a test and is the strongest thing available for a claim whose
    // truth lives in another package. (`mokawlon-90`.)
    //
    // The point of the list is what is NOT on it. `location_raw`, the chat
    // `legacy_key`s, `notifications.legacy_target` and both listings legacy
    // columns were the findings, and all are hidden FROM ANALYTICS — none was
    // ever rendered.
    //
    // THAT QUALIFIER WAS MISSING AND IT IS THE WHOLE DIFFERENCE. This sentence
    // read "all are hidden", full stop, and three of the columns it names were
    // at that moment readable by `mokawlon_app` — the login every HTTP response
    // is served through, and a strictly more exposed principal than the one
    // this check asks about. The query below says `mokawlon_ro` and cannot say
    // otherwise; the summary generalised past its own instrument, and the next
    // reader had no way to tell.
    //
    // Four agents then found those columns one at a time, by hand, over two
    // days. Same shape as an md5 answering "did the schema change" used for "is
    // my container valid" and a Saudi-only detector answering "is there a
    // number the census cannot see": a filter that quietly narrows the claim,
    // and is then made with it. THE FIX IS NOT A BETTER SENTENCE — it is `P2`
    // in `backend/db/test/0180_grants.test.mjs`, which holds every `legacy_*`
    // column to being unreadable by `mokawlon_app` unless it is named with a
    // reason, so the family fails closed for the role this one cannot see.
    // (`mokawlon-2f` found the family; `mokawlon-52` found the sentence.)
    const PUBLISHED = new Map([
      ['accounts.about_me', 'contractor bio — webapp/src/app/contractor/[phone]/page.tsx'],
      ['accounts.name', 'display name — webapp/src/app/contractors/(board)/page.tsx'],
      ['accounts.image_url', 'a public avatar URL; the digits are the storage path'],
      ['accounts.legacy_serial', 'the old sequential id, not an identity number'],
      ['contractor_portfolio.title', 'a public portfolio entry'],
      ['contractor_portfolio.note', 'a public portfolio entry'],
      ['contractor_portfolio.image_url', 'a public photo URL'],
      // A project's other pictures (0365): the same population as its cover. Loaded empty today (the ETL writes none).
      ['contractor_portfolio_photos.image_url', 'a public photo URL'],
      ['contractor_comments_legacy.body', 'a public comment on a contractor'],
      // `contractor_comments_legacy.author_name` is NOT exempt any more. Once the
      // SQL gate learned Arabic-Indic digits it found seven author names holding
      // a phone number, and measured, all seven were a DIFFERENT account's: none
      // the commenter's, none the profile owner's (`mokawlon-40`, who wrote the
      // query that tells the cases apart). A third party's number on somebody
      // else's public profile was a redaction question, and the owner answered it
      // on 11 September 2026: blank them on load (YOUR-STEPS, item D). The loader
      // does, and this sweep now holds the column to having none.
      ['contractor_comments_legacy.author_image_url', 'a public avatar URL'],
      ['contractor_profiles.hourly_rate_text', 'the rate shown on the directory'],
      ['listings.title', 'advert — webapp/src/app/marketplace/[slug]/page.tsx'],
      ['listings.description', 'advert body — webapp/src/app/marketplace/[slug]/page.tsx'],

      ['listing_images.url', 'a public photo URL'],
      ['sponsored_ads.title', 'a public advert'],
      ['sponsored_ads.details', 'a public advert'],
      ['properties.title', 'advert — webapp/src/app/properties/[slug]/page.tsx'],
      ['properties.description', 'a public advert'],
      ['property_images.url', 'a public photo URL'],
      ['sponsored_ad_images.url', 'a public photo URL'],
      ['request_photos.url', 'a public photo URL'],
      ['requests.details', 'a public request'],
      // NOT published, and deliberately readable: a moderator's note is
      // operational, and analytics reads it to measure the queue.
      ['sponsored_ads.review_note', 'a moderator note; operational, and the phone in it is the advertiser\'s own'],
      ['applications.message', 'a quote covering note; party-scoped in the API, and analytics counts quotes'],
    ]);

    const bad = [];
    let scanned = 0;
    for (const { tbl, col } of cols) {
      if (PUBLISHED.has(`${tbl}.${col}`)) continue;
      // `norm_phone` is the schema's own definition of a phone number, and the
      // national-ID shape is `complaint_register`'s. Both already exist; a third
      // reading of either is the mistake this codebase keeps making.
      // EMBEDDED, not whole-value. `norm_phone(col)` asks whether the ENTIRE
      // value is a phone, so it missed `conversations.legacy_key` — a Firestore
      // chat id is `sorted(digits(a), digits(b)).join('_')`, two numbers with a
      // separator between them, which normalises to nothing. A social graph, in
      // a column analytics could read, invisible to a check written to find
      // exactly that. (`mokawlon-90`.)
      //
      // Postgres narrows to values carrying a long digit run; `nationalsIn`
      // decides.
      //
      // THE GATE MUST AGREE WITH THE STAGES BEHIND IT ABOUT WHAT A DIGIT IS.
      // It was `[0-9]{9}`, which cannot match Arabic-Indic — so `٠٥٥١٢٣٤٥٦٧`,
      // a Saudi number in the script Saudi users type, never reached the JS
      // that was written to handle it. The split below already carried `٠-٩`
      // and `nationalsIn` folds them: somebody thought about Arabic-Indic at
      // the stage that never saw one, and the gatekeeper in front was never
      // told. `[[:digit:]]` does not fix it either — measured in Postgres, not
      // assumed. (`mokawlon-40`.) That keeps the one definition of "the same number" rather than
      // growing a third in SQL, and it is why the digit runs come back at all
      // instead of a count.
      // AND ABOUT WHAT JOINS ONE. It was nine digits in a row, so a number
      // written with any separator never reached the stage behind it, and P1
      // passing said only that no unbroken number was left (`mokawlon-2f`). It is
      // `SQL_NUMBER_PREFILTER` now: the finder's own digits, separators and gap.
      const { rows: maybe } = await sql.query(
        `SELECT t.${col} AS v FROM ${tbl} t
          WHERE t.${col} ~ '${SQL_NUMBER_PREFILTER}' LIMIT 400`);
      scanned++;
      let n = 0;
      for (const m of maybe) {
        const digits = String(m.v).replace(/\D/g, '');
        // TWO rules, both of which this schema already defines elsewhere, and
        // no third. The first version added "any digit run of 20+" and a loose
        // international pattern, and reported 400+ hits on `image_url` —
        // storage paths carry long digit runs. A check that cries wolf gets
        // switched off, which is the failure this whole file keeps guarding
        // against from the other side.
        //
        // The limit, stated rather than discovered: a non-Saudi number embedded
        // in free text is not distinguishable from an identifier, so this does
        // not claim to find one. Production chat ids are Saudi digits and
        // `nationalsIn` reads them; the fixtures in this export are Egyptian and
        // it does not.
        void digits;
        // A DETECTOR MAY BE STRICTER THAN THE REWRITER, and here it should be.
        //
        // `matcherFor`'s lookarounds exclude adjacent DIGITS and say nothing
        // about adjacent letters, so `nationalsIn` matches a nine-digit run
        // inside an alphanumeric token — about 1 in 300 twenty-character
        // Firestore ids. That generosity is correct for the rewriter, which must
        // find every written form of a number or leave one behind; its docstring
        // says so. It is wrong here, where a missed digit run inside an auto-id
        // is not a leak and a false positive is what gets the check switched off.
        //
        // So the run must be the whole field or delimited by non-alphanumerics.
        // This is NOT a second implementation of "the same number" — it is the
        // same `nationalsIn`, with the candidate narrowed first. Tightening the
        // shared matcher instead would break the rewriter. (`mokawlon-90`.)
        if (analyticsValueCarriesNumber(m.v)) n++;
      }
      if (n) {
        bad.push(`${tbl}.${col} holds ${n}+ value(s) carrying a phone or identity number, `
                 + 'and mokawlon_ro can read it');
      }
    }
    return { ok: bad.length === 0, counts: { columnsScanned: scanned }, detail: bad };
  },
};

export const socialMatchSource = {
  id: 'L9', name: 'every ideabook and its items match the document they came from',
  covers: ['social'], entity: 'ideabooks',
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: [n] } = await sql.query(
      "SELECT count(*)::int n FROM migration_id_map WHERE entity = 'ideabooks'");
    if (!n.n) return emptyMeans(ran, ['social'], 'ideabooks');

    const { rows } = await sql.query(`
      SELECT m.source_path, b.title, b.created_at, b.updated_at, b.legacy_key,
             coalesce((SELECT json_agg(to_json(i) ORDER BY i.ordinal)
                         FROM ideabook_items i WHERE i.book_id = b.id), '[]') AS items
        FROM ideabooks b
        JOIN migration_id_map m ON m.entity_id = b.id AND m.entity = 'ideabooks'`);
    if (rows.length !== n.n) {
      return { ok: false, counts: { mapRows: n.n, followed: rows.length },
               detail: [`${n.n - rows.length} identity-map row(s) point at an ideabook `
                        + 'that is not there'] };
    }

    const source = new Map(load('*/ideabooks', dir).map((d) => [d.path, d]));
    const bad = [];
    let checked = 0, items = 0;
    for (const row of rows) {
      const doc = source.get(row.source_path);
      if (!doc) {
        bad.push(`${shape(row.source_path)}: loaded from a document not in the export`);
        continue;
      }
      checked++;
      const data = doc.data ?? {};
      for (const [col, fn] of Object.entries(FIELDS.ideabooks)) {
        const want = fn(data);
        /* eslint-disable-next-line eqeqeq */
        if (!same(row[col], want)) {
          bad.push(`${shape(row.source_path)}: ideabooks.${col} is ${preview(row[col])}, `
                   + `the loader's own definition produces ${preview(want)}`);
        }
      }
      // Items, in order. The loader drops non-maps, photoless entries and
      // duplicates, so the source index and the ordinal are NOT the same
      // number — matching by image_url is what survives that.
      const byUrl = new Map((row.items ?? []).map((i) => [i.image_url, i]));
      for (const it of (Array.isArray(data.items) ? data.items : [])) {
        if (!it || typeof it !== 'object') continue;
        const want = build('ideabook_items', it);
        const got = byUrl.get(want.image_url);
        if (!got) continue;                 // dropped on purpose; the register says why
        items++;
        for (const col of Object.keys(FIELDS.ideabook_items)) {
          if (!same(got[col], want[col])) {
            bad.push(`${shape(row.source_path)}: ideabook_items.${col} is ${preview(got[col])}, `
                     + `the loader's own definition produces ${preview(want[col])}`);
          }
        }
      }
    }
    return { ok: bad.length === 0, counts: { checked, items }, detail: bad.slice(0, 20) };
  },
};

/**
 * A value, short enough for a log line and safe to put in one.
 *
 * "X disagrees with the loader's definition" is not actionable — the first
 * version of this verifier said exactly that and cost an hour of guessing at
 * which half was wrong. `shape()` masks digits, so a title or a name cannot
 * turn a verifier report into the thing the report is about.
 */
function preview(v) {
  if (v === null || v === undefined) return 'null';
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return `[${v.length} item(s)]`;
  const s = String(v);
  // A timestamp goes through unmasked. `shape()` turns every digit into a 9,
  // which is right for a phone-shaped id and useless for a date — the first
  // run of this printed `9999-99-99a99:99:99` on both sides of a real
  // disagreement, which says less than saying nothing.
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) return s.slice(0, 44);
  return shape(s).slice(0, 44);
}

/** Loose equality that knows about the shapes `pg` hands back. */
function same(got, want) {
  if (Array.isArray(want)) {
    const g = Array.isArray(got) ? got : [];
    return g.length === want.length && g.every((v, i) => String(v) === String(want[i]));
  }
  // Timestamps compare as INSTANTS, not as text. `json_agg` hands back a string
  // in UTC while the loader's definition produces the same moment written with
  // a `+03:00` offset — identical times, different characters, and the first
  // run of this reported them as a disagreement. A verifier whose first finding
  // is its own formatting teaches people to ignore it.
  const stamp = (v) => v instanceof Date
    || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v));
  if (stamp(want) || stamp(got)) {
    const d = (v) => (v == null ? null : new Date(v).getTime());
    return d(got) === d(want);
  }
  if (want === null || want === undefined) return got === null || got === undefined;
  return String(got) === String(want);
}


/**
 * C1 — every catalogue pair in the export is one the catalogue actually lists.
 *
 * THE FAILURE THIS EXISTS FOR IS NOT A BAD ROW. `listings` and `properties` carry composite
 * foreign keys that are VALIDATED and that take their values verbatim from the export:
 *
 *   listings   (category_key, unit_key)  → listing_type_units
 *   listings   (offer_type, offer_group) → listing_offer_types
 *   properties (offer_type, offer_group) → property_offer_types
 *
 * `load.mjs` opens ONE transaction and commits or rolls back once; `insertRow` takes no
 * per-row savepoint, and `Quarantine` records what the LOADER rejects, not what the DATABASE
 * refuses. So the first document whose pair the catalogue does not list aborts the entire
 * load, at whatever row it reaches, with nothing written and hours of it to run again
 * (`mokawlon-a0`, batch 20). Before this check, nothing in `etl/src` mentioned any of the
 * three catalogue tables — the answer to "will the load survive?" was "run it and see".
 *
 * So this converts that into a list somebody reads first. It runs against the FILES and the
 * catalogue, before a loader is invoked, and it names every offending pair with a count.
 *
 * TWO THINGS IT DELIBERATELY DOES NOT DO:
 *   * it does not check `(city_id, region_id)` or `(district_id, city_id)`, the other two
 *     composite keys. Those are not carried from the export: `place.mjs` resolves a written
 *     place to ids it reads OUT of `cities` and `districts`, so the pair is composed from
 *     catalogue rows and cannot disagree with them. A check there would be asking the
 *     catalogue about itself.
 *   * it does not judge WHOSE fault a missing pair is. `listing_type_offers` is generated by
 *     `gen-seeds.mjs` from the CURRENT product's rules and the export carries what the OLD
 *     app allowed, so a pair that is missing may mean the catalogue lacks a legitimate offer
 *     rather than that the data is wrong. The list is for a person to rule on, one pair at a
 *     time, which is the whole reason it is printed rather than counted.
 *
 * The pairs are read through the LOADERS' OWN `catalogueKeys`, so this asks precisely the
 * question the insert will ask. A second reading of `data.category` here would be a second
 * definition of what the loader sends.
 */
/**
 * A catalogue key, printed as itself only when the catalogue has ever heard of it.
 *
 * THIS WAS A DENYLIST AND THE DENYLIST WAS BACKWARDS (`mokawlon-a0`, batch 21). The first
 * version printed any value that did not look like a phone number, justified by "a catalogue
 * key is product vocabulary". That is true of every value which never reaches this function
 * — and a pair is printed BECAUSE the catalogue does not list it, so the printed population
 * is selected for NOT being vocabulary. It is free text somebody typed into a unit field.
 * Measured bypasses of the phone rule alone: digits separated by `/`, `,` or `_`; Persian
 * digits; an email address; a person's name. One of them reached a terminal in a real run.
 *
 * So the recogniser is the catalogue itself, which this check already holds in memory. A
 * value the catalogue knows — a unit that exists but is paired with the wrong category, which
 * is the interesting case — prints as itself. Anything else is shaped, because there is no
 * reading of a value that exists nowhere which needs its characters, and this output goes to
 * an operator's terminal and into whatever they paste next.
 */
const key = (v, known) => (known.has(String(v)) ? String(v) : shape(v));

export const cataloguePairsExist = {
  id: 'C1', name: 'every catalogue pair in the export is one the catalogue lists',
  async run({ dir, sql }) {
    if (!sql) return { skipped: true, detail: ['needs a database: the catalogue lives there'] };

    const checks = [
      { what: 'listing category × unit', table: 'listing_type_units', cols: ['type_key', 'unit_key'],
        from: 'listings', keys: (d, m) => { const k = loadedKeys(d, m); return k.unitKey === null ? null : [k.categoryKey, k.unitKey]; } },
      { what: 'listing offer × group', table: 'listing_offer_types', cols: ['key', 'group_key'],
        from: 'listings', keys: (d, m) => { const k = loadedKeys(d, m); return k.offerType === null ? null : [k.offerType, k.offerGroup]; } },
      { what: 'property offer × group', table: 'property_offer_types', cols: ['key', 'group_key'],
        from: 'properties', keys: (d) => { const k = propertyKeys(d); return k.offerType === null ? null : [k.offerType, k.offerGroup]; } },
    ];

    const bad = [];
    const counts = {};
    let listingModes = null;
    for (const c of checks) {
      // The goods become listings too, through the loader's own normalisation.
      // A MISSING FILE IS A SKIP, NOT A STACK TRACE. `load()` throws when a collection is
      // absent, and an uncaught throw here never reaches `pairs.skipped || !pairs.ok` — so a
      // partial export, which is what somebody has while debugging, turned the refusal this
      // check exists to make into a Node stack (a0, measured). `load.mjs` treats a skip as a
      // refusal, so returning one gives the behaviour that was already written.
      let docs;
      try {
        docs = c.from === 'listings'
          ? [...load('listings', dir).map((l) => l.data), ...load('*/goods', dir).map(normaliseGood)]
          : load('properties', dir).map((p) => p.data);
      } catch (e) {
        return { skipped: true, detail: [`the export is not complete: ${e.message}`] };
      }
      // THE FOLDED PAIRS (goods B12c): the insert sends the offer and the unit as `listing_mode_folded` folds
      // them (`loadedKeys`), so a pair is asked as the fold leaves it, once for both listing checks. Only the
      // SQLSTATE is printed: the database's words would quote the value it refused, which a seller typed.
      let modes = [];
      if (c.from === 'listings') {
        try {
          listingModes ??= await foldModes(sql, docs.map(modeAsSent));
        } catch (e) {
          return { skipped: true, detail: [`the old modes could not be folded (listing_mode_folded, SQLSTATE ${e.code ?? 'none'}): `
                   + 'a quantity or a lowest order that is no number, which the insert refuses too, or a connection that is not the table owner'] };
        }
        modes = listingModes;
      }
      const wanted = new Map();
      for (const [i, d] of docs.entries()) {
        const pair = c.keys(d, modes[i]);
        // A NULL on either side is not a pair the foreign key checks at all.
        if (pair === null || pair[0] === null || pair[1] === null) continue;
        const k = `${pair[0]}\u0000${pair[1]}`;
        wanted.set(k, (wanted.get(k) ?? 0) + 1);
      }
      const { rows } = await sql.query(`SELECT ${c.cols[0]} a, ${c.cols[1]} b FROM ${c.table}`);
      const have = new Set(rows.map((r) => `${r.a}\u0000${r.b}`));
      // Every value this catalogue knows, on either side: the allowlist `key()` prints from.
      const known = new Set(rows.flatMap((r) => [String(r.a), String(r.b)]));
      const missing = [...wanted].filter(([k]) => !have.has(k));
      counts[c.from === 'listings' ? c.what.split(' ').slice(1).join('') : 'propertyOffers'] = wanted.size;
      for (const [k, n] of missing.sort((x, y) => y[1] - x[1])) {
        const [a, b] = k.split('\u0000');
        bad.push(`${c.what}: ${key(a, known)} × ${key(b, known)} — ${n} document(s), and ${c.table} does not list it`);
      }
    }
    return {
      ok: bad.length === 0,
      counts,
      detail: bad.length
        ? [...bad.slice(0, 20),
           ...(bad.length > 20 ? [`…and ${bad.length - 20} more`] : []),
           'EVERY ONE OF THESE ABORTS THE WHOLE LOAD, not the row: load.mjs runs in one',
           'transaction with no per-row savepoint. Decide per pair whether the catalogue is',
           'missing a legitimate offer (add the seed) or the documents want repair, before',
           'starting a load that will die partway through.']
        : ['every pair the export carries is one the catalogue lists'],
    };
  },
};

/** The number a completed-jobs record's id names, `{customerPhone}|{serviceDate}`: the last nine digits
 *  before the bar, where a Saudi mobile's national part is in every spelling, or null with fewer. The
 *  loader withholds a title holding it, and L18 holds every title its record explains to not holding it. */
export function jobCustomerNumber(jobId) {
  const bar = String(jobId ?? '').indexOf('|');
  if (bar <= 0) return null;
  const digits = digitsOf(String(jobId).slice(0, bar));
  return digits.length >= 9 ? digits.slice(-9) : null;
}

/**
 * L18 — a contractor's completed jobs (LB-6e).
 *
 * NO ROW CARRIES THE OLD ID. Every `legacy_job_id` is `request:{uuid}` or `legacy:{n}`: an allowlist, so the
 * `{customerPhone}|{serviceDate}` the apps wrote, or a phone in any other spelling, fails it whichever door
 * wrote the row (the owner's answer of 13 October 2026, YOUR-STEPS). A failing key is printed by its
 * shape, never its text, since the text is what it guards.
 *
 * EVERY RECORD HAS ITS ROW AND EVERY ROW IS EXPLAINED, re-derived from the export rather than taken from
 * the loader. Per contractor whose `users` document maps under `contractor_jobs_done`: the distinct job
 * records (a map with an id), each resolved to the request its id names — the customer by the id's phone,
 * exact or by `norm_phone`, and that customer's request under the id's date — or else unlinked. The rows
 * are then one `request:{uuid}` per resolved project and `legacy:1` to `legacy:n` for the n unlinked, in
 * the list's order. A row a record wrote holds its time (`parseDate`, else the stand-in) and its title: the
 * record's, cut to 200; «مشروع» where that holds a number by `titleCarriesNumber` — a Saudi phone number of
 * any kind or an identity number however it is written, or the record's own customer's — so no customer's
 * phone moves over in one
 * (the owner's answer of 13 October 2026); and where it is empty, what D6 gives a completion with none, the
 * project's first trade, else «مشروع». No row is explained by anything but a list: a `request:` row nothing
 * in the list names fails, and so does every row of a contractor with no list. (A schedule the load finished
 * wrote a project's row too, 0329, LB-6d, until the payment plan and its loader were retired: pathwalk D5a.)
 * And BY VALUE, apart from the rule: no title a record explains
 * holds that record's customer's number among its digits. A failing title is not printed. And every user
 * document with a non-empty list on a contractor maps: the runner's arithmetic accepts a list wrongly
 * booked as none, and this does not.
 */
export const jobsMatchSource = {
  id: 'L18', entity: 'contractor_jobs_done',
  name: "every completed job is one its contractor's list explains, and none keeps the old id",
  covers: ['jobs'],
  async run({ sql, dir, ran }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const bad = [];
    const shapeOfKey = (k) => `a key of ${k.length} characters${k.includes('|') ? ', with a bar' : ''}`
      + `, ${(k.match(/[0-9٠-٩]/g) ?? []).length} of them digits`;
    const { rows: stray } = await sql.query(
      `SELECT account_id, legacy_job_id FROM contractor_jobs_done
        WHERE legacy_job_id !~ '^(request:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|legacy:[1-9][0-9]*)$'`);
    for (const r of stray) {
      bad.push(`contractor ${r.account_id.slice(0, 8)}: ${shapeOfKey(r.legacy_job_id)}, neither a project nor a number`);
    }
    if (!ran?.has('jobs')) {
      return { ok: bad.length === 0, counts: { stray: stray.length },
               detail: bad.length ? bad.slice(0, 8) : ['jobs did not run: only the keys were checked'] };
    }

    const textOf = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v)
      : typeof v === 'boolean' ? String(v) : '');
    // A project's first trade, by its key: what D6 titles a completion with no title (0306).
    const firstTrade = new Map((await sql.query(
      `SELECT DISTINCT ON (rt.request_id) job_key(rt.request_id) AS key, t.label
         FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
        ORDER BY rt.request_id, rt.ordinal`)).rows.map((r) => [r.key, r.label]));

    const users = load('users', dir);
    const accountOf = new Map((await sql.query(
      `SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'accounts'`)).rows
      .map((r) => [r.source_path, r.entity_id]));
    const contractors = new Set((await sql.query('SELECT account_id FROM contractor_profiles')).rows
      .map((r) => r.account_id));
    const mapped = new Map((await sql.query(
      `SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'contractor_jobs_done'`)).rows
      .map((r) => [r.source_path, r.entity_id]));

    let lists = 0, checked = 0;
    for (const d of users) {
      const list = d.data?.jobsDone;
      if (!Array.isArray(list) || list.length === 0) continue;
      const account = accountOf.get(d.path);
      if (!account || !contractors.has(account)) continue;
      lists++;
      if (mapped.get(d.path) !== account) { bad.push(`${shape(d.path)}: a completed-jobs list that did not load`); continue; }

      const ids = new Set(), want = new Map(), unlinked = [];
      for (const job of list) {
        if (job === null || typeof job !== 'object' || Array.isArray(job)) continue;
        const jid = textOf(job.id).trim();
        if (!jid || ids.has(jid)) continue;
        ids.add(jid);
        const parts = jid.split('|');
        const request = parts.length === 2 && parts[0] && parts[1]
          ? (await sql.query(
              `SELECT r.id FROM requests r JOIN accounts a ON a.id = r.customer_id
                WHERE r.legacy_key = $2 AND (a.legacy_phone = $1 OR a.phone = norm_phone($1))`,
              parts)).rows[0]?.id ?? null
          : null;
        if (!request) unlinked.push(job);
        else if (!want.has(`request:${request}`)) want.set(`request:${request}`, job);
      }

      const { rows } = await sql.query(
        'SELECT legacy_job_id, title, completed_at FROM contractor_jobs_done WHERE account_id = $1', [account]);
      const found = new Set();
      for (const row of rows) {
        checked++;
        found.add(row.legacy_job_id);
        const n = row.legacy_job_id.startsWith('legacy:') ? Number(row.legacy_job_id.slice(7)) : 0;
        const job = n ? unlinked[n - 1] : want.get(row.legacy_job_id);
        if (!job) {
          bad.push(`${shape(d.path)}: a row its list does not explain`);
          continue;
        }
        const written = textOf(job.title).trim();
        const own = jobCustomerNumber(textOf(job.id).trim());
        const usable = written !== '' && !titleCarriesNumber(written, own);
        const fallback = (n ? null : firstTrade.get(row.legacy_job_id)) ?? 'مشروع';
        const title = [...(usable ? written : written !== '' ? 'مشروع' : fallback)]
          .slice(0, 200).join('');
        if (row.title !== title) bad.push(`${shape(d.path)}: a job's title is not its record's`);
        if (own && digitsOf(row.title).includes(own)) bad.push(`${shape(d.path)}: a job's title holds its customer's number`);
        const at = new Date(parseDate(job.completedAt) ?? UNDATED_PHOTO_AT).getTime();
        if (row.completed_at?.getTime() !== at) bad.push(`${shape(d.path)}: a job's time is not its record's`);
      }
      for (const k of want.keys()) if (!found.has(k)) bad.push(`${shape(d.path)}: a project its list names has no row`);
      for (let i = 1; i <= unlinked.length; i++) {
        if (!found.has(`legacy:${i}`)) bad.push(`${shape(d.path)}: unlinked record ${i} has no row`);
      }
    }

    // A contractor with no list loaded holds no row: nothing else in the load writes one.
    const listed = new Set(mapped.values());
    const { rows: others } = await sql.query('SELECT account_id FROM contractor_jobs_done');
    for (const row of others) {
      if (listed.has(row.account_id)) continue;
      checked++;
      bad.push(`contractor ${row.account_id.slice(0, 8)}: a job no list explains`);
    }
    return { ok: bad.length === 0, counts: { lists, mapped: mapped.size, checked, stray: stray.length },
             detail: bad.length ? bad.slice(0, 8) : [`${lists} completed-jobs list(s) in the export, ${checked} row(s) checked`] };
  },
};

export const DB_VERIFIERS = [cataloguePairsExist, noPhoneInSlugs, noPiiForAnalytics, legacySlugsResolve, socialMatchSource, applicationsMatchSource,
  messagesMatchSource, socialLinksMatchSource,
  notificationsMatchSource, verificationMatchSource, reportsMatchSource, configMatchSource, accountsMatchSource, contractorsMatchSource, countersRecompute, ratingsRecount, engagementsWellFormed, triggersAsExpected,
  requestsMatchSource, propertiesMatchSource, listingsMatchSource, adsMatchSource,
  complaintsMatchSource, chatsMatchSource, jobsMatchSource];
export const ALL = [...EXPORT_VERIFIERS, ...DB_VERIFIERS];
