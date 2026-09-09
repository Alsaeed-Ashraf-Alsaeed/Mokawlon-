// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The app and the site must say the same words about النفاذ الوطني الموحد.
 *
 * `AGENTS.md` requires both front ends to ship the same screens, the same
 * validation and the same Arabic. For most features drift shows up as a
 * cosmetic difference. Here it does not: these strings tell somebody whether
 * their identity was accepted by the state, whether they may publish a
 * regulated advertisement, and whose fault it is that they cannot. A
 * verification that reads differently depending on which one they opened is
 * exactly the failure that rule exists to prevent.
 *
 * The two copies cannot be one module — Dart and TypeScript share nothing — so
 * this reads both files and compares them. It is the same arrangement the
 * catalogue drift test uses, and it is here because the copy has already had to
 * be edited twice in one session, in both languages, by hand.
 *
 *   npm --prefix rules-tests run test:nafath-parity
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const ts = fs.readFileSync(
    path.join(root, 'webapp/src/lib/nafath.ts'), 'utf8');
const dart = fs.readFileSync(
    path.join(root, 'mobile-app/lib/data/nafath/nafath_gate.dart'), 'utf8');

const squash = (s) => s.replace(/\s+/g, ' ').trim();

/// Every `code: "…"` pair inside a named block, with adjacent string
/// concatenation joined — both languages wrap these at the column limit.
function messages(source, start, quote) {
  const from = source.indexOf(start);
  assert.ok(from >= 0, `${start} not found`);
  const block = source.slice(from, source.indexOf('\n};', from));
  const q = quote;
  const re = new RegExp(
      `^\\s*${q}?([a-z_]+)${q}?:\\s*\\n?\\s*((?:${q}[^${q}]*${q}\\s*\\+?\\s*\\n?\\s*)+),`,
      'gm');
  const out = {};
  for (const m of block.matchAll(re)) {
    const parts = [...m[2].matchAll(new RegExp(`${q}([^${q}]*)${q}`, 'g'))]
        .map((p) => p[1]);
    out[m[1]] = squash(parts.join(''));
  }
  return out;
}

test('both clients carry the same refusal vocabulary, word for word', () => {
  const web = messages(ts, 'export const NAFATH_MESSAGE', '"');
  const app = messages(dart, 'const Map<String, String> kNafathMessages', "'");

  assert.ok(Object.keys(web).length >= 12,
      `parsed too few web codes: ${Object.keys(web).length}`);
  assert.deepStrictEqual(Object.keys(web).sort(), Object.keys(app).sort(),
      'the two clients know different codes');

  for (const code of Object.keys(web)) {
    assert.strictEqual(app[code], web[code],
        `«${code}» differs between the app and the site`);
  }
});

/// The four fields of each of the two copy states, in source order.
function copyStates(source, start, quote) {
  const from = source.indexOf(start);
  assert.ok(from >= 0, `${start} not found`);
  const block = source.slice(from, source.indexOf('\n}\n', from));
  const q = quote;
  const re = new RegExp(
      `(title|body|cta|blocked):\\s*\\n?\\s*((?:${q}[^${q}]*${q}\\s*\\+?\\s*\\n?\\s*)*)`,
      'g');
  const out = [];
  for (const m of block.matchAll(re)) {
    const parts = [...m[2].matchAll(new RegExp(`${q}([^${q}]*)${q}`, 'g'))]
        .map((p) => p[1]);
    out.push([m[1], squash(parts.join(''))]);
  }
  return out;
}

test('and the same two copy states, in the same order', () => {
  const web = copyStates(ts, 'export function nafathCopy', '"');
  const app = copyStates(dart, 'factory NafathCopy.of', "'");

  // Two states × four fields. A count that is not eight means one side grew a
  // field or lost one, which is drift before a single word differs.
  assert.strictEqual(web.length, 8, `web copy has ${web.length} fields`);
  assert.strictEqual(app.length, 8, `app copy has ${app.length} fields`);

  for (let i = 0; i < web.length; i++) {
    assert.strictEqual(app[i][0], web[i][0], `field ${i} is a different key`);
    assert.strictEqual(app[i][1], web[i][1],
        `«${web[i][0]}» differs between the app and the site`);
  }
});

test('the gate-off wording never claims publishing is blocked', () => {
  // The state the product ships in, and will stay in until Elm/TCC issue
  // credentials. `firestore.rules` would let the write through, so saying
  // otherwise is the product lying about itself — in either language.
  for (const [source, quote, start] of [
    [ts, '"', 'export function nafathCopy'],
    [dart, "'", 'factory NafathCopy.of'],
  ]) {
    const state = copyStates(source, start, quote).slice(4);
    const blocked = state.find(([k]) => k === 'blocked');
    assert.ok(blocked, 'the gate-off state must still have a `blocked` field');
    assert.strictEqual(blocked[1], '',
        'the gate-off state must have nothing to say about being blocked');
  }
});
