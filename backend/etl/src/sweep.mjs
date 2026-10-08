// منصة مقاولون — the three expiry sweeps, run once by the loader (9, mokawlon-47).
//
// A PARTIAL INDEX CANNOT HOLD A TIME PREDICATE. `sponsored_ads_strip` and the listing and
// property board indexes are partial on `status = 'approved' AND is_active`, and the views
// filter `expires_at > now()` ABOVE the scan. So a board is index-served only while a sweep
// keeps retired rows out of the index: `retire_expired_ads`, `retire_expired_listings` and
// `retire_expired_properties`, which set `is_active = false`. The worker's cron is their
// caller, and the worker does not exist yet.
//
// The ETL is the other caller, and the one that matters first: it loads every Firestore
// advert as `is_active: data.isActive !== false` with its expiry, so each one past its end
// arrives active and IN the index. Measured by mokawlon-47 as the app role: 20,000 such ads
// cost the home strip 20,603 buffers on every render; swept, 526 and 1.7 ms. And the cost
// only grows, because an approved advert never stops being approved.
//
// Each sweep is called until it retires nothing: they batch at 200 and take what they
// retire out of their own predicate, so the loop ends. They return the retired rows and do
// NOT notify anybody. Notifying an owner is the worker's job, and a cutover must not send
// thousands of "your advert expired" messages about adverts that expired on Firestore.
//
// TWO SIDE EFFECTS, both known (mokawlon-47, 9 verification):
//  - a swept row's `updated_at` becomes the load time, not the source's: the rows fire
//    `touch_updated_at`. No verifier compares `updated_at` on these three tables.
//  - (corrected in 18a, mokawlon-a0) this used to say the property sweep also retires a
//    non-wanted property with NO licence expiry. None can exist among the rows it scans:
//    `properties_check1` (validated) requires a licence date on every non-wanted property
//    that is SHOWN (0322), and the sweep scans active rows only. A row the check refuses the
//    loader moves over switched off (`licence_incomplete`), outside the sweep's reach. The
//    sweep's `ad_license_expiry IS NULL` arm is dead. (Until rev's PL finding nothing handled
//    such a row: the INSERT threw and the load rolled back. PL then parked it in quarantine;
//    since the owner's decision of 8 October 2026 it loads switched off, for its owner.)
//
// Run INSIDE the load transaction and before the verifiers, so the checks see what will be
// committed. L6 (sponsored adverts) compares `is_active` with the source, and accepts
// either value for an advert the sweep may retire: approved, and past its end here.

export const SWEEPS = ['retire_expired_ads', 'retire_expired_listings', 'retire_expired_properties'];

/** Runs each sweep to exhaustion on `sql`; returns how many rows each retired. */
export async function sweepExpired(sql) {
  const retired = {};
  for (const fn of SWEEPS) {
    let total = 0;
    // A ceiling, not a limit anybody should reach: 10,000 rounds of 200 is two million rows.
    for (let round = 0; round < 10_000; round++) {
      const { rows: [r] } = await sql.query(`SELECT count(*)::int AS n FROM ${fn}(200)`);
      total += r.n;
      if (r.n === 0) break;
    }
    retired[fn] = total;
  }
  return retired;
}
