// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `src/verifiers.mjs`.
//
// Every test here breaks the data in the exact way its verifier exists to
// catch, and asserts the verifier goes red. That is the whole point of the
// file: a check nobody has seen fail is a check that agrees with you, and this
// package's job is to notice when a load is wrong — which means each of these
// has to be shown noticing something.
//
// The green case is asserted too, because a verifier that fails on everything
// also never tells you anything.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { digest, canonical, complaintDigest, shape } from '../src/canonical.mjs';
import { scanMigrations } from '../src/trigger-scan.mjs';
import { exportComplete, exportIntact, complaintsRecompute, goodsAccountedFor,
         sourceParity, noPhoneInSlugs, applicationsMatchSource,
         triggersAsExpected, analyticsValueCarriesNumber,
         cataloguePairsExist } from '../src/verifiers.mjs';

let dir;
before(() => { dir = mkdtempSync(join(tmpdir(), 'mk-verify-')); });
after(() => rmSync(dir, { recursive: true, force: true }));

/** Writes a collection the way `export.mjs` does, digest and all. */
function writeCollection(name, docs) {
  const lines = docs.map((d) => {
    const doc = { path: d.path, id: d.id, data: d.data };
    return canonical({ ...doc, digest: digest(doc) });
  });
  writeFileSync(join(dir, `${name.replace(/[*/]/g, '_')}.jsonl`), lines.join('\n') + '\n');
  return docs.length;
}
function writeManifest(counts, server = null) {
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
    collections: Object.fromEntries(Object.entries(counts).map(([k, n]) => [k, {
      count: n, serverCount: server === null ? n : (server[k] ?? n),
    }])),
  }));
}

const good = (phone, date, over = {}) => ({
  path: `users/${phone}/goods/${date}`, id: date,
  data: { phone, date, name: 'مادة', price: '100', wasLargeEquipment: false, ...over },
});
const listing = (slug, over = {}) => ({
  path: `listings/${slug.replace(/\W/g, '')}`, id: slug.replace(/\W/g, ''),
  data: { legacySlug: slug, title: 'مادة', ...over },
});
const complaint = (over = {}) => ({
  path: 'complaints/MK-2026-000001', id: 'MK-2026-000001',
  data: { complainantName: 'سعد', complainantPhone: '+966550000000', complainantEmail: '',
          category: 'ad', subject: 'موضوع', details: 'تفاصيل كافية عن الشكوى هنا.',
          reference: '', againstPhone: '', ...over },
});

describe('A — a file that lost rows is not a file that is intact', () => {
  test('green when the manifest and the file agree', () => {
    writeCollection('things', [good('+966550000001', '2026-01-01')]);
    writeManifest({ things: 1 });
    assert.equal(exportComplete.run({ dir }).ok, true);
  });

  test('red when the file is short, even though every remaining row is perfect', () => {
    // The failure this exists for: a write that stopped early. Every digest in
    // the truncated file still verifies, so `exportIntact` is green on it —
    // which is why the count is a separate check rather than a field on that one.
    writeCollection('things', [good('+966550000001', '2026-01-01')]);
    writeManifest({ things: 2 });
    const r = exportComplete.run({ dir });
    assert.equal(r.ok, false, 'a collection missing half its rows passed');
    assert.match(r.detail[0], /manifest 2, file 1/);
    assert.equal(exportIntact.run({ dir }).ok, true,
      'the digest check should NOT catch this — that is why A exists');
  });
});

describe('F — a document that was edited after export', () => {
  test('green on an untouched export', () => {
    writeCollection('things', [good('+966550000001', '2026-01-01')]);
    writeManifest({ things: 1 });
    assert.equal(exportIntact.run({ dir }).ok, true);
  });

  test('red when one character of one document changed', () => {
    // Not a hypothetical: the export is a file on a disk that people and
    // scripts can open, and it is the input to every loader. "These are the
    // bytes Firestore gave us" is the assumption everything downstream rests on.
    const doc = good('+966550000001', '2026-01-01');
    const line = canonical({ path: doc.path, id: doc.id, data: doc.data,
                             digest: digest({ path: doc.path, id: doc.id, data: doc.data }) });
    const tampered = line.replace('"price":"100"', '"price":"999"');
    assert.notEqual(tampered, line, 'the test did not actually change anything');
    writeFileSync(join(dir, 'things.jsonl'), tampered + '\n');
    writeManifest({ things: 1 });
    const r = exportIntact.run({ dir });
    assert.equal(r.ok, false, 'an edited document verified against its own digest');
    assert.match(r.detail[0], /recorded .*, recomputed /);
  });
});

describe('D — a complaint whose digest cannot be computed', () => {
  test('green when the intake is complete', () => {
    writeCollection('complaints', [complaint()]);
    writeManifest({ complaints: 1 });
    assert.equal(complaintsRecompute.run({ dir }).ok, true);
  });

  test('red when a field the digest is made of is missing', () => {
    // `complaint_digest()` hashes eight fields. A row missing one of them
    // cannot be shown to be the complaint that was filed, and the register is
    // the one table whose rows are evidence — REGA asks for it.
    writeCollection('complaints', [complaint({ details: undefined })]);
    writeManifest({ complaints: 1 });
    const r = complaintsRecompute.run({ dir });
    assert.equal(r.ok, false, 'a complaint with no details produced a digest anyway');
    assert.match(r.detail[0], /missing details/);
  });

  test('and the digest matches the SQL definition, not a paraphrase of it', () => {
    // `0130_complaints.sql:436` — sha256 over eight fields joined by newlines,
    // NOT a hash of the document. Pinned with a fixture so a change to either
    // side has to be deliberate.
    assert.equal(
      complaintDigest({ name: 'a', phone: 'b', email: 'c', category: 'ad',
                        subject: 'e', details: 'f', reference: 'g', against: 'h' }),
      // sha256 of "a\nb\nc\nad\ne\nf\ng\nh"
      createHash('sha256').update('a\nb\nc\nad\ne\nf\ng\nh', 'utf8').digest('hex'));
  });
});

