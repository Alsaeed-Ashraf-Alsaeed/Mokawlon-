// منصة مقاولون — where the ETL must present a transition, not an end state.
//
// Seventy-four triggers in this schema fire on UPDATE and never on INSERT, by
// `pg_trigger`'s own bits at 0577, which added the record of an account's deletion, `accounts_deletion_recorded` (seventy-three
// at 0570, which added wanted properties' `properties_met_wish_stays_closed`, seventy-two at 0568, which added the goods wanted half's `listings_met_wish_stays_closed`, seventy-one at 0553, which added the goods round's `listings_sold_round_resets`, seventy at 0544, which dropped the payment plan's `plan_stage_move`, seventy-one before it, sixty-nine at 0515, sixty-six at 0503, sixty-five at 0498, fifty-nine at 0487, fifty-eight at 0479, fifty-seven at 0476, fifty-six at 0472, fifty-one at 0447, forty-seven at 0424, forty-two at 0396, thirty-nine at 0370). A loader that inserts a row
// at its final state does not fire them, gets no error, and produces a table that looks
// right. Five of them have work a load must present:
//
//   applications . application_approval   AFTER  UPDATE OF status
//   reviews      . reviews_reply          BEFORE UPDATE OF reply
//   messages     . messages_withdrawn     AFTER  UPDATE OF deleted_at
//   sessions     . sessions_revoke_elevations  AFTER UPDATE OF revoked_at
//   uploads      . uploads_held_stays     BEFORE UPDATE OF detached_at  (0304)
//
// and sixty-seven have nothing to present on load, each declared in
// NO_TRANSITION below with the reason, by what its function does.
//
// The first of them already bit: `requests.mjs` inserted applications at their
// source status, and an approved one produced no engagement, no rejected
// rivals and no `inProgress` request — silently, because every application in
// today's export happens to be `pending`.
//
// (HISTORY, kept for the lesson: the payment plan is retired and 0544 dropped its triggers.)
// `plan_stages` was the one whose failure looks correct. `plan_stage_move` does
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
// THE SET IS THE CATALOGUE'S, NOT A SPELLING (LB-6f F2). It was the seven
// written `UPDATE OF <column>`, and a transition written with `WHEN` alone —
// three of them tell the moderators a submission came back — was outside it,
// skipped by a final-state insert exactly as an `UPDATE OF` is.
//
// `test/loaders.test.mjs` enforces this against the migrations' trigger list,
// and verifier T against the database's: a loader whose `targets` include one
// of these tables must declare the TRIGGER in `TRANSITIONS`, keyed by table and
// trigger, and a table with no loader yet must be named below with the reason,
// per trigger too. Keyed by table alone, a second such trigger on a planned
// table passed both witnesses (LB-6f F1). The list shrinks by itself — a table
// cannot stay on it once a loader targets it.
// `reviews` was on this list and has a loader now, so it is gone from it — the
// list shrinks by itself and a test enforces that. `plan_stages` left it the
// same way, came back when its loader was retired with the payment plan (the
// owner, 27 Nov 2026: «the payemnt plan remove it»; pathwalk D5a), and is gone
// again: 0544 dropped `plan_stage_move` (pathwalk D5b).
//
// ONE THING THE PLAN_STAGES NOTE GOT WRONG (history too), recorded because the loader was
// written against it: it said to move each milestone through the matrix "so
// `plan_stage_events` records how it got there". An ETL move records nothing.
// `trg_plan_stage_move` opens with `IF app_is_etl() THEN RETURN NEW`, which
// returns before the `INSERT INTO plan_stage_events` at the end of that
// function — so the bypass that lets the loader keep its own timestamps also
// costs it the history. `0060_plans.sql` says the true thing at the table
// itself: "the ETL synthesises one row per non-pending stage", and
// `from_status` is nullable "for a synthesised opening row". `plans.mjs` did
// that, until it was retired (pathwalk D5a). The rest of the note held: insert every milestone first, then stamp the
// acceptance, then the statuses, because every insert clears the acceptance and
// `status`/`note` do not.
// UPDATE-ONLY TRIGGERS WITH NO TRANSITION TO PRESENT, each with the reason — keyed by table AND
// trigger, so a second such trigger on the same table is not excused by the first, and naming the
// FUNCTION it runs, because the reason is a claim about what that function does: a trigger re-pointed
// at another function is no longer excused. `test/loaders.test.mjs` refuses an entry the migrations
// no longer declare, and verifier T one the live trigger list no longer holds, each by function too.
// A planned trigger names no function: a loader that presents the change runs whatever it runs.
//
// Thirty of them are five things a function does, each read from its body at 0333. Each body is
// pinned, with what an excuse rests on outside this set, by `test/transitions.db.test.mjs`: an edit to one
// sends its editor back here (T-2 F2).
const STAMPS = 'it sets `updated_at` to now() when a row changes. A loaded row carries the time its '
  + 'source gives it, which is the time the load wants, so a row inserted at its final state skips '
  + 'nothing it needs.';
