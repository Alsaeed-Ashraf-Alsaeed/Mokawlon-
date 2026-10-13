// منصة مقاولون — where the ETL must present a transition, not an end state.
//
// Seven triggers in this schema fire on `UPDATE OF <column>` and never on
// INSERT. A loader that inserts a row at its final state does not fire them,
// gets no error, and produces a table that looks right — six of them:
//
//   applications . application_approval   AFTER  UPDATE OF status
//   plan_stages  . plan_stage_move        BEFORE UPDATE OF status
//   reviews      . reviews_reply          BEFORE UPDATE OF reply
//   messages     . messages_withdrawn     AFTER  UPDATE OF deleted_at
//   sessions     . sessions_revoke_elevations  AFTER UPDATE OF revoked_at
//   uploads      . uploads_held_stays     BEFORE UPDATE OF detached_at  (0304)
//
// and one with nothing to present on load, declared in NO_TRANSITION below:
//
//   accounts     . accounts_poster_first_name  AFTER UPDATE OF name     (0318)
//
// The first one already bit: `requests.mjs` inserted applications at their
// source status, and an approved one produced no engagement, no rejected
// rivals and no `inProgress` request — silently, because every application in
// today's export happens to be `pending`.
//
// `plan_stages` is the one whose failure looks correct. `plan_stage_move` does
// two jobs — enforce the transition matrix and write the `plan_stage_events`
// row, "so the history cannot be forgotten by the code path that made it" —
// while `plan_totals` is `AFTER INSERT OR DELETE OR UPDATE` and fires anyway.
// So a plans loader that inserts stages at their final status gets the money
// right and the append-only history empty. The number a reader checks is
// correct. (`mokawlon-40`, who enumerated all four.)
//
// THE RULE: where a trigger fires only on UPDATE, insert the row as it began
// and then move it, so the product's own code path does the work. Do not
// reimplement what the trigger does; present the change it is written for.
//
// `test/loaders.test.mjs` enforces this against the live trigger list: a
// loader whose `targets` include one of these tables must declare it in
// `TRANSITIONS`, and a table with no loader yet must be named below with the
// reason. The list shrinks by itself — a table cannot stay on it once a loader
// targets it.
// `plan_stages` and `reviews` were on this list and have loaders now, so they
// are gone from it — the list shrinks by itself and a test enforces that.
//
// ONE THING THE PLAN_STAGES NOTE GOT WRONG, recorded because the loader was
// written against it: it said to move each milestone through the matrix "so
// `plan_stage_events` records how it got there". An ETL move records nothing.
// `trg_plan_stage_move` opens with `IF app_is_etl() THEN RETURN NEW`, which
// returns before the `INSERT INTO plan_stage_events` at the end of that
// function — so the bypass that lets the loader keep its own timestamps also
// costs it the history. `0060_plans.sql` says the true thing at the table
// itself: "the ETL synthesises one row per non-pending stage", and
// `from_status` is nullable "for a synthesised opening row". `plans.mjs` does
// that. The rest of the note held: insert every milestone first, then stamp the
// acceptance, then the statuses, because every insert clears the acceptance and
// `status`/`note` do not.
// UPDATE-ONLY TRIGGERS WITH NO TRANSITION TO PRESENT, each with the reason — keyed by table AND
// trigger, so a second such trigger on the same table is not excused by the first.
// `test/loaders.test.mjs` refuses an entry the migrations no longer declare, and verifier T one the
// live trigger list no longer holds.
export const NO_TRANSITION = {
  accounts: {
    accounts_poster_first_name: 'it copies a renamed account\'s first name onto the account\'s projects '
      + '(0318). The loader inserts every account before any project (`requests` runs `after` '
      + '`accounts`), so an account inserted at its final name has no projects to copy to, and each '
      + 'project\'s own insert trigger, `requests_set_poster_first_name`, reads the name already loaded. '
      + 'A later rename — a delta load, a repair — is an UPDATE, and fires it.',
  },
};

export const NOT_YET_LOADED = {
  sessions: 'never loaded, by decision: every account signs in afresh at cutover, so `sessions` '
    + 'starts empty and `sessions_revoke_elevations` has nothing to replay. If sessions are ever '
    + 'imported, a revoked one must be inserted live and then revoked — inserted already revoked, '
    + 'its family\'s moderator elevations would stay live.',
  uploads: 'never loaded today: the migration carries every photograph as an address with no upload '
    + 'behind it (0302), so no loader writes `uploads`. If one ever mints uploads for migrated '
    + 'photographs (docs/TODO.md 52a), it must insert each LIVE — `detached_at` NULL — and let the '
    + 'release decide: `uploads_held_stays` refuses letting go of a held upload only on UPDATE, so a '
    + 'row inserted already let go while a gallery holds it would slip past the one invariant that '
    + 'keeps a shown photograph from being deleted.',
};

// ---------------------------------------------------------------------------
// Loaders with no fidelity verifier, and why
//
// A fidelity verifier compares what landed against the document it came from.
// The arithmetic gate and the runner's independent count already prove no row
// went missing; this is the other question, and `L1` and `L2` are what it
// looks like answered.
//
// A loader may be excused, and must say why. `test/loaders.test.mjs` fails if
// one is neither covered nor listed here, and fails again if one is listed
// here after gaining a verifier — so the list shrinks by itself.
export const NO_FIDELITY_VERIFIER = {
  plans: 'it loads nothing, because a payment schedule belongs to a hire and there are no '
    + 'hires — the same zero `engagements` reports, one step further down. There are no rows to '
    + 'compare. What a verifier would have to check the day a plan loads is not row-for-row '
    + 'fidelity but the two things the doors do on the loader\'s behalf: that `total_amount` and '
    + '`paid_amount` equal a recompute off the milestones, and that every non-pending milestone '
    + 'has exactly one synthesised opening event.',
  reviews: 'it loads nothing: no application has ever been approved, so the review gate has '
    + 'never opened and the collection is empty. Verifier H already states the relation that '
    + 'matters here — the rating aggregates equal a from-scratch recompute — and it begins '
    + 'checking by itself the moment a review exists, without knowing this loader wrote it.',
  engagements: 'it loads nothing and inserts nothing — it reconciles `hires` against approved '
    + 'applications, and today there are none of either. `L` covers the structure and, more '
    + 'usefully, states the relation `engagements = approved applications`, which begins '
    + 'checking by itself the moment an approval exists. There are no rows to compare.',
};
