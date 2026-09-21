-- منصة مقاولون — two guards the property board was written to have and never had.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- G7 (plan §5). `properties` has existed since 0080 and only the ETL has ever written it.
-- Before a person can make one, two rules that are WRITTEN DOWN IN THIS SCHEMA have to
-- actually run. Both were measured against the live catalogue, not read off the source.
--
-- ## 1. THE NAFATH GUARD HAS NO TRIGGER. IT HAS NEVER RUN.
--
--     SELECT … FROM pg_trigger WHERE tgfoid = 'trg_property_nafath'::regproc
--     →  NO TRIGGER AT ALL
--
-- 0080 defines `trg_property_nafath` — twenty lines of it, with a comment explaining why it
-- must be SECURITY DEFINER — and ends: «Attached in 0170, once `app_config` exists.» 0170
-- created `app_config` and never attached it. So النظام, المادة الثامنة/٢ — identity asserted
-- by the state before an advertisement may be published — is a function nothing calls.
--
-- It was invisible because every instrument pointed at the FUNCTION. `schema-audit` names
-- `trg_property_nafath` in the list of definers that are allowed to exist, and that list is
-- satisfied by the function being there; nothing asked whether a trigger uses it. This is
-- batch 22's lesson with the sign flipped — that was a guard whose body could not fire, this
-- is a guard body with nothing to fire it — so the same answer applies: the test asserts the
-- TRIGGER, and a mutant that drops it must red.
--
-- BEFORE INSERT ONLY, and that is the ported rule rather than a simplification.
-- `firestore.rules:1996` puts `publisherIdentityOk()` on `allow create` and NOT on
-- `allow update`: the requirement is about publishing an advertisement, and the three update
-- branches (a view bump, the author pausing, an admin deciding) are not that. It also has to
-- be INSERT here for a reason Firestore did not have: `app_is_etl()` is
-- `session_user = 'mokawlon_owner' AND app_role() = 'etl'`, so a SECURITY DEFINER door is NOT
-- exempt — on UPDATE this guard would refuse `property_review` (the moderator's own decision)
-- and `property_licence_sweep` (the worker's) for any owner who is not verified. Turning the
-- switch on would freeze every existing advertisement in place, which is not what it means.
--
-- ## 2. A PROPERTY TYPE AND AN OFFER THAT DISAGREE
--
-- `property_type_offers` says which offers each of the 45 types may be advertised under —
-- 384 rows of it — and NOTHING REFERENCES IT. `(property_type, offer_type)` had no constraint
-- of any kind, so a plot of land could be offered as a hotel night and a villa as `wanted`
-- land. Exactly the hole 0239 closed for `listings`, in the table next to it, and the board's
-- filters are built on that pair, so the rows would be real and filed where nobody looks.
--
-- NOT the foreign key the plan names, and this time the reason is short: `properties` has no
-- `migrated` flag and `moderation_status` has no `migrated` value, so there is no exemption to
-- write a foreign key around — an ETL row either satisfies the pairs or refuses the load. The
-- plan says the production collection is empty, and I cannot verify that from here (the export
-- is not in this repository and production is not to be queried), so a foreign key would be a
-- bet on somebody else's count settled on load day. A trigger with `app_is_etl()` admits the
-- legacy rows and holds every new one to the rule. When the load has run and the pairs are
-- known, this becomes the foreign key §4 asks for.

-- Up Migration

-- ---------------------------------------------------------------------------------------
-- 1. The guard 0080 wrote and 0170 forgot
-- ---------------------------------------------------------------------------------------
-- The function is 0080's, unchanged. Only the trigger is new.
CREATE TRIGGER property_nafath
  BEFORE INSERT ON properties
  FOR EACH ROW EXECUTE FUNCTION trg_property_nafath();

-- ---------------------------------------------------------------------------------------
-- 2. The offer has to be one the property type is advertised under
-- ---------------------------------------------------------------------------------------
CREATE FUNCTION trg_property_offer_fits_type() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- The ETL loads what the old app wrote, and the old app had no such rule.
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM property_type_offers o
                  WHERE o.type_key = NEW.property_type AND o.offer_key = NEW.offer_type) THEN
    RAISE EXCEPTION '% is not advertised as %', NEW.property_type, NEW.offer_type
      USING ERRCODE = '23514', CONSTRAINT = 'property_offer_fits_type';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER property_offer_fits_type
  BEFORE INSERT OR UPDATE OF property_type, offer_type ON properties
  FOR EACH ROW EXECUTE FUNCTION trg_property_offer_fits_type();
