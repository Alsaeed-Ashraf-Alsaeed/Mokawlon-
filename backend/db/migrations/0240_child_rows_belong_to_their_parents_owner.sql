-- منصة مقاولون — a child row is written by the person who owns its parent, not by anyone who can see it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 20, HIGH. 0190 created one policy shape over SIX child tables in a
-- loop:
--
--   CREATE POLICY <child>_via_parent ON <child> FOR ALL
--     TO mokawlon_app, mokawlon_worker, mokawlon_ro
--     USING      (EXISTS (SELECT 1 FROM <parent> p WHERE p.id = <fk>))
--     WITH CHECK (EXISTS (SELECT 1 FROM <parent> p WHERE p.id = <fk>));
--
-- The EXISTS asks only that the parent be VISIBLE to the caller — and every approved
-- property, every approved advert and every open request is visible to everybody. So a
-- signed-in stranger could add a photograph to somebody else's approved property, put their
-- own trade on somebody else's advert, and DELETE one of the photographs off either.
--
-- 0239 replaced it for `listing_images`, because that was the table batch 20 touched. That
-- was a fix applied to the member being worked on, where the defect belonged to the whole
-- set, and it left five tables broken and the next write door to inherit the hole silently.
-- a0 measured all six on one database at one moment: `listing_images` refused with 42501
-- while `property_images`, `sponsored_ad_images`, `sponsored_ad_trades`, `request_photos` and
-- `request_trades` each wrote a row onto another account's approved parent, and a single
-- photograph was deleted from a stranger's approved property. Deleting ALL of them was
-- refused — but by the photo floor, not by any policy.
--
-- Nothing reachable over HTTP writes those five today, which is exactly what was true of
-- `listing_images` the day before batch 20 gave it a route.
--
-- So the loop is replaced by a loop, and each child gets the PAIR that `listing_images` got:
-- reading inherits the parent's visibility, which is what the boards and the detail pages
-- need; writing asks who owns the parent. The owner column differs per parent, so it is named
-- here rather than guessed — `requests` calls it `customer_id` and `sponsored_ads` calls it
-- `publisher_id`.

-- Up Migration

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('request_trades',      'request_id',  'requests',      'customer_id'),
    ('request_photos',      'request_id',  'requests',      'customer_id'),
    ('property_images',     'property_id', 'properties',    'owner_id'),
    ('listing_images',      'listing_id',  'listings',      'owner_id'),
    ('sponsored_ad_images', 'ad_id',       'sponsored_ads', 'publisher_id'),
    ('sponsored_ad_trades', 'ad_id',       'sponsored_ads', 'publisher_id'))
      AS v(child, fk, parent, owner)
  LOOP
    -- `listing_images` already has the pair from 0239; dropped and made again here so all
    -- six are one shape with one name, and a reader comparing them finds no exceptions.
    EXECUTE format('DROP POLICY IF EXISTS %I_via_parent ON %I', r.child, r.child);
    EXECUTE format('DROP POLICY IF EXISTS %I_read ON %I', r.child, r.child);
    EXECUTE format('DROP POLICY IF EXISTS %I_own ON %I', r.child, r.child);
    -- READING is unchanged from 0190: a child row inherits its parent's visibility, because
    -- it has none of its own, and the boards read these through the parent's view.
    EXECUTE format(
      'CREATE POLICY %I_read ON %I FOR SELECT '
      'TO mokawlon_app, mokawlon_worker, mokawlon_ro '
      'USING (EXISTS (SELECT 1 FROM %I p WHERE p.id = %I))',
      r.child, r.child, r.parent, r.fk);
    -- WRITING asks whose parent it is. `USING` as well as `WITH CHECK`: without the USING,
    -- an UPDATE or DELETE still names somebody else's rows, which is how a photograph was
    -- deleted off a stranger's approved property.
    EXECUTE format(
      'CREATE POLICY %I_own ON %I FOR ALL TO mokawlon_app '
      'USING (EXISTS (SELECT 1 FROM %I p WHERE p.id = %I AND p.%I = app_account_id())) '
      'WITH CHECK (EXISTS (SELECT 1 FROM %I p WHERE p.id = %I AND p.%I = app_account_id()))',
      r.child, r.child, r.parent, r.fk, r.owner, r.parent, r.fk, r.owner);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------
-- The constraint 0239 argued itself out of, argued again and MEASURED — and still not added
-- ---------------------------------------------------------------------------------------
-- a0 answered my question about `(category_key, offer_type)` with a third option I had not
-- weighed, and measured it: a `NOT VALID` foreign key adds without scanning existing rows,
-- refuses every new violating row, and leaves `VALIDATE CONSTRAINT` as a question somebody
-- can ask later once the data is in front of them. That is a better instrument than I had,
-- and the general lesson stands.
--
-- It does not work HERE, and the reason is one neither of us had in view: the legacy rows
-- are not EXISTING rows. They do not exist anywhere yet. The ETL load has not run, and when
-- it does it will INSERT them — and a NOT VALID foreign key checks every insert. So the
-- constraint that "never touches the migration's outcome" would instead refuse the loader,
-- one row at a time, on the day of the load.
--
-- Measured on this database, same statement, same loader role (`app.role = 'etl'`), a
-- migrated row carrying a pair the catalogue does not list:
--
--   with the trigger alone                ACCEPTED
--   with the NOT VALID foreign key added  REFUSED 23503, listings_offer_fits_type
--
-- The trigger's `migrated` exemption is not a weaker version of the constraint. It is the
-- part that lets the old data in at all, and a foreign key cannot express it: a constraint
-- has no way to say "except for rows that say they came from somewhere else". So the trigger
-- stays and stands alone.
--
-- What changes is when this can become a foreign key: after the load, when the pairs in the
-- data are known, a validated FK can replace the trigger — and `VALIDATE CONSTRAINT` is then
-- exactly the right way to find out whether it may.
