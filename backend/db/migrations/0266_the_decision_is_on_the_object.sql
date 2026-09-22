-- Up Migration

-- 0266 — the decisions travel with the objects they are about (mokawlon-c8, batch 36).
--
-- 0265's header recorded two of Elsaid's decisions on 0264's announcement — the exclusions
-- come before the page of twelve, and the five-trade cap is the schema's — because 0264 is
-- applied and checksum-locked. But the reader who meets the fan-out reads 0264, or the
-- installed function through `\df+`, and neither reaches 0265's header. The object is not
-- locked: `COMMENT ON FUNCTION` puts the decision on the thing itself, the way batch 19d put
-- a policy caveat in `COMMENT ON POLICY`. Same for the decline rule on `application_round`,
-- confirmed by Elsaid 2026-09-23 as shipped (a decline by EITHER side closes the round —
-- c8 built the separating case: a contractor who declined 30,000 cannot accept it later;
-- the customer re-offers with a fresh counter).

COMMENT ON FUNCTION request_review(uuid, request_status, text) IS
  'The moderator''s decision on a project (0264). Approval clears the note, stamps published_at once, '
  'tells the customer, and on FIRST publication announces the project to up to 25 contractors: the '
  'project''s trades (at most 5 — request_trades_ordinal_check is 1..5, so LIMIT 5 is defence in depth '
  'and has no test), 12 newest per trade, once each, in the project''s city or every city of its '
  'region or anywhere. DECIDED (Elsaid, 2026-09-23): the exclusions — the customer, is_available=false, '
  'not live, a blocked pair — apply BEFORE the page of twelve is taken. Firebase paged first and '
  'filtered after, so a trade whose twelve newest were unavailable announced to nobody; here it '
  'reaches the twelve behind them (pinned in 0264_a_project_is_reviewed.test.mjs). The customer''s '
  'decision notice and first-publication-only are decisions too, not parity.';

COMMENT ON FUNCTION application_round(uuid, round_kind, numeric, integer, text) IS
  'One round of a quote''s negotiation (0262, 0263, 0265). An acceptance answers the OTHER side''s '
  'latest counter and records that counter''s price and duration; it carries no number of its own '
  '(a differing one is refused: accept_carries_no_number). DECIDED (Elsaid, 2026-09-23): a decline by '
  'EITHER side closes the round — an acceptance after any decline is refused (accept_answers_counter) '
  'until a fresh counter reopens it, so a party who declined a number cannot take it later; the '
  'other side re-offers.';
