-- Up Migration
-- منصة مقاولون — 0582 (legal issue 31e): a contractor's old address is answered a metered number of times per caller.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 12 Dec 2026: «31-fix them all». The audit's fifth point: the site's old contractor pages were
-- `/contractor/+9665…`, `legacy_slugs` keeps those addresses so a year-old link still lands (0170), and following one
-- answers a question about a phone number — «is this number a contractor's, and whose page is it» — as fast as anyone
-- cares to ask it. Nothing else in the read API maps a phone to a person (`contractor_directory` has no phone column), and
-- the owner's rule since 10 Nov is that people are reached through the app, not by number. 0170 and core's
-- `resolveContractor` both said it was unmetered and both said to meter it or retire it at cutover; this meters it, so an
-- old link still works for the person who has it and the set cannot be walked.
--
-- THE METER LIVES HERE, NOT IN THE ROUTES. Four doors reach a contractor's old address — the API's contractor page, its
-- reviews and its photos (core's resolveContractor), and H12's `/resolve` for a notification's `worker` target (core's
-- resolveTarget) — and the site's own server code calls resolveContractor in-process. A meter in each door is a meter the
-- next door forgets. So `slug_resolve` now REFUSES the `worker` entity, and the only way to that row is
-- `slug_resolve_worker`, which takes the caller's meter first: a door that forgets the meter fails loudly instead of
-- answering for free. Every other entity (listings, requests, properties, adverts) is answered by `slug_resolve` as
-- before: their old addresses are `{phone}__{date}` to the second, which a guess does not reach.
--
-- THE CEILING: 30 an hour and 100 a day for one caller (`rate_limit_take`, scope `legacy_worker_address`), keyed by what
-- the API names the caller — the address the request came from, an IPv6 address by its /64 (core's `callerKey`) — and
-- 'unnamed' for a caller that names none (the site's in-process calls, until they pass the visitor's address). A person
-- following an old link asks once and is sent to the page's own address, which costs nothing; 100 a day is far more than
-- any person follows and far less than walking the numbers needs. A refused take is not counted (`rate_limit_take`), and
-- the refusal comes BEFORE the lookup, so a refused caller learns nothing about the address they sent. The refusal is the
-- constraint `rate_limited`, which core turns into the route's 429.
--
-- The key is bounded here as well as in core: `rate_limits.key` allows 200 characters, and an address is never longer.

CREATE FUNCTION slug_resolve_worker(p_address text, p_caller text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE k text := left(coalesce(nullif(app_trim(p_caller), ''), 'unnamed'), 80);
BEGIN
  -- No address is no question: nothing to answer, so nothing to charge (a NULL old_slug matches no row anyway).
  IF p_address IS NULL THEN RETURN NULL; END IF;
  IF NOT rate_limit_take('legacy_worker_address', k, 30, interval '1 hour', 100) THEN
    RAISE EXCEPTION 'too many old contractor addresses asked by one caller'
      USING ERRCODE = 'P0001', CONSTRAINT = 'rate_limited';
  END IF;
  RETURN (SELECT entity_id FROM legacy_slugs WHERE entity = 'worker' AND old_slug = p_address);
END $$;
REVOKE ALL ON FUNCTION slug_resolve_worker(text, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION slug_resolve_worker(text, text) TO mokawlon_app;

-- 0170's lookup, the same for every entity but one. LANGUAGE plpgsql now, for the IF; still STABLE (it writes nothing),
-- still the owner's. ITS GRANT IS WRITTEN AGAIN BELOW, AND IT HAS TO BE: replacing a definer fires the event trigger
-- that takes the blanket grant back (`mokawlon_no_public_functions`, which names mokawlon_app too), so after CREATE OR
-- REPLACE the app had lost 0170's EXECUTE. Measured on a built database before this paragraph: proacl held the owner
-- alone, and every old listing, property, request and advert address would have answered 500.
CREATE OR REPLACE FUNCTION slug_resolve(p_entity notification_target, p_old_slug text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- No entity or no address names no row: the same NULL 0170's plain lookup answered.
  IF p_entity IS NULL OR p_old_slug IS NULL THEN RETURN NULL; END IF;
  IF p_entity = 'worker' THEN
    RAISE EXCEPTION 'a contractor''s old address is answered by slug_resolve_worker, which meters the caller'
      USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT entity_id FROM legacy_slugs WHERE entity = p_entity AND old_slug = p_old_slug);
END $$;
REVOKE ALL ON FUNCTION slug_resolve(notification_target, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION slug_resolve(notification_target, text) TO mokawlon_app;
