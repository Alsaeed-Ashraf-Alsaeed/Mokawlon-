-- منصة مقاولون — a suspension that ends on its own date puts the adverts back.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- `owner_visible` on listings, properties and sponsored_ads is a stored copy of
-- "the owner is neither deleted nor suspended", and every board view filters on
-- it. Two triggers keep it: `trg_owner_visibility` when an account's deletion or
-- suspension columns are WRITTEN, and `trg_set_owner_visible` when an advert is.
--
-- But suspension depends on the CLOCK as well as on the row:
-- `account_is_suspended` is `suspended_at IS NOT NULL AND (suspended_until IS NULL
-- OR suspended_until > now())`, and 0165 says a suspension with an end date
-- "lapses on its own … nobody lifting anything". Nothing writes anything when the
-- clock passes `suspended_until`, so no trigger fires, and the adverts stayed off
-- every board — and the owner's own «عقاراتي» showed them approved and active —
-- until a moderator happened to unsuspend. (`mokawlon-84`, measured: suspended
-- until now() + 3 s; five seconds later account_is_live true, owner_visible still
-- false, properties_live 0.)
--
-- A sweep, not a view reading the clock: `account_is_live` in the view would put
-- a function call per row back into every board, which is the cost the stored
-- column exists to avoid.
--
-- ## What it does, and the rules it keeps
--
--   1. It RECOMPUTES THE WHOLE PREDICATE, exactly the trigger's — never "the date
--      passed, so visible". A deleted account can also hold a lapsed suspension,
--      and that sweep would republish a deleted person's adverts. (`mokawlon-84`.)
--   2. It touches only accounts whose suspension has an end date now in the past,
--      and only adverts whose stored flag DISAGREES (`IS DISTINCT FROM`), so a
--      second run changes nothing and the touch triggers stamp `updated_at` only
--      on an advert whose visibility really changed.
--   3. Bounded: at most `p_limit` accounts a run (clamped to 200 by `app_batch`),
--      oldest lapse first, and only accounts that still disagree — so a run makes
--      progress rather than revisiting the same accounts.
--   4. It answers to the worker, by grant and by `app_is_system()`, like the
--      `retire_expired_*` sweeps. `app_is_etl()` plays no part: this is a system
--      write about the present, not a load of history, and the loader connects as
--      the owner, which `app_is_system()` already admits.
--
-- ## Not live until the worker runs it
--
-- The worker process does not exist yet. Until it does, nothing calls this, and a
-- suspension with an end date still leaves the adverts hidden past it until a
-- moderator unsuspends — written in `docs/YOUR-STEPS.md` as behaviour, not only
-- here.

CREATE FUNCTION owner_visibility_sweep(p_limit int DEFAULT 200)
RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  changed int := 0;
  n int;
  acct record;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;

  -- THE PREDICATE IS WRITTEN ONCE, in `c`, and both the choice of accounts and the
  -- value written read it. Written twice, a wrong copy in the write was shielded by
  -- the right copy in the choice — a mutation making "visible" true for everyone
  -- passed every test, because a deleted account was never chosen.
  FOR acct IN
    SELECT c.id, c.visible
      FROM (SELECT a.id, a.suspended_until,
                   (a.deleted_at IS NULL AND NOT account_is_suspended(a)) AS visible
              FROM accounts a
             WHERE a.suspended_at IS NOT NULL
               AND a.suspended_until IS NOT NULL
               AND a.suspended_until <= now()) c
     WHERE EXISTS (SELECT 1 FROM listings l WHERE l.owner_id = c.id
                    AND l.owner_visible IS DISTINCT FROM c.visible)
        OR EXISTS (SELECT 1 FROM properties p WHERE p.owner_id = c.id
                    AND p.owner_visible IS DISTINCT FROM c.visible)
        OR EXISTS (SELECT 1 FROM sponsored_ads s WHERE s.publisher_id = c.id
                    AND s.owner_visible IS DISTINCT FROM c.visible)
     ORDER BY c.suspended_until, c.id
     LIMIT app_batch(p_limit, 200)
  LOOP
    UPDATE listings SET owner_visible = acct.visible
     WHERE owner_id = acct.id AND owner_visible IS DISTINCT FROM acct.visible;
    GET DIAGNOSTICS n = ROW_COUNT; changed := changed + n;
    UPDATE properties SET owner_visible = acct.visible
     WHERE owner_id = acct.id AND owner_visible IS DISTINCT FROM acct.visible;
    GET DIAGNOSTICS n = ROW_COUNT; changed := changed + n;
    UPDATE sponsored_ads SET owner_visible = acct.visible
     WHERE publisher_id = acct.id AND owner_visible IS DISTINCT FROM acct.visible;
    GET DIAGNOSTICS n = ROW_COUNT; changed := changed + n;
  END LOOP;
  RETURN changed;
END $$;

COMMENT ON FUNCTION owner_visibility_sweep(int) IS
  'Recomputes owner_visible for accounts whose suspension end date has passed. Worker only; bounded; idempotent.';

REVOKE ALL ON FUNCTION owner_visibility_sweep(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION owner_visibility_sweep(int) TO mokawlon_worker;
