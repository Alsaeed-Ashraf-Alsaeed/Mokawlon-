-- Up Migration

-- 0371 — REPORT-HOLD, batch 2 (owner, 6 Nov, first-hand: "Keep the photos on a report"): the moderator SEES what 0370
-- keeps. O2's row (core's reportQueue and reportOf) reads the pictures held for each report on its page, and the site's
-- and the app's report cards draw them.
--
-- The read is the moderator's alone, as the report's is (reports_triage, 0190: app_is_moderator()), and only the app
-- role's: O2 is served by the API and by the site's server code, both as mokawlon_app; the worker and the read-only role
-- have no reason to read it and are given none. The columns a card draws and its order needs — never the upload key,
-- which opens nothing for a moderator and which the U-routes key on. Writes stay the definers' (0370).
CREATE POLICY report_held_photos_triage ON report_held_photos FOR SELECT TO mokawlon_app USING (app_is_moderator());
GRANT SELECT (report_id, image_url, held_at) ON report_held_photos TO mokawlon_app;
