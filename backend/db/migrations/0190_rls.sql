-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Row-level security — the half of the authorization model that has been
-- deferred the whole way through, and the half `SECURITY.md:229` is about:
-- "If a rule does not refuse it, nothing does."
--
-- ## What this buys, stated exactly
--
-- Policies constrain `mokawlon_app`, `mokawlon_worker` and `mokawlon_ro` — the
-- three logins the API, the worker and analytics connect as. They do **not**
-- constrain `mokawlon_owner`, which owns every table, and `FORCE ROW LEVEL
-- SECURITY` is deliberately not set. That is not an oversight and it is worth
-- being precise about, because the difference decides what a reader may rely on:
--
--   * a handler that forgets a `WHERE` cannot read another account's rows —
--     TRUE, because the handler runs as `mokawlon_app`;
--   * a `SECURITY DEFINER` function is unfiltered — TRUE, because it runs as the
--     owner. Every one of them authorises its own caller, and the standing audit
--     refuses a new one that does not;
--   * the ETL is unfiltered — TRUE, and necessary: it loads rows on behalf of
--     people who are not signed in.
--
-- Turning `FORCE` on would filter the definer functions too, which would break
-- every one of them and replace a checked mechanism with an unchecked one. The
-- grant layer is what bounds the owner, and it is the layer this schema has been
-- building for nineteen migrations.
--
-- ## The three ways a policy is worse than none
--
--   `USING (true)` — present, syntactically correct, filtering nothing.
--   A predicate over a column that is NULL in the common case — `NULL` is not
--     `true`, so the row is refused rather than admitted, which fails closed and
--     looks like a bug rather than a hole. The dangerous inverse is a policy
--     whose predicate is true because a comparison is with NULL on the OTHER
--     side, which is why every one below uses `IS NOT DISTINCT FROM` or an
--     `EXISTS` that matches nothing without a caller.
--   A policy on a table reached through a view that runs as its definer — all
--     21 views in this schema carry `security_invoker = true`, and the assertion
--     at the end of this file is what keeps that true for the twenty-second.
--
-- Every policy here was written to be attacked as a stranger, with no request
-- context at all, and as the worker.
--
-- ## A policy's own predicate has to be callable
--
-- Two of them call a function — `conversation_has` and `plan_role_of` — and
-- bootstrap's event trigger revokes EXECUTE from analytics on everything this
-- schema creates. So the policy would fail with "permission denied for function"
-- rather than with zero rows: fail-closed, but for the wrong reason and with an
-- error nobody could act on. Both are pure reads over rows the caller can
-- already see, so both are granted back by name.

-- Up Migration

-- ---------------------------------------------------------------------------
-- Owner-only rows: the caller's, and nobody else's
-- ---------------------------------------------------------------------------
-- `firestore.rules:22` — "shortlists and ideabooks are the owner's alone."
-- The inbox, the devices, the blocks and the four shortlists are the same
-- shape: one column names the account, and it has to be the caller.
DO $$
DECLARE t text; col text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'sessions', 'push_tokens', 'notifications', 'blocks',
    'saved_contractors', 'saved_listings', 'saved_requests', 'saved_properties',
    'ideabooks', 'account_identity', 'nafath_transactions', 'moderator_elevations',
    'account_consents']
  LOOP
    col := CASE t WHEN 'blocks' THEN 'blocker_id' ELSE 'account_id' END;
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    -- `IS NOT DISTINCT FROM` would admit a row whose owner column is NULL to a
    -- caller with no context. `=` against a NULL caller yields NULL, which is
    -- not true, which refuses — the direction to fail in.
    EXECUTE format(
      'CREATE POLICY %I_own ON %I FOR ALL TO mokawlon_app, mokawlon_worker, mokawlon_ro '
      'USING (%I = app_account_id()) WITH CHECK (%I = app_account_id())',
      t, t, col, col);
  END LOOP;
END $$;

-- A book's photos belong to whoever owns the book.
ALTER TABLE ideabook_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY ideabook_items_own ON ideabook_items FOR ALL
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (EXISTS (SELECT 1 FROM ideabooks b
                  WHERE b.id = book_id AND b.account_id = app_account_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM ideabooks b
                       WHERE b.id = book_id AND b.account_id = app_account_id()));

