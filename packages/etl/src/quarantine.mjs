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

/** The row is not in the database. */
export const REASONS = {
  phone_duplicate: 'Two source documents normalise to the same E.164. Only the first loads. Look at both before deciding which one is the account.',
  services_overflow: 'More services than the schema allows. The first N load in order; the rest are here.',
  orphan_request: 'The request names a customer that did not load — almost always one of the phone shapes `norm_phone` refuses. Check the customer first: if that account is recoverable, this row is too, and reloading it is cheaper than deciding the request never happened.',
  orphan_application: 'The application names a request or a contractor that did not load. Look at which of the two is missing before deciding: a missing request means the customer deleted it, and a missing contractor is usually a phone shape, which is recoverable.',
  self_application: 'A contractor applied to their own request. The schema forbids it and Firestore did not, so this exists. Almost certainly a test account or somebody exploring the app; confirm it is not two people sharing a number before discarding it.',
  hire_without_approval: 'A hires row with no approved application behind it. Expected to be ALL of them — that is the proof the review gate was never opened.',
  review_orphan_rater: 'A review whose author did not load. The review text is in source_json and is worth reading before it is dropped — a review is an account of work that was done, and the subject may still be in the directory relying on it.',
  self_review: 'Subject and rater are the same account, which the schema refuses with a CHECK. Worth looking at rather than discarding: it is either a test row or evidence that somebody was rating themselves, and the second is a moderation matter rather than a migration one.',
  bad_element: 'An array element that is not the map its siblings are — usually a null or a bare string left by an old client. The element is in source_json; decide whether it was ever meaningful, and if not, this row is safe to close.',
  complaint_check_relaxed: 'A complaint that failed a CHECK and was loaded anyway under the owner session, because a register row is never dropped. Read this one.',
};

/** The row loaded. Something about it wants a human. */
export const FLAGS = {
  sentinel_city: 'Location was empty or «الكل» — a placeholder, not a place. Loaded with city_id NULL and the raw string kept. Expected: ~451 accounts, ~189 listings.',
  city_unmapped: 'A location string that is not a city, an alias, or a fold of either. Loaded with city_id NULL; the string is worth reading, because it may be an alias nobody has added.',
  phone_invalid: `The document id is not a phone \`norm_phone()\` accepts. Loaded with
    phone NULL and legacy_phone set, because \`trg_accounts_identity\` allows exactly
    this for the ETL and losing a person is worse than loading one somebody has to fix.

    THIS IS 630 ACCOUNTS AND 626 OF THEM ARE ONE THING. They are
    \`+966\` followed by the trunk zero — somebody typed the country code and then
    the local form, \`+966 05x xxx xxxx\`. All 626 become a valid Saudi mobile if
    the zero is dropped.

    It is not a porting mistake: \`functions/index.js:451\` rejects them too, so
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
  bad_date: 'A date in none of the four shapes this data uses. Loaded; the raw text is in the legacy_*_text column beside it.',
};

export class Quarantine {
  constructor(sql, runId) {
    this.sql = sql; this.runId = runId;
    this.counts = new Map();   // did NOT load — counted by the run's arithmetic
    this.flags = new Map();    // loaded, with something to look at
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
  get flagged() { return [...this.flags.values()].reduce((a, b) => a + b, 0); }
  summary() { return [...this.counts].map(([r, n]) => `${r}=${n}`).join(' ') || 'none'; }
  flagSummary() { return [...this.flags].map(([r, n]) => `${r}=${n}`).join(' ') || 'none'; }
}
