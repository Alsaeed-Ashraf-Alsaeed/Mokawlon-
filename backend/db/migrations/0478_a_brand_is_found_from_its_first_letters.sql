-- 0478: the goods board finds a brand from its first letters — «سامس» finds «سامسونج» and «سامسونغ» — where it found only
-- the whole name (the owner, 17 Nov 2026: the goods board's drawer, «do the same for the goods … cover everything»; the
-- brand field in it searches the server, no longer only the pages the phone already holds).
--
-- WHY A PREFIX AND NOT «ANYWHERE IN THE NAME», measured as mokawlon_app under row security (100,000 rows, 2 matches):
--
--     brand_folded ^@ 'سامس'        Bitmap Index Scan on an SP-GiST index        3 buffers
--     brand_folded LIKE 'سامس%'     every branded row, the policy run on each   1,227 buffers
--     brand_folded LIKE '%سونج%'    the same                                     1,227 buffers
--
-- Under RLS a user qual reaches an index only when its operator is LEAKPROOF (0198's lesson, about ar_fold on the column).
-- `~~` (textlike) is not, so no LIKE, prefix or infix, is ever an index condition for the app's role, whatever index
-- exists; `^@` (starts_with) is, and SP-GiST's text_ops serves it. A trigram index would serve LIKE for the owner role
-- only, which is the trap 0198 recorded.
--
-- SP-GiST text_ops also serves `=`, so the btree 0198 added for the old equality, which H1 no longer writes, goes: no
-- index without a query. Same partial predicate, `brand <> ''`, which H1 writes beside the prefix (an empty brand
-- starts with nothing a search can type, but the planner does not reason about `^@` to prove it).

-- H1 (core listings.ts): `l.brand <> '' AND l.brand_folded ^@ ar_fold($n)`.
CREATE INDEX listings_brand_prefix ON listings USING spgist (brand_folded) WHERE brand <> '';

DROP INDEX listings_brand_folded;
