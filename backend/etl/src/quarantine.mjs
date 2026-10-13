// منصة مقاولون — the closed list of things that can go wrong with a row.
//
// `migration_runs` already enforces `source_rows = loaded_rows + quarantined`
// in the database, so nothing is dropped without being counted. That makes
// "accounted for" true by construction — and only as useful as the reasons
// being LOUD. A row parked under a label nobody chose deliberately is counted
// and undecided, which reads as handled. (`mokawlon-40`'s "quarantine as a
// silent bucket".)
//
// So both vocabularies below are closed, and using something not in them
// throws. Adding one is a deliberate edit to this file, with a sentence saying
// what a person should DO about a row that lands there — which is the part
// that stops the hundredth case getting a generic label.
//
// TWO KINDS OF WRONG, and the database already knows the difference.
//
// `migration_runs_check` is `source_rows = loaded_rows + quarantined`, so a
// quarantined row is one that did NOT load: the arithmetic has no room for a
// row that is both. The migration plan says `sentinel_city` "loads with
// city_id NULL + quarantine `sentinel_city`" — and that cannot be true of one
// row, because it would be counted twice and the run would refuse to close.
// Building the first loader is what surfaced it.
//
//   QUARANTINE — the row is NOT in the database. Somebody has to decide what
//                to do about a real thing that is now missing.
//   FLAG       — the row IS in the database, with something worth a look.
//                Nobody is blocked; it is a queue of judgement calls.
//
// A flag needs no table: each is findable in SQL by the state that caused it,
// and `city_id IS NULL AND location_raw IS NOT NULL` even has a partial index.
// What it needs is COUNTING, so a run says how many rows a person still owes
// an opinion on rather than leaving that to be noticed.

/**
 * The loader correctly produced nothing from this document.
 *
 * A THIRD kind, and the arithmetic is what forced it. `contractors` reads
 * `users` and most users are not contractors; it filtered them out before
 * counting, so `sourceRows` was the population the loader had already chosen.
 * `2521 = 2518 + 3` then balanced no matter what the filter dropped — the
 * denominator was self-selected, which is the tautology the runner's
 * independent `loaded` count was written to kill, surviving in the other
 * operand. (`mokawlon-3a`, who checked the operand I had not changed.)
 *
 * What it hid: five documents matched neither `wasCustomer === false` nor
 * `=== true`, because a field that is absent, null, `0` or the string
 * `"false"` satisfies neither. All five are junk in this export. That is a
 * fact about this export, not a property of the pipeline: a real contractor
 * whose flag was never written would vanish from the directory with every
 * check green.
 *
 * These are recorded, not quarantined. `kind = 'expected'` keeps them out of
 * the queue a person works while keeping them inside the arithmetic — no
 * document leaves the source without a row saying where it went.
 */
export const EXPECTED = {
  config_not_settings: 'A document in a config collection that is not a setting. `info/1` is `{updated: true}` \u2014 a deploy marker the app wrote once and nothing reads. Recorded so the collection is inside the arithmetic and nobody has to rediscover what it was.',
  customer: 'A user who is not a contractor. `wasCustomer === true`, so there is no directory profile to build and nothing is missing. Here to be counted, not read.',
  good_already_a_listing: 'A `goods` document that a `listings` document already names through its legacySlug. It is in the database — as that listing, loaded from the newer copy which is the better source — so this loader creates nothing from it. Recorded because the arithmetic is over source documents and 623 of the 624 goods are in this state; without a row each they would simply be missing from it.',
  no_was_customer_flag: 'A user whose `wasCustomer` is neither true nor false — absent, null, or some other value. Treated as "not a contractor", which is what the old filter did silently. READ THESE: if one has services, projects or a rating, the flag is wrong and a real contractor is being left out of the directory.',
  no_jobs_done: 'A user document with no completed-jobs list (`jobsDone`), an empty one, or one that is not a list, which both apps read as none: nothing to credit (LB-6e). Here to be counted, not read: every user document passes through this loader, as through `accounts` and `contractors`.',
};