describe('B — goods that would load twice, or not at all', () => {
  test('green when every listing names a real good', () => {
    writeCollection('*/goods', [good('+966550000001', '2026-01-01'), good('+966550000002', '2026-01-02')]);
    writeCollection('listings', [listing('+966550000001__2026-01-01')]);
    writeManifest({ '*/goods': 2, listings: 1 });
    const r = goodsAccountedFor.run({ dir });
    assert.equal(r.ok, true);
    assert.equal(r.counts.unmigrated, 1, 'the one good with no listing was not counted');
  });

  test('red when a listing points at a good that does not exist', () => {
    // The dangerous direction, and the quiet one. The loader skips goods that
    // already became listings; a legacySlug naming a good that is not there
    // means it skipped nothing, and nothing downstream counts a skip.
    writeCollection('*/goods', [good('+966550000001', '2026-01-01')]);
    writeCollection('listings', [listing('+966559999999__2020-01-01')]);
    writeManifest({ '*/goods': 1, listings: 1 });
    const r = goodsAccountedFor.run({ dir });
    assert.equal(r.ok, false, 'a listing pointing at a missing good was accepted');
    assert.match(r.detail[0], /points at a good that is not there/);
  });

  test('red when a listing carries no legacySlug at all', () => {
    // Then nothing can say which good it came from, and the loader has no way
    // to avoid creating a second copy.
    writeCollection('*/goods', [good('+966550000001', '2026-01-01')]);
    writeCollection('listings', [listing('+966550000001__2026-01-01', { legacySlug: undefined })]);
    writeManifest({ '*/goods': 1, listings: 1 });
    const r = goodsAccountedFor.run({ dir });
    assert.equal(r.ok, false);
    assert.match(r.detail[0], /carries no legacySlug/);
  });

  test('and the count of unmigrated goods is exact, not approximate', () => {
    // It is the number the loader has to create. One too many duplicates an
    // item; one too few loses whatever somebody listed after the migration ran.
    writeCollection('*/goods', [good('+966550000001', '2026-01-01'),
                                good('+966550000002', '2026-01-02'),
                                good('+966550000003', '2026-01-03')]);
    writeCollection('listings', [listing('+966550000001__2026-01-01')]);
    writeManifest({ '*/goods': 3, listings: 1 });
    assert.equal(goodsAccountedFor.run({ dir }).counts.unmigrated, 2);
  });
});

describe('S — the check the set did not have: fidelity to the source', () => {
  test('green when the walk and Firestore agree', () => {
    writeCollection('things', [good('+966550000001', '2026-01-01')]);
    writeManifest({ things: 1 });
    assert.equal(sourceParity.run({ dir }).ok, true);
  });

  test('red when the walk missed a document — the case A and F are both blind to', () => {
    // Somebody signs up while the export runs, keyset pagination on `__name__`
    // has already passed their id, and they are never visited. This is not
    // exotic: ids in this database are phone numbers and timestamps, so
    // "sorts before the cursor" happens on an ordinary afternoon.
    writeCollection('things', [good('+966550000001', '2026-01-01')]);
    writeManifest({ things: 1 }, { things: 2 });
    const r = sourceParity.run({ dir });
    assert.equal(r.ok, false, 'a collection short by one passed');
    assert.match(r.detail[0], /walked 1, Firestore reports 2/);

    // And the point of the test: the other two see nothing wrong, because both
    // of them derive from the same walk that did the missing.
    assert.equal(exportComplete.run({ dir }).ok, true,
      'A should be green here — it compares the walk against itself');
    assert.equal(exportIntact.run({ dir }).ok, true,
      'F should be green here — the digests came from the same pass');
  });

  test('red when the independent count could not be taken at all', () => {
    // A check that did not run has not passed. An aggregate query that errored
    // leaves a string in the manifest, and treating that as agreement would
    // make this verifier disappear silently the day Firestore rate-limits it.
    writeCollection('things', [good('+966550000001', '2026-01-01')]);
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
      collections: { things: { count: 1, serverCount: 'unavailable: deadline exceeded' } },
    }));
    const r = sourceParity.run({ dir });
    assert.equal(r.ok, false, 'an unavailable count was read as a match');
    assert.match(r.detail[0], /no independent count/);
  });
});

describe('a check that could not run has not passed', () => {
  test('the database verifier reports skipped, not ok', async () => {
    // `{ ok: true }` here is how `5/5 passed` was printed over a check that
    // never touched a database — the same shape the CI `gate` job was
    // corrected for, one package over.
    const r = await noPhoneInSlugs.run({ sql: null });
    assert.equal(r.skipped, true, 'a skipped check did not say it was skipped');
    assert.notEqual(r.ok, true, 'a skipped check reported itself as passing');
  });
});

