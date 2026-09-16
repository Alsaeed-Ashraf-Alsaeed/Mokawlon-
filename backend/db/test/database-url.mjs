// منصة مقاولون — the one place a db test learns which database it runs against.
//
// IT NEVER GUESSES. Every file here read `process.env.DATABASE_URL || '…@localhost:
// 55432/mokawlon'`, and 55432 is `mk-pg`: `dev-up.sh`'s default container, which no
// live session has claimed. Most of these files open by TRUNCATING `accounts`, so
// running one without the variable did not fail — it emptied a database nobody
// had offered. `load-plans.test.mjs` and `contractors.db.test.ts` had already been
// made to refuse, one file at a time, and the other thirty-odd kept the default.
//
// A throw at the first use, rather than a skip: a suite that skips when it cannot
// find its database exits 0, and a green run that tested nothing is the failure
// `MK_DB_REQUIRED` was built to stop.
export function databaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is required: these tests never guess a database. Build your own — '
      + '`CONTAINER=<yours> PORT=<free> ./sql/dev-up.sh` — and point DATABASE_URL at it.');
  }
  return url;
}
