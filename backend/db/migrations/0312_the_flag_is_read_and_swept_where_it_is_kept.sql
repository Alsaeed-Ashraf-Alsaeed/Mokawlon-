-- منصة مقاولون — batch B's follow-ups (rev): the reporting login reads the flag, the repair sweep
-- knows every table that keeps it, and a function that reads the clock says so.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## 1. The reporting login reads `requests.owner_visible` (rev, batch B F1)
--
-- `requests` is granted to `mokawlon_ro` column by column (0040's `app_hide_cols`), so a column added
-- later is not readable to it. 0310 granted its new column; 0309 did not, and the reporting login
-- lost `owner_visible` by nobody's decision — hidden by the same mechanism that hides `location_raw`
-- on purpose, but without a reason. It is not a contact detail. The test now holds the whole set:
-- every column of `requests` is readable to the reporting login except the ones hidden on purpose,
-- written out — so the next column cannot drop out of reporting silently.
--
-- ## 2. `owner_visibility_sweep` knows all five tables (rev, batch B; 0214 and 0309 left it three)
--
-- The flag lives on five tables and two of the three mechanisms knew all five: the setter trigger
-- and the account trigger's fan-out. The repair sweep knew listings, properties and ads — a list
-- that forgot contractor profiles (0214) and projects (0309), declared rather than fixed, and the
-- one somebody would schedule by its name. It is taught both, with the partial indexes its
-- candidate query reads, as 0206 gave the other three. `suspension_end_sweep` (0211) stays the
-- scheduled mechanism; this one repairs.
--
-- ## 3. `account_is_suspended(timestamptz, timestamptz)` is STABLE (rev, batch B, pre-existing)
--
-- It was labelled IMMUTABLE and calls `now()`. No index, constraint or generated column uses it;
-- its one direct dependent is `contractor_directory`, whose WHERE calls this form so as not to take
-- a whole-row reference (0020's reason). An IMMUTABLE function may be folded at plan time or put in
-- an index, and this one's answer changes with the clock. One consequence to measure: the planner
-- refuses to INLINE an IMMUTABLE SQL function whose body is not immutable, and inlines a STABLE one
-- — so the directory's plan may change, its answer cannot. The test pins both overloads.

GRANT SELECT (owner_visible) ON requests TO mokawlon_ro;

-- The sweep's candidate query: accounts with a lapsed suspension that still own a hidden row.
CREATE INDEX contractor_profiles_hidden_owner ON contractor_profiles (account_id) WHERE NOT owner_visible;
CREATE INDEX requests_hidden_owner            ON requests            (customer_id) WHERE NOT owner_visible;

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

  -- CHOSEN from the rows hidden now: accounts whose suspension has lapsed, who are live again,
  -- and who still own a hidden row on any of the five tables. The locked re-read below decides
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
                    UNION SELECT publisher_id FROM sponsored_ads WHERE NOT owner_visible
                    UNION SELECT account_id FROM contractor_profiles WHERE NOT owner_visible
                    UNION SELECT customer_id FROM requests WHERE NOT owner_visible)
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
    UPDATE contractor_profiles SET owner_visible = visible
     WHERE account_id = acct.id AND owner_visible IS DISTINCT FROM visible;
    GET DIAGNOSTICS n = ROW_COUNT; changed := changed + n;
    UPDATE requests SET owner_visible = visible
     WHERE customer_id = acct.id AND owner_visible IS DISTINCT FROM visible;
    GET DIAGNOSTICS n = ROW_COUNT; changed := changed + n;
  END LOOP;
  RETURN changed;
END $$;

-- Restated after the replace, as 0206 and 0258 wrote them: a replace is not trusted to keep them.
REVOKE ALL ON FUNCTION owner_visibility_sweep(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION owner_visibility_sweep(int) TO mokawlon_worker;

ALTER FUNCTION account_is_suspended(timestamptz, timestamptz) STABLE;