const REFUSES = 'it writes nothing, and only refuses an update or a delete it judges wrong. An insert is '
  + 'neither, so a row inserted at its final state skips nothing it does.';
// 0515: the hire waits for the customer's answers.
const ANSWERS_FIRST = 'it writes nothing, and only refuses a hire (a quote\'s status becoming approved) while a contractor\'s price or schedule waits '
  + 'for the customer\'s answer (0515). It opens with the load\'s bypass: a loaded hire is history, not a customer\'s decision, so the '
  + 'loader is never asked. An insert is not a hire by the door, and a row inserted at its final state skips nothing it does.';
// 0525: an offer a block ended stays closed.
const BLOCK_CLOSED_STAYS = 'it writes nothing, and only refuses a status change of an offer a block ended (`closed_by_block_at`, 0525). It opens with the load\'s '
  + 'bypass, and the loader never writes the mark (only `trg_blocks_tell` does, and never in ETL mode), so a row inserted at its final state skips nothing it does.';
// 0532 (MOD-CANCEL): an offer a moderator's cancel of the project ended stays as it is.
const MODERATOR_CANCELLED_STAYS = 'it writes nothing, and only refuses a status change of an offer a moderator\'s cancel of the project ended (`cancelled_by_moderator_at`, 0532). It opens with the load\'s '
  + 'bypass, and the loader never writes the mark (only `project_cancel_by_moderator` does, and never in ETL mode), so a row inserted at its final state skips nothing it does.';
// 0479: a quote's hire mark goes with its state.
const LOST_MARK_FOLLOWS = 'it clears a quote\'s mark of a hire that turned it out (`lost_to_hire_at`, 0479) when its status '
  + 'is written to anything but rejected. The load writes no mark: only a hire through the customer\'s door does, and never '
  + 'in ETL mode (`trg_application_approval`\'s rivals), so a quote loaded at its final state has none to clear, and its '
  + 'status UPDATE after the insert does not fire it (its WHEN asks for a mark).';
const EMAIL_UNVERIFIES = 'it clears the email\'s verification when the email changes after it was '
  + 'given. The load writes neither an account\'s email nor its verification (`accounts.mjs` carries '
  + 'neither), so it has no change of either to present.';
// THE SOURCE HAS THE CHECKED NAME. This said a source holds no history of the name, and it does: both
// clients copied the account's name into the verification request when it was submitted
// (`contractorName`, which `moderation.mjs` loads as `verification_requests.contractor_name`). Firebase's
// users update rule leaves `name` writable and the badge server-owned, and no function reacts to a
// rename, so an account renamed after its verification is verified there under its new name
// (mokawlon-2a's reviewer, T-2 F1, measured on a rolled-back load).
const RENAME_UNVERIFIES = 'it clears a verification when the name changes after it was given (owner '
  + 'decision Y, 11 September 2026: re-check on rename). The load inserts each account once, at its '
  + 'current name, and has no rename to present. The name that was checked is loaded beside it, as the '
  + 'request\'s `contractor_name`, and the request\'s own insert sets the badge (`trg_verification_badge`, '
  + 'which runs for the load). Where the two names differ once folded with `ar_fold` and trimmed of every '
  + 'edge character either client trims (`EDGE`, as this trigger\'s WHEN judges a rename since 0357), the '
  + 'loader lifts the badge itself, '
  + 'right after that insert, to the state a rename after cutover leaves (`moderation.mjs`, flagged '
  + '`badge_lifted_renamed`): the owner decided on 17 October 2026 that a contractor Firebase let rename '
  + 'after verification verifies again from the beginning.';