-- ---------------------------------------------------------------------------
-- Public read, owner write
-- ---------------------------------------------------------------------------
-- The directory is the product: `allow read: if true` on accounts, contractors,
-- reviews and the boards. What a policy adds is the write half — and a row that
-- is not live is visible to its author and to a moderator and to nobody else.
-- ## `get` was open and `list` was not, and SQL has only one of those
--
-- `firestore.rules:618` splits them, at length, and the reason is the sentence
-- `0030_contractors.sql:26` already quotes: an open `list` "published their
-- name, city, photo and phone number (the document id) as a bulk, downloadable
-- feed, to anyone, signed out. That is not browsing; it is a customer database
-- with a public endpoint, and it is the shape a scraper wants."
--
-- A policy sees rows, not intent, so there is no `get` to leave open. The
-- discriminator the rules used — `wasCustomer == false` — is here as a row in
-- `contractor_profiles`, and the arms below are the rest of what `get: if true`
-- was actually for: resolving the other party's name and photo in a chat, an
-- application or a review. Each of those is a relationship this schema can
-- name, which makes this strictly stronger than the rule it ports rather than
-- merely equal to it — a stranger can no longer resolve a customer they have
-- never dealt with.
--
-- That is a deliberate divergence and the only one in the port that runs this
-- way. `allow get: if true` let anyone, signed out, read any account document
-- one at a time; only the bulk `list` was refused. Since a policy has no `get`,
-- the choice was between granting the `list` the rules refuse and refusing some
-- of the `get` they allow, and the second is the safe direction to be wrong in.
-- A reader who compares the two and finds they disagree is looking at a
-- decision. The test pins it by reading the original out of `firestore.rules`,
-- so it stops being true out loud rather than quietly.
--
-- The cost is a predicate on the most-joined table in the schema. Every arm is
-- an index lookup, and the directory arm — the one every board join takes —
-- is a primary-key hit on `contractor_profiles` that short-circuits the rest.
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY accounts_read ON accounts FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (
    -- The directory: a contractor is an account with a profile row.
    EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = accounts.id)
    -- Myself — which includes an account just registered, because the API names
    -- the id `account_register` returned before it reads the row back.
    OR id = app_account_id()
    -- Somebody whose name is already on a public page: a review renders its
    -- author, and dropping the denormalised `raterName` for a join is what
    -- makes that a read of this table.
    OR EXISTS (SELECT 1 FROM reviews r
                WHERE r.rater_id = accounts.id AND r.deleted_at IS NULL)
    -- The people I am actually dealing with. This is what `get: if true` was
    -- for, and it is the half a policy can express precisely.
    OR EXISTS (SELECT 1 FROM conversations v
                WHERE v.party_low  = least(app_account_id(), accounts.id)
                  AND v.party_high = greatest(app_account_id(), accounts.id))
    OR EXISTS (SELECT 1 FROM engagement_parties p
                WHERE p.account_id = app_account_id() AND p.counterparty_id = accounts.id)
    OR EXISTS (SELECT 1 FROM applications a JOIN requests q ON q.id = a.request_id
                WHERE (q.customer_id = app_account_id() AND a.contractor_id = accounts.id)
                   OR (a.contractor_id = app_account_id() AND q.customer_id = accounts.id))
    OR app_is_moderator());
CREATE POLICY accounts_own ON accounts FOR UPDATE
  TO mokawlon_app USING (id = app_account_id()) WITH CHECK (id = app_account_id());
-- No INSERT policy and no DELETE policy, because the app holds neither privilege
-- (0020). `accounts_signup` let a transaction that named an id create that
-- account for any number, which the database never asked to be proven; an
-- account is now made by `account_register`, which spends a signup ticket for
-- the number in the same statement (`mokawlon-2f`). `accounts_erase` let a
-- person delete their own row, which `account_consents` had already refused for
-- everybody who accepted the terms; decision L keeps a deleted account as a
-- tombstone, and until that exists nothing deletes one (`mokawlon-2f`).

-- The record of what moderators did to accounts (0165). A moderator reads it,
-- and nobody else: the reason is free text one person wrote about another. The
-- suspended person sees their own current reason on their own `accounts` row,
-- which is where it belongs. Written only by `account_suspend` and
-- `account_unsuspend`, which run as the owner and so are not filtered here.
ALTER TABLE account_moderation ENABLE ROW LEVEL SECURITY;
CREATE POLICY account_moderation_read ON account_moderation FOR SELECT
  TO mokawlon_app USING (app_is_moderator());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'contractor_profiles', 'contractor_trades', 'contractor_service_areas',
    'contractor_portfolio', 'contractor_jobs_done', 'contractor_criteria_avg',
    'contractor_comments_legacy', 'contractor_legacy_assessments']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I_read ON %I FOR SELECT '
                   'TO mokawlon_app, mokawlon_worker, mokawlon_ro USING (true)', t, t);
    EXECUTE format('CREATE POLICY %I_own ON %I FOR ALL TO mokawlon_app '
                   'USING (account_id = app_account_id()) '
                   'WITH CHECK (account_id = app_account_id())', t, t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- The boards: live rows are public, the rest belong to their author
-- ---------------------------------------------------------------------------
-- `listProperties` in `webapp/src/lib/data/properties.ts` runs `isLive`
-- client-side on every board, on every page,
-- forever. Here the board is a view over the live rows and the policy is what
-- makes a pending advert invisible to everybody but its owner.
ALTER TABLE requests ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- A board hides content whose OWNER is gone, and the view cannot do it
-- ---------------------------------------------------------------------------
-- `listings_live`, `properties_live`, `sponsored_ads_live`, the request board
-- and the review feed all filter the content's own columns — status, is_active,
-- deleted_at, expires_at — and not one of them joins `accounts`. So none hides
-- anything because of who owns it, and a suspended or deleted person's approved
-- listings stay readable straight from the base table by any app caller, even
-- once the views have stopped showing them (`mokawlon-2f`).
--
-- The predicate therefore belongs in the POLICIES, which is where a base-table
-- read passes through. `account_is_live` (0020) is a definer for the reason
-- given there: a policy expression runs as the querying role, so a plain read of
-- `accounts` inside one would be filtered by `accounts_read` and make an
-- ordinary owner's content vanish for everybody.
--
-- Only the PUBLIC arm gains it. The owner still sees their own rows — a
-- suspended person must be able to read what they have — and a moderator still
-- sees everything, which is the whole point of the queue.
CREATE POLICY requests_board ON requests FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING ((status NOT IN ('pending', 'rejected') AND account_is_live(customer_id))
         OR customer_id = app_account_id()
         OR app_is_moderator());
CREATE POLICY requests_own ON requests FOR ALL TO mokawlon_app
  USING (customer_id = app_account_id()) WITH CHECK (customer_id = app_account_id());

DO $$
DECLARE t text; owner_col text;
BEGIN
  FOREACH t IN ARRAY ARRAY['properties', 'listings', 'sponsored_ads'] LOOP
    owner_col := CASE t WHEN 'sponsored_ads' THEN 'publisher_id' ELSE 'owner_id' END;
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I_board ON %I FOR SELECT '
      'TO mokawlon_app, mokawlon_worker, mokawlon_ro '
      'USING ((status = ''approved'' AND account_is_live(%I)) '
      '       OR %I = app_account_id() OR app_is_moderator())',
      t, t, owner_col, owner_col);
    EXECUTE format(
      'CREATE POLICY %I_own ON %I FOR ALL TO mokawlon_app '
      'USING (%I = app_account_id()) WITH CHECK (%I = app_account_id())',
      t, t, owner_col, owner_col);
  END LOOP;
