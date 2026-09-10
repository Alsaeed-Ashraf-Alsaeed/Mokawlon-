// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for the loaders' own logic: the slug, the date shapes, and the two
// closed vocabularies.
//
// These arrived one commit late. The rule was "each loader arrives with the
// post-load verifier that already knows what its particular wrong looks like",
// and the first loader shipped without one — which `mokawlon-40` pointed out
// is the pattern's first test, failed. The verifier is `L1` in
// `src/verifiers.mjs`; this is everything below it that a database cannot see.
//
// Nothing here touches production data. The loader has to meet real rows
// somewhere, but a test does not, and every fixture in this file is invented.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, suffix } from '../src/slug.mjs';
import { parseDate } from '../src/load/accounts.mjs';
import { REASONS, FLAGS, Quarantine } from '../src/quarantine.mjs';

const UUID = '01a08c71-a615-7ee9-a609-ac975de7bbef';

describe('the slug is a public URL, so it must not carry a phone number', () => {
  test('a number in the display name does not reach the slug', () => {
    // Not hypothetical: verifier J caught this against a real load, on slugs
    // this function generated an hour after it was written. People put their
    // number in their name, and the old sitemap published 2,513 of them.
    for (const name of ['أحمد للمقاولات 0551234567', 'مؤسسة ضحى 966551234567 القمة',
                        '0551234567', '٠٥٥١٢٣٤٥٦٧']) {
      const s = slugify(name, UUID);
      assert.doesNotMatch(s, /[0-9٠-٩]{7,}/, `${name} → ${s}`);
    }
  });

  test('a number written with spaces is still a number', () => {
    // The first version stripped runs of seven DIGITS, so «+966 55 123 4567»
    // — runs of 3, 2, 3, 4 — survived intact and went into the URL once the
    // separators became hyphens. Verifier J was catching those only by
    // accident, through a `LIKE '%966%'` that also flagged a random suffix.
    for (const name of ['مؤسسة +966 55 123 4567 للمقاولات', 'شركة ٠٥٥-١٢٣-٤٥٦٧',
                        'أحمد (055) 123-4567', '966 55 123 4567']) {
      const stem = slugify(name, UUID).replace(/-[a-z0-9]{6}$/, '');
      const digits = (stem.match(/[0-9٠-٩]/g) || []).length;
      assert.ok(digits < 7, `${name} → ${slugify(name, UUID)} kept ${digits} digits`);
    }
  });

  test('but a short number in a trade name survives, because it is a name', () => {
    // Seven digits, not four: a year or a model number is part of what a
    // business is called, and stripping it makes the URL worse for no gain.
    assert.match(slugify('Ceramic 3D', UUID), /Ceramic-3D/);
    assert.match(slugify('مؤسسة 2010 للمقاولات', UUID), /2010/);
    // Two short numbers with a space between them are «24 7», not a phone.
    assert.match(slugify('بناء 24 7', UUID), /24-7/);
  });

  test('a name that is nothing but a phone number still gets a usable slug', () => {
    assert.match(slugify('0551234567', UUID), /^مستخدم-/);
    assert.match(slugify('', UUID), /^مستخدم-/);
    assert.match(slugify(null, UUID), /^مستخدم-/);
  });

  test('the suffix is the row, so two rows never collide and one row never moves', () => {
    assert.equal(suffix(UUID), suffix(UUID));
    assert.notEqual(suffix(UUID), suffix('01a08c71-a615-7ee9-a609-ac975de7bbf0'));
    assert.match(suffix(UUID), /^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/);
  });

  test('and harakat do not become part of the URL', () => {
    assert.equal(slugify('مُحَمَّد', UUID), slugify('محمد', UUID));
  });
});

describe('the four date shapes this data actually uses', () => {
  test('a Dart toString() with no zone is read as Riyadh, not UTC', () => {
    // 41 call sites write `DateTime.now().toString()`. Reading it as UTC moves
    // every one of them three hours, which is invisible in a row and wrong in
    // a sort.
    assert.equal(parseDate('2026-07-15 19:33:53.661033'), '2026-07-15T19:33:53.661033+03:00');
  });

  test('an ISO string with a zone is taken at its word', () => {
    assert.equal(parseDate('2026-07-15T19:33:53Z'), '2026-07-15T19:33:53.000Z');
  });

  test('a Timestamp the exporter flattened', () => {
    assert.equal(parseDate({ $ts: '2026-01-01T00:00:00.000Z' }), '2026-01-01T00:00:00.000Z');
  });

  test('epoch, in seconds or milliseconds, told apart by magnitude', () => {
    assert.equal(parseDate(1789058031343), '2026-09-10T16:33:51.343Z');
    assert.equal(parseDate(1789058031), '2026-09-10T16:33:51.000Z');
  });

  test('and anything else is null, because the raw text survives beside it', () => {
    // Every table carrying a parsed date also has a `legacy_*_text` column, so
    // failing here loses nothing and guessing here loses the evidence.
    for (const v of ['', '   ', 'لا شيء', 'yesterday', null, undefined]) {
      assert.equal(parseDate(v), null, JSON.stringify(v));
    }
  });
});

describe('quarantine and flags are closed vocabularies', () => {
  test('an undeclared quarantine reason throws, and says what is available', async () => {
    const q = new Quarantine(null, null);
    await assert.rejects(() => q.add('users', 'p', 'bad_row', '', ''), (e) => {
      assert.match(e.message, /not declared in src\/quarantine\.mjs/);
      assert.match(e.message, /phone_duplicate/);
      return true;
    });
  });

  test('an undeclared flag throws too', () => {
    const q = new Quarantine(null, null);
    assert.throws(() => q.flag('looks_odd'), /not declared/);
  });

  test('the error tells you when you wanted the other one', async () => {
    // `sentinel_city` is a flag, not a reason, and reaching for it as a reason
    // is the mistake the plan itself makes. The message names the alternative
    // rather than only refusing.
    const q = new Quarantine(null, null);
    await assert.rejects(() => q.add('users', 'p', 'sentinel_city', '', ''),
      (e) => /that is flag\(\)/.test(e.message) && /sentinel_city/.test(e.message));
  });

  test('every declared reason and flag carries an instruction, not just a name', () => {
    // The point of the vocabulary is that somebody knows what to DO. A one-word
    // entry is the silent bucket with extra steps.
    for (const [k, v] of [...Object.entries(REASONS), ...Object.entries(FLAGS)]) {
      assert.ok(v.length > 60, `${k} has no instruction: ${v}`);
    }
  });

  test('the two vocabularies do not overlap', () => {
    // A word that is both would make "was this row loaded?" unanswerable from
    // the quarantine table, which is the one question it exists to answer.
    const both = Object.keys(REASONS).filter((k) => k in FLAGS);
    assert.deepEqual(both, []);
  });

  test('only quarantine counts toward the run arithmetic', () => {
    // `migration_runs_check` is `source_rows = loaded_rows + quarantined`, so a
    // flag must not increment `total` — a flagged row IS loaded, and counting
    // it twice makes the run refuse to close.
    const q = new Quarantine(null, null);
    q.flag('sentinel_city'); q.flag('city_unmapped'); q.flag('sentinel_city');
    assert.equal(q.total, 0, 'a flag was counted as a row that did not load');
    assert.equal(q.flagged, 3);
    assert.match(q.flagSummary(), /sentinel_city=2/);
  });
});
