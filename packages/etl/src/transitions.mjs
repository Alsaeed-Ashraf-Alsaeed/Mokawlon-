// منصة مقاولون — where the ETL must present a transition, not an end state.
//
// Five triggers in this schema fire on `UPDATE OF <column>` and never on
// INSERT. A loader that inserts a row at its final state does not fire them,
// gets no error, and produces a table that looks right:
//
//   applications . application_approval   AFTER  UPDATE OF status
//   plan_stages  . plan_stage_move        BEFORE UPDATE OF status
//   reviews      . reviews_reply          BEFORE UPDATE OF reply
//   messages     . messages_withdrawn     AFTER  UPDATE OF deleted_at
//   sessions     . sessions_revoke_elevations  AFTER UPDATE OF revoked_at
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
// `plan_stages` FIRST, deliberately, not in list order: it is the only one of
// the three where a reader checking the obvious number gets the reassuring
// answer. The money is right and the history that proves how it got there is
// empty.
export const NOT_YET_LOADED = {
  plan_stages: 'the plans loader is not written. When it is: insert each stage at its '
    + 'ORIGINAL status and move it through the matrix, so `plan_stage_events` records how '
    + 'it got there. `plan_totals` will make the money add up either way, which is exactly '
    + 'what makes getting this wrong hard to see. THE ORDER MATTERS: insert every stage first; '
    + 'then stamp `accepted_by_contractor_at` and `accepted_total` together (a CHECK requires '
    + 'both), from `acceptedAt` or the first start; then move the stages. Every stage insert '
    + 'clears the plan\'s acceptance and moves its version, deliberately and with no loader '
    + 'exemption, so an acceptance stamped before the stages are in is silently wiped — and '
    + '`plan_recount` finishes a job only on an accepted schedule or one paying the last '
    + 'figure agreed.',
  reviews: 'the reviews loader is not written. A review whose reply is already present must '
    + 'be inserted without it and then updated, or `reviews_reply` never runs. Today there '
    + 'are zero reviews in the source, so this costs nothing yet.',
  sessions: 'never loaded, by decision: every account signs in afresh at cutover, so `sessions` '
    + 'starts empty and `sessions_revoke_elevations` has nothing to replay. If sessions are ever '
    + 'imported, a revoked one must be inserted live and then revoked — inserted already revoked, '
    + 'its family\'s moderator elevations would stay live.',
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
  engagements: 'it loads nothing and inserts nothing — it reconciles `hires` against approved '
    + 'applications, and today there are none of either. `L` covers the structure and, more '
    + 'usefully, states the relation `engagements = approved applications`, which begins '
    + 'checking by itself the moment an approval exists. There are no rows to compare.',
};
