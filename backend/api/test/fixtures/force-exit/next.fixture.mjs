// The file after the one whose teardown failed: it must still run.
import { test } from 'node:test';
test('the next file runs', () => {});
