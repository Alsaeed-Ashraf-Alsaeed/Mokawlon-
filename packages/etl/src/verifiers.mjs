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
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { complaintDigest, digest, shape } from './canonical.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const EXPORT_DIR = process.env.EXPORT_DIR || join(HERE, '../out/export');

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
 * listing, went red on 623 of 624, and was wrong: `tools/migrate_goods.mjs`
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
  async run({ sql }) {
    // NOT `{ ok: true }`. A gate that reports green having checked nothing is
    // the exact shape `.github/workflows/ci.yml` was corrected for, and it is
    // worse here: `verify.mjs` exists to be read by an exit code rather than by
    // a person, so the printed word "skipped" is invisible to its only reader.
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const bad = [];
    for (const t of ['accounts', 'requests', 'properties', 'listings']) {
      const { rows } = await sql.query(
        `SELECT slug FROM ${t} WHERE slug ~ '[0-9]{7,}' OR slug LIKE '%966%' LIMIT 5`);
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
 */
export const accountsMatchSource = {
  id: 'L1', name: 'every loaded account matches the document it came from',
  async run({ sql, dir }) {
    if (!sql) return { skipped: true, detail: ['no database: this check did not run'] };
    const { rows: mapped } = await sql.query(
      `SELECT m.source_path, a.id, a.phone, a.legacy_phone, a.name, a.city_id,
              a.location_raw, a.signed_up_as::text AS signed_up_as, a.slug
         FROM migration_id_map m JOIN accounts a ON a.id = m.entity_id
        WHERE m.entity = 'accounts'`);
    if (!mapped.length) return { skipped: true, detail: ['no accounts loaded yet'] };

    const source = new Map(load('users', dir).map((d) => [d.path, d]));
    const bad = [];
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

      // The city contract, stated by the flags: every account is resolved,
      // sentinel, or unmapped, and a resolved one folds back to its source.
      const place = (d.location ?? '').trim();
      if (row.city_id !== null) {
        resolved++;
        const { rows: [ok] } = await sql.query(
          `SELECT EXISTS (
             SELECT 1 FROM cities c WHERE c.id = $1
              AND (c.name_ar = $2 OR c.name_folded = ar_fold($2)
                   OR EXISTS (SELECT 1 FROM place_aliases a
                               WHERE a.city_id = c.id AND a.alias_folded = ar_fold($2)))) AS v`,
          [row.city_id, place]);
        if (!ok.v) bad.push(`${shape(doc.path)}: city_id does not resolve from its own location string`);
      } else if (place === '' || place === 'الكل') sentinel++;
      else unmapped++;
    }

    return { ok: bad.length === 0,
             counts: { checked, resolved, sentinel, unmapped },
             detail: bad.slice(0, 8) };
  },
};

export const EXPORT_VERIFIERS = [sourceParity, exportComplete, exportIntact, complaintsRecompute, goodsAccountedFor];
export const DB_VERIFIERS = [noPhoneInSlugs, accountsMatchSource];
export const ALL = [...EXPORT_VERIFIERS, ...DB_VERIFIERS];