const TELLS_AGAIN = 'it tells the moderators when a reviewed submission comes back to pending. A loaded '
  + 'submission is inserted once, at its status: one pending is in the moderators\' queue by that '
  + 'status, and the INSERT trigger that tells them of a new one runs the same function, which returns '
  + 'for the load (`app_is_etl()`), so the load sends no notice either way.';
// 0396 (S-A, the property deal): an ad leaving the live set voids its OPEN deal proposal. A deal is born only after cutover, by
// an owner's proposal in the app; Firebase has no such document and no loader writes `property_deals`, so a property the load
// inserts at its final state has no open proposal for the leaving to void. The function writes only `property_deals`, and only
// rows in state 'proposed'.
const VOIDS_DEAL = 'it voids the open deal proposal of an ad that leaves the live set (0396), and tells its person named (0434). A '
  + 'deal is made only by an owner\'s proposal in the app after cutover and no loader writes `property_deals`, so a property '
  + 'inserted at its final state has no open proposal for it to void, and so nobody to tell; and in ETL mode it tells nobody.';
// 0402 (S-B, the rating counters): a review that is re-rated, taken down, put back or moved to another subject moves the counter of
// the account it is about (`account_ratings`). The loader inserts each review ONCE, at its final state, taken down or not, and the
// AFTER INSERT trigger of the same function counts what is inserted (`reviews_rating_delta_row`, `property_reviews_rating_delta_row`:
// a review that arrives taken down adds nothing), so a row inserted at its final state skips nothing this one does. A change after
// cutover is an UPDATE and fires it. Verifier H holds the claim by a recount: every account's counters against the reviews that loaded.
const COUNTS_BY_DELTA = 'it moves an account\'s rating counter by the change a review\'s rate, takedown or subject makes (0402), and '
  + 'the contractor\'s stored overall with it (0456). The load inserts each review once, at its final state, and the INSERT trigger '
  + 'of the same function counts a review as inserted (nothing, for one that arrives taken down), so a row inserted at its final '
  + 'state skips nothing it does; verifier H recounts every account\'s counters against the reviews that loaded, and every '
  + 'profile\'s overall against its counters.';
// 0413 (S-G1, the goods deal and rating): the twins of the two above, for a goods listing. A goods deal and its rating are made
// only in the app after cutover, and no loader writes `listing_deals` or `listing_reviews`.
const REOPENS_DEAL = 'it marks the confirmed deal that closed a property as reopened when the ad leaves deal_status closed (0424), '
  + 'so «عقاراتي» stops naming its taker. A deal is made only in the app after cutover and no loader writes `property_deals`, so a '
  + 'property inserted at its final state, closed or not, has no confirmed deal for it to mark.';
const VOIDS_LISTING_DEAL = 'it voids the open deal proposal of a goods listing that leaves the live set (0413), and tells its person '
  + 'named (0434). A deal is made only by a publisher\'s proposal in the app after cutover and no loader writes `listing_deals`, so a '
  + 'listing inserted at its final state has no open proposal for it to void, and so nobody to tell; and in ETL mode it tells nobody.';
const COUNTS_GOODS_BY_DELTA = 'it moves an account\'s goods rating counter by the change a goods rating\'s rate, takedown or subject '
  + 'makes (0413). A goods rating is written only in the app after cutover and no loader writes `listing_reviews`, so the load has '
  + 'no such row to insert or to change.';
// 0447 (closed chats): an advert that closes or reopens marks its chats at COMMIT and tells their people; a good put back on sale
// marks the confirmed deal that sold it as reopened (the twin of 0424). Every thread the load writes is a general one, about no
// advert (`chats.mjs`), and no loader writes `listing_deals`.
const MARKS_CHATS = 'it marks the chats about an advert whose deal status or deletion moved, at COMMIT, and tells their people '
  + '(0447, `advert_chats_sync`). Every thread the load writes is a general one, about no advert (`chats.mjs`), so an advert '
  + 'inserted at its final state has no chat about it to mark; a chat opened about it later is marked as it is inserted '
  + '(`conversations_born_closed`); and in ETL mode the sync tells nobody. A later move (a delta load, a repair) is an UPDATE, '
  + 'and fires it.';
