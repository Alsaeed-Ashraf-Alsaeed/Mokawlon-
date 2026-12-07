// منصة مقاولون — 0549 (legal issue 6): the notices that told an owner to EDIT a published property advertisement say to delete it and add a new one.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 7 Dec 2026, first-hand: «the add can't be edited after publsihg … editing is not allowed due to regulations», and «but they
// can delete and make a new one» (REGA's advertising rules, Art. 8(9)). Core's `editProperty` refuses an approved advertisement; these are
// the four sentences that sent its owner to the edit. What each says when it is sent is held where it is sent:
//   * the run's end: 0394's test (the property's body, the good's and the sponsored ad's unchanged beside it);
//   * the licence's end, and the reminder seven days before it: 0484's test («مخفي لانتهاء ترخيص الإعلان», «ثم احذف هذا الإعلان وأضف
//     إعلانًا جديدًا به.», «بعد هذا التاريخ يُخفى الإعلان …»);
//   * the approval of an advertisement whose licence is incomplete or lapsed: api/test/swept-remedy.db.test.ts.
// This file holds what those cannot: no property sentence in the four functions sends the owner to an edit any more, the good's and
// the sponsored ad's words are left as they were (both are still edited or republished), and each function kept its grants (a replace
// drops them: the event trigger mokawlon_no_public_functions).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

let db;
const body = async (name) => {
  const { rows } = await db.query(
    "SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace", [name]);
  assert.equal(rows.length, 1, `${name}: one definition`);
  return rows[0].prosrc;
};
const may = async (role, signature) => (await db.query(
  'SELECT has_function_privilege($1, $2, \'EXECUTE\') AS ok', [role, signature])).rows[0].ok;

before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
});
after(async () => { await db?.end(); });

describe('0549 a published property advertisement is deleted and posted again, never edited', () => {
  test('the run\'s end: the property says delete and add a new one; the good and the sponsored ad keep their own words', async () => {
    const src = await body('ended_runs_tell_owners');
    assert.ok(src.includes("WHEN 'property' THEN 'الإعلان العقاري لا يُعدَّل بعد نشره، فاحذفه وأضف إعلانًا جديدًا ليُعرض من جديد.'"),
      'the property branch');
    assert.ok(src.includes("ELSE 'عدّله وأعد إرساله ليُعرض من جديد.'"), 'CONTROL: a good is still edited and sent again');
    assert.ok(src.includes("WHEN 'sponsoredAd' THEN 'أعد نشره ليُعرض من جديد.'"), 'CONTROL: a sponsored ad is still republished');
  });

  // Every way the old sentences named an edit: «عدّله», «عدّل الإعلان», «تعديل», «حدّث الإعلان» (the reminder's), «حتى تجديد» (a renewal
  // alone bringing it back).
  const anEdit = /عدّل|تعديل|حدّث الإعلان|حتى تجديد ترخيص الإعلان/;

  test('the licence\'s end, its reminder, and the approval over a lapsed licence: no sentence sends the owner to an edit', async () => {
    const sweep = await body('property_licence_sweep');
    assert.ok(sweep.includes('ثم احذف هذا الإعلان وأضف إعلانًا جديدًا به.'), 'CONTROL: the new remedy is there');
    assert.doesNotMatch(sweep, anEdit, 'the sweep names no edit, and no renewal that would bring it back');
    const remind = await body('property_licence_remind_sweep');
    assert.ok(remind.includes('فلعرضه من جديد أصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار'), 'CONTROL: the reminder\'s remedy');
    assert.doesNotMatch(remind, anEdit, 'the reminder names no edit');
    const review = await body('property_review');
    assert.ok(review.includes('الإعلان العقاري لا يُعدَّل بعد نشره، فاحذفه وأضف إعلانًا جديدًا بترخيص سارٍ'), 'CONTROL: the new remedy');
    // A REFUSED advertisement is not published and is still edited and sent again: that one sentence keeps its edit.
    const refused = 'لم يُقبل. يمكنك تعديله وإعادة إرساله';
    assert.ok(review.includes(refused), 'CONTROL: a refused advertisement is still told to edit it');
    assert.doesNotMatch(review.replace(refused, ''), anEdit, 'no other sentence of the decision names an edit');
  });

  test('«published» is `approved`, and the enum still has exactly the three states the lock reads', async () => {
    // core's editProperty edits `pending` and `rejected` only. A fourth state would be refused as published, so its arrival is
    // a decision for this rule, not a default.
    const { rows } = await db.query(
      "SELECT enumlabel FROM pg_enum WHERE enumtypid = 'moderation_status'::regtype ORDER BY enumsortorder");
    assert.deepEqual(rows.map((r) => r.enumlabel), ['pending', 'approved', 'rejected']);
  });

  test('each kept its grants: the three sweeps the worker\'s alone, the decision the app\'s alone', async () => {
    const got = {};
    for (const [fn, sig] of [['ended_runs_tell_owners', 'ended_runs_tell_owners(integer)'],
      ['property_licence_sweep', 'property_licence_sweep(integer)'],
      ['property_licence_remind_sweep', 'property_licence_remind_sweep(integer)'],
      ['property_review', 'property_review(uuid, moderation_status, text, integer)']]) {
      got[fn] = [];
      for (const role of ['public', 'mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
        if (await may(role, sig)) got[fn].push(role);
      }
    }
    assert.deepEqual(got, {
      ended_runs_tell_owners: ['mokawlon_worker'],
      property_licence_sweep: ['mokawlon_worker'],
      property_licence_remind_sweep: ['mokawlon_worker'],
      property_review: ['mokawlon_app'],
    });
  });
});
