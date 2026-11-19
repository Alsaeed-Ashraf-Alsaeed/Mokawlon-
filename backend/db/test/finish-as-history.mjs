// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A hire finished for a test whose subject is what follows a finished hire (a review, a rating, a takedown), not how it finished.
// Since 0491 the customer's own door (request_complete, D6) finishes alone only once the contractor can no longer answer; while
// they can, the project closes when both agree (0481's close request, accepted). A fixture that needs the hire ended, and neither
// that door nor that agreement, makes request_complete's writes the way the loader makes them, in ETL mode, as history: the same
// rows the customer's door wrote before 0491 (the project completed, the hire's completed_at, the job credit), and no notice, as
// that door's body wrote none (0300: core tells the hire after it). A test of the door itself, or of the close, does not use this.

/** Finishes the project `req` as history, on the owner's connection `db` (a pg.Client), in a transaction of its own. */
export async function finishAsHistory(db, req, title = null) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query('SELECT request_complete($1, $2)', [req, title]);
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
}
