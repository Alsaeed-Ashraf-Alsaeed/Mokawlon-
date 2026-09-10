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
// Writes out/export/<collection>.jsonl (one document per line) and
// out/export/manifest.json (counts and a hash per collection). Re-running
// overwrites, and produces byte-identical files if Firestore has not changed —
// which is itself the cheapest test that this is deterministic.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync, writeFileSync, mkdirSync, createWriteStream } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { plain, canonical, digest } from './canonical.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '../out/export');
const KEY = process.env.SERVICE_ACCOUNT || join(HERE, '../../../webapp/service-account.json');
initializeApp({ credential: cert(JSON.parse(readFileSync(KEY, 'utf8'))) });
const db = getFirestore();

const SUBCOLLECTIONS = [
  'applications', 'askedServices', 'blocked', 'fcmTokens', 'goods', 'hires',
  'ideabooks', 'messages', 'notifications', 'plan', 'private', 'reviews',
  'saved', 'savedGoods', 'savedProperties', 'savedRequests',
];

mkdirSync(OUT, { recursive: true });
const manifest = { startedAt: new Date().toISOString(), collections: {} };

async function dump(ref, name) {
  const file = join(OUT, `${name.replace(/[*/]/g, '_')}.jsonl`);
  const out = createWriteStream(file);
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
  // Sorted before hashing, so the collection hash does not depend on the order
  // Firestore happened to page in — which is stable today and is not a promise.
  const collectionHash = createHash('sha256')
    .update(digests.sort().join('\n'), 'utf8').digest('hex');
  manifest.collections[name] = { count, file: file.replace(OUT + '/', ''), sha256: collectionHash };
  process.stderr.write(`  ${name.padEnd(28)} ${String(count).padStart(6)}  ${collectionHash.slice(0, 12)}\n`);
  return count;
}

process.stderr.write('exporting (read-only)\n');
let total = 0;
for (const c of await db.listCollections()) total += await dump(c, c.id);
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
