-- منصة مقاولون — a block made from an advert's or a request's page remembers what it was made from (REPORT-BY-CONTENT).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. App Store Guideline 1.2 asks for a block on every page that carries what somebody posted, and a property's, a
-- listing's, a sponsored advert's and a request's page name no account. So the API's M2b blocks by the content's id,
-- and the server finds its owner (backend/core/src/content-owner.ts). The blocker's list, M1, names a blocked account
-- only where the blocker may read the name by `accounts_read` (0190, as 0212 and 0214 altered it): the directory, or a
-- tie — and an advertiser blocked from an advert has none, so the row read «حساب», and three such blocks were three
-- rows nobody could tell apart. The owner, 5 Nov 2026, asked with that said: the row shows THE TITLE of the advert or
-- request the block was made from, which the blocker had just seen; no name is revealed; the block is lifted by the
-- account's id as any is (M3).
--
-- THE CHANGE. Two columns on `blocks`, written only by M2b, in the same INSERT as the block:
--   * `via_kind`: which kind of content it was made from, one of content-owner.ts's four;
--   * `via_title`: that content's title (a request's details), cut to 200 as the core cuts it.
-- Both or neither: a block by account (M2), the loader's, and every block before this one carry neither. A block that
-- already stands is not rewritten by a later M2b (ON CONFLICT DO NOTHING, as M2): the first title it was made from
-- stays, and a block by account stays nameless or named as it was.
--
-- WHO READS IT. `blocks_own` (0150) lets a caller see only the rows they set, for every command, so the title is read
-- by the blocker alone, the one who saw it. The app login is granted the two columns for INSERT and SELECT, beside the
-- three it already has; nobody else is granted anything new. Nothing else reads `blocks` for a title.
--
-- Every database today is built from empty; the columns are new and nullable, and no row before them is touched.

ALTER TABLE blocks
  ADD COLUMN via_kind text CHECK (via_kind IN ('property', 'listing', 'sponsoredAd', 'request')),
  ADD COLUMN via_title text CHECK (via_title IS NULL OR length(via_title) BETWEEN 1 AND 200),
  ADD CONSTRAINT blocks_via_both CHECK ((via_kind IS NULL) = (via_title IS NULL));

COMMENT ON COLUMN blocks.via_kind IS
  'M2b: the kind of content a block was made from (property, listing, sponsoredAd, request); NULL for a block by account. Read by the blocker alone (blocks_own).';
COMMENT ON COLUMN blocks.via_title IS
  'M2b: the title of the content a block was made from (a request''s details), cut to 200; NULL with via_kind. M1 shows it where no name may be read.';

GRANT INSERT (via_kind, via_title), SELECT (via_kind, via_title) ON blocks TO mokawlon_app;