describe('nothing printed by a verifier identifies anybody', () => {
  test('paths in the output are shapes, because ids here are phone numbers', () => {
    // A synthetic number. The first version of this test used the REAL phone of
    // the account that owns the one unmigrated good, copied verbatim out of
    // the export while writing a test about not printing real phone numbers.
    // It is committed, so it joins the history question rather than being
    // undone here — but nothing in this repository should carry another one.
    writeCollection('*/goods', [good('+966550000099', '2026-09-08 14:37:22.913000')]);
    writeCollection('listings', []);
    writeManifest({ '*/goods': 1, listings: 0 });
    const r = goodsAccountedFor.run({ dir });
    const printed = r.detail.join('\n');
    assert.doesNotMatch(printed, /\+9665\d{8}/, 'a real phone number reached stdout');
    assert.match(printed, /\+999999999999/, 'the shape was lost as well as the value');
  });
});

describe('L10 — a timestamp the database writes is one the verifier can read', () => {
  // `ab941ed` added three timestamp comparisons to L10 and formatted them with
  // `to_char(… 'HH24:MI:SS.USOF')`. `OF` is HOURS ONLY, so Postgres emits
  // `2026-09-04T07:02:11.240000+00` — and V8's `new Date` refuses a two-digit
  // offset, so `instant()` turned every database-side value into the string
  // `unparseable: …` while the source side was a number. They could not be
  // equal for any non-null timestamp, in any session timezone: a Riyadh
  // session emits `+03`, which V8 refuses too.
  //
  // `mokawlon-3a` found it the only way it could be found: by running all
  // fourteen loaders against the real export. Twenty-one verifiers passed, L10
  // failed, and the load refused to commit — every time, on every machine. The
  // loader was right. The verifier was wrong. And it shipped under «98 tests,
  // 0 fail», because this suite has no database and nothing called `compare`.
  //
  // So this calls it directly, with rows shaped exactly as `to_char` shapes
  // them. No database needed, which is the whole point.
  const source = {
    date: '2026-09-04 10:02:11.240000',        // Dart DateTime.toString(), Riyadh
    visitAt: '2026-09-07T17:00:00.000',        // toIso8601String(), Riyadh
  };
  // What the database holds after a correct load, in UTC.
  const rowWith = (offset) => ({
    message: '', price: '0', cost_labour: null, cost_materials: null,
    cost_equipment: null, cost_other: null, vat_rate: null, duration_days: null,
    valid_days: null, materials: 'unspecified', vat: 'unspecified',
    visit_status: 'none', legacy_date_text: '2026-09-04 10:02:11.240000',
    rounds: 0, stages: 0, negotiation: 'none',
    filed_at: `2026-09-04T07:02:11.240000${offset}`,
    visit_at: `2026-09-07T14:00:00.000000${offset}`,
    decided_at: null,
  });
  // The same comparison `run()` makes, loose `!=` included.
  const mismatches = (row) => applicationsMatchSource.compare(row, source)
    .filter(([, got, want]) => got != want)   // eslint-disable-line eqeqeq
    .map(([label, got, want]) => `${label}: ${got} vs ${want}`);

  test('a row in the shape the fixed format emits matches its source', () => {
    // `TZH:TZM` always writes ±HH:MM, which V8 parses, in any session timezone.
    assert.deepEqual(mismatches(rowWith('+00:00')), []);
  });

  test('and the shape the broken format emitted does not — which is the bug', () => {
    // Without this, the test above would pass for a verifier that compared
    // nothing. This is the exact string `USOF` produced, and it must fail.
    const bad = mismatches(rowWith('+00'));
    assert.ok(bad.some((m) => m.startsWith('filed_at:')),
      `a two-digit offset was accepted, so this test cannot see the defect: ${bad}`);
  });

  test('and the verifier formats its timestamps with a full offset', () => {
    // The data-free half above proves the comparison; this pins the SQL that
    // feeds it, so reverting the format is red here and not only in a load.
    const src = readFileSync(join(import.meta.dirname, '../src/verifiers.mjs'), 'utf8');
    assert.doesNotMatch(src, /HH24:MI:SS\.USOF'/,
      'a timestamp is formatted with OF, which is hours only and unparseable by V8');
  });
});

