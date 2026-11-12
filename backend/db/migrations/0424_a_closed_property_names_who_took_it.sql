-- منصة مقاولون — «عقاراتي» says who took a closed property, and opens the chat it was agreed in.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner, 12 Nov 2026, first-hand: «when the user presses my properties and a property is taken, beside the sold status done
-- selling/renting add the name of the one who took it … then to check the messages press here, then redirect the user to that
-- messages page». The name and the thread are read by `myProperties` (core/src/property-write.ts) from the deal that CLOSED the ad.
--
-- WHY A COLUMN AND NOT A READ OF "THE LATEST CONFIRMED DEAL". Since 0401 an ad reopened after a confirmed deal can be confirmed again,
-- so the confirmed deals of one ad accumulate in its history. The latest of them is not always the one that closed the ad: an owner
-- can reopen a sold ad (G9, deal_status back to available) and later close it BY HAND from the menu, with nobody named. A read of
-- the latest confirmed deal would then tell the owner «تم مع فلان» about a person who took an EARLIER sale, which is false. So a
-- confirmed deal carries when its ad was reopened, and the deal that closed the ad is the confirmed one never reopened.
--
--   reopened_at   NULL while the deal is the one keeping its ad closed; set, once, when the ad leaves 'closed' by any path (the
--                 owner's switch, a repair). Only a confirmed deal has one. The rating is untouched by it: a reopened ad's deal
--                 stays 'confirmed' and its taker still rates it (0402/0406 read the state, never this column).
--
-- THE WRITER is a trigger on properties, beside the void trigger (0396), for the same reason: the transition is a row change any
-- path can make, and the doors are not the only path. It fires on the transition out of 'closed' only (the WHEN reads OLD and NEW),
-- so the edits of an already-reopened ad do not touch the deals. No `UPDATE OF` list, as 0396 says why: the WHEN is the guard.
--
-- NO NEW INDEX. The read is `WHERE property_id = $1 AND state = 'confirmed' AND reopened_at IS NULL` for one ad at a time, and
-- `property_deals_property_taker (property_id, taker_id, answered_at)` already leads with `property_id`; an ad's deals are a handful
-- (the propose meters bound them), so the filter runs over the rows of one ad. The trigger's UPDATE is served by the same index.
-- NOT UNIQUE ON PURPOSE: 0401 is the record of what a unique index on deals of one ad cost (a door that threw 23505, HTTP 500); the
-- read takes the newest such deal, and the invariant (at most one) is held by the live check of property_deal_answer and pinned by
-- this file's test, not enforced by an index that could throw out of a door.

-- Up Migration

ALTER TABLE property_deals ADD COLUMN reopened_at timestamptz;
ALTER TABLE property_deals ADD CONSTRAINT property_deals_reopened_confirmed CHECK (reopened_at IS NULL OR state = 'confirmed');
COMMENT ON COLUMN property_deals.reopened_at IS
  '0424: when the ad this confirmed deal closed was reopened (left deal_status closed). NULL while the deal is what keeps its ad closed; «عقاراتي» names that deal''s taker.';

-- What is already there: a confirmed deal stops closing its ad when the ad is no longer closed, or when a later confirmed deal closed
-- it again (the earlier one was reopened then). The time is unknown for those rows, so they are stamped with the migration's.
-- A row whose ad was reopened and then closed by hand cannot be told from one still closed by its deal: on the shared test
-- server only (nothing is live), and erased when the app ships.
UPDATE property_deals d SET reopened_at = now()
 WHERE d.state = 'confirmed' AND d.reopened_at IS NULL
   AND (NOT EXISTS (SELECT 1 FROM properties p WHERE p.id = d.property_id AND p.deal_status = 'closed')
        OR EXISTS (SELECT 1 FROM property_deals n
                    WHERE n.property_id = d.property_id AND n.state = 'confirmed'
                      AND (n.answered_at, n.id) > (d.answered_at, d.id)));

CREATE FUNCTION trg_properties_reopen_deals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE property_deals SET reopened_at = now()
   WHERE property_id = NEW.id AND state = 'confirmed' AND reopened_at IS NULL;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_properties_reopen_deals() IS
  '0424: an ad that left deal_status closed marks the confirmed deal that had closed it as reopened, so «عقاراتي» stops naming its taker. Fired by properties_reopen_deals; tells nobody.';
REVOKE ALL ON FUNCTION trg_properties_reopen_deals() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER properties_reopen_deals
  AFTER UPDATE ON properties
  FOR EACH ROW
  WHEN (OLD.deal_status = 'closed' AND NEW.deal_status IS DISTINCT FROM 'closed')
  EXECUTE FUNCTION trg_properties_reopen_deals();
