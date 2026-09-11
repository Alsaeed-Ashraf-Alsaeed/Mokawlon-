// منصة مقاولون — the same input, the same instant, wherever this runs.
//
// `parseDate` pinned the no-zone form to Riyadh only when it was SPACE
// separated. Dart writes that form from `DateTime.toString()` and the same
// instant with a `T` from `toIso8601String()`, and only the first reached the
// Riyadh branch. The second fell to `new Date(s)`, which the ES spec parses as
// LOCAL time for a zoneless date-time — so the result depended on the machine,
// and where the ETL runs is written down nowhere.
//
// `mokawlon-3a` found it and measured it across all 1,960 distinct no-zone
// values in the export: three different digests under three timezones, and the
// fixed digest equal to the current Riyadh one. Five values moved, three of
// them `applications.visitAt` — an appointment two people agreed to keep.
//
// THE ASSERTION IS THE PROPERTY, NOT THE PARSE. Comparing four inputs against
// expected strings would pass for any future branch that reaches `new Date(s)`
// with a shape nobody thought of; running the same values under three
// timezones cannot. That is why this spawns child processes: `TZ` is read once
// per process, so a test cannot change its own.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseDate } from '../src/load/accounts.mjs';

// Every no-zone shape the export actually contains, plus the zone-carrying ones
// beside them so a fix that pinned everything to Riyadh would be caught too.
const VALUES = [
  '2026-07-15 19:33:53.661033',      // Dart DateTime.toString(), 41 call sites
  '2026-09-07T17:00:00.000',         // toIso8601String(), the shape that was wrong
  '2026-09-23T10:00:00.000',         // a real visitAt, from the export
  '2026-09-10T00:34:29.366644',      // a createdAt with microseconds
  '2026-01-01 00:00:00',             // no fraction at all
  '2026-09-07T17:00:00.000Z',        // carries a zone: must NOT be re-pinned
  '2026-09-07T17:00:00.000+03:00',   // ditto, with an offset
  '2026-09-07T17:00:00.000-05:00',   // ditto, the other way
];
const digest = (xs) => createHash('sha256').update(JSON.stringify(xs)).digest('hex').slice(0, 8);

describe('a date means the same thing wherever the ETL runs', () => {
  const under = (tz) => {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { parseDate } from ${JSON.stringify(new URL('../src/load/accounts.mjs', import.meta.url).href)};
      process.stdout.write(JSON.stringify(${JSON.stringify(VALUES)}.map(parseDate)));
    `], { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
    return JSON.parse(out);
  };

  test('three timezones, one answer', () => {
    const riyadh = under('Asia/Riyadh');
    for (const tz of ['UTC', 'America/New_York', 'Pacific/Kiritimati']) {
      assert.deepEqual(under(tz), riyadh,
        `parseDate gives different instants under TZ=${tz} than under Asia/Riyadh. `
        + `Something reached \`new Date(s)\` with a zoneless date-time.\n`
        + `  ${tz}: ${digest(under(tz))}   Asia/Riyadh: ${digest(riyadh)}`);
    }
  });

  test('and the zoneless ones are read as Riyadh, not as UTC', () => {
    // The other half: agreeing everywhere is also what a parser that pinned
    // everything to UTC would do, and that would be wrong by three hours in the
    // same direction for every row. 19:33:53 in Riyadh is 16:33:53Z.
    assert.equal(parseDate('2026-07-15 19:33:53.661033'), '2026-07-15T19:33:53.661033+03:00');
    assert.equal(new Date(parseDate('2026-09-07T17:00:00.000')).toISOString(),
                 '2026-09-07T14:00:00.000Z');
  });

  test('and a value that carries its own zone keeps it', () => {
    // A fix that pinned every no-zone-LOOKING string to Riyadh would move these
    // by three hours, which is the opposite failure and just as quiet.
    assert.equal(new Date(parseDate('2026-09-07T17:00:00.000Z')).toISOString(),
                 '2026-09-07T17:00:00.000Z');
    assert.equal(new Date(parseDate('2026-09-07T17:00:00.000-05:00')).toISOString(),
                 '2026-09-07T22:00:00.000Z');
  });
});