/** The row is not in the database. */
export const REASONS = {
  plan_orphan: 'A payment schedule whose request did not load. Read that request\'s own quarantine reason first — fixing it brings this schedule back with it, and the milestones here are money two people agreed on.',
  plan_duplicate_stage: 'Two milestones in one schedule share a key AND say the same thing in title, amount and date. The whole schedule is parked, because neither default is safe: if they were two real milestones, dropping one loses work the contractor did; if they were one written twice, keeping both invents a milestone whose amount is summed into the debt and into the floor a schedule may finish a job on. The document does not say which. Read it, decide how many milestones there really are, and reload. A collision between milestones that DIFFER is not this — those load, both of them, flagged.',
  plan_no_hire: 'A payment schedule with no live hire on an in-progress project behind it, which is what `plan_open` requires. Expected to be ALL of them today, for the same reason `hire_without_approval` is: no application has ever been approved, so no engagement exists for a schedule to belong to. Read the milestones before dropping one — they are the only record of what was agreed.',
  plan_no_stages: 'An agreement document carrying no milestones at all. `plan_save_structure` refuses an empty schedule, and an empty one is not how a schedule is dropped either. Look at it: an agreement with nothing in it is either an abandoned draft or a write that lost its list.',
  plan_amount_unreadable: 'A milestone whose amount is present but is not a number. The whole schedule is parked rather than loaded, because the alternative is loading that milestone as ZERO — and these amounts are summed into what the contractor is owed and into the floor a schedule may finish a job on, so a silent zero understates a debt and lowers that floor. Read `source_json`, decide what the milestone is worth, and reload. Do NOT confuse this with an advert price in words, which is benign and keeps its text.',
  plan_overflow: 'More milestones than the schema allows, or more photographs than one milestone may carry. The schedule did NOT load. Decide which milestones are real before reloading, because the amounts here sum to what somebody is owed.',
  review_orphan_subject: 'A review about a contractor whose account did not load. Read the account\'s own reason first; this review follows it. The text is in source_json and is somebody\'s account of work that was done.',
  review_bad_rate: 'The rating is missing, unparseable, or outside 1 to 5, which the column refuses. The body may still be worth keeping — decide whether the review is a rating with a broken number or a comment that never had one.',
  review_collision: 'Two source documents resolve to the same review identity. Only the first loaded. Read both: the id is the author and the project date, so a genuine collision means one of those two fields is wrong somewhere.',
  third_party_number_redacted: 'A phone number blanked from a legacy comment author\'s name on load, by owner decision D (YOUR-STEPS, 11 September 2026). Measured before the decision, all seven were a different account\'s number: not the commenter\'s, and not the profile owner\'s. The comment loaded and the rest of the name was kept; only the digits are gone, and they are not recorded here either. Nothing to do unless the count moves past seven, which would mean the export changed.',
  phone_duplicate: 'Two source documents normalise to the same E.164. Only the first loads. Look at both before deciding which one is the account.',
  services_overflow: 'More entries than the schema allows: a contractor\'s or a request\'s services, or a quote\'s negotiation rounds past eight or its proposed milestones past twelve, which the app did not show either (LB-3). The document loaded with the first N; the rest are here, in order, with the whole list in source_json. For services, decide whether any of the overflow is a trade the directory should be filtering on, because right now nobody can search for it.',
  account_not_loaded: 'This document has a contractor profile to build and its account row is not there — so it was quarantined by `accounts` first, and the reason it gives is the one to read. Fixing that reason fixes this row too; nothing here needs a separate decision.',
  chat_orphan: 'A conversation whose two people are not both loaded, or a message whose conversation is not. Firestore packed the pair into the document id and enforced nothing; the schema needs two real accounts. Look at the participants — a thread with one missing party cannot be shown to either of them, and the messages in it are somebody two people wrote to each other.',
  message_sender_not_party: 'A message whose sender is not one of the two people in its thread. Firestore could not refuse this; the schema does. Read it before discarding: either the chat id disagrees with the messages under it, or somebody wrote into a thread they were not in.',
  orphan_advert: 'The advertisement names an account that did not load. Look at that account first: an advert with no publisher cannot be shown, edited or taken down, and the REGA register expects a licensed advertiser behind every property listing.',
  orphan_request: 'The request names a customer that did not load — almost always one of the phone shapes `norm_phone` refuses. Check the customer first: if that account is recoverable, this row is too, and reloading it is cheaper than deciding the request never happened.',
  orphan_application: 'The application names a request or a contractor that did not load. Look at which of the two is missing before deciding: a missing request means the customer deleted it, and a missing contractor is usually a phone shape, which is recoverable.',
  self_application: 'A contractor applied to their own request. The schema forbids it and Firestore did not, so this exists. Almost certainly a test account or somebody exploring the app; confirm it is not two people sharing a number before discarding it.',
  hire_without_approval: 'A hires row with no approved application behind it. Expected to be ALL of them — that is the proof the review gate was never opened.',
  review_orphan_rater: 'A review whose author did not load. The review text is in source_json and is worth reading before it is dropped — a review is an account of work that was done, and the subject may still be in the directory relying on it.',
  self_review: 'Subject and rater are the same account, which the schema refuses with a CHECK. Worth looking at rather than discarding: it is either a test row or evidence that somebody was rating themselves, and the second is a moderation matter rather than a migration one.',
  block_orphan: 'A block whose blocker or blocked party is not an account. The rule that filled this collection required only that the blocked value LOOK like a phone number — `firestore.rules:1641` — while `blocks.blocked_id` is a NOT NULL foreign key, so the source can legitimately hold a block against a number that never signed up. READ THESE FIRST. A block that does not land is a safety setting silently dropped, and `push_allowed` reads this table: the person starts receiving pushes from somebody they blocked, on the day of the cutover, without being told. It is the one reason here with a named person on the other end of nobody looking. (`mokawlon-90`, who measured zero of these in the current export and argued for the branch anyway, because the shape demands it and the data will not always.)',
  duplicate_service: 'A service this contractor already had. Deduplicated by TRADE, not by spelling, so two different words for one trade land here too. Nothing is lost — the trade is on the profile once — and it is recorded rather than skipped so that "fewer trades than services" has an answer other than silence. Read it only if the count climbs, which would mean the app is letting people pick the same trade twice.',
  freetext_overflow: 'Free-text services beyond the twentieth. `services_freetext` is capped at 20 by a CHECK, and these are the ones past it, in order, with the whole list in source_json. Worth a look: free text is where a trade the catalogue does not have ends up, so a long list may be a trade worth adding rather than noise.',
  notification_orphan: 'A notification whose recipient did not load. The person is gone from the database, so there is nobody to show it to — check the account first; if that loads, this will too.',
  push_token_orphan: 'A device token with no owner, or a document with no token. Harmless: a token nobody can attribute cannot be sent to, and handsets re-register on next launch. Never printed with the token itself — a push credential is a sending capability, not an identifier.',
  push_token_reassigned: 'The same device token registered under a SECOND account. `push_tokens.token` is the primary key because a token addresses one handset; Firestore let both rows exist, so the same device could be pushed to as two people. The most recently updated registration loads and the earlier one is parked. Almost always a shared or resold handset, or a logout followed by a different login — but read it if the two accounts look unrelated and the dates are close, because that is what a stolen session looks like too.',
  push_quota_orphan: 'A push meter row whose actor did not load. Self-healing: the meter is per day and resets tomorrow. Here so the arithmetic covers the collection, not because anyone must act.',
  push_quota_unreadable: 'A push meter row with no readable day or count: no `dayStamp`, one that is no calendar day (30 February, or year 0000), or a `sentToday` that is not a whole number from 0 to 2,147,483,647. The functions write both on every send, as `YYYY-MM-DD` and a count, and no client may write the collection, so it takes a hand edit. `day` is required and `sent` checked, so it stopped the whole load (LB-6b; mokawlon-2a\'s reviewer, F3). Firebase\'s `countActorPush` compared the count as it stood (`prev.sentToday || 0`, then `>=`), so words never reached the limit and a huge number held the day. Parked, the meter starts from zero that day, which is how the meter fails anyway: open. Self-healing like an orphan. Here so the arithmetic covers the collection, not because anyone must act.',
  verification_orphan: 'A verification request whose contractor did not load. The badge and the document go with the account, so fixing that account fixes this. READ IT: a verified contractor who loses their verification silently starts again at unverified, and the directory sorts them differently.',
  report_orphan: 'A content report where NEITHER the reporter nor the reported party loaded. Both columns are nullable on purpose — a report outlives either — so this only happens when both are gone, which means the report names nobody. Never printed with its contents: a report is one person\'s accusation about another and this register is read more widely than the table is.',
  location_unresolved: 'A location the user actually typed that resolved to no city. The row LOADED with `city_id` NULL and the raw string kept on it \u2014 nothing is missing, but the row is invisible to every city filter, which for a contractor means invisible to the customers nearest them. The COUNT was always flagged; the STRINGS were not, so \"which spellings need an alias\" could not be answered without re-reading the export. Each one is parked here with its text, so that question is a GROUP BY before cutover rather than a support ticket after it. Three classes seen so far: a real variant the catalogue lacks (\u062c\u064a\u0632\u0627\u0646 for \u062c\u0627\u0632\u0627\u0646), a Latin transliteration (Riyadh, Jeddah) which no Arabic alias can ever match, and a city with a district appended.',
  legacy_slug_unusable: 'An address the site publishes that cannot be stored as a redirect \u2014 empty, or longer than `old_slug` allows. It is decidable and it is somebody\'s 404: that URL is in the sitemap, a crawler holds it, and after cutover nothing will answer for it. None in this export; the branch exists because a loader group is one transaction and a CHECK failure at cutover takes the whole load with it.',
  self_block: 'A block whose blocker and blocked party resolve to the SAME account, which `CHECK (blocker_id <> blocked_id)` refuses. Two phones normalising to one account is how this happens, not somebody blocking themselves — so the thing to look at is the account merge, not the block.',
  saved_orphan: 'A saved contractor, listing, request or property whose target did not load. Harmless individually — a bookmark to something that is gone — but a cluster of them under one collection means that collection\'s loader dropped rows, so count them before deciding they are noise.',
  self_save: 'A saved contractor where the saver and the saved are the same account, which `CHECK (account_id <> contractor_id)` refuses. Same cause as `self_block`: a merge, upstream.',
  ideabook_orphan: 'An ideabook whose owner did not load. The book and every item in it are missing; the owner account is the thing to fix.',
  ideabook_overflow: 'Items beyond the sixtieth in one ideabook. The book loaded with the first sixty in order and the rest are here with their full contents. Decide whether anyone has a book that large legitimately — if so the cap is wrong, and it is a cap this migration introduced rather than one Firestore had.',
  bad_element: 'An array element that is not the map its siblings are — usually a null or a bare string left by an old client — or a map missing what its row needs — or, on a quote (LB-3), a negotiation round or proposed milestone that is not a map, which the app dropped too; or a milestone the app showed that the schema cannot hold: neither an id nor a title, or a key already used on the quote. The element is in source_json; decide whether it was ever meaningful, and if not, this row is safe to close.',
  complaint_check_relaxed: 'A complaint that failed a CHECK and was loaded anyway under the owner session, because a register row is never dropped. Read this one.',
  jobs_without_profile: 'A completed-jobs list (`jobsDone`) on an account that did not load as a contractor — the account did not load, or loaded with no contractor profile — so there is no profile to credit: a completed job belongs to one (LB-6e). Read it beside that account\'s own row; if the account should be a contractor, fix that and the list loads with it. The records name customers\' phones, which stay here and in the export and nowhere else.',
  job_not_a_record: 'An element of a contractor\'s completed-jobs list (`jobsDone`) that is not a job record: not a map, or a map with no id. The app showed the list\'s length in «أعمال منجزة», so it counted this one and the count here is one lower than the app\'s; the website counted only a list\'s strings, so a string here was in its count, and a record never was. Parked under `{path}#jobsDone[n]`; the rest of the list loaded (LB-6e).',
  job_title_withheld: 'A completed job whose old title held a phone number or an identity number, by `titleCarriesNumber` (phone-identity.mjs): every script\'s digits folded, every character that is not a letter dropped, and a Saudi phone number of any kind (mobile, landline, unified, toll-free) or an identity number looked for in what is left; or the record\'s own customer\'s number anywhere among its digits. Wider than P1\'s reading on purpose: P1 cannot read a number spaced by a character outside its separators (a no-break or thin space, a bidi or zero-width mark, a long dash, a newline, a tatweel, and more), and here a false positive costs a title, never the load. The title was the first 60 characters of the project\'s description, or its schedule\'s largest stage, so the number is usually the customer\'s own, typed into the description. The job LOADED, titled «مشروع», or, where a schedule the load finished wrote the job\'s row, with that schedule\'s own title: no customer\'s phone moves over in a job (the owner\'s answer, YOUR-STEPS, 13 October 2026). Registered under `{path}#jobsDone[n].title` with the title\'s length and not its digits; the old title is in the export (LB-6e).',
};