describe('T — the live trigger list is held to the plan the loaders declare', () => {
  // A list of its own went stale here: when `sessions` gained its UPDATE-only
  // trigger, `transitions.mjs` and the migrations test both learned the fifth,
  // and a dry load refused to commit over a table the ETL had already written
  // down as never loaded.
  //
  // THE STUB IS THE SCHEMA, NOT THE DECLARATION T CHECKS. It was a list drawn from the code it checks,
  // which left `accounts` out, so T refused every full load and stayed green here (LB-6f). It is the
  // migrations' own triggers now, read by the text witness, whose set `loaders.test.mjs` pins written out;
  // `transitions.db.test.mjs` runs T on the database they build.
  // `src/include/catalog/pg_trigger.h`: ROW 1, BEFORE 2, INSERT 4, DELETE 8, UPDATE 16.
  const AFTER_UPDATE = 1 | 16, BEFORE_UPDATE = 1 | 2 | 16, BEFORE_DELETE_OR_UPDATE = 1 | 2 | 8 | 16;
  const AFTER_INSERT = 1 | 4, AFTER_INSERT_OR_UPDATE = 1 | 4 | 16;
  const SCHEMA = [...scanMigrations(new URL('../../db/migrations/', import.meta.url)).values()]
    .map(({ table, trigger, fn }) => [table, trigger, fn, AFTER_UPDATE]);
  // And what fires on INSERT, which T must not count: the moderators' notice on a new submission, and one
  // on INSERT OR UPDATE.
  const ON_INSERT = [['listings', 'listings_tell_moderators', 'trg_submission_tells_moderators', AFTER_INSERT],
                     ['listings', 'listings_kept', 'f', AFTER_INSERT_OR_UPDATE]];
  const triggers = (rows) => ({
    query: async () => ({ rows: rows.map(([tbl, tgname, fn, tgtype]) => ({ tbl, tgname, fn, tgtype })) }),
  });
  const without = (k) => SCHEMA.filter(([t, tg]) => `${t}.${tg}` !== k);
  const ALL = { onUpdateNeverInsert: 73, planned: 5, excused: 68 };

  test('the schema the migrations declare passes, five planned and sixty-eight excused, and what fires on INSERT is not counted', async () => {
    const r = await triggersAsExpected.run({ sql: triggers([...SCHEMA, ...ON_INSERT]) });
    assert.equal(r.ok, true, (r.detail ?? []).join('; '));
    assert.deepEqual(r.counts, ALL);
  });

  test('one no loader plans for fails, and is named', async () => {
    const r = await triggersAsExpected.run({ sql: triggers([...SCHEMA, ['widgets', 'widgets_moves', 'f', AFTER_UPDATE]]) });
    assert.equal(r.ok, false);
    assert.match(r.detail[0], /^widgets\.widgets_moves fires on UPDATE and never on INSERT, and no loader plans for it/);
  });

  test('and a planned one that is gone fails too', async () => {
    const r = await triggersAsExpected.run({ sql: triggers(without('sessions.sessions_revoke_elevations')) });
    assert.equal(r.ok, false);
    assert.match(r.detail[0], /^sessions\.sessions_revoke_elevations is planned for, but the database has no such trigger/);
  });

  test('a plan is a trigger\'s, not its table\'s: a second on a planned table fails, named', async () => {
    // Keyed by table, `messages` was planned and this passed (LB-6f F1).
    const r = await triggersAsExpected.run({ sql: triggers([...SCHEMA, ['messages', 'messages_edited', 'f', AFTER_UPDATE]]) });
    assert.equal(r.ok, false);
    assert.match(r.detail[0], /^messages\.messages_edited fires on UPDATE/);
  });

  test('the set is the catalogue\'s bits: a plain UPDATE and a DELETE OR UPDATE are in it, an INSERT OR UPDATE is not', async () => {
    // Written without `UPDATE OF`, the first two were outside T, and a `WHEN` transition with them (LB-6f F2).
    for (const tgtype of [BEFORE_UPDATE, BEFORE_DELETE_OR_UPDATE]) {
      const r = await triggersAsExpected.run({ sql: triggers([...SCHEMA, ['widgets', 'widgets_guard', 'f', tgtype]]) });
      assert.equal(r.ok, false, String(tgtype));
      assert.match(r.detail[0], /^widgets\.widgets_guard fires on UPDATE/, String(tgtype));
    }
    const r = await triggersAsExpected.run({ sql: triggers([...SCHEMA, ['widgets', 'widgets_guard', 'f', AFTER_INSERT_OR_UPDATE]]) });
    assert.deepEqual([r.ok, r.counts], [true, ALL]);
  });

  test('an exemption is a trigger\'s, not its table\'s: a second on the same table fails, named', async () => {
    const r = await triggersAsExpected.run({ sql: triggers([...SCHEMA, ['accounts', 'accounts_renamed', 'f', AFTER_UPDATE]]) });
    assert.equal(r.ok, false);
    assert.match(r.detail[0], /^accounts\.accounts_renamed fires on UPDATE/);
  });

  test('and its function\'s: a trigger excused for what one function does, running another, fails, named', async () => {
    const r = await triggersAsExpected.run({
      sql: triggers([...without('accounts.accounts_touch'), ['accounts', 'accounts_touch', 'f', BEFORE_UPDATE]]) });
    assert.equal(r.ok, false);
    assert.deepEqual(r.detail, ['accounts.accounts_touch is excused in transitions.mjs for what touch_updated_at does, but runs f']);
    assert.deepEqual(r.counts, { ...ALL, excused: ALL.excused - 1 });
  });

  test('and an exemption whose trigger is gone fails, named — with its table gone, or holding another', async () => {
    for (const named of [[], [['accounts', 'accounts_renamed', 'f', AFTER_UPDATE]]]) {
      const r = await triggersAsExpected.run({ sql: triggers([...without('accounts.accounts_poster_first_name'), ...named]) });
      assert.equal(r.ok, false);
      assert.match(r.detail.join('\n'),
        /^accounts\.accounts_poster_first_name is excused in transitions\.mjs, but the database has no such trigger firing on UPDATE and never on INSERT$/m,
        JSON.stringify(named));
      // What it excused is what matched, not what transitions.mjs declares (the reviewer's R1).
      assert.deepEqual(r.counts, { onUpdateNeverInsert: ALL.onUpdateNeverInsert - 1 + named.length, planned: ALL.planned, excused: ALL.excused - 1 }, JSON.stringify(named));
    }
  });

  test('and one both planned and excused is named as that, not as a trigger the database lacks', async () => {
    // Read as a plan, it said "the database has no such trigger" of one the database holds (the
    // reviewer's T-2 F3). The plans are written out here, with `messages_immutable`, which
    // transitions.mjs excuses, planned beside `messages_withdrawn`.
    // (`plan_stages: ['plan_stage_move']` was a third plan here until 0544 dropped that trigger with the payment plan.)
    const loaderPlans = [{ applications: ['application_approval'] }, { messages: ['messages_withdrawn', 'messages_immutable'] },
                         { reviews: ['reviews_reply'] }];
    const r = await triggersAsExpected.run({ sql: triggers(SCHEMA), loaderPlans });
    assert.deepEqual([r.ok, r.detail], [false,
      ['messages.messages_immutable is both planned for and excused in transitions.mjs; it is one or the other']]);
    // And the control: the same plans without it pass, so the seam reads what it is handed.
    const plain = await triggersAsExpected.run({ sql: triggers(SCHEMA), loaderPlans: [...loaderPlans.slice(0, 1),
      { messages: ['messages_withdrawn'] }, ...loaderPlans.slice(2)] });
    assert.deepEqual([plain.ok, plain.counts], [true, ALL]);
  });

  test('and only transitions.mjs\'s own entries: a table or a trigger named like what every object inherits is not excused', async () => {
    // `in` would excuse both: `constructor.name` is on every object, `toString` on every entry (the reviewer's R3).
    for (const [tbl, tg] of [['constructor', 'name'], ['accounts', 'toString']]) {
      const r = await triggersAsExpected.run({ sql: triggers([...SCHEMA, [tbl, tg, 'f', AFTER_UPDATE]]) });
      assert.equal(r.ok, false, `${tbl}.${tg}`);
      assert.match(r.detail[0], new RegExp(`^${tbl}\\.${tg} fires on UPDATE`));
      assert.deepEqual(r.counts, { ...ALL, onUpdateNeverInsert: ALL.onUpdateNeverInsert + 1 }, `${tbl}.${tg}`);
    }
  });
});

