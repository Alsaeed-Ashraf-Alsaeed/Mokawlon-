-- منصة مقاولون — 0430 (W2): a moderator who has made a deal with a person, on a property or a good and either way round, is
-- connected to them, and another moderator decides about them.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. Decision W (0165): a moderator does not decide a case they are part of. `accounts_related` is the one predicate that every door
-- deciding about a person asks: a suspension and its end (`account_suspend`, `account_unsuspend`), a verification
-- (`verification_decide`), a report, its restore and the queue that routes it away (`report_resolve`, `report_restore`,
-- `reports_routed_away`), a complaint (`complaint_conflict`), a review's takedown (`review_delete`), and `moderation_bars`. Its arms
-- were written before anything could change hands here: a job (the engagement), a review of one, a complaint or a report the
-- moderator filed, a quote the moderator made. 0396 (a property) and 0413 (a good) added the deal: an ad's owner says «تم الاتفاق مع
-- فلان», naming somebody who contacted the ad, and that person confirms it or declines. So a moderator who sold a flat to somebody, or
-- bought cement from them, could suspend them, decide their verification or take down a review about them, and no door asked.
--
-- WHICH DEALS. 0165's test for an arm: the TARGET must not be able to make it alone, or the bar is immunity for sale. A CONFIRMED deal
-- needs both: the owner proposed it naming the other, and the other accepted. So it counts EITHER WAY ROUND, as the engagement does:
-- the moderator as the ad's owner, or as the one who took it. Nothing else counts. A PROPOSED deal is the owner's act alone (a person
-- could name every moderator who ever asked about their ad), and a declined, withdrawn or voided one agreed nothing. A confirmed deal
-- stays confirmed: no door moves it, and 0424's `reopened_at` on a property's deal (the ad came back on the market) does not undo it:
-- the deal happened, and its taker still rates it. As every arm does, it reads what happened, whenever it happened.
--
-- BOTH TABLES. `property_deals` and `listing_deals` are one agreement on two kinds of ad, with one state type and the same two parties.
--
-- NOT HERE. A rating of a deal (`property_reviews`, `listing_reviews`) is written only on a confirmed deal of the same pair and points
-- at it by key, so an arm for it would read the same pairs. Contacting an ad (`advert_contacts`) is one tap by the side that asks: the
-- target could do it to every moderator's ad, so it stays under the conversation arm's «never» (0165). The arms too weak to bar on,
-- which a suspension records instead (`accounts_conflict_arms`), are unchanged.
--
-- WHAT IT COSTS. Each arm is one probe per direction on the index each table already has for the deal strip, `property_deals_pair`
-- and `listing_deals_pair` (owner_id, taker_id, …): equality on both leading columns, then the few rows of that pair filtered on the
-- state. No new index.
--
-- `accounts_related` is 0165's statement with ONE counted insertion, which the test applies to 0165's text (0301's method). Its grant
-- is restated as installed: nobody's but the owner's (every caller is a definer running as the owner, 0165).

CREATE OR REPLACE FUNCTION accounts_related(p_moderator uuid, p_subject uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_moderator = p_subject
      OR EXISTS (SELECT 1 FROM engagement_parties p
                  WHERE p.account_id = p_moderator AND p.counterparty_id = p_subject)
      OR EXISTS (SELECT 1 FROM reviews r
                  WHERE (r.rater_id = p_moderator AND r.subject_id = p_subject)
                     OR (r.rater_id = p_subject AND r.subject_id = p_moderator))
      OR EXISTS (SELECT 1 FROM complaints c
                  WHERE c.complainant_phone = (SELECT a.phone FROM accounts a
                                                WHERE a.id = p_moderator)
                    AND (c.against_id = p_subject
                         OR c.against_phone = (SELECT b.phone FROM accounts b
                                                WHERE b.id = p_subject)))
      OR EXISTS (SELECT 1 FROM reports rp
                  WHERE rp.reporter_id = p_moderator AND rp.reported_id = p_subject)
      OR EXISTS (SELECT 1 FROM applications ap JOIN requests q ON q.id = ap.request_id
                  WHERE ap.contractor_id = p_moderator AND q.customer_id = p_subject)
      -- 0430 (W2): a CONFIRMED deal on a property or a good, either way round. The owner proposed it naming the other and the
      -- other accepted it, so the target cannot make one alone; a proposal is the owner's act alone, and a refusal, a withdrawal or a
      -- void agreed nothing.
      OR EXISTS (SELECT 1 FROM property_deals d
                  WHERE d.state = 'confirmed'
                    AND ((d.owner_id = p_moderator AND d.taker_id = p_subject)
                      OR (d.owner_id = p_subject AND d.taker_id = p_moderator)))
      OR EXISTS (SELECT 1 FROM listing_deals d
                  WHERE d.state = 'confirmed'
                    AND ((d.owner_id = p_moderator AND d.taker_id = p_subject)
                      OR (d.owner_id = p_subject AND d.taker_id = p_moderator)))
$$;
-- As installed (0165): nobody's but the owner's. Every caller is a definer running as the owner, and a grant would hand any
-- signed-in caller the conflict graph in one call.
REVOKE ALL ON FUNCTION accounts_related(uuid, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
