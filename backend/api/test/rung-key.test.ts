// منصة مقاولون — a photo's size keys (0295): the suffix before the last extension, held to the
// app's own rule by the app's own cases (`ImageVariants.pathFor`,
// mobile-app/test/image_compression_test.dart). Two definitions of one rule drift unless the
// same cases pin both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUNGS, rungKey } from '../../core/src/me.ts';

test('the app\'s cases: the suffix before the extension, and a path with no extension gets it at the end', () => {
  assert.equal(rungKey('images/abc.webp', '_m'), 'images/abc_m.webp');
  assert.equal(rungKey('images/abc.webp', '_s'), 'images/abc_s.webp');
  assert.equal(rungKey('images/abc', '_s'), 'images/abc_s');
});

test('and the edges of the same rule: a dot in a directory, or at the start, is not an extension', () => {
  assert.equal(rungKey('incoming/a.b/c', '_m'), 'incoming/a.b/c_m');
  assert.equal(rungKey('.webp', '_m'), '.webp_m');
  assert.equal(rungKey('public/images/t2_01a0.webp', '_m'), 'public/images/t2_01a0_m.webp');
  assert.equal(rungKey('incoming/u/01a0.tar.webp', '_s'), 'incoming/u/01a0.tar_s.webp', 'the LAST dot');
});

test('the sizes are the app\'s two smaller rungs, by the app\'s suffixes', () => {
  assert.deepEqual(RUNGS.map((r) => [r.name, r.suffix]), [['medium', '_m'], ['small', '_s']]);
});
