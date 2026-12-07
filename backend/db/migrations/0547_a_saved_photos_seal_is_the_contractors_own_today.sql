-- Up Migration
-- منصة مقاولون — 0547 (pathwalk, L4): a saved photograph's «موثق» seal is the contractor's own today, not the copy the client sent.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- An ideabook keeps each photograph BY VALUE (idea_model.dart's IdeaItem): the picture, its title and the
-- contractor's name stay as they were saved, so a contractor who takes a job down does not empty somebody's
-- book. 0150 put the seal in that copy too: `ideabook_items.contractor_verified`, written by N3 from whatever
-- the client sent and by the loader from the old document, and `ideabook_contents` served it as it was stored.
--
-- The seal is not part of the picture. It is a claim about the contractor, and it has to be true when it is
-- shown: a badge a moderator removed (0531) stayed «موثق» in every book that had saved one of that
-- contractor's photographs, and a client could store `contractorVerified: true` for anyone (its own book
-- only, but drawn by the app as the platform's word). Every other place the app draws the seal reads it
-- live: the gallery (C7, `contractor_directory.verification_status`), the directory, the profile.
--
-- ## What changes
--
-- `ideabook_contents.contractor_verified` is the contractor's seal now, read from `contractor_directory`
-- exactly as C7 reads it for the same photograph in the gallery: verified, and listed (not deleted, not
-- suspended, not the health check's canary). A photograph whose contractor is gone (the link SET NULL,
-- 0150) or no longer listed draws no seal. The column keeps its name, type and place, so N2 (core's
-- `ideabook`) and both front ends read it unchanged.
--
-- `ideabook_items.contractor_verified` stays as it is, with its writers: what the client or the old
-- document said, kept as a record (delete = mark only, owner 17 Sep). Nothing draws it.
--
-- ## Cost
--
-- N2 reads one book: at most 60 photographs (0150). The join is two primary-key probes per photograph
-- (accounts, contractor_profiles), measured in the commit message. No index is added: both keys are
-- primary keys.

-- `security_invoker` is restated: CREATE OR REPLACE VIEW replaces the view's options with the ones it is given,
-- so leaving it out would make the view read as its owner and pass every caller's row security.
CREATE OR REPLACE VIEW ideabook_contents WITH (security_invoker = true) AS
  SELECT b.id AS book_id, b.account_id, b.title AS book_title, b.updated_at,
         i.ordinal, i.image_url, i.title, i.note, i.photo_note, i.saved_at,
         i.contractor_id, i.contractor_name,
         -- 0547: the contractor's own seal today, as C7 draws it in the gallery; none when the contractor is
         -- gone or not listed. NULL only on the row of a book with no photograph, as before.
         CASE WHEN i.book_id IS NOT NULL THEN coalesce(d.verification_status = 'verified', false) END AS contractor_verified,
         i.trades, i.portfolio_id,
         (p.id IS NOT NULL AND NOT p.is_hidden) AS still_published
    FROM ideabooks b
    LEFT JOIN ideabook_items i ON i.book_id = b.id
    LEFT JOIN contractor_portfolio p ON p.id = i.portfolio_id
    LEFT JOIN contractor_directory d ON d.id = i.contractor_id;

COMMENT ON COLUMN ideabook_contents.contractor_verified IS
  'The contractor''s «موثق» seal today (0547), from contractor_directory as C7 reads it; not ideabook_items.contractor_verified, which is the copy the client sent.';
