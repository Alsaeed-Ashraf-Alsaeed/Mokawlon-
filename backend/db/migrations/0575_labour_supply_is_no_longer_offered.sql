-- Up Migration
-- منصة مقاولون — 0575 (legal issue 19): a project type or a trade the app no longer offers cannot be asked for again, so «توفير عمالة» and «عامل» leave.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The owner, 11 Dec 2026, first-hand (legal audit of 7 Dec, issue 19): «delete it yes», to deleting the project type «توفير عمالة»
-- (`labourHire`), retiring the trade «عامل», and matching «مصنعي» to the construction types instead. The rules read first: Labour Law
-- art. 39 (a worker works for his own employer, not for others and not on his own account), and the ministry's notice of 16 Sep 2026
-- (establishments fined for providing labour services without a licence, «سواءً بصورة مباشرة أو غير مباشرة», through websites and
-- apps among them; decision 112377). A category the app itself offers, asking how many workers and how many hours a day, is that
-- service. A private chat between two people is not the platform's offer, and stays the users' responsibility.
--
-- ## What
--
-- 1. `project_types.retired` and `trades.retired`. Rows are KEPT: a project, a profile or an ad that holds one still reads, with its
--    label. WHAT IS RETIRED IS NOT THIS MIGRATION'S, as in 0574: the reference seed writes the flags (seeds/gen-seeds.mjs), and the deploy
--    applies it right after the migrations. A type is retired when the app's catalogue says `offered: false` (project_schema.dart: today
--    `labourHire`, and `cleaningPest`, split in two on 20 Nov 2026); a trade when `service_icons.dart` (the canonical list, which keeps the
--    icon of a trade somebody holds) names it and `jobs` (data.dart, what every picker offers) no longer does (today «عامل»).
-- 2. A PERSON's write that ASKS for one is refused (23514), by name:
--    * `requests_type_offered`: a project created of a retired type, an edit of one (an edit is a new row, 0511, so it is an INSERT
--      too), or a project's type changed to one;
--    * `contractor_trades_offered`, `request_trades_offered`, `sponsored_ad_trades_offered`: a retired trade written to a profile, a
--      project or an ad. Each of the three is replaced whole by its door (me.ts `setServices`, 0511's `request_replace`, 0347's ad
--      edit), so a held one is refused on the next save too: the app leaves a trade it no longer offers out of what it sends.
--    The write doors name both before they write (core request-write.ts, ad-write.ts, me.ts: `project_type_retired`,
--    `trade_retired`), so the app never meets these triggers: they hold the rule under the doors, for the day a door forgets one.
--
-- WHOSE WRITE IS ASKED: a person's (`app_account_id()` is set), as in 0574. Not the owner's own writes (a migration, an operator, a
-- test's fixture), and not the loader's or the demo seed's (ETL mode: they write what was held, not what is asked for now).
--
-- WHAT IS NOT ASKED: a status. A project already of a retired type keeps every flow it is in (a review, an approval, a reopen, a hire
-- undone, a closing): refusing the move to «open» would leave a hire that cannot be undone. Nothing new can be of one, which is the
-- owner's decision, and the shared server's data is erased when the app ships.

ALTER TABLE project_types ADD COLUMN retired boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN project_types.retired IS
  'True for a type the app''s catalogue no longer offers (offered: false): kept for the projects that hold it, refused for a new one (0575). Written by the reference seed.';
ALTER TABLE trades ADD COLUMN retired boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN trades.retired IS
  'True for a trade service_icons.dart names and jobs (data.dart) no longer offers: kept for the rows that hold it, refused when written again (0575). Written by the reference seed.';

-- ---------------------------------------------------------------------------------------
-- A project of a retired type
-- ---------------------------------------------------------------------------------------
CREATE FUNCTION trg_requests_type_offered() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NULL OR app_is_etl() THEN RETURN NEW; END IF;
  -- An UPDATE that leaves the type as it was asks nothing: only a type being chosen is.
  IF TG_OP = 'UPDATE' AND NEW.project_type_key IS NOT DISTINCT FROM OLD.project_type_key THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM project_types t WHERE t.key = NEW.project_type_key AND t.retired) THEN
    RAISE EXCEPTION 'a project of a type the app no longer offers: %', NEW.project_type_key
      USING ERRCODE = '23514', CONSTRAINT = 'requests_type_offered', DETAIL = 'project_type_retired';
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_requests_type_offered() IS
  'Refuses a person''s project created of, edited as, or changed to a type the app no longer offers (0575, legal issue 19).';
REVOKE ALL ON FUNCTION trg_requests_type_offered() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER requests_type_offered
  BEFORE INSERT OR UPDATE OF project_type_key ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_requests_type_offered();

-- ---------------------------------------------------------------------------------------
-- A retired trade on a profile, a project or an ad
-- ---------------------------------------------------------------------------------------
-- One function for the three tables: each has `trade_id`, and the refusal is named after the table that fired it.
CREATE FUNCTION trg_trade_offered() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF app_account_id() IS NULL OR app_is_etl() THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.trade_id IS NOT DISTINCT FROM OLD.trade_id THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM trades t WHERE t.id = NEW.trade_id AND t.retired) THEN
    RAISE EXCEPTION 'a trade the app no longer offers: %', NEW.trade_id
      USING ERRCODE = '23514', CONSTRAINT = TG_TABLE_NAME || '_offered', DETAIL = 'trade_retired';
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_trade_offered() IS
  'Refuses a person''s write of a trade the app no longer offers to a profile, a project or an ad, named <table>_offered (0575, legal issue 19).';
REVOKE ALL ON FUNCTION trg_trade_offered() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER contractor_trades_offered
  BEFORE INSERT OR UPDATE OF trade_id ON contractor_trades
  FOR EACH ROW EXECUTE FUNCTION trg_trade_offered();
CREATE TRIGGER request_trades_offered
  BEFORE INSERT OR UPDATE OF trade_id ON request_trades
  FOR EACH ROW EXECUTE FUNCTION trg_trade_offered();
CREATE TRIGGER sponsored_ad_trades_offered
  BEFORE INSERT OR UPDATE OF trade_id ON sponsored_ad_trades
  FOR EACH ROW EXECUTE FUNCTION trg_trade_offered();
