-- منصة مقاولون — what a live property's public page needs and the app role cannot read.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- Batch 5e moves the website's property page onto Postgres. Two things on that page
-- are not reachable by `mokawlon_app` through `properties_live`:
--
--   1. THE ADVERTISER'S NAME. REGA's advertising rules require the advertiser named
--      beside the advert, and the Firestore page prints it. On Postgres it is
--      `accounts.name`, and `accounts_read` admits an owner who is not a contractor
--      to nobody but themselves.
--   2. THE LISTING'S FIRESTORE ID (`properties.legacy_key`, which the loader fills
--      with the document id). Until the write flip, saving a property, reporting it
--      and counting its views still write Firestore, keyed by that id. The ids are
--      Firestore's auto-ids — the app writes with `.add()`, the website with
--      `doc(collection(...)).id` — and they are in every property URL today, so this
--      publishes nothing new. `legacy_key` stays ungranted as a column.
--
-- ## The shape
--
-- One definer each, answering only for a row `properties_live` shows. The view is
-- read as the owner, so row security is not what bounds it: the view's own seven
-- conditions are — approved, active, not closed, not deleted, unexpired, licence
-- unlapsed, owner visible. An id that is not live answers NULL, the same as an id
-- that is nobody, so neither separates a hidden advert from a missing one.
--
-- `property_firestore_id` exists for the window between the read flip and the write
-- flip, and is dropped at decommission.

CREATE FUNCTION property_advertiser_name(p_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.name FROM properties_live p JOIN accounts a ON a.id = p.owner_id
   WHERE p.id = p_id
$$;
COMMENT ON FUNCTION property_advertiser_name(uuid) IS
  'The name REGA requires beside a LIVE property advert (0215). NULL for anything not on properties_live.';

CREATE FUNCTION property_firestore_id(p_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.legacy_key FROM properties p
   WHERE p.id = p_id AND EXISTS (SELECT 1 FROM properties_live l WHERE l.id = p.id)
$$;
COMMENT ON FUNCTION property_firestore_id(uuid) IS
  'A LIVE property''s Firestore document id, for the writes that stay on Firestore until the write flip (0215). Drop at decommission.';

-- After the CREATEs: the event trigger revokes a new definer from everyone first.
REVOKE ALL ON FUNCTION property_advertiser_name(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION property_firestore_id(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_advertiser_name(uuid) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION property_firestore_id(uuid) TO mokawlon_app;
