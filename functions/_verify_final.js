// Read-only. Proves the place filter answers every rung against real data.
const admin = require('firebase-admin');
const sa = require('/Users/elsaid/me/Mokawlon-/webapp/service-account.json');
admin.initializeApp({credential: admin.credential.cert(sa)});
const db = admin.firestore();

const contains = (tag) =>
  db.collection('properties').where('placeTags', 'array-contains', tag).get();

(async () => {
  for (const tag of [
    'الرياض',              // region rung, and the seat as a city
    'مكـة المكرمة',        // region rung — was unreachable before the repair
    'جدة',                 // city rung
    'd:الرياض:النرجس',     // حي rung
    'd:جدة:الشاطئ',
  ]) {
    const s = await contains(tag);
    console.log(`array-contains ${tag}`.padEnd(38), '->', s.size);
  }

  // Nothing unreachable left, and nothing over the rules' cap.
  const all = await db.collection('properties').select('placeTags').get();
  let unreachable = 0;
  let over = 0;
  for (const d of all.docs) {
    const t = d.get('placeTags') || [];
    if (t.length > 3) over++;
    for (const x of t) if (typeof x === 'string' && x.startsWith('منطقة')) unreachable++;
  }
  console.log('unreachable «منطقة» tags remaining:', unreachable);
  console.log('documents over the 3-tag rules cap: ', over);

  // The admin hub's count, which needed a new collection-group index.
  try {
    const c = await db.collectionGroup('askedServices')
      .where('status', '==', 'pending').count().get();
    console.log('admin count(status==pending)      ->', c.data().count, 'OK');
  } catch (e) {
    console.log('admin count -> still building:', e.message.split('\n')[0].slice(0, 70));
  }
  process.exit(0);
})();
