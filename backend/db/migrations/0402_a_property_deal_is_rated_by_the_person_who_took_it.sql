-- منصة مقاولون — S-B (the property rating): the person who took the property rates its publisher, once, and every account keeps its
-- two ratings as counters.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner, 10 Nov 2026: a confirmed deal «نعم، أخذت العقار» opens ONE rating of the publisher by the person named; every account shows TWO
-- ratings, one for its projects (all the live `reviews` it received, as today) and one for its properties (new). The design is
-- contract-deal-rating-profile.md v2.2, S-B; 0395 added the `propertyRated` notification type this file finally writes.
--
-- WHAT IS HERE
--   property_reviews   one row per rated deal: the taker's stars and words about the owner, and the owner's single reply.
--   account_ratings    per account, the count and the SUM of its live project reviews and of its live property reviews. The average is
--                      sum / count where it is read: nothing stored can drift from it. MAINTAINED BY DELTA, never counted: a row of
--                      `reviews` or `property_reviews` that arrives, leaves, is taken down, put back or re-rated adds or subtracts
--                      exactly its own contribution in the same transaction (account_rating_add, called by trg_rating_delta).
--   two doors          property_review_write (the person named) and property_review_reply (the owner), and one question,
--                      property_review_can_write, for the button.
--
-- WHAT IS NOT HERE ON PURPOSE
--   No way for a moderator to take a property rating down, put it back, or for anybody to report one: the owner chose to skip
--   it for now (11 Nov 2026), so none is built, and `report_tells_owner` and `review_tells_subject` (0400) know the reviews of
--   hires only. The takedown columns exist so that, if the owner reopens it, a later batch needs no change of this table; nothing
--   sets them today, and the counters already follow a takedown.
--
-- THE RULES OF A PROPERTY RATING
--   * Only the TAKER of a CONFIRMED deal rates, once per deal. A proposal, a decline, a withdrawal or a void rates nothing.
--   * ONE RATING PER PAIR, EVER: UNIQUE (subject_id, rater_id). A second real deal with the same person is not rated twice, and a
--     second account cannot farm one owner's rating (contract note 5). A rating a moderator took down is still the pair's one
--     rating (0313's lesson for project reviews: the button and the door must agree): the unique index holds the taken-down row,
--     and `property_review_can_write` reads it as the definer, past the row security that hides it from its own writer.
--   * The ad it is about is not read again: a rating is about a deal that happened. The ad may since have been closed, paused,
--     deleted or reopened; the person named may rate any time later. No window, as for project reviews.
--   * NO REFUSAL FOR A BLOCK. A block does not rewrite history (0261), and project `review_write` has none either: letting the owner
--     block the person named to stop a rating would make the block a way to buy silence. The block still silences the PUSH of the
--     notice, as for every person-to-person notice (the actor is the rater, by_system false).
--   * The person rated is told «وصلك تقييم جديد على «العقار»», WITHOUT the stars or the name (the owner's wording): the stars are
--     read on the profile. The notice opens the reader's own profile (place `account`), where S-C shows the property rating.
--   * The owner's reply, once, up to 400 characters; the rater is told with the existing `newComment` type, as for a project review.
--
-- WHAT EACH REFUSAL IS (as 0396): a door answers an `outcome` text and writes nothing on a refusal. Only "not signed in" raises
-- (42501), and a call that names no deal or no rate (22023, a bug in the caller, never a person's mistake).
--   write:  unknown        not your deal as the person named, or not there: ONE answer
--           bad_rate       not one to five in halves (the table's CHECK says the same, so no other path can store one)
--           not_confirmed  proposed, declined, withdrawn or voided
--           already_rated  this deal or this PAIR has its rating already, taken down or not
--   reply:  unknown        no such live rating     not_the_subject  somebody else's     already_replied     blank
--
-- THE LOCK ORDER of 0396 holds: the ad's row first, then the deal's. The write door takes both, though a confirmed deal never
-- changes again, because a lone deal lock beside an answer door that holds the ad and waits for the deal would deadlock the moment
-- the insert asked for a share lock on the ad. Pinned by a probe of pg_locks, as for 0396's doors.
--
-- (0401, the migration before this one, dropped property_deals_one_confirmed: a reopened ad may be confirmed again, so confirmed deals of one ad
-- accumulate and each carries its own rating.)

-- Up Migration

-- The reference a rating needs: a deal's id together with its two parties and its ad. `id` is already the primary key, so this can
-- never be violated; it exists to be REFERENCED, so that a rating names a deal whose owner is its subject, whose taker is its rater
-- and whose ad is its ad, by a key and not by a door's good behaviour (0070 does the same with engagement_parties).
ALTER TABLE property_deals ADD CONSTRAINT property_deals_parties UNIQUE (id, owner_id, taker_id, property_id);

CREATE TABLE property_reviews (
  id          uuid PRIMARY KEY DEFAULT uuidv7(),
  deal_id     uuid NOT NULL,
  property_id uuid NOT NULL,
  -- The owner (rated) and the taker (rating): both are the deal's, by the composite key below.
  subject_id  uuid NOT NULL,
  rater_id    uuid NOT NULL,
  rate        numeric(2,1) NOT NULL CHECK (rate BETWEEN 1 AND 5 AND (rate * 2) = floor(rate * 2)),
  body        text NOT NULL DEFAULT '' CHECK (length(body) <= 400),
  -- The right of reply is singular: the owner answers once.
  reply       text CHECK (reply IS NULL OR length(reply) BETWEEN 1 AND 400),
  replied_at  timestamptz,
  written_at  timestamptz NOT NULL DEFAULT now(),
  -- A takedown would be a soft delete, as for `reviews`, and the counters follow it; no door sets one today (the owner skipped that path, 11 Nov 2026).
  deleted_at  timestamptz,
  deleted_by  uuid REFERENCES accounts ON DELETE SET NULL,
  delete_reason text CHECK (delete_reason IS NULL OR length(delete_reason) <= 300),
  CHECK (subject_id <> rater_id),
  CHECK ((reply IS NULL) = (replied_at IS NULL)),
  -- A takedown's actor needs a takedown (0315's shape: NULL-safe, so the foreign key's SET NULL can never violate it).
  CONSTRAINT property_reviews_takedown_actor_needs_a_takedown CHECK (deleted_by IS NULL OR deleted_at IS NOT NULL),
  CONSTRAINT property_reviews_deal_parties FOREIGN KEY (deal_id, subject_id, rater_id, property_id)
    REFERENCES property_deals (id, owner_id, taker_id, property_id) ON DELETE CASCADE
);
COMMENT ON TABLE property_reviews IS
  'S-B: the person named in a confirmed property deal rates its owner, once per deal and once per pair, and the owner replies once. Written by property_review_write and _reply only; the counters follow every change (account_ratings).';
-- THE QUERIES THESE SERVE:
--  (1) one rating per deal, and the strip's read of a deal's rating:  WHERE deal_id = $1          -> property_reviews_one_per_deal
--      (also the referencing side of the deal key above, which begins with deal_id)
--  (2) one rating per PAIR, ever, and the door's conflict test; its leading column is the subject, so the profile's list of a
--      subject's ratings (S-C) is a prefix scan of it                 WHERE subject_id = $1       -> property_reviews_one_per_pair
--  (3) the referencing side of the deleter's foreign key, for the day a takedown writes it         -> property_reviews_deleter
CREATE UNIQUE INDEX property_reviews_one_per_deal ON property_reviews (deal_id);
CREATE UNIQUE INDEX property_reviews_one_per_pair ON property_reviews (subject_id, rater_id);
CREATE INDEX property_reviews_deleter ON property_reviews (deleted_by) WHERE deleted_by IS NOT NULL;
ALTER TABLE property_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON property_reviews FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON property_reviews TO mokawlon_app;
-- Read as `reviews_read` is (0190): a live person's ratings are public, a person reads the ones they wrote, a moderator reads all.
-- A taken-down rating is hidden from everybody else, its writer included.
CREATE POLICY property_reviews_read ON property_reviews FOR SELECT
  USING ((deleted_at IS NULL AND account_is_live(subject_id))
         OR (deleted_at IS NULL AND rater_id = app_account_id())
         OR app_is_moderator());

-- ---------------------------------------------------------------------------------------------------------------------------------
-- account_ratings: counters kept by delta
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE TABLE account_ratings (
  account_id     uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  project_count  integer NOT NULL DEFAULT 0,
  project_sum    numeric(12,1) NOT NULL DEFAULT 0,
  property_count integer NOT NULL DEFAULT 0,
  property_sum   numeric(12,1) NOT NULL DEFAULT 0,
  -- A rating is one to five, so a sum lies between the count and five times it. This is the drift alarm: a delta that subtracted
  -- what was never added, or added twice, leaves a pair no set of ratings can make, and the write that did it fails loudly. It
  -- also says count >= 0 (the range is empty for a negative count) and that no count is 0 with a sum.
  CHECK (project_sum  BETWEEN project_count  AND project_count  * 5),
  CHECK (property_sum BETWEEN property_count AND property_count * 5)
);
COMMENT ON TABLE account_ratings IS
  'S-B: per account, the count and the sum of its live project reviews and of its live property reviews, kept by delta in the transaction that changes a review. The average is sum / count where it is read. The accounts with a row are those that were ever rated.';
ALTER TABLE account_ratings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON account_ratings FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON account_ratings TO mokawlon_app;
-- A live account's ratings are public (they are on its profile); a person reads their own; a moderator reads all.
CREATE POLICY account_ratings_read ON account_ratings FOR SELECT
  USING (account_is_live(account_id) OR account_id = app_account_id() OR app_is_moderator());

-- THE BACKFILL, from the reviews that exist now: the live ones (deleted_at IS NULL), every subject, legacy or not, exactly the set
-- contractor_profiles' cache counts. `reviews` is locked against writers first, so no review lands between this count and the
-- triggers below taking over; the lock lasts to the end of this migration's transaction. (A test runs this statement again, from
-- this file's own text, against a table it has emptied.)
LOCK TABLE reviews IN SHARE ROW EXCLUSIVE MODE;
-- BACKFILL BEGIN
INSERT INTO account_ratings (account_id, project_count, project_sum)
SELECT subject_id, count(*), sum(rate) FROM reviews WHERE deleted_at IS NULL GROUP BY subject_id;
-- BACKFILL END

-- One private definer applies a delta, so there is ONE place the counters are written. Nobody holds EXECUTE on it: it runs when a
-- trigger function (also a definer, same owner) calls it. A row is made only when something is ADDED: a subtraction updates and
-- finds nothing when the account is being deleted in the same statement (the cascade that deletes its reviews also deletes its
-- counter row), and creating a row there would be refused by the account's foreign key. `ON CONFLICT DO NOTHING` after
-- `INSERT (account_id)` and then an UPDATE, not an upsert that adds: a CHECK on the proposed row (a negative count) is evaluated
-- before the conflict is looked at, so an upsert could not subtract at all.
CREATE FUNCTION account_rating_add(p_account uuid, p_kind text, p_count integer, p_sum numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_account IS NULL OR p_kind IS NULL OR p_count IS NULL OR p_sum IS NULL THEN
    RAISE EXCEPTION 'a rating delta names its account, its counter, a count and a sum' USING ERRCODE = '22023', CONSTRAINT = 'rating_delta';
  END IF;
  IF p_kind NOT IN ('project', 'property') THEN
    RAISE EXCEPTION 'a rating counter is project or property, not %', p_kind USING ERRCODE = '22023', CONSTRAINT = 'rating_kind';
  END IF;
  IF p_count = 0 AND p_sum = 0 THEN RETURN; END IF;
  IF p_count > 0 OR p_sum > 0 THEN
    INSERT INTO account_ratings (account_id) VALUES (p_account) ON CONFLICT (account_id) DO NOTHING;
  END IF;
  IF p_kind = 'project' THEN
    UPDATE account_ratings SET project_count = project_count + p_count, project_sum = project_sum + p_sum WHERE account_id = p_account;
  ELSE
    UPDATE account_ratings SET property_count = property_count + p_count, property_sum = property_sum + p_sum WHERE account_id = p_account;
  END IF;
END $$;
COMMENT ON FUNCTION account_rating_add(uuid, text, integer, numeric) IS
  'S-B: add a signed count and sum to one counter of account_ratings. The only writer; callable by no role, only from trg_rating_delta.';
REVOKE ALL ON FUNCTION account_rating_add(uuid, text, integer, numeric) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- A review's contribution is (1, rate) while it is live (deleted_at IS NULL) and (0, 0) otherwise. The trigger subtracts what the OLD
-- row contributed and adds what the NEW row does; for one subject that is a single net delta, for a row that moves to another
-- subject it is a subtraction from the old and an addition to the new. One function for both tables: the argument names the counter.
CREATE FUNCTION trg_rating_delta() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE kind text := TG_ARGV[0]; oc integer := 0; os numeric := 0; nc integer := 0; ns numeric := 0;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    IF OLD.deleted_at IS NULL THEN oc := 1; os := OLD.rate; END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF NEW.deleted_at IS NULL THEN nc := 1; ns := NEW.rate; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    PERFORM account_rating_add(OLD.subject_id, kind, -oc, -os);
  ELSIF TG_OP = 'UPDATE' AND OLD.subject_id IS DISTINCT FROM NEW.subject_id THEN
    PERFORM account_rating_add(OLD.subject_id, kind, -oc, -os);
    PERFORM account_rating_add(NEW.subject_id, kind, nc, ns);
  ELSE
    PERFORM account_rating_add(NEW.subject_id, kind, nc - oc, ns - os);
  END IF;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_rating_delta() IS
  'S-B: after a review or a property review is added, removed, re-rated, taken down or put back, the account''s counter moves by exactly the change. Argument: project or property.';
REVOKE ALL ON FUNCTION trg_rating_delta() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- INSERT and DELETE need no condition. The UPDATE trigger has a WHEN and NO `UPDATE OF <columns>` list, ON PURPOSE (0396's lesson): a
-- list is read against the columns the statement NAMES, not the ones a BEFORE trigger changed, and the WHEN reads the final row.
CREATE TRIGGER reviews_rating_delta_row AFTER INSERT OR DELETE ON reviews
  FOR EACH ROW EXECUTE FUNCTION trg_rating_delta('project');
CREATE TRIGGER reviews_rating_delta_edit AFTER UPDATE ON reviews
  FOR EACH ROW
  WHEN (OLD.rate IS DISTINCT FROM NEW.rate OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at OR OLD.subject_id IS DISTINCT FROM NEW.subject_id)
  EXECUTE FUNCTION trg_rating_delta('project');
CREATE TRIGGER property_reviews_rating_delta_row AFTER INSERT OR DELETE ON property_reviews
  FOR EACH ROW EXECUTE FUNCTION trg_rating_delta('property');
CREATE TRIGGER property_reviews_rating_delta_edit AFTER UPDATE ON property_reviews
  FOR EACH ROW
  WHEN (OLD.rate IS DISTINCT FROM NEW.rate OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at OR OLD.subject_id IS DISTINCT FROM NEW.subject_id)
  EXECUTE FUNCTION trg_rating_delta('property');

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The doors
-- ---------------------------------------------------------------------------------------------------------------------------------

-- THE PERSON NAMED RATES THE OWNER. The conflict test is the table's two unique indexes, taken as the insert's own `ON CONFLICT DO
-- NOTHING`, so that two sends of one deal, or two deals of one pair at once, end in one rating and one `already_rated` and not in an
-- exception: the first commits, the second waits for it and does nothing.
CREATE FUNCTION property_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  review_id := NULL;
  IF p_deal IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a rating names the deal and gives a rate' USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN outcome := 'bad_rate'; RETURN; END IF;
  -- Only the person named, and ONE answer for not-yours and not-there.
  SELECT x.property_id INTO v_property FROM property_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- The ad's row, then the deal's: the lock order every door here keeps (0396).
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate, body)
  VALUES (d.id, d.property_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (d.owner_id, 'propertyRated', 'وصلك تقييم جديد',
          'وصلك تقييم جديد على «' || left(d.property_title, 40) || '».',
          'account', me, false);
  outcome := 'written';
END $$;
COMMENT ON FUNCTION property_review_write(uuid, numeric, text) IS
  'S-B: the person named in a confirmed deal rates its owner, once per deal and once per pair. Refusals are outcomes and write nothing; the owner is told without the stars.';
REVOKE ALL ON FUNCTION property_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_write(uuid, numeric, text) TO mokawlon_app;

-- THE OWNER REPLIES, once. A rating is public, so "no such rating" and "not yours" are two answers, as for a project review (F3).
CREATE FUNCTION property_review_reply(p_review uuid, p_reply text, OUT outcome text, OUT replied timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); r property_reviews%ROWTYPE; v_text text; v_name text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  replied := NULL;
  IF p_review IS NULL THEN
    RAISE EXCEPTION 'a reply names the rating' USING ERRCODE = '22023', CONSTRAINT = 'reply_required';
  END IF;
  v_text := left(coalesce(app_trim(p_reply), ''), 400);
  IF v_text = '' THEN outcome := 'blank'; RETURN; END IF;
  SELECT * INTO r FROM property_reviews WHERE id = p_review AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF r.subject_id <> me THEN outcome := 'not_the_subject'; RETURN; END IF;
  IF r.reply IS NOT NULL THEN outcome := 'already_replied'; RETURN; END IF;
  UPDATE property_reviews SET reply = v_text, replied_at = now() WHERE id = p_review RETURNING replied_at INTO replied;
  SELECT coalesce(nullif(app_trim(name), ''), 'صاحب الإعلان') INTO v_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          left(v_name, 40) || ': ' || CASE WHEN length(v_text) > 60 THEN left(v_text, 60) || '...' ELSE v_text END,
          'myChats', me, false);
  outcome := 'replied';
END $$;
COMMENT ON FUNCTION property_review_reply(uuid, text) IS
  'S-B: the rated owner answers a live rating once; the rater is told. Refusals are outcomes and write nothing.';
REVOKE ALL ON FUNCTION property_review_reply(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_reply(uuid, text) TO mokawlon_app;

-- THE BUTTON'S QUESTION, and the door's rule in one place that can see a taken-down rating: may the CALLER rate this deal now? The
-- caller is the person named, the deal is confirmed, and neither the deal nor the pair has a rating, taken down or not. A definer,
-- because row security hides a taken-down rating from its own writer and an invoker would say "yes" and the door "already_rated" (0313).
-- It names no other person and answers only about the caller's own deal, so it cannot be asked about anybody else's.
CREATE FUNCTION property_review_can_write(p_deal uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM property_deals d
     WHERE d.id = p_deal AND d.taker_id = app_account_id() AND d.state = 'confirmed'
       AND NOT EXISTS (SELECT 1 FROM property_reviews r
                        WHERE r.deal_id = d.id OR (r.subject_id = d.owner_id AND r.rater_id = d.taker_id)))
$$;
COMMENT ON FUNCTION property_review_can_write(uuid) IS
  'S-B: whether the CALLER may rate this deal now (the person named, confirmed, nothing rated for the deal or the pair, a taken-down rating included). The button''s question and the door''s rule.';
REVOKE ALL ON FUNCTION property_review_can_write(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_can_write(uuid) TO mokawlon_app;
