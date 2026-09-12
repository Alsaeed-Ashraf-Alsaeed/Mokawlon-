// منصة مقاولون — the flag that stops the compiler lying about what will load.
//
// `erasableSyntaxOnly` is one line of configuration with no behaviour of its
// own. Delete it and the suite passes, the typecheck passes, and code Node
// REFUSES TO LOAD compiles clean — the protection gone with nothing red. That
// is a behavioural shadow, and the only thing that holds it is a pin.
//
// `fixtures/unerasable.ts` contains an `enum`, which Node cannot strip. It sits
// outside `include: ["src/**/*.ts", "test/**/*.ts"]` so it is compiled only on
// demand; inside `test/` it would break the real typecheck instead of being a
// fixture. Its tsconfig `extends` the package's, so this tests THE PACKAGE'S
// configuration rather than a flag passed on a command line — which would have
// been green by absence. (`mokawlon-2f` designed this and its control.)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Compiles the fixture project; returns the exit code. */
function compileFixture(): number {
  try {
    execFileSync('npx', ['--no-install', 'tsc', '-p', 'fixtures'],
                 { cwd: PKG, stdio: 'pipe' });
    return 0;
  } catch (err) {
    return (err as { status?: number }).status ?? 1;
  }
}

describe('the typecheck can express what the runtime enforces', () => {
  test('syntax Node refuses to strip is a compile error', () => {
    assert.notEqual(compileFixture(), 0,
      'an `enum` compiled clean — `erasableSyntaxOnly` is missing from '
      + 'tsconfig.json, so the typecheck now passes on code that cannot load');
  });
});
