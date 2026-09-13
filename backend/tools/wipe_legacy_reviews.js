#!/usr/bin/env node
/**
 * Removes every review written before reviews were gated on a real hire.
 *
 * ## Why this exists
 *
 * `migrate_reviews.js` dropped self-reviews because a contractor rating
 * themselves is not evidence of anything. What it kept — 18 rows — turned out
 * to share the same provenance: the build that produced them let ANY customer
 * rate ANY contractor, having never hired them. The hires phase confirms it,
 * finding zero approved applications in the whole database, so not one review
 * here follows a completed deal.
 *
 * They are not provably fake. They are unverifiable, which for a ranking that
 * customers use to pick who builds their house is the same problem: the number
 * claims to mean "people who worked with them said this", and it does not.
 *
 * `canReview` now requires an accepted offer on the reviewer's own project, so
 * every review written from here on does carry that meaning. This clears the
 * ones that predate the gate so the two are never mixed.
 *
 * ## What it does NOT touch
 *
 * The `assessments` array on each user document — the original source these
 * rows were migrated from — is left exactly as it is. That is deliberate: it
 * makes this reversible. Deleting a review document loses nothing that is not
 * still on the parent, and this script writes its own backup besides.
 */
const fs = require('fs');
const path = require('path');
const admin = require('/Users/elsaid/me/Mokawlon-/tools/node_modules/firebase-admin');

const args = process.argv.slice(2);
const COMMIT = args.includes('--commit');
const PROJECT = 'mokawlon-2c4da';

admin.initializeApp({projectId: PROJECT});
const db = admin.firestore();

/// Firestore refuses a batch over 500 writes.
const BATCH_LIMIT = 400;

(async () => {
  const snap = await db.collectionGroup('reviews').get();
  const docs = snap.docs;

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = path.join(__dirname, 'backups', `reviews-${stamp}.jsonl`);
  // Written before anything is deleted, and on a dry run too: the backup is
  // the thing that makes the --commit safe to run, so it must not be the step
  // that only happens when you commit.
  fs.writeFileSync(
    backup,
    docs.map((d) => JSON.stringify({path: d.ref.path, data: d.data()})).join('\n') + '\n',
  );

  const bySubject = {};
  for (const d of docs) {
    // users/{phone}/reviews/{id}
    const subject = d.ref.parent.parent ? d.ref.parent.parent.id : '(orphan)';
    bySubject[subject] = (bySubject[subject] || 0) + 1;
  }

  console.log(`reviews found: ${docs.length}`);
  console.log(`subjects affected: ${Object.keys(bySubject).length}`);
  console.log(`backup written: ${backup}`);

  if (!COMMIT) {
    console.log('\nDRY RUN — nothing was deleted. Re-run with --commit.');
    console.log('Then re-run: node backend/tools/migrate_reviews.js --phase aggregates --commit');
    await admin.app().delete();
    return;
  }

  let deleted = 0;
  for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + BATCH_LIMIT)) batch.delete(d.ref);
    await batch.commit();
    deleted += Math.min(BATCH_LIMIT, docs.length - i);
  }

  console.log(`\ndeleted: ${deleted}`);
  console.log('Aggregates still hold the old scores. Now run:');
  console.log('  node backend/tools/migrate_reviews.js --phase aggregates --commit');
  await admin.app().delete();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
