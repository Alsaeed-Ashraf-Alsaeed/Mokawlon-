// منصة مقاولون — the one state 0304 forbids, built on purpose for the sweep's guard tests.
//
// Since 0304 (H4i-3) an upload a row still holds cannot be let go: `uploads_held_stays` refuses
// `detached_at` going from NULL to a time while `held_by > 0`. The SWEEP'S GUARD — the NOT EXISTS over
// every referencing table in `uploads_detached` — is the defence behind that counter: it keeps an
// object a row names even if the counter were ever wrong. Proving the guard means building the state
// the counter prevents, and nothing through the doors can build it any more. So the guard tests build
// it here, with the trigger off for this one statement, inside one transaction — no other statement
// ever runs without it — and say at the call site that that is what they are doing.

/** Let `id` go `ago` ago EVEN THOUGH A ROW STILL HOLDS IT. Guard tests only. */
export async function letGoWhileHeld(db, id, ago = '2 hours') {
  await db.query('BEGIN');
  try {
    await db.query('ALTER TABLE uploads DISABLE TRIGGER uploads_held_stays');
    await db.query('UPDATE uploads SET detached_at = now() - $2::interval WHERE id = $1', [id, ago]);
    await db.query('ALTER TABLE uploads ENABLE TRIGGER uploads_held_stays');
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
