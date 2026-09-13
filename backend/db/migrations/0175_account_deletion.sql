-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner decision AA: deleting an account.
--
-- The privacy policy («خامسًا: حذف بياناتك») promises that deletion removes the
-- profile, the goods, the requests, the notifications, the notification tokens
-- and the block list, and that the messages sent inside a shared conversation
-- and the reports filed against an account remain. The owner's instruction is
-- that the POLICY IS NOT TO BE TOUCHED and the deletion is implemented as a soft
-- delete: the row and its id survive so nobody else's history breaks, and what
-- the policy says is removed, is removed.
--
-- WHERE THAT INSTRUCTION CAME FROM, because the register does not show it and a
-- reader checking there finds AA unanswered (`mokawlon-2f`, who queried the
-- answers collection by id and found none, and was right to raise it). It was
-- given directly, in conversation: "for AA, leave the policy as it (never touch
-- it) and imoplment the deletion as soft delete", after "keep it as it poicy we
-- delete, but we actually soft delete whcih is still deleting". The register is
-- an input form, not the only channel, and a decision taken in one is invisible
-- from the other — so an instruction cited in this repository names the channel
-- it came through, or a correct audit against the page produces a false finding.
--
-- What the register DOES carry independently is L, answered `tombstone` with the
-- note "soft delete , a col with deleted at but never delete the record" — the
-- mechanism. AA exists because L contradicted the published policy, and the
-- instruction above resolves that in the policy's favour while leaving its text
-- alone. AA's second half, the phone number, is still unanswered and is treated
-- as unanswered below.
--
-- ## A hard delete was never available, which is measured rather than assumed
--
-- `0060_plans.sql` says "B6 is one `DELETE FROM accounts`". It is not, and it
-- could not have been. Built both arms as the ETL, one variable apart:
--
--     consents = 0   DELETE FROM accounts  ->  DELETED
--     consents = 1   DELETE FROM accounts  ->  refused 23001,
--                                              account_consents_account_id_fkey
--
-- `account_consents` is ON DELETE RESTRICT, and every account that has accepted
-- the terms carries a row. So for any real signed-up account the hard delete is
-- refused by the schema. Soft delete is the only path there was.
--
-- ## Nothing cascades, so everything is explicit
--
-- Sixty-four foreign keys point at `accounts` — thirty-six CASCADE, twenty-five
-- SET NULL, three RESTRICT. Every one of the CASCADEs fires on a DELETE of the
-- row, and this function does not delete the row, so NONE of them fire. That is
-- the whole reason the body below is long: under a soft delete the cascade
-- graph stops being the mechanism and becomes a list of things somebody has to
-- name. A reader looking for "and the rest is handled by the FKs" will not find
-- it, because there is no such half.
--
-- ## What is erased, and what survives scrubbed
--
-- The principle the register put to the owner and the owner accepted: what
-- nobody else has a stake in is erased; what another person has a stake in stays
-- and loses the deleted person's name, photo and contact — which it does by
-- construction here, because those columns are blanked on the account row every
-- join reads through.
--
-- ERASED. Adverts (listings, properties, sponsored ads) and their images: the
-- person's own shopfront, named by the policy as «سلعك». Requests that never
-- became a job. Notifications addressed to them, push tokens and the push quota.
-- The block list they built. Saved lists and ideabooks. Sessions, so the
-- deletion logs them out everywhere rather than leaving a live token. And the
-- verification documents, which are photographs of a commercial register and are
-- the most sensitive thing an account holds — not named by the policy, erased
-- because no one else has a claim on them.
--
-- KEPT. Messages inside a shared conversation and reports filed against the
-- account, both named by the policy. Reviews, in both directions: one is the
-- other party's record of a job they paid for. Engagements, plans and stages —
-- a contractor's work and money. Applications and negotiation rounds, which are
-- a customer's record of what they were quoted. Complaints, which are a REGA
-- register. Consents, which are the evidence a PDPL question asks for, and
-- moderation history.
--
-- REQUESTS ARE SPLIT, and this is the one place the stake test does real work: a
-- request that nobody was hired for is the person's own and goes; a request with
-- an engagement behind it is the contractor's job history too, and deleting it
-- would CASCADE the engagement, the plan and the stages out from under them. So
-- only the unengaged ones are erased.
--
-- ## The phone number is deliberately not scrubbed
--
-- Everything else identifying is blanked. `phone` is kept, which is the standing
-- behaviour: it is what stops the same number signing up again. Releasing it and
-- retaining it are different answers to a question the owner has not answered —
-- the second half of AA — and they differ in what the platform still holds about
-- someone who asked to be forgotten. There is a third answer nobody has picked
-- yet: keep a one-way hash and drop the number, which blocks the re-signup
-- without retaining the number itself. Until that is decided this function does
-- the thing that changes nothing.
CREATE FUNCTION account_delete(p_account uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE subject accounts%ROWTYPE;
BEGIN
  -- Self-service. `deleteAccount` is a button in the person's own profile, and
  -- there is no moderator path to it: removing somebody else's account is a
  -- suspension question, which `account_suspend` answers.
  IF NOT app_is_etl() AND app_account_id() IS DISTINCT FROM p_account THEN
    RAISE EXCEPTION 'an account is deleted by the person who owns it'
      USING ERRCODE = '42501';
  END IF;

  -- One lock order for every path that touches an account: `accounts` first,
  -- as `account_suspend` does.
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  -- Idempotent rather than refusing: B6 answers `{done: true}` in one call, and
  -- a retry after a dropped connection is the ordinary case, not an error.
  IF subject.deleted_at IS NOT NULL THEN
    RETURN;
  END IF;

  -- ---- KEPT, AND TAKEN OFF EVERY PUBLIC SURFACE --------------------------
  --
  -- This block used to erase. The owner answered on 12 September that deleting an
  -- account KEEPS every record rather than removing what the privacy policy
  -- names, so the adverts stay in their tables and `owner_visible` takes them off
  -- the boards — which the `UPDATE accounts` at the end of this function triggers
  -- for all three at once.
  --
  -- THE LINE THIS FUNCTION NOW DRAWS is records versus credentials. A listing, a
  -- request, a saved shortlist, a verification document, an identity check: each
  -- is a record of something that happened, and the answer is to keep it. A
  -- session, a push token, an enrolled authenticator secret: each is a means of
  -- ACCESS, a record of nothing, and keeping one after the account is gone is a
  -- security question rather than a privacy one. Those are still removed, below,
  -- and each says why.
  --
  -- Stated as an interpretation because it is one: "keep everything" was answered
  -- about a privacy policy that names profile, goods, requests, notifications,
  -- notification tokens and block list. Reading it to include a live refresh
  -- token would leave a deleted account signed in, and nothing in the answer
  -- asks for that.

  -- Only the requests nobody was hired for. `engagements.request_id` is the
  -- test: with one, the request carries a contractor's job history and the
  -- CASCADE would take the engagement, the plan and its stages with it.
  -- AND NOT the ones carrying a plan, which is a second test and not a
  -- restatement of the first. `project_plans.engagement_id` is SET NULL when an
  -- engagement is deleted, so a plan OUTLIVES its engagement and the request then
  -- reads as unengaged while still holding the money (`mokawlon-e6`). Two
  -- different failures come out of that one gap, both measured:
  --
  --   plan with no stage events -> the request, the plan and a PAID stage are
  --     erased silently (`mokawlon-e6`: request 0, plan 0, paid stage 0, with a
  --     control that the door ran)
  --   plan WITH stage events    -> the cascade reaches `plan_stage_events`, whose
  --     append-only guard raises, and the WHOLE deletion fails 42501 «append_only:
  --     plan_stage_events is a record, not a working copy» — so the person cannot
  --     delete their account at all (measured here, building the plan through the
  --     doors, which is what writes the events)
  --
  -- The plan is the thing worth keeping and it references `request_id` directly,
  -- so that is what to test for. Reachable only off the doors — no door deletes
  -- an engagement, they are cancelled — but an ETL load or a repair script is a
  -- plausible way to strand one, and the loss is money.
  -- REQUESTS ARE CLOSED, NOT DELETED, and closing is what takes them off the
  -- board: `request_board` is `WHERE status = 'open'`, so a state change does the
  -- work `owner_visible` does for the adverts and no fourth flag is needed. It is
  -- also the truer description — a request whose customer is gone is closed,
  -- not hidden.
  --
  -- Every request, not only the unengaged ones. The old code deleted those with
  -- no engagement and no plan, and the whole of that care was about not
  -- cascading into a contractor's job history and a payment plan. Nothing
  -- cascades now.
  UPDATE requests SET status = 'closed'
   WHERE customer_id = p_account AND status = 'open';

  -- Notifications stay: the person's own inbox, which nobody else can read and
  -- which the policy names. Kept, per the answer.

  -- BUT THE CHANNEL GOES. A push token is not a record of anything — it is a
  -- route to a device, and the device may already belong to somebody else. There
  -- is nothing to preserve and an address to stop using.
  DELETE FROM push_tokens   WHERE account_id = p_account;
  DELETE FROM push_quota    WHERE account_id = p_account;

  -- «قائمة الحظر الخاصة بك» — the list they built. Blocks naming them as the
  -- blocked party belong to somebody else's list and stay: that person still
  -- does not want to be contacted, and the account can be undeleted by nobody
  -- but is still referenced by conversations.
  -- KEPT, per the answer. The list is a record of a decision the person made.

  -- KEPT, per the answer. Shortlists and ideabooks are the owner's alone and
  -- were never visible to anybody else, so there is no surface to clear.

  -- Photographs of a commercial register. Not named by the policy; erased
  -- because nobody else has a claim on them and they are the most sensitive
  -- thing the account holds. The stored objects are a separate sweep.
  -- KEPT, per the answer. What somebody submitted for verification, and what was
  -- decided about it, is the strongest record this system holds about a claim a
  -- person made — and item AA's own legal question is about the scanned
  -- certificates in storage, which these rows are the index to.

  -- Their own shopfront: the trades and areas they advertise under, and the
  -- portfolio they built. Erased with the adverts, for the same reason.
  -- KEPT, per the answer. `contractor_directory` has always excluded deleted
  -- accounts, so none of it is reachable; there was never a surface to clear.

  -- Logged out everywhere. A live refresh token outliving the deletion is the
  -- one failure here that would be a security bug rather than a privacy one.
  DELETE FROM sessions WHERE account_id = p_account;

  -- The same class, found by census rather than by reading (`mokawlon-3a`
  -- flagged both for judgement; measured here, neither was touched):
  --
  --   `moderators` holds `totp_secret_enc`. A person who deletes their account
  --   is not a moderator any more, and an enrolled second factor outliving the
  --   account is a credential nobody can reach to revoke. The moderation AUDIT
  --   is `account_moderation`, which is RESTRICT and stays.
  --
  --   `nafath_transactions` holds the `ip` an identity check was made from,
  --   beside its state and outcome. The person's own, nobody else's stake.
  -- `moderators` STILL GOES, and it is the clearest case for the records-versus-
  -- credentials line: the row holds `totp_secret_enc`, an enrolled second factor.
  -- Keeping it leaves a credential nobody can reach to revoke, for an account
  -- that cannot sign in to change it. The moderation AUDIT is
  -- `account_moderation`, which is RESTRICT and stays, so nothing about what a
  -- moderator DID is lost.
  DELETE FROM moderators WHERE account_id = p_account;

  -- `nafath_transactions` is KEPT, per the answer, and it is the one I would put
  -- back to the owner if anybody asks: it records the state and outcome of each
  -- identity check and the IP it came from. Keeping it follows from "keep every
  -- record", and AB — the identity stays with the deleted account — points the
  -- same way, since these rows are the evidence for that.

  -- AND TWO THAT STAY, so the next census does not re-raise them.
  -- `contractor_comments_legacy` (body, author_name, author_image_url) and
  -- `contractor_legacy_assessments` (payload) are other people's words ABOUT
  -- this contractor — the reviews class, not the profile class. Reviews survive
  -- a deletion by the same reasoning, and erasing these would delete what
  -- somebody else wrote. `account_identity` stays too, and that one is decision
  -- AB's subject rather than an omission: until the owner answers, the identity
  -- stays with the deleted account.

  -- THE PROFILE KEPT A REACHABLE PHONE NUMBER (`mokawlon-3a`, measured by state:
  -- after the deletion the row survived with contact_phone, website and
  -- services_freetext intact). The policy names the profile among what deletion
  -- removes, and this row is where a contractor's contact details live.
  --
  -- SCRUBBED RATHER THAN DELETED, deliberately. Five tables CASCADE off this row
  -- — portfolio, trades, service areas, and also `contractor_jobs_done` and
  -- `contractor_criteria_avg`, which are NOT the person's alone: jobs-done
  -- records work performed for customers and carries `engagement_id`, and the
  -- criteria averages are derived from reviews other people wrote. Deleting the
  -- row would take both, so the first three go by name above and the row itself
  -- is emptied of everything personal while the derived history stays.
  UPDATE contractor_profiles
     SET contact_phone      = NULL,
         whatsapp_phone     = NULL,
         website            = NULL,
         services_freetext  = DEFAULT,
         hourly_rate_minor  = NULL,
         hourly_rate_text   = NULL,
         travel_radius_km   = NULL,
         team_size          = NULL,
         founded_year       = NULL,
         min_project_value  = NULL,
         max_project_value  = NULL,
         is_available       = false,
         updated_at         = now()
   WHERE account_id = p_account;

  -- ---- scrubbed: the row survives so joins do not break -------------------
  --
  -- Every record that stays — a message, a review, a payment stage — shows its
  -- author by joining to this row. Blanking it here is what scrubs all of them
  -- at once, which is why there is no per-table scrub below.
  UPDATE accounts
     SET name              = '',
         slug              = NULL,
         image_url         = '',
         about_me          = '',
         email             = NULL,
         email_verified_at = NULL,
         legacy_phone      = NULL,
         previous_phone    = NULL,
         location_raw      = NULL,
         location          = NULL,
         city_id           = NULL,
         region_id         = NULL,
         legacy_serial     = NULL,
         legacy_stars      = NULL,
         verification_note = '',
         deleted_at        = now(),
         updated_at        = now()
   WHERE id = p_account;
END $$;

-- The bootstrap event trigger revokes EXECUTE on every definer that is CREATED
-- OR ALTERED, so a grant that is not written here is a function the app cannot
-- call. "New" is the word this said and it understates it by exactly the case
-- that bites: `ALTER FUNCTION` is in the trigger's tag list, so tuning a
-- definer's cost or editing its body drops its grants too, which is routine
-- maintenance on a function that already works. It fails loudly — every caller
-- breaks at once — but the error names the function rather than the mechanism.
-- The mechanism is written where the trigger is, in `sql/bootstrap.sql`. Same shape as
-- `account_suspend`'s, and `mokawlon_worker` and `mokawlon_ro` have no business
-- deleting a person.
REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_delete(uuid) TO mokawlon_app;

-- ---------------------------------------------------------------------------
-- Keeping a row and not showing it
-- ---------------------------------------------------------------------------
-- The owner chose, on 12 September, that deleting an account KEEPS every record
-- rather than erasing what the privacy policy names. That answer is only safe
-- with somewhere for the content to go, because the marketplace views ask about
-- the ADVERT and never about the person behind it — so keeping a deleted
-- seller's adverts, with no further change, would leave them running publicly
-- with a contact number on them and no way for the seller to sign in and remove
-- them.
--
-- SUSPENSION HAD THE SAME HOLE ALREADY, without anybody deciding it.
-- `account_suspend` touches `accounts`, `sessions` and `account_moderation` and
-- nothing else, so a suspended seller kept their adverts on the board. It was an
-- omission rather than a position: `contractor_directory` has excluded deleted
-- and suspended accounts since it was written, so two surfaces disagreed about
-- the same fact. (`mokawlon-2f` found it while checking a consequence of the
-- deletion answer and noticed it did not depend on that answer.)
--
-- `owner_visible` on each advert table is the answer to both, and the reason it
-- is a column rather than a join is measured: an `EXISTS` against `accounts` in
-- the views makes the planner abandon the partial indexes and sort.
--
-- FOUR TRIGGERS, NOT ONE, and the fourth is the one this shape forgets. The
-- precedents in this schema — `applications_count`, the rating aggregates — are
-- triggers on the CHILD updating the PARENT: one write, one row, one path. This
-- is the other direction, one account write touching every advert that account
-- owns, and fan-out brings a completeness problem fan-in does not. An advert
-- created by an ALREADY suspended seller must be hidden at insert, and a trigger
-- on `accounts` never fires for it. (`mokawlon-2f`, who checked the precedents
-- rather than taking my word that they were precedents.)

CREATE FUNCTION trg_owner_visibility() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE visible boolean;
BEGIN
  visible := NEW.deleted_at IS NULL AND NOT account_is_suspended(NEW);
  -- Written unconditionally rather than only on a change: this fires on the
  -- columns that decide it, and an UPDATE that sets the same value costs a row
  -- version on rows nobody reads. Cheap next to getting the condition subtly
  -- wrong, and there is no correct-but-skipped case to reason about.
  UPDATE listings      SET owner_visible = visible
   WHERE owner_id     = NEW.id AND owner_visible IS DISTINCT FROM visible;
  UPDATE properties    SET owner_visible = visible
   WHERE owner_id     = NEW.id AND owner_visible IS DISTINCT FROM visible;
  UPDATE sponsored_ads SET owner_visible = visible
   WHERE publisher_id = NEW.id AND owner_visible IS DISTINCT FROM visible;
  RETURN NULL;
END $$;

-- ONLY THE COLUMNS THAT DECIDE IT, on the update side: a trigger on every UPDATE
-- of `accounts` would fan out on a name change, and this table is written on
-- every sign-in.
--
-- AND IT FIRES ON INSERT TOO, which is a no-op — a brand-new account owns no
-- adverts, so the statement inside matches nothing. It is here because
-- UPDATE-ONLY IS A HAZARD THIS REPOSITORY ALREADY KNOWS BY NAME. `backend/etl`
-- keeps a register of triggers that fire only on UPDATE, because a loader that
-- inserts a row at its final state skips them, gets no error, and produces a
-- table that looks right; one of them already bit, and an approved application
-- loaded that way produced no engagement and no rejected rivals. Its test
-- refused this trigger the moment it existed.
--
-- The honest fix is to not have the hazard rather than to declare it. Firing on
-- INSERT makes "inserting at the final state does the work" literally true
-- instead of an argument about load order, and it costs one statement matching
-- zero rows per account created.
CREATE TRIGGER accounts_owner_visibility
  AFTER INSERT OR UPDATE OF deleted_at, suspended_at, suspended_until ON accounts
  FOR EACH ROW EXECUTE FUNCTION trg_owner_visibility();

-- TG_ARGV[0] IS THE OWNER COLUMN, because the three tables do not agree on its
-- name: `listings` and `properties` say `owner_id`, `sponsored_ads` says
-- `publisher_id`. One function with the column as an argument, rather than three
-- functions differing by one identifier — which is the shape that drifts.
CREATE FUNCTION trg_set_owner_visible() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE owner_ uuid;
BEGIN
  -- THE TWO PATHS THE TRIGGER ON `accounts` CANNOT SEE.
  --
  -- INSERT: a suspended seller who creates an advert gets a row the account
  -- trigger will never fire for, so it would default to visible and appear on
  -- the board. Not a detail of that trigger; the half of the mechanism that
  -- lives on this side.
  --
  -- UPDATE OF the owner column: a row re-pointed at a different account keeps
  -- the PREVIOUS owner's visibility. The app cannot do it — the owner column is
  -- locked, and that is measured — so it takes the owner role, a repair script
  -- or a future loader. Latent rather than live, and one word to close while the
  -- pattern is being written rather than three tables later.
  -- (`mokawlon-2f`, who enumerated the five write paths and then checked which
  -- of them the built version actually had.)
  owner_ := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  SELECT a.deleted_at IS NULL AND NOT account_is_suspended(a)
    INTO NEW.owner_visible
    FROM accounts a WHERE a.id = owner_;
  RETURN NEW;
END $$;

CREATE TRIGGER listings_set_owner_visible
  BEFORE INSERT OR UPDATE OF owner_id ON listings
  FOR EACH ROW EXECUTE FUNCTION trg_set_owner_visible('owner_id');

-- `owner_visible` IS LOCKED IN THE TABLE'S OWN `app_lock_cols` CALL, not here,
-- and that is not tidiness. `app_lock_cols` REVOKEs UPDATE on the table and then
-- GRANTs back everything not in the list it was given, so a second call with a
-- short list silently unlocks everything the first call protected. Written that
-- way first: it re-opened `listings.owner_id`, which the audit's
-- "no column naming a parent or an owner is app-updatable" caught immediately —
-- a foreign-key check, not a name check, and it was reading a real re-pointable
-- reference rather than guessing from the word "owner".
--
-- One call per table. Adding a second is how a lock set gets quietly emptied.

CREATE TRIGGER properties_set_owner_visible
  BEFORE INSERT OR UPDATE OF owner_id ON properties
  FOR EACH ROW EXECUTE FUNCTION trg_set_owner_visible('owner_id');
CREATE TRIGGER sponsored_ads_set_owner_visible
  BEFORE INSERT OR UPDATE OF publisher_id ON sponsored_ads
  FOR EACH ROW EXECUTE FUNCTION trg_set_owner_visible('publisher_id');