END $$;

-- A child row inherits its parent's visibility, because it has none of its own.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('request_trades',      'request_id',  'requests'),
    ('request_photos',      'request_id',  'requests'),
    ('property_images',     'property_id', 'properties'),
    ('listing_images',      'listing_id',  'listings'),
    ('sponsored_ad_images', 'ad_id',       'sponsored_ads'),
    ('sponsored_ad_trades', 'ad_id',       'sponsored_ads')) AS v(child, fk, parent)
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.child);
    EXECUTE format(
      'CREATE POLICY %I_via_parent ON %I FOR ALL '
      'TO mokawlon_app, mokawlon_worker, mokawlon_ro '
      'USING (EXISTS (SELECT 1 FROM %I p WHERE p.id = %I)) '
      'WITH CHECK (EXISTS (SELECT 1 FROM %I p WHERE p.id = %I))',
      r.child, r.child, r.parent, r.fk, r.parent, r.fk);
  END LOOP;
END $$;

-- Reviews are public and permanent; a deleted one is nobody's to see but a
-- moderator's.
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
-- THE SUBJECT, NOT THE RATER, AND THE DIFFERENCE IS SOMEBODY ELSE'S PROPERTY.
-- A review names two accounts, and the reputation belongs to the one it is
-- about. Keying this on the author would mean a customer closing their account
-- quietly lowers a contractor's rating — destroying a stake a second person
-- holds, which is the one thing every branch of decision L refuses to do. The
-- author's identity is dealt with where it lives, by blanking their `accounts`
-- row; the review stays, with no name on it (`mokawlon-2f`).
--
-- Keying on the subject also keeps the denormalised aggregates honest. The rows
-- this hides belong to a contractor whose profile is hidden anyway, so
-- `rating_count` can only disagree with the reviews on display for somebody
-- whose page is already gone. On the author it would have disagreed for LIVE
-- contractors — "12 reviews, 9 shown" — which nobody notices until one of them
-- complains.
-- AND ITS AUTHOR KEEPS SIGHT OF IT, which every other board policy here already
-- grants: `requests_board` has `OR customer_id = app_account_id()` and the
-- generated one `OR <owner> = app_account_id()`, so a person reads their own
-- rows whatever the counterparty's standing. Without the arm, a customer's
-- "reviews I wrote" silently loses entries whenever a contractor they reviewed
-- is suspended and regains them when it lifts — a disappearance nobody chose and
-- nobody could explain (`mokawlon-2f` measured it).
--
-- It discloses nothing: the author already knows what they wrote. `deleted_at`
-- still applies to them, because a moderator's takedown is meant to reach the
-- author too. And the SUBJECT gets no arm — they cannot sign in while suspended,
-- and once it lapses they are live and the first arm has them.
CREATE POLICY reviews_read ON reviews FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING ((deleted_at IS NULL AND account_is_live(subject_id))
         OR (deleted_at IS NULL AND rater_id = app_account_id())
         OR app_is_moderator());
CREATE POLICY reviews_write ON reviews FOR INSERT TO mokawlon_app
  WITH CHECK (rater_id = app_account_id());
CREATE POLICY reviews_reply ON reviews FOR UPDATE TO mokawlon_app
  USING (subject_id = app_account_id() OR rater_id = app_account_id());
ALTER TABLE review_criteria_scores ENABLE ROW LEVEL SECURITY;
CREATE POLICY review_criteria_read ON review_criteria_scores FOR ALL
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (EXISTS (SELECT 1 FROM reviews r WHERE r.id = review_id))
  WITH CHECK (EXISTS (SELECT 1 FROM reviews r
                       WHERE r.id = review_id AND r.rater_id = app_account_id()));

-- ---------------------------------------------------------------------------
-- Party-only: the two people in it, and nobody else
-- ---------------------------------------------------------------------------
-- This is the class `firestore.rules:2288` could not express with a derivable
-- thread id, and the one three reviewers each pointed at as the place where a
-- forgotten `WHERE` reproduces the original bug rather than leaking a row of
-- catalogue data.
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY conversations_party ON conversations FOR ALL
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (app_account_id() IN (party_low, party_high))
  WITH CHECK (app_account_id() IN (party_low, party_high));

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY messages_party ON messages FOR ALL
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (conversation_has(conversation_id, app_account_id()))
  WITH CHECK (conversation_has(conversation_id, app_account_id())
              AND sender_id = app_account_id());

