-- Up Migration
-- A listed moderator's replayed refresh token is reuse, while the owner's switch is open (A5b; gen4's review of A5, finding F1).
--
-- WHAT 0403 LEFT. session_rotate forgives a refresh token that has just been replaced (a retry after a lost response, two requests
-- that expired together) by minting a SIBLING instead of calling it theft, but never for a sign-in that would make a MODERATOR: it
-- asks whether the family holds a live ELEVATION (0020: "a sibling is a moderator the moment it exists"), and a replay there is
-- `reuse` — every live row of the family is revoked and the account is told. With the switch open (0403) a listed moderator is a
-- moderator with NO elevation row, so that question answers "no" and the replay of a moderator's token is forgiven again: the
-- alarm a thief's replay sets off is gone for the very accounts it was built for. (gen4 RAN it: an elevated family on a closed
-- switch, replayed: reuse, family revoked; a listed moderator with no elevation: closed switch, a sibling that is not a
-- moderator; OPEN switch, a sibling that IS one.) No new power for a thief who already holds the token, which is why it was
-- rated low; what is lost is the alarm, and the owner's decision does not ask for that to go.
--
-- WHAT THIS DOES. The question grows by one OR: the family holds a live elevation (as before), OR the switch is open and this
-- account is a listed, un-revoked moderator — the two cases where a sibling would be a moderator. The switch is read exactly as
-- app_is_moderator() reads it (0403): only an explicit JSON false opens it, so a database with no such row, or a row that says
-- true, forgives exactly what it forgave before. Nothing else in the function moves: its text is 0020's with ONE block inserted,
-- between comments that name 0405, and the test strips the block from the installed prosrc and compares the rest to 0020's text
-- (0301's method). The names inside the block are schema-qualified: the function pins search_path = public without pg_temp, and
-- this block must not add a reader that a temporary table of the same name could stand in for.
--
-- THE COST, stated once, and already paid by an elevated moderator: while the switch is open, a listed moderator's token replayed
-- inside the thirty seconds (a retry after a lost response, a second tab that did not wait for the first) signs that moderator
-- out and is reported to them, instead of minting a sibling. They sign in again with a WhatsApp code. A refresh with the CURRENT
-- token is untouched, and so is everyone who is not listed (or whose row is revoked).
--
-- Grants restated, because the event trigger revokes a replaced definer's grants: the app role alone may call it, as 0020 gave
-- it (not PUBLIC, not the worker, not the read-only role).

CREATE OR REPLACE FUNCTION public.session_rotate(p_presented bytea, p_next bytea,
                               p_app_build int DEFAULT NULL,
                               p_user_agent text DEFAULT NULL,
                               p_ip inet DEFAULT NULL)
RETURNS TABLE (outcome text, session_id uuid, account_id uuid, valid_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE parent sessions%ROWTYPE; forgiven boolean;
BEGIN
  IF p_presented IS NULL OR p_next IS NULL THEN
    RAISE EXCEPTION 'a refresh presents one token and brings the next' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO parent FROM sessions s WHERE s.refresh_hash = p_presented FOR UPDATE;
  IF NOT FOUND THEN
    outcome := 'unknown';
    RETURN NEXT; RETURN;
  END IF;
  -- A sibling retired because another was used is not merely ended. An honest
  -- client keeps one token — the app its single-flight result, a browser the
  -- one the web tier's per-family single flight hands every request (README;
  -- without that flight, responses landing out of order could leave a browser
  -- holding the loser, `mokawlon-2f`) — so only a second holder of the parent
  -- presents the sibling that lost. It falls through to reuse below: the one
  -- moment the database can see two holders (`mokawlon-e6`).
  IF parent.revoked_at IS NOT NULL AND parent.revoked_reason <> 'superseded' THEN
    outcome := 'revoked';
    RETURN NEXT; RETURN;
  END IF;
  IF parent.expires_at <= now() THEN
    outcome := 'expired';
    RETURN NEXT; RETURN;
  END IF;
  IF parent.revoked_at IS NOT NULL OR parent.replaced_by IS NOT NULL THEN
    IF parent.revoked_at IS NULL THEN
      SELECT count(*) < 3
             AND bool_and(c.replaced_by IS NULL AND c.revoked_at IS NULL)
             AND min(c.created_at) > now() - interval '30 seconds'
        INTO forgiven
        FROM sessions c WHERE c.rotated_from = parent.id;
    END IF;
    IF NOT coalesce(forgiven, false)
       OR EXISTS (SELECT 1 FROM moderator_elevations e
                   WHERE e.family_id = parent.family_id AND e.revoked_at IS NULL
                     AND e.expires_at > now())
       /* 0405 (A5b, the owner's switch, 12 Nov 2026): with the code off, a listed moderator's sibling is a moderator with no elevation row */
       OR (COALESCE((SELECT c.value -> 'required' = 'false'::jsonb FROM public.app_config c WHERE c.key = 'moderator_second_factor'), false)
           AND EXISTS (SELECT 1 FROM public.moderators m WHERE m.account_id = parent.account_id AND m.revoked_at IS NULL))
       /* 0405 end */ THEN
      UPDATE sessions s SET revoked_at = now(), revoked_reason = 'reuse'
       WHERE s.family_id = parent.family_id AND s.revoked_at IS NULL;
      outcome := 'reuse';
      account_id := parent.account_id;
      RETURN NEXT; RETURN;
    END IF;
  END IF;
  INSERT INTO sessions AS s (account_id, family_id, refresh_hash, rotated_from, platform,
                             app_build, user_agent, ip, expires_at)
  VALUES (parent.account_id, parent.family_id, p_next, parent.id, parent.platform,
          coalesce(p_app_build, parent.app_build), p_user_agent, p_ip, parent.expires_at)
  RETURNING s.id INTO session_id;
  -- The first rotation links the parent; a sibling leaves the link where it was.
  UPDATE sessions s SET replaced_by = coalesce(s.replaced_by, session_id), last_used_at = now()
   WHERE s.id = parent.id;
  -- Using this token proves which of its parent's successors the client holds,
  -- so the others that were never used are duplicates.
  UPDATE sessions s SET revoked_at = now(), revoked_reason = 'superseded'
   WHERE s.rotated_from = parent.rotated_from AND s.id <> parent.id
     AND s.replaced_by IS NULL AND s.revoked_at IS NULL;
  outcome := 'rotated';
  account_id := parent.account_id;
  valid_until := parent.expires_at;
  RETURN NEXT;
END $$;

REVOKE ALL ON FUNCTION session_rotate(bytea, bytea, int, text, inet) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION session_rotate(bytea, bytea, int, text, inet) TO mokawlon_app;
