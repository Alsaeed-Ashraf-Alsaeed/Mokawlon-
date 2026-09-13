/**
 * Creates and inspects the two store-review demo accounts.
 *
 * ## Why there are two
 *
 * Mokawlon has two roles — عميل (customer) and مقاول (contractor) — and they
 * see different apps. A customer posts a project request and compares the
 * quotes that come back; a contractor browses requests, prices them, publishes
 * portfolio work and lists materials. One demo account can only ever show
 * Apple half the product, and half is what got submission cc0138db rejected
 * under 2.1(a): *"we cannot access the company accounts"*.
 *
 * So App Store Connect gets both numbers, and this script is what guarantees
 * they exist and are populated enough to be worth signing into. An account with
 * no name, no photo and no history looks like a broken app rather than a demo.
 *
 * ## What makes them work
 *
 * Nothing here. The credential half lives in `backend/functions/index.js` —
 * `DEFAULT_DEMO_ACCOUNTS` maps these two numbers to a fixed code that
 * `requestOtp` arms without sending a WhatsApp message and `verifyOtp` accepts,
 * minting the same Firebase custom token any other account gets. This script
 * only writes the `users/{phone}` documents those sessions then own.
 *
 * The two halves must agree on the numbers. If you rotate one, rotate both.
 *
 * ## Running it
 *
 * Uses the Admin SDK, so it bypasses `firestore.rules` — that is the only
 * reason it can write `verificationStatus`, which no client may author.
 *
 * Requires application-default credentials:
 *   gcloud auth application-default login
 *
 * Usage:
 *   node backend/tools/seed_demo_accounts.js check    # report, write nothing
 *   node backend/tools/seed_demo_accounts.js seed     # create anything missing
 *   node backend/tools/seed_demo_accounts.js reset    # rewrite both to a known state
 *
 * `seed` is additive and safe to re-run: it leaves an existing document alone
 * and only fills in a missing one. `reset` overwrites, which is what to reach
 * for when a reviewer has left test data behind in the demo customer's account
 * between submissions.
 */
const admin = require('firebase-admin');

admin.initializeApp({projectId: 'mokawlon-2c4da'});
const db = admin.firestore();

const CONTRACTOR = '+201555767011';
const CUSTOMER = '+201555767012';

/// The contractor demo account already exists and is the better-populated of
/// the two — a real profile with photos, carried over from the Google Play
/// review. It is described here rather than written: `seed` only fills gaps,
/// and overwriting it would throw away the portfolio that makes it worth
/// showing.
const CONTRACTOR_SEED = {
  name: 'السعيد أشرف',
  location: 'الرياض',
  phone: CONTRACTOR,
  wasCustomer: false,
  aboutMe: 'مقاول تشطيبات ومقاولات عامة بالرياض، خبرة أكثر من عشر سنوات.',
  hourlyRate: '',
  serial: '',
  stars: '',
  date: new Date().toISOString(),
  services: [],
  jobsDone: [],
  projects: [],
  goods: [],
  assessments: [],
  comments: [],
  isAvailable: true,
  quoteResponses: 0,
  quoteResponseMinutes: 0,
  commulativeRating: 0,
  ratingCount: 0,
  ratingScore: 0,
  criteriaAvg: {},
  ratingUpdatedAt: '',
  verificationStatus: 'unverified',
  verifiedAt: '',
  verificationNote: '',
};

/// The customer side of the review.
///
/// Deliberately thin where the contractor is thick. A customer account carries
/// no portfolio, no services and no hourly rate — those fields exist on the one
/// model both roles share, and a customer document that filled them in would
/// misrepresent what the role actually looks like in the app.
const CUSTOMER_SEED = {
  ...CONTRACTOR_SEED,
  name: 'عميل التجربة',
  location: 'الرياض',
  phone: CUSTOMER,
  wasCustomer: true,
  aboutMe: '',
};

async function describe(phone) {
  const snap = await db.collection('users').doc(phone).get();
  if (!snap.exists) return {phone, exists: false};
  const d = snap.data();
  return {
    phone,
    exists: true,
    name: d.name,
    role: d.wasCustomer ? 'customer (عميل)' : 'contractor (مقاول)',
    location: d.location,
    projects: Array.isArray(d.projects) ? d.projects.length : 0,
    goods: Array.isArray(d.goods) ? d.goods.length : 0,
    hasPhoto: Boolean(d.imageUrl),
  };
}

async function check() {
  for (const phone of [CONTRACTOR, CUSTOMER]) {
    console.log(JSON.stringify(await describe(phone), null, 2));
  }
}

async function seed() {
  for (const [phone, doc] of [[CONTRACTOR, CONTRACTOR_SEED], [CUSTOMER, CUSTOMER_SEED]]) {
    const ref = db.collection('users').doc(phone);
    if ((await ref.get()).exists) {
      console.log(`${phone}: already present, left untouched`);
      continue;
    }
    await ref.set(doc);
    console.log(`${phone}: created`);
  }
  await check();
}

async function reset() {
  for (const [phone, doc] of [[CONTRACTOR, CONTRACTOR_SEED], [CUSTOMER, CUSTOMER_SEED]]) {
    // Merged, not replaced. A blind `set` would drop `imageUrl` and `projects`
    // on the contractor — the two fields that make its profile look like a real
    // account — because the seed above deliberately does not carry them.
    await db.collection('users').doc(phone).set(doc, {merge: true});
    console.log(`${phone}: reset`);
  }
  await check();
}

const command = process.argv[2];
const run = {check, seed, reset}[command];

if (!run) {
  console.error('usage: node backend/tools/seed_demo_accounts.js check|seed|reset');
  process.exit(1);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