-- A quote is the money, and it is party-only.
--
-- `firestore.rules:1172` is `allow read: if true`, and the first version of
-- this file ported that as a decision. It is not one. It is a limitation:
-- a rule cannot cheaply express "the customer on this request, or the
-- contractor who filed it", so Firestore left quotes open the way it left
-- everything open. The proof is directly below — both child tables carry
-- exactly that predicate, spelled out twice, because whoever wrote them
-- reached for it the moment it became expressible. The negotiation was
-- private and the number being negotiated was not.
--
-- What `USING (true)` exposed: `price`, `cost_labour`, `cost_materials`,
-- `cost_equipment`, `cost_other`, `vat`, `vat_rate`, `duration_days` and the
-- covering `message` — every competing bid on a project, to any rival
-- contractor who asked. `firestore.rules` says of `price` that it is "the only
-- field here that another person makes a money decision against".
--
-- This is the third table to come off the `USING (true)` list for the same
-- reason `accounts` and `content_views` did in `c5de609`: a policy sees rows,
-- not intent, so it should be stronger than the rule it ports rather than
-- equal to it. Found by a reviewer session, not by me writing it.
--
-- Nothing public loses a feature. The API never offered this — D11
-- `GET /requests/:id/applications` is owner-only and the endpoint table
-- records it as "tightened from `read: if true`" — so the backstop now agrees
-- with the contract instead of being far wider than it. A public "N quotes"
-- badge needs no row: `requests.applications_count` is a counter maintained by
-- its own trigger.
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY applications_read ON applications FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (contractor_id = app_account_id()
         OR EXISTS (SELECT 1 FROM requests r
                     WHERE r.id = request_id AND r.customer_id = app_account_id())
         OR app_is_moderator());
CREATE POLICY applications_own ON applications FOR ALL TO mokawlon_app
  USING (contractor_id = app_account_id()
         OR EXISTS (SELECT 1 FROM requests r
                     WHERE r.id = request_id AND r.customer_id = app_account_id()))
  WITH CHECK (contractor_id = app_account_id());
-- AND AN APPROVED QUOTE IS A RECORD, NOT CONTENT. `applications_own` is
-- `FOR ALL`, so DELETE came with SELECT and INSERT — and `mokawlon-3a` proved
-- as the app that a contractor can delete their own APPROVED application while
-- the engagement it justified survives. «The hire, and the money», with the
-- record behind it gone; `trg_application_approval` has no DELETE arm.
--
-- The engagement SHOULD survive — `0050` says a cancelled one stays so reviews
-- resolve — which is exactly why the approved application must not go. And the
-- `USING` above covers the customer too, so both parties could do it.
--
-- RESTRICTIVE, because it must AND with the permissive policy rather than
-- offer an alternative route.
--
-- WHAT IT ACTUALLY PROTECTS, stated exactly because the first version of this
-- comment and its commit said «only while undecided», and the policy does not
-- say that. It refuses deleting an APPROVED quote, and only the contractor who
-- wrote a quote may delete it at all. A pending, rejected or withdrawn quote can
-- still be deleted by its contractor. `mokawlon-2f` and `mokawlon-3a` both
-- measured that; production allowed it too, so it is not a regression. Whether a
-- customer's REJECTION should be kept as evidence the way an approval is, is a
-- product decision, not a correction.
--
-- `IS DISTINCT FROM`, which cannot matter here because `status` is NOT NULL,
-- and is the house spelling for the same reason `<>` keeps turning up on the
-- wrong side of a review in this file.
CREATE POLICY applications_decided_stay ON applications AS RESTRICTIVE FOR DELETE
  TO mokawlon_app
  USING (contractor_id = app_account_id() AND status IS DISTINCT FROM 'approved');

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('negotiation_rounds', 'application_id'),
    ('proposed_stages',    'application_id')) AS v(child, fk)
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.child);
    EXECUTE format(
      'CREATE POLICY %I_party ON %I FOR ALL '
      'TO mokawlon_app, mokawlon_worker, mokawlon_ro '
      'USING (EXISTS (SELECT 1 FROM applications a JOIN requests q ON q.id = a.request_id '
      '                WHERE a.id = %I AND (a.contractor_id = app_account_id() '
      '                                     OR q.customer_id = app_account_id()))) '
      'WITH CHECK (EXISTS (SELECT 1 FROM applications a JOIN requests q ON q.id = a.request_id '
      '                     WHERE a.id = %I AND (a.contractor_id = app_account_id() '
      '                                          OR q.customer_id = app_account_id())))',
      r.child, r.child, r.fk, r.fk);
    -- A moderator settling a dispute has to see the rounds and the stages that
    -- produced the number. SELECT only, and a SEPARATE policy: adding
    -- `app_is_moderator()` to the FOR ALL policy above would grant DELETE on an
    -- append-only table as a side effect of granting a read.
    EXECUTE format(
      'CREATE POLICY %I_moderator ON %I FOR SELECT '
      'TO mokawlon_app, mokawlon_worker, mokawlon_ro '
      'USING (app_is_moderator())', r.child, r.child);
  END LOOP;
END $$;

-- The hire, and the money.
ALTER TABLE engagements ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagements_party ON engagements FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (app_account_id() IN (customer_id, contractor_id));
ALTER TABLE engagement_parties ENABLE ROW LEVEL SECURITY;
CREATE POLICY engagement_parties_own ON engagement_parties FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (account_id = app_account_id() OR counterparty_id = app_account_id());

