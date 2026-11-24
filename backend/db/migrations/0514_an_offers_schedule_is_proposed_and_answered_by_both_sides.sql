-- Up Migration
-- منصة مقاولون — 0514: an offer's schedule is talked over by both sides («موعد جديد»), a customer's name reaches a contractor as its first word, and «أم» begins a name
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 23 Nov 2026, first-hand: «yes they can and the user should approve it as the money» (Q11), and, on the two sides: «customer and contractor
-- both can suggest a starting and ending time and the other side should approve it». This is batch B4b of that plan (.git/mokawlon-2a/offrw-plan/PLAN-v2.md
-- §14.3, with DECISIONS-v3's rulings): the SERVER half of the schedule talk. ADDITIVE: no door that exists is refused by it (the one restated function,
-- quote_details_set, differs from 0513's by a single condition of its merge rule), the hire is not touched («answer first» is the batch after the app's), and a
-- build that knows none of this sees nothing new but a field its parsers ignore. The app's sheets and the site's twins are other batches'.
--
-- 1. schedule_rounds — the talk, one row per move, never changed: `proposed` (a start AND an end, a message), `accepted` (the dates adopted, the dates they
--    replaced, and the days a lapsed start was moved by), `refused`. Either side proposes; the other answers «قبول» or «رفض» (each with an optional note) or
--    proposes back (which answers the waiting one). The state is DERIVED from the latest row: none, waiting on the customer (a contractor's proposal), waiting
--    on the contractor (a customer's), refused, AGREED (an `accepted` row: FINAL, as an agreed price is: any later move is `schedule_agreed`), or over (ten rows,
--    the tenth only an answer: the table's CHECK says it as well as the door). It is a table of its own and not a kind of `offer_changes` or of `negotiation_rounds`
--    (the review LOW-4): `offer_changes` is a one-actor log with merge rules, and the price talk's rows carry a price. Written by application_schedule and by nobody
--    else (the app role holds SELECT only); read by the offer's two parties and by an elevated moderator; a rival, a stranger and a moderator who has not elevated
--    read nothing. No index beyond the key (the foreign key's referencing side, and the order every reader asks: the latest row is ORDER BY ordinal DESC LIMIT 1).
--    `xact` is the transaction that wrote the row (txid_current(), the TOP-LEVEL id: a savepoint's row would carry another number in `xmin`): the one thing the
--    milestone exemption below needs and nothing else may read; the readers name their columns and publish none of it.
--
-- 2. application_schedule(quote, kind, start, end, stage dates, note, seen rounds) — the one door, either side's. THE LOCK ORDER IS THE ROUND DOOR'S AND THE
--    HIRE'S: the quote is read unlocked only to find its project (and to know the caller is one of its two parties, so a stranger takes no lock), THE PROJECT FOR
--    UPDATE, THE QUOTE FOR UPDATE, both read again; then the latest row, the dates, the row, the notice. Nafath is asked first (nafath_gate: the round door's own
--    layer; core asks it first too). The refusals, in this order, each by name, NOTHING WRITTEN AND NOBODY TOLD: the offer closed (`schedule_ended`: refused,
--    withdrawn, lost to another's hire and hired are one answer, the sentence speaks to either side), the project takes no offers (`project_open`), a block between
--    the pair (`schedule_blocked`), a suspended contractor (`contractor_away`: the CUSTOMER's proposal and acceptance, as the round door says it; a refusal passes),
--    an offer with no price or no dates (`schedule_needs_terms`: the talk exists only on an offer that has both; «حدد السعر» sets them first; NOT asked of a refusal, which moves nothing: an offer that lost its price while a proposal waited, as the deployed D13 re-file can make it, must still be answerable by «رفض»), the page read another
--    talk (`schedule_moved`), the schedule agreed (`schedule_agreed`), the turn (`schedule_not_your_turn`: a side whose own proposal is the latest waits), the
--    cap (`schedule_rounds_full`), the answer's target (`schedule_nothing_waiting`: only the OTHER side's waiting proposal is answered), the note (at most 280 code
--    points), the dates, the meter, the row, the notice.
--      PROPOSED: a start and an end (`period_incomplete`), a note (`schedule_note_required`), the dates the table's own CHECKs say (`applications_period_order`,
--      `applications_period_length`), an END that is not before today in Riyadh (`end_in_past`: an end-only proposal on an offer whose own start has lapsed passes the start
--      rule, and without this one both sides could agree a schedule that is already over, final as an agreement is), different from the offer's now (`schedule_unchanged`). A CONTRACTOR's proposal also dates every milestone the offer has
--      (`stages_undated`; a different key set is `stages_changed`) and is checked by the SAME rules as the offer itself: the door APPLIES it, calls
--      quote_terms_check (dates only), and UNWINDS (a sentinel the same block catches, so the rows return and any other refusal leaves under its own name): one
--      rule set, which cannot drift from a copy. A CUSTOMER's proposal carries no milestone dates (it moves the period; the contractor fits his milestones when he
--      accepts), so it is held to the period's rules alone, written out here, and to `period_too_short` (a period with fewer days than the offer has milestones:
--      the contractor could never give each a day of its own). The start-date rules (`start_in_past`, `start_too_far`) are asked only when the proposal MOVES the
--      start: an end-only proposal on an offer whose start has lapsed (a late visit) passes. The meter is asked of PROPOSALS only, keyed by the side and the quote,
--      four an hour and twelve a day (`schedule_limit`); an answer is never metered.
--      ACCEPTED: applies the proposal in the one statement: the offer's dates, every milestone's end date by key and each milestone's days again (as quote_stages_set
--      writes them), and only the DATE rules are asked of the result (never the sums: a loaded offer whose milestones never added up must still be answerable, and
--      the customer cannot mend it). When the CONTRACTOR accepts a customer's proposal the call carries the milestone dates (the fit: `stages_undated` when there
--      are none, `stages_changed` when the keys are not the offer's); when the CUSTOMER accepts a contractor's they are as proposed (and a proposal whose keys are no
--      longer the offer's, after a re-file, reads closed and is `stages_changed`). A proposal accepted after its START HAS PASSED moves the whole schedule forward
--      instead of refusing (the owner's 20 Nov rule, 0503): start, end and every milestone by the days between the proposed start and today in Riyadh, the length
--      kept, the days recorded on the row (`shift_days`); a start the offer already had and the proposal did not move is never shifted. An accept never hires, never
--      moves the price, a line or a milestone's amount, and never opens the price talk.
--      REFUSED: moves nothing and stores no date.
--    NOTICES, in this transaction, to the other side (never the actor, never a deleted account, nobody in ETL mode), each with the offer's id: a proposal
--    («اقتراح موعد جديد», or «موعد جديد مقابل» when it answers the other side's waiting one), an acceptance, a refusal. A CONTRACTOR is named to the customer by his
--    name, as every notice has named him; THE CUSTOMER IS NAMED TO A CONTRACTOR BY HIS FIRST NAME (the owner, Q12: «keep the current implementation», read as: first
--    name on every project and offer notice), through notice_first_name below, read from the project's stored `poster_first_name`.
--
-- 3. THE CUSTOMER'S MILESTONE WRITE (the review's H3). trg_proposed_stages_offer (0510) refuses any write to an offer's milestones by anyone but the offer's
--    contractor, and it reads the SESSION's account, so a definer run by the customer fails it. A customer who accepts a contractor's proposal must move the
--    milestones' dates, and no other write of his is allowed. The trigger is restated with ONE exemption: an UPDATE that changes nothing but a milestone's end date
--    and its days, by the offer's customer, in the same transaction that wrote an `accepted` row of his for this offer (schedule_rounds.xact = txid_current(): the
--    app role cannot insert that row, so it cannot forge it, and a setting any role can set would not be enough), AND whose values are the ones that row adopted:
--    the end date its `stage_dates` give that key, and the days quote_stages_set would compute from them. So the exemption admits exactly what the door writes and
--    nothing a customer could choose; the other refusals of 0510 (a hired offer, a closed one) stand after it, and the ETL bypass is as before.
--
-- 4. quote_details_set (0513) is restated with ONE change: its merge rule treats a schedule row as an event of the path (the review's LOW-4). A save merges into
--    the contractor's latest details step only when no round, no visit between the step and now, AND NO SCHEDULE ROW came after it: a merge moves the step to now
--    and would leap over the schedule row the path sorts by its own moment. Everything else is 0513's text. Its grants are restated, and the test proves they hold.
--
-- 5. notice_first_name(text) and «أم» in first_name_of (moved here from the plan's B7 and B3, because the first notice to carry a first name is built here). The
--    helper answers the first word of what it is given (first_name_of, so a full name given to it by mistake is still cut) or «العميل» when there is none (a name
--    that begins with a digit, a symbol, a phone number: the allowlist of 0318 says nothing for those). first_name_of takes «أم» (and «ام») among the two-word
--    starters, as «عبد» and «أبو» are, so «أم خالد» is «أم خالد» and not «أم». Every stored `requests.poster_first_name` of a project that is not deleted is derived
--    again from its customer's account (the trigger of 0318 derives it on any UPDATE OF the column; the statement here only picks the rows whose answer changes). It runs in the
--    loader's mode (as 0216 did), so `requests_touch` leaves `updated_at` alone: a name fix is not an edit of the project and must not reorder the moderators' history tabs or the
--    sitemap's lastmod. A deleted project keeps what it had; the next write of its customer's name derives it.
--
-- COST: a call reads the quote, its project, its milestones (at most twelve) and its schedule rows (at most ten) by their keys, writes one row, and takes one meter row
-- for a proposal. A reader asks the rows of a whole page in ONE query by the table's key. Nothing here scans a table.

-- (5) A first name, and «أم» in it.
CREATE OR REPLACE FUNCTION first_name_of(full_name text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  WITH cleaned AS (
    -- Composed first (NFC): a decomposed «José» becomes the Latin-1 é, and a stack of combining
    -- marks, which composes to nothing, stays outside the letters below (rev, OC-4 fix). The
    -- direction marks a keyboard or a paste leaves in a name (LRM, RLM, ALM) say nothing about it, a
    -- no-break space is a space, and the typographic apostrophe iOS types is an apostrophe.
    SELECT btrim(translate(replace(normalize(coalesce(full_name, ''), NFC), U&'\00A0', ' '),
                           U&'\2019\200E\200F\061C', ''''),
                 E' \t\r\n') AS s
  ), words AS (
    -- A name with an Arabic letter anywhere in it splits on a hyphen too: Arabic given names are not
    -- hyphenated, so «محمد-القحطاني» and «Ali-القحطاني» are a first name and a family name (rev, OC-4).
    SELECT regexp_split_to_array(s,
             CASE WHEN s ~ '[ء-غف-يٱ-ۓە]' THEN E'[ \t\r\n-]+'
                  ELSE E'[ \t\r\n]+' END) AS w
      FROM cleaned
  ), first AS (
    -- 0514: «أم» (and «ام», as «ابو» is written) begins a name as «عبد» and «أبو» do: «أم خالد» is one first name.
    SELECT CASE WHEN w[1] IN ('عبد', 'أبو', 'ابو', 'أم', 'ام') AND array_length(w, 1) >= 2
                THEN w[1] || ' ' || w[2] ELSE w[1] END AS n
      FROM words
  ), cut AS (
    -- A Latin first word keeps its hyphen or apostrophe (Jean-Luc, O'Brien) but not a family name
    -- joined by one: from a joiner followed by Al or El, in any case, it is cut («Ahmed-AlQahtani»).
    -- A family name joined without Al or El («Ahmed-Hassan») cannot be told from a hyphenated given
    -- name and is kept: cutting at every hyphen would make «Jean-Luc» «Jean» (recorded, OC-4 fix).
    SELECT regexp_replace(n, '[''-][AaEe][Ll].*$', '') AS n FROM first
  ), shape AS (
    -- A word: a letter, then letters or the tatweel, each followed by at most three Arabic marks
    -- (U+064B–065F and the dagger alif U+0670: a shadda, a vowel and a dagger alif are three), so a
    -- stack of marks cannot print a tall glyph across a card. No Latin combining mark is in it: NFC
    -- has composed every one that makes a letter. Latin: A–Z, Latin-1 (× and ÷ excluded) and Latin
    -- Extended-A (Turkish ğ, ş, ı among them); Arabic: U+0621–063A, 0641–064A, 0671–06D3, 06D5. No
    -- digit of any script is in either class (U+0660–0669 and U+06F0–06F9 fall outside the ranges).
    SELECT '[A-Za-zÀ-ÖØ-öø-ſء-غف-يٱ-ۓە][ً-ٰٟ]{0,3}'
           || '(?:[A-Za-zÀ-ÖØ-öø-ſء-غـ-يٱ-ۓە][ً-ٰٟ]{0,3})*' AS word
  )
  SELECT CASE WHEN n ~ ('^' || word || '([ ''-]' || word || ')*$') AND length(n) <= 40 THEN n ELSE '' END
    FROM cut, shape
$$;
COMMENT ON FUNCTION first_name_of(text) IS
  'The first name a project shows of its poster (0318, 0514): the first word of the account name, two when it begins «عبد», «أبو» or «أم», no family name joined by a hyphen in Arabic or led by Al or El in Latin, and only when made of letters — anything else is the empty string.';
-- Restated: a replaced function must come back with the grants it had (the event trigger that keeps functions off PUBLIC acts on a replace).
REVOKE ALL ON FUNCTION first_name_of(text) FROM PUBLIC, mokawlon_ro;
GRANT EXECUTE ON FUNCTION first_name_of(text) TO mokawlon_app, mokawlon_worker;

-- Every stored first name, derived again from its customer's account: only the rows whose answer changes (a name that begins «أم»). The trigger
-- requests_set_poster_first_name derives the value on an UPDATE OF the column itself (it has no ETL bypass), so what the statement names is only the row to visit.
-- Loader's mode, so the touch trigger does not stamp `updated_at`; no notice is written in that mode either (and this statement wakes none).
SELECT set_config('app.role', 'etl', true);
UPDATE requests r
   SET poster_first_name = first_name_of(a.name)
  FROM accounts a
 WHERE a.id = r.customer_id
   AND r.deleted_at IS NULL
   AND r.poster_first_name IS DISTINCT FROM first_name_of(a.name);
SELECT set_config('app.role', '', true);

CREATE FUNCTION notice_first_name(p_name text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public AS $$
  SELECT coalesce(nullif(first_name_of(app_trim(p_name)), ''), 'العميل')
$$;
COMMENT ON FUNCTION notice_first_name(text) IS
  '0514 (the owner, Q12): how a notice names the CUSTOMER to a contractor: the first word of the name it is given (first_name_of, so a full name given by mistake is cut), or «العميل» when there is none to publish (empty, a name that begins with a digit or a symbol). Fed `requests.poster_first_name` by the doors that write such a notice.';
-- Granted to NOBODY: its one caller is application_schedule, a definer, which runs it as its owner (a grant to mokawlon_ro could not work either: the role cannot run app_trim).
REVOKE ALL ON FUNCTION notice_first_name(text) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- (1) The talk.
CREATE TABLE schedule_rounds (
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  ordinal   smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 10),
  kind      text NOT NULL CHECK (kind IN ('proposed', 'accepted', 'refused')),
  by_role   text NOT NULL CHECK (by_role IN ('contractor', 'customer')),
  -- proposed: the dates proposed; accepted: the dates ADOPTED (after any shift); refused: none.
  starts_on date,
  ends_on   date,
  -- accepted only: the dates it replaced, and the days a lapsed start was moved forward by (0 when none).
  was_starts_on date,
  was_ends_on   date,
  shift_days smallint CHECK (shift_days BETWEEN 0 AND 3650),
  -- [{stageKey, endsOn}], twelve at most: a contractor's proposal; the dates an acceptance adopted. NULL: no milestones, a customer's proposal, a refusal.
  stage_dates jsonb,
  note      text NOT NULL DEFAULT '' CHECK (char_length(note) <= 280),
  at        timestamptz NOT NULL,
  -- The TOP-LEVEL transaction that wrote the row (the milestone exemption's key). Never published.
  xact      bigint NOT NULL DEFAULT txid_current(),
  PRIMARY KEY (application_id, ordinal),
  CONSTRAINT schedule_rounds_dates CHECK (
        (kind = 'refused') = (starts_on IS NULL)
    AND (starts_on IS NULL) = (ends_on IS NULL)
    AND (starts_on IS NULL OR (ends_on IS NOT NULL AND ends_on >= starts_on AND ends_on - starts_on < 3650))),
  CONSTRAINT schedule_rounds_was CHECK (
        (kind = 'accepted') = (was_starts_on IS NOT NULL)
    AND (was_starts_on IS NULL) = (was_ends_on IS NULL)
    AND (kind = 'accepted') = (shift_days IS NOT NULL)),
  CONSTRAINT schedule_rounds_note CHECK (kind <> 'proposed' OR char_length(app_trim(note)) >= 1),
  -- Twelve entries, a key of up to sixty characters and a day each: 4,000 bytes holds any key a client generates (twelve 60-emoji keys are 3,265); core answers a longer one by name.
  CONSTRAINT schedule_rounds_stage_dates_size CHECK (stage_dates IS NULL OR octet_length(stage_dates::text) <= 4000),
  CONSTRAINT schedule_rounds_stage_dates CHECK (
        stage_dates IS NULL
     OR (jsonb_typeof(stage_dates) = 'array' AND jsonb_array_length(stage_dates) BETWEEN 1 AND 12 AND kind <> 'refused'
         AND (kind <> 'proposed' OR by_role = 'contractor'))),
  -- The tenth row is an answer only: the door says it, and so does the table.
  CONSTRAINT schedule_rounds_last_is_an_answer CHECK (ordinal < 10 OR kind <> 'proposed')
);
COMMENT ON TABLE schedule_rounds IS
  '0514: the schedule talk of one offer, one row per move, never changed: proposed (a start and an end, a message), accepted (the dates adopted, the dates they replaced, the days a lapsed start was moved by) and refused. Either side proposes, the other answers or proposes back; ten rows at most, the tenth an answer; an `accepted` row is FINAL. Written by application_schedule alone; read by the offer''s two parties and by an elevated moderator.';
COMMENT ON COLUMN schedule_rounds.xact IS
  '0514: txid_current() of the transaction that wrote the row, the TOP-LEVEL id (a row written inside a savepoint carries the subtransaction in xmin). The only reader is trg_proposed_stages_offer, which lets the customer''s acceptance move the milestones'' dates in that same transaction. Not published by any reader.';
COMMENT ON COLUMN schedule_rounds.at IS
  '0514: clock_timestamp() read AFTER the locks, so a move that waited behind a hire is written after what it waited for; the path sorts by (at, kind, ordinal).';
ALTER TABLE schedule_rounds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON schedule_rounds FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON schedule_rounds TO mokawlon_app;
CREATE POLICY schedule_rounds_party ON schedule_rounds FOR SELECT
  USING (EXISTS (SELECT 1 FROM applications a JOIN requests q ON q.id = a.request_id
                  WHERE a.id = schedule_rounds.application_id
                    AND (a.contractor_id = app_account_id() OR q.customer_id = app_account_id())));
CREATE POLICY schedule_rounds_moderator ON schedule_rounds FOR SELECT
  USING (app_is_moderator());
CREATE TRIGGER schedule_rounds_append_only BEFORE DELETE OR UPDATE ON schedule_rounds
  FOR EACH ROW EXECUTE FUNCTION deny_change();

-- (3) The customer's milestone write: 0510's trigger, with one exemption.
CREATE OR REPLACE FUNCTION trg_proposed_stages_offer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  acc schedule_rounds%ROWTYPE; want_end date; prev_end date; want_days int; first_day date; admitted boolean := false;
BEGIN
  IF NOT app_is_etl() THEN
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.id IN (OLD.application_id, NEW.application_id)
                  AND a.contractor_id IS DISTINCT FROM app_account_id()) THEN
      -- 0514 (H3): the offer's CUSTOMER moves a milestone's end date, and the days that follow it, in the transaction in which he accepted a contractor's
      -- schedule, to the values that acceptance adopted and to nothing else. Every column but those two is the row's own, the row is the same row, and the
      -- accepted row is one THIS transaction wrote (the app role cannot insert into schedule_rounds, so it cannot make one).
      IF TG_OP = 'UPDATE' AND NEW.application_id = OLD.application_id AND NEW.ends_on IS NOT NULL
         AND (NEW.id, NEW.ordinal, NEW.stage_key, NEW.title, NEW.amount, NEW.note)
             IS NOT DISTINCT FROM (OLD.id, OLD.ordinal, OLD.stage_key, OLD.title, OLD.amount, OLD.note) THEN
        SELECT s.* INTO acc FROM schedule_rounds s JOIN applications a ON a.id = s.application_id JOIN requests q ON q.id = a.request_id
         WHERE s.application_id = NEW.application_id AND s.kind = 'accepted' AND s.by_role = 'customer'
           AND s.xact = txid_current() AND q.customer_id = app_account_id() AND a.status = 'pending'
         ORDER BY s.ordinal DESC LIMIT 1;
        IF FOUND AND acc.stage_dates IS NOT NULL THEN
          SELECT (e.v->>'endsOn')::date INTO want_end FROM jsonb_array_elements(acc.stage_dates) AS e(v) WHERE e.v->>'stageKey' = NEW.stage_key;
          SELECT (e.v->>'endsOn')::date INTO prev_end
            FROM proposed_stages p JOIN jsonb_array_elements(acc.stage_dates) AS e(v) ON e.v->>'stageKey' = p.stage_key
           WHERE p.application_id = NEW.application_id AND p.ordinal < NEW.ordinal
           ORDER BY p.ordinal DESC LIMIT 1;
          first_day := acc.starts_on;
          want_days := least(greatest(want_end - coalesce(prev_end, first_day - 1), 0), 3650);
          admitted := want_end IS NOT NULL AND NEW.ends_on = want_end AND NEW.duration_days = want_days;
        END IF;
      END IF;
      IF NOT admitted THEN
        RAISE EXCEPTION 'a quote''s milestones are the contractor''s offer; a counter-offer is a negotiation round'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.status = 'approved'
                  AND a.id IN (OLD.application_id, NEW.application_id)) THEN
      RAISE EXCEPTION 'a hired quote''s milestones are the schedule that was agreed, and no longer change'
        USING ERRCODE = '23514';
    END IF;
    -- 0510: a refused or withdrawn quote is closed, its milestones with its terms.
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.status IN ('rejected', 'withdrawn')
                  AND a.id IN (OLD.application_id, NEW.application_id)) THEN
      RAISE EXCEPTION 'a refused or withdrawn quote is closed, and its milestones no longer change'
        USING ERRCODE = '23514', CONSTRAINT = 'quote_closed';
    END IF;
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
COMMENT ON FUNCTION trg_proposed_stages_offer() IS
  '0040, 0510, 0514: only the offer''s contractor writes its milestones; a hired offer''s are frozen; a refused or withdrawn offer''s are closed. ONE exemption (0514, the review''s H3): the offer''s customer, in the transaction in which he accepted a contractor''s schedule (an `accepted` row of his written by that transaction), may UPDATE a milestone''s end date and its days to exactly the values that acceptance adopted.';
REVOKE ALL ON FUNCTION trg_proposed_stages_offer() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- (2) The door.
CREATE FUNCTION application_schedule(p_application uuid, p_kind text, p_starts_on date DEFAULT NULL, p_ends_on date DEFAULT NULL,
                                     p_stage_dates jsonb DEFAULT NULL, p_note text DEFAULT NULL, p_seen_rounds int DEFAULT NULL)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := app_account_id(); a applications%ROWTYPE; r requests%ROWTYPE; cust uuid; role_ text; other uuid;
  latest schedule_rounds%ROWTYPE; n_rows int; nth int; note_ text := app_trim(coalesce(p_note, ''));
  today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  n_st int; have_keys text[]; want_keys text[]; src jsonb; new_start date; new_end date; delay int := 0; moved boolean;
  adopted jsonb; same_dates boolean; counter boolean; my_name text; title_ text; body_ text; said text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_application IS NULL OR p_kind IS NULL OR p_kind NOT IN ('proposed', 'accepted', 'refused') THEN
    RAISE EXCEPTION 'a schedule move needs a quote and a kind' USING ERRCODE = '22023', CONSTRAINT = 'schedule_required';
  END IF;
  -- NAFATH FIRST (0498): every move writes to the other side, so every move asks, as the round door does. Core asks first too.
  PERFORM nafath_gate();

  -- THE LOCKS, IN THE HOUSE ORDER: the quote read unlocked only to find its project and to know the caller is a party (a stranger takes no lock); the PROJECT FOR
  -- UPDATE; then the QUOTE FOR UPDATE; both read again. Every row written below is written after both.
  SELECT * INTO a FROM applications WHERE id = p_application;
  SELECT customer_id INTO cust FROM requests WHERE id = a.request_id;
  IF a.id IS NULL OR (me IS DISTINCT FROM a.contractor_id AND me IS DISTINCT FROM cust) THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR UPDATE;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  role_ := CASE WHEN me = a.contractor_id THEN 'contractor' WHEN me = r.customer_id THEN 'customer' END;
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  other := CASE WHEN role_ = 'contractor' THEN r.customer_id ELSE a.contractor_id END;

  -- THE STATE, then the talk, then the dates.
  IF a.status <> 'pending' THEN
    RAISE EXCEPTION 'the offer closed when the quote was %, so its schedule is not talked over', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'schedule_ended';
  END IF;
  IF NOT app_is_etl() AND (r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL OR r.owner_visible IS NOT TRUE) THEN
    RAISE EXCEPTION 'that project takes no offers now, so the schedule of its offers is not talked over'
      USING ERRCODE = '23514', CONSTRAINT = 'project_open';
  END IF;
  IF NOT app_is_etl() AND blocked_between(r.customer_id, a.contractor_id) THEN
    RAISE EXCEPTION 'one of you has blocked the other' USING ERRCODE = '23514', CONSTRAINT = 'schedule_blocked';
  END IF;
  IF NOT app_is_etl() AND role_ = 'customer' AND p_kind IN ('proposed', 'accepted')
     AND EXISTS (SELECT 1 FROM accounts c WHERE c.id = a.contractor_id AND account_is_suspended(c)) THEN
    RAISE EXCEPTION 'the contractor is not available now' USING ERRCODE = '23514', CONSTRAINT = 'contractor_away';
  END IF;
  -- The talk exists on an offer that has a price AND a period (LOW-1; Q11.8): «حدد السعر» sets what is missing first.
  -- A REFUSAL passes: it moves nothing, and the offer may have lost its price (or its dates) while a proposal waited; the customer must be able to say no.
  IF p_kind <> 'refused' AND (a.price <= 0 OR a.starts_on IS NULL OR a.ends_on IS NULL) THEN
    RAISE EXCEPTION 'the offer has no price or no dates, so it has no schedule to talk over' USING ERRCODE = '23514', CONSTRAINT = 'schedule_needs_terms';
  END IF;
  SELECT count(*) INTO n_rows FROM schedule_rounds WHERE application_id = a.id;
  nth := n_rows + 1;
  IF p_seen_rounds IS NOT NULL AND p_seen_rounds <> n_rows THEN
    RAISE EXCEPTION 'the talk moved after the page was read: % rows read, % now', p_seen_rounds, n_rows
      USING ERRCODE = '23514', CONSTRAINT = 'schedule_moved';
  END IF;
  SELECT * INTO latest FROM schedule_rounds WHERE application_id = a.id ORDER BY ordinal DESC LIMIT 1;
  -- An agreement is FINAL, as an agreed price is: any later move, an answer too, is refused.
  IF coalesce(latest.kind = 'accepted', false) THEN
    RAISE EXCEPTION 'the schedule is agreed' USING ERRCODE = '23514', CONSTRAINT = 'schedule_agreed';
  END IF;
  IF p_kind = 'proposed' AND coalesce(latest.kind = 'proposed' AND latest.by_role = role_, false) THEN
    RAISE EXCEPTION 'a proposal waits for the other side''s answer to the last one, which was yours'
      USING ERRCODE = '23514', CONSTRAINT = 'schedule_not_your_turn';
  END IF;
  -- Ten rows, the tenth an answer only: nothing is written at the eleventh, and a proposal is not written at the tenth.
  IF nth > 10 OR (p_kind = 'proposed' AND nth >= 10) THEN
    RAISE EXCEPTION 'ten rows is the most a schedule is talked over, and the last is an answer' USING ERRCODE = '23514', CONSTRAINT = 'schedule_rounds_full';
  END IF;
  IF p_kind IN ('accepted', 'refused') AND NOT coalesce(latest.kind = 'proposed' AND latest.by_role <> role_, false) THEN
    RAISE EXCEPTION 'an answer is to the other side''s waiting proposal, and there is none' USING ERRCODE = '23514', CONSTRAINT = 'schedule_nothing_waiting';
  END IF;
  IF char_length(note_) > 280 THEN
    RAISE EXCEPTION 'a message is at most 280 characters' USING ERRCODE = '22023', CONSTRAINT = 'schedule_note_long';
  END IF;

  SELECT count(*) INTO n_st FROM proposed_stages WHERE application_id = a.id;
  SELECT coalesce(array_agg(stage_key ORDER BY stage_key), '{}') INTO have_keys FROM proposed_stages WHERE application_id = a.id;

  -- THE MILESTONE DATES a move carries, as the door is given them (the route's schema says the shape first): a contractor's proposal and a contractor's
  -- acceptance carry them; the customer's proposal and the answers by the other side carry none (what is sent there is ignored, so a client that sends them
  -- by mistake cannot write them). `src` is the list the move is about: the call's, or, for the customer's acceptance, the proposal's own.
  IF role_ = 'contractor' AND p_kind IN ('proposed', 'accepted') THEN
    src := p_stage_dates;
  ELSIF role_ = 'customer' AND p_kind = 'accepted' THEN
    src := latest.stage_dates;
  END IF;
  IF src IS NOT NULL AND p_kind IN ('proposed', 'accepted') THEN
    IF jsonb_typeof(src) <> 'array' OR jsonb_array_length(src) > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(src) AS e(v)
                   WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string'
                      OR jsonb_typeof(e.v->'endsOn') IS DISTINCT FROM 'string' OR (e.v->>'endsOn') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') THEN
      RAISE EXCEPTION 'milestone dates are a list of at most twelve, a key and a day each' USING ERRCODE = '22023', CONSTRAINT = 'schedule_shape';
    END IF;
    IF jsonb_array_length(src) = 0 THEN src := NULL; END IF;
  END IF;
  IF (role_ = 'contractor' AND p_kind IN ('proposed', 'accepted')) OR (role_ = 'customer' AND p_kind = 'accepted') THEN
    IF n_st > 0 AND src IS NULL THEN
      -- The customer's acceptance of a proposal that carried none (an offer that gained milestones since): it cannot be applied, and it reads closed.
      RAISE EXCEPTION 'every milestone is dated in a schedule' USING ERRCODE = '23514',
        CONSTRAINT = CASE WHEN role_ = 'customer' THEN 'stages_changed' ELSE 'stages_undated' END;
    END IF;
    IF src IS NOT NULL THEN
      SELECT coalesce(array_agg(e.v->>'stageKey' ORDER BY e.v->>'stageKey'), '{}') INTO want_keys FROM jsonb_array_elements(src) AS e(v);
      IF want_keys IS DISTINCT FROM have_keys THEN
        RAISE EXCEPTION 'the offer''s milestones are not the ones the dates were written for' USING ERRCODE = '23514', CONSTRAINT = 'stages_changed';
      END IF;
    END IF;
  END IF;

  IF p_kind = 'proposed' THEN
    IF p_starts_on IS NULL OR p_ends_on IS NULL THEN
      RAISE EXCEPTION 'a proposal names a start and an end' USING ERRCODE = '22023', CONSTRAINT = 'period_incomplete';
    END IF;
    IF note_ = '' THEN
      RAISE EXCEPTION 'a new schedule comes with a message' USING ERRCODE = '22023', CONSTRAINT = 'schedule_note_required';
    END IF;
    IF p_ends_on < p_starts_on THEN
      RAISE EXCEPTION 'the end is before the start' USING ERRCODE = '23514', CONSTRAINT = 'applications_period_order';
    END IF;
    IF p_ends_on - p_starts_on >= 3650 THEN
      RAISE EXCEPTION 'the period is ten years or more' USING ERRCODE = '23514', CONSTRAINT = 'applications_period_length';
    END IF;
    -- An END before today in Riyadh is a schedule that is already over (an end-only proposal on a lapsed start passes the start rules below).
    IF p_ends_on < today THEN
      RAISE EXCEPTION 'the end date % has passed', p_ends_on USING ERRCODE = '23514', CONSTRAINT = 'end_in_past';
    END IF;
    moved := p_starts_on IS DISTINCT FROM a.starts_on;
    -- Something must change: the period, or (a contractor's) a milestone's date.
    same_dates := p_starts_on = a.starts_on AND p_ends_on = a.ends_on
                  AND (src IS NULL OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(src) AS e(v) JOIN proposed_stages s ON s.application_id = a.id AND s.stage_key = e.v->>'stageKey'
                                                   WHERE s.ends_on IS DISTINCT FROM (e.v->>'endsOn')::date));
    IF same_dates THEN
      RAISE EXCEPTION 'that is the schedule already on the offer' USING ERRCODE = '23514', CONSTRAINT = 'schedule_unchanged';
    END IF;
    IF role_ = 'customer' THEN
      -- The customer moves the period only; the start rules are asked when he moves the start (quote_terms_check's own, for a rule set that is the same).
      IF moved AND p_starts_on < today THEN
        RAISE EXCEPTION 'the start date % has passed', p_starts_on USING ERRCODE = '23514', CONSTRAINT = 'start_in_past';
      END IF;
      IF moved AND p_starts_on > (today + interval '1 year')::date THEN
        RAISE EXCEPTION 'the start date % is more than a year ahead', p_starts_on USING ERRCODE = '23514', CONSTRAINT = 'start_too_far';
      END IF;
      IF n_st > p_ends_on - p_starts_on + 1 THEN
        RAISE EXCEPTION 'the period has fewer days than the offer has milestones' USING ERRCODE = '23514', CONSTRAINT = 'period_too_short';
      END IF;
    ELSE
      -- THE SAME RULES AS THE OFFER ITSELF: apply the proposal, check the terms (dates only: the amounts are not a schedule's), and unwind. The sentinel is the
      -- block's own; any other refusal leaves the block under its own constraint name, and the rows return in both cases.
      BEGIN
        UPDATE applications SET starts_on = p_starts_on, ends_on = p_ends_on WHERE id = a.id;
        IF n_st > 0 THEN
          UPDATE proposed_stages s SET ends_on = (e.v->>'endsOn')::date
            FROM jsonb_array_elements(src) AS e(v)
           WHERE s.application_id = a.id AND s.stage_key = e.v->>'stageKey';
        END IF;
        PERFORM quote_terms_check(a.id, moved, false, true);
        RAISE EXCEPTION 'the proposal passes the terms' USING ERRCODE = 'P0514';
      EXCEPTION WHEN SQLSTATE 'P0514' THEN
        NULL;
      END;
    END IF;
    -- THE METER, PROPOSALS ONLY (the review's M1): keyed by the side and the quote (scope `schedule`, key «side:quote»; the scope's own check allows letters and underscores only), after every refusal, so a refused call charges nothing. An answer passes.
    IF NOT app_is_etl() AND NOT rate_limit_take('schedule', role_ || ':' || a.id::text, 4, interval '1 hour', 12) THEN
      RAISE EXCEPTION 'the schedule was proposed too often; try again later' USING ERRCODE = '54000', CONSTRAINT = 'schedule_limit';
    END IF;
    counter := coalesce(latest.kind = 'proposed' AND latest.by_role <> role_, false);
    INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, starts_on, ends_on, stage_dates, note, at)
    VALUES (a.id, nth, 'proposed', role_, p_starts_on, p_ends_on, CASE WHEN role_ = 'contractor' THEN src END, note_, clock_timestamp());
  ELSIF p_kind = 'accepted' THEN
    new_start := latest.starts_on; new_end := latest.ends_on;
    moved := new_start IS DISTINCT FROM a.starts_on;
    -- A proposal accepted after its START has passed moves the whole schedule forward, the length kept (the owner's 20 Nov rule). A start the proposal did not
    -- move is the offer's own: the hire's shift (0503) is for it, not this one.
    IF moved AND new_start < today THEN delay := today - new_start; END IF;
    new_start := new_start + delay; new_end := new_end + delay;
    IF src IS NOT NULL THEN
      SELECT jsonb_agg(jsonb_build_object('stageKey', p.stage_key, 'endsOn', to_char((e.v->>'endsOn')::date + delay, 'YYYY-MM-DD')) ORDER BY p.ordinal)
        INTO adopted
        FROM proposed_stages p JOIN jsonb_array_elements(src) AS e(v) ON e.v->>'stageKey' = p.stage_key
       WHERE p.application_id = a.id;
    END IF;
    -- THE ROW FIRST: the customer's milestone write below is exempt only in the transaction that wrote his accepted row.
    INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, starts_on, ends_on, was_starts_on, was_ends_on, shift_days, stage_dates, note, at)
    VALUES (a.id, nth, 'accepted', role_, new_start, new_end, a.starts_on, a.ends_on, delay, adopted, note_, clock_timestamp());
    UPDATE applications SET starts_on = new_start, ends_on = new_end WHERE id = a.id;
    IF adopted IS NOT NULL THEN
      UPDATE proposed_stages s SET ends_on = w.d, duration_days = w.dd
        FROM (SELECT p.stage_key, x.d,
                     least(greatest(x.d - coalesce(lag(x.d) OVER (ORDER BY p.ordinal), new_start - 1), 0), 3650)::smallint AS dd
                FROM proposed_stages p JOIN (SELECT e.v->>'stageKey' AS k, (e.v->>'endsOn')::date AS d FROM jsonb_array_elements(adopted) AS e(v)) x ON x.k = p.stage_key
               WHERE p.application_id = a.id) w
       WHERE s.application_id = a.id AND s.stage_key = w.stage_key;
    END IF;
    -- Only the DATE rules, never the sums (the review's M5): the start (a shifted start is today; one beyond a year is refused), every milestone dated, inside the
    -- period, on its own day.
    PERFORM quote_terms_check(a.id, moved, false, true);
  ELSE
    INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, note, at)
    VALUES (a.id, nth, 'refused', role_, note_, clock_timestamp());
  END IF;

  IF app_is_etl() THEN RETURN nth; END IF;
  -- THE OTHER SIDE IS TOLD, in this transaction: the contractor by his name, the customer to a contractor by his FIRST name.
  IF role_ = 'contractor' THEN
    SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  ELSE
    my_name := notice_first_name(r.poster_first_name);
  END IF;
  said := CASE WHEN note_ = '' THEN '' ELSE ': "' || notice_quote(notice_cut(note_, 60)) || '"' END;
  IF p_kind = 'proposed' THEN
    title_ := CASE WHEN counter THEN 'موعد جديد مقابل' ELSE 'اقتراح موعد جديد' END;
    body_ := 'يقترح ' || my_name || ' موعدًا جديدًا للتنفيذ: من ' || notice_day(p_starts_on) || ' إلى ' || notice_day(p_ends_on) || said;
  ELSIF p_kind = 'accepted' THEN
    title_ := 'تم قبول الموعد الجديد';
    body_ := 'وافق ' || my_name || ' على الموعد الجديد: من ' || notice_day(new_start) || ' إلى ' || notice_day(new_end)
             || CASE WHEN delay > 0 THEN '، ونُقلت المواعيد لأن الموعد قُبل في ' || notice_day(today) ELSE '' END || said;
  ELSE
    title_ := 'تم رفض الموعد الجديد';
    body_ := 'لم يوافق ' || my_name || ' على الموعد الجديد' || said;
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
  VALUES (other, 'applicationUpdate', title_, body_, 'request', r.id, me, false, a.id);
  RETURN nth;
END $$;
COMMENT ON FUNCTION application_schedule(uuid, text, date, date, jsonb, text, integer) IS
  '0514 («موعد جديد», the owner, 23 Nov 2026): one move in the schedule talk of an offer, by either of its two parties: `proposed` (a start and an end, a required note, a contractor''s also every milestone''s end date), `accepted` (applies the proposal to the offer''s dates and the milestones'' end dates in one statement; a proposal whose start has passed is moved forward by the delay, the length kept; only the date rules are asked, never the sums), `refused`. Locks the project, then the quote; Nafath first; refuses by name and writes and tells nothing: schedule_ended, project_open, schedule_blocked, contractor_away, schedule_needs_terms (not asked of a refusal), schedule_moved, schedule_agreed, schedule_not_your_turn, schedule_rounds_full, schedule_nothing_waiting, schedule_note_long, then for a proposal period_incomplete, schedule_note_required, the period''s CHECK names, end_in_past, schedule_unchanged, stages_undated, stages_changed, start_in_past, start_too_far, period_too_short (a customer''s) and the terms'' own names (a contractor''s), schedule_limit (proposals only, four an hour and twelve a day per side and quote). Tells the other side; the customer is named to a contractor by his first name. Answers the row''s ordinal.';
REVOKE ALL ON FUNCTION application_schedule(uuid, text, date, date, jsonb, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_schedule(uuid, text, date, date, jsonb, text, integer) TO mokawlon_app;

-- (4) quote_details_set: 0513's text with one condition more in its merge rule (a schedule row is an event of the path).
CREATE OR REPLACE FUNCTION quote_details_set(p_request uuid, p_message text DEFAULT NULL, p_warranty text DEFAULT NULL,
                                  p_stage_titles jsonb DEFAULT NULL, p_line_labels jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := app_account_id(); qid uuid; a applications%ROWTYPE; r requests%ROWTYPE;
  msg text := app_trim(p_message); wty text := app_trim(p_warranty);
  n_stored int; want_keys text[]; have_keys text[]; want_ords int[]; have_ords int[];
  msg_chg boolean; wty_chg boolean; tit_chg boolean; lab_chg boolean; n_said int;
  b_titles jsonb; b_labels jsonb; cur_titles jsonb; cur_labels jsonb; cur_msg text; cur_wty text;
  lastc offer_changes%ROWTYPE; have_last boolean; last_round timestamptz; last_sched timestamptz; merging boolean; now_ timestamptz;
  n_details int; base_changed text[]; base_before jsonb; final_ text[]; nth int;
  my_name text; what text[] := '{}'; title_ text; body_ text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  qid := offer_edit_lock(p_request);
  SELECT * INTO a FROM applications WHERE id = qid;
  SELECT * INTO r FROM requests WHERE id = p_request;

  -- THE FIELDS, as the door says them again (the route's schema says them first). Each is checked only when it is SENT, so a legacy offer's
  -- 900-character message does not refuse a save of its warranty (case 2.8).
  IF p_message IS NOT NULL THEN
    IF char_length(msg) < 10 THEN RAISE EXCEPTION 'the message is too short' USING ERRCODE = '22023', CONSTRAINT = 'message_short'; END IF;
    IF char_length(msg) > 500 THEN RAISE EXCEPTION 'the message is longer than 500' USING ERRCODE = '22023', CONSTRAINT = 'message_long'; END IF;
  END IF;
  IF p_warranty IS NOT NULL AND char_length(wty) > 120 THEN
    RAISE EXCEPTION 'the warranty is longer than 120' USING ERRCODE = '23514', CONSTRAINT = 'applications_warranty_length';
  END IF;
  IF p_stage_titles IS NOT NULL THEN
    IF jsonb_typeof(p_stage_titles) <> 'array' OR jsonb_array_length(p_stage_titles) > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_stage_titles) AS e(v)
                   WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string'
                      OR jsonb_typeof(e.v->'title') IS DISTINCT FROM 'string' OR char_length(app_trim(e.v->>'title')) > 120) THEN
      RAISE EXCEPTION 'the milestones'' names are a list of at most twelve, a key and a name each' USING ERRCODE = '22023', CONSTRAINT = 'details_shape';
    END IF;
    SELECT coalesce(array_agg(e.v->>'stageKey' ORDER BY e.v->>'stageKey'), '{}') INTO want_keys FROM jsonb_array_elements(p_stage_titles) AS e(v);
    SELECT coalesce(array_agg(stage_key ORDER BY stage_key), '{}') INTO have_keys FROM proposed_stages WHERE application_id = a.id;
    IF want_keys IS DISTINCT FROM have_keys THEN
      RAISE EXCEPTION 'the offer''s milestones are not the ones the names were written for' USING ERRCODE = '23514', CONSTRAINT = 'stages_changed';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_stage_titles) AS e(v) WHERE app_trim(e.v->>'title') = '') THEN
      RAISE EXCEPTION 'every milestone has a name' USING ERRCODE = '22023', CONSTRAINT = 'stage_unnamed';
    END IF;
  END IF;
  IF p_line_labels IS NOT NULL THEN
    IF jsonb_typeof(p_line_labels) <> 'array' OR jsonb_array_length(p_line_labels) > 20
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_line_labels) AS e(v)
                   WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'ordinal') IS DISTINCT FROM 'number'
                      OR jsonb_typeof(e.v->'label') IS DISTINCT FROM 'string' OR char_length(app_trim(e.v->>'label')) > 60
                      OR (e.v->>'ordinal')::numeric <> trunc((e.v->>'ordinal')::numeric) OR (e.v->>'ordinal')::numeric NOT BETWEEN 1 AND 20) THEN
      RAISE EXCEPTION 'the parts'' names are a list of at most twenty, a place and a name each' USING ERRCODE = '22023', CONSTRAINT = 'details_shape';
    END IF;
    -- An offer with NO line rows (the old four-way cost_* shape, read as lines by core) has nothing to name: ignored, so a sheet that draws
    -- those lines read-only can never loop on `lines_changed` (case 2.7).
    SELECT count(*) INTO n_stored FROM quote_price_lines WHERE application_id = a.id;
    IF n_stored = 0 THEN
      p_line_labels := NULL;
    ELSE
      SELECT coalesce(array_agg((e.v->>'ordinal')::int ORDER BY (e.v->>'ordinal')::int), '{}') INTO want_ords FROM jsonb_array_elements(p_line_labels) AS e(v);
      SELECT coalesce(array_agg(ordinal::int ORDER BY ordinal), '{}') INTO have_ords FROM quote_price_lines WHERE application_id = a.id;
      IF want_ords IS DISTINCT FROM have_ords THEN
        RAISE EXCEPTION 'the offer''s price lines are not the ones the names were written for' USING ERRCODE = '23514', CONSTRAINT = 'lines_changed';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_line_labels) AS e(v) WHERE app_trim(e.v->>'label') = '') THEN
        RAISE EXCEPTION 'every part has a name' USING ERRCODE = '22023', CONSTRAINT = 'line_unnamed';
      END IF;
    END IF;
  END IF;

  -- WHAT THIS SAVE CHANGES, against what is stored (a trimmed value equal to the stored one is no change).
  msg_chg := p_message IS NOT NULL AND msg <> app_trim(a.message);
  wty_chg := p_warranty IS NOT NULL AND wty <> app_trim(a.warranty);
  tit_chg := p_stage_titles IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_stage_titles) AS e(v)
      JOIN proposed_stages s ON s.application_id = a.id AND s.stage_key = e.v->>'stageKey'
     WHERE app_trim(s.title) <> app_trim(e.v->>'title'));
  lab_chg := p_line_labels IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_line_labels) AS e(v)
      JOIN quote_price_lines l ON l.application_id = a.id AND l.ordinal = (e.v->>'ordinal')::int
     WHERE app_trim(l.label) <> app_trim(e.v->>'label'));
  IF NOT (msg_chg OR wty_chg OR tit_chg OR lab_chg) THEN
    RAISE EXCEPTION 'nothing was changed' USING ERRCODE = '23514', CONSTRAINT = 'nothing_changed';
  END IF;

  -- MERGE, OR A NEW ROW. The path sorts by `at`, and a visit by its own moment: a row moved to now leaps over a step whose moment falls between the row's and
  -- now, and over none that sorts after now (a visit still to come stays after it). So a save merges only when the latest VISIBLE step of ANY kind is this
  -- contractor's own details row, under fifteen minutes old: no round after it, and no visit whose moment is between its moment and now (cases 8.4, 9.4; the
  -- review's LOW-6). A void row is no step: the latest row that is not void is the one asked.
  now_ := clock_timestamp();
  SELECT * INTO lastc FROM offer_changes WHERE application_id = a.id AND NOT void ORDER BY ordinal DESC LIMIT 1;
  have_last := lastc.application_id IS NOT NULL;
  SELECT max(at) INTO last_round FROM negotiation_rounds WHERE application_id = a.id;
  -- 0514 (the review's LOW-4): a schedule row is an event of the path too: the merge would move the step to now and leap over it.
  SELECT max(at) INTO last_sched FROM schedule_rounds WHERE application_id = a.id;
  merging := have_last AND lastc.kind = 'details' AND lastc.at > now_ - interval '15 minutes'
             AND (last_round IS NULL OR last_round < lastc.at)
             AND (last_sched IS NULL OR last_sched < lastc.at)
             AND NOT (a.visit_status <> 'none' AND a.visit_at IS NOT NULL AND a.visit_at > lastc.at AND a.visit_at <= now_);
  IF NOT merging THEN
    -- A VOID row is a row: the cap counts every details row, the hidden ones too.
    SELECT count(*) INTO n_details FROM offer_changes WHERE application_id = a.id AND kind = 'details';
    IF n_details >= 20 THEN
      RAISE EXCEPTION 'twenty updates is the most an offer takes' USING ERRCODE = '23514', CONSTRAINT = 'details_full';
    END IF;
  END IF;
  -- THE MESSAGES a moderator reads: sixty an offer, and the sixty-first message change is refused rather than one written over (HIGH-1; the meter's twelve a day for
  -- five days). Asked of a save that changes the MESSAGE only, and before the meter, so a refused save is not charged.
  IF msg_chg THEN
    SELECT count(*) INTO n_said FROM offer_message_log WHERE application_id = a.id;
    IF n_said >= 60 THEN
      RAISE EXCEPTION 'sixty messages is the most an offer''s record takes' USING ERRCODE = '23514', CONSTRAINT = 'details_full';
    END IF;
  END IF;
  -- THE METER, charged only for a save that happens (0307's way), after every refusal above: four an hour and twelve a day per offer.
  IF NOT app_is_etl() AND NOT rate_limit_take('offer_details', a.id::text, 4, interval '1 hour', 12) THEN
    RAISE EXCEPTION 'this offer was updated too often; try again later' USING ERRCODE = '54000', CONSTRAINT = 'details_limit';
  END IF;

  -- THE VALUES BEFORE this save, of the fields it changes.
  SELECT coalesce(jsonb_object_agg(stage_key, app_trim(title)), '{}'::jsonb) INTO b_titles FROM proposed_stages WHERE application_id = a.id;
  SELECT coalesce(jsonb_agg(app_trim(label) ORDER BY ordinal), '[]'::jsonb) INTO b_labels FROM quote_price_lines WHERE application_id = a.id;

  -- THE WRITES: the offer's columns, then the names by key and by place (only the name: an amount, a date or a note is never touched here).
  IF msg_chg OR wty_chg THEN
    UPDATE applications SET message = CASE WHEN msg_chg THEN msg ELSE message END,
                            warranty = CASE WHEN wty_chg THEN wty ELSE warranty END WHERE id = a.id;
  END IF;
  IF tit_chg THEN
    UPDATE proposed_stages s SET title = app_trim(e.v->>'title')
      FROM jsonb_array_elements(p_stage_titles) AS e(v)
     WHERE s.application_id = a.id AND s.stage_key = e.v->>'stageKey';
  END IF;
  IF lab_chg THEN
    UPDATE quote_price_lines l SET label = app_trim(e.v->>'label')
      FROM jsonb_array_elements(p_line_labels) AS e(v)
     WHERE l.application_id = a.id AND l.ordinal = (e.v->>'ordinal')::int;
  END IF;
  -- EVERY MESSAGE WRITTEN is appended to the moderators' record, whatever the merge below does to the row the parties see.
  IF msg_chg THEN
    INSERT INTO offer_message_log (application_id, ordinal, message, at) VALUES (a.id, n_said + 1, msg, now_);
  END IF;
  cur_msg := CASE WHEN msg_chg THEN msg ELSE app_trim(a.message) END;
  cur_wty := CASE WHEN wty_chg THEN wty ELSE app_trim(a.warranty) END;
  SELECT coalesce(jsonb_object_agg(stage_key, app_trim(title)), '{}'::jsonb) INTO cur_titles FROM proposed_stages WHERE application_id = a.id;
  SELECT coalesce(jsonb_agg(app_trim(label) ORDER BY ordinal), '[]'::jsonb) INTO cur_labels FROM quote_price_lines WHERE application_id = a.id;

  -- THE ROW'S FIELDS: the merged row's (or none), plus what this save changed, each with the value it had before ITS FIRST CHANGE in the row.
  base_changed := CASE WHEN merging THEN lastc.changed ELSE '{}' END;
  base_before := CASE WHEN merging THEN coalesce(lastc.before, '{}'::jsonb) ELSE '{}'::jsonb END;
  IF msg_chg AND NOT ('message' = ANY(base_changed)) THEN
    base_changed := array_append(base_changed, 'message'); base_before := base_before || jsonb_build_object('message', a.message);
  END IF;
  IF wty_chg AND NOT ('warranty' = ANY(base_changed)) THEN
    base_changed := array_append(base_changed, 'warranty'); base_before := base_before || jsonb_build_object('warranty', app_trim(a.warranty));
  END IF;
  IF tit_chg AND NOT ('stage_titles' = ANY(base_changed)) THEN
    base_changed := array_append(base_changed, 'stage_titles'); base_before := base_before || jsonb_build_object('stage_titles', b_titles);
  END IF;
  IF lab_chg AND NOT ('line_labels' = ANY(base_changed)) THEN
    base_changed := array_append(base_changed, 'line_labels'); base_before := base_before || jsonb_build_object('line_labels', b_labels);
  END IF;
  -- A CHANGE AND A CHANGE BACK cancel (case 5.5): a field that is back at its value before the row's first save is dropped.
  IF 'message' = ANY(base_changed) AND cur_msg = app_trim(base_before->>'message') THEN
    base_changed := array_remove(base_changed, 'message'); base_before := base_before - 'message';
  END IF;
  IF 'warranty' = ANY(base_changed) AND cur_wty = app_trim(base_before->>'warranty') THEN
    base_changed := array_remove(base_changed, 'warranty'); base_before := base_before - 'warranty';
  END IF;
  IF 'stage_titles' = ANY(base_changed) AND cur_titles = base_before->'stage_titles' THEN
    base_changed := array_remove(base_changed, 'stage_titles'); base_before := base_before - 'stage_titles';
  END IF;
  IF 'line_labels' = ANY(base_changed) AND cur_labels = base_before->'line_labels' THEN
    base_changed := array_remove(base_changed, 'line_labels'); base_before := base_before - 'line_labels';
  END IF;
  final_ := ARRAY(SELECT u.f FROM unnest(ARRAY['message', 'warranty', 'stage_titles', 'line_labels']) WITH ORDINALITY AS u(f, n)
                   WHERE u.f = ANY(base_changed) ORDER BY u.n);
  IF cardinality(final_) = 0 THEN
    -- Nothing is left of the row it merged into for the parties (the notices already sent stand): the row is made VOID, not deleted. It keeps what it last said
    -- (the message the customer read, and `before`), hidden from them and read by a moderator (HIGH-1).
    IF merging THEN UPDATE offer_changes SET void = true WHERE application_id = a.id AND ordinal = lastc.ordinal; END IF;
  ELSIF merging THEN
    UPDATE offer_changes
       SET changed = final_, at = now_, before = base_before,
           message = CASE WHEN 'message' = ANY(final_) THEN cur_msg END,
           warranty = CASE WHEN 'warranty' = ANY(final_) THEN cur_wty END
     WHERE application_id = a.id AND ordinal = lastc.ordinal;
  ELSE
    SELECT coalesce(max(ordinal), 0) + 1 INTO nth FROM offer_changes WHERE application_id = a.id;
    INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, message, warranty, before)
    VALUES (a.id, nth, 'details', final_, now_,
            CASE WHEN 'message' = ANY(final_) THEN cur_msg END, CASE WHEN 'warranty' = ANY(final_) THEN cur_wty END, base_before);
  END IF;

  -- THE CUSTOMER IS TOLD EACH TIME, what THIS save changed. Not the actor, not a deleted account, nobody in ETL mode.
  IF NOT app_is_etl() THEN
    SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
    IF msg_chg THEN what := array_append(what, 'الرسالة'); END IF;
    IF wty_chg THEN what := array_append(what, 'الضمان'); END IF;
    IF tit_chg THEN what := array_append(what, 'أسماء المراحل'); END IF;
    IF lab_chg THEN what := array_append(what, 'أسماء البنود'); END IF;
    title_ := 'تم تحديث تفاصيل العرض';
    body_ := CASE
      WHEN cardinality(what) > 1 THEN 'عدّل ' || my_name || ' تفاصيل عرضه: ' || array_to_string(what, ' و')
      WHEN msg_chg THEN 'عدّل ' || my_name || ' رسالة عرضه'
      WHEN wty_chg AND wty = '' THEN 'حذف ' || my_name || ' ضمان عرضه'
      WHEN wty_chg THEN 'عدّل ' || my_name || ' ضمان عرضه'
      WHEN tit_chg THEN 'عدّل ' || my_name || ' أسماء المراحل في عرضه'
      ELSE 'عدّل ' || my_name || ' أسماء البنود في عرضه' END;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
    VALUES (r.customer_id, 'applicationUpdate', title_, body_, 'request', r.id, me, false, a.id);
  END IF;
  RETURN a.id;
END $$;
COMMENT ON FUNCTION quote_details_set(uuid, text, text, jsonb, jsonb) IS
  '0513, 0514 («تحديث التفاصيل», the owner, 23 Nov 2026): the caller''s own PENDING quote on the project takes a new message (10..500 code points, checked only when sent), a new warranty (at most 120, may clear), the milestones'' names and the parts'' names (the whole key set, a name each); never an amount, a date or a price. Not blocked by an open round or an agreement. A save that changes nothing is nothing_changed; twenty details rows at most (details_full); four an hour and twelve a day (details_limit, charged only for a save that happens). Merges into the latest VISIBLE row only when that row is the contractor''s own details row under fifteen minutes old with no round, no schedule row (0514) and no visit booked between that row and now; on a merge a field back at its value before the row''s first save is dropped, and a row left with no field is made VOID (kept, hidden from both parties, counted toward the twenty). Every save that writes a new message appends it to offer_message_log (moderators only, sixty at most: the sixty-first is details_full). Locks the project, then the quote (offer_edit_lock). Tells the customer of every save, naming what it changed. Refused by name: quote_is_yours, quote_negotiable, project_open, offer_blocked, message_short, message_long, applications_warranty_length, stages_changed, lines_changed, stage_unnamed, line_unnamed, nothing_changed, details_full, details_limit.';
REVOKE ALL ON FUNCTION quote_details_set(uuid, text, text, jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_details_set(uuid, text, text, jsonb, jsonb) TO mokawlon_app;
