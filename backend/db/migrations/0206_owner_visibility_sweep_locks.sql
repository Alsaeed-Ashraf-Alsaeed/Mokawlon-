-- منصة مقاولون — the sweep reads an account's visibility under a lock, and looks only where something is wrong.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- 0205's sweep computed `visible` once per account, in the loop's cursor, and wrote
-- that value in three later UPDATEs. A moderator who suspended the account again in
-- between — after the cursor read it, before its UPDATEs ran — had the adverts
-- hidden by the trigger, and then the sweep wrote `visible = true` over them: each
-- UPDATE's only guard, `owner_visible IS DISTINCT FROM acct.visible`, is true
-- exactly when the moderator has just hidden the row. A permanent suspension is
-- never a candidate again, so nothing repaired it. (`mokawlon-84`, measured with two
-- sessions: a permanently suspended account's advert on properties_live.)
--
-- ## The fix
--
-- The cursor still CHOOSES the accounts. The value WRITTEN comes from a re-read of
-- the account row `FOR SHARE`, just before the three UPDATEs. That lock conflicts
-- with a moderator's UPDATE of the account, so one of two orders happens:
--   - the moderator's change is committed first: the re-read waits for it and, under
--     READ COMMITTED, returns the row as committed — suspended, so `visible` false;
--   - the sweep holds the lock first: the moderator's UPDATE waits for the sweep to
--     commit, and then the trigger recomputes from the new row.
-- The lock order is the trigger's — the account, then the adverts — so the two
-- natural paths cannot deadlock. A caller that already holds an advert's row lock
-- before touching the account can; one side then fails and rolls back, and the
-- surviving side leaves the flag agreeing with the account.
--
-- ## And it looks where something is wrong, not everywhere something once was
--
-- 0205 chose from every account whose suspension had EVER lapsed, and a lapse stays
-- lapsed — so after the first run every run re-checked all of them and every advert
-- they own to change nothing. `mokawlon-3e` measured the steady state: 52,000 lapsed
-- accounts, 0 flags wrong, 355,340 buffers and about a second per run, growing with
-- the history of suspensions forever. An index on the end date only removed the sort.
--
-- A lapse can leave exactly one kind of wrong row: an advert still HIDDEN whose
-- owner is now live. So the candidates are driven from the hidden adverts, through
-- a partial index on each board's owner column WHERE NOT owner_visible — the same
-- 50 accounts on 3e's fixture, 5,161 buffers against 355,632. Its cost grows with the
-- adverts hidden NOW: those of owners suspended or deleted today. Deleted owners'
-- adverts stay hidden for good, so that is the population that bounds it.
--
-- WHAT THE SWEEP DOES NOT DO, decided rather than inherited: it never HIDES. An
-- advert still visible whose owner is deleted or suspended is the triggers' to
-- prevent, at the moment of the deletion or the suspension; a lapse cannot create
-- one. 0205's `IS DISTINCT FROM` would also have caught that direction for a lapsed
-- account, and this does not. Both directions are cases in the test.
--
-- 0205 is applied and pushed, so the function is replaced here rather than edited
-- there. The grant is restated: a replaced function keeps its ACL, and saying so
-- costs one line.

CREATE INDEX listings_hidden_owner      ON listings      (owner_id)     WHERE NOT owner_visible;
CREATE INDEX properties_hidden_owner    ON properties    (owner_id)     WHERE NOT owner_visible;
CREATE INDEX sponsored_ads_hidden_owner ON sponsored_ads (publisher_id) WHERE NOT owner_visible;

CREATE OR REPLACE FUNCTION owner_visibility_sweep(p_limit int DEFAULT 200)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  changed int := 0;
  n int;
  acct record;
  visible boolean;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;

  -- CHOSEN from the adverts hidden now: accounts whose suspension has lapsed, who are
  -- live again, and who still have a hidden advert. The locked re-read below decides
  -- what is written, with the trigger's predicate.
  FOR acct IN
    SELECT a.id
      FROM accounts a
     WHERE a.suspended_at IS NOT NULL
       AND a.suspended_until IS NOT NULL
       AND a.suspended_until <= now()
       AND a.deleted_at IS NULL AND NOT account_is_suspended(a)
       AND a.id IN (SELECT owner_id FROM listings WHERE NOT owner_visible
                    UNION SELECT owner_id FROM properties WHERE NOT owner_visible
                    UNION SELECT publisher_id FROM sponsored_ads WHERE NOT owner_visible)
     ORDER BY a.suspended_until, a.id
     LIMIT app_batch(p_limit, 200)
  LOOP
    -- THE VALUE WRITTEN IS READ HERE, UNDER THE LOCK, not carried from the cursor.
    SELECT (a.deleted_at IS NULL AND NOT account_is_suspended(a)) INTO visible
      FROM accounts a WHERE a.id = acct.id FOR SHARE;
    CONTINUE WHEN NOT FOUND;

    UPDATE listings SET owner_visible = visible
     WHERE owner_id = acct.id AND owner_visible IS DISTINCT FROM visible;
    GET DIAGNOSTICS n = ROW_COUNT; changed := changed + n;
    UPDATE properties SET owner_visible = visible
     WHERE owner_id = acct.id AND owner_visible IS DISTINCT FROM visible;
    GET DIAGNOSTICS n = ROW_COUNT; changed := changed + n;
    UPDATE sponsored_ads SET owner_visible = visible
     WHERE publisher_id = acct.id AND owner_visible IS DISTINCT FROM visible;
    GET DIAGNOSTICS n = ROW_COUNT; changed := changed + n;
  END LOOP;
  RETURN changed;
END $$;

REVOKE ALL ON FUNCTION owner_visibility_sweep(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION owner_visibility_sweep(int) TO mokawlon_worker;
