-- منصة مقاولون — a takedown stays in its owner's list: what a moderator hid after a report is still the owner's to see.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0377 tells the owner «أُخفي {what} بعد مراجعة بلاغ عليه.» and opens their list for its kind. But a takedown hides by
-- `deleted_at` (report_targets), and every owner read filtered `deleted_at`, so the list the notice opened did not
-- have the item in it: on both clients it was simply gone, as if the owner had deleted it. The owner, 8 Nov,
-- first-hand: "Show it read-only" — it stays in the owner's own list, read-only, marked «أُخفي بعد مراجعة بلاغ», and
-- nobody else sees it.
--
-- Which rows: one hidden by a report's takedown that has not been put back. A row's `deleted_at` says only that it is
-- gone, not who made it so: an owner's withdrawal writes it too, and that row stays out of the list. What tells them
-- apart is the report, and `reports` is the moderators' alone (reports_triage). So this door answers one question,
-- for the caller's own content only: is there a takedown, against THEM, of this row, whose time is the row's own
-- `deleted_at`? That equality is report_restore's own test of "still the hiding this report did" (0377). A row put back
-- has no `deleted_at`, and one hidden again by a later report matches that report.
--
-- It discloses nothing past the boolean: never the report, the reporter, the reason or the moderator's note. And it
-- answers only about a report against the caller (`reported_id`, which report_resolve checks is the content's owner,
-- `takedown_not_theirs`), so asked about anybody else's row it says false, whatever happened to it.
--
-- READ-ONLY needs nothing new: the row's own owner detail filters `deleted_at` (404), and every owner write door —
-- edit, flags, active, renew, withdraw, open/close — takes only a row with no `deleted_at`.
--
-- Cost: called only for the caller's own rows that have a `deleted_at`, inside the owner list's scan of its owner
-- index; each call is one probe of `reports_content` (kind, content_id). Portfolio is not here: a takedown there sets
-- `is_hidden`, and the owner's portfolio already lists hidden projects (readPortfolio, «مخفي عن الزوار»).

-- Up Migration

CREATE FUNCTION my_content_taken_down(p_kind report_kind, p_content uuid, p_hidden_at timestamptz) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM reports r
     WHERE r.kind = p_kind AND r.content_id = p_content
       AND r.took_down AND r.took_down_at = p_hidden_at
       AND r.reported_id = app_account_id())
$$;
COMMENT ON FUNCTION my_content_taken_down(report_kind, uuid, timestamptz) IS
  'TAKEDOWN-RO (0384; owner, 8 Nov: "Show it read-only"): whether the caller''s own row was hidden by a report''s '
  'takedown that still stands (its took_down_at is the row''s deleted_at, report_restore''s test). False for anybody '
  'else''s row. Never the report itself. The four owner lists call it to keep such a row, read-only.';
REVOKE ALL ON FUNCTION my_content_taken_down(report_kind, uuid, timestamptz) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION my_content_taken_down(report_kind, uuid, timestamptz) TO mokawlon_app;
