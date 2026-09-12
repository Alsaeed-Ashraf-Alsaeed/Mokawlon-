-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The three things a person keeps to themselves: who they will not hear from,
-- what they are considering, and what they are planning.
--
-- `firestore.rules:22` on all three at once: "shortlists and ideabooks are the
-- owner's alone. Every *write* must come from the owner." A shortlist "says who
-- somebody is considering hiring"; a book "is a record of what somebody is
-- planning for their own home; the photos in it are public, the selection is
-- not."
--
-- ## One snapshot in this schema is kept on purpose
--
-- Every other denormalised copy here has been dropped for a join —
-- `publisherName`, `ownerImageUrl`, `participantNames`. `ideabook_items` keeps
-- one, and `idea_model.dart:53` is explicit that it is the feature rather than
-- an optimisation: the portfolio entry "stays the single source of truth, so a
-- contractor editing or deleting a project does not leave a stale copy
-- somewhere else — **except inside a saved IdeaItem, which is deliberate**".
--
-- A customer's mood board must survive the contractor taking the photo down. So
-- the item carries the projection, and the foreign key to the live row beside
-- it is `ON DELETE SET NULL`: the link while there is one, the copy always.
--
-- ## What is guarded here, and what waits for `0190_rls`
--
-- The shortlists and the books are exactly what row-level security is for —
-- "every row belongs to one account, and the owner is the only reader" — so
-- they are left to it rather than guarded twice, which is the two-implementations
-- problem this repo already distrusts. Until `0190` lands, any signed-in caller
-- can write a row naming somebody else as its owner. That is a real gap and it
-- is the one this schema has been open about carrying.
--
-- **`blocks` is the exception, and it is guarded here.** It is not a
-- preference, it is a safety control: `DELETE FROM blocks WHERE blocker_id =
-- <somebody else>` silently un-blocks whoever they had blocked, and
-- `conversation_open` then lets that person start a thread again — the block
-- was the only thing refusing them. Inserting one on somebody's behalf is the
-- mirror: it cuts them off from a contractor they are working with, invisibly,
-- because the thread simply stops appearing. `firestore.rules:1638` is closed
-- to everyone but the owner today, and a port that is *weaker* than the rule it
-- replaces is the one outcome this whole migration exists to avoid.
--
-- Column origins: [doc] a field of the Firestore document · [derived] computed
-- from one · [new] no source.

-- Up Migration

