// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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

import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { slugify, suffix } from '../src/slug.mjs';
import { parseDate } from '../src/load/accounts.mjs';
import { REASONS, FLAGS, EXPECTED, Quarantine } from '../src/quarantine.mjs';
import { NOT_YET_LOADED, NO_TRANSITION } from '../src/transitions.mjs';
import { scanSql, scanMigrations } from '../src/trigger-scan.mjs';
import { FIELDS as MODERATION } from '../src/load/moderation.mjs';
import { legacyPhotoIdFor } from '../src/load/contractors.mjs';

const UUID = '01a08c71-a615-7ee9-a609-ac975de7bbef';

/**
 * The loaders, read from the directory rather than typed.
 *
 * There were two hand-maintained copies of this list in this file, and the
 * older one — driving the `REASONS_HERE` drift test — had gone stale at three
 * of seven. So the check written to end the class of bug where a declared list
 * diverges from the code it describes was itself covering three loaders, while
 * four were correct by luck.
 *
 * The luck was real: all seven agreed when it was found. What they were lucky
 * about is the failure that already happened once, when `contractors` deleted
 * `accounts`' quarantine rows because two loaders read the same collection.
 *
 * A file whose entire purpose is ending hand-maintained lists containing two
 * of them is the sharpest version of this week's lesson available, and it
 * argues that deriving the list should be the reflex rather than the remedy.
 * (`mokawlon-40`.)
 */
const LOADERS = readdirSync(new URL('../src/load/', import.meta.url))
  .filter((f) => f.endsWith('.mjs'))
  .map((f) => f.replace(/\.mjs$/, ''))
  .sort();