describe('P1 — a number analytics can read, however it is written', () => {
  // Its first stage was nine digits in a row and its second split every value at
  // each non-digit, so a number written with a space, a dash or a slash reached
  // neither, and P1 passing said only that no unbroken number was left
  // (`mokawlon-2f`). Built from a declared fixture number.
  const n = '500000185';
  const spelled = [
    `0${n}`, `0${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`,
    `+966-${n.slice(0, 2)}-${n.slice(2, 5)}-${n.slice(5)}`,
    `0${n.slice(0, 2)}/${n.slice(2, 5)}/${n.slice(5)}`, `اتصل0${n}`,
  ];

  test('red for every spelling, glued to a word or written with separators', () => {
    for (const s of spelled) assert.equal(analyticsValueCarriesNumber(`مقاول ${s} للتواصل`), true, s);
  });

  test('and its first stage lets every one of them through to the second', async () => {
    const { SQL_NUMBER_PREFILTER } = await import('../src/phone-identity.mjs');
    for (const s of spelled) assert.ok(new RegExp(SQL_NUMBER_PREFILTER).test(s), s);
  });

  test('and red for an identity number, in whatever digits it is written', () => {
    // It was an ASCII regex, so Arabic-Indic and Persian digits passed (`mokawlon-2f`).
    const id = '1' + '0'.repeat(8) + '1';
    const script = (s, zero) => s.replace(/\d/g, (d) => String.fromCharCode(zero + Number(d)));
    for (const s of [id, script(id, 0x0660), script(id, 0x06F0)]) {
      assert.equal(analyticsValueCarriesNumber(`هوية ${s}`), true, s);
    }
  });

  test('green for a year, a date, a price and an id with no number in it', () => {
    for (const s of ['فرع  2024', '15/07/2026', 'السعر 500 000', 'a1B2c3D4e5F6g7H8i9J0']) {
      assert.equal(analyticsValueCarriesNumber(s), false, s);
    }
  });
});

// L6 AND THE LOADER'S EXPIRY SWEEP (9): the sweep retires an approved advert past its end,
// so for that advert either value of is_active is right. For every other the source rules.
test('L6: is_active may be either value only for an advert the sweep may retire', async () => {
  const { adsMatchSource } = await import('../src/verifiers.mjs');
  const bad = (row, doc) => adsMatchSource.compare({ slug: 'ok', ...row }, doc)
    .filter(([label, got, want]) => label === 'is_active' && got != want); // eslint-disable-line eqeqeq
  const past = new Date(Date.now() - 86_400_000);
  const future = new Date(Date.now() + 86_400_000);
  const row = (is_active, status, expires_at) => ({ is_active, status, expires_at });
  // Approved and past its end: swept, or not reached yet — both fine.
  assert.equal(bad(row(false, 'approved', past), { isActive: true }).length, 0);
  assert.equal(bad(row(true, 'approved', past), { isActive: true }).length, 0);
  // Not past its end, or with none: it must be as the source says.
  assert.equal(bad(row(false, 'approved', future), { isActive: true }).length, 1);
  assert.equal(bad(row(false, 'approved', null), { isActive: true }).length, 1);
  // A PENDING advert past its end is not the sweep's: it retires approved ones only.
  assert.equal(bad(row(false, 'pending', past), { isActive: true }).length, 1);
  // Switched off in the source: off, whatever its expiry.
  assert.equal(bad(row(true, 'approved', past), { isActive: false }).length, 1);
  assert.equal(bad(row(false, 'approved', future), { isActive: false }).length, 0);
});

