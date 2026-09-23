-- Up Migration

-- 0291 — batch 48 (N3): the shelf's cap refuses by name. `trg_ideabooks_cap` (0150) raised
-- «twenty books is the shelf» as words; core maps `shelf_full` now. Body otherwise 0150's.

CREATE OR REPLACE FUNCTION trg_ideabooks_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF (SELECT count(*) FROM ideabooks WHERE account_id = NEW.account_id) >= 20 THEN
    RAISE EXCEPTION 'a shelf holds twenty books' USING ERRCODE = '23514', CONSTRAINT = 'shelf_full';
  END IF;
  RETURN NEW;
END $$;
