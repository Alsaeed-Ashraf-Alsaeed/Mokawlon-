/**
 * Puts one clearly-marked TEST advertisement into `sponsoredAds`, and takes it
 * out again.
 *
 * ## Read this before running it
 *
 * This writes to the **production** database, and it writes the ad as
 * `approved` — which is the only status the strip renders. That means the ad
 * appears at the top of the home screen for **every user of the app**, not just
 * for you, from the moment it lands until it is deleted.
 *
 * Three things make that safe to do deliberately and unsafe to do casually:
 *
 *  * the copy says in Arabic, in the title and the body, that it is a test and
 *    asks people not to call. A fabricated ad that reads like a real offer
 *    would send real customers to a number that cannot help them;
 *  * `expiresAt` is two days out, so if it is forgotten it drops out of the
 *    strip on its own — `SponsoredAd.isExpired` is checked client-side on every
 *    render, so no cleanup job is needed for that to happen;
 *  * `remove` deletes it by id, printed on creation.
 *
 * It uses the Admin SDK, which bypasses `firestore.rules` — that is why it can
 * write an `approved` ad at all. The rules deliberately refuse exactly this
 * from a client: an author may only ever create at `pending`. Nothing here is a
 * hole in that; it is the console-equivalent path, and it only works for
 * somebody who already holds project credentials.
 *
 * Requires application-default credentials:
 *   gcloud auth application-default login
 *
 * Usage:
 *   node backend/tools/seed_test_ad.js add
 *   node backend/tools/seed_test_ad.js remove <docId>
 *   node backend/tools/seed_test_ad.js list     # every test ad this script created
 */
const admin = require('firebase-admin');

admin.initializeApp({projectId: 'mokawlon-2c4da'});
const db = admin.firestore();

/** Marks the documents this script wrote, so `list` and `remove` can find them. */
const TEST_FLAG = 'isSeededTestAd';

/**
 * The app-wide `DateTime.now().toString()` shape.
 *
 * The strip orders by this field as a *string*, and `SponsoredAd.isExpired`
 * compares `expiresAt` to `DateTime.now().toString()` the same way — so the
 * format is load-bearing. An ISO string with a `T` in it would sort and expire
 * wrongly rather than throwing, which is the kind of wrong nobody notices.
 */
const pad = (n, w = 2) => String(n).padStart(w, '0');
const stamp = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
  `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.` +
  `${pad(d.getMilliseconds(), 3)}000`;

const PHONE = '3802027466';

function buildAd() {
  const now = new Date();
  const expires = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  return {
    title: 'إعلان تجريبي — لا يُرجى التواصل',
    details:
      'هذا إعلان تجريبي لاختبار خاصية الإعلانات الممولة داخل التطبيق، وليس '
      + 'عرضًا حقيقيًا ولا يخص مقاولًا فعليًا. برجاء عدم الاتصال بالرقم '
      + 'المرفق. سيتم حذف هذا الإعلان بعد انتهاء الاختبار.',
    kind: 'offering',
    publisherPhone: PHONE,
    publisherName: 'حساب اختبار',
    publisherImageUrl: '',
    contactPhone: PHONE,
    location: 'الرياض',
    services: ['تشطيب'],
    price: 'إعلان تجريبي',
    images: [],
    date: stamp(now),
    expiresAt: stamp(expires),
    status: 'approved',
    isActive: true,
    // Not read by the app — `SponsoredAd.fromJson` ignores unknown fields — and
    // present only so this script can find its own leftovers.
    [TEST_FLAG]: true,
  };
}

async function add() {
  const ad = buildAd();
  const ref = await db.collection('sponsoredAds').add(ad);
  console.log('created:', ref.id);
  console.log('expires:', ad.expiresAt);
  console.log('');
  console.log('It is live on every user\'s home screen now. Remove it with:');
  console.log(`  node backend/tools/seed_test_ad.js remove ${ref.id}`);
}

async function remove(id) {
  if (!id) {
    console.error('usage: node backend/tools/seed_test_ad.js remove <docId>');
    process.exit(1);
  }
  const ref = db.collection('sponsoredAds').doc(id);
  const doc = await ref.get();
  if (!doc.exists) {
    console.log('already gone:', id);
    return;
  }
  // Refuses to delete anything this script did not write. A typo'd id would
  // otherwise remove a real advertiser's ad with no way to get it back.
  if (doc.data()[TEST_FLAG] !== true) {
    console.error(
      `refusing to delete ${id}: it is not a seeded test ad. `
      + 'Delete real ads from the admin panel in the app.');
    process.exit(1);
  }
  await ref.delete();
  console.log('deleted:', id);
}

async function list() {
  const snap =
    await db.collection('sponsoredAds').where(TEST_FLAG, '==', true).get();
  if (snap.empty) {
    console.log('no seeded test ads left.');
    return;
  }
  snap.forEach((d) => console.log(d.id, '·', d.data().status, '·',
    d.data().title));
}

const [cmd, arg] = process.argv.slice(2);
const run = cmd === 'add' ? add()
  : cmd === 'remove' ? remove(arg)
    : cmd === 'list' ? list()
      : Promise.reject(new Error(
        'usage: node backend/tools/seed_test_ad.js add|remove <id>|list'));

run.then(() => process.exit(0))
  .catch((e) => { console.error(e.message); process.exit(1); });