const MARKS_PROJECT_CHATS = 'it marks the chats about a project whose status or deletion moved, at COMMIT, and tells their people '
  + '(0447, `advert_chats_sync`). Every thread the load writes is a general one, about no project (`chats.mjs`), so a project '
  + 'inserted at its final state has no chat about it to mark; and in ETL mode the sync tells nobody.';
// 0553 (goods PT1a): a good put back on sale after a round of takes starts the round again.
const RESETS_SOLD_ROUND = 'it sets `sold_quantity` back to 0 on the row being updated when a good leaves deal_status sold '
  + '(0553). It writes no other row and no notice. The loader writes no `sold_quantity`, so a listing inserted at its final state '
  + 'carries the default 0, which is what a good with no take of this round holds; a later move out of sold is an UPDATE, and fires it.';
const REOPENS_LISTING_DEAL = 'it marks the confirmed deal that sold a good as reopened when the good leaves deal_status sold '
  + '(0447, the twin of 0424). A deal is made only in the app after cutover and no loader writes `listing_deals`, so a listing '
  + 'inserted at its final state, sold or not, has no confirmed deal for it to mark.';
// 0468, 0471, 0472 (the owner, 16 Nov 2026, first-hand: «tell everyone about everything»): an advert marked «محجوز» or back
// to available, and a saved advert or project leaving the board or coming back, tell the people it concerns. Each of the
// three functions writes only `notifications`, and opens with `IF app_is_etl() THEN RETURN NULL`, so in the load it writes
// nothing at all; a row the load inserts at its final state was reserved, or off the board, in history, which is not news.
// 0577 (legal issue 28-a): an account's deletion is recorded as one of the person's data requests.
const RECORDS_DELETION = 'it records an account\'s deletion as one of the person\'s data requests when `deleted_at` is first '
  + 'set (0577). It opens with the load\'s bypass (`app_is_etl()`) and writes nothing in ETL mode, and the load writes no '
  + 'account\'s deletion (`load/accounts.mjs` carries none): a deletion in history is not a request this platform answered. A '
  + 'deletion after cutover is an UPDATE, and fires it.';
const TELLS_RESERVED = 'it tells an advert\'s chat contacts and savers when it is marked «محجوز», or back to available (0468). '
  + 'It writes only notices, and returns at once in ETL mode (`app_is_etl()`), so the load writes nothing through it; an '
  + 'advert inserted at its final deal status has no change of it to tell. A change after cutover is an UPDATE, and fires it.';
const TELLS_ADVERT_SAVERS = 'it tells the people who saved a property or a listing when it leaves the board or comes back '
  + '(0471). It writes only notices, and returns at once in ETL mode (`app_is_etl()`), so the load writes nothing through it; '
  + 'an advert inserted at its final state has no crossing of the board to tell. A change after cutover is an UPDATE, and '
  + 'fires it.';
const TELLS_PROJECT_SAVERS = 'it tells the contractors who saved a project when it leaves the board or comes back (0472). It '
  + 'writes only notices, and returns at once in ETL mode (`app_is_etl()`), so the load writes nothing through it; a project '
  + 'inserted at its final state has no crossing of the board to tell. A change after cutover is an UPDATE, and fires it.';
// 0476: a contractor someone saved leaving the directory, or coming back, tells the savers; the same shape as the three above.
const TELLS_CONTRACTOR_SAVERS = 'it tells the people who saved a contractor when the contractor leaves the directory or comes back '
  + '(0476). It writes only notices, and returns at once in ETL mode (`app_is_etl()`), so the load writes nothing through it; '
  + 'an account inserted at its final state has no crossing of the directory to tell, and the savers it would tell are loaded '
  + 'after it. A change after cutover (a suspension, its end, a deletion) is an UPDATE, and fires it.';
