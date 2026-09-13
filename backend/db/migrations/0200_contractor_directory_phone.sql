-- منصة مقاولون — the contractor directory carries the contractor's phone.
--
-- ## OWNER DECISION, 14 September 2026 (YOUR-STEPS AQ)
--
-- Asked: "is a contractor's phone public?" Answered: yes.
--
-- The migration had built the opposite. `contractor_directory` selected no phone
-- column, `ContractorDetail` declared no phone field, and C2 accepted the legacy
-- `/contractor/+9665…` address only to 301 it away — a withhold-and-lead-gate
-- design, with C9 as the only route to a number. The live site does the reverse
-- and always has: the number is on the profile, in the call button, in the
-- structured data, and the page's own URL is built from it.
--
-- The owner chose the live design. This is the column that makes it possible.
--
-- ## WHY `accounts.phone` AND NOT `contractor_profiles.contact_phone`
--
-- Both exist, and on any other surface the difference is the whole argument —
-- `listing-detail.ts` refuses in capitals to fall back from a seller's published
-- `contact_phone` to the number they log in with, because a credential is not an
-- advertisement.
--
-- A CONTRACTOR HAS ONLY ONE NUMBER TODAY. `contact_phone` and `whatsapp_phone`
-- are on `contractor_profiles` and NOTHING WRITES THEM — the ETL's contractor
-- loader never names either, and the Firestore source has a single phone per
-- user, which is also that user's document key. So they are dead columns of
-- YOUR-STEPS AP's kind, and a contractor's only number is `accounts.phone`.
--
-- The decision therefore reaches `accounts.phone` directly and says so, rather
-- than reaching it through a fallback that would read as the pattern refused
-- elsewhere. When something writes `contact_phone`, THAT becomes the published
-- number and this view is where the coalesce goes — one place, and the seller
-- rule stays untouched because it is a different question about a different
-- person.
--
-- ## WHAT THIS DOES NOT DO
--
-- It does not put the phone on the BOARD. `contractors.ts` (C1) selects its own
-- column list from this view and is not changed: a list endpoint returns many
-- rows per request, so publishing a number there is a bulk-harvest surface in a
-- way a detail page is not. A card links to the profile and the profile carries
-- the number. The owner was asked whether the phone is public, not whether it
-- should be downloadable fifty at a time.
--
-- It does not change the ADDRESS either. The slug stays canonical and
-- `/contractor/{phone}` keeps 301-ing to it. "The phone is public" and "the phone
-- is the URL" are separable and only the first was asked; AQ records the second
-- as reversible on a word.
DROP VIEW IF EXISTS contractor_directory;
CREATE VIEW contractor_directory WITH (security_invoker = true) AS
  SELECT a.id, a.slug, a.name, a.name_folded, a.image_url, a.about_me,
         a.city_id, a.region_id, a.verification_status, a.nafath_verified_at,
         a.created_at, a.search,
         -- The contractor's business contact. Public by the decision above.
         a.phone,
         p.is_available, p.rating_count, p.rating_avg, p.rating_score,
         p.avg_response_minutes, p.hourly_rate_minor, p.hourly_rate_text
    FROM accounts a
    JOIN contractor_profiles p ON p.account_id = a.id
   WHERE a.deleted_at IS NULL AND NOT a.is_canary
     -- THE TWO-COLUMN OVERLOAD, not the row form, and the difference is a
     -- grant. `account_is_suspended(a)` passes the whole row, which needs
     -- SELECT on every column of `accounts` — so the first column hidden
     -- from `mokawlon_app` made this view answer "permission denied for
     -- table accounts" despite naming eighteen columns and not that one.
     -- Carried verbatim from `0030_contractors.sql`: this view is being
     -- REPLACED, and a predicate that survives by being retyped is one that
     -- can be retyped wrongly.
     AND NOT account_is_suspended(a.suspended_at, a.suspended_until);

GRANT SELECT ON contractor_directory TO mokawlon_app, mokawlon_ro;
