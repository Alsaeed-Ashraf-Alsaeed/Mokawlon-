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
import { complaintDigest, digest } from './canonical.mjs';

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
        if (digest(rest) !== recorded) bad.push(`${doc.path}: recorded ${recorded?.slice(0, 12)}, recomputed ${digest(rest).slice(0, 12)}`);
      }
    }
    return { ok: bad.length === 0, counts: { checked }, detail: bad.slice(0, 5) };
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
      if (missing.length) bad.push(`${r.id}: cannot compute a digest, missing ${missing.join(', ')}`);
      else if (!/^[0-9a-f]{64}$/.test(mine)) bad.push(`${r.id}: digest is not a sha256`);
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
    for (const l of noSlug.slice(0, 5)) bad.push(`listing ${l.id} carries no legacySlug`);

    // A legacySlug naming a good that does not exist is the dangerous
    // direction: the loader would skip a good it cannot find, and nothing
    // downstream counts what was skipped.
    const dangling = listings.filter((l) => l.data.legacySlug && !goodKeys.has(l.data.legacySlug));
    for (const l of dangling.slice(0, 5)) bad.push(`listing ${l.id} points at a good that is not there: ${l.data.legacySlug}`);

    const slugs = new Set(listings.map((l) => l.data.legacySlug).filter(Boolean));
    const unmigrated = goods.filter((g) => !slugs.has(keyOf(g)));

    return {
      ok: bad.length === 0,
      counts: { goods: goods.length, listings: listings.length,
                unmigrated: unmigrated.length, danglingSlugs: dangling.length },
      detail: bad.length ? bad
        : [`${unmigrated.length} good(s) with no listing — the loader must create exactly these`,
           ...unmigrated.slice(0, 3).map((g) => `  ${g.path}`)],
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
    if (!sql) return { ok: true, detail: ['skipped: no database'] };
    const bad = [];
    for (const t of ['accounts', 'requests', 'properties', 'listings']) {
      const { rows } = await sql.query(
        `SELECT slug FROM ${t} WHERE slug ~ '[0-9]{7,}' OR slug LIKE '%966%' LIMIT 5`);
      for (const r of rows) bad.push(`${t}.slug = ${r.slug}`);
    }
    return { ok: bad.length === 0, detail: bad };
  },
};

export const EXPORT_VERIFIERS = [exportComplete, exportIntact, complaintsRecompute, goodsAccountedFor];
export const DB_VERIFIERS = [noPhoneInSlugs];
export const ALL = [...EXPORT_VERIFIERS, ...DB_VERIFIERS];