// 0487: a hire that ends ends the requests still open on it. Asks are born only in the app after cutover, each by its door (0481),
// and no loader writes `project_asks`.
const ENDS_OPEN_ASKS = 'it ends the requests still open on a hire when the hire ends, completed or cancelled (0487), answered at '
  + 'that moment. A request is born only in the app after cutover, by its door (0481), and no loader writes `project_asks`, so a '
  + 'hire the load ends has none open to end. A hire ended after cutover is an UPDATE, and fires it.';
// 0498 (the owner, 20 Nov 2026: «no one can publish a project or a good or contacting anyone without nafath verficatIon»):
// the owner's own put-back of a project, a good, an advert, an ad or a quote, and a site visit proposed or confirmed, is
// refused to an account Nafath has not verified while the platform asks. A guard: it raises or lets the row through, and
// writes nothing.
const ASKS_NAFATH = 'it refuses the owner\'s own put-back (a project back to review or open; a good, an advert or an ad back to '
  + 'review, switched back on, or taken back from sold or closed; a quote filed again) and a site visit proposed or confirmed, to an '
  + 'account Nafath has not verified while the platform asks (0498). It writes nothing, and asks nobody in ETL mode '
  + '(`nafath_stops_me`, `app_is_etl()`; an UPDATE by anyone but the row\'s owner is let through before it asks), so the load '
  + 'passes through it; a row the load inserts at its final state was put back, if ever, in history. A put-back after cutover '
  + 'is an UPDATE by its owner, and fires it.';
// 0503: a milestone's end date as the offer had it, kept when the hire moved the offer's dates, goes with its dates. Milestones
// are born only in the app after cutover (0481), and no loader writes `milestones`.
const OFFERED_END_FOLLOWS = 'it clears a milestone\'s end date as the offer had it (`offered_ends_on`, 0503) when a change moves '
  + 'the milestone\'s dates. Milestones are born only in the app after cutover, by the hire\'s seeding and the chat\'s doors '
  + '(0481), and no loader writes `milestones`, so the load has none to clear. A milestone whose dates move after cutover is an '
  + 'UPDATE, and fires it.';
const by = (fn, why) => Object.freeze({ fn, why });

