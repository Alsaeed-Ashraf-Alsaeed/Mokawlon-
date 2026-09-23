-- Up Migration

-- 0286 — batch 46b follow-up (mokawlon-c8): the one English string on the moderator's
-- verification screen. `verification_queue` (0110) answers `'not scanned'` for a document no
-- scan has read; every other string on that screen is Arabic and went through the Arabic
-- review. Same view, WITH repeated on the replace (0246), one literal changed.

CREATE OR REPLACE VIEW verification_queue WITH (security_invoker = true) AS
  SELECT r.account_id, r.contractor_name, r.document, r.document_number, r.document_digits,
         r.number_well_formed, r.document_ordinal, r.submitted_at, r.legacy_date_text, r.submissions,
         r.status, r.note, r.registry_outcome, r.registry_name, r.registry_detail, r.registry_checked_at,
         r.last_scan_at, r.scan_claimed_submissions, r.scan_claim_id, r.decided_by, r.decided_at,
         r.created_at, r.updated_at,
         a.phone AS contractor_phone, a.name AS account_name,
         d.object_path AS document_path,
         coalesce(d.scanned_at IS NOT NULL AND d.scan_ok AND d.scan_submissions = r.submissions, false) AS document_scanned,
         CASE WHEN d.scan_ok AND d.scan_submissions = r.submissions THEN d.scan_matched ELSE NULL::boolean END AS document_matches,
         CASE WHEN d.scan_submissions = r.submissions AND d.scanned_at IS NOT NULL
              THEN d.scan_note ELSE 'لم يُفحص المستند بعد' END AS document_scan_note,
         CASE WHEN rd.decided = r.status AND r.decided_by IS NULL THEN rd.decided ELSE NULL::verification_status END AS registry_decision
    FROM verification_requests r
    JOIN accounts a ON a.id = r.account_id
    LEFT JOIN verification_documents d ON d.account_id = r.account_id AND d.ordinal = r.document_ordinal
    LEFT JOIN registry_decisions rd ON rd.outcome = r.registry_outcome;
