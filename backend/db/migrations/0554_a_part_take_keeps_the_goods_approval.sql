-- Up Migration
-- منصة مقاولون — 0554 (goods PT1b): a part take of a good keeps its approval; the review reset reads it as the system's write, not the seller's (goods partial plan §2.3).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner's 25 Nov answer (option b): a buyer may take part of a good's stock and the good stays on sale with the rest. When
-- goods PT1c's answer door confirms such a deal it lowers the good's quantity in the same transaction. `trg_listings_publish`
-- (0198) reads every change of a column outside its exempt list as the seller's edit and sends the good back for review: so
-- each part take would erase the approval, take the good off the board until a moderator looked again, and tell the moderators
-- of an edit nobody made. And `sold_quantity` (0553), which the doors maintain, is not on the list either.
--
-- ## What changes
--
--   * `sold_quantity` joins the exempt list (both sides). A sell-out by deals then changes only exempt columns (deal_status,
--     sold_quantity), as a whole take always did.
--   * One way out of the reset, a proven part take, tested in this order: the shape (only the exempt columns and quantity,
--     min_order, price, price_unit, price_text differ); the stock went down and is not 0; min_order is least(old min_order, new
--     quantity); the price is unchanged, or cleared from one the door clears; and LAST a deal of this good confirmed in this
--     transaction (`answered_at = now()`, the transaction's start) for exactly the amount that went. Nested IFs keep that order:
--     an IF's condition is one SQL expression, whose AND does not promise an order, and a write of any other shape must never
--     read listing_deals.
--
-- What does not change: a seller's own edit, of the quantity or of anything else, still goes back for review (they cannot write a
-- confirmed deal); the load, an INSERT, and every exempt column as before. Today nothing writes a confirmed deal with an amount
-- (PT1c's door is the first), so nothing anybody can do changes.
--
-- The body is 0198's with counted changes, held by this migration's test (0454's method: the earlier body plus the changes is
-- this body, and the database runs this one).
--
-- NOW A DEFINER, SET search_path = public. 0198 kept the attributes it found (INVOKER, no search_path) so that a replace about a
-- brand index changed nothing else. This one reads listing_deals to decide, and schema-audit's rule (no trigger reads a table
-- under row security as its caller: what RLS hides from the caller cannot decide anything; no exemptions) asks for the definer.
-- The read only ever KEEPS an approval, so as the caller it would fail safe, but the rule holds without exceptions and the
-- answer it reaches must not depend on who wrote the row. A trigger function is never executed by name: the event trigger
-- (mokawlon_no_public_functions, sql/bootstrap.sql) takes the app's and the worker's EXECUTE away from a definer, and the
-- trigger fires exactly as before (EXECUTE is checked when a trigger is created, not when it fires).
CREATE OR REPLACE FUNCTION trg_listings_publish() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'a listing is published for review, not approved' USING ERRCODE = '23514';
    END IF;
    IF NEW.migrated OR NEW.legacy_slug IS NOT NULL THEN
      RAISE EXCEPTION 'only the migration may author a migrated listing' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  -- `owner_visible` IS IN THE EXEMPTION LIST AND HAS TO BE. It is maintained by
  -- trigger from `accounts`, and this comparison treats any column outside the
  -- list as a seller edit — so without it, suspending a seller rewrote
  -- `owner_visible` on every listing they own, this trigger read that as an edit,
  -- and every one of them went back to `pending` with its approval erased. The
  -- suspension would then be permanent for the listings even after the account
  -- came back, because un-suspending only restores visibility and cannot restore
  -- an approval. Measured while building the flag: un-suspending returned 0 of 2
  -- listings to the board, and this was why.
  --
  -- The general shape, for whoever adds the next system-maintained column here:
  -- this list is the definition of "not the seller's doing", and a column added
  -- to the table without being added here is silently treated as the seller's.
  IF (to_jsonb(NEW) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                    - 'delivery_available' - 'status' - 'review_note' - 'reviewed_at'
                    - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible'
                    - 'brand_folded' - 'sold_quantity')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                    - 'delivery_available' - 'status' - 'review_note' - 'reviewed_at'
                    - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible'
                    - 'brand_folded' - 'sold_quantity') THEN
    -- 0554 (goods PT1b): ONE way out, a part take (goods partial plan §2.3). The answer door of goods PT1c confirms a deal of
    -- part of the stock and, in the same transaction, lowers quantity (and min_order with it, and clears a price that no
    -- longer means anything for what is left). That is the system's write, not the seller's: it keeps the approval when ALL
    -- hold, tested in this order, so a write of any other shape never reads listing_deals:
    --   the shape: nothing differs but the exempt columns and quantity, min_order, price, price_unit, price_text;
    --   the stock went down and is not 0, min_order is least(old min_order, new quantity), and the price is unchanged or
    --   cleared from one the door clears (a total, unstated or unit-less price, or a free-text one);
    --   a deal of this good was confirmed IN THIS TRANSACTION (now() is its start) for exactly the amount that went.
    -- The seller cannot write a confirmed deal, so their own edit of the quantity still goes back for review. The deal is
    -- read as the owner (0554 made this a definer): what the caller's row security hides cannot decide it.
    IF (to_jsonb(NEW) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'delivery_available' - 'status' - 'review_note' - 'reviewed_at'
                      - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible'
                      - 'brand_folded' - 'sold_quantity' - 'quantity' - 'min_order'
                      - 'price' - 'price_unit' - 'price_text')
       IS NOT DISTINCT FROM
       (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'delivery_available' - 'status' - 'review_note' - 'reviewed_at'
                      - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible'
                      - 'brand_folded' - 'sold_quantity' - 'quantity' - 'min_order'
                      - 'price' - 'price_unit' - 'price_text') THEN
      IF NEW.quantity > 0 AND NEW.quantity < OLD.quantity
         AND NEW.min_order = least(OLD.min_order, NEW.quantity)
         AND ((NEW.price IS NOT DISTINCT FROM OLD.price AND NEW.price_unit IS NOT DISTINCT FROM OLD.price_unit
               AND NEW.price_text = OLD.price_text)
              OR (NEW.price IS NULL AND NEW.price_unit = 'unstated' AND NEW.price_text = ''
                  AND ((OLD.price > 0 AND (OLD.price_unit IS NULL OR OLD.price_unit IN ('total', 'unstated')))
                       OR OLD.price_text <> ''))) THEN
        IF EXISTS (SELECT 1 FROM public.listing_deals d
                    WHERE d.listing_id = NEW.id AND d.state = 'confirmed' AND d.answered_at = now()
                      AND d.quantity = OLD.quantity - NEW.quantity) THEN
          RETURN NEW;
        END IF;
      END IF;
    END IF;
    NEW.status := 'pending';
    NEW.review_note := '';
    NEW.reviewed_at := NULL;
    NEW.reviewed_by := NULL;
  END IF;
  RETURN NEW;
END$fn$;