export const NO_TRANSITION = {
  account_consents: { account_consents_append_only: by('deny_change', REFUSES) },
  account_moderation: { account_moderation_append_only: by('deny_change', REFUSES) },
  accounts: {
    accounts_city_reaches_portfolio: by('trg_accounts_city_reaches_portfolio', 'it carries a moved '
      + 'contractor\'s city onto the portfolio photographs that name none of their own (0335). The loader '
      + 'inserts every account before any photograph (`contractors` runs `after` `accounts`), so an account '
      + 'inserted at its final city has no photographs to carry it to, and each photograph\'s own insert '
      + 'trigger, `contractor_portfolio_effective_city`, reads the city already loaded (and stores its region '
      + 'beside it, 0546). A later move — a delta '
      + 'load, a repair — is an UPDATE, and fires it.'),
    accounts_deletion_recorded: by('trg_accounts_deletion_recorded', RECORDS_DELETION),
    accounts_email_unverified: by('trg_accounts_email_unverified', EMAIL_UNVERIFIES),
    accounts_poster_first_name: by('trg_poster_first_name', 'it copies a renamed account\'s first name '
      + 'onto the account\'s projects (0318). The loader inserts every account before any project '
      + '(`requests` runs `after` `accounts`), so an account inserted at its final name has no projects to '
      + 'copy to, and each project\'s own insert trigger, `requests_set_poster_first_name`, reads the name '
      + 'already loaded. A later rename — a delta load, a repair — is an UPDATE, and fires it.'),
    accounts_rename_unverifies: by('trg_accounts_rename_unverifies', RENAME_UNVERIFIES),
    accounts_saved_tells: by('trg_saved_contractor_tells_savers', TELLS_CONTRACTOR_SAVERS),
    accounts_touch: by('touch_updated_at', STAMPS),
  },
  app_config: { app_config_touch: by('touch_updated_at', STAMPS) },
  app_version: { app_version_touch: by('touch_updated_at', STAMPS) },
  applications: {
    applications_refile_needs_nafath: by('trg_needs_nafath', ASKS_NAFATH),
    applications_visit_needs_nafath: by('trg_needs_nafath', ASKS_NAFATH),
    applications_answer_first: by('trg_applications_answer_first', ANSWERS_FIRST),
    applications_block_closed_stays: by('trg_applications_block_closed_stays', BLOCK_CLOSED_STAYS),
    applications_closed_terms: by('trg_applications_closed_terms', REFUSES),
    applications_hired_terms: by('trg_applications_hired_terms', REFUSES),
    applications_lost_to_hire_follows: by('trg_applications_lost_to_hire_follows', LOST_MARK_FOLLOWS),
    applications_moderator_cancelled_stays: by('trg_applications_moderator_cancelled_stays', MODERATOR_CANCELLED_STAYS),
    applications_touch: by('touch_updated_at', STAMPS),
  },
  complaint_counters: { complaint_counters_forward_only: by('complaint_counter_guard', REFUSES) },
  complaint_evidence: { complaint_evidence_append_only: by('complaint_evidence_change_guard', REFUSES) },
  complaint_timeline: { complaint_timeline_append_only: by('deny_change', REFUSES) },
  complaints: {
    complaints_immutable_intake: by('complaints_guard', REFUSES),
    complaints_touch: by('touch_updated_at', STAMPS),
  },
  content_views: { content_views_frozen: by('trg_content_views_frozen', REFUSES) },
  contractor_profiles: { contractor_profiles_touch: by('touch_updated_at', STAMPS) },
  engagements: {
    engagement_ends_open_asks: by('trg_engagement_ends_open_asks', ENDS_OPEN_ASKS),
    engagement_parties_frozen: by('trg_engagement_parties_frozen', REFUSES),
  },
  ideabooks: { ideabooks_touch: by('touch_updated_at', STAMPS) },
  listing_reviews: { listing_reviews_rating_delta_edit: by('trg_rating_delta', COUNTS_GOODS_BY_DELTA) },
  listings: {
    listings_republish_needs_nafath: by('trg_needs_nafath', ASKS_NAFATH),
    listings_tell_moderators_again: by('trg_submission_tells_moderators', TELLS_AGAIN),
    listings_touch: by('touch_updated_at', STAMPS),
    listings_void_deals: by('trg_listings_void_deals', VOIDS_LISTING_DEAL),
    listings_chats_follow: by('trg_advert_chats_follow', MARKS_CHATS),
    listings_reopen_deals: by('trg_listings_reopen_deals', REOPENS_LISTING_DEAL),
    listings_reserved_tells: by('trg_advert_reserved_tells', TELLS_RESERVED),
    listings_saved_tells: by('trg_saved_advert_tells_savers', TELLS_ADVERT_SAVERS),
    listings_sold_round_resets: by('trg_listings_sold_round_resets', RESETS_SOLD_ROUND),
    // 0568 (goods B10, the wanted half): a met wanted post never leaves «تم البيع»; it opens with the load's bypass, and no
    // loader writes `listing_deals`, so a load meets no met post.
    listings_met_wish_stays_closed: by('trg_listings_met_wish_stays_closed', REFUSES),
  },
  messages: { messages_immutable: by('trg_messages_immutable', REFUSES) },
  milestones: { milestones_offered_end_follows: by('trg_milestones_offered_end_follows', OFFERED_END_FOLLOWS) },
  negotiation_rounds: { negotiation_rounds_append_only: by('deny_change', REFUSES) },
  plan_stage_events: { plan_stage_events_append_only: by('deny_change', REFUSES) },
  project_plans: { project_plans_touch: by('touch_updated_at', STAMPS) },
  properties: {
    properties_republish_needs_nafath: by('trg_needs_nafath', ASKS_NAFATH),
    properties_tell_moderators_again: by('trg_submission_tells_moderators', TELLS_AGAIN),
    properties_touch: by('touch_updated_at', STAMPS),
    properties_reopen_deals: by('trg_properties_reopen_deals', REOPENS_DEAL),
    properties_void_deals: by('trg_properties_void_deals', VOIDS_DEAL),
    properties_chats_follow: by('trg_advert_chats_follow', MARKS_CHATS),
    properties_reserved_tells: by('trg_advert_reserved_tells', TELLS_RESERVED),
    properties_saved_tells: by('trg_saved_advert_tells_savers', TELLS_ADVERT_SAVERS),
    // 0570 (wanted properties): a met wanted property never leaves «مغلق»; it opens with the load's bypass, and no loader writes
    // `property_deals`, so a load meets no met post.
    properties_met_wish_stays_closed: by('trg_properties_met_wish_stays_closed', REFUSES),
  },
  property_reviews: { property_reviews_rating_delta_edit: by('trg_rating_delta', COUNTS_BY_DELTA) },
  // 0370 (REPORT-HOLD): a report leaving pending lets go the pictures it held. What a report holds is written only by
  // B5 and B6 dropping a picture under it after cutover (`portfolio_report_hold`); no loader writes
  // `report_held_photos`, so a report the load inserts at its closed status holds nothing for the close to let go.
  reports: {
    report_closed_lets_held_photos_go: by('trg_report_closed_lets_held_photos_go', 'it deletes the rows a report '
      + 'held pictures by when the report leaves pending (0370), and their uploads go through the release. Those rows '
      + 'are written only by a contractor dropping a picture from a reported project after cutover; no loader writes '
      + '`report_held_photos`, so a report inserted at its closed status has none to delete.'),
  },
  // 0373: a project put back in the queue by a moderator, and a verification resubmitted, tell the moderators too.
  requests: {
    requests_republish_needs_nafath: by('trg_needs_nafath', ASKS_NAFATH),
    requests_tell_moderators_again: by('trg_submission_tells_moderators', TELLS_AGAIN),
    requests_touch: by('touch_updated_at', STAMPS),
    requests_chats_follow: by('trg_advert_chats_follow', MARKS_PROJECT_CHATS),
    requests_saved_tells: by('trg_saved_project_tells_savers', TELLS_PROJECT_SAVERS),
  },
  reviews: { reviews_rating_delta_edit: by('trg_rating_delta', COUNTS_BY_DELTA) },
  // 0514: the schedule talk's rows are a record, never changed (the loader writes none: there is no Firestore source).
  schedule_rounds: { schedule_rounds_append_only: by('deny_change', REFUSES) },
  sponsored_ads: {
    sponsored_ads_republish_needs_nafath: by('trg_needs_nafath', ASKS_NAFATH),
    sponsored_ads_tell_moderators_again: by('trg_submission_tells_moderators', TELLS_AGAIN),
    sponsored_ads_touch: by('touch_updated_at', STAMPS),
  },
  verification_requests: {
    verification_requests_tell_moderators_again: by('trg_submission_tells_moderators', TELLS_AGAIN),
    verification_requests_touch: by('touch_updated_at', STAMPS),
  },
};