ALTER TABLE project_plans ENABLE ROW LEVEL SECURITY;
-- SELECT only. Every write to a plan header is a definer's — `plan_open`,
-- `plan_save_structure`, `plan_accept` — and the app holds no INSERT, UPDATE or
-- DELETE on the table, so a FOR ALL policy described privileges nobody has:
-- the shape that reads wider than the grant (`mokawlon-3a`). Its INSERT arm
-- was circular besides, asking `plan_role_of` about the row being inserted.
CREATE POLICY project_plans_party ON project_plans FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (plan_role_of(request_id) IS NOT NULL);
-- AND THE GRANT THAT MAKES THE WORKER'S NAME IN IT MEAN SOMETHING.
-- `bootstrap.sql` no longer hands the worker a blanket default SELECT — the
-- paragraph there gives the reason and the measurement — so a policy naming a
-- role it has no grant for admits nobody.
--
-- This is the ONE functional grant the change costs. Removing the blanket
-- default reds three assertions about the worker reading something; the other
-- two are `outbox`, which it drains through the `outbox_claim` definer and whose
-- own test says the queue is "invisible even to the worker that drains it", and
-- `migration_id_map`, which it should not read at all. Both of those went from
-- closed-by-RLS to closed-by-grant, which is the stronger of the two closures
-- and is now what their tests assert.
-- The grant is in `0195_worker_read_surface.sql`, not on the next line, for the
-- reason that file is named after: this migration is already applied
-- everywhere, and `node-pg-migrate` matches by name, so a grant added here
-- would never reach an existing database.
ALTER TABLE plan_stages ENABLE ROW LEVEL SECURITY;
CREATE POLICY plan_stages_party ON plan_stages FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro USING (plan_role_of(plan_id) IS NOT NULL);
ALTER TABLE plan_stage_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY plan_stage_photos_party ON plan_stage_photos FOR ALL
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (EXISTS (SELECT 1 FROM plan_stages s
                  WHERE s.id = stage_id AND plan_role_of(s.plan_id) IS NOT NULL))
  WITH CHECK (EXISTS (SELECT 1 FROM plan_stages s
                       WHERE s.id = stage_id AND plan_role_of(s.plan_id) IS NOT NULL));
ALTER TABLE plan_stage_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY plan_stage_events_party ON plan_stage_events FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (EXISTS (SELECT 1 FROM plan_stages s
                  WHERE s.id = stage_id AND plan_role_of(s.plan_id) IS NOT NULL));

-- ---------------------------------------------------------------------------
-- Owner and moderator
-- ---------------------------------------------------------------------------
-- "Moderators triage this queue in the app; to everyone else the collection
-- stays invisible — these are business identity papers."
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['verification_requests', 'verification_documents'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I_own ON %I FOR ALL TO mokawlon_app, mokawlon_worker, mokawlon_ro '
      'USING (account_id = app_account_id() OR app_is_moderator()) '
      'WITH CHECK (account_id = app_account_id())', t, t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Moderator-only
-- ---------------------------------------------------------------------------
-- "Reporters stay anonymous to everyone else, including the person they
-- reported"; and a complaint "carries the complainant's name, phone and their
-- account of a dispute with a named third party."
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY reports_triage ON reports FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro USING (app_is_moderator());
CREATE POLICY reports_file ON reports FOR INSERT TO mokawlon_app
  WITH CHECK (reporter_id IS NOT DISTINCT FROM app_account_id());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['complaints', 'complaint_timeline', 'complaint_evidence'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I_triage ON %I FOR SELECT '
                   'TO mokawlon_app, mokawlon_worker, mokawlon_ro '
                   'USING (app_is_moderator())', t, t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Nobody: reachable only through a definer function or the owner
-- ---------------------------------------------------------------------------
-- RLS enabled with NO policy denies every row to every non-owner role, which is
-- the strongest statement this file can make and the right one for a queue, a
-- counter, an audit map and a rate limiter.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'outbox', 'complaint_counters', 'migration_runs', 'migration_id_map',
    'migration_quarantine', 'moderators', 'signup_tickets', 'otp_requests',
      -- `legacy_slugs` LEFT this list and came back, and the round trip is the
      -- point.
      --
      -- It was deny-all; that made `trg_slug_not_reserved` blind and the site
      -- unable to resolve a redirect, so it moved to the read-open set. That
      -- fixed both symptoms and opened something worse: `old_slug` for a
      -- `worker` IS `accounts.legacy_phone`, verbatim, beside the account id —
      -- and `app_hide_cols` denies `mokawlon_ro` that column on purpose. A
      -- policy of `USING (true)` handed analytics all 3,071 phone numbers the
      -- hide list exists to withhold, through a text column whose name contains
      -- nothing phone-shaped. The same boundary-drawn-around-names failure as
      -- the commit before it, caused by the fix for it.
      --
      -- The reasoning was wrong in a specific way worth keeping: "a crawler
      -- already holds the address" is true of a LOOKUP and false of a grant. A
      -- crawler holding `/contractor/+9665…` has that one number; `USING (true)`
      -- grants enumeration of the set, and nobody holds the set.
      --
      -- So the table is unreadable again and `slug_resolve()` in `0170` answers
      -- one address at a time, which is what a 301 actually needs.
      -- (`mokawlon-40`.)
      --
      -- Deny-all looked right: the app must never write a redirect. But the
      -- table is READ by two things that matter, and neither could see it.
      --
      -- `trg_slug_not_reserved` is a plain trigger function, so it runs as the
      -- INVOKING role. For `mokawlon_app` it read an empty table, `held` came
      -- back NULL, and the squat guard fell through — while passing every test,
      -- because the tests run as the owner and a table owner is not subject to
      -- its own RLS. The policy gap and the test role hid each other.
      --
      -- And the redirects: the role that serves the site could not read one of
      -- the 4,360 addresses, so every published URL still 404s. Loading the
      -- table closed the empty-table problem and this kept the symptom exactly
      -- as it was. (`mokawlon-3a`, who checked as the app rather than the owner.)
      --
      -- It is public data by definition — it maps an address a crawler already
      -- has to a row the boards already show — so it moves to the read-open
      -- loop below, writes still revoked.
      'rate_limits', 'app_write_surface', 'push_quota', 'legacy_slugs',
    'migration_files', 'moderator_totp_challenges']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- And REVOKE, because deny-all RLS is a STATE and this should be a structure.
--
-- `bootstrap.sql` default-grants SELECT on every table to the three roles, so
-- their privilege on `legacy_slugs` arrived automatically rather than by
-- decision. That left unreadability resting entirely on `relrowsecurity` staying
-- true with no policy ever added — which is exactly the distinction this file
-- learned the hard way one commit ago between a lookup and a grant.
--
-- With no table privilege, a policy added by mistake grants nothing. That is the
-- difference between "nobody may read it today" and "nobody can be given read by
-- accident". `0020_identity` already uses this idiom for `account_identity`,
-- `sessions`, `signup_tickets` and the rest. (`mokawlon-40`.)
REVOKE ALL ON legacy_slugs FROM mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------
-- Read by everyone: the settings, the vocabularies, the counters
-- ---------------------------------------------------------------------------
-- These carry no personal data and every board joins them. A policy on a table
-- joined by nearly every query is a cost with no benefit — but RLS is enabled
-- so that "which tables have it" stops being a question with two answers.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'app_config', 'app_version', 'view_targets', 'report_targets', 'report_reasons',
    'registry_decisions', 'stage_transitions', 'complaint_categories',
    'complaint_statuses', 'complaint_actions', 'content_view_counts']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I_read ON %I FOR SELECT '
                   'TO mokawlon_app, mokawlon_worker, mokawlon_ro USING (true)', t, t);
  END LOOP;
