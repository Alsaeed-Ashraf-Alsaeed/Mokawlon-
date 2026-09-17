-- منصة مقاولون — the contractor directory reads a stored flag, not the account, for every row.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- 0212 put `account_is_live(account_id)` in `contractor_profiles_read`. It was
-- correct and it was slow. `accounts_read`'s directory arm is an EXISTS on
-- `contractor_profiles`, which the planner runs as a hashed SubPlan — a scan of
-- EVERY profile per statement — and under 0212 that scan called `account_is_live`
-- on each of them. `mokawlon-3e`, as the app, 50,000 contractors, before 0212 / 0212:
--
--   directory newest     830 / 200,898 buffers  (7 → 288 ms)
--   directory verified   897 / 200,965
--   directory minRating  1,202 / 201,642
--   directory trade      8,936 / 24,356
--   ideas                61,794 / 319,601
--
-- No index was lost; the cost was the function call per profile per statement.
--
-- ## What changes
--
--   1. `contractor_profiles.owner_visible` — the flag the adverts already carry,
--      meaning the same thing: the account is neither deleted nor suspended. Kept
--      by the same two triggers: `trg_owner_visibility` on `accounts` (now also
--      updating this table) and `trg_set_owner_visible('account_id')` on insert or a
--      change of account. A suspension that ends on its date is written down by
--      `suspension_end_sweep` (0211), which fires that trigger, so the flag follows.
--   2. `contractor_profiles_read` reads it: `owner_visible OR app_is_moderator()`.
--      The rows are the ones 0212 admitted (3e measured row equality).
--   3. `accounts_read`'s directory arm calls `contractor_is_visible(accounts.id)`, a
--      definer that probes the one profile by key instead of the planner scanning
--      them all. It answers only what the directory already publishes: whether an id
--      is a visible contractor.
--
-- 3e measured the read side of (2) with a flag filled once, and (3) with a helper
-- that joined `accounts`; this helper reads the flag instead, and the triggers are
-- new. Both are for 3e to re-measure. The measured combination:
--   newest 233 · rating 250 · trade 8,589 · city 7,644 · verified 836 ·
--   minRating 1,442 · ideas 240,159
-- — the directory back to its pre-0212 cost except by city (~5x) and ideas (~4x),
-- which was already a scan of every portfolio item and is its own piece of work.
--
-- The app cannot write the flag: `contractor_profiles` is granted column by column,
-- and a new column carries no grant (0204's lesson), so it is readable where the
-- table is and writable by nobody but the triggers.

ALTER TABLE contractor_profiles ADD COLUMN owner_visible boolean NOT NULL DEFAULT true;

UPDATE contractor_profiles p
   SET owner_visible = (a.deleted_at IS NULL AND NOT account_is_suspended(a))
  FROM accounts a
 WHERE a.id = p.account_id;

CREATE TRIGGER contractor_profiles_set_owner_visible
  BEFORE INSERT OR UPDATE OF account_id ON contractor_profiles
  FOR EACH ROW EXECUTE FUNCTION trg_set_owner_visible('account_id');

CREATE OR REPLACE FUNCTION trg_owner_visibility() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE visible boolean;
BEGIN
  visible := NEW.deleted_at IS NULL AND NOT account_is_suspended(NEW);
  -- Written only where it differs: this fires on the columns that decide it.
  UPDATE listings      SET owner_visible = visible
   WHERE owner_id     = NEW.id AND owner_visible IS DISTINCT FROM visible;
  UPDATE properties    SET owner_visible = visible
   WHERE owner_id     = NEW.id AND owner_visible IS DISTINCT FROM visible;
  UPDATE sponsored_ads SET owner_visible = visible
   WHERE publisher_id = NEW.id AND owner_visible IS DISTINCT FROM visible;
  -- And the contractor's directory row (0214).
  UPDATE contractor_profiles SET owner_visible = visible
   WHERE account_id   = NEW.id AND owner_visible IS DISTINCT FROM visible;
  RETURN NULL;
END $$;

CREATE FUNCTION contractor_is_visible(p_account uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM contractor_profiles c
                  WHERE c.account_id = p_account AND c.owner_visible)
$$;
COMMENT ON FUNCTION contractor_is_visible(uuid) IS
  'accounts_read''s directory arm (0214): whether an id is a contractor the directory shows. A policy predicate, executed by every reading role.';
-- After the CREATE: the event trigger revokes a new definer from everyone first.
REVOKE ALL ON FUNCTION contractor_is_visible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION contractor_is_visible(uuid) TO mokawlon_app, mokawlon_worker, mokawlon_ro;

DROP POLICY contractor_profiles_read ON contractor_profiles;
CREATE POLICY contractor_profiles_read ON contractor_profiles FOR SELECT
  TO mokawlon_app, mokawlon_worker, mokawlon_ro
  USING (owner_visible OR app_is_moderator());

ALTER POLICY accounts_read ON accounts
  USING (
    -- The directory: a contractor the directory shows, probed by key (0214).
    contractor_is_visible(accounts.id)
    OR id = app_account_id()
    -- An author on a public page, while the author's account is not deleted (0212).
    OR (accounts.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM reviews r
                     WHERE r.rater_id = accounts.id AND r.deleted_at IS NULL))
    OR EXISTS (SELECT 1 FROM conversations v
                WHERE v.party_low  = least(app_account_id(), accounts.id)
                  AND v.party_high = greatest(app_account_id(), accounts.id))
    OR EXISTS (SELECT 1 FROM engagement_parties p
                WHERE p.account_id = app_account_id() AND p.counterparty_id = accounts.id)
    OR EXISTS (SELECT 1 FROM applications a JOIN requests q ON q.id = a.request_id
                WHERE (q.customer_id = app_account_id() AND a.contractor_id = accounts.id)
                   OR (a.contractor_id = app_account_id() AND q.customer_id = accounts.id))
    OR app_is_moderator());

ANALYZE contractor_profiles;
ANALYZE accounts;
