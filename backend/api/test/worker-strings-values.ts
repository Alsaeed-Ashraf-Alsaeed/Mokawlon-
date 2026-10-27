// منصة مقاولون — the values worker-strings.test.ts and worker-strings.db.test.ts both read: kept out of either test file,
// so importing them runs no test twice.

/** Values that end, double or escape a quote, and plain ones. The reviewer's is the value that ran a second statement. */
export const HOSTILE = [
  '', 'a', "'", "''", '\\', "\\'", "\\''", 'a\\b', '\\\\', '\\x41', '\\n', "it's", 'محمد بن عبدالله', '😀 ok',
  "x\\'; SELECT 1; --", "\\'; SELECT $$a second statement ran$$ AS injected; --",
];