END $$;
-- `content_views` is NOT one of those, and it was in that loop because it sits
-- beside `content_view_counts` in the migration, in the loop and on the
-- exemption list — whose stated reason, "the directory, the catalogue and the
-- counters", covers the counter and not the ledger. The ledger is a per-account
-- behavioural record: `viewer_key` is the account uuid for every signed-in
-- viewer, so `USING (true)` published which named person looked at which advert
-- on which day. There was no server-side original to be weaker than — the dedup
-- lived on the handset — so this migration is the one that would have created
-- it.
--
-- Nothing reads the ledger through this policy today: `content_view()` is a
-- definer and the boards read `content_view_counts`. The policy is still a
-- viewer's own rows rather than none, because "what do you hold about me" is a
-- question a person is entitled to ask and this table is part of the answer.
-- Whatever answers it will want an index on `viewer_key`; there is none, on
-- purpose, because this is the hottest insert path in the schema and an index
-- for a query nobody writes yet is a cost paid on every view.
ALTER TABLE content_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY content_views_own ON content_views FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (viewer_key = app_account_id()::text);
-- A view is recorded by whoever is looking, including a guest.
CREATE POLICY content_views_record ON content_views FOR INSERT
  TO mokawlon_app WITH CHECK (true);

-- ---------------------------------------------------------------------------
-- And the three things that would make all of it worthless
-- ---------------------------------------------------------------------------
DO $$
DECLARE bad text;
BEGIN
  -- 1. A table with no policy and no RLS. The reference catalogue is exempt by
  --    name in `schema-audit`; everything else is here.
  SELECT string_agg(c.relname, ', ') INTO bad
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
     AND c.relname <> 'pgmigrations'
     AND c.relname <> ALL (ARRAY[
       'countries','regions','cities','districts','place_aliases','trades',
       'offer_groups','property_groups','property_offer_types','property_types',
       'property_type_offers','listing_families','listing_groups',
       'listing_offer_types','listing_units','listing_types','listing_type_units',
       'listing_type_offers','project_families','project_scopes','project_types',
       'project_type_trades','project_type_scopes','spec_fields','reject_reasons']);
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'these tables have no row-level security: %', bad;
  END IF;

  -- 2. A view that runs as its definer. All 21 carry `security_invoker`; a
  --    twenty-second without it would read the base tables as the owner and
  --    bypass every policy above, silently, while every test stayed green.
  --
  --    NO EXCEPTIONS, AND ONE WAS NEARLY SPENT HERE. `moderation_bars` (0165)
  --    has to read `moderators`, which the app role cannot see at all, so as an
  --    invoker view it would return zero rows for everybody. The fix that
  --    suggests itself is an owner-rights view with the check in its WHERE —
  --    which then needs `security_barrier`, needs this rule to grow a list,
  --    needs `schema-audit` to grow the same list, and leaves the next
  --    owner-rights view a precedent to point at. It is a `SECURITY DEFINER`
  --    function instead: the gate is a statement in the body, so there is
  --    nothing for a caller's predicate to be pushed underneath, and this rule
  --    stays absolute (`mokawlon-2f`).
  SELECT string_agg(c.relname, ', ') INTO bad
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'v'
     AND NOT coalesce((SELECT option_value::boolean FROM pg_options_to_table(c.reloptions)
                        WHERE option_name = 'security_invoker'), false);
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'these views would bypass every policy: %', bad;
  END IF;

  -- 3. A permissive `USING (true)` on a table that holds personal data. The
  --    ones above are the directory, the catalogue and the counters, and they
  --    are named; anything else is a policy that is present and filters nothing.
  SELECT string_agg(DISTINCT p.tablename || '.' || p.policyname, ', ') INTO bad
    FROM pg_policies p
   WHERE p.schemaname = 'public' AND p.qual = 'true'
     AND p.tablename <> ALL (ARRAY[
       -- `applications` was here and is not any more: its quote is party-scoped.
       -- An entry here claims public is the product for that table, and a stale
       -- one is a claim nobody re-read.
       --
       -- `accounts` has now left too, and it is the demonstration of that
       -- sentence rather than an example of it. `72ba05b` — «The allowlist
       -- outlived the policy, so the regression could return green» — removed
       -- it from the COPY of this list in `schema-audit` and did not touch this
       -- one, so the fix for allowlists outliving their policies was applied to
       -- one of the two copies of the same allowlist. `accounts_read` is
       -- `EXISTS (SELECT 1 FROM contractor_profiles …)` and no `USING (true)`
       -- policy exists on the table; the entry excused nothing and pre-approved
       -- putting one back. `mokawlon-90` found it by extracting both lists and
       -- diffing them, and measured that a planted `USING (true)` on `accounts`
       -- was caught by the test and NOT by this check — the half that runs at
       -- migration time, and would refuse to apply the migration at all, was
       -- the silent one.
       'contractor_profiles', 'contractor_trades',
       'contractor_service_areas', 'contractor_portfolio', 'contractor_jobs_done',
       'contractor_criteria_avg', 'contractor_comments_legacy',
       'contractor_legacy_assessments', 'app_config', 'app_version',
       'view_targets', 'report_targets', 'report_reasons', 'registry_decisions',
       'stage_transitions', 'complaint_categories', 'complaint_statuses',
         'complaint_actions', 'content_view_counts']);
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'these policies are present and filter nothing: %', bad;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- A lock analytics has no key to is not a lock, it is a silent zero
-- ---------------------------------------------------------------------------
-- `bootstrap.sql` grants SELECT on every table to `mokawlon_ro` by default.
-- For twelve of them every policy that names analytics keys on
-- `app_account_id()` or `plan_role_of()`, and analytics has neither an account
-- id nor a party role — by design, in any session, forever. So the grant can
-- never return a row.
--
-- That was hidden by a crash until `plan_role_of` became a definer. Now it is a
-- clean zero, which is the worse of the two: an analytics query returning 0
-- reads as "no projects" rather than as "you may not ask". (`mokawlon-90`, who
-- found the recursion and then noticed the grant survives the fix.)
--
-- Revoked rather than given a policy branch, because the aggregate analytics
-- actually wants already exists elsewhere and is readable: view counts live in
-- `content_view_counts`, not in the per-viewer `content_views` log. If
-- analytics ever needs one of these, the answer is a deliberate branch or a
-- counts view, and the refusal below is what will make somebody ask.
REVOKE SELECT ON
  blocks, content_views, engagement_parties, engagements,
  plan_stage_events, plan_stage_photos, plan_stages, project_plans,
  saved_contractors, saved_listings, saved_properties, saved_requests
  FROM mokawlon_ro;

