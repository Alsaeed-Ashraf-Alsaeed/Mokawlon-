-- منصة مقاولون — a save that changes nothing keeps the badge: a name is judged renamed without its edge spaces (PARITY-APIONLY-b).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- PARITY-APIONLY-b (rev11's FEATURE REVIEW 18, A-a).
--
-- Decision Y (0110) takes the badge from a verified account whose name changes, and judges the change by
-- `ar_fold(OLD.name) IS DISTINCT FROM ar_fold(NEW.name)`. Both clients send the name trimmed on every save of the
-- profile, an unchanged one included: the site `draft.name.trim()`, the app Dart's `trim()`. `ar_fold` strips only
-- space, tab, LF, CR, NBSP, ZWSP and BOM from the edges, and AFTER that turns every other [[:space:]] run into ' '.
-- So a stored name ending in an em space (U+2003), an ideographic space (U+3000) or a line separator (U+2028) folded
-- to a name ending in ' ', the trimmed one did not, and a save that changed nothing took the badge away (rev11,
-- measured through PATCH /me). The loader writes names as Firebase held them, untrimmed.
--
-- Measured here, beyond the three rev11 found: U+1680, U+2007 and U+202F are trimmed by both clients and are no
-- [[:space:]] to the database's ctype, so `ar_fold` keeps them as they are, and a ' '-only btrim over the fold would
-- still un-verify on them. And what [[:space:]] matches is the database's locale's to say, not this file's.
--
-- So the comparison trims, after the fold, every character either client trims, written out rather than read from a
-- locale: JavaScript's String.prototype.trim (ECMA-262's WhiteSpace and LineTerminator: U+0009, U+000B, U+000C,
-- U+0020, U+00A0, U+FEFF and every Zs, with U+000A, U+000D, U+2028, U+2029), Dart's String.trim (the same, and
-- U+0085), and the ZWSP that `ar_fold` strips itself, so that one inside an edge run of spaces goes with them. A
-- character inside the name is not touched, and nor is a mark no client trims (U+200F stays on both sides). `ar_fold`
-- itself is not changed: it feeds generated columns and indexes (0001).
--
-- The ETL's lift of a badge whose checked name is not the account's (moderation.mjs, VB-1) folds "as
-- accounts_rename_unverifies folds a rename" and makes the same comparison; it is changed with this, to the same set
-- (a test holds the two copies equal).
--
-- The trigger is restated whole under its own name, so it fires where it fired among accounts' BEFORE UPDATE
-- triggers; only the first line of its WHEN differs from 0110's. Its function is unchanged.
--
-- Every database today is built from empty, so the build meets no rows.

DROP TRIGGER accounts_rename_unverifies ON accounts;
CREATE TRIGGER accounts_rename_unverifies BEFORE UPDATE ON accounts
  FOR EACH ROW WHEN (btrim(ar_fold(OLD.name), U&'\0009\000A\000B\000C\000D\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\200B\2028\2029\202F\205F\3000\FEFF')
                       IS DISTINCT FROM
                     btrim(ar_fold(NEW.name), U&'\0009\000A\000B\000C\000D\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\200B\2028\2029\202F\205F\3000\FEFF')
                     AND OLD.verification_status = 'verified'
                     AND NOT (NEW.verified_at IS NOT NULL
                              AND (OLD.verified_at IS NULL
                                   OR NEW.verified_at > OLD.verified_at)))
  EXECUTE FUNCTION trg_accounts_rename_unverifies();
