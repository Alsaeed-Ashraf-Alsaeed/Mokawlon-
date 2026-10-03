// A test that passes and then fails 100 ms later, from work it left running. Run only by
// test-scripts.test.ts, never by a suite glob.
import { test } from 'node:test';

test('passes, then fails late', () => {
  setTimeout(() => { throw new Error('a late failure'); }, 100);
});