describe('the slug is a public URL, so it must not carry a phone number', () => {
  test('a number in the display name does not reach the slug', () => {
    // Not hypothetical: verifier J caught this against a real load, on slugs
    // this function generated an hour after it was written. People put their
    // number in their name, and the old sitemap published 2,513 of them.
    for (const name of ['أحمد للمقاولات 0551234567', 'مؤسسة فوز 966551234567 المدنية',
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

describe('an inner join through the identity map is a silent filter', () => {
  // Demonstrated by hand against real data — `mapRows=2517, followed=2516` —
  // which is better evidence in one sense and worse in another: it happened
  // once, on a machine, and left nothing behind that fails. This is the other
  // sense. A stub stands in for the database so the test always runs.
  const stub = (answers) => ({
    query: async (text) => {
      for (const [match, rows] of answers) if (text.includes(match)) return { rows };
      return { rows: [] };
    },
  });

  test('L1 fails when a map row points at an account that is not there', async () => {
    const { accountsMatchSource } = await import('../src/verifiers.mjs');
    const r = await accountsMatchSource.run({
      dir: 'unused',
      sql: stub([
        // Two rows followed by the join…
        ['JOIN accounts a', [
          { source_path: 'users/+966550000001', id: 'a', phone: null, legacy_phone: null,
            name: '', city_id: null, location_raw: null, signed_up_as: 'customer', slug: 's' },
          { source_path: 'users/+966550000002', id: 'b', phone: null, legacy_phone: null,
            name: '', city_id: null, location_raw: null, signed_up_as: 'customer', slug: 's' },
        ]],
        // …and three map rows claiming to exist.
        ["entity = 'accounts'", [{ n: 3 }]],
      ]),
    });
    assert.equal(r.ok, false, 'a map row with no account behind it was not noticed');
    assert.match(r.detail[0], /identity-map row\(s\) point at an accounts row that is not there/);
    assert.deepEqual(r.counts, { mapRows: 3, followed: 2 });
  });

  test('L2 fails the same way for contractor profiles', async () => {
    const { contractorsMatchSource } = await import('../src/verifiers.mjs');
    const r = await contractorsMatchSource.run({
      dir: 'unused',
      sql: stub([
        ['count(*)::int n FROM contractor_profiles', [{ n: 5 }]],
        ['JOIN migration_id_map m ON m.entity_id = p.account_id', [
          { source_path: 'users/+966550000001', account_id: 'a' },
        ]],
        ["entity = 'contractor_profiles'", [{ n: 4 }]],
      ]),
    });
    assert.equal(r.ok, false);
    assert.match(r.detail[0], /contractor_profiles row that is not there/);
  });

  test('and both stay silent about it when the counts agree', async () => {
    // The guard must not be the thing that makes them fail on healthy data.
    const { accountsMatchSource } = await import('../src/verifiers.mjs');
    const r = await accountsMatchSource.run({
      dir: 'unused',
      sql: stub([['JOIN accounts a', []], ["entity = 'accounts'", [{ n: 0 }]]]),
    });
    assert.equal(r.skipped, true, 'an empty database should skip, not fail');
  });
});

describe('a re-run must not re-park what it already parked', () => {
  test('clearOpen only ever deletes reasons the loader declares', async () => {
    // `collection` is the Firestore collection, and two loaders read the same
    // one: `accounts` and `contractors` both process `users/{phone}`. Clearing
    // by collection and path alone had contractors delete accounts'
    // `phone_duplicate` rows — the register silently lost three entries,
    // inside the fix meant to stop the register filling with copies.
    const seen = [];
    const q = new Quarantine({ query: async (t, p) => { seen.push({ t, p }); return { rowCount: 0 }; } }, 'run');
    await q.clearOpen('users', ['users/+966550000001'], ['phone_duplicate']);
    assert.equal(seen.length, 1);
    assert.match(seen[0].t, /reason = ANY\(\$3\)/, 'the delete was not scoped by reason');
    assert.deepEqual(seen[0].p[2], ['phone_duplicate']);
  });

  test('and deletes nothing at all when a loader declares no reasons', async () => {
    // A loader with nothing to clear must not clear everything, which is what
    // an unscoped `ANY(NULL)` or a missing argument would quietly do.
    const q = new Quarantine({ query: async () => { throw new Error('should not query'); } }, 'run');
    assert.equal(await q.clearOpen('users', ['users/x'], []), 0);
    assert.equal(await q.clearOpen('users', ['users/x'], undefined), 0);
    assert.equal(await q.clearOpen('users', [], ['phone_duplicate']), 0);
  });

  test('it only touches rows nobody has resolved', async () => {
    // A row somebody has already worked through keeps its resolution; only the
    // open ones are replaced. Losing a resolution is worse than a duplicate.
    const seen = [];
    const q = new Quarantine({ query: async (t) => { seen.push(t); return { rowCount: 0 }; } }, 'run');
    await q.clearOpen('users', ['users/x'], ['phone_duplicate']);
    assert.match(seen[0], /resolved_at IS NULL/);
  });
});

describe('the reasons a loader declares are the reasons a loader produces', () => {
  // `REASONS_HERE` is a hand-maintained list beside the code it describes, and
  // both drift directions are silent and harmful.
  //
  // A reason produced but not declared is never cleared, so those rows
  // duplicate on every re-run — the original bug, restricted to one reason,
  // and hidden because the others keep working. A reason declared but not
  // produced deletes ANOTHER loader's rows for it on the same collection —
  // the data-loss bug that `contractors` caused to `accounts`, reintroduced.
  // `users` is read by two loaders, so that collision is available rather
  // than theoretical.
  //
  // This is the shape that has recurred most across this whole migration:
  // `complaint_stage`'s exemption claiming a REVOKE that did not exist, an
  // allowlist covering one of its two tables, a README's pin counts. Every one
  // was a list written beside what it described, correct when written.
  //
  // So it is derived rather than trusted, the way `0015_enums.test.mjs` reads
  // the Dart at run time. It has to be static: clearing happens before any
  // `add()` runs, which is exactly why the list exists and exactly why it
  // cannot be checked at run time. (`mokawlon-40`.)

  /**
   * Every reason literal passed to q.add / q.addPart in a loader's source.
   *
   * The reason is the THIRD argument, and it has to be found by splitting
   * arguments rather than by taking the first string that looks like a reason.
   * The first version did the latter and read the COLLECTION — `q.addPart(
   * 'users', …)` — reporting that `contractors` parks a reason called `users`.
   * A test that reads the wrong thing is the failure it exists to catch.
   */
  function argsOf(src, open) {
    // A hand-rolled split, because the second argument is routinely a template
    // literal containing commas, parentheses and `${}`.
    const args = [];
    let depth = 0, start = open + 1, i = open + 1, quote = null;
    for (; i < src.length; i++) {
      const c = src[i], prev = src[i - 1];
      if (quote) { if (c === quote && prev !== '\\') quote = null; continue; }
      if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) {
        if (c === ')' && depth === 0) { args.push(src.slice(start, i)); return args; }
        depth--;
      } else if (c === ',' && depth === 0) { args.push(src.slice(start, i)); start = i + 1; }
    }
    return args;
  }

  /**
   * Comments removed before scanning.
   *
   * The scan matches `q.add(` anywhere in the file, so an example inside a doc
   * comment reads as a real call. It fails loudly rather than silently, which
   * is the acceptable direction — but it means a loader's comments can never
   * illustrate the call they document, and in this codebase the comments are
   * the documentation. (`mokawlon-40`, who called it latent and not worth a
   * commit; it is three lines and it buys back the ability to explain the
   * thing being tested.)
   *
   * Strings are preserved, because a reason literal lives in one.
   */
  function stripComments(src) {
    let out = '', i = 0, quote = null;
    while (i < src.length) {
      const c = src[i], next = src[i + 1];
      if (quote) {
        out += c;
        if (c === '\\') { out += src[i + 1] ?? ''; i += 2; continue; }
        if (c === quote) quote = null;
        i++; continue;
      }
      if (c === "'" || c === '"' || c === '`') { quote = c; out += c; i++; continue; }
      if (c === '/' && next === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && next === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
      out += c; i++;
    }
    return out;
  }

  function producedBy(rawSrc, file) {
    const src = stripComments(rawSrc);
    const found = new Set();
    // `expected` too: it writes a register row and is cleared by the same
    // declaration list, so a reason it produces undeclared duplicates on every
    // re-run exactly like an `add` would.
    const call = /q\.(add|addPart|expected)\s*\(/g;
    let m;
    while ((m = call.exec(src)) !== null) {
      const open = m.index + m[0].length - 1;
      const args = argsOf(src, open);
      const third = (args[2] ?? '').trim();
      const lit = third.match(/^['"]([a-z][a-z_]{3,40})['"]$/);
      assert.ok(lit, `${file}: q.${m[1]}()'s reason argument is ${third || '(missing)'}, not a `
                   + 'literal — this test cannot verify a computed reason, so it must not be one');
      found.add(lit[1]);
    }
    return found;
  }

  for (const name of LOADERS) {
    test(`${name} declares exactly what it parks`, async () => {
      const file = `src/load/${name}.mjs`;
      const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
      const mod = await import(`../${file}`);
      const declared = new Set([...(mod.REASONS_HERE ?? []), ...(mod.APP_REASONS ?? [])]);
      const produced = producedBy(src, file);

      const undeclared = [...produced].filter((r) => !declared.has(r));
      const unproduced = [...declared].filter((r) => !produced.has(r));

      assert.deepEqual(undeclared, [],
        `${file} parks ${undeclared.join(', ')} without declaring it: those rows are never `
        + 'cleared and duplicate on every re-run');
      assert.deepEqual(unproduced, [],
        `${file} declares ${unproduced.join(', ')} without parking it: it will delete another `
        + "loader's rows for that reason on the same collection");
    });
  }

  /**
   * Every flag literal a loader raises. The name is the FIRST argument here,
   * not the third — `q.flag('sentinel_city')` — so this cannot reuse the reason
   * scanner, and getting that wrong is the mistake the reason scanner already
   * made once in the other direction.
   *
   * And the SIXTH argument of `q.addPart(…)`, which raises its flag for the
   * caller. That channel was invisible here, so a loader could raise a flag it
   * never declared: the contractors loader passed `duplicate_dropped` for a
   * repeated trade, and nobody was made to read that entry's last sentence,
   * which described only ideabooks (rev, LB-4).
   */
  function flaggedBy(rawSrc, file) {
    const src = stripComments(rawSrc);
    const found = new Set();
    const literal = (arg, what) => {
      const lit = (arg ?? '').trim().match(/^['"]([a-z][a-z_]{3,40})['"]$/);
      assert.ok(lit, `${file}: ${what} is ${(arg ?? '').trim() || '(missing)'}, not a literal`);
      found.add(lit[1]);
    };
    const call = /q\.flag\s*\(/g;
    let m;
    while ((m = call.exec(src)) !== null) {
      literal(argsOf(src, m.index + m[0].length - 1)[0], "q.flag()'s argument");
    }
    const part = /q\.addPart\s*\(/g;
    while ((m = part.exec(src)) !== null) {
      const args = argsOf(src, m.index + m[0].length - 1);
      if (args.length > 5) literal(args[5], "q.addPart()'s flag");
    }
    return found;
  }

  for (const name of LOADERS) {
    test(`${name} declares exactly what it flags`, async () => {
      // WHAT THIS BUYS, stated honestly because it is less than it looks.
      // It catches UNDECLARED use, never semantic drift — a loader that writes
      // a borrowed flag into its own `FLAGS_HERE` passes. What it forces is
      // that the name be written TWICE, in the loader, on a line beside the
      // reasons already listed there, and the second writing is where "is this
      // really the ads price flag?" gets asked. It converts a silent reuse into
      // a deliberate one.
      //
      // That is worth having because the alternative signal is weak. "A flag
      // gained a second loader" fires six times on today's code and five are
      // correct shared vocabulary — `sentinel_city` and `city_unmapped` across
      // five loaders each, `unknown_trade` across three, `contact_phone_unusable`
      // and `district_unmapped` across two, `bad_date` across two. Before it was
      // fixed, `price_is_words` was the sixth. One real hit among six is a habit,
      // not a check. (`mokawlon-3a` proposed this and measured both halves —
      // zero non-literal `q.flag()` arguments across every loader, so a source
      // scan is reliable — before I built on it.)
      //
      // The flag that made it necessary: `price_is_words` describes what happens
      // to an ADVERT and ends "Nothing to fix." Reused for a milestone amount it
      // was false in both halves while the name stayed apt, and the row loaded
      // as zero — money owed, recorded as nothing, reported as fine. A shared
      // vocabulary entry is a claim about OUTCOME, not situation, so the
      // question at a reuse site is whether its LAST sentence still holds.
      const file = `src/load/${name}.mjs`;
      const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
      const mod = await import(`../${file}`);
      const declared = new Set(mod.FLAGS_HERE ?? []);
      const raised = flaggedBy(src, file);

      const undeclared = [...raised].filter((f) => !declared.has(f));
      const unraised = [...declared].filter((f) => !raised.has(f));

      assert.deepEqual(undeclared, [],
        `${file} raises ${undeclared.join(', ')} without declaring it in FLAGS_HERE — `
        + 'add it there, and while doing so read that entry\'s last sentence and check it '
        + 'is still true of THIS loader');
      assert.deepEqual(unraised, [],
        `${file} declares ${unraised.join(', ')} in FLAGS_HERE without raising it`);
    });
  }

  test('and every declared flag is one the vocabulary knows', async () => {
    for (const name of LOADERS) {
      const mod = await import(`../src/load/${name}.mjs`);
      for (const f of (mod.FLAGS_HERE ?? [])) {
        assert.ok(FLAGS[f], `${name} declares flag '${f}', which is not in src/quarantine.mjs`);
        assert.ok(!REASONS[f], `${name} declares '${f}' as a flag and it is a reason`);
      }
    }
  });

  test('and every declared reason is one the vocabulary knows', () => {
    // A loader could otherwise declare a reason that `add()` would refuse,
    // which would look like a working clear and never match anything.
    for (const name of LOADERS) {
      const mod = LOADERS_CACHE[name];
      for (const r of [...(mod.REASONS_HERE ?? []), ...(mod.APP_REASONS ?? [])]) {
        assert.ok(r in REASONS || r in EXPECTED,
            `${name} declares '${r}', which is in neither REASONS nor EXPECTED`);
      }
    }
  });

  const LOADERS_CACHE = {};
  before(async () => {
    for (const n of LOADERS) LOADERS_CACHE[n] = await import(`../src/load/${n}.mjs`);
  });
});

describe('a verifier that passes over zero rows must still be able to fail', () => {
  // L asserts two things about engagements, and both are loops over rows that
  // exist. With none, both are empty and `ok` is true — and nothing would ever
  // change that. If engagements silently stopped being created, L would pass
  // over zero rows exactly as it does today and `engagements=0` would read as
  // the expected number it currently is. (`mokawlon-40`.)
  const stub = (answers) => ({
    query: async (text) => {
      for (const [match, rows] of answers) if (text.includes(match)) return { rows };
      return { rows: [] };
    },
  });

  test('zero engagements and zero approvals is correct, not merely empty', async () => {
    const { engagementsWellFormed } = await import('../src/verifiers.mjs');
    const r = await engagementsWellFormed.run({
      sql: stub([["FROM applications WHERE status = 'approved'", [{ engagements: 0, approved: 0 }]],
                 ['FROM reviews WHERE NOT legacy', [{ n: 0 }]],
                 ['SELECT (SELECT count(*)::int FROM engagements) AS engagements,\n', [{ engagements: 0, reviews: 0 }]]]),
    });
    assert.equal(r.ok, true);
  });

  test('an approval with no engagement fails, which is the case that was silent', async () => {
    // The trigger fires on `UPDATE OF status`, not INSERT, so a loader that
    // inserts an application already `approved` gets no engagement and no
    // error. Measured before this arm existed: 1 approved, 0 engagements.
    const { engagementsWellFormed } = await import('../src/verifiers.mjs');
    const r = await engagementsWellFormed.run({
      sql: stub([["FROM applications WHERE status = 'approved'", [{ engagements: 0, approved: 1 }]],
                 ['FROM reviews WHERE NOT legacy', [{ n: 0 }]]]),
    });
    assert.equal(r.ok, false, 'an approval that produced no engagement passed');
    assert.match(r.detail[0], /1 approved application\(s\) but 0 engagement\(s\)/);
  });

  test('and reviews with no engagements at all is called out, not assumed impossible', async () => {
    // The composite foreign key should make it unreachable. Saying so where a
    // reader can see it is cheaper than believing it.
    const { engagementsWellFormed } = await import('../src/verifiers.mjs');
    const r = await engagementsWellFormed.run({
      sql: stub([["FROM applications WHERE status = 'approved'", [{ engagements: 0, approved: 0 }]],
                 ['FROM reviews WHERE NOT legacy', [{ n: 4 }]]]),
    });
    assert.equal(r.ok, false);
    assert.match(r.detail[0], /4 non-legacy review\(s\) with no engagements/);
  });
});

describe('where a trigger fires only on UPDATE, the loader must present the transition', () => {
  // Read from the migrations rather than from a running database, so this runs
  // wherever the tests do. The migrations are the source the database is built
  // from, which is the same reason `schema-columns.mjs` reads
  // `information_schema` rather than parsing them: use whichever is the
  // authority for the question being asked. Here the question is "what does
  // this schema declare", and that is the SQL.
  const MIGRATIONS = new URL('../../db/migrations/', import.meta.url);

  const updateOnlyTriggers = () => [...scanMigrations(MIGRATIONS).values()];
  const hasOwn2 = (o, a, b) => Object.hasOwn(o, a) && Object.hasOwn(o[a], b);

  test('the migrations declare exactly the seventy-four this package knows about', () => {
    // Pinned so the next one arrives as a failure rather than as a surprise in a
    // loader six weeks from now. The sixth planned one, `uploads`, arrived that
    // way (0304), and `accounts_poster_first_name` (0318) and
    // `accounts_city_reaches_portfolio` (0335) and `report_closed_lets_held_photos_go` (0370), and the moderators' notices again of a project and a verification (0373), and the void of an open deal proposal (0396), and its goods twin with the goods counter's edit (0413), and the chats that close with their advert with the goods deal's reopening (0447), and the notices of «محجوز» and of a saved advert or project leaving the board or coming back (0468, 0471, 0472), and of a saved contractor leaving the directory or coming back (0476), and the Nafath guards of an owner's put-back (0498), and a milestone's offered end that goes with its dates (0503), and a closed quote's frozen terms (0510), and a hire that waits for the customer's answers (0515), and an offer a block ended that stays closed (0525), and a good's sold amount that starts again when it leaves «تم البيع» (0553), and the record of an account's deletion (0577), which have no transition to present. Written out, never read from transitions.mjs, and a
    // trigger at a time with its function: the set was seven tables when it was
    // the triggers written `UPDATE OF`, a second on one table invisible
    // (LB-6f F1), and a transition written with `WHEN` outside it (F2).
    const found = updateOnlyTriggers().map(({ table, trigger, fn }) => `${table}.${trigger} ${fn}`).sort();
    assert.deepEqual(found, [
      'account_consents.account_consents_append_only deny_change',
      'account_moderation.account_moderation_append_only deny_change',
      'accounts.accounts_city_reaches_portfolio trg_accounts_city_reaches_portfolio',
      'accounts.accounts_deletion_recorded trg_accounts_deletion_recorded',
      'accounts.accounts_email_unverified trg_accounts_email_unverified',
      'accounts.accounts_poster_first_name trg_poster_first_name',
      'accounts.accounts_rename_unverifies trg_accounts_rename_unverifies',
      'accounts.accounts_saved_tells trg_saved_contractor_tells_savers',
      'accounts.accounts_touch touch_updated_at',
      'app_config.app_config_touch touch_updated_at',
      'app_version.app_version_touch touch_updated_at',
      'applications.application_approval trg_application_approval',
      'applications.applications_answer_first trg_applications_answer_first',
      'applications.applications_block_closed_stays trg_applications_block_closed_stays',
      'applications.applications_closed_terms trg_applications_closed_terms',
      'applications.applications_hired_terms trg_applications_hired_terms',
      'applications.applications_lost_to_hire_follows trg_applications_lost_to_hire_follows',
      'applications.applications_moderator_cancelled_stays trg_applications_moderator_cancelled_stays',
      'applications.applications_refile_needs_nafath trg_needs_nafath',
      'applications.applications_touch touch_updated_at',
      'applications.applications_visit_needs_nafath trg_needs_nafath',
      'complaint_counters.complaint_counters_forward_only complaint_counter_guard',
      'complaint_evidence.complaint_evidence_append_only complaint_evidence_change_guard',
      'complaint_timeline.complaint_timeline_append_only deny_change',
      'complaints.complaints_immutable_intake complaints_guard',
      'complaints.complaints_touch touch_updated_at',
      'content_views.content_views_frozen trg_content_views_frozen',
      'contractor_profiles.contractor_profiles_touch touch_updated_at',
      'engagements.engagement_ends_open_asks trg_engagement_ends_open_asks',
      'engagements.engagement_parties_frozen trg_engagement_parties_frozen',
      'ideabooks.ideabooks_touch touch_updated_at',
      'listing_reviews.listing_reviews_rating_delta_edit trg_rating_delta',
      'listings.listings_chats_follow trg_advert_chats_follow',
      'listings.listings_met_wish_stays_closed trg_listings_met_wish_stays_closed',
      'listings.listings_reopen_deals trg_listings_reopen_deals',
      'listings.listings_republish_needs_nafath trg_needs_nafath',
      'listings.listings_reserved_tells trg_advert_reserved_tells',
      'listings.listings_saved_tells trg_saved_advert_tells_savers',
      'listings.listings_sold_round_resets trg_listings_sold_round_resets',
      'listings.listings_tell_moderators_again trg_submission_tells_moderators',
      'listings.listings_touch touch_updated_at',
      'listings.listings_void_deals trg_listings_void_deals',
      'messages.messages_immutable trg_messages_immutable',
      'messages.messages_withdrawn trg_messages_withdrawn',
      'milestones.milestones_offered_end_follows trg_milestones_offered_end_follows',
      'negotiation_rounds.negotiation_rounds_append_only deny_change',
      'plan_stage_events.plan_stage_events_append_only deny_change',
      'project_plans.project_plans_touch touch_updated_at',
      'properties.properties_chats_follow trg_advert_chats_follow',
      'properties.properties_met_wish_stays_closed trg_properties_met_wish_stays_closed',
      'properties.properties_reopen_deals trg_properties_reopen_deals',
      'properties.properties_republish_needs_nafath trg_needs_nafath',
      'properties.properties_reserved_tells trg_advert_reserved_tells',
      'properties.properties_saved_tells trg_saved_advert_tells_savers',
      'properties.properties_tell_moderators_again trg_submission_tells_moderators',
      'properties.properties_touch touch_updated_at',
      'properties.properties_void_deals trg_properties_void_deals',
      'property_reviews.property_reviews_rating_delta_edit trg_rating_delta',
      'reports.report_closed_lets_held_photos_go trg_report_closed_lets_held_photos_go',
      'requests.requests_chats_follow trg_advert_chats_follow',
      'requests.requests_republish_needs_nafath trg_needs_nafath',
      'requests.requests_saved_tells trg_saved_project_tells_savers',
      'requests.requests_tell_moderators_again trg_submission_tells_moderators',
      'requests.requests_touch touch_updated_at',
      'reviews.reviews_rating_delta_edit trg_rating_delta',
      'reviews.reviews_reply trg_reviews_reply',
      'schedule_rounds.schedule_rounds_append_only deny_change',
      'sessions.sessions_revoke_elevations trg_sessions_revoke_elevations',
      'sponsored_ads.sponsored_ads_republish_needs_nafath trg_needs_nafath',
      'sponsored_ads.sponsored_ads_tell_moderators_again trg_submission_tells_moderators',
      'sponsored_ads.sponsored_ads_touch touch_updated_at',
      'uploads.uploads_held_stays trg_uploads_held_stays',
      'verification_requests.verification_requests_tell_moderators_again trg_submission_tells_moderators',
      'verification_requests.verification_requests_touch touch_updated_at',
    ], 'the set of triggers that fire on UPDATE and never on INSERT changed; src/transitions.mjs needs to '
      + 'say what to do about the new one before a loader touches that table');
  });

  test('every such trigger is loaded by transition, named as not yet loaded, or excused for what its function does', async () => {
    const loaders = {};
    // The derived list, not a fourth copy. This was a hardcoded four when the
    // other two were consolidated, and it is why `messages` reported "no
    // loader writes it yet" the moment `chats` started writing it.
    for (const n of LOADERS) loaders[n] = await import(`../src/load/${n}.mjs`);

    for (const { table, trigger, fn } of updateOnlyTriggers()) {
      // Declared with its reason as having nothing to present on load (src/transitions.mjs), for what
      // ITS function does: re-pointed at another, it is not excused.
      if (hasOwn2(NO_TRANSITION, table, trigger)) {
        assert.equal(NO_TRANSITION[table][trigger].fn, fn,
          `${table}.${trigger} is excused for what ${NO_TRANSITION[table][trigger].fn} does, but runs ${fn}`);
        continue;
      }
      const owner = Object.entries(loaders).find(([, m]) => (m.targets ?? []).includes(table));
      if (owner) {
        const [name, mod] = owner;
        assert.ok(Object.hasOwn(mod.TRANSITIONS ?? {}, table) && mod.TRANSITIONS[table].includes(trigger),
          `${name} writes ${table}, which has a trigger that fires on UPDATE and never on INSERT (${trigger}), `
          + `but does not declare it in TRANSITIONS. Inserting at the final state skips the trigger silently.`);
      } else {
        assert.ok(hasOwn2(NOT_YET_LOADED, table, trigger),
          `${table} has a trigger that fires on UPDATE and never on INSERT (${trigger}) and no loader writes `
          + 'it yet — say so in src/transitions.mjs with what the loader will have to do, or this becomes a '
          + 'surprise when somebody writes it');
      }
    }
  });

  test('and nothing is planned for, or excused from, a transition that the migrations no longer declare', async () => {
    // An exemption outliving its trigger would excuse whatever trigger lands on that table next; a plan
    // outliving its trigger describes a hazard that is gone.
    const declared = new Set(updateOnlyTriggers().map(({ table, trigger }) => `${table}.${trigger}`));
    const named = [];
    for (const [table, byTrigger] of Object.entries(NO_TRANSITION)) for (const t of Object.keys(byTrigger)) named.push(`${table}.${t}`);
    for (const [table, byTrigger] of Object.entries(NOT_YET_LOADED)) for (const t of Object.keys(byTrigger)) named.push(`${table}.${t}`);
    for (const n of LOADERS) {
      const { TRANSITIONS = {} } = await import(`../src/load/${n}.mjs`);
      assert.ok(!Array.isArray(TRANSITIONS), `${n} declares TRANSITIONS by table; key it by table and trigger`);
      for (const [table, triggers] of Object.entries(TRANSITIONS)) for (const t of triggers) named.push(`${table}.${t}`);
    }
    assert.deepEqual(named.filter((k) => !declared.has(k)), [],
      'named in src/transitions.mjs or a loader\'s TRANSITIONS, but the migrations declare no such trigger');
    assert.deepEqual(named.filter((k, i) => named.indexOf(k) !== i), [],
      'named twice: a plan and an excuse for the same trigger, or two plans');
  });

  test('and nothing sits on the not-yet-loaded list once a loader targets it', async () => {
    // The list shrinks by itself. A table that has a loader and is still
    // described as unwritten is a stale note, which is the thing this whole
    // package keeps finding.
    const loaders = [];
    for (const n of LOADERS) loaders.push(await import(`../src/load/${n}.mjs`));
    for (const table of Object.keys(NOT_YET_LOADED)) {
      const owner = loaders.find((m) => (m.targets ?? []).includes(table));
      assert.ok(!owner, `${table} is described as not yet loaded, but a loader targets it`);
    }
  });
});

describe('the trigger scanner survives the ways DDL actually gets written', () => {
  // Four formattings, because the scanner is a regex over text and the thing
  // it guards is the rule that keeps loaders from skipping triggers. It has
  // already been wrong once — an uppercase-only class found nothing and
  // reported all four triggers had vanished — and the dangerous direction is
  // the silent one. (`mokawlon-40` tested exactly these.)
  const one = (sql) => [...scanSql(sql).values()].map(({ table, trigger, fn }) => [table, trigger, fn]);

  test('uppercase, one line', () => {
    assert.deepEqual(one(
      'CREATE TRIGGER plan_stage_move BEFORE UPDATE OF status ON plan_stages FOR EACH ROW EXECUTE FUNCTION f()'),
      [['plan_stages', 'plan_stage_move', 'f']]);
  });

  test('split across lines, the way this schema writes them', () => {
    assert.deepEqual(one(
      'CREATE TRIGGER reviews_reply BEFORE UPDATE OF reply\n  ON reviews\n  FOR EACH ROW\n  EXECUTE FUNCTION trg_reviews_reply();'),
      [['reviews', 'reviews_reply', 'trg_reviews_reply']]);
  });

  test('schema-qualified names the TABLE and the FUNCTION, not the schema', () => {
    assert.deepEqual(one(
      'CREATE TRIGGER t AFTER UPDATE OF deleted_at ON public.messages FOR EACH ROW EXECUTE FUNCTION public.f()'),
      [['messages', 't', 'f']], 'the schema was captured instead of the table or the function');
  });

  test('lowercase DDL is seen — the silent miss', () => {
    // Without the `i` flag this returns nothing, the expected set still has
    // exactly four entries, and the test reports the list complete while never
    // having seen the fifth.
    assert.deepEqual(one(
      'create trigger t after update of status on plan_stages for each row execute procedure f()'),
      [['plan_stages', 't', 'f']]);
  });

  test('a plain UPDATE, a WHEN alone and DELETE OR UPDATE are in the set — the catalogue\'s, not a spelling', () => {
    // Each fires on UPDATE and never on INSERT, and a final-state insert skips each exactly as it skips
    // an `UPDATE OF`. The set was the ones written `UPDATE OF` (LB-6f F2).
    assert.deepEqual(one(
      'CREATE TRIGGER a BEFORE UPDATE ON t FOR EACH ROW EXECUTE FUNCTION f();\n'
      + 'CREATE TRIGGER b AFTER UPDATE ON t FOR EACH ROW WHEN (OLD.s IS DISTINCT FROM NEW.s) EXECUTE FUNCTION g();\n'
      + 'CREATE TRIGGER c BEFORE DELETE OR UPDATE ON t FOR EACH ROW EXECUTE FUNCTION h();'),
      [['t', 'a', 'f'], ['t', 'b', 'g'], ['t', 'c', 'h']]);
  });

  test('two on one table are two — the plan is a trigger\'s, not its table\'s', () => {
    // Keyed by table, the second overwrote the first (LB-6f F1).
    assert.deepEqual(one(
      'CREATE TRIGGER a AFTER UPDATE OF s ON t FOR EACH ROW EXECUTE FUNCTION f();\n'
      + 'CREATE TRIGGER b AFTER UPDATE OF r ON t FOR EACH ROW EXECUTE FUNCTION g();'),
      [['t', 'a', 'f'], ['t', 'b', 'g']]);
  });

  test('every spelling Postgres creates one under is seen: OR REPLACE, and CONSTRAINT', () => {
    assert.deepEqual(one(
      'CREATE OR REPLACE TRIGGER a AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION f();\n'
      + 'CREATE CONSTRAINT TRIGGER b AFTER UPDATE ON t DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION g();'),
      [['t', 'a', 'f'], ['t', 'b', 'g']]);
  });

  test('and in order: a later DROP, or a redefinition that fires on INSERT too, takes it out', () => {
    // As it takes it out of the database. 0277 drops and recreates one, which this must not lose.
    assert.deepEqual(one(
      'CREATE TRIGGER a AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION f();\n'
      + 'CREATE TRIGGER b AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION g();\n'
      + 'CREATE TRIGGER c AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION h();\n'
      + 'DROP TRIGGER a ON t;\n'
      + 'DROP TRIGGER IF EXISTS b ON public.t;\n'
      + 'CREATE TRIGGER b AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION g2();\n'
      + 'DROP TRIGGER c ON t;\n'
      + 'CREATE TRIGGER c AFTER INSERT OR UPDATE ON t FOR EACH ROW EXECUTE FUNCTION h();'),
      [['t', 'b', 'g2']]);
  });

  test('and prose is not code: a trigger named in a comment is neither added nor dropped', () => {
    // A comment reading «DROP TRIGGER real_one ON t» removed a real trigger, and one naming a
    // `CREATE TRIGGER` with no EXECUTE ran on into the next real one and took its name (the reviewer's
    // T-2 F4). And a `/*` inside a `--` line — `generated/*.ts` is one in this schema — opens nothing.
    assert.deepEqual(one(
      'CREATE TRIGGER real_one AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION f();\n'
      + '-- the old DROP TRIGGER real_one ON t is gone\n'
      + '-- CREATE TRIGGER ghost AFTER UPDATE ON g, which nobody wrote\n'
      + '/* CREATE TRIGGER boxed AFTER UPDATE ON b FOR EACH ROW EXECUTE FUNCTION h(); */\n'
      + '-- the models in webapp/src/lib/generated/*.ts\n'
      + 'CREATE TRIGGER next_one AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION g();\n'
      + '-- and a closing */ in a line comment closes nothing'),
      [['t', 'real_one', 'f'], ['t', 'next_one', 'g']]);
  });

  test('and one statement is all a definition spans: a CREATE with no EXECUTE takes no other\'s name', () => {
    assert.deepEqual(one(
      'CREATE TRIGGER ghost AFTER UPDATE ON g;\n'
      + 'CREATE TRIGGER real_one AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION f();'),
      [['t', 'real_one', 'f']]);
  });

  test('and a trigger that also fires on INSERT is not one of these', () => {
    // The whole rule is about triggers a loader can skip by inserting the end
    // state. One that fires on INSERT cannot be skipped that way.
    assert.deepEqual(one(
      'CREATE TRIGGER t AFTER INSERT OR UPDATE OF status ON listings FOR EACH ROW EXECUTE FUNCTION f()'), []);
    assert.deepEqual(one(
      'CREATE TRIGGER t BEFORE INSERT ON applications FOR EACH ROW EXECUTE FUNCTION f()'), []);
  });
});

describe('every loader has something checking what it wrote', () => {
  // The arithmetic gate and the runner's independent count cover every loader,
  // so no row goes missing. What they cannot see is whether a loaded row holds
  // the SOURCE's values — a loader that wrote the name into the wrong column
  // satisfies both perfectly. `L1` and `L2` were written for exactly that,
  // after it was raised about `contractors`.
  //
  // Then four more loaders arrived without one. `listings` is the largest and
  // has the most transformation in it — `legacy_contact_phone`, a generated
  // price, the `goods` lineage — and therefore the most surface for a mapping
  // to be quietly wrong. `sponsored_ads` had nothing looking at it at all.
  //
  // So this is the same move as `REASONS_HERE` and the trigger set: turn
  // "remember to write the verifier" into a failing test. A loader may be
  // exempt for a STATED reason — `engagements` is, because it loads nothing —
  // it just must not be exempt by nobody noticing. (`mokawlon-40`.)

  test('every loader is verified, or says why it is not', async () => {
    const { DB_VERIFIERS } = await import('../src/verifiers.mjs');
    const { NO_FIDELITY_VERIFIER } = await import('../src/transitions.mjs');
    const covered = new Set(DB_VERIFIERS.flatMap((v) => v.covers ?? []));

    const missing = [];
    for (const name of LOADERS) {
      if (covered.has(name)) continue;
      if (name in NO_FIDELITY_VERIFIER) continue;
      missing.push(name);
    }
    assert.deepEqual(missing, [],
      `these loaders write rows nothing compares against their source: ${missing.join(', ')}. `
      + 'Write a verifier and name it in `covers`, or put the loader in '
      + 'NO_FIDELITY_VERIFIER with the reason.');
  });

  test('and every ENTITY a loader maps is verified, not just the loader', async () => {
    // `covers` is loader-level, and a loader can map more than one entity.
    //
    // `requests` maps `requests` and `applications`; L3 declared
    // `entity: 'requests'` and the loader-level test was satisfied, while ten
    // quotes carried unchecked prices. `chats` maps `conversations` and
    // `messages`; L8 drives off the first, and fourteen message bodies and
    // senders were compared against nothing. Fixing each instance leaves the
    // third to arrive the same way, so this is the entity-level version.
    // (`mokawlon-40`, who found the second and named the class.)
    //
    // The other half lives in `load.mjs`: a loader that maps an entity it did
    // not declare fails the run. So the declaration cannot drift below the code
    // and this cannot pass by a loader quietly mapping less.
    const { DB_VERIFIERS } = await import('../src/verifiers.mjs');
    const { NO_FIDELITY_VERIFIER } = await import('../src/transitions.mjs');
    // A verifier claims one entity with `entity`, or several with `entities` —
    // the link tables are seven near-identical checks that are one verifier.
    const verified = new Set(
      DB_VERIFIERS.flatMap((v) => v.entities ?? (v.entity ? [v.entity] : [])));

    const unverified = [];
    for (const name of LOADERS) {
      if (name in NO_FIDELITY_VERIFIER) continue;
      const mod = await import(`../src/load/${name}.mjs`);
      for (const e of (mod.entities ?? [])) {
        if (!verified.has(e)) unverified.push(`${name} maps ${e}`);
      }
    }
    assert.deepEqual(unverified, [],
      'these entities are written to the database and compared against their source by '
      + `nothing:\n  ${unverified.join('\n  ')}\n`
      + '  A verifier claims an entity with `entity: \'<name>\'`, which is also what its '
      + 'identity-map join uses — so claiming it and checking it are the same act.');
  });

  test('and nothing is exempt that already has a verifier', async () => {
    // The list shrinks by itself, like NOT_YET_LOADED.
    const { DB_VERIFIERS } = await import('../src/verifiers.mjs');
    const { NO_FIDELITY_VERIFIER } = await import('../src/transitions.mjs');
    const covered = new Set(DB_VERIFIERS.flatMap((v) => v.covers ?? []));
    const stale = Object.keys(NO_FIDELITY_VERIFIER).filter((n) => covered.has(n));
    assert.deepEqual(stale, [], `${stale.join(', ')} is excused and also verified`);
  });

  test('every verifier claims loaders that exist', async () => {
    const { DB_VERIFIERS } = await import('../src/verifiers.mjs');
    for (const v of DB_VERIFIERS) {
      for (const n of v.covers ?? []) {
        assert.ok(LOADERS.includes(n), `${v.id} claims to cover '${n}', which is not a loader`);
      }
    }
  });
});

describe('no backtick inside embedded SQL, because it ends the template literal', () => {
  // This has broken the build six times: `SyntaxError: missing ) after argument
  // list`, always from a backtick in a SQL comment inside a JS template
  // literal. Every query in this package is embedded that way, and the habit
  // of quoting identifiers in prose is the same habit that writes them in
  // comments — so it recurs, and it recurs at IMPORT time, which means the
  // failure is a stack trace rather than a test.
  //
  // The fix is not care. It is a check. (`mokawlon-40` proposed it after the
  // fifth; this is the sixth.)
  const files = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      const at = new URL(`${f.name}${f.isDirectory() ? '/' : ''}`, dir);
      if (f.isDirectory()) walk(at);
      else if (f.name.endsWith('.mjs')) files.push(at);
    }
  };
  walk(new URL('../src/', import.meta.url));

  // `load.mjs`, `verify.mjs`, `export.mjs` and `profile.mjs` are SCRIPTS, not
  // modules: importing one runs it. The first version of this test imported
  // every file and spent forty seconds executing the entire ETL before
  // failing, which is a test that does the thing it is meant to be checking.
  //
  // There is no list of them any more, and that is the fix rather than an
  // omission: the rule is that nothing is executed to find out whether it
  // parses, and a list of which files deserve the safe tool is a list that can
  // be wrong by one. It was — `reconcile.mjs` reads two files at module scope
  // and was not on it.

  test('every module parses at all', async () => {
    // `--check` FOR EVERY MODULE, and the entry-point distinction is gone.
    //
    // It was `import(f.href)` for ordinary modules and `--check` only for the
    // entry points, with the comment below explaining why: `--check` compiles
    // WITHOUT EXECUTING. Somebody noticed the entry points have top-level side
    // effects and gave them the right tool; `reconcile.mjs` has them too and
    // nobody noticed, so it got the tool that cannot tell "does not parse" from
    // "threw while running".
    //
    // On a clean checkout that is a red suite with the wrong cause printed:
    // `reconcile.mjs` read two untracked files at module scope, so `import()`
    // threw ENOENT and the test said `reconcile.mjs does not parse`. It parses.
    // (`mokawlon-90`, who ran the suite in a fresh worktree — 80 of 82 — which
    // is what a runner sees and what nobody had looked at.)
    //
    // The list of files the right tool applied to was simply wrong by one, and
    // a list that has to be right is the thing this repository keeps replacing
    // with a rule. The rule is: never execute a module to find out whether it
    // parses.
    const { execFileSync } = await import('node:child_process');
    for (const f of files) {
      assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', f.pathname]),
                          `${f.pathname} does not parse`);
    }
  });

  test('and no SQL comment inside a template literal carries one', () => {
    // The specific shape, named so the failure says what to do rather than
    // where it broke. A `--` comment line inside a backtick-delimited string
    // that itself contains a backtick is the exact bug.
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      let inTemplate = false;
      let line = 0;
      for (const l of src.split('\n')) {
        line++;
        const ticks = (l.match(/`/g) || []).length;
        const trimmed = l.trim();
        if (inTemplate && trimmed.startsWith('--') && ticks > 0) {
          assert.fail(`${f.pathname.split('/').pop()}:${line} — a backtick inside an embedded `
            + 'SQL comment ends the template literal. Write the identifier without quoting it.');
        }
        if (ticks % 2 === 1) inTemplate = !inTemplate;
      }
    }
  });
});

describe('a migrated scan is tied to its request only where the scan’s own run wrote last', () => {
  // `verification_queue` shows a scan only beside the submission it read
  // (`mokawlon-e6`), and the export never says which one that was. What it does
  // say is who wrote last: a contractor can only write `pending`, and a
  // moderator must sign. Strong evidence rather than proof; the loader says why.
  const tie = (data) => MODERATION.verification_documents.scan_submissions(data);

  test('decided by the run that made the scan: tied', () => {
    assert.equal(tie({ documentScanned: true, documentMatches: false, status: 'rejected' }), 1);
    assert.equal(tie({ documentScanned: true, documentMatches: true, status: 'verified' }), 1);
  });

  test('still pending, decided by a moderator, or never scanned: not tied', () => {
    assert.equal(tie({ documentScanned: true, documentMatches: true, status: 'pending' }), null);
    assert.equal(tie({ documentScanned: true, documentMatches: true, status: 'verified',
                       decidedBy: 'a moderator' }), null);
    assert.equal(tie({ status: 'rejected' }), null);
  });

  test('a scan that never ran is not a scan, and ties nothing', () => {
    // The live function writes `documentScanned: false, documentScanNote:
    // 'not scanned'` when it skipped the scan (`mokawlon-e6`).
    const skipped = { documentScanned: false, documentMatches: null, documentScanNote: 'not scanned',
                      status: 'rejected', submittedAt: '2026-07-15 19:33:53.661033' };
    const f = MODERATION.verification_documents;
    assert.deepEqual([f.scanned_at(skipped), f.scan_ok(skipped), f.scan_matched(skipped),
                      f.scan_note(skipped), f.scan_submissions(skipped)], [null, null, null, '', null]);
  });

  test('a scan that failed has no answer, whatever the live write carried', () => {
    const failed = { documentScanned: false, documentMatches: false, documentScanNote: 'no text found',
                     status: 'pending', submittedAt: '2026-07-15 19:33:53.661033' };
    const f = MODERATION.verification_documents;
    assert.equal(f.scan_ok(failed), false);
    assert.equal(f.scan_matched(failed), null, 'a failure was loaded as "the number is not there"');
    assert.ok(f.scanned_at(failed), 'a scan that ran lost its time');
  });
});

describe('a photograph keeps the address the old site gave it', () => {
  // `/ideas/{id}` on the live site is `encodeURIComponent(imageUrl.trim())` —
  // `photoIdFor` in `webapp/src/lib/models/idea.ts`. A project entry has no id
  // of its own, so there is nothing in the export to carry and the rule has to
  // be reproduced. Reproduced rules go stale, which is what the pin below is
  // for.
  const FIREBASE =
    'https://firebasestorage.googleapis.com/v0/b/m/o/images%2Fa.jpg?alt=media';

  test('THE TWO DEFINITIONS ARE PINNED AGAINST EACH OTHER', () => {
    // Read from the webapp's source, not from our own import: the failure this
    // catches is `photoIdFor` changing on the other side of the repo, which no
    // test of our own copy could ever see. If this reds, the live addresses
    // changed and `legacyPhotoIdFor` has to follow — do not just update the
    // literal.
    const src = readFileSync(
      new URL('../../../webapp/src/lib/models/idea.ts', import.meta.url), 'utf8');
    // MATCHED GLOBALLY, AND THERE MUST BE EXACTLY ONE. `.exec` returns the FIRST
    // match, so a second declaration — a deprecated `photoIdFor` kept through a
    // transition — would be pinned instead of the live one and this test would
    // pass while the real definition drifted. That is the only false-NEGATIVE
    // path in this pin (`mokawlon-3a`); every other way it can go wrong reds,
    // because `ok(found.length === 1)` runs before the equality.
    const found = [...src.matchAll(
      /export const photoIdFor = \(imageUrl: string\): string =>\s*([^;]+);/g)];
    assert.equal(found.length, 1,
      `expected exactly one photoIdFor declaration, found ${found.length} — `
      + 'a second one means this pin may be reading the wrong definition');
    assert.equal(found[0][1].trim(), 'encodeURIComponent(imageUrl.trim())',
      'the webapp changed how it addresses a photograph; the ETL still mints the old form');
  });

  test('A FIREBASE URL IS ESCAPED TWICE, which is the whole difficulty', () => {
    // The object path already carries `%2F`; encoding the URL escapes the `%`
    // again. A router that decodes the segment hands back one `%2F` — one decode
    // short of the URL and one past the id — and decoding again produced a
    // literal `/`, matched no photo, and 404'd every idea page on the live site.
    const id = legacyPhotoIdFor(FIREBASE);
    assert.ok(id.includes('%252F'), 'the double escape was lost, so the address is not the live one');
    assert.equal(decodeURIComponent(id), FIREBASE, 'one decode does not return the URL');
  });

  test('it trims, because photoIdFor trims', () => {
    assert.equal(legacyPhotoIdFor(`  ${FIREBASE}  `), legacyPhotoIdFor(FIREBASE),
      'stray whitespace mints an address that matches no live link');
  });

  test('AN ENTRY WITH NO IMAGE GETS NULL, never the empty string', () => {
    // It never had a page — the gallery skipped it. `''` would be the same
    // non-address on every such row, so `/ideas/` could resolve to a photograph,
    // and those rows would enter a partial index built on NOT NULL.
    for (const nothing of ['', '   ', null, undefined]) {
      assert.equal(legacyPhotoIdFor(nothing), null,
        `an entry with ${JSON.stringify(nothing)} for an image was given an address`);
    }
  });
});

// BD (owner, 19 September 2026): an undated work photograph loads with a fixed OLD date, so
// it sorts after every dated one, never the load's now(), which led the gallery.
test('an undated portfolio photograph loads at 1 January 2000 Riyadh, never at the load time', async () => {
  const { UNDATED_PHOTO_AT } = await import('../src/load/contractors.mjs');
  assert.equal(new Date(UNDATED_PHOTO_AT).toISOString(), '1999-12-31T21:00:00.000Z');
  const src = readFileSync(new URL('../src/load/contractors.mjs', import.meta.url), 'utf8');
  const insert = src.slice(src.indexOf('INSERT INTO contractor_portfolio'), src.indexOf('counts.comments'));
  assert.match(insert, /coalesce\(\$7::timestamptz, \$9::timestamptz\)/, 'the fallback is not the fixed date');
  assert.match(insert, /UNDATED_PHOTO_AT\]\);/, 'the fixed date is not the ninth parameter');
  assert.ok(!/now\(\)/.test(insert), 'an undated photograph falls back to the load time');
});