// Per trigger, like the rest: the reason is what a loader of that table will have to do for THAT trigger.
export const NOT_YET_LOADED = {
  sessions: {
    sessions_revoke_elevations: 'never loaded, by decision: every account signs in afresh at cutover, so '
      + '`sessions` starts empty and `sessions_revoke_elevations` has nothing to replay. If sessions are ever '
      + 'imported, a revoked one must be inserted live and then revoked — inserted already revoked, '
      + 'its family\'s moderator elevations would stay live.',
  },
  uploads: {
    uploads_held_stays: 'never loaded today: the migration carries every photograph as an address with no '
      + 'upload behind it (0302), so no loader writes `uploads`. If one ever mints uploads for migrated '
      + 'photographs (docs/TODO.md 52a), it must insert each LIVE — `detached_at` NULL — and let the '
      + 'release decide: `uploads_held_stays` refuses letting go of a held upload only on UPDATE, so a '
      + 'row inserted already let go while a gallery holds it would slip past the one invariant that '
      + 'keeps a shown photograph from being deleted.',
  },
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
  reviews: 'it loads nothing: no application has ever been approved, so the review gate has '
    + 'never opened and the collection is empty. Verifier H already states the relation that '
    + 'matters here — the rating aggregates equal a from-scratch recompute — and it begins '
    + 'checking by itself the moment a review exists, without knowing this loader wrote it.',
  engagements: 'it loads nothing and inserts nothing — it reconciles `hires` against approved '
    + 'applications, and today there are none of either. `L` covers the structure and, more '
    + 'usefully, states the relation `engagements = approved applications`, which begins '
    + 'checking by itself the moment an approval exists. There are no rows to compare.',
};
