// منصة مقاولون — production Firestore to JSONL on this disk.
//
// READ ONLY, and the input to everything else in this package. Once this has
// run, no loader and no verifier touches Firestore again: they read these
// files. That is deliberate — an ETL that re-reads the source is an ETL whose
// two runs can disagree, and the whole point of a manifest is to be able to
// say that the thing loaded is the thing exported.
//
//   node src/export.mjs
//
// Writes out/export/<collection>.jsonl (one document per line, readable by its
// owner only) and out/export/manifest.json (counts and a hash per collection). Re-running
// overwrites, and produces byte-identical files if Firestore has not changed —
// which is itself the cheapest test that this is deterministic.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { plain, canonical, digest } from './canonical.mjs';
import { privateDir, privateStream } from './private-files.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '../out/export');
const KEY = process.env.SERVICE_ACCOUNT || join(HERE, '../../../webapp/service-account.json');
initializeApp({ credential: cert(JSON.parse(readFileSync(KEY, 'utf8'))) });
const db = getFirestore();

/**
 * Collections this export refuses to read at all.
 *
 * Not a filter on what gets committed — a refusal to put the bytes on a disk.
 * The export directory exists on every machine that runs the ETL, including
 * the db box at cutover, and `.gitignore` only prevents one specific accident.
 *
 * `serverConfig` is the one that matters: `SECURITY.md:202` names
 * `serverConfig/moderatorTotp` as a thing that is not in this repository, and
 * it holds the moderator TOTP secrets keyed by phone number. A plaintext copy
 * at a predictable path is the whole of the second factor that `SECURITY.md`
 * §2 spends sixty lines protecting with a deploy order. It also has no
 * destination: `0170_config` deliberately gives it no table, because a secret
 * in a table is a secret in every backup and every replica of that table.
 *
 * The rest are live rate-limiter state and five-minute code hashes. They have
 * tables but are not in the load order, because carrying "this IP sent three
 * today" across a cutover copies something that resets by itself within a day.
 *
 * (Found on disk by `mokawlon-40` after the first export had already written
 * it — the export was built by asking which collections exist, not which ones
 * should be read.)
 */
const NEVER_EXPORT = new Map([
  ['serverConfig', 'moderator TOTP secrets and the OTP pepper — SECURITY.md §4, and no table by design'],
  ['otp_requests', 'code hashes with a five-minute TTL; not in the load order'],
  ['otp_ip_limits', 'live rate-limiter state; resets by itself'],
  ['otp_verify_ip_limits', 'live rate-limiter state; resets by itself'],
  ['complaint_ip_limits', 'live rate-limiter state; resets by itself'],
  ['complaint_track_ip_limits', 'live rate-limiter state; resets by itself'],
]);

const SUBCOLLECTIONS = [
  'applications', 'askedServices', 'blocked', 'fcmTokens', 'goods', 'hires',
  'ideabooks', 'messages', 'notifications', 'plan', 'private', 'reviews',
  'saved', 'savedGoods', 'savedProperties', 'savedRequests',
];

// Owner-only, the directory and every file in it (legal issue 31b, private-files.mjs); erased after the load is verified
// (`npm run export:erase`).
privateDir(OUT);
const manifest = { startedAt: new Date().toISOString(), collections: {} };

async function dump(ref, name) {
  const file = join(OUT, `${name.replace(/[*/]/g, '_')}.jsonl`);
  const out = privateStream(file);
  const digests = [];
  let count = 0, last = null;
  for (;;) {
    let q = ref.orderBy('__name__').limit(400);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    if (snap.empty) break;
    for (const d of snap.docs) {
      // `path` is the identity map's key: `users/+9665.../askedServices/2026-…`
      // is what `migration_id_map.source_path` holds, and it is the only thing
      // that can answer "where did this row come from" a year later.
      const doc = { path: d.ref.path, id: d.id, data: plain(d.data()) };
      const h = digest(doc);
      digests.push(h);
      out.write(canonical({ ...doc, digest: h }) + '\n');
      count++;
    }
    last = snap.docs[snap.docs.length - 1];
    if (snap.size < 400) break;
  }
  await new Promise((r) => out.end(r));

  // An INDEPENDENT count, from an aggregate query rather than from the walk
  // that produced the file. Without it nothing in this package can detect
  // under-collection: the manifest count and the line count both come from the
  // same iteration, so a document the walk never visited leaves both short and
  // both agreeing. `exportComplete` is green, `exportIntact` is green — the
  // digests were computed from the same in-memory objects — and the first
  // evidence is a customer who cannot sign in after cutover.
  //
  // The trigger is ordinary. This is a live product: somebody signs up while
  // the export runs, keyset pagination on `__name__` has already passed their
  // id, and they are simply never seen. Ids here are phone numbers and
  // timestamps, so "sorts before the cursor" is an everyday event rather than
  // an exotic one. (`mokawlon-40`.)
  //
  // Billed at roughly one read per thousand index entries, so it costs
  // essentially nothing at this size.
  let serverCount = null;
  try { serverCount = (await ref.count().get()).data().count; }
  catch (e) { serverCount = `unavailable: ${e.message}`; }

  // Sorted before hashing, so the collection hash does not depend on the order
  // Firestore happened to page in — which is stable today and is not a promise.
  const collectionHash = createHash('sha256')
    .update(digests.sort().join('\n'), 'utf8').digest('hex');
  manifest.collections[name] = { count, serverCount, file: file.replace(OUT + '/', ''), sha256: collectionHash };
  const drift = serverCount === count ? '' : `  << server says ${serverCount}`;
  process.stderr.write(`  ${name.padEnd(28)} ${String(count).padStart(6)}  ${collectionHash.slice(0, 12)}${drift}\n`);
  return count;
}

process.stderr.write('exporting (read-only)\n');
let total = 0;
manifest.skipped = {};
for (const c of await db.listCollections()) {
  if (NEVER_EXPORT.has(c.id)) {
    // Recorded in the manifest rather than silently absent, so a later count
    // that does not add up has somewhere to look. A collection missing with no
    // explanation is indistinguishable from a collection missed.
    manifest.skipped[c.id] = NEVER_EXPORT.get(c.id);
    process.stderr.write(`  ${c.id.padEnd(28)} SKIPPED — ${NEVER_EXPORT.get(c.id)}\n`);
    continue;
  }
  total += await dump(c, c.id);
}
process.stderr.write('\ncollection groups\n');
for (const sub of SUBCOLLECTIONS) total += await dump(db.collectionGroup(sub), `*/${sub}`);

manifest.finishedAt = new Date().toISOString();
manifest.totalDocuments = total;
// Collection groups are also reachable through their parents, so this total
// double-counts by design. Said out loud, because a number that does not match
// a naive sum is otherwise read as a bug.
manifest.note = 'totalDocuments counts collection-group documents twice: once under */name.';
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
process.stderr.write(`\n${total} documents, manifest written to ${join(OUT, 'manifest.json')}\n`);
