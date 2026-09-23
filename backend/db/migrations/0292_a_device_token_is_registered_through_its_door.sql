-- Up Migration

-- 0292 — batch 49 (mokawlon-c8's tidy-up on 48): the push-token doors are the only writers.
--
-- Measured by c8 as a contractor through the app role: the direct INSERT/DELETE 0160 granted
-- bought nothing but exceeding the twenty-token cap on one's OWN list — the primary key on the
-- token refuses another account's token, RLS makes a foreign DELETE a no-op, UPDATE was never
-- granted. Housekeeping, not identity; revoked for consistency, so the cap is a property of
-- the data rather than of one route, as this migration has done for every door since 0273.
--
-- And the token is a SECRET: `push_token_register` moves a device to whoever presents its
-- token (a phone that changed hands must move, or its new owner reads the old owner's
-- notifications), which makes the token a bearer credential for a device's notification
-- stream. It must never reach a log line, an error body, a crash report or an analytics
-- payload; `mokawlon_ro` cannot read it (0160), and the API prints none.

REVOKE INSERT, DELETE ON push_tokens FROM mokawlon_app;
UPDATE app_write_surface
   SET ins = false, del = false,
       why = why || ' — since 0292 written only through push_token_register / push_token_forget'
 WHERE table_name = 'push_tokens';