/** The row loaded. Something about it wants a human. */
export const FLAGS = {
  stage_key_deduped: 'Two milestones in one schedule arrived with the same key, so the later one was made unique to load it. The key was derived from list position in an old build, which is how this happens. Check the two milestones are genuinely different work rather than one written twice.',
  sentinel_city: 'Location was empty or «الكل» — a placeholder, not a place. Loaded with city_id NULL and the raw string kept. Expected: ~451 accounts, ~189 listings.',
  city_unmapped: 'A location string that is not a city, an alias, or a fold of either. Loaded with city_id NULL; the string is worth reading, because it may be an alias nobody has added.',
  phone_invalid: `The document id is not a phone \`norm_phone()\` accepts. Loaded with
    phone NULL and legacy_phone set, because \`trg_accounts_identity\` allows exactly
    this for the ETL and losing a person is worse than loading one somebody has to fix.

    THIS IS 630 ACCOUNTS AND 626 OF THEM ARE ONE THING. They are
    \`+966\` followed by the trunk zero — somebody typed the country code and then
    the local form, \`+966 05x xxx xxxx\`. All 626 become a valid Saudi mobile if
    the zero is dropped.

    It is not a porting mistake: \`backend/functions/index.js:451\` rejects them too, so
    these accounts cannot request an OTP in production TODAY. They predate that
    validation and were created through Firebase Phone Auth, which accepted them.
    515 of them are contractors in the public directory and 48 own listings;
    none has ever filed a request, applied, opened a chat or registered a push
    token, which is consistent with nobody being able to sign in.

    The loader keeps them exactly as they are, because the alternative is a
    decision it has no business making: 59 of the 626 would collide with an
    account that already exists under the same number written the other way, so
    normalising merges two accounts and un-merging is not a thing that can be
    done afterwards. Whether to compose them is the owner's call, and until it
    is made the raw value is in legacy_phone where a later pass can find it.`,
  unknown_trade: 'A service string matching no trade and no fold of one. Loaded into services_freetext rather than dropped.',
  partial_document: 'The document loaded but part of it did not — an overflowing list, an array element that was not a map. The missing piece is in migration_quarantine under its own reason with a `#field[n]` source_path, so it is findable rather than gone. Count of documents affected, not of pieces.',
  counter_disagrees: 'The source carried a counter the database maintains by trigger — `quoteResponses`, `applicationsCount`. The loader does not seed it, so the loaded value is what the loaded rows add up to, and any difference from the source number is work that was filed and later deleted. Nothing is broken; the two numbers mean different things and both are in the export. OR a contractor\'s `ratingCount` that is not a whole number, or whose average (`commulativeRating` over it) is not a rating, not a number or outside 1..5, which `rating_avg` cannot hold, or whose sum `rating_sum` cannot hold: the profile loaded unrated, and the profile verifier refuses the commit naming the document, since it compares the count with the source (LB-2c). Read that one: the counters are corrupt.',
  criterion_dropped: 'A per-criterion average the app never showed: a name outside the four criteria (workmanship, punctuality, cleanliness, priceAccuracy), a value that is not a number above zero, or an average beside a rating count of zero, which `score_count > 0` (0030) refuses. Skipped rather than failing the whole load; the app read only the four names, dropped anything at or below zero, and held the rest to 1..5, which is what loaded. For a contractor whose reviews load, `trg_reviews_aggregate` recomputes the averages from them anyway (`load/reviews.mjs`); for a rated one none of whose reviews load, what loaded is what the app showed, and verifier H refuses the commit naming the profile, since no review that loaded backs it.',
  number_clamped: 'A quote one of whose numbers, or one of whose negotiation rounds\' or proposed milestones\', did not load as stated: a price, a cost line, a round\'s price or a milestone\'s amount below zero or over 100,000,000; a day count below zero, over 3,650 or not whole; a VAT rate below zero or over 15; money or a rate with more than two decimal places, which the columns hold to the cent; or a value that is no number at all (a boolean, words, a list), read as the app\'s `asNum` reads it. It loaded as the app showed it, to the cent: nothing below zero, the ceiling above it, whole days (`ServiceApplication.fromJson`, `QuoteRound.fromJson`, `ProposedStage.fromJson`; `kMaxQuotePrice`, `kMaxQuoteDurationDays`, `kMaxVatRate`). The CHECKs hold the same bounds (0040), so before LB-3 one such quote rolled back the whole load. Counted once per quote. The raw numbers are in the export.',
  enum_value_unknown: 'A field held a value its column does not take, or an approval that was not exact. A listing\'s condition, price unit, delivery scope or deal status outside the wire names `load/listings.mjs` lists in ENUM_WIRE loaded NULL, as if unstated. A status (a property\'s, a listing\'s, a sponsored advert\'s, a quote\'s, a verification request\'s or a report\'s), a property\'s deal status or advertiser role, an advert\'s kind, a verification document, or a report\'s kind or reason loaded as the app read it (`enum-read.mjs`): pending, available, owner, offering, a commercial registration, profile, other. A project\'s status that was not a string, or not a label the apps knew, loaded as its `isOpen` said (read as both apps read it, absent as open), open or closed, as every Firebase reader fell back; a padded label is trimmed, as they all trimmed it (LB-1b). A Wathq answer Wathq does not give loaded NULL, as never asked. A complaint\'s status or last action, or a timeline entry\'s status, action or actor, that was unknown, padded or absent loaded as `received`, `none` or the platform, matched exactly as every Firebase reader matched it (LB-2d; a complaint with no last action is undecided and not flagged). A complaint loaded `received` this way is OPEN: the complainant can now respond to it or withdraw it, which Firebase\'s tracking page did not offer, since it decided on the raw value. That is deliberate: the case is handled again, and the moderators see it as new. A complaint\'s CATEGORY never falls back: it feeds the register\'s digest, so one outside the intake\'s list stops the load, naming the complaint. A notification\'s type loaded as `system`, a device\'s platform as android, and a quote\'s materials and VAT as unspecified; a quote\'s visit loaded as none when its status is unknown or it has no readable time (0040: no visit without its time). A quote\'s negotiation loaded as none, and a negotiation round\'s mover as the contractor and its move as a counter, the app\'s own fallbacks; an absent mover or move is flagged too, since neither column has a default (LB-3). A notification\'s target loaded as none unless it is a type the enum lists AND a string beside it (0160\'s CHECK); the app opened nothing for any other, and the original is in the export. An absent verification document, report kind, report reason or notification type is flagged too: those columns have no default. A padded ` approved `, or a padded ` verified `, loaded PENDING: Firebase\'s boards, its hiring trigger and its badge trigger matched those exactly, so it was never published, never hired anybody and never badged anybody, and a moderator or the customer decides it again. Either way the row loaded rather than failing the whole load. Counted once per document, however many of its fields, or of its list\'s elements, were unknown; which ones is in the export (LB-4). Worth reading: it is an older build, a hand edit, or a new wire value the allowlist has not learned.',
  delivery_disagrees: 'A listing whose `deliveryAvailable` and `deliveryScope` disagreed — the old publish form allowed «بدون توصيل» with «التوصيل متاح» ticked. Firestore followed the boolean. Postgres keeps only the scope, so a false boolean with a delivering scope loaded as scope `none` (as Firestore showed it); a true boolean with no delivering scope cannot be represented and loaded with its scope, so the delivery filter no longer includes it. Worth reading: the seller meant one of the two.',
  price_disagrees_with_words: 'A listing whose number and whose own price words disagreed — `price` said one amount and `priceText` parsed to another. `listings_check5` holds that the number cannot contradict the words, so the row loaded with the price the words say. Worth reading: the seller typed two prices.',
  district_unmapped: 'A district string that is not a district of the city it was filed under. Loaded with district_id NULL and the raw string kept in district_raw; the boards fall back to the city. Worth reading — it may be a district nobody has seeded, or the city may be wrong.',
  licence_incomplete: 'A property advertisement that is not a `wanted` and lacks what REGA requires before it is shown \u2014 a licence number, a licence expiry, or for a broker or an agent a FAL licence number. `properties_check1` refused it switched on, so it LOADED SWITCHED OFF (`is_active` false, `licence_retired_at` the load time): on no board, and in its owner\'s own list, where they complete the licence and switch it back on. Completing it is an edit, so it goes back for review: switched on, it returns to the board when a moderator approves it (the owner\'s decision, 8 October 2026; 0322, PL3). On Firebase most of these could be renewed by their owners, and a few were on the public board with no number. The owner decided (8 October 2026, rev\'s question) that nobody is told automatically: when this count is above zero, the owner contacts the advertisers, and finds them by asking the rule itself, not `licence_retired_at`, which the load\'s expiry sweep sets too: `SELECT p.id, p.title, a.name, coalesce(a.phone, a.legacy_phone) AS phone FROM properties p JOIN accounts a ON a.id = p.owner_id WHERE NOT p.is_active AND p.offer_group <> \'wanted\' AND p.deleted_at IS NULL AND NOT property_licence_complete(p.ad_license_number, p.ad_license_expiry, p.advertiser_role, p.fal_license_number)`, run by whoever may read the phones. The number is the account\'s, or, for an owner whose number never normalised (`phone_invalid`), the one Firebase held, so every row has one to call (rev). The report carries the query, never the phones. The database checks a row\'s CHECKs in name order, so an advert that also breaks one sorting first \u2014 a licence number over 40 characters, `properties_ad_license_number_check` \u2014 still stops the load; Firebase\'s rules have capped the number at 40 since the collection began.',
  under_photo_floor: 'An advertisement with fewer than three photos that is not a `wanted` and not rejected. The floor is a DEFERRED constraint trigger, so this does not fail the insert — it fails the COMMIT, and by then the whole load rolls back. This flag names the advert while there is still something to read.',
  contact_phone_unusable: 'The advertisement carries a contact number `norm_phone` refuses, so `contact_phone` is NULL and the raw string is in `legacy_contact_phone`. Every one seen so far is the same trunk-zero shape as the 626 accounts — «+966050 000 0311» — and the same decision covers both: composing them is a merge nobody has authorised yet. Until then the number is on the row rather than only in the export.',
  price_is_words: 'The advertiser wrote a price `parse_loose_price` cannot turn into a number — «على السوم», «حسب الطلب», «السعر بعد المعاينة». The row loaded with price NULL and the exact words in price_text, which is right: the boards sort unpriced adverts last rather than treating them as free. Nothing to fix; the count is here so a sudden change in it is visible.',
  case_number_unparseable: 'A complaint whose case number is not `MK-YYYY-NNNNNN`. It LOADED — a register row is never dropped — with a synthetic sequence in the 900000 range so it cannot collide with a real one, and the original string is in the export. Read this one: the case number is what a complainant quotes when they ring, and a register that cannot answer for a number is the thing المادة الثامنة/٨ asks about.',
  field_truncated: 'A free-text field longer than its column allows. The row loaded with the value cut to the limit; the whole of it is in the export, keyed by the same source_path. Worth looking at only if the field turns out to matter — `hourlyRate` holds one 215-character greeting, which is somebody misusing a box rather than data anybody needs.',
  duplicate_dropped: 'A value repeated inside one document, loaded once: the same photo twice in one ideabook (`UNIQUE (book_id, image_url)` allows it once), or the same trade twice on one contractor, by name or by two spellings of one trade (the repeat is parked as `duplicate_service`). Nothing is lost — the repeat said what the first says — but a count that climbs means the app is writing duplicates, which is a bug on the writing side rather than here. Counted once per repeat, in both.',
  target_unresolved: 'A notification naming a target that is not in the database — a listing deleted before the migration, a request that never loaded. The notification LOADED, with the original string in `legacy_target`, because a notification about something gone is still one the person received. Tapping it will go nowhere, which is what it did in Firestore too once the target was deleted.',
  scan_time_inferred: 'A verification document whose scan RESULT is real but whose scan TIME is missing from the source or does not parse, or a verification request whose Wathq ANSWER is real but whose time the source never records, and which holds neither a readable `lastScanAt` nor a readable `decidedAt`, so the submission time stands in (`registry_checked_at` is required beside an answer, 0110). Only that fallback is counted: either of the other two, when it reads, is a write of the same run that asked Wathq or of the decision after it, and stands in uncounted (LB-2a). `scanned_at` is set to the submission time, which is when `onVerificationRequestCreated` runs the OCR pass \u2014 right to within seconds rather than invented. The schema requires the pair: a result without a time is refused. With no readable submission time either, it is the stand-in, 1 January 2000, Riyadh (`submitted_time_assumed`), where the pair once stopped the whole load (LB-6c). Dropping the result instead would be worse and would reach a person \u2014 the admin queue computes `document_scanned` from `scanned_at IS NOT NULL AND scan_ok`, so every migrated request would read as never scanned, and a `documentMatches: false`, which is grounds to reject, would become NULL, which means unknown.',
  scan_never_ran: 'A verification document whose request says `not scanned`: the live function skipped the scan (a malformed number, the cooldown, or no file) and wrote `documentScanned: false` anyway. It LOADED with every scan column NULL, as never scanned, rather than as a failed scan at a time that never happened. Nothing to do; the count is how many files were never scanned at all.',
  scan_untied: 'A verification document whose scan the export cannot tie to the number the request now holds: the request is still pending, or a moderator decided it, so it may have been edited after the scan, and the live function does not re-scan an edit that keeps `submittedAt`. The result LOADED with `scan_submissions` NULL, so the triage screen reads it as not scanned. On a pending request that invites the scan the current number needs; on a decided one it is history, and nothing is reopened.',
  registry_never_asked: 'A verification request whose Wathq outcome is `notChecked` or absent — the scan never ran. Loaded with `registry_outcome` NULL, which is the schema saying the same thing without inventing a seventh outcome. An answer Wathq does not give loads NULL too, but is counted once, under `enum_value_unknown`, not here (LB-2a). Every request in the first export is in this state, so the count is a measure of how much manual review the queue is carrying rather than an anomaly.',
  report_party_missing: 'A report where one of the two people did not load. It LOADED: both columns are `ON DELETE SET NULL` precisely so a report survives an account going away. The moderator sees a report with one side blank, which is what the schema intends.',
  report_content_unresolved: 'A report naming content that is not in the database. It loaded with the original string in `content_key`. Look only if the counts are high: a lot of these means a content loader dropped rows, and the report is the witness.',
  ios_update_url_missing: '`minBuildIos` is above zero and no App Store URL exists \u2014 Firestore held ONE `updateUrl` for both platforms and it points at Google Play. SECURITY.md:85-100 is about this exact row: raising the iOS floor with the Play URL walls every iPhone user behind a button that cannot help them. `0170_config` refuses a non-zero `min_build` with an empty `update_url`, so this cannot actually ship \u2014 the flag is here to name it before somebody meets the constraint and wonders.',
  bad_date: 'A date in none of the four shapes this data uses, or with a year outside 1 to 9999, which no Firestore Timestamp holds and Postgres refused (mokawlon-2a\'s reviewer, LB-6c R1). Loaded; the raw text is in the legacy_*_text column beside it.',
  post_time_assumed: 'A project with no readable date in the source — none, a blank, words such as «قبل يومين», none of the shapes this data uses, or a year outside 1 to 9999. Every shown state needs a publication time (0317), so it LOADED with a stand-in, 1 January 2000, Riyadh, as its posting time and, unless pending, its publication time: it sorts last on its tab. The source\'s text is in `legacy_date_text`. A screen that prints a project\'s date must not present these as real ones. Or a quote with no readable date: it loaded with the same stand-in as its filing time, and its decision or withdrawal time with it (LB-3b). Or a property, a listing (a good included) or a sponsored advert with no readable date: it loaded with the same stand-in as its posting time and as its `updated_at`, where it once took each column\'s `DEFAULT now()` (LB-6a). Every such advert then shared the load\'s one instant, the newest in the table: at the head of every board, the homepage strips and the sitemaps (0321\'s run), and posted that day to anyone reading its date. At the stand-in it sorts last on each, and in its owner\'s list; the board\'s posted-after filter never counts it as recent; and its pending queue, oldest first (G13, H10, I10), puts it first. An approval with no review time takes the same stand-in (`review_time_assumed`).',
  completion_time_assumed: 'A finished project with no readable completion time in the source. `requests_check2` needs one, so it LOADED with a stand-in: the posting time, the earliest the work can have finished, or with no readable date 1 January 2000, Riyadh. No screen shows `completed_at` today; one that comes to must not present these as real times.',
  boolean_value_coerced: 'A true-or-false field held something else: a number, the words, or another value. The fields are an advert\'s, a property\'s or a listing\'s `isActive` (a good\'s `isAvailable`), a contractor\'s `isAvailable`, a project\'s `isOpen`, and a property\'s `hasDisputes`. It loaded as both apps read it (`asBool`): a number other than 0 as true, `true` or `false` as written (trimmed, any case), and anything else as the field\'s default, which is on for the first three and off for disputes. Before (rev, LB-1b), `!== false` loaded `0` and "false" as ON, which published an advert its owner had switched off and showed as available a contractor both apps showed closed for work; and `=== true` loaded a dispute written "true" as none. The source\'s value is in the export. Counted once per document.',
  project_open_disagreed: 'A project whose `status` and `isOpen` disagreed on whether it was open. Both Firebase boards filtered on `isOpen` (the site\'s query `isOpen == true`, the app\'s `matchesPublicly`), so a status of open beside an `isOpen` that said not was on no open board. It loaded closed: off the board and closed to quotes, as Firebase had it. A status other than open beside `isOpen: true` loaded as its status, which hides rather than publishes; the app\'s open tab showed such a project and the site\'s did not. Every Firebase writer writes the two together, so it takes a hand edit or an older build\'s partial write (rev, LB-1b). Counted once per project.',
  stage_time_assumed: 'A complaint\'s timeline stage with no readable time: none, or none of the shapes this data uses, or a year outside 1 to 9999. Every server write dates a stage, so it takes a hand edit. It loaded at the loader\'s stand-in, 1 January 2000, Riyadh, where it once took the column\'s `DEFAULT now()`: the register\'s record of what was done carried the migration\'s date as the date of an action (LB-2e, rev). The complainant\'s tracking page prints a stage\'s date, so a screen that prints one must not present the stand-in as a real date; Firebase showed none. The source\'s value is in the export. Counted once per complaint.',
  stage_signer_dropped: 'A complainant\'s timeline stage that named a signer, whether or not the name is an account here. Only the platform\'s stages carry one (`complaint_timeline_check`), and the server writes a complainant\'s stage with `by: \'\'`, so it takes a hand edit. It loaded without the signer, as the complainant\'s stage it is, where it once stopped the whole load on the constraint (LB-2e, rev). The signer\'s number is in the export. Counted once per complaint.',
  evidence_time_assumed: 'A complaint\'s evidence file with no readable time: none, or none of the shapes this data uses, or a year outside 1 to 9999. Every server write dates a file (`at: stamp`), so it takes a hand edit. It loaded at the loader\'s stand-in, 1 January 2000, Riyadh, as both its upload and its completion time, where it would have loaded incomplete at the column\'s `DEFAULT now()`: an upload nobody finished, which the complainant\'s tracking page hides and whose file and row the worker\'s sweep deletes an hour later (mokawlon-2a\'s reviewer, B1). A screen that prints a file\'s date must not present the stand-in as a real date. The source\'s value is in the export. Counted once per complaint.',
  written_time_assumed: 'A review with no readable date: none, a blank, words such as «قبل يومين», none of the shapes this data uses, or a year outside 1 to 9999. It LOADED at the loader\'s stand-in, 1 January 2000, Riyadh, where it once took the column\'s `DEFAULT now()`: the load is one transaction, so every such review shared the newest instant, first on the contractor\'s list (C3) and served as the day it was written (LB-5; rev, IX-1c). At the stand-in it sorts after every dated review. Or a reply with no readable date, where both apps write one beside every reply: it loaded at the review\'s own time, the earliest a reply can be. A screen that prints a review\'s or a reply\'s date must not present the stand-in as a real one (YOUR-STEPS, 11 October). The review\'s date as written is in `legacy_date_text`, the reply\'s in the export. Counted once per review.',
  filed_time_assumed: 'A report with no readable date: none, or none of the shapes this data uses, or a year outside 1 to 9999. Both apps stamp `createdAt` on every report they file, so it takes a hand edit. It LOADED at the loader\'s stand-in, 1 January 2000, Riyadh, where it once took the column\'s `DEFAULT now()`: every such report shared the load\'s one instant, first in the moderators\' queue (O2; LB-5, rev). At the stand-in it sorts last, and the app read such a date the same way (`DateTime(2000)` in `content_report_model.dart`). A resolved or dismissed one takes the same time as its resolution (`review_time_assumed`). The source\'s text is in `legacy_date_text`. Counted once per report.',
  registered_time_assumed: 'A complaint with no readable registration time (`createdAt`): none, or none of the shapes this data uses, or a year outside 1 to 9999. Only the server registers a complaint, and it stamps the time, so it takes a hand edit. It LOADED at the loader\'s stand-in, 1 January 2000, Riyadh, where it once took the column\'s `DEFAULT now()`: the migration\'s date was the date of registration, first in the moderators\' queue (Q7), and a closed complaint stopped the whole load, closed before it was registered (`complaints_check`; mokawlon-2a\'s reviewer, B4). At the stand-in it sorts last. Firebase\'s `processingOf` showed such a case with no processing time («—») and never late, and the register reads the stand-in the same way since 0328: nothing elapsed, «—», never late, and no SLA verdict when it closes (mokawlon-2a\'s reviewer, L1). A screen that prints the registration date must not present the stand-in as a real one (YOUR-STEPS, 11 October). The source\'s value is in the export. Counted once per complaint.',
  due_time_assumed: 'A complaint with no readable deadline (`dueAt`). Only the server writes one, at registration and on an appeal, so it takes a hand edit. `due_at` is required and has no default, so it stopped the whole load. It LOADED with the deadline the register gives a case registered at that time, as `complaint_register` computes it (`add_business_days(registered_at, complaint_sla_days())`); with no readable registration time either, at the stand-in, 1 January 2000, Riyadh, so that a screen can tell it is none. Firebase showed no deadline and never marked such a case late. The register marks a computed deadline passed as it would have marked the server\'s own; a stand-in deadline is never passed, and the case closes with no SLA verdict (0328). The source\'s value is in the export. Counted once per complaint.',
  sla_pause_dropped: 'A complaint closed while its clock was still paused: `slaPausedSince` beside `closedAt`. Every server close (a decision that closes the case, and a withdrawal) clears the pause in the same write, so it takes a hand edit. `complaints_check2` refuses the pair, so it stopped the whole load. It LOADED without the pause, as Firebase read the pair: `processingOf` counts a pause only while a case is open. The source\'s value is in the export. Counted once per complaint.',
  review_time_assumed: 'A property, a listing, a sponsored advert, a verification request, a report, a complaint or a project reviewed, decided or resolved, or a quote decided or withdrawn, with no such time in the source. A decided quote needs `decided_at` and a withdrawn one `withdrawn_at` (0040), and Firebase records neither on the quote: the filing time stands in (LB-3b). For an approval, `onApplicationApproved` writes `hiredAt` on the pair\'s `hires` record, but one record per pair, overwritten at each approval, so it dates only the pair\'s latest hire, and it is not read. A property that is not pending, or names a reviewer, needs one (`properties_check3`, `properties_reviewer_needs_a_review_time`), and so does a rejected project (`requests_check3`) and an approved listing or sponsored advert (`status <> \'approved\' OR reviewed_at IS NOT NULL`, 0090 and 0100, LB), a decided verification request or one naming who decided it (`decided_at`, 0110, where the submission time stands in; LB-2a), and a resolved or dismissed report (`resolved_at`, 0120, where the filing time stands in; LB-2a), and a complaint naming who decided it (`resolved_by IS NULL OR resolved_at IS NOT NULL`, 0130, where its closing time stands in, stamped by the trigger that closed it seconds after the decision, else, on a case still open, its registration time; mokawlon-2a\'s reviewer, B5); so it LOADED with a stand-in: the posting time, the earliest the review can have been, or with no readable date 1 January 2000, Riyadh. A property\'s reviewer is kept. No screen shows `reviewed_at`, a quote\'s `decided_at`, an engagement\'s `hired_at`, or a report\'s or a complaint\'s `resolved_at` today, though the API serves all but the first (`decidedAt` on quote reads, `hiredAt` on the hires view, `resolvedAt` on O2, Q2 and Q8); one that comes to must not present these as real times.',
  sent_time_assumed: 'A message, a conversation or a notification with no readable time: a message whose `sentAt` and `createdAt` both are missing or do not parse (the first that parses is its time), a conversation whose `lastMessageAt` does not parse, or a notification whose `createdAt` does not. Both apps stamp `sentAt` on every message they send, but the rules check only a message\'s sender, thread, size and the types of `text` and `imageUrl`, so a client other than the two apps could send one without it (mokawlon-2a\'s reviewer, F4). The functions stamp `createdAt` on every notification they write, and today\'s rules require a client\'s to carry the server\'s time, so an undated notification takes a hand edit or an older write. It LOADED at the loader\'s stand-in, 1 January 2000, Riyadh, where it once took the column\'s `DEFAULT now()`: the load\'s one instant, the newest in the table. An undated message was the newest in its thread and its preview, and stopped the commit besides, because L15 read its time another way; an undated notification was the newest in the inbox, and could hold back a new one of its kind for fifteen minutes after the load (LB-6b). At the stand-in a message is the first in its thread, a notification the last in the inbox, and neither ever counts as recent. A message with no `sentAt` field at all was in nobody\'s Firebase thread, so it also loaded withdrawn (`message_never_shown`); one whose `sentAt` is there but null or unreadable Firebase showed, and it loaded shown. A screen that prints the time must not present the stand-in as a real one (YOUR-STEPS, 11 October). The source\'s value is in the export. Counted once per document.',
  withdrawn_time_assumed: 'A message whose `deletedAt` is present but does not parse. No code of either app or of the functions wrote or read `deletedAt`, and the rules let no one change a message once it is sent, but the create rule checks only the sender, the thread, the size and the types of `text` and `imageUrl`: the field came from a hand edit, or from whoever created the message, sending it from a client other than the two apps (mokawlon-2a\'s reviewer, F4). Firebase still showed such a message, since nothing read the field, unless it had no `sentAt` either (`message_never_shown`). It LOADED withdrawn, at the loader\'s stand-in, 1 January 2000, Riyadh, as a message with a readable `deletedAt` loads withdrawn at that time: the session\'s decision, the owner\'s to overturn (YOUR-STEPS, 12 October). The loader read it as not withdrawn, and L15, which read the field\'s presence, refused that, so it stopped the commit (LB-6b). Withdrawn, it is in no thread and no preview. The source\'s value is in the export. Counted once per message.',
  message_never_shown: 'A message with no `sentAt` field at all. Both Firebase threads read `orderBy(\'sentAt\')` (the app\'s `chat_firestore.dart`, the site\'s `ChatRoom.tsx`), and Firestore leaves out of such a query a document without the field, so neither party ever saw it in a thread, though the function that answers a new message still pushed its first 120 characters to the recipient. Both apps write `sentAt` on every message, so it came from a hand edit or another client (`withdrawn_time_assumed`). It LOADED withdrawn — at its `deletedAt` if that parses (at the stand-in if it is there and does not), else as it was sent, at its `createdAt` if that parses, else at the stand-in — so it is in no thread and no preview, as in Firebase: the session\'s decision, the owner\'s to overturn (mokawlon-2a\'s reviewer, F5; YOUR-STEPS, 12 October). A `sentAt` that is there but null or unreadable Firebase kept and showed, and it loads shown. The source\'s value is in the export. Counted once per message, whatever else withdrew it (mokawlon-2a\'s reviewer, G1).',
  device_time_assumed: 'A device token with no readable `updatedAt`, the time the app last registered it. It LOADED with the loader\'s stand-in, 1 January 2000, Riyadh, as both its times, where it once took the columns\' `DEFAULT now()`: the newest device the load brought. A push goes to an account\'s twenty newest devices (`push_job`, `push_message_job`), and a new registration drops all but the twenty newest (`push_token_register`), so at the stand-in it is the last to be pushed to and the first to be dropped, once an account has more than twenty. Whether it is pushed to at all is the legacy window\'s, thirty days after switch day (0294), which no time of the device\'s decides (LB-6b). Counted once per device.',
  saved_time_assumed: 'A saved contractor, listing, request or property, an ideabook, or a photo saved in one, with no readable time: its `savedAt`, or an ideabook\'s `createdAt`. It LOADED at the loader\'s stand-in, 1 January 2000, Riyadh, where it once took the column\'s `DEFAULT now()`: the newest in the table, first in its list (L1) or on the shelf (N1), and served as saved that day. At the stand-in it sorts last in its list and on the shelf; a photo keeps its place in its book, which `ordinal` holds (LB-6b). An ideabook with a readable `updatedAt` keeps it as its last change. A screen that prints the time must not present the stand-in as a real one (YOUR-STEPS, 11 October). A photo\'s `savedAt` as written is in `legacy_saved_text`, the rest in the export. Counted once per saved thing, each photo included.',
  blocked_time_assumed: 'A block with no readable `createdAt`. It LOADED at the loader\'s stand-in, 1 January 2000, Riyadh, where it once took the column\'s `DEFAULT now()`: first in the list of whom the person blocked (M1), served as blocked that day. At the stand-in it sorts last. The block itself is the same either way, since no door reads its time (LB-6b). The source\'s value is in the export. Counted once per block.',
  joined_time_assumed: 'An account with no readable `date`, the time it signed up: none, a blank, in words, or none of the shapes this data uses, or a year outside 1 to 9999. The app wrote an empty `date` for every customer it signed up until 16 August 2026 (0adc5e63), so a customer account the app made before then is counted here; a contractor\'s sign-up writes one in every version of either form in this repository, though the rules take any string of up to 40 characters, once. It LOADED at the loader\'s stand-in, 1 January 2000, Riyadh, where it once took the load\'s clock (`coalesce(…, now())`): every such contractor joined that day, at the head of the directory\'s newest order (C1), inside every «انضم خلال», among the twelve newest per trade that a newly published project is announced to (`request_review`), and among the sitemap\'s newest five thousand. At the stand-in it is last in each, in no «انضم خلال» the website offers, and the first the sitemap drops. Firebase ordered the field as text: an empty `date` last in each, where the stand-in puts it; one in words first, since Firestore orders text by its bytes and every letter sorts after every digit — first under «الأحدث», inside every «انضم خلال», and always among the twelve announced (`onAskedServiceCreated`) — which the load moves to last; and a document with no `date` at all in none of them, the sitemap included, which the load lists last (mokawlon-2a\'s reviewer, R2; YOUR-STEPS, 12 October). Its contractor profile takes the same time, uncounted there. C1 and C2 publish the day it joined (`joinedAt`), and B1 the time to the account itself; a screen that prints when someone joined must not present the stand-in as a real date. The source\'s text is in `legacy_date_text` (LB-6c). Counted once per account.',
  submitted_time_assumed: 'A verification request whose `submittedAt`, the field both moderators\' queues ordered by, does not read: absent, null, blank, in words, or none of the shapes this data uses, or a year outside 1 to 9999. Both apps stamp it on every submission (`submitVerification`, `VerificationForm.tsx`), so it takes a hand edit or a client other than the two. It LOADED at its `createdAt` when that reads, a field the committed rules let no client write (the create and update rules\' keys leave it out); else at the loader\'s stand-in, 1 January 2000, Riyadh, as the time it was submitted and made and as its document\'s upload time, where the submission once took the column\'s `DEFAULT now()`: the newest request, last in the moderators\' pending queue, oldest first (P4), and L12, comparing the column with the loader\'s own definition, refused the whole load. At the stand-in it is first in that queue. Firebase\'s queues read `orderBy(\'submittedAt\')`: they left out a request without the field, so a moderator never saw one there; put one in words last, after every digit; and one null or blank first (mokawlon-2a\'s reviewer, R3; YOUR-STEPS, 12 October). P4 serves the time to a moderator and P2 to the contractor; a screen that prints it must not present the stand-in as a real date. A decided one with no readable decision time of its own is decided at the same time (`review_time_assumed`), which an account it verified takes as its verification time, served to it by B1 (`verifiedAt`); a scan or a Wathq answer with no readable time of its own is dated the same (`scan_time_inferred`) (LB-6c). Counted once per request.',
  plan_time_assumed: 'A payment schedule with no readable `createdAt`, an accepted one with no readable `acceptedAt`, or a milestone that had moved, not pending, with no readable `updatedAt`: none, or none of the shapes this data uses, or a year outside 1 to 9999. Every writer in the two apps stamps them — a schedule\'s creation (`savePlan`, `PlanBoard.tsx`), the acceptance (`acceptPlan`) and a move (`moveProjectStage`) — but the rules check none of them on the schedule document, which either party may write (`match /plan/{planId}`), so it takes a hand edit or a party writing from a client other than the two apps (mokawlon-2a\'s reviewer, R6). Each LOADED at the loader\'s stand-in, 1 January 2000, Riyadh — the schedule\'s creation, the acceptance, or the milestone\'s last change and its opening history row — where each once took the load\'s clock: `plan_open`\'s `DEFAULT now()`, `plan_accept`\'s `now()`, the insert\'s `now()`. A pending milestone with no time loads at the stand-in too, uncounted: it never moved, and the document keeps no time for it, as it keeps none for a photograph. Every door decides only on whether a schedule is accepted, never when, so what a door allows is the same either way. E1 serves all three to both parties, and E3 hands the acceptance back to a contractor who accepts again; the app\'s new build maps them and prints none; a screen that prints one must not present the stand-in as a real date (LB-6c). Counted once per time.',
  completed_by_schedule: 'A project its document left in progress (`inProgress`, or `open` beside its hire) whose payment schedule the load found paid in full and agreed, or paid at least the figure last agreed: the status writes ran `plan_recount`, which finished the schedule, the hire and the request, which moved to `completed`, and credited the contractor\'s completed work, as this backend does live at the last payment, without asking the customer. Firebase left that to the customer, «تم إنجاز المشروع» in the app and «تأكيد إنجاز المشروع» on the website, still offered on a project paid in full: the website\'s last payment only told the contractor, and only the app\'s newer builds finished the project at the last payment, a best-effort follow-on (`_maybeRecordCompletedJob`). So its customer had not confirmed it, perhaps on purpose, and it now shows completed, and counts in the contractor\'s work, without that. Left in progress here it would wait on its contractor: «تم إنجاز المشروع» refuses a project whose schedule has milestones and has not finished (`request_plan_unaccepted`), and a paid milestone never moves again, so only the contractor accepting the schedule would finish it, on that day, and neither client offers that once it is accepted. All four are dated by the latest payment whose time can be read: the latest `updated_at` among the paid milestones, which is each one\'s readable `updatedAt`, else the stand-in, 1 January 2000, Riyadh (0329, LB-6d), where they once took the load\'s clock. The session\'s decision, the owner\'s to overturn (YOUR-STEPS, 12 October). Counted once per schedule.',
  job_deduped: 'A completed job recorded twice in a contractor\'s list (`jobsDone`) — the same id again, as `recordCompletedJob` appended before it was made idempotent, or two ids naming one project — loaded once (LB-6e). The app counted each copy in «أعمال منجزة», so the count here is lower than the app\'s by the repeats; the website counted none of the records. Nothing to fix.',
  job_time_assumed: 'A completed job whose `completedAt` does not read (none, a blank, words such as «قبل يومين», none of the shapes this data uses, or a year outside 1 to 9999): loaded at the stand-in, 1 January 2000, Riyadh, never the load\'s clock, with what was written in `legacy_date_text` (LB-6e). Nothing shows the time today; C2 serves only the count.',
  job_unlinked: 'A completed job whose project did not load — its id is not the `{customerPhone}|{serviceDate}` the apps wrote, or names a request the load does not hold — so it is kept as `legacy:N`, its place among that contractor\'s unlinked records, with no hire on it (LB-6e). It counts in «أعمال منجزة», as it did in Firebase. The old id is not kept anywhere in the row, because it named the customer\'s phone: the owner\'s answer of 13 October (YOUR-STEPS).',
};

