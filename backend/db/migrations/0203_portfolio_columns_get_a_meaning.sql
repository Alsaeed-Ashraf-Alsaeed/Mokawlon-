-- منصة مقاولون — four portfolio columns stop being decoration.
--
-- ## OWNER DECISION, 14 September 2026 (YOUR-STEPS AP): "make them useful"
--
-- `contractor_portfolio.trade_ids`, `.city_id`, `.completed_on` and
-- `.project_value` have existed since 0030 with nothing on either side of them:
-- no writer anywhere, no reader that means anything. Three separate sessions
-- stopped to check whether they were an oversight. Asked whether they were
-- waiting for a feature or leftovers to drop, the owner said make them useful.
--
-- So each one gets a MEANING it did not have. Nothing writes them yet — the
-- write path is Phase D — and that is the point: a column with a defined meaning
-- is one a feature can be built onto, while a column with none is one the next
-- reader has to relitigate.
--
-- ## trade_ids AND city_id: THE PHOTOGRAPH'S OWN, OVERRIDING THE CONTRACTOR'S
--
-- They were a denormalisation of the account — a copy of `user.services` and the
-- contractor's city onto every photo — which is why they were both dead and
-- WRONG to filter on: a copy goes stale the moment a contractor edits their
-- trades or moves city, and `ideas.ts` measured the filter serving an empty
-- gallery for a trade 186 photos matched.
--
-- As an OVERRIDE they are neither. A contractor in Riyadh showing a job they did
-- in Jeddah; a plumber showing the tiling they also do. The account answers when
-- the photograph does not, and the photograph is allowed to disagree — which is
-- a fact a copy cannot express and is exactly what makes the column carry
-- something.
--
-- Empty array and NULL mean "this photograph does not say", and that is why the
-- default stays `'{}'`: the absence has to be distinguishable from a deliberate
-- "no trades", and it is not, so `'{}'` is defined here as deferring to the
-- account rather than as claiming none.
--
-- ## project_value: A UNIT, AND STILL NOT PUBLISHED
--
-- A bigint with no unit stated anywhere is why C3, C4 and C7 all withhold it —
-- `ideas.ts` says publishing it would be "a number whose meaning nobody has
-- settled". Settled here as HALALAS, matching `contractor_profiles.hourly_rate_minor`
-- and every other money column on this schema, with a CHECK that makes an
-- out-of-range value impossible rather than merely unlikely.
--
-- IT STAYS WITHHELD FROM PUBLIC SURFACES and that is not a contradiction. "Make
-- it useful" is a schema question — the column now means something and can be
-- written, read and summed. Whether a contractor's client wants the value of
-- their villa on a public page is a product question nobody has been asked, and
-- inventing an answer to it would be the opposite of what this migration is for.
--
-- ## completed_on
--
-- Already a `date` and already unambiguous; what it lacked was a reader. C4 and
-- C7 publish it when set, as of this change.
COMMENT ON COLUMN contractor_portfolio.trade_ids IS
  'The trades THIS photograph shows, overriding the contractor''s own list. '
  '''{}'' means the photograph does not say, and the account answers instead — '
  'not that it shows no trade. See 0203.';

COMMENT ON COLUMN contractor_portfolio.city_id IS
  'Where THIS work was done, overriding the contractor''s city. NULL means the '
  'photograph does not say. See 0203.';

COMMENT ON COLUMN contractor_portfolio.completed_on IS
  'When the work finished. A date, not a timestamp: a contractor states a month, '
  'not an instant.';

COMMENT ON COLUMN contractor_portfolio.project_value IS
  'The project''s value in HALALAS, as hourly_rate_minor is. Withheld from every '
  'public surface — the unit is settled, the disclosure is not. See 0203.';

-- ## THE CEILING, WHICH IS THE HALF THE UNIT NEEDS
--
-- `contractor_portfolio_project_value_check` already said `>= 0` and said nothing
-- above — which is no constraint at all on a bigint, and is precisely the state
-- that let the unit stay unsettled. A hundred million riyals in halalas is wide
-- enough for any real project and narrow enough that a value entered in RIYALS by
-- mistake is REFUSED rather than silently shown a hundredfold too small.
--
-- That last part is the reason for a ceiling rather than a comment: halalas and
-- riyals differ by exactly the factor a reader cannot see, so the wrong unit
-- produces a plausible number. The bound is what makes it implausible.
ALTER TABLE contractor_portfolio
  DROP CONSTRAINT contractor_portfolio_project_value_check;
ALTER TABLE contractor_portfolio
  ADD CONSTRAINT contractor_portfolio_project_value_check
  CHECK (project_value IS NULL OR (project_value >= 0 AND project_value <= 10000000000));

-- `city_id` ALREADY references `cities` — `contractor_portfolio_city_id_fkey`,
-- since 0030. A first draft of this migration added it again on the assumption
-- that a column nothing writes would not have been constrained, and the ALTER
-- was refused. Nothing to do, recorded so the next reader does not re-derive it:
-- the column was dead, not unguarded.
