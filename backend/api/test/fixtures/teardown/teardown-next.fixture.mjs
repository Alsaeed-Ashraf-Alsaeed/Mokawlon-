// The file after the one whose teardown failed: it must still run. Named to sort after the teardown fixtures, because
// the runner runs its files in name order whatever order they are given in: as `next`, it ran first, and "the next
// file runs" held without any file before it.
import { test } from 'node:test';
test('the next file runs', () => {});
