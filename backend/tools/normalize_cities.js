#!/usr/bin/env node
/**
 * Collapse city-name spelling variants onto the canonical `AllCities.cities`
 * entry.
 *
 * ## Why this is needed
 *
 * Every city filter in the product compares by **equality** against a string
 * from `AllCities.cities`. A document whose `location` is spelled differently
 * from the list entry is therefore invisible to that filter — not ranked lower,
 * invisible. In production this splits real inventory:
 *
 *   جده  192 documents   vs   جدة  95     <- only `جدة` is in AllCities
 *   مكـة المكرمة 626     vs   مكة المكرمة 8 + مكه المكرمه 5
 *   المدينة المنورة 191  vs   المدينه المنوره 22 + المدينه المنورة 1
 *
 * A customer filtering Jeddah sees 95 of 287 contractors.
 *
 * ## Which spelling wins
 *
 * The canonical value is whichever variant appears in `AllCities.cities`, even
 * when it is the *rarer* one and even when it looks wrong. `مكـة المكرمة` and
 * `الجـوف` carry a tatweel (U+0640) and are correct as they stand: the picker
 * writes exactly those bytes, so normalising to the "cleaner" spelling would
 * make every future pick mismatch the migrated data — the same bug, mirrored.
 *
 * The list is append-only for the same reason, so this migration rewrites
 * documents and never the list.
 *
 * ## Usage
 *
 *   node backend/tools/normalize_cities.js --dry-run     # report only, writes nothing
 *   node backend/tools/normalize_cities.js --commit      # apply
 *   node backend/tools/normalize_cities.js --commit --include-unlisted
 *
 * `--include-unlisted` additionally maps the three groups where *neither*
 * variant is in AllCities (مكه/مكة, الشرقيه/الشرقية, السعوديه/السعودية). Those
 * are judgement calls rather than corrections, so they are off by default.
 *
 * Credentials come from GOOGLE_APPLICATION_CREDENTIALS or from
 * webapp/.env.local's FIREBASE_SERVICE_ACCOUNT.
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

/* ------------------------------------------------------------------ mapping */

/**
 * Non-canonical spelling -> the `AllCities.cities` entry it belongs to.
 *
 * Derived from a full survey of `location` across users, goods, askedServices
 * and sponsoredAds, then checked entry by entry against the list. Kept as an
 * explicit table rather than computed by folding rules: a fold that is right
 * for 15 groups and wrong for one would silently move documents to a city they
 * are not in, and there is no undo for that beyond this script's own backup.
 */
const LISTED = {
  // مكة المكرمة — the list entry carries a tatweel.
  'مكة المكرمة': 'مكـة المكرمة',
  'مكه المكرمه': 'مكـة المكرمة',
  // جدة — the majority spelling is the non-canonical one.
  'جده': 'جدة',
  'المنطقه الشرقيه': 'المنطقة الشرقية',
  'المدينه المنوره': 'المدينة المنورة',
  'المدينه المنورة': 'المدينة المنورة',
  'الطايف': 'الطائف',
  'الباحه': 'الباحة',
  'ابها': 'أبها',
  // الجوف — the list entry carries a tatweel.
  'الجوف': 'الجـوف',
  'الاحساء': 'الأحساء',
  'الإحساء': 'الأحساء',
  // جازان — `جيزان` is the same ي/ا split as `جده`/`جدة` one city over, and
  // `ar_fold` does not bridge ا and ي, so it resolves to nothing. Three
  // contractors in Jazan were invisible to a Jazan filter. Found by a
  // reviewer reading the 145 unresolved location strings in the export.
  'جيزان': 'جازان',
  'بريده': 'بريدة',
};

/**
 * Groups where neither variant is in AllCities, so there is no "correct"
 * answer to restore — only a judgement about what the writer meant.
 *
 *   مكه / مكة        the city, written short. Folded into the region entry.
 *   الشرقيه / الشرقية same, for the Eastern Province.
 *   السعوديه / السعودية is a *country*, not a city. Left alone deliberately:
 *                      mapping it to a place would invent information, and
 *                      mapping it to the الكل sentinel would silently widen
 *                      12 accounts' reach. A human should decide.
 */
const UNLISTED = {
  'مكه': 'مكـة المكرمة',
  'مكة': 'مكـة المكرمة',
  'الشرقيه': 'المنطقة الشرقية',
  'الشرقية': 'المنطقة الشرقية',
};

/* --------------------------------------------------------------------- main */

async function main() {
  const args = process.argv.slice(2);
  const commit = args.includes('--commit');
  const includeUnlisted = args.includes('--include-unlisted');
  if (!commit && !args.includes('--dry-run')) {
    console.error('Pass --dry-run or --commit.');
    process.exit(2);
  }

  const map = Object.assign({}, LISTED, includeUnlisted ? UNLISTED : {});

  admin.initializeApp({credential: credential()});
  const db = admin.firestore();

  const sources = [
    ['users', db.collection('users')],
    ['goods', db.collectionGroup('goods')],
    ['askedServices', db.collectionGroup('askedServices')],
    ['sponsoredAds', db.collection('sponsoredAds')],
  ];

  const changes = [];
  for (const [name, query] of sources) {
    const snap = await query.select('location').get();
    for (const doc of snap.docs) {
      const raw = doc.data().location;
      if (typeof raw !== 'string') continue;

      // Collapse runs of whitespace too: 'الرياض  الخرج' and 'الرياض الخرج'
      // are the same free-text answer typed twice.
      const trimmed = raw.trim().replace(/\s+/g, ' ');
      const target = map[trimmed] || trimmed;
      if (target === raw) continue;

      changes.push({
        collection: name,
        path: doc.ref.path,
        from: raw,
        to: target,
      });
    }
  }

  /* ------------------------------------------------------------- reporting */

  const bySwap = new Map();
  for (const c of changes) {
    const k = `${c.from} -> ${c.to}`;
    bySwap.set(k, (bySwap.get(k) || 0) + 1);
  }

  console.log(`${commit ? 'APPLYING' : 'DRY RUN'} — ${changes.length} documents would change\n`);
  for (const [swap, n] of [...bySwap.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(n).padStart(4)}  ${swap}`);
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

  // Written before the first write, and holding the *old* value for every
  // document touched, so this is reversible without a database export.
  const dir = path.resolve(__dirname, 'backups');
  fs.mkdirSync(dir, {recursive: true});
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = path.join(dir, `cities-${stamp}.jsonl`);
  fs.writeFileSync(backup, changes.map((c) => JSON.stringify(c)).join('\n') + '\n');
  console.log(`\nbackup: ${backup}`);

  /* ---------------------------------------------------------------- write */

  // `update` rather than `set(..., {merge:true})`: this must never create a
  // document, and an update on a deleted one should fail loudly rather than
  // resurrect it as a stub with only a location.
  let done = 0;
  for (let i = 0; i < changes.length; i += 400) {
    const batch = db.batch();
    for (const c of changes.slice(i, i + 400)) {
      batch.update(db.doc(c.path), {location: c.to});
    }
    await batch.commit();
    done += Math.min(400, changes.length - i);
    console.log(`  committed ${done}/${changes.length}`);
  }
  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
