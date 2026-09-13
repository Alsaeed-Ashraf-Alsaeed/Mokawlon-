// Backfills `isOpen` and `status` onto every `askedServices` document that is
// missing either, so the projects board can filter them server-side.
//
// Run from the repo owner's own machine, against production:
//
//   node backend/tools/backfill_asked_service_status.js            # dry run, writes nothing
//   node backend/tools/backfill_asked_service_status.js --commit   # writes
//
// Credentials come from `webapp/.env.local`'s `FIREBASE_SERVICE_ACCOUNT`, the
// same key `/api/session` uses, or from `GOOGLE_APPLICATION_CREDENTIALS`.
//
// Nothing in `tools/` is deployed. This runs on the Admin SDK, which bypasses
// security rules entirely — which is the only reason it can touch documents in
// every customer's subtree.
//
// ## Why this has to happen before the query changes
//
// `where('isOpen', '==', true)` does not match a document that LACKS the field.
// Firestore does not index a missing field, so such a document is not "false",
// it is invisible. Every `askedServices` document written before the lifecycle
// shipped lacks both `isOpen` and `status`, which is why both front ends filter
// open/closed in memory after fetching, and why `paginateAskedServices` carries
// a comment saying in as many words: do not move the filter into the query
// before this backfill has finished.
//
// When this was written, 5 of the 6 documents in production had neither field.
// Switching the query first would have hidden 83% of the board.
//
// ## What each document gets
//
// The truth is taken from whichever field is already there, never invented:
//
//   * `status` present  -> authoritative. `isOpen` is set to `status === 'open'`,
//     because `AskedService.isOpen` is now DERIVED from status: an in-progress
//     or completed project is no more on the market than a closed one.
//   * `status` absent, `isOpen` present -> `status` becomes 'open'/'closed',
//     matching `_statusFrom`'s fallback in `asked_service_model.dart`.
//   * both absent -> 'open' / true, which is exactly how both clients already
//     render such a document (`asBool(isOpen, fallback: true)` in Dart,
//     `v.isOpen !== false` in `me.ts`). The backfill therefore changes what is
//     STORED and never what anybody sees.
//
// ## The three properties this holds
//
// **Idempotent.** A document that already agrees is skipped, not rewritten — a
// re-run costs reads and no writes. Running it twice changes nothing.
//
// **Safe by default.** Without `--commit` it reads, computes and prints exactly
// what it would write, and writes nothing. A migration tool whose default is to
// write is a tool that eventually writes by accident.
//
// **Bounded.** Pages of 200 by `__name__`, and the last id of each page is
// printed so a run that dies resumes with `--start-after <that path>`.

const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const {FieldPath} = require('firebase-admin/firestore');

const PAGE = 200;

// ------------------------------------------------------------------ arguments

const argv = process.argv.slice(2);
const commit = argv.includes('--commit');
const startAfter = (() => {
  const i = argv.indexOf('--start-after');
  return i >= 0 ? argv[i + 1] : null;
})();

if (argv.includes('--help') || argv.includes('-h')) {
  console.log(`
Backfills isOpen/status on askedServices documents missing either.

  node backend/tools/backfill_asked_service_status.js              dry run (default)
  node backend/tools/backfill_asked_service_status.js --commit     write
  node backend/tools/backfill_asked_service_status.js --start-after <docPath>

Reads FIREBASE_SERVICE_ACCOUNT from webapp/.env.local, else falls back to
GOOGLE_APPLICATION_CREDENTIALS.
`.trim());
  process.exit(0);
}

// ---------------------------------------------------------------- credentials

function credential() {
  const envPath = path.resolve(__dirname, '..', 'webapp', '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('FIREBASE_SERVICE_ACCOUNT')) continue;
      const raw = trimmed.slice(trimmed.indexOf('=') + 1).trim()
        .replace(/^["']|["']$/g, '');
      return admin.credential.cert(JSON.parse(raw));
    }
  }
  // `applicationDefault` throws a clear message of its own if neither is set.
  return admin.credential.applicationDefault();
}

admin.initializeApp({credential: credential()});
const db = admin.firestore();

// --------------------------------------------------------------- the decision

/**
 * What this document should store, or null when it already agrees.
 *
 * Returns only the fields that need changing, so a merge cannot disturb
 * anything else on a document written by a newer build.
 */
function repairFor(data) {
  const hasIsOpen = Object.prototype.hasOwnProperty.call(data, 'isOpen')
    && typeof data.isOpen === 'boolean';
  const rawStatus = typeof data.status === 'string' ? data.status.trim() : '';
  const known = ['open', 'inProgress', 'completed', 'closed'];
  const hasStatus = known.includes(rawStatus);

  let status;
  if (hasStatus) {
    status = rawStatus;
  } else if (hasIsOpen) {
    status = data.isOpen ? 'open' : 'closed';
  } else {
    status = 'open';
  }
  // Derived from status in every branch, never carried over — a document
  // claiming `status: 'completed'` and `isOpen: true` is stating a
  // contradiction, and status is the field that can express the truth.
  const isOpen = status === 'open';

  const patch = {};
  if (!hasStatus || rawStatus !== status) patch.status = status;
  if (!hasIsOpen || data.isOpen !== isOpen) patch.isOpen = isOpen;
  return Object.keys(patch).length ? patch : null;
}

// --------------------------------------------------------------------- the run

async function main() {
  console.log(commit
    ? '--commit given: this run WILL write.'
    : 'Dry run. Nothing will be written. Pass --commit to apply.');

  let cursor = startAfter
    ? await db.doc(startAfter).get().then((s) => s.ref)
    : null;
  let scanned = 0;
  let repaired = 0;
  let alreadyFine = 0;

  for (;;) {
    let q = db.collectionGroup('askedServices')
      .orderBy(FieldPath.documentId())
      .limit(PAGE);
    if (cursor) q = q.startAfter(cursor);

    const snap = await q.get();
    if (snap.empty) break;

    // One batch per page. Firestore caps a batch at 500; PAGE is 200.
    const batch = db.batch();
    let inBatch = 0;

    for (const doc of snap.docs) {
      scanned++;
      const patch = repairFor(doc.data() || {});
      if (!patch) {
        alreadyFine++;
        continue;
      }
      repaired++;
      console.log(`  ${commit ? 'writing' : 'would write'} ${JSON.stringify(patch)}  ${doc.ref.path}`);
      if (commit) {
        batch.set(doc.ref, patch, {merge: true});
        inBatch++;
      }
    }

    if (commit && inBatch > 0) await batch.commit();

    cursor = snap.docs[snap.docs.length - 1].ref;
    console.log(`page done — scanned ${scanned}, resume point: ${cursor.path}`);
    if (snap.size < PAGE) break;
  }

  console.log(`\nscanned ${scanned}, already correct ${alreadyFine}, ${commit ? 'repaired' : 'would repair'} ${repaired}`);
  if (!commit && repaired > 0) {
    console.log('Re-run with --commit to apply.');
  }
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