-- ---------------------------------------------------------------------------
-- MEASURED, AND UNRESOLVED: analytics' whole person-level surface is dead
-- ---------------------------------------------------------------------------
-- Everything above is right on its own. So are the 35 column grants `ro` holds
-- on `accounts`, and the fourteen RLS policies that name `mokawlon_ro`. The
-- defect is only in the relation between them, which is why no review of either
-- half could see it and one live query found it at once (`mokawlon-3a`).
--
-- Connected AS `mokawlon_ro` and reading every relation it holds a grant on:
--   mokawlon_app     readable 115   refused 0
--   mokawlon_worker  readable 118   refused 0
--   mokawlon_ro      readable  77   refused 18
-- Its 77 are reference and lookup tables. Not one row of person-level data.
--
-- The eighteen are `accounts`, and seventeen views: contractor_directory,
-- listings_live, properties_live, sponsored_ads_live, complaints_public,
-- complaint_queue, complaint_evidence_public, complaint_timeline_public,
-- plan_board, report_queue, verification_queue, hire_history, chat_threads,
-- chat_threads_open, saved_all, ideabook_contents, listings_awaiting_category.
--
-- TWO FAILURE MODES, ONE REMEDY. They look like they want different fixes and
-- they do not, which was measured rather than reasoned — and the reasoning got
-- it wrong first (`mokawlon-3a`, correcting their own advice and mine):
--   * `accounts` errors because `accounts_read`'s body does EXISTS over
--     engagement_parties, contractor_profiles, conversations and requests. A
--     policy qual is evaluated with the CALLER's privileges, so it cannot be
--     evaluated at all and the read ERRORS rather than returning fewer rows.
--     Measured: `permission denied for table engagement_parties`, on a read of
--     `accounts`, and NOT data-dependent — a row satisfying an earlier OR arm
--     does not short-circuit past the forbidden one (`mokawlon-2f` disproved
--     that hypothesis by measuring it).
--   * The seventeen views are `security_invoker` over base tables `ro` cannot
--     read at all. Measured: `contractor_directory` fails on `accounts`.
--
-- GRANTING `ro` THE CLOSURE FIXES BOTH, and fixes `accounts` first: once it can
-- read those four tables the EXISTS arms become evaluable and the policy filters
-- instead of erroring. No definer helper is involved. Measured to fixpoint by
-- re-running the sweep after each grant: 77 readable/18 refused, then 91/7, then
-- 100/1, then 103/0.
--   layer 1 (14): accounts, complaints, complaint_evidence, complaint_timeline,
--                 conversations, engagement_parties, ideabooks, listings,
--                 project_plans, properties, reports, saved_contractors,
--                 sponsored_ads, verification_requests
--   layer 2 (5) : engagements, ideabook_items, plan_stages, saved_listings,
--                 verification_documents   + EXECUTE on account_is_suspended(accounts)
--                 and blocked_between(uuid, uuid)
--   layer 3 (2) : saved_requests, saved_properties
-- The layers are discovery order, not structure: it is one closure, and its
-- depth is why reading it off the view definitions by hand missed two thirds.
--
-- THE TRAP, NARROWED TO WHAT IS ACTUALLY TRUE. Fixing `accounts` with definer
-- helpers DOES work for `accounts` and leaves the seventeen views dead — which
-- reads as progress and is not. That is a reason to take the grant route, not
-- evidence that the views need something `accounts` does not. Grants fix both;
-- definers fix one.
--
-- AND EVALUABLE IS NOT VISIBLE — THE RIGHT WORRY, AND IT RESOLVED IN G's FAVOUR.
-- The grants make the views RUN; whether `ro` sees ROWS depends on the quals,
-- and those are two claims rather than one. Both are now measured, each with the
-- negative control that makes a positive mean anything (`mokawlon-3a`,
-- `mokawlon-2f`):
--   accounts              1 row of 2 present — it FILTERS, rather than merely
--                         stopping erroring. `app_account_id()` is NULL for
--                         analytics, so the identity arms contribute nothing
--                         instead of failing, and the contractor_profiles EXISTS
--                         arm, which needs no caller identity, carries the row.
--   listings_live         approved, live owner: VISIBLE.  Pending: HIDDEN.
--   contractor_directory  a profiled account: VISIBLE.     A canary: HIDDEN.
--   a stopped owner       an approved listing whose owner has been SUSPENDED:
--                         HIDDEN, through the base table and the view. After
--                         `account_unsuspend`: it comes back. So the exclusion
--                         tracks live-ness rather than latching — a suspension
--                         does not permanently delist content. Performed
--                         through `account_suspend` by an elevated moderator
--                         rather than a hand-written UPDATE, so what was
--                         measured is the path production takes. Twice, on two
--                         containers: one fixture showed it return after an
--                         unsuspend, the other showed 1 of 2 listings rather
--                         than 0 of 0 — the second ruling out an empty-table
--                         pass, which the first could not.
--                         And the exclusion is the PUBLIC arm only: the stopped
--                         owner still sees their own content and a moderator
--                         still sees all of it, so the other two arms of the
--                         board qual are doing their jobs.
--
-- So G is deliverable by grants alone: no definer helpers, no policy rewrite, no
-- silent zero, and every filter that protects somebody still closes.
--
-- THAT LAST ARM COULD NOT BE TESTED BEFORE THIS FILE'S SUSPENSION WORK EXISTED,
-- because nothing could stop an account. It was the one measurement with no
-- matching negative — the fixtures showed `account_is_live` ADMITS a live owner
-- and never that it EXCLUDES a stopped one, which is the shape that hides a leak
-- rather than proving there is none. Closed in both directions now
-- (`mokawlon-3a`), and the two threads meeting was an accident rather than a
-- plan.
--
-- TWO THINGS G MUST NOT REPORT NAIVELY, both measured on the same fixtures.
--
-- The population analytics reaches through `accounts` is the CONTRACTOR AND
-- REVIEWER population, not the user base: a plain customer with no profile, no
-- review and no relationship is invisible, because no arm admits them. A
-- headline count taken off `accounts` is not "accounts" and would be wrong in a
-- way nobody would catch.
--
-- And owning a listing is NOT an arm of `accounts_read`. So analytics can see a
-- listing and NOT the account that posted it. That is defensible privacy, and it
-- means any query joining a board to `accounts` — listings by owner city, ads by
-- publisher, top sellers — silently DROPS every row whose owner is not a
-- contractor or reviewer. Not an error and not a zero: a partial answer, from
-- the most natural first query anybody writes against the boards
-- (`mokawlon-3a`).
--
-- And every measurement here is on fixtures in a near-empty schema. It proves
-- the policies and the grants behave. It does not prove production data does.
--
-- One oddity for the same build: `account_is_suspended(accounts)` is the only
-- helper in that chain that is NOT a definer — an invoker taking a row type,
-- where `account_is_live`, `blocked_between` and `plan_role_of` are all
-- definers. That is why `contractor_directory` needs an explicit EXECUTE for it,
-- and why every new role will too.
--
-- WHY IT IS NOT FIXED HERE. Decision G is answered — "the money and the public
-- boards" — and contractor_directory, listings_live, properties_live and
-- sponsored_ads_live ARE that surface, so this is not a question of scope but a
-- decision already taken and not yet built. It belongs to G's commit, with its
-- own tests and its own mutation round, rather than bolted onto a suspension
-- change. Until then the status is: answered, unbuilt, and currently
-- unbuildable — worse than unbuilt, because nothing signals it and G's first
-- day would be spent assuming a misconfiguration.
--
-- FOR WHOEVER BUILDS IT. A standing audit — "every column grant is a real read"
-- — is the durable form, and it must cover relkind IN ('r','v','m') and EXECUTE
-- AS the role rather than passing its name to `has_column_privilege`. Both
-- mistakes were made while measuring this and both produced a clean zero. The
-- test for the fix must assert a live SELECT returning rows, never
-- `has_column_privilege`: that function is the proxy that hid this, and a test
-- built on it goes green on the broken state.
--
-- And it must enumerate by COLUMN privilege, not table privilege. `ro` holds no
-- table-level grant on `accounts` at all — 35 column grants and nothing else —
-- so a sweep written on `has_table_privilege` never visits the one table this
-- whole finding is about, and reports it in neither the readable list nor the
-- refused one. The two ways of counting differ by eighteen relations
-- (`mokawlon-2f`, whose first sweep returned 60/17 against 77/18 for exactly
-- this reason).

GRANT EXECUTE ON FUNCTION conversation_has(uuid, uuid) TO mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_role_of(uuid) TO mokawlon_ro;
GRANT EXECUTE ON FUNCTION app_account_id() TO mokawlon_ro;
GRANT EXECUTE ON FUNCTION app_is_moderator() TO mokawlon_ro;