export class Quarantine {
  constructor(sql, runId) {
    this.sql = sql; this.runId = runId;
    this.counts = new Map();   // whole documents that did NOT load
    this.parts = new Map();    // pieces of a document that did not, while it did
    this.flags = new Map();    // loaded, with something to look at
    // The documents a part has already flagged, per flag: a flag about the DOCUMENT is counted once,
    // however many of its pieces are parked (LB-4).
    this.flaggedDocuments = new Set();
    // A subset of `counts`: documents the loader was RIGHT to produce nothing
    // from. Counted for the arithmetic, subtracted for the log line.
    this.expectedCounts = new Map();
  }

  /**
   * Clear this run's unresolved rows for the documents it is about to process.
   *
   * Called at the START of a loader, not the end — the `restore-drill.sh`
   * pattern, so a run that dies partway leaves its evidence on the table
   * rather than tidying it away.
   *
   * Without this a quarantined document is re-quarantined on every run, and
   * nothing deduplicates: a quarantined document has no identity-map row by
   * definition, so `alreadyLoaded()` never skips it, and `add()` is a plain
   * INSERT against a table keyed on a surrogate id. Resumability turned
   * re-running from an exception into the normal workflow, which is what makes
   * this matter now — every re-run of `accounts` added three more rows, every
   * re-run of `contractors` nine.
   *
   * `resolved_at IS NULL` is the important half. A row somebody has already
   * worked through keeps its resolution; only the open ones are replaced. The
   * alternative — a unique index with `ON CONFLICT DO UPDATE` — would need
   * care not to clobber exactly that. (`mokawlon-40`, who found three
   * identical rows in a container that had never run a loader.)
   *
   * `split_part(…, '#', 1)` because a part-of-a-document row is parked under
   * `{path}#services[21..]`, and it belongs to the document it names.
   */
  async clearOpen(collection, paths, reasons) {
    if (!paths.length || !reasons?.length) return 0;
    // Scoped by REASON as well as collection and path, because `collection` is
    // the Firestore collection and two loaders read the same one: `accounts`
    // and `contractors` both process `users/{phone}`, so clearing by path
    // alone had contractors delete accounts' `phone_duplicate` rows. The
    // register lost three entries and said nothing, which is precisely the
    // failure this method exists to prevent, arriving inside the fix for it.
    //
    // A loader declares the reasons it can produce, so it can only ever clear
    // its own.
    const { rowCount } = await this.sql.query(
      `DELETE FROM migration_quarantine
        WHERE resolved_at IS NULL AND collection = $1
          AND reason = ANY($3)
          AND split_part(source_path, '#', 1) = ANY($2)`,
      [collection, paths, reasons]);
    return rowCount;
  }

