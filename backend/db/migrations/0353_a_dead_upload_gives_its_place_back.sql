-- منصة مقاولون — a complaint's upload that can no longer finish gives its place back (SITE-INTAKE-b; rev11's FEATURE
-- REVIEW 13, SI-a).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE DEFECT. A case holds five files, and `complaint_attach` (0278) caps every row it has signed, pending or completed:
-- it takes the lowest ordinal with no row. A row whose PUT never arrived stays pending until the worker's sweep
-- (`complaint_evidence_stale`, rows older than an hour, every five minutes), though its signature died after ten
-- (PUT_SECONDS, backend/api/src/s3-store.ts). Meanwhile the uploaders count what is left from the case's listed
-- documents, completed rows only. Measured by rev11 at 1280: three PNGs, the second PUT dropped; the page said «4
-- متبقية», the door took three of the next four and refused the fourth `too_many_files`, and every later try was
-- refused under «1 متبقية», after a sentence that said to try again. Five dropped PUTs closed a case to documents for
-- an hour while the page said «5 متبقية».
--
-- THE CHANGE. A pending row stops holding its place once its signature can no longer be used, and the case says how
-- many places are left by the set the door caps:
--   * `complaint_evidence_signature_life()`: fifteen minutes, the ten the signature lives and five for a PUT begun
--     inside them to arrive. Held above PUT_SECONDS by backend/api's evidence test, which reads both.
--   * `complaint_evidence_dead(case, phone)`: the pair's pending rows older than that, and their objects. Q6a asks it
--     before it signs, removes each object from the store, and only then
--   * `complaint_evidence_release(case, phone, ordinal)` forgets the row, the sweep's two steps in the sweep's order:
--     an object that outlived its row would be outside everything. A late PUT under the dead signature cannot land
--     afterwards (the store refuses an expired signature), and Q6b compares the store's bytes and type with the row
--     it completes, so a reused place cannot take an old file unseen.
--   * `complaint_evidence_slots_left(case, phone)`: five less the rows the door counts, completed or still able to
--     finish. The tracked case carries it as `slotsLeft`, a count sent only to the pair that filed it.
-- The worker's hourly sweep stays: it frees a place nobody asks for again.
--
-- Every database today is built from empty; the functions are new and meet no rows.

CREATE FUNCTION complaint_evidence_signature_life() RETURNS interval
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT interval '15 minutes' $$;

-- Q6a, before the door: this pair's files whose signature died unfinished. No row for any other pair.
CREATE FUNCTION complaint_evidence_dead(p_case text, p_phone text)
RETURNS TABLE(ordinal int, object_path text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.ordinal::int, e.object_path FROM complaint_evidence e
   WHERE e.complaint_id = complaint_open(p_case, p_phone)
     AND e.completed_at IS NULL AND e.at < now() - complaint_evidence_signature_life()
   ORDER BY e.ordinal
$$;

-- And once its object is gone from the store, its row. Only a pending row past its life, only the pair's: true when it
-- forgot the row, false otherwise, and false to any other pair, which tells a stranger nothing. The guard (0278) lets
-- a pending row go and keeps every completed one.
CREATE FUNCTION complaint_evidence_release(p_case text, p_phone text, p_ordinal int)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  DELETE FROM complaint_evidence e
   WHERE e.complaint_id = complaint_open(p_case, p_phone) AND e.ordinal = p_ordinal
     AND e.completed_at IS NULL AND e.at < now() - complaint_evidence_signature_life();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END $$;

-- What is left of the five, by the set `complaint_attach` caps: every row but a pending one past its life, which the
-- next signature frees. NULL for any other pair.
CREATE FUNCTION complaint_evidence_slots_left(p_case text, p_phone text)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 5 - (SELECT count(*)::int FROM complaint_evidence e
               WHERE e.complaint_id = o.id
                 AND (e.completed_at IS NOT NULL OR e.at >= now() - complaint_evidence_signature_life()))
    FROM (SELECT complaint_open(p_case, p_phone) AS id) o
   WHERE o.id IS NOT NULL
$$;

REVOKE ALL ON FUNCTION complaint_evidence_dead(text, text), complaint_evidence_release(text, text, int),
  complaint_evidence_slots_left(text, text)
  FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_evidence_dead(text, text), complaint_evidence_release(text, text, int),
  complaint_evidence_slots_left(text, text)
  TO mokawlon_app;
