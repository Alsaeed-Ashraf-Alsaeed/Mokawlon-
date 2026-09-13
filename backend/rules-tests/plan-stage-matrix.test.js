'use strict';

/**
 * The stage-transition matrix that `moveProjectStage` enforces.
 *
 * This is now the ONLY thing standing between a contractor and marking their
 * own work paid: `firestore.rules` cannot look inside the `stages` list, so it
 * checks that the writer is one of the two parties and hands the question of
 * WHICH move to the server. The copies in `plan_widgets.dart` and
 * `projectPlan.ts` still decide which button to draw, and neither of them
 * decides anything else any more.
 *
 * Loaded out of the source rather than `require`d: `backend/functions/index.js`
 * initialises firebase-admin at import, which needs credentials this test has
 * no business holding. The function is pure, so reading it back is enough.
 *
 *   npm --prefix rules-tests run test:plan-matrix
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../functions/index.js'), 'utf8');

/** A `function name(...) { … }` declaration, to its closing brace. */
function loadFn(name) {
  const start = SOURCE.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} not found in backend/functions/index.js`);
  const end = SOURCE.indexOf('\n}', start) + 2;
  // eslint-disable-next-line no-eval
  return eval(`(${SOURCE.slice(start, end)})`);
}

/** A `const name = (…) => …;` arrow, to its terminating semicolon. */
function loadArrow(name) {
  const start = SOURCE.indexOf(`const ${name} = (`);
  assert.ok(start > -1, `${name} not found in backend/functions/index.js`);
  const end = SOURCE.indexOf(';\n', start) + 1;
  // eslint-disable-next-line no-eval
  return eval(`(() => { ${SOURCE.slice(start, end)} return ${name}; })()`);
}

const allowedStageMove = loadFn('allowedStageMove');
const samePhone = loadArrow('samePhone');

const ORDER = ['pending', 'inProgress', 'submitted', 'approved', 'paid'];

/** Every move the product allows, and who may make it. */
const ALLOWED = [
  ['contractor', 'pending', 'inProgress'],
  ['contractor', 'inProgress', 'submitted'],
  ['customer', 'submitted', 'approved'],
  ['customer', 'approved', 'paid'],
  // The one backwards move: «ليس بعد».
  ['customer', 'submitted', 'inProgress'],
];

test('every allowed move is allowed', () => {
  for (const [role, from, next] of ALLOWED) {
    assert.strictEqual(allowedStageMove(role, from, next), true,
      `${role}: ${from} -> ${next}`);
  }
});

test('EVERYTHING else is refused', () => {
  // The exhaustive complement, which is the assertion that matters: a matrix
  // tested only on the moves it should allow passes just as happily when it
  // allows everything.
  const allowed = new Set(ALLOWED.map((m) => m.join('|')));
  for (const role of ['customer', 'contractor', 'observer']) {
    for (const from of ORDER) {
      for (const next of ORDER) {
        const key = `${role}|${from}|${next}`;
        if (allowed.has(key)) continue;
        assert.strictEqual(allowedStageMove(role, from, next), false, key);
      }
    }
  }
});

test('the two frauds the split exists to stop', () => {
  // A contractor approving and paying their own work.
  assert.strictEqual(allowedStageMove('contractor', 'submitted', 'approved'), false);
  assert.strictEqual(allowedStageMove('contractor', 'approved', 'paid'), false);
  // A customer marching the schedule through without the contractor.
  assert.strictEqual(allowedStageMove('customer', 'pending', 'inProgress'), false);
  assert.strictEqual(allowedStageMove('customer', 'inProgress', 'submitted'), false);
  // And nobody skipping a rung.
  assert.strictEqual(allowedStageMove('customer', 'submitted', 'paid'), false);
  assert.strictEqual(allowedStageMove('contractor', 'pending', 'submitted'), false);
});

test('an observer may move nothing', () => {
  for (const from of ORDER) {
    for (const next of ORDER) {
      assert.strictEqual(allowedStageMove('observer', from, next), false);
    }
  }
});

test('a role is matched on digits, and an absent phone matches nobody', () => {
  // Both sides of this comparison are uids, and `verifyOtp` mints uids in the
  // `+966…` shape the database keys documents by — the plan's
  // `contractorPhone` is the winning application's id, which is that same uid.
  // So this is a full-digit comparison and the punctuation is what it tolerates.
  assert.strictEqual(samePhone('+966500000001', '+966 50 000 0001'), true);
  assert.strictEqual(samePhone('+966500000001', '+966500000001'), true);
  assert.strictEqual(samePhone('+966500000001', '+966500000002'), false);
  // A local form is a DIFFERENT number here, and deliberately so: matching
  // `0500000001` to `+966500000001` would mean two stored shapes could both
  // claim the contractor's role, and nothing in this database writes the local
  // form into a uid field.
  assert.strictEqual(samePhone('+966500000001', '0500000001'), false);

  // The one that matters most. A plan written with a blank `contractorPhone`
  // — which is exactly what the site used to write — must not make EVERY
  // caller the contractor. The trailing `!== ''` in the implementation is what
  // stops that, and without it the empty string would match itself.
  assert.strictEqual(samePhone('', ''), false);
  assert.strictEqual(samePhone(null, undefined), false);
  assert.strictEqual(samePhone('+966500000001', ''), false);
  assert.strictEqual(samePhone('', '+966500000001'), false);
});