  /** Park a row that did not load, loudly. Throws rather than inventing a reason. */
  async add(collection, sourcePath, reason, detail, sourceJson) {
    if (!REASONS[reason]) {
      throw new Error(
        `quarantine reason '${reason}' is not declared in src/quarantine.mjs.\n` +
        'Declare it with a sentence saying what somebody should DO about a row ' +
        'that lands under it, or use one of: ' + Object.keys(REASONS).join(', ') +
        `\n(If the row DID load and you only want it looked at, that is flag(): ` +
        Object.keys(FLAGS).join(', ') + ')');
    }
    this.counts.set(reason, (this.counts.get(reason) || 0) + 1);
    await this.sql.query(
      `INSERT INTO migration_quarantine (run_id, collection, source_path, reason, detail, source_json)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [this.runId, collection, sourcePath, reason, detail ?? '', sourceJson ?? null]);
  }

  /**
   * Record a document the loader correctly produced nothing from.
   *
   * Counts toward the run's arithmetic exactly like `add`, so every source
   * document is accounted for — and is marked `expected`, so the register a
   * person opens in the morning holds the three rows that need a decision
   * rather than those three among five hundred and fifty-three that do not.
   */
  async expected(collection, sourcePath, reason, detail, sourceJson) {
    if (!EXPECTED[reason]) {
      throw new Error(
        `expected-reason '${reason}' is not declared in src/quarantine.mjs.\n` +
        'This vocabulary is for documents a loader is RIGHT to produce nothing ' +
        'from. If a real thing is missing, that is add(). Declared: ' +
        Object.keys(EXPECTED).join(', '));
    }
    this.counts.set(reason, (this.counts.get(reason) || 0) + 1);
    await this.sql.query(
      `INSERT INTO migration_quarantine
         (run_id, collection, source_path, reason, detail, source_json, kind)
       VALUES ($1,$2,$3,$4,$5,$6,'expected')`,
      [this.runId, collection, sourcePath, reason, detail ?? '', sourceJson ?? null]);
    this.expectedCounts.set(reason, (this.expectedCounts.get(reason) || 0) + 1);
  }

  /**
   * Part of a document did not load, but the document did.
   *
   * A third case, and the CHECK is what surfaced it: `services_overflow`
   * parks the twenty-first service while the contractor loads perfectly, so
   * counting it as a quarantined DOCUMENT made `2517 + 9 ≠ 2520` and the run
   * refused to close — correctly, because the arithmetic is over source
   * documents and that document is on both sides of it.
   *
   * So the row is recorded in `migration_quarantine` with its own
   * `source_path` (`{doc}#services[21]`), which is what makes the lost part
   * findable, and it does NOT count toward the run's document arithmetic. The
   * document is also flagged, so the count of "documents with something
   * missing" is reported rather than buried in a row count.
   */
  async addPart(collection, sourcePath, reason, detail, sourceJson, flagAs) {
    const before = this.counts.get(reason) ?? 0;
    await this.add(collection, sourcePath, reason, detail, sourceJson);
    this.counts.set(reason, before);          // recorded, not counted as a document
    // And say so in the row, not only in this counter. The runner reconciles
    // `quarantined` against the register now, so "is this a document" has to be
    // a column it can filter on rather than a `#` somebody remembers to look for.
    await this.sql.query(
      `UPDATE migration_quarantine SET counts_as_document = false
        WHERE run_id IS NOT DISTINCT FROM $1 AND collection = $2 AND source_path = $3`,
      [this.runId, collection, sourcePath]);
    this.parts.set(reason, (this.parts.get(reason) || 0) + 1);
    // `partial_document` is a count of documents, not of pieces, as its text says. Every loader passed
    // it on every part, so a document with two parked elements counted twice (LB-4). ONLY that flag:
    // another passed here keeps its own unit, as `duplicate_dropped` counts each repeat (rev, LB-4).
    if (flagAs === 'partial_document') {
      const document = `${collection}\u0000${String(sourcePath).split('#')[0]}`;
      if (!this.flaggedDocuments.has(document)) {
        this.flaggedDocuments.add(document);
        this.flag(flagAs);
      }
    } else if (flagAs) {
      this.flag(flagAs);
    }
  }

  /** The row is in the database and somebody should still look at it. */
  flag(reason) {
    if (!FLAGS[reason]) {
      throw new Error(
        `flag '${reason}' is not declared in src/quarantine.mjs.\n` +
        'A flag says a loaded row wants a human opinion; declare it with the ' +
        'sentence saying which opinion. Declared: ' + Object.keys(FLAGS).join(', '));
    }
    this.flags.set(reason, (this.flags.get(reason) || 0) + 1);
  }

  get total() { return [...this.counts.values()].reduce((a, b) => a + b, 0); }
  get expectedTotal() {
    return [...this.expectedCounts.values()].reduce((a, b) => a + b, 0);
  }
  /** Rows a person has to decide about: the total less the ones that are the
   *  data being correct. This is the number worth putting in a log line. */
  get blocked() { return this.total - this.expectedTotal; }
  get flagged() { return [...this.flags.values()].reduce((a, b) => a + b, 0); }
  get partial() { return [...this.parts.values()].reduce((a, b) => a + b, 0); }
  summary() {
    const whole = [...this.counts].filter(([, n]) => n > 0).map(([r, n]) => `${r}=${n}`);
    const parts = [...this.parts].map(([r, n]) => `${r}=${n}(parts)`);
    return [...whole, ...parts].join(' ') || 'none';
  }
  flagSummary() { return [...this.flags].map(([r, n]) => `${r}=${n}`).join(' ') || 'none'; }
}