// The catalogue check's place in `load.mjs`, pinned the same way as the sweep below it: a
// SCRIPT no test runs, so the guarantee is its text. BEFORE the BEGIN is the whole of it —
// a check that runs inside the transaction has already let the loaders start.
test('load.mjs asks the catalogue BEFORE it opens the transaction', () => {
  const src = readFileSync(new URL('../src/load.mjs', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  const check = src.indexOf('cataloguePairsExist.run(');
  assert.ok(check > 0, 'load.mjs does not ask the catalogue at all');
  assert.ok(check < src.indexOf("await sql.query('BEGIN')"),
    'the catalogue check runs inside the transaction, so the loaders have already started');
  // And it REFUSES rather than warning: a check whose failure the run continues past is a
  // line in a log nobody reads at row forty thousand.
  const after = src.slice(check, check + 900);
  assert.match(after, /process\.exit\(1\)/, 'a failing catalogue check does not stop the load');
  // AND THE GUARD ABOVE IT, by exact text, the way the sweep's `if (ok) {` is pinned below:
  // a disabled guard leaves the call where it is and the position assertions all still pass,
  // which is how `if (false)` survived a mutation round. A harmless rewrite reds here and
  // should be re-pinned.
  const guard = src.lastIndexOf('if (', check);
  assert.equal(src.slice(guard, src.indexOf('\n', guard)).trim(),
    "if (mods.some((m) => ['listings', 'properties'].includes(m.id))) {",
    'the catalogue check is guarded by something other than which loaders are running');
  assert.match(after, /pairs\.skipped \|\| !pairs\.ok/,
    'a check that could not run is treated as a pass');
});

// load.mjs is a SCRIPT, so no test runs it; the sweep's place in it is pinned by its text
// (comments removed): called on the load transaction's own handle, after the loaders and
// BEFORE the deferred constraints and the verifiers, so they judge what will be committed.
test('load.mjs sweeps expired adverts inside the load, before its checks', () => {
  const src = readFileSync(new URL('../src/load.mjs', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  const sweep = src.indexOf('await sweepExpired(sql)');
  assert.ok(sweep > 0, 'load.mjs does not run the expiry sweeps on its transaction');
  assert.equal(src.match(/sweepExpired\(/g)?.length, 1, 'the sweeps run more than once, or elsewhere');
  assert.ok(sweep < src.indexOf("SET CONSTRAINTS ALL IMMEDIATE"), 'the sweeps run after the deferred checks');
  assert.ok(sweep < src.indexOf('for (const v of DB_VERIFIERS)'), 'the sweeps run after the verifiers');
  assert.ok(sweep < src.lastIndexOf("'COMMIT'"), 'the sweeps run after the commit');
  // AND ON THE SUCCESS PATH: the nearest guard above the call is `if (ok) {`, and nothing
  // between them leaves it. A flipped guard (`if (!ok)`) meant a successful load never
  // swept, green on every other arm (mokawlon-47, 9 verification).
  const guard = src.lastIndexOf('if (', sweep);
  // EXACT TEXT: a harmless rewrite of the guard line reds too, and should be re-pinned.
  assert.equal(src.slice(guard, src.indexOf('\n', guard)).trim(), 'if (ok) {',
    'the sweep is not guarded by `if (ok) {` — if the guard was only rewritten, re-pin it here');
  assert.ok(!/\}/.test(src.slice(guard, sweep).replace(/\{[^{}]*\}/g, '')), 'the sweep sits outside its guard');
});


// ---------------------------------------------------------------------------
// C1 — the catalogue pairs, which is the check whose FAILING arm is the test
// ---------------------------------------------------------------------------
// A verifier run over an export that happens to carry no offending pair measures nothing —
// the shape that has caught this project repeatedly (`mokawlon-a0`, at the close of 20). So
// the export written here CARRIES one, and the green case is the control rather than the
// test.
// `shape()` is the redactor every verifier's output goes through, and it named character
// classes: ASCII and Arabic-Indic digits, Arabic letters, ASCII letters. PERSIAN digits were
// in none of them, so a number written in them shaped to ITSELF — in this file's output and
// in every other caller's (found through C1, batch 21).
test('shape() matches the PROPERTY, so a script nobody listed is still redacted', () => {
  // Enumerating scripts is a denylist over Unicode: it protects what somebody thought of.
  // The last two here were named by NOBODY when the fix was written — they are the check
  // that `\p{Nd}` is being used rather than a longer list (`mokawlon-a0`'s ruling).
  for (const digits of ['0552170099',      // ASCII
                        '٠٥٥٢١٧٠٠٩٩',      // Arabic-Indic
                        '۰۵۵۲۱۷۰۰۹۹',      // Extended Arabic-Indic (Persian, Urdu)
                        '१२३४५६७८९०',      // Devanagari
                        '১২৩৪৫৬৭৮৯০']) {   // Bengali
    assert.equal(shape(digits), '9999999999', `${digits} survived the redactor`);
    assert.notEqual(shape(digits), digits, 'a shape equal to its input hides nothing');
  }
  // The structure survives, which is the whole point of a shape…
  assert.equal(shape('0552/170/099'), '9999/999/999');
  // …and so does the script, because a reader needs to tell an Arabic name from a Latin one.
  assert.equal(shape('أبو محمد'), 'ااا اااا');
  assert.equal(shape('ahmed@example.com'), 'aaaaa@aaaaaaa.aaa');
  // A letter in a script with no special case is still a letter.
  assert.equal(shape('日本'), 'aa');
  // DECIDED, NOT MISSED, so the next reader finds a decision rather than a gap. Combining
  // marks pass through: they carry nothing alone, and redacting them makes every shape
  // unreadable. So do the non-decimal numerics — a phone number does not survive being
  // written in circled digits or Roman numerals, and `\p{N}` would shape `½` in prose.
  assert.equal(shape('مُحَمَّد'), 'اُاَاَّا');
  for (const kept of ['①②③', 'Ⅻ', '²³']) assert.equal(shape(kept), kept, `${kept} is not a decimal digit`);
  // And four scripts named by NOBODY while the fix was written (a0's verification).
  for (const digits of ['௦௫௫௨௧௭௦௦௯௯', '૦૫૫૨૧૭૦૦૯૯', '๐๕๕๒๑๗๐๐๙๙', '０５５２１７００９９']) {
    assert.equal(shape(digits), '9999999999', `${digits} survived the redactor`);
  }
});

describe('C1 — every catalogue pair in the export is one the catalogue lists', () => {
  /**
   * The catalogue, as three small tables the check will read, and the fold it asks of every listing
   * (goods B12c). The fold is the database's (`listing_mode_folded`, 0574), read for real by load-values'
   * DB test; here it answers as stated unless a test hands it a stand-in. Every listing below is a sale, a
   * wish or a migrated good, which the fold leaves as it is, or carries a pair this catalogue lacks either way.
   */
  const catalogue = (rows, fold = (s) => s) => ({
    async query(text, params) {
      if (/listing_mode_folded/.test(text)) {
        return { rows: JSON.parse(params[0]).map((s) => {
          const f = fold(s);
          return { ...f, specs: JSON.stringify(f.specs), folded: JSON.stringify(f) !== JSON.stringify(s) };
        }) };
      }
      if (/listing_type_units/.test(text)) return { rows: rows.units };
      if (/listing_offer_types/.test(text)) return { rows: rows.offers };
      if (/property_offer_types/.test(text)) return { rows: rows.propertyOffers };
      throw new Error(`the check asked for a table this fake does not have: ${text}`);
    },
  });
  const CATALOGUE = {
    // `ساعة` is a real unit, but of another category: that is the pair worth PRINTING, and
    // the allowlist in `key()` is what tells it from a value nobody has ever heard of.
    units: [{ a: 'cement', b: 'كيس' }, { a: 'cement', b: 'طن' }, { a: 'excavator', b: 'ساعة' }],
    offers: [{ a: 'sale', b: 'sale' }, { a: 'wantedBuy', b: 'wanted' }],
    propertyOffers: [{ a: 'sale', b: 'sale' }, { a: 'rent', b: 'rent' }],
  };
  /** An export whose listings, goods and properties are exactly what is passed. */
  function writeExport({ listings = [], goods = [], properties = [] }) {
    writeCollection('listings', listings.map((data, i) => ({ path: `listings/l${i}`, id: `l${i}`, data })));
    writeCollection('*/goods', goods.map((data, i) => ({ path: `users/+966552170099/goods/g${i}`, id: `g${i}`, data })));
    writeCollection('properties', properties.map((data, i) => ({ path: `properties/p${i}`, id: `p${i}`, data })));
  }
  const GOOD_LISTING = { category: 'cement', unit: 'كيس', offerType: 'sale', offerGroup: 'sale' };
  const GOOD_PROPERTY = { propertyType: 'apartment', offerType: 'sale', offerGroup: 'sale' };

  test('an export the catalogue covers passes — the control', async () => {
    writeExport({ listings: [GOOD_LISTING], properties: [GOOD_PROPERTY] });
    const r = await cataloguePairsExist.run({ dir, sql: catalogue(CATALOGUE) });
    assert.equal(r.ok, true, (r.detail ?? []).join('; '));
  });

  test('a UNIT the category is not sold in fails, and is named with its count', async () => {
    writeExport({
      listings: [GOOD_LISTING, { ...GOOD_LISTING, unit: 'ساعة' }, { ...GOOD_LISTING, unit: 'ساعة' }],
      properties: [GOOD_PROPERTY],
    });
    const r = await cataloguePairsExist.run({ dir, sql: catalogue(CATALOGUE) });
    assert.equal(r.ok, false, 'the check passed over a pair the catalogue does not list');
    assert.match(r.detail[0], /listing category × unit/);
    assert.match(r.detail[0], /2 document\(s\)/, 'the count of affected documents is what makes the list actionable');
    // And it says what the consequence is, because "one row" is the wrong mental model.
    assert.ok(r.detail.some((d) => /ABORTS THE WHOLE LOAD/.test(d)));
  });

  test('an OFFER the catalogue does not list fails, on a listing and on a property alike', async () => {
    writeExport({ listings: [{ ...GOOD_LISTING, offerType: 'dailyRent', offerGroup: 'rent' }], properties: [GOOD_PROPERTY] });
    const listing = await cataloguePairsExist.run({ dir, sql: catalogue(CATALOGUE) });
    assert.equal(listing.ok, false);
    assert.match(listing.detail[0], /listing offer × group/);

    writeExport({ listings: [GOOD_LISTING], properties: [{ ...GOOD_PROPERTY, offerType: 'auction', offerGroup: 'sale' }] });
    const property = await cataloguePairsExist.run({ dir, sql: catalogue(CATALOGUE) });
    assert.equal(property.ok, false);
    assert.match(property.detail[0], /property offer × group/);
  });

  test('a pair is asked as the fold leaves it, since the insert sends the folded offer and unit (goods B12c)', async () => {
    // A stand-in for the database's fold of an old daily rent (`listing_mode_folded`): a rental, by the day, with
    // no unit. The catalogue lists the folded offer and neither stated pair.
    writeExport({ listings: [{ category: 'excavator', unit: 'كيس', offerType: 'dailyRent', offerGroup: 'rent' }] });
    const rents = { ...CATALOGUE, offers: [...CATALOGUE.offers, { a: 'rent', b: 'rent' }] };
    const daily = (s) => (s.offer_type === 'dailyRent'
      ? { ...s, offer_type: 'rent', price_unit: 'perDay', unit_key: null, quantity: 0, min_order: 0 } : s);
    const folded = await cataloguePairsExist.run({ dir, sql: catalogue(rents, daily) });
    assert.equal(folded.ok, true, (folded.detail ?? []).join('; '));
    // CONTROL: the same export asked as stated is refused on both pairs, so the fold is what made it pass.
    const stated = await cataloguePairsExist.run({ dir, sql: catalogue(rents) });
    assert.equal(stated.ok, false);
    assert.equal(stated.detail.filter((d) => /does not list it/.test(d)).length, 2, stated.detail.join('; '));
  });

  test('a GOOD carries its pair too, through the loader\'s own normalisation', async () => {
    // A good becomes a listing at load time, so its holding category and `sale` offer are
    // pairs the database will check — and they are read here through `normaliseGood`, not
    // re-derived, so this cannot drift from what the loader sends.
    writeExport({ goods: [{ name: 'أسمنت', price: 20, isAvailable: true }] });
    const r = await cataloguePairsExist.run({
      dir, sql: catalogue({ ...CATALOGUE, offers: [{ a: 'wantedBuy', b: 'wanted' }] }),
    });
    assert.equal(r.ok, false, 'the goods were not examined at all');
    // `sale` is not in this fixture's catalogue at all, so it is shaped rather than printed —
    // which is the allowlist doing its job. The CHECK is what this test is about.
    assert.match(r.detail[0], /listing offer × group/);
    assert.match(r.detail[0], /1 document\(s\)/);
  });

  test('a null on EITHER side is not a pair, and is not reported', async () => {
    // The foreign key does not check a row with a NULL in the key, and neither does this.
    // BOTH sides, because the near side is caught by the reader returning null and the FAR
    // side is caught by the guard after it — a test that only nulls `unit` leaves the second
    // half unmeasured, which is how the mutant that drops the guard first survived.
    writeExport({ listings: [
      { ...GOOD_LISTING, unit: null },                       // the reader answers null
      { category: 'cement', offerType: null },               // the reader answers null
      { ...GOOD_LISTING, category: null },                   // pair is [null, 'كيس']
      { ...GOOD_LISTING, offerGroup: null },                 // pair is ['sale', null]
    ] });
    const r = await cataloguePairsExist.run({ dir, sql: catalogue(CATALOGUE) });
    assert.equal(r.ok, true, (r.detail ?? []).join('; '));
  });

  test('a value the catalogue KNOWS prints; anything else is shaped', async () => {
    // THE ALLOWLIST, and the denylist it replaced was backwards: a pair prints BECAUSE the
    // catalogue does not list it, so the printed population is selected for not being
    // vocabulary. Only a value the catalogue has heard of somewhere is safe to print.
    writeExport({ listings: [{ ...GOOD_LISTING, unit: 'ساعة' }] });
    const readable = await cataloguePairsExist.run({ dir, sql: catalogue(CATALOGUE) });
    assert.equal(readable.ok, false);
    assert.match(readable.detail[0], /cement × ساعة/, 'a real unit on the wrong category must be readable');

    // Everything the old phone-shaped denylist let through, measured by a0. Each is a value
    // the catalogue has never heard of, so each must be shaped — and none of them is caught
    // by a rule about runs of digits.
    for (const typed of ['0552/170/099', '0552,170,099', '0552_170_099', '۰۵۵۲۱۷۰۰۹۹',
                         'ahmed@example.com', 'أبو محمد العتيبي', 'bag']) {
      writeExport({ listings: [{ ...GOOD_LISTING, unit: typed }] });
      const r = await cataloguePairsExist.run({ dir, sql: catalogue(CATALOGUE) });
      assert.equal(r.ok, false, `${typed} was not even reported`);
      assert.ok(!r.detail.join(' ').includes(typed), `a value nobody has heard of was printed: ${typed}`);
    }
  });

  test('a PARTIAL export skips rather than throwing, so the loader still refuses', async () => {
    // `load()` throws when a collection is absent, and an uncaught throw never reaches the
    // skipped/ok branch — so a half-finished export, which is what somebody has while
    // debugging, turned a designed refusal into a Node stack (a0, measured end to end).
    writeCollection('listings', [{ path: 'listings/l0', id: 'l0', data: GOOD_LISTING }]);
    rmSync(join(dir, '__goods.jsonl'), { force: true });
    const r = await cataloguePairsExist.run({ dir, sql: catalogue(CATALOGUE) });
    assert.equal(r.skipped, true, 'a missing export file crashed instead of refusing');
    assert.notEqual(r.ok, true);
    assert.match(r.detail[0], /the export is not complete/);
  });

  test('with no database it SKIPS rather than passing', async () => {
    writeExport({ listings: [{ ...GOOD_LISTING, unit: 'ساعة' }] });
    const r = await cataloguePairsExist.run({ dir, sql: null });
    assert.equal(r.skipped, true, 'a check that cannot read the catalogue must not report ok');
    assert.notEqual(r.ok, true);
  });
});
