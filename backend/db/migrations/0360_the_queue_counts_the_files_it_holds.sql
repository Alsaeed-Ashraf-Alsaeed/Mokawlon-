-- Up Migration

-- 0360 — the moderator's queue counts the files the case holds (EVIDENCE-COUNT, logged in PARITY-COMPLAINTS).
--
-- 0277 made a file two moments, signed then completed, and said "only completed rows are evidence"; Q8 lists both,
-- marked, and serves only a completed one. But `complaint_queue` (0130) still counted every row, so Q7's
-- `evidenceCount`, which both clients print as «N مرفق» in the case's record (complaintRecord), counted a signature
-- whose bytes never arrived, until the sweep forgot it an hour later. The count now reads only completed rows.
--
-- Restated as 0130 wrote it, with that one predicate. `SELECT c.*` expands to the same columns (no column has been
-- added to `complaints` since 0130), so the replace keeps the view's columns and its grants; WITH (security_invoker)
-- does not round-trip through a replace and is written again.

CREATE OR REPLACE VIEW complaint_queue WITH (security_invoker = true) AS
  SELECT c.*, s.label_ar AS status_label, s.is_open,
         k.label_ar AS category_label, a.label_ar AS action_label,
         clk.label   AS elapsed_label,
         clk.overdue AS overdue,
         clk.paused  AS paused,
         (SELECT count(*) FROM complaint_evidence e WHERE e.complaint_id = c.id AND e.completed_at IS NOT NULL) AS evidence_count,
         (SELECT count(*) FROM complaint_timeline t WHERE t.complaint_id = c.id) AS stage_count
    FROM complaints c
    JOIN complaint_statuses  s ON s.status = c.status
    JOIN complaint_categories k ON k.category = c.category
    JOIN complaint_actions    a ON a.action = c.last_action
    CROSS JOIN LATERAL complaint_processing(c.closed_at, c.sla_paused_since,
                                            c.sla_paused, c.registered_at, c.due_at) clk;
