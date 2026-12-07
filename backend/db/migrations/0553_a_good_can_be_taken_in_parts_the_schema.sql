-- Up Migration
-- منصة مقاولون — 0553 (goods PT1a): what a take of part of a good will need, added and read by nobody yet (goods partial plan §1.1, §1.3, §4).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner's 25 Nov answer (option b): a buyer may take part of a good's stock (120 of 500 م²) and the good stays on sale with
-- the rest. The doors that do it come in goods PT1c. They need a deal that knows how much it takes, a good that knows how much of
-- this round is sold, one open proposal per BUYER rather than per good, and the unit's count words in SQL so the notices say
-- «120 مترًا مربعًا» as the app does. This migration adds those, and nothing reads them yet.
--
-- ## What changes
--
--   * listing_deals: `quantity` (what the deal takes; NULL = a whole take with no stated amount, every deal before PT1c),
--     `unit_key` and `unit_raw` (copied at the proposal, so a later edit of the unit cannot change what an old band quotes), and
--     `left_after` (the stock left once it was confirmed). Its two parties already read the table.
--   * listings.sold_quantity: the confirmed takes of THIS round, 0 until PT1c writes it. The app and the read-only role may read
--     it (the seller's own figure, no more than `quantity` already shows); nobody may write it but the doors.
--     `listings_sold_round_resets` sets it back to 0 when the good leaves «تم البيع» (a new round, as 0447's reopen starts one).
--     It is named to fire after `listings_publish`, so the review reset never reads the system's write as the seller's edit.
--   * The index: `listing_deals_one_open` (one open proposal per GOOD) becomes `listing_deals_one_open_per_taker` (one per good
--     AND buyer). This changes nothing today: listing_deal_propose (0520) refuses a second open proposal on a good with its own
--     check, under the good's row lock. 0434's header says «at most one open per ad»; from PT1c that is one per ad and buyer.
--   * listing_units: the count words of each unit (`word_single` … `word_acc`, the app's kListingCountWords) and its
--     `decimals` (kListingUnitWords). Nullable: the table is empty while migrations run, and the reference seed fills them.
--   * listing_count_words(n, unit_key, unit_raw, case): the SQL twin of the app's `listingCount`. Its test reads every expected
--     string from the app's own test (mobile-app/test/listing_count_words_test.dart), so the two say the same words.
--
-- What a whole take, a rent, a wanted post and every existing deal do is unchanged. Proposals already open get their amount in
-- PT1c's migration, when the door that reads it arrives (a backfill here would miss the ones opened in between).

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The deal's amount
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE listing_deals
  ADD COLUMN quantity numeric(14,3) CHECK (quantity IS NULL OR quantity > 0),
  ADD COLUMN unit_key text CHECK (unit_key IS NULL OR length(unit_key) BETWEEN 1 AND 40),
  ADD COLUMN unit_raw text CHECK (unit_raw IS NULL OR length(unit_raw) BETWEEN 1 AND 40),
  ADD COLUMN left_after numeric(14,3) CHECK (left_after IS NULL OR left_after >= 0);
COMMENT ON COLUMN listing_deals.quantity IS
  '0553 (goods PT1a): how much of the good this deal takes, in the good''s unit. NULL = a whole take with no stated amount (a good that is taken whole only, and every deal before goods PT1c).';
COMMENT ON COLUMN listing_deals.unit_key IS
  '0553: the good''s unit key when the deal was proposed (a copy, as listing_title is: a later edit of the good cannot change what this deal quotes).';
COMMENT ON COLUMN listing_deals.unit_raw IS
  '0553: the good''s own unit words when the deal was proposed and it had no key (a copy).';
COMMENT ON COLUMN listing_deals.left_after IS
  '0553: the stock the good had left once this deal was confirmed; 0 on the take that sold the rest.';

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The good's sold amount in this round
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE listings ADD COLUMN sold_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (sold_quantity >= 0);
COMMENT ON COLUMN listings.sold_quantity IS
  '0553 (goods PT1a): the sum of the confirmed takes of this round, written by the deal doors (goods PT1c). Back to 0 when the good leaves deal_status sold (listings_sold_round_resets). Readable by the app and ro; written by nobody else.';
GRANT SELECT (sold_quantity) ON listings TO mokawlon_app, mokawlon_ro;

CREATE FUNCTION trg_listings_sold_round_resets() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public'
AS $function$
BEGIN
  -- A good put back on sale after a round of takes starts a new round (the trigger's WHEN: it leaves «تم البيع»).
  NEW.sold_quantity := 0;
  RETURN NEW;
END $function$;
-- Fires after listings_publish (BEFORE triggers run in name order), so the review reset compares the seller's columns only.
CREATE TRIGGER listings_sold_round_resets BEFORE UPDATE OF deal_status ON listings
  FOR EACH ROW WHEN (OLD.deal_status = 'sold' AND NEW.deal_status IS DISTINCT FROM 'sold')
  EXECUTE FUNCTION trg_listings_sold_round_resets();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- One open proposal per good and buyer
-- ---------------------------------------------------------------------------------------------------------------------------------
DROP INDEX listing_deals_one_open;
CREATE UNIQUE INDEX listing_deals_one_open_per_taker ON listing_deals (listing_id, taker_id) WHERE state = 'proposed';
COMMENT ON INDEX listing_deals_one_open_per_taker IS
  '0553: at most one open proposal per good and buyer. Serves the propose door''s check of that buyer''s open proposal and the sum of a good''s open proposals (goods PT1c). Until then the door itself refuses a second open proposal on a good (0520).';

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The units' count words
-- ---------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE listing_units
  ADD COLUMN word_single text CHECK (word_single IS NULL OR length(word_single) BETWEEN 1 AND 40),
  ADD COLUMN word_one text CHECK (word_one IS NULL OR length(word_one) BETWEEN 1 AND 40),
  ADD COLUMN word_one_acc text CHECK (word_one_acc IS NULL OR length(word_one_acc) BETWEEN 1 AND 40),
  ADD COLUMN word_two_obl text CHECK (word_two_obl IS NULL OR length(word_two_obl) BETWEEN 1 AND 40),
  ADD COLUMN word_two_nom text CHECK (word_two_nom IS NULL OR length(word_two_nom) BETWEEN 1 AND 40),
  ADD COLUMN word_plural text CHECK (word_plural IS NULL OR length(word_plural) BETWEEN 1 AND 40),
  ADD COLUMN word_acc text CHECK (word_acc IS NULL OR length(word_acc) BETWEEN 1 AND 40),
  ADD COLUMN decimals smallint CHECK (decimals IS NULL OR decimals BETWEEN 0 AND 3);
COMMENT ON COLUMN listing_units.word_single IS '0553: the bare singular, after a fraction, a hundred and a thousand («200 متر مربع»); the app''s kListingCountWords.single.';
COMMENT ON COLUMN listing_units.word_one IS '0553: a count of one, nominative and genitive («طن واحد»).';
COMMENT ON COLUMN listing_units.word_one_acc IS '0553: a count of one, accusative («طنًا واحدًا»).';
COMMENT ON COLUMN listing_units.word_two_obl IS '0553: a count of two, accusative and genitive («طنين»).';
COMMENT ON COLUMN listing_units.word_two_nom IS '0553: a count of two, nominative («طنان»).';
COMMENT ON COLUMN listing_units.word_plural IS '0553: three to ten, by the last two digits («أطنان»).';
COMMENT ON COLUMN listing_units.word_acc IS '0553: eleven to ninety-nine, by the last two digits («طنًا»).';
COMMENT ON COLUMN listing_units.decimals IS '0553: how many decimals a quantity of the unit may carry (3 measured, 0 counted); the app''s kListingUnitWords.decimals.';

-- The SQL twin of the app's `listingCount` (mobile-app/lib/data/marketplace/listing_words.dart) over `arabicCount`
-- (mobile-app/lib/data/arabic_count.dart): a quantity and its unit in the agreement Arabic gives a number (goods partial plan §4).
-- Its test holds it to every string the app's own test holds listingCount to (mobile-app/test/listing_count_words_test.dart).
CREATE FUNCTION listing_count_words(n numeric, unit_key text, unit_raw text, grammatical_case text)
  RETURNS text
  LANGUAGE plpgsql
  STABLE
  SET search_path TO 'public'
AS $function$
DECLARE
  shown text; whole text; frac text; digits text; key_ text := coalesce(app_trim(unit_key), ''); own text; w listing_units%ROWTYPE;
  cnt numeric; r numeric;
BEGIN
  IF grammatical_case IS NULL OR grammatical_case NOT IN ('nom', 'acc', 'gen') THEN
    RAISE EXCEPTION 'a count names its case: nom, acc or gen' USING ERRCODE = '22023';
  END IF;
  IF n IS NULL THEN RETURN NULL; END IF;
  -- listingNumber: three decimals at most, no trailing zeros, never «2.0».
  shown := trim_scale(round(n, 3))::text;
  whole := split_part(shown, '.', 1);
  frac := CASE WHEN position('.' IN shown) > 0 THEN '.' || split_part(shown, '.', 2) ELSE '' END;
  -- groupDigits: a comma between every three digits of the whole part.
  digits := CASE WHEN whole ~ '^-' THEN '-' ELSE '' END
            || reverse(regexp_replace(reverse(ltrim(whole, '-')), '(\d{3})(?=\d)', '\1,', 'g')) || frac;
  SELECT * INTO w FROM listing_units u WHERE u.key = key_;
  IF NOT FOUND THEN
    own := coalesce(app_trim(unit_raw), '');  -- app_trim: what Dart's trim() strips (0339)
    own := CASE WHEN own <> '' THEN own ELSE key_ END;
    RETURN CASE WHEN own = '' THEN digits ELSE digits || ' ' || own END;
  END IF;
  -- A unit the seed has not given its words yet reads as digits and its single word, else its key.
  IF w.word_one IS NULL OR w.word_one_acc IS NULL OR w.word_two_obl IS NULL OR w.word_two_nom IS NULL OR w.word_plural IS NULL
     OR w.word_acc IS NULL OR w.word_single IS NULL THEN
    RETURN digits || ' ' || coalesce(w.word_single, w.key);
  END IF;
  IF frac <> '' THEN RETURN digits || ' ' || w.word_single; END IF;
  cnt := whole::numeric;
  IF cnt = 1 THEN RETURN CASE WHEN grammatical_case = 'acc' THEN w.word_one_acc ELSE w.word_one END; END IF;
  IF cnt = 2 THEN RETURN CASE WHEN grammatical_case = 'nom' THEN w.word_two_nom ELSE w.word_two_obl END; END IF;
  r := mod(cnt, 100);
  IF r BETWEEN 3 AND 10 THEN RETURN digits || ' ' || w.word_plural; END IF;
  IF r BETWEEN 11 AND 99 THEN RETURN digits || ' ' || w.word_acc; END IF;
  RETURN digits || ' ' || w.word_single;
END $function$;
