// منصة مقاولون — the keys cursor-instant.test.ts and cursor-instant.db.test.ts both read: what a query mints and
// Postgres's edges; stamps that name no instant; and what Postgres takes that no query mints — and the same three for
// a number. F1; W14-2.

/** Shapes a query mints, and the edges Postgres takes. Shared with the database arm. */
export const INSTANTS = [
  '2026-10-31 12:34:56.123456+03', '2026-10-31 12:34:56+03', '2026-10-31 12:34:56.5+00', '2026-10-31T12:34:56Z',
  '2026-01-01 00:00:00+05:30', '2026-01-01T00:00:00.123456+0530', '2026-01-01 00:00:00-15:59', '2026-01-01 00:00:00+15',
  '2028-02-29 00:00:00+03', '2000-02-29 00:00:00Z', '0001-01-01 00:00:00+00', '9999-12-31 23:59:59.999999+00',
];
/** Shaped like a stamp, naming no instant: the six F1 measured, then their neighbours. */
export const NOT_INSTANTS = [
  '2026-02-30 00:00:00+03', '2026-13-01 00:00:00+03', '2026-01-01 25:00:00+03', '2026-01-01 00:61:00+03',
  '2026-01-01 00:00:00+99', '0000-01-01 00:00:00+00',
  '2100-02-29 00:00:00+03', '2026-00-10 00:00:00+03', '2026-01-00 00:00:00+03', '2026-04-31 00:00:00+03',
  '2026-01-01 00:60:00+03', '2026-01-01 00:00:00+16', '2026-01-01 00:00:00+05:60',
];
/** Postgres takes these, no query mints them, and the check refuses them: stricter only where no cursor is lost. */
export const LENIENT = ['2026-01-01 24:00:00+03', '2026-01-01 23:59:60+03'];

/**
 * Shapes `numeric::text` mints for the three number orders — a price (`numeric(15,2)`) and a rating score
 * (`numeric(6,4)`) — and plain integers. The database arm also mints each column's own extremes from its own type.
 */
export const NUMBERS = ['2500000.00', '0.00', '99999999999.99', '-99.9999', '4.5000', '0', '-1.5', '9'.repeat(30)];
/** Postgres refuses these as a `numeric` with class 22 (22P02, 22003): measured 1 Nov on 18.6. */
export const NOT_NUMBERS = ['', 'abc', '1.2.3', '1,5', '--1', '1e999999', '9'.repeat(131073)];
/** Postgres takes these, no query mints them, and the check refuses them. */
export const LENIENT_NUMBERS = ['1e5', ' 1', '1 ', '+1', '1_000', '.5', '5.', '1.', 'NaN', 'nan', 'Infinity', '-Infinity', '0x1F'];
