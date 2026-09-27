-- منصة مقاولون — the projects board reads a stored flag for the customer, not the account, row by row.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- `requests_board` admitted a public row by calling `account_is_live(customer_id)` — correct, and
-- once per row. The children inherit it: `request_trades_read` and `request_photos_read` are
-- `EXISTS (SELECT 1 FROM requests p WHERE p.id = …)`, which re-enters that policy, and when the
-- planner HASHES the EXISTS (a trade holding enough rows tips it) a board page seq-scans every
-- project ever stored with the function called on each — closed and withdrawn ones included. Rev,
-- as `mokawlon_app` (H5-0b-1 F1), a contractor's «تناسب خدماتي», three trades, 26 a page:
--
--   20,001 open (2,000 untraded)                  42,132 buffers   20,275 account_is_live calls
--   the same open board + 20,000 closed rows      82,711 buffers   40,275 calls
--
-- and, in rolled-back transactions at 20k open + 20k closed, the page asserted identical in every
-- shape: as shipped 83,334 · a stored flag in the policy 5,501 (15x) · a definer primary-key probe
-- 17,064 (5x) · `request_trades_read USING (true)` 684, which is a disclosure (the trade rows of
-- pending, rejected and deleted projects become readable) and so not a choice.
--
-- ## What changes
--
--   1. `requests.owner_visible` — the flag listings, properties, ads and contractor profiles already
--      carry, meaning the same: the customer is neither deleted nor suspended. Filled here from the
--      accounts, then kept by the same two triggers: `trg_owner_visibility` on `accounts` (now also
--      writing this table) and `trg_set_owner_visible('customer_id')` on insert or a change of
--      customer. A suspension that ends on its date is written down by `suspension_end_sweep`
--      (0211), which fires the account trigger, so the flag follows — at the sweep's next run, not
--      at the moment the date passes, as the adverts and the directory already do (YOUR-STEPS, AW).
--   2. `requests_board` reads it. The predicate is the one `account_is_live` evaluates — the
--      trigger writes `deleted_at IS NULL AND NOT account_is_suspended(a)`, its body — so the
--      public arm admits the same rows.
--   3. The children's policies are unchanged: they still re-enter the parent's, which is now a
--      column test instead of a function call per row.
--
-- `owner_visibility_sweep` (0205) is not taught this table, as 0214 did not teach it the directory:
-- it is not scheduled, and `suspension_end_sweep` is the mechanism.
--
-- The app cannot write the flag: `requests` is granted to it column by column (`app_lock_cols`,
-- 0040), and a column added later carries neither an INSERT nor an UPDATE grant — so the
-- triggers alone write it. The test reads the grants from the catalogue for every login.

ALTER TABLE requests ADD COLUMN owner_visible boolean NOT NULL DEFAULT true;

-- Only where the default is wrong: every other row already says what the accounts say, and an
-- UPDATE here stamps `updated_at` through `requests_touch`.
UPDATE requests r
   SET owner_visible = false
  FROM accounts a
 WHERE a.id = r.customer_id
   AND NOT (a.deleted_at IS NULL AND NOT account_is_suspended(a));

CREATE TRIGGER requests_set_owner_visible
  BEFORE INSERT OR UPDATE OF customer_id ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_set_owner_visible('customer_id');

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
  -- And the customer's projects (0309): `requests_customer` leads with the column.
  UPDATE requests      SET owner_visible = visible
   WHERE customer_id  = NEW.id AND owner_visible IS DISTINCT FROM visible;
  RETURN NULL;
END $$;

ALTER POLICY requests_board ON requests
  USING ((status NOT IN ('pending', 'rejected') AND owner_visible)
         OR customer_id = app_account_id()
         OR app_is_moderator());

ANALYZE requests;
