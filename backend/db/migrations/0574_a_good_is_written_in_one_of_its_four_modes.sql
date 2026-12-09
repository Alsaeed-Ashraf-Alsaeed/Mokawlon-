-- Up Migration
-- منصة مقاولون — 0574 (goods B12a, the contract): every good is written in one of its four modes, and the goods written the old way are folded into them.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner, 9 Dec 2026, first-hand to goods: «5-a» (do the contract), then, on its plan (goods/b12 PLAN v2): «1-a» (build as planned)
-- and «2-reword and you pick the best» (the refusals' sentences, which are the app's). Every phone now sends a good in one of four modes:
-- للبيع (`sale`), للإيجار (`rent`), مطلوب للشراء (`wantedBuy`), مطلوب للإيجار (`wantedRent`). Until now only the write door knew it, and
-- only in part (goods B1b held the rent alone). This makes the database hold it, in three parts:
--
-- 1. `listing_mode_problem(...)`: THE rules of a mode, written once: NULL, or the name of the first rule a good breaks, in the order the
--    write door asks them (core listing-write.ts) and with the door's names, so the two never name different problems for one good.
--    The trigger of part 3 asks it, and so do the tests of the seed and of the fold, of every row they write. A RETIRED pair of a type and
--    an offer, or of a type and a unit, is one of its problems (`offer_not_for_category`, `unknown_unit`), as a pair that never existed is.
-- 2. `listing_mode_folded(...)`: what a good written the old way becomes, exactly as the app's edit form opens it (listing_form_plan.dart:
--    `foldOfferForForm`, `foldPeriodForForm`, and «التأجير مع مشغّل» answered «مع مشغل» for an old «إيجار مع مشغّل» that never answered
--    it). `listing_fold_old_modes()` applies it to every good that needs it, here, once, quietly (part 2 below says what quietly means).
-- 3. `listings_fit_their_mode`: a PERSON's write of a good outside the rules of its mode is refused (23514), by the problem's name.
--
-- WHAT IS RETIRED IS NOT THIS MIGRATION'S. The reference seed writes the flags (seeds/gen-seeds.mjs: a pair of the frozen record that the
-- app's catalogue no longer lists), and the deploy applies it right after the migrations. Until it has run, nothing is retired, and every
-- rule below that reads `retired` reads it as false.
--
-- WHOSE WRITE IS ASKED: a person's, that is, a write made as a signed-in account (`app_account_id()` is set), which is every write the
-- API makes for anybody, and the one scope the Nafath gate already holds on this table (`nafath_stops_me`, 0498). Not the owner's own
-- writes (a migration, an operator, a test's fixture), and not, as 0239 has it, the loader and the demo seed (ETL mode: they write what
-- Firestore held, and the old app had none of these rules) or a MIGRATED good (one of the 623 the old migration moved out of free text;
-- its seller's first edit sets the category and the mode together, and the write door asks the four modes of what the app sends for it).
--
-- WHEN IT IS ASKED: on INSERT, and on an UPDATE that SETS the type, the offer or the unit, which only the edit door does (D2 of the plan).
-- A part take (quantity, lowest order, price), a pause, «تم البيع», a moderation, an expiry or a withdrawal never meets it, so an old
-- good keeps working for all of them; only its edit must be in a mode, and the app's edit form folds it before it sends.
--
-- 0239's trigger is left as it is (plan §5 said it would refuse a retired pair too): its job stays a pair that EXISTS, for every writer
-- but the loader, and a retired pair of a person's write is refused here, by the one function, so it is not written twice.

-- ---------------------------------------------------------------------------------------
-- 1. The rules of a mode, once
-- ---------------------------------------------------------------------------------------
-- The order is the door's: the offer's pair, then a time unit on a sale or a wish to buy (`price_unit_not_for_offer`), then the rules of
-- the draft alone (`priceRefusal`), then the unit's pair, which the door asks last. Each rule says what NULL means, written out: a NULL
-- quantity or lowest order is none (the columns' default is 0); a NULL price is unpriced and `unstated` is the same «no per» (the API
-- takes both spellings, 0216); a NULL unit is no unit.
CREATE FUNCTION listing_mode_problem(
  p_category text, p_offer text, p_unit_key text, p_unit_raw text,
  p_quantity numeric, p_min_order numeric, p_price numeric, p_price_unit price_unit)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE
    -- Any mode: the offer is one of the four, and the type is offered under it today (the pair exists and is not retired).
    WHEN p_offer IS NULL OR p_offer NOT IN ('sale', 'rent', 'wantedBuy', 'wantedRent')
      OR NOT EXISTS (SELECT 1 FROM listing_type_offers o
                      WHERE o.type_key = p_category AND o.offer_key = p_offer AND NOT o.retired)
      THEN 'offer_not_for_category'
    -- للبيع · مطلوب للشراء: a price by the hour, day, week, month, six months or year is a rental's (pathwalk F42).
    WHEN p_offer IN ('sale', 'wantedBuy')
      AND p_price_unit IS NOT NULL AND p_price_unit IN ('perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear')
      THEN 'price_unit_not_for_offer'
    -- للإيجار · مطلوب للإيجار: one of the six periods, even with no price; and nothing counted: no unit, no unit words, no quantity, no
    -- lowest order. A rental that holds both problems is told the period first, as the door tells it.
    WHEN p_offer IN ('rent', 'wantedRent') THEN CASE
      WHEN p_price_unit IS NULL OR p_price_unit NOT IN ('perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear')
        THEN 'rent_period_required'
      WHEN p_unit_key IS NOT NULL OR p_unit_raw IS NOT NULL OR coalesce(p_quantity, 0) > 0 OR coalesce(p_min_order, 0) > 0
        THEN 'rent_has_no_quantity'
      END
    -- للبيع · مطلوب للشراء, from here on: a unit of the type's list, a quantity above 0, and the price, if there is one, per one unit.
    WHEN p_unit_key IS NULL THEN 'unit_required'
    WHEN coalesce(p_quantity, 0) <= 0 THEN 'quantity_required'
    WHEN p_offer = 'wantedBuy' AND coalesce(p_min_order, 0) > 0 THEN 'wish_has_no_lowest_order'
    WHEN (p_price IS NOT NULL AND p_price_unit IS DISTINCT FROM 'perUnit')
      OR (p_price IS NULL AND p_price_unit IS NOT NULL AND p_price_unit <> 'unstated')
      THEN 'unit_price_required'
    WHEN p_offer = 'sale' AND coalesce(p_min_order, 0) > p_quantity THEN 'min_order_above_quantity'
    WHEN NOT EXISTS (SELECT 1 FROM listing_type_units u
                      WHERE u.type_key = p_category AND u.unit_key = p_unit_key AND NOT u.retired)
      THEN 'unknown_unit'
  END
$$;
COMMENT ON FUNCTION listing_mode_problem(text, text, text, text, numeric, numeric, numeric, price_unit) IS
  'NULL, or the first rule of its mode a good breaks, named as the write door names it (0574, goods B12a). Asked by listings_fit_their_mode and by the tests of every writer that runs past it.';
-- The app role fires the trigger that calls it, so it executes it; nobody else needs to.
REVOKE ALL ON FUNCTION listing_mode_problem(text, text, text, text, numeric, numeric, numeric, price_unit) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_mode_problem(text, text, text, text, numeric, numeric, numeric, price_unit) TO mokawlon_app;

-- ---------------------------------------------------------------------------------------
-- 2. The fold: what a good written the old way becomes
-- ---------------------------------------------------------------------------------------
-- Pure (STABLE only because `jsonb_build_object` is: it reads nothing), and the same meaning as the app's edit form, rule for rule:
--   * `clearance` and `exchange` are «للبيع»; the four old rents are «للإيجار» (`foldOfferForForm`).
--   * a sale or a wish to buy priced by a period keeps its price as `total`: it already reads «… ريال», and the fold never invents a unit
--     price (D6); the edit form asks the price again.
--   * a rental keeps its period when it has one; an old rent that has none takes the one its key is named for: a day for `dailyRent` and
--     `withOperator`, a week for `weeklyRent`, a month for `monthlyRent` (`foldPeriodForForm`). A `rent` or a `wantedRent` with none keeps
--     none (D6).
--   * a rental counts nothing: its unit, its unit words, its quantity and its lowest order are emptied.
--   * an old `withOperator` that never answered «التأجير مع مشغّل» answers «مع مشغل» (the operator it meant). Unanswered is what the form
--     reads as unanswered: absent, null, or words that trim to nothing (`app_trim`, the set both clients trim).
--   * everything else is kept as it is: a sale's total, a sale's retired unit, a wish with no quantity (each is asked again by the form).
CREATE FUNCTION listing_mode_folded(
  p_offer text, p_price_unit price_unit, p_unit_key text, p_unit_raw text,
  p_quantity numeric, p_min_order numeric, p_specs jsonb,
  OUT offer_type text, OUT price_unit price_unit, OUT unit_key text, OUT unit_raw text,
  OUT quantity numeric, OUT min_order numeric, OUT specs jsonb)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH f AS (
    SELECT CASE WHEN p_offer IN ('clearance', 'exchange') THEN 'sale'
                WHEN p_offer IN ('dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator') THEN 'rent'
                ELSE p_offer END AS offer,
           coalesce(p_price_unit IN ('perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear'), false) AS by_period)
  SELECT f.offer,
         CASE
           WHEN f.offer IN ('sale', 'wantedBuy') AND f.by_period THEN 'total'::price_unit
           WHEN f.offer = 'rent' AND NOT f.by_period AND p_offer IN ('dailyRent', 'withOperator') THEN 'perDay'::price_unit
           WHEN f.offer = 'rent' AND NOT f.by_period AND p_offer = 'weeklyRent' THEN 'perWeek'::price_unit
           WHEN f.offer = 'rent' AND NOT f.by_period AND p_offer = 'monthlyRent' THEN 'perMonth'::price_unit
           ELSE p_price_unit
         END,
         CASE WHEN f.offer IN ('rent', 'wantedRent') THEN NULL ELSE p_unit_key END,
         CASE WHEN f.offer IN ('rent', 'wantedRent') THEN NULL ELSE p_unit_raw END,
         CASE WHEN f.offer IN ('rent', 'wantedRent') THEN 0 ELSE p_quantity END,
         CASE WHEN f.offer IN ('rent', 'wantedRent') THEN 0 ELSE p_min_order END,
         CASE WHEN p_offer = 'withOperator' AND app_trim(coalesce(p_specs ->> 'withOperator', '')) = ''
              THEN coalesce(p_specs, '{}'::jsonb) || jsonb_build_object('withOperator', 'مع مشغل')
              ELSE p_specs END
    FROM f
$$;
COMMENT ON FUNCTION listing_mode_folded(text, price_unit, text, text, numeric, numeric, jsonb) IS
  'What a good written in an old mode becomes, as the app''s edit form opens it (0574, goods B12a). Applied by listing_fold_old_modes; the loader is to fold with it too (B12c).';
REVOKE ALL ON FUNCTION listing_mode_folded(text, price_unit, text, text, numeric, numeric, jsonb) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- QUIETLY: the fold is not an edit. `listings_publish` would send every folded good back to review and `listings_touch` would stamp it
-- as changed, so exactly these two are switched off, by name, around the one UPDATE, inside the caller's transaction (D1). 0239's pair
-- check stays ON and checks every folded pair. Part 3's mode check does not ask the fold: it is the owner's write, not a person's, and
-- the rows the fold leaves with a problem are the ones it keeps as stored on purpose (a sale's total, a retired unit, a wish with no
-- quantity). Nothing else wakes: the savers' and the moderators' notices and the deal voiding answer only a good leaving the board, which
-- only `listings_publish` could cause; the chat follow and the reopen answer `deal_status` and `deleted_at`, which the fold never sets;
-- the photo floor answers `offer_group` and `status`, likewise (a fold never changes the group). A migrated good is not folded (D3); a
-- deleted one is, like a live one. It answers how many goods it changed, so a second run says 0. The table owner's alone: switching a
-- trigger off is the owner's, and nobody else is granted it. Call it in a transaction that has written no good yet: a pending deferred
-- check of `listings` (the photo floor's) makes the ALTER refuse.
CREATE FUNCTION listing_fold_old_modes() RETURNS integer LANGUAGE plpgsql SET search_path = public AS $$
DECLARE changed integer;
BEGIN
  ALTER TABLE listings DISABLE TRIGGER listings_publish, DISABLE TRIGGER listings_touch;
  WITH f AS (
    SELECT l.id, x.*
      FROM listings l
     CROSS JOIN LATERAL listing_mode_folded(l.offer_type, l.price_unit, l.unit_key, l.unit_raw, l.quantity, l.min_order, l.specs) x
     WHERE NOT l.migrated
       AND (l.offer_type, l.price_unit, l.unit_key, l.unit_raw, l.quantity, l.min_order, l.specs)
           IS DISTINCT FROM (x.offer_type, x.price_unit, x.unit_key, x.unit_raw, x.quantity, x.min_order, x.specs))
  UPDATE listings l
     SET offer_type = f.offer_type, price_unit = f.price_unit, unit_key = f.unit_key, unit_raw = f.unit_raw,
         quantity = f.quantity, min_order = f.min_order, specs = f.specs
    FROM f
   WHERE l.id = f.id;
  GET DIAGNOSTICS changed = ROW_COUNT;
  ALTER TABLE listings ENABLE TRIGGER listings_publish, ENABLE TRIGGER listings_touch;
  RETURN changed;
END $$;
COMMENT ON FUNCTION listing_fold_old_modes() IS
  'Folds every good written in an old mode into one of the four, quietly (no review, no stamp, no notice); answers how many it changed (0574, goods B12a). The table owner''s alone.';
REVOKE ALL ON FUNCTION listing_fold_old_modes() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------
-- 3. A person's write of a good outside its mode is refused
-- ---------------------------------------------------------------------------------------
-- The door names every one of these before it writes (409, its reason and its field), so the app never meets this trigger: it holds the
-- rule under the door, for the day a door forgets one. The problem's name is the error's DETAIL, for a reader that wants it without
-- parsing words.
CREATE FUNCTION trg_listings_fit_their_mode() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE problem text;
BEGIN
  -- Only a person's write (the Nafath gate's scope): not the owner's own, not the loader's (0239's exemption), and not a migrated good,
  -- which waits for its seller's first edit (D3).
  IF app_account_id() IS NULL OR app_is_etl() OR NEW.migrated THEN RETURN NEW; END IF;
  problem := listing_mode_problem(NEW.category_key, NEW.offer_type, NEW.unit_key, NEW.unit_raw,
                                  NEW.quantity, NEW.min_order, NEW.price, NEW.price_unit);
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'a good is not written in its mode: %', problem
      USING ERRCODE = '23514', CONSTRAINT = 'listings_fit_their_mode', DETAIL = problem;
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_listings_fit_their_mode() IS
  'Refuses a person''s write of a good outside the rules of its mode, by listing_mode_problem''s name (0574, goods B12a).';
REVOKE ALL ON FUNCTION trg_listings_fit_their_mode() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER listings_fit_their_mode
  BEFORE INSERT OR UPDATE OF category_key, offer_type, unit_key, unit_raw ON listings
  FOR EACH ROW EXECUTE FUNCTION trg_listings_fit_their_mode();

-- ---------------------------------------------------------------------------------------
-- The fold, once, here. A database with no goods changes nothing.
-- ---------------------------------------------------------------------------------------
SELECT listing_fold_old_modes();
