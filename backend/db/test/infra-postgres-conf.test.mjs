// منصة مقاولون — legal issue 31d: the production database logs a slow statement, never the values bound to it.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 12 Dec 2026: «31-fix them all». backend/infra/postgres/mokawlon.conf logs every statement slower than
// 200 ms, and Postgres's own default (log_parameter_max_length = -1) logs each bound value with it — a phone number,
// a name, a code — on a `DETAIL:  Parameters:` line. Measured on postgres:18-alpine with this file included: the
// value appears under the default and not with these two lines (the probe is kept with the legal audit's notes,
// issue31/conf-probe.sh). Nothing in the repository runs that box's Postgres, so the file is held here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const CONF = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'infra', 'postgres', 'mokawlon.conf'), 'utf8');
const setting = (name) => {
  const lines = CONF.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter((l) => l.startsWith(`${name} `) || l.startsWith(`${name}=`));
  assert.equal(lines.length, 1, `${name} is set exactly once`);
  return lines[0].split('=')[1].trim();
};

test('slow statements are logged, and the values bound to them are not, on success or on error', () => {
  assert.equal(setting('log_min_duration_statement'), '200', 'the slow-statement log this guards is on');
  assert.equal(setting('log_parameter_max_length'), '0');
  assert.equal(setting('log_parameter_max_length_on_error'), '0');
});
