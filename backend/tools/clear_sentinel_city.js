#!/usr/bin/env node
/**
 * Clear the 'الكل' sentinel out of stored `location` fields.
 *
 * ## What this is repairing
 *
 * 'الكل' ("all") is the entry that *clears* a city filter. It is not a place,
 * and it never was — but the website's signup, profile and ad forms offered the
 * whole city list including it, and the shared validator could not catch that
 * because `CITIES.includes('الكل')` is true. As of 2026-09-03 that is 451
 * accounts, plus 189 marketplace listings that inherited it from their seller.
 *
 * An account holding it is unreachable by every route the product has for
 * finding a contractor: `geoIndex` skips it when building the city pages, every
 * `where('location', ...)` filter misses it, and the matching-projects fan-out
 * in `backend/functions/index.js` can never match it against a real city. The person
 * signed up, filled everything in, and is invisible.
 *
 * The forms and `firestore.rules` now refuse the value, so no new documents can
 * reach this state. This is for the ones already in it.
 *
 * ## Why it clears the field rather than guessing a city
 *
 * There is no signal to guess from. The account's own goods and requests
 * inherited the same sentinel, the phone number is a national mobile prefix
 * with no geography in it, and the sentinel itself means "I did not narrow this
 * down". Any city this script invented would be a city the person never chose,
 * shown publicly on their profile and used to match them to work — a worse
 * error than the one being fixed, and a silent one.
 *
 * So it writes `''`, which is what the account actually contains: no city. That
 * is strictly better than 'الكل' on every axis that matters:
 *
 *   - the account can publish again. `locationOk()` refuses the sentinel on
 *     create, and the request and goods sheets copy `user.location` onto what
 *     they publish, so a sentinel-holding account currently cannot post a
 *     request or list an item at all.
 *   - the app asks. `_ensureCity` in `profile_sheets.dart` prompts for a city
 *     on the next publish and writes the answer back to the account, so this
 *     repairs itself through use.
 *   - nothing gets worse. An empty location is already how the back catalogue
 *     stores "no city", and every filter and index already handles it.
 *
 * ## Usage
 *
 *   node backend/tools/clear_sentinel_city.js --dry-run    # report only, writes nothing
 *   node backend/tools/clear_sentinel_city.js --commit     # apply
 *
 * Credentials come from GOOGLE_APPLICATION_CREDENTIALS or from
 * webapp/.env.local's FIREBASE_SERVICE_ACCOUNT, exactly as
 * `normalize_cities.js` reads them.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');

/* -------------------------------------------------------------- credentials */

function credential() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return admin.credential.applicationDefault();
  }
  const envPath = path.resolve(__dirname, '../../webapp/.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const i = line.indexOf('=');
      if (i > 0 && line.slice(0, i).trim() === 'FIREBASE_SERVICE_ACCOUNT') {
        return admin.credential.cert(JSON.parse(line.slice(i + 1).trim()));
      }
    }
  }
  throw new Error(
      'No credentials. Set GOOGLE_APPLICATION_CREDENTIALS, or put ' +
      'FIREBASE_SERVICE_ACCOUNT in webapp/.env.local.');
}

/** The filter value that is not a place. Mirrors `AllCities.allSentinel`. */
const SENTINEL = 'الكل';

async function main() {
  const args = process.argv.slice(2);
  const commit = args.includes('--commit');
  if (!commit && !args.includes('--dry-run')) {
    console.error('Pass --dry-run or --commit.');
    process.exit(2);
  }

  admin.initializeApp({credential: credential()});
  const db = admin.firestore();

  // The four collections with a top-level `location`, same as
  // `normalize_cities.js`. Ideabook items carry a denormalised
  // `contractorLocation` inside an array, which neither script can reach and
  // which no filter reads — it is display-only on the idea card.
  const sources = [
    ['users', db.collection('users')],
    ['goods', db.collectionGroup('goods')],
    ['askedServices', db.collectionGroup('askedServices')],
    ['sponsoredAds', db.collection('sponsoredAds')],
  ];

  const changes = [];
  for (const [name, query] of sources) {
    // A full scan projected to one field, then filtered here — the same shape
    // `normalize_cities.js` uses. A server-side `where('location','==',...)`
    // would be the cheaper query, but on a collection group it needs a
    // single-field index exemption per collection, and standing up two indexes
    // for a one-off repair costs more than the extra reads it saves.
    const snap = await query.select('location').get();
    for (const doc of snap.docs) {
      const raw = doc.data().location;
      if (typeof raw !== 'string') continue;
      if (raw.trim().replace(/\s+/g, ' ') !== SENTINEL) continue;
      changes.push({
        collection: name,
        path: doc.ref.path,
        from: raw,
        to: '',
      });
    }
  }

  /* ------------------------------------------------------------- reporting */

  const byCollection = new Map();
  for (const c of changes) {
    byCollection.set(c.collection, (byCollection.get(c.collection) || 0) + 1);
  }

  console.log(
      `${commit ? 'APPLYING' : 'DRY RUN'} — ${changes.length} documents hold ` +
      `'${SENTINEL}' as a location\n`);
  for (const [name, n] of [...byCollection.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(n).padStart(4)}  ${name}`);
  }

  if (!changes.length) {
    console.log('\nNothing to do.');
    return;
  }

  if (!commit) {
    console.log('\nNo writes made. Re-run with --commit to apply.');
    return;
  }

  /* --------------------------------------------------------------- backup */

  // Written before the first write and holding the old value for every document
  // touched, so this is reversible without a database export.
  const dir = path.resolve(__dirname, 'backups');
  fs.mkdirSync(dir, {recursive: true});
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = path.join(dir, `sentinel-${stamp}.jsonl`);
  fs.writeFileSync(backup, changes.map((c) => JSON.stringify(c)).join('\n') + '\n');
  console.log(`\nbackup: ${backup}`);

  /* ---------------------------------------------------------------- write */

  // `update`, never `set(..., {merge:true})`: this must not create a document,
  // and an update on a deleted one should fail loudly rather than resurrect it
  // as a stub holding nothing but an empty location.
  let written = 0;
  for (let i = 0; i < changes.length; i += 400) {
    const slice = changes.slice(i, i + 400);
    const batch = db.batch();
    for (const c of slice) batch.update(db.doc(c.path), {location: ''});
    await batch.commit();
    written += slice.length;
    console.log(`  committed ${written}/${changes.length}`);
  }

  console.log(`\nDone. ${written} documents cleared.`);
  console.log(
      'Those accounts now hold no city. The app asks for one on their next ' +
      'publish and writes it back — see `_ensureCity` in profile_sheets.dart.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
