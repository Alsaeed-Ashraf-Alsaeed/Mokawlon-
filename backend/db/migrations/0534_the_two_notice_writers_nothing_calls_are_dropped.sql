-- Up Migration
-- منصة مقاولون — 0534 (offrw, MOD-CANCEL, MC-D): the two notice writers of a re-filed and a re-offered quote, which nothing calls, are DROPPED: `quote_refiled_tells_customer(uuid, numeric)` and `quote_reoffered_tells_customer(uuid)`.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY (offrw plan, modcancel/PLAN.md section 8, row MC-D; small/PLAN.md section 7, the correction): both are `SECURITY DEFINER` writers of a customer-bound notice with an EXECUTE grant to the app role, and both are dead code on that surface:
--   * `quote_reoffered_tells_customer(uuid)` (0489): «a quote filed again after a withdrawal is told as the new offer it is». Since 0510 a withdrawn quote is closed for good and never filed again, so there is no re-offer to tell; 0510 said so in the function's own COMMENT.
--   * `quote_refiled_tells_customer(uuid, numeric)` (0376, 0501): «a re-filed quote tells its customer». Since 0515 an offer is SENT once and its card changes it afterwards (`quote_price_set`, `quote_details_set`, the price talk), so core's `fileQuote` no longer re-files; its last call of this function went in 43df52f67 (offrw B3, core and routes).
-- Left in place they are an open door nobody uses: an app-EXECUTE definer that writes «تم تحديث عرض سعر على مشروعك» or «عرض جديد على طلبك» to a customer, on a build's say-so, and a body every later notice batch has to decide whether to restate. 0530 left them alone on purpose, saying they were «another batch's to drop»: this is that batch.
--
-- «NOTHING CALLS THEM» WAS PROVED BEFORE THE DROP, not taken from the plan (the probes are in .git/mokawlon-2a/offrw-plan/modcancel/mc-d/probes/):
--   * ONE overload of each name in `pg_proc`, in every schema: `(uuid, numeric)` and `(uuid)`. 0501 dropped the one-argument refile function and made the two-argument one whose second argument defaults, so a call with the quote alone still resolved to it; that is the sense of the sentence in 0512's
--     header («a five-argument caller still resolves»): it is about `application_round`'s old arity, not about a spare overload of either function here.
--   * no function body (`prosrc`), view, materialised view, trigger, policy, column default, constraint, index expression, rule or comment on any other object names either, and `pg_depend` holds no row that depends on either (so the plain DROPs below, with no CASCADE, cannot take anything with them);
--     `app_write_surface` is per table and names no function.
--   * in code, over the tree at origin 0b1290516 and again at 1b655e64b (4 Dec): `git grep` of both names finds them only in migrations 0376, 0489, 0501, 0510, 0512, 0530 and in db tests (edited in this batch); none in `backend/core`, `backend/api`, `backend/etl`, `backend/functions`, `backend/tools`, `backend/staging`,
--     `mobile-app/lib`, `webapp/src`, the scripts or the docs, and no SQL in core builds a function name from a string (the only `*_tells_customer` it calls is `quote_filed_tells_customer`, `application-write.ts`).
--   * an OLDER API build against this schema: a migration is applied BEFORE the API container is replaced (`backend/staging/deploy-staging.sh`, step 4), so the API that meets this schema for a minute is the previous deploy's. The last call of either function left core in 43df52f67 (25 Nov), and every image since carries
--     that commit; the live box was at 0532 on image 0b129051 (2 Dec), and at 0533 on images 42be46fa and 95029ed6 (4 Dec), none of which calls them.
--
-- EXACT SIGNATURES, no `CASCADE`, no `IF EXISTS`: a dependent object, or a function that is not there, is a surprise worth a failed migration rather than a silent one. The ACL goes with each function; no other function's grant is touched (no GRANT or REVOKE here).
-- THE SURVIVING WRITERS stand as they were: `quote_filed_tells_customer(uuid)` (the first filing's «عرض جديد على طلبك», the one door core calls, `application-write.ts`), `application_withdraw`, `application_visit` and the rest keep their bodies and their grants byte for byte.
-- NOTHING ELSE MOVES: no table, column, index, trigger, view or policy; the loader (ETL) never called either (each returned 0 in its mode); the Firebase side has nothing like them.

DROP FUNCTION quote_refiled_tells_customer(uuid, numeric);
DROP FUNCTION quote_reoffered_tells_customer(uuid);