-- ---------------------------------------------------------------------------
-- blocks  (`users/{phone}/blocked/{blockedPhone}`)
-- ---------------------------------------------------------------------------
-- "Unblocking is a first-class action, so delete stays open" — which is the one
-- place in this schema where a DELETE is the point rather than a risk.
CREATE TABLE blocks (
  blocker_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
-- "Has this person blocked me?" is asked from the other side — by the push
-- fan-out, which suppresses a notification the sender is never told about — so
-- both directions are indexed.
-- A NAMED OPEN ASYMMETRY, recorded rather than resolved (`mokawlon-3a`).
-- `mokawlon_app` holds DELETE on `blocks` and NOT INSERT, and no definer inserts
-- one either — so nothing the app can reach CREATES a block, while it can remove
-- one. The DELETE grant is deliberate and tested: this file's own suite asserts
-- it and cross-pins it to «unblocking is a first-class action» in the live
-- rules.
--
-- It is not the hole it first looks like: `messages` and `conversations` are
-- insert=false for the app too, with no send door, so the write surface is
-- simply unbuilt pending the API — 3a checked the neighbours before reporting,
-- which is what reframes it. What survives that reframing is the real point:
-- `blocks` is the ONLY one of the three carrying a DELETE grant, so the
-- asymmetry should be affirmed by whoever builds the write side rather than
-- inherited by silence.
--
-- Which door creates a block belongs with the API phase and route M2, not with a
-- decision about messaging, so no INSERT is granted here on that evidence.
CREATE INDEX blocks_by_blocked ON blocks (blocked_id, blocker_id);

-- A block is set and lifted by the person it protects, and by nobody else.
-- Same shape as `trg_messages_insert` in `0140`, and for the same reason: this
-- one cannot wait for RLS.
CREATE FUNCTION trg_blocks_own() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;
  IF coalesce(NEW.blocker_id, OLD.blocker_id) IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a block belongs to the person who set it' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER blocks_own BEFORE INSERT OR UPDATE OR DELETE ON blocks
  FOR EACH ROW EXECUTE FUNCTION trg_blocks_own();

-- Either direction — and this is the *symmetric* question, which is right for
-- exactly one job: hiding a thread from a list. A conversation with somebody you
-- blocked is as unwanted as one with somebody who blocked you.
--
-- It is the wrong question everywhere else. `hasBlocked(recipient, sender)` asks
-- one direction, and so does refusing to open a thread: see `conversation_open`
-- below, and `push_allowed` in `0160`. Collapsing the direction turns a silent
-- block into an announced one.
-- SECURITY DEFINER, because this READ EXISTS TO FIND A REASON TO REFUSE.
--
-- The direction of the predicate decides whether RLS filtering is safe.
-- `conversation_has`, `can_review`, `engagement_between` and `plan_role_of` all
-- PERMIT on finding a row, so a caller seeing fewer rows is permitted less —
-- they fail closed, and are fine as invokers. This one returns TRUE to refuse,
-- so a caller seeing no rows gets `false` and is let through.
--
-- And it cannot see the row that matters. `blocks_own` is
-- `USING (blocker_id = app_account_id())`, so a block is visible only to the
-- person who made it — while the question this answers is always about somebody
-- ELSE's block. The worker sees none at all, its `app_account_id()` being NULL
-- by design.
--
-- Nothing is exposed today: it has no callers, and the two paths that enforce a
-- block — `conversation_open` and `push_allowed` — are both definers that do
-- their own check. It is a trap for the next author. The list filter is the
-- consumer that has not been written and is exactly what would reach for this
-- name. (`mokawlon-40`, who classified the whole family by predicate direction.)
CREATE FUNCTION blocked_between(p_a uuid, p_b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- AND IT AUTHORISES ITS CALLER, which the grants suite required the moment it
  -- became a definer — correctly, because a definer anybody may call with two
  -- arbitrary ids is a probe: ask it about every pair and read back the whole
  -- block graph, which is a list of who has fallen out with whom.
  --
  -- The caller must be one of the two. That is not a restriction on the real
  -- use: the question a list filter asks is "is there a block between me and
  -- this person", and the answer for a pair the caller is not in is nobody's
  -- business. `app_is_system()` is the worker, which enforces blocks on push and
  -- whose `app_account_id()` is NULL by design.
  -- THE PERMIT BRANCH IS THE `WHEN`, AND REFUSAL IS THE `ELSE`. It was written
  -- the other way round — `WHEN NOT (app_is_system() OR app_account_id() IN
  -- (...)) THEN false` — and that guard could not fire for the caller who had
  -- proved least: with no session `app_account_id()` is NULL, `NULL IN (...)`
  -- is NULL, `false OR NULL` is NULL, `NOT NULL` is NULL, and `CASE WHEN NULL`
  -- is not `WHEN true`, so it fell to the ELSE and answered. Measured: a
  -- signed-out caller reads zero rows from `blocks` and gets the whole graph
  -- back through this function, direction intact. (`mokawlon-90`.)
  --
  -- Written this way the safe answer is the default of the construct rather
  -- than something a reader has to notice is needed — the same argument as the
  -- event trigger in `bootstrap.sql` over a rule each migration must remember.
  -- `coalesce(..., false)` would also work and is the version you have to know
  -- to add.
  SELECT CASE
    WHEN app_is_system() OR app_account_id() IN (p_a, p_b)
      THEN EXISTS (SELECT 1 FROM blocks
                    WHERE (blocker_id = p_a AND blocked_id = p_b)
                       OR (blocker_id = p_b AND blocked_id = p_a))
    ELSE false
  END
$$;
-- Named, because a definer is not born reachable by the application: the list filter, which is the consumer this was written for. Safe to hand
-- the app only because it refuses a caller who is not one of the two — see
-- the CASE above, and the reason it is written that way round.
REVOKE ALL ON FUNCTION blocked_between(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION blocked_between(uuid, uuid) TO mokawlon_app;

-- Is there a block between the two people in THIS conversation? A definer,
-- because the guard that asks is not one.
--
-- `trg_messages_insert` is a plain trigger and so runs as the INVOKING role. A
-- guard that reads an RLS table itself gets back what the CALLER may see, and if
-- that is nothing the condition is false and the refusal never fires — for
-- exactly the caller it exists to constrain. The first version of decision P did
-- read `conversations` inline and schema-audit refused it on that rule, which is
-- the rule working: the audit keeps an EMPTY exemption map on purpose, because
-- an exemption keyed on a name once manufactured the hole it documented.
--
-- AND IT AUTHORISES ITS CALLER, for the reason `blocked_between` does: a definer
-- taking an arbitrary conversation id would answer "is this pair blocked" about
-- any thread, which is the block graph again by another route. The permit is the
-- `WHEN` and refusal is the `ELSE`, so the safe answer is the construct's default
-- rather than something a reader has to notice is needed — and so a NULL
-- `app_account_id()` cannot fall through to an answer.
--
-- The ELSE is `false`, which for a probe means "you are told nothing" and for a
-- guard would mean "do not refuse". That asymmetry is safe HERE only because the
-- trigger checks party membership before it asks, so an unauthorised caller
-- never reaches this.
--
-- THE OBLIGATION ON A CALLER, NAMED, because the safety is NON-LOCAL and the
-- next author will not re-derive it (`mokawlon-e6`). Today the only caller is
-- `trg_messages_insert`, which runs three guards in sequence BEFORE asking:
-- sender_id = app_account_id(), then conversation_has(sender_id), then this. By
-- then the caller is provably a party, the WHEN is provably true, and the ELSE
-- is unreachable at that site. Any NEW caller must establish party membership
-- first, or it will read the ELSE's `false` as "not blocked, so allow" and
-- inherit a hole this function cannot see. A direct probe by a non-party still
-- gets the safe answer; it is a GUARD skipping the precheck that would be wrong.
--
-- AND THE CALLER CHECK IS AN EQUIVALENT MUTANT — measured, and recorded rather
-- than left as a bare SURVIVED. Widening this `WHEN` to `true` changes no
-- observable answer, because `blocked_between` below authorises the caller
-- ITSELF: a non-party is refused by the callee whether or not this check runs,
-- and a party passes both. The proof is that helper's own oracle test, which is
-- green — not a new probe.
--
-- Kept anyway, for the reason the same situation was kept in 0165: a function
-- should not lean on its callee's guard for its own invariant. If
-- `blocked_between` ever stops authorising, or a caller reaches this by another
-- route, the check here is what still holds. It is defence in depth that cannot
-- be killed, which is a decision — and an undocumented equivalent mutant is a
-- hole nobody looked at.
CREATE FUNCTION conversation_blocked(p_conversation uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN app_is_system()
      OR EXISTS (SELECT 1 FROM conversations c
                  WHERE c.id = p_conversation
                    AND app_account_id() IN (c.party_low, c.party_high))
      THEN EXISTS (SELECT 1 FROM conversations c
                    WHERE c.id = p_conversation
                      AND blocked_between(c.party_low, c.party_high))
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION conversation_blocked(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION conversation_blocked(uuid) TO mokawlon_app;

-- ## Where a block is enforced — and the policy that used to say otherwise
--
-- SUPERSEDED BY DECISION P (owner, 11 Sep 2026: "refused openly"). The reasoning
-- below was right for the product it described and is kept as a gravestone, not
-- as guidance: two tests are still named after it, and a reader who meets only
-- the inverted tests with no history will read them as a bug and fix them back.
--
--   THE OLD POLICY. "Opening a conversation is refused; sending into one that
--   already exists is not. That asymmetry is the product's, not an omission —
--   `functions/index.js:2388`: 'The message is still written — the thread is a
--   shared record and the sender is not told they have been blocked — but it
--   does not light up the recipient's phone.' Refusing the send would tell the
--   sender they had been blocked, which is exactly what a silent block exists to
--   avoid. So the send path stays open, the push is suppressed where the push is
--   built (0160), and the list hides the thread."
--
-- WHAT CHANGED, AND WHY THE ARGUMENT NO LONGER HOLDS. The owner was offered
-- silence against open refusal and chose refusal, accepting in the question
-- itself that it reveals the block. Once every send is refused, concealment at
-- the opening door buys nothing: the blocked person opens the thread, types,
-- sends, and learns at the first message anyway (`mokawlon-2f`). So the silence
-- is not preserved by keeping `conversation_open` quiet — it is only postponed
-- by one step, at the cost of an empty conversation row and a worse moment to
-- find out. Refusing at open moves the same disclosure earlier and makes both
-- doors agree; it does not widen what the owner accepted.
--
-- WHAT DID NOT CHANGE. The push is still suppressed in 0160 and the list still
-- hides the thread — those were never the disclosure, and they still matter for
-- the history a blocked thread leaves behind. And a block still LAPSES cleanly:
-- unblocking restores both directions, which is asserted, because a refusal that
-- latches is the same failure as a lapsed suspension that hides an account for
-- good.
CREATE OR REPLACE FUNCTION conversation_open(p_other uuid, p_summary text DEFAULT '',
                                             p_request uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); lo uuid; hi uuid; found uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  IF p_other IS NULL OR p_other = me THEN
    RAISE EXCEPTION 'a conversation has two people in it' USING ERRCODE = '23514';
  END IF;
  lo := least(me, p_other); hi := greatest(me, p_other);

  SELECT id INTO found FROM conversations WHERE party_low = lo AND party_high = hi;
  IF found IS NOT NULL THEN RETURN found; END IF;

  -- BOTH DIRECTIONS, since decision P. This was one-directional on the reasoning
  -- that refusing the blocked party announces the block — see the gravestone
  -- above for why that no longer holds once the send is refused.
  --
  -- AND THE GUARD IS ON CREATION ONLY. It sits after the early return, so a pair
  -- with a thread ALREADY OPEN gets that thread's id back rather than a refusal;
  -- what stops them is the send, one step later. That is deliberate — returning
  -- an id creates nothing and discloses nothing the send refusal will not — but
  -- "both doors refuse" is not true of an existing pair, and a reader checking
  -- that claim against one would find otherwise (`mokawlon-2f`, who measured
  -- both paths and separated them).
  --
  -- The symmetric helper rather than a second hand-rolled copy of the predicate:
  -- it is the audited one, it authorises its caller, and `me` is always one of
  -- the two here so that check passes.
  IF blocked_between(me, p_other) THEN
    RAISE EXCEPTION 'blocked' USING ERRCODE = '42501';
  END IF;

  INSERT INTO conversations (party_low, party_high, project_summary, request_id)
  VALUES (lo, hi, left(coalesce(p_summary, ''), 200), p_request)
  ON CONFLICT (party_low, party_high) DO UPDATE SET party_low = EXCLUDED.party_low
  RETURNING id INTO found;
  RETURN found;
END $$;

-- Named, because a definer is not born reachable by the application — see the
-- event trigger in `bootstrap.sql`. J2: opening a thread is a thing a signed-in
-- person does, and this is the only way to do it, since the app holds no INSERT
-- on `conversations` at all.
--
-- HERE rather than beside the original definition in 0140, because the replace
-- above re-fires the event trigger and would take the grant back. The last
-- definition of a function is the one its grants have to follow.
REVOKE ALL ON FUNCTION conversation_open(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION conversation_open(uuid, text, uuid) TO mokawlon_app;

-- The list, with the threads a block has taken out of it. `chat.ts` filters
-- these in the handler today; here the filter is the query.
CREATE VIEW chat_threads_open WITH (security_invoker = true) AS
  SELECT t.* FROM chat_threads t
   WHERE NOT blocked_between(t.party_low, t.party_high);

-- ---------------------------------------------------------------------------
-- The four shortlists
-- ---------------------------------------------------------------------------
-- `saved`, `savedGoods`, `savedRequests`, `savedProperties` — four
-- subcollections that "carry nothing but a timestamp" because the document id
-- was the whole content. Four tables rather than one polymorphic one, because
-- the id being a real foreign key is what makes a shortlist entry disappear
-- when the thing it points at does. In Firestore it did not: the entry stayed,
-- and the client discovered the absence on read.
CREATE TABLE saved_contractors (
  account_id    uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  contractor_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  at            timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, contractor_id),
  CHECK (account_id <> contractor_id)
);
CREATE TABLE saved_listings (
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings ON DELETE CASCADE,
  at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, listing_id)
);
CREATE TABLE saved_requests (
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES requests ON DELETE CASCADE,
  at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, request_id)
);
CREATE TABLE saved_properties (
  account_id  uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties ON DELETE CASCADE,
  at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, property_id)
);
-- A shortlist entry is saved or unsaved; there is nothing in one to edit. So
-- UPDATE is revoked outright rather than locked column by column — otherwise an
-- entry could be re-pointed, which is somebody else's shortlist wearing yours.
REVOKE UPDATE ON saved_contractors, saved_listings, saved_requests, saved_properties
  FROM mokawlon_app;

-- The child side of every one, so deleting a listing does not scan four tables.
CREATE INDEX saved_contractors_target ON saved_contractors (contractor_id);
CREATE INDEX saved_listings_target    ON saved_listings (listing_id);
CREATE INDEX saved_requests_target    ON saved_requests (request_id);
CREATE INDEX saved_properties_target  ON saved_properties (property_id);

-- `GET /me/saved/:kind` asks one of the four; the app's cold start asks for all
-- of them at once, and this is that question. `saved_kind` is the enum the
-- clients already switch on.
-- Neither of the two views below is insertable — no INSTEAD OF trigger, and
-- Postgres cannot infer one across a UNION or an outer join — so the INSERT and
-- UPDATE the default privileges hand out are privilege that cannot be
-- exercised. Dead grants read as writable to anyone auditing, including this
-- schema's own test, so they are taken away.
CREATE VIEW saved_all WITH (security_invoker = true) AS
  SELECT account_id, 'contractor'::saved_kind AS kind, contractor_id AS target_id, at
    FROM saved_contractors
  UNION ALL
  SELECT account_id, 'listing', listing_id, at FROM saved_listings
  UNION ALL
  SELECT account_id, 'request', request_id, at FROM saved_requests
  UNION ALL
  SELECT account_id, 'property', property_id, at FROM saved_properties;

-- ---------------------------------------------------------------------------
-- دفاتر الأفكار
-- ---------------------------------------------------------------------------
CREATE TABLE ideabooks (
  id         uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  -- [doc] title, 60 (kMaxIdeabookTitleLength)
  title      text NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  -- [doc] createdAt / updatedAt
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  legacy_key text CHECK (legacy_key IS NULL OR length(legacy_key) <= 120),
  UNIQUE (account_id, legacy_key)
);
CREATE INDEX ideabooks_of ON ideabooks (account_id, updated_at DESC, id);

-- [doc] items — capped at 60 in the document because the photos are stored
-- *inside* the book, "so opening a book costs exactly one read no matter how
-- full it is" and a full book is ~30 KB against Firestore's 1 MB ceiling.
--
-- Neither of those reasons survives the move: rows have no document ceiling and
-- a book is one query either way. The cap is kept anyway, because it is also
-- what `IdeabooksStore` enforces on save and what the rules validate — three
-- places agreeing on 60, and a fourth disagreeing would be the drift this
-- schema keeps closing.
CREATE TABLE ideabook_items (
  book_id     uuid NOT NULL REFERENCES ideabooks ON DELETE CASCADE,
  ordinal     smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 60),

  -- The projection, kept on purpose. See the header.
  image_url   text NOT NULL CHECK (length(image_url) BETWEEN 1 AND 800),
  title       text NOT NULL DEFAULT '' CHECK (length(title) <= 120),
  photo_note  text NOT NULL DEFAULT '' CHECK (length(photo_note) <= 2000),
  contractor_name     text NOT NULL DEFAULT '' CHECK (length(contractor_name) <= 120),
  contractor_image_url text NOT NULL DEFAULT '' CHECK (length(contractor_image_url) <= 800),
  contractor_location text NOT NULL DEFAULT '' CHECK (length(contractor_location) <= 60),
  contractor_verified boolean NOT NULL DEFAULT false,
  trades      text[] NOT NULL DEFAULT '{}' CHECK (cardinality(trades) <= 20),
  legacy_date_text text CHECK (legacy_date_text IS NULL OR length(legacy_date_text) <= 60),

  -- The live rows, when they still exist. `SET NULL` rather than `CASCADE`:
  -- a contractor deleting the photo must not delete it out of the books people
  -- saved it into — that is the whole reason the copy is here.
  contractor_id uuid REFERENCES accounts ON DELETE SET NULL,
  portfolio_id  uuid REFERENCES contractor_portfolio ON DELETE SET NULL,

  -- [doc] note — "the customer's own note: «مثل هذا لكن رخام أفتح»", 200.
  note        text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  -- [doc] savedAt
  saved_at    timestamptz NOT NULL DEFAULT now(),
  legacy_saved_text text CHECK (legacy_saved_text IS NULL OR length(legacy_saved_text) <= 60),

  PRIMARY KEY (book_id, ordinal),
  -- `IdeaPhoto.id` is keyed on the stored object, because "the object name IS
  -- the photo's identity" and two projects published in the same millisecond —
  -- "which a double-tap can produce" — do not collide. Saving the same photo
  -- into the same book twice is the same save.
  UNIQUE (book_id, image_url)
);
CREATE INDEX ideabook_items_contractor ON ideabook_items (contractor_id)
  WHERE contractor_id IS NOT NULL;
CREATE INDEX ideabook_items_portfolio ON ideabook_items (portfolio_id)
  WHERE portfolio_id IS NOT NULL;

-- kMaxIdeabooks — "not a licensing limit; it bounds the cold-launch read in
-- `IdeabooksStore.syncFromServer`, which pulls every book at once."
-- SECURITY DEFINER because it READS A TABLE TO DECIDE A REFUSAL.
--
-- A plain trigger function runs as the invoking role, so a guard that consults
-- a row the caller cannot see gets nothing back, its condition evaluates NULL,
-- and the refusal never fires — for precisely the caller it exists to
-- constrain. That is backwards: visibility is a property of the party being
-- checked.
--
-- Found as a class after `trg_slug_not_reserved` failed exactly this way
-- against `legacy_slugs`, and it was invisible to every test because the suite
-- connects as the owner and a table owner is not subject to its own RLS.
-- `schema-audit` now refuses a non-definer trigger function that names an
-- RLS-enabled table unless it is named with a reason. (`mokawlon-90`.)
CREATE FUNCTION trg_ideabooks_cap() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF (SELECT count(*) FROM ideabooks WHERE account_id = NEW.account_id) >= 20 THEN
    RAISE EXCEPTION 'twenty books is the shelf' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ideabooks_cap BEFORE INSERT ON ideabooks
  FOR EACH ROW EXECUTE FUNCTION trg_ideabooks_cap();

CREATE TRIGGER ideabooks_touch BEFORE UPDATE ON ideabooks
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- An item changing is the book changing: the cover is the newest item, and the
-- list is ordered by when the book last moved.
CREATE FUNCTION trg_ideabook_items_touch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Not during the ETL. The book's `updated_at` came from the source document,
  -- and touching it here replaces a real history with the migration's clock.
  -- `touch_updated_at` carries the same bypass for the same reason, and did
  -- not until this trigger revealed why it needed one: a loader INSERTs, so a
  -- BEFORE UPDATE touch looks harmless right up until a child updates its
  -- parent. Found by the ideabooks fidelity verifier on its first run.
  IF app_is_etl() THEN RETURN NULL; END IF;
  UPDATE ideabooks SET updated_at = now()
   WHERE id = coalesce(NEW.book_id, OLD.book_id);
  RETURN NULL;
END $$;
CREATE TRIGGER ideabook_items_touch AFTER INSERT OR UPDATE OR DELETE ON ideabook_items
  FOR EACH ROW EXECUTE FUNCTION trg_ideabook_items_touch();

SELECT app_lock_cols('ideabooks', ARRAY['id', 'account_id', 'created_at', 'legacy_key'],
                     ARRAY['id', 'account_id']::text[]);
-- The two live links are the projection's, not the saver's: re-pointing a
-- saved photo at a different contractor would put somebody else's name under a
-- picture they did not take.
SELECT app_lock_cols('ideabook_items',
  ARRAY['book_id', 'saved_at', 'legacy_saved_text', 'contractor_id', 'portfolio_id'],
  ARRAY['book_id', 'contractor_id', 'portfolio_id']::text[]);
SELECT app_lock_cols('blocks', ARRAY['blocker_id', 'blocked_id', 'at'],
                     ARRAY['blocker_id', 'blocked_id']::text[]);
-- What somebody is considering, and what they will not hear from, are theirs.
-- Analytics gets that the row exists and whose it is, and nothing about the
-- board a person is building for their own home.
SELECT app_hide_cols('ideabooks', 'mokawlon_ro'::regrole, ARRAY['title']);
SELECT app_hide_cols('ideabook_items', 'mokawlon_ro'::regrole,
                     ARRAY['note', 'photo_note', 'title', 'contractor_name',
                           'contractor_location']);

-- The book, with the live rows joined where they survive. `still_published`
-- is the honest version of a saved photo: the copy is always there, and this
-- says whether the original still is.
CREATE VIEW ideabook_contents WITH (security_invoker = true) AS
  SELECT b.id AS book_id, b.account_id, b.title AS book_title, b.updated_at,
         i.ordinal, i.image_url, i.title, i.note, i.photo_note, i.saved_at,
         i.contractor_id, i.contractor_name, i.contractor_verified,
         i.trades, i.portfolio_id,
         (p.id IS NOT NULL AND NOT p.is_hidden) AS still_published
    FROM ideabooks b
    LEFT JOIN ideabook_items i ON i.book_id = b.id
    LEFT JOIN contractor_portfolio p ON p.id = i.portfolio_id;

-- ---------------------------------------------------------------------------
-- Where every field lands
-- ---------------------------------------------------------------------------
--   blocked/{blockedPhone}   -> blocks (blocker_id, blocked_id)
--   saved/{contractorPhone}  -> saved_contractors
--   savedGoods/{ownerPhone|date}     -> saved_listings, by the row it names
--   savedRequests/{customerPhone|date} -> saved_requests, likewise
--   savedProperties/{propertyId}     -> saved_properties
--   ideabooks/{id}: title, createdAt, updatedAt -> the columns of that name
--   ideabooks.items[]        -> ideabook_items, one row each, ordinal 1..60
--     item.note              -> note        item.savedAt -> saved_at
--     item.photo.imageUrl    -> image_url   .title -> title   .note -> photo_note
--     .contractorPhone       -> contractor_id (SET NULL) + contractor_name
--     .contractorImageUrl .contractorLocation .contractorVerified .trades .date
--                            -> the columns of the same name
--
-- Nothing is dropped. The three keys that were composite strings — the two
-- shortlists and the photo's identity — become the foreign keys they were
-- standing in for.

REVOKE INSERT, UPDATE, DELETE ON saved_all, ideabook_contents FROM mokawlon_app;
