// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A standing audit over the whole schema, re-run on every migration.
//
// The per-migration tests check that each table means what it should. These
// check the things that go wrong BETWEEN tables and only show up later: a
// foreign key with no index that turns a cascade into a sequential scan, a
// table shipped without row-level security, a `timestamp` where every other
// column is `timestamptz`, an enum nobody ever used.
//
// Every exemption below is a named list with a reason. A table or column that
// wants to be an exception has to say so here, which is the point — the list
// is short and reviewable, and it grows only on purpose.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

let db;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
});
after(() => db?.end());

const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.v;

/** Written by a seed, never deleted, joined by nearly every query. */
// ONE LIST, READ OUT OF THE MIGRATION THAT ENFORCES IT. These 25 names were
// written twice — here, and in the `ARRAY[…]` of `0190_rls.sql`'s RLS sweep —
// with nothing comparing the copies. `mokawlon-90` found it while asking my own
// staleness question of every list in this file, which is the right way round.
//
// The migration is the original: it is the thing that actually exempts a table
// from `ENABLE ROW LEVEL SECURITY`, and this file only describes that decision.
// So the description is derived rather than repeated, the way
// `infra-queries-the-schema` reads the drill's SQL instead of restating it.
const REFERENCE_TABLES = (() => {
  const sql = readFileSync(join(REPO, 'backend/db/migrations/0190_rls.sql'), 'utf8');
  const m = /no row-level security[\s\S]*?/.test(sql)
    && /relname <> ALL \(ARRAY\[([\s\S]*?)\]\)/.exec(sql);
  if (!m) throw new Error('the RLS exemption array is not where this expects it in 0190_rls.sql');
  const names = [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
  if (names.length < 20) throw new Error(`only ${names.length} reference tables parsed out of 0190_rls.sql`);
  return names;
})();
/** The `USING (true)` allowance from `0190_rls.sql` — the second of that file's
 *  two hand-maintained arrays, and the one that had drifted from its copy. */
function publicByDesignFromMigration() {
  const sql = readFileSync(join(REPO, 'backend/db/migrations/0190_rls.sql'), 'utf8');
  const m = /policies are present and filter nothing[\s\S]*/.exec(sql)
    ? /p\.tablename <> ALL \(ARRAY\[([\s\S]*?)\]\)/.exec(sql)
    : null;
  if (!m) throw new Error('the USING (true) allowance array is not where this expects it');
  const names = [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
  if (names.length < 15) throw new Error(`only ${names.length} allowance names parsed out of 0190_rls.sql`);
  return names;
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// The definers `mokawlon_app` may execute — declared once, used twice
// ---------------------------------------------------------------------------
// `bootstrap.sql`'s event trigger takes EXECUTE on every definer away from the
// app, because for a definer EXECUTE is the privilege: the body runs as the
// owner and the only thing between a signed-in caller and the owner's view is
// whatever check the body contains. These are the ones granted back by name.
//
// KEYED BY SIGNATURE. `mokawlon-90` showed the difference is not academic:
// adding an overload IS caught, by multiplicity, but SUBSTITUTING one is not.
// They granted `blocked_between(uuid, uuid, timestamptz)` carrying the pre-fix
// guard spelling and revoked the real two-argument one, and every check stayed
// green while a guest read the block graph again through a different function
// wearing the same name. `regprocedure` renders types only, so a parameter
// rename does not churn this list while a signature change does — which is the
// feature, since changing a signature is changing what the app may call.
// (Tables cannot be overloaded, which is why `app_write_surface` needed no
// equivalent and this does.)
//
// ONE LIST, because it was two: a `CALLS` table for the behavioural test and a
// `NAMED` table for the reconciliation, 174 lines apart, with three reason
// strings duplicated verbatim between them. Grant and declare a seventh and the
// reconciliation would go green while the behavioural test silently covered six
// of seven. Third instance of that shape this week and the first inside a
// single file. (`mokawlon-90`.)
const APP_DEFINERS = [
  { sig: 'app_is_moderator()', call: 'app_is_moderator()',
    open: 'no argument, answers about the caller; there is nothing to probe with' },
  // 0346 (W-12 F0): the caller's own place on the moderators list, apart from the step-up, for the site's /admin gate.
  { sig: 'app_is_listed_moderator()', call: 'app_is_listed_moderator()',
    open: 'no argument, answers about the caller; there is nothing to probe with' },
  // 0221: every signed-in transaction's first statement. No argument; it answers about the
  // caller alone, and a caller with no live sign-in of its own is refused.
  { sig: 'app_session_assert()', call: 'app_session_assert()', open: null },
  // 0222 (owner decision BE): proving a contractor's typed number. Both derive the caller
  // and refuse one with no account; neither takes an account argument.
  { sig: 'contact_proof_issue(text,bytea)', call: "contact_proof_issue('contact', sha256('x'))", open: null },
  { sig: 'contact_proof_verify(text,bytea)', call: "contact_proof_verify('contact', sha256('x'))", open: null },
  // 19a (0230): uploading a file. Each derives the caller and takes no account argument; an
  // id that is not the caller's answers nothing, so none can be asked about another account.
  { sig: 'upload_sign(upload_kind,text,bigint,bigint,bigint)', call: "upload_sign('public_image','image/webp',1000)", open: null },
  { sig: 'upload_complete(uuid,bigint,text,text,bigint,bigint)', call: "upload_complete($1,1,'image/webp','https://x/y')", open: null },
  { sig: 'upload_completing(uuid)', call: 'upload_completing($1)', open: null },
  // 19c (0235): the profile picture. Takes an UPLOAD ID, never a URL, and derives the caller;
  // an id that is not the caller's answers `unknown`, the same as one that never existed.
  { sig: 'account_photo_set(uuid)', call: 'account_photo_set($1)', open: null },
  { sig: 'account_photo_clear()', call: 'account_photo_clear()', open: null },
  // 19d (0237): the portfolio. Same shape — upload ids, never URLs — and the filter columns
  // are copied from the account inside the door, so a caller cannot file work under a trade
  // it does not have. A row that is not the caller's answers `unknown`.
  { sig: 'portfolio_add(uuid[],text,text,smallint,date,bigint)',
    call: "portfolio_add(ARRAY[$1]::uuid[], '', '', NULL, NULL, NULL)", open: null },
  { sig: 'portfolio_remove(uuid)', call: 'portfolio_remove($1)', open: null },
  // GALLERY-EDIT (0368): a project's pictures edited in place, 0302's ordered list. Derives the caller; a
  // project that is not theirs answers `unknown`.
  { sig: 'portfolio_photos_put(uuid,jsonb)', call: "portfolio_photos_put($1, '[]'::jsonb)", open: null },
  // 20 (0239): the photographs on a listing, replaced in one call. Derives the caller; a
  // listing that is not theirs answers `unknown`, the same as one that does not exist.
  { sig: 'listing_photos_set(uuid,uuid[])', call: 'listing_photos_set($1, ARRAY[$1]::uuid[])', open: null },
  // 24 (0246): the same door for a property advertisement. Same shape and same answers; the
  // floor of three is the deferred constraint trigger's, not this function's.
  { sig: 'property_photos_set(uuid,uuid[])', call: 'property_photos_set($1, ARRAY[$1]::uuid[])', open: null },
  // 26 (0251): the third sibling. Same shape and same answers; the ceiling is four, which is
  // the only line that differs from the other two (the family pin in 0251's test).
  { sig: 'ad_photos_set(uuid,uuid[])', call: 'ad_photos_set($1, ARRAY[$1]::uuid[])', open: null },
  // W-13c (0347): the announcement's trades, replaced in one call as its pictures are, so a changed list goes back
  // for review. Derives the caller; an announcement that is not theirs answers `unknown`, the same as one that does
  // not exist.
  { sig: 'ad_trades_set(uuid,smallint[])', call: 'ad_trades_set($1, ARRAY[]::smallint[])', open: null },
  // 28 (0254): a project's TWO galleries in one call. Not a fourth member of the family
  // above — `request_photos` keys on (request_id, KIND, ordinal), so this takes two lists
  // and writes a discriminator the others do not have.
  { sig: 'request_photos_set(uuid,uuid[],uuid[])',
    call: 'request_photos_set($1, ARRAY[$1]::uuid[], ARRAY[]::uuid[])', open: null },
  // H4i (0302): the same four galleries as ordered jsonb lists that may KEEP a migrated photograph's
  // address. Each derives the caller; a row that is not theirs answers `unknown`, the same as one
  // that does not exist, and a kept address is accepted only from THIS row's address-only photos.
  { sig: 'listing_photos_put(uuid,jsonb)', call: "listing_photos_put($1, '[]'::jsonb)", open: null },
  { sig: 'property_photos_put(uuid,jsonb)', call: "property_photos_put($1, '[]'::jsonb)", open: null },
  { sig: 'ad_photos_put(uuid,jsonb)', call: "ad_photos_put($1, '[]'::jsonb)", open: null },
  { sig: 'request_photos_put(uuid,jsonb,jsonb)', call: "request_photos_put($1, '[]'::jsonb, '[]'::jsonb)", open: null },
  // H5-1a (0303): a quote's milestones, replaced whole. Derives the caller and finds THEIR quote on the
  // project; no quote of theirs there is `unknown`, one answer for not theirs and not there.
  { sig: 'quote_stages_set(uuid,jsonb)', call: "quote_stages_set($1, '[]'::jsonb)", open: null },
  // 0501: a quote's price lines, replaced whole, on the milestones' terms: the caller's own quote on the project, and
  // no quote of theirs there is `unknown`.
  { sig: 'quote_price_lines_set(uuid,jsonb)', call: "quote_price_lines_set($1, '[]'::jsonb)", open: null },
  // 0512: the first send's lock — a definer that only locks (the caller's account FOR SHARE, then the project FOR UPDATE).
  { sig: 'quote_send_lock(uuid)', call: 'quote_send_lock($1)', open: null },
  // 0513: the three doors that edit a SENT offer, each the caller's own: «حدد السعر», «تحديث التفاصيل», and the one re-split of an agreed
  // offer. Each derives the caller, finds THEIR quote on the project and locks the project, then the quote; no quote of theirs there (or a
  // stranger, or no session) is one refusal, `quote_is_yours` or not_signed_in, so none can be asked which projects exist.
  { sig: 'quote_price_set(uuid,numeric,text,jsonb,date,date,jsonb)', call: 'quote_price_set($1)', open: null },
  { sig: 'quote_details_set(uuid,text,text,jsonb,jsonb)', call: 'quote_details_set($1)', open: null },
  { sig: 'quote_amounts_resplit(uuid,jsonb,jsonb)', call: 'quote_amounts_resplit($1)', open: null },
  // 0514: one move in an offer's schedule talk, either side's (a quote id and a kind; a stranger, or no session, is the one refusal quote_is_yours / not_signed_in).
  { sig: 'application_schedule(uuid,text,date,date,jsonb,text,integer)', call: "application_schedule($1, 'refused')", open: null },
  // 38 (0268) was a milestone's evidence, `plan_stage_photos_set`, until 0544 (pathwalk D5b; the owner, 27 Nov 2026: «the payemnt plan remove it») dropped the payment plan's doors.
  // 39 (0271): a review is written and answered through doors. `not_hired` is one answer for
  // no such project / not hired there / a cancelled hire.
  { sig: 'review_write(uuid,uuid,numeric,text,jsonb)', call: "review_write($1, $1, 5, '')", open: null },
  { sig: 'review_reply(uuid,text)', call: "review_reply($1, 'x')", open: null },
  // 0313 (rev, H6-1): the one rule the review door and the button's question share — whether the
  // CALLER has a review for the engagement named, taken down or not. It names no rater, so a
  // caller with no session is told false.
  { sig: 'review_written_by_me(uuid)', call: 'review_written_by_me($1)', open: null },
  // 40 (0273): a message is sent through a door. Not a party and no such thread are one answer.
  { sig: 'message_send(uuid,text,text)', call: "message_send($1, 'x', NULL)", open: null },
  // 0364 (CHAT-PHOTOS): a message with a photograph. The thread before the picture: not a party and no such thread are
  // one answer; a picture not the caller's finished chat_image is `unknown_photo`.
  { sig: 'message_send_photo(uuid,text,uuid)', call: "message_send_photo($1, 'x', $1)", open: null },
  // 22 (0241): withdrawing a listing. Derives the caller; a listing that is not theirs — or is
  // already withdrawn — answers `unknown`, the same as one that never existed.
  { sig: 'listing_withdraw(uuid)', call: 'listing_withdraw($1)', open: null },
  // 25 (0248): withdrawing a property advertisement. Same shape and same answers as the
  // listings door — a row that is not the caller's, or is already withdrawn, is `unknown`.
  { sig: 'property_withdraw(uuid)', call: 'property_withdraw($1)', open: null },
  // 27 (0252): the third withdrawal door. Same shape and same answers as its siblings.
  { sig: 'ad_withdraw(uuid)', call: 'ad_withdraw($1)', open: null },
  // R22-W13-2 (0349): an ended announcement runs again. Same shape and the same `unknown` as the withdrawal door, and
  // `not_renewable` for every other state of the caller's own.
  { sig: 'ad_renew(uuid)', call: 'ad_renew($1)', open: null },
  // 29 (0256): the fourth withdrawal door, and a member of that family.
  { sig: 'request_withdraw(uuid)', call: 'request_withdraw($1)', open: null },
  { sig: 'blocked_between(uuid,uuid)', call: 'blocked_between($1,$2)',
    open: null },
  // Decision P's guard. Same shape and same reason as the one above: a definer
  // over the block graph, so it authorises its caller and answers `false` rather
  // than raising — a raise would itself tell an outsider the question exists.
  { sig: 'conversation_blocked(uuid)', call: 'conversation_blocked($1)',
    open: null },
  // Suspension (0165). The two doors refuse anyone without a live elevation,
  // exactly as `verification_decide` does. `moderation_bars` answers nothing
  // rather than raising, because a queue asking "what would refuse me" from an
  // unelevated session is an empty screen, not an error — and an error would
  // tell that caller the question exists.
  { sig: 'account_suspend(uuid,text,timestampwithtimezone)',
    call: "account_suspend($1, 'تدقيق')", open: null },
  { sig: 'account_unsuspend(uuid,text)',
    call: "account_unsuspend($1, 'تدقيق')", open: null },
  // Owner decision AA. Refuses a caller with no session on its first statement
  // — `app_account_id()` is NULL for this audit, and NULL IS DISTINCT FROM the
  // account — so it cannot reach a row here, and the call is rolled back either
  // way. Deleting somebody else's account is not a moderator power: that is
  // what `account_suspend` above is for.
  // 0224 (owner decision BG): the app no longer deletes an account directly — only with a
  // code, through these two. `account_delete` itself is the owner's, called by the confirm.
  { sig: 'account_delete_code_issue(bytea)', call: "account_delete_code_issue(sha256('x'))", open: null },
  { sig: 'account_delete_confirm(bytea)', call: "account_delete_confirm(sha256('x'))", open: null },
  // 0577 (legal issue 28-a): a copy of the caller's own data. No argument; it derives the caller and refuses one with no account.
  { sig: 'account_data_copy()', call: 'account_data_copy()', open: null },
  // 0578 (legal issue 28-a, batch B): a change of the caller's own sign-in number, with a code to each number. Both derive the
  // caller and refuse one with no account.
  { sig: 'phone_change_issue(text,bytea,bytea)', call: "phone_change_issue('+10000000', sha256('x'), sha256('y'))", open: null },
  { sig: 'phone_change_confirm(bytea,bytea)', call: "phone_change_confirm(sha256('x'), sha256('y'))", open: null },
  // 0580 (legal issue 29-a): the caller states they are 18 or older at sign-up. No argument; it derives the caller and
  // refuses one with no account.
  { sig: 'account_declare_adult()', call: 'account_declare_adult()', open: null },
  { sig: 'moderation_bars()', call: 'moderation_bars()', open: null },
  // Decision W on the register. Returns nothing to a caller who has not
  // elevated, for the same reason `moderation_bars` does: a queue asking what
  // is stuck is an empty screen, not an error.
  { sig: 'complaints_no_decider()', call: 'complaints_no_decider()', open: null },
  // And the one that does NOT refuse, on purpose. Every board policy calls it,
  // as all three roles, so it has to answer for any caller; it says only
  // whether an account's content is still served, and false for an id that is
  // nobody, so a stranger asking learns nothing they could not get from the
  // board itself.
  { sig: 'account_is_live(uuid)', call: 'account_is_live($1)',
    open: 'a board predicate every role must be able to run; it answers whether content is served, '
          + 'and false for an account that does not exist, so there is nothing to enumerate' },
  // 0214: `accounts_read`'s directory arm, the same kind — a policy predicate every
  // reading role executes, answering only what the directory itself publishes.
  // 0215: what a live property's page needs and the app role cannot read. Both answer
  // only for a row properties_live shows, and NULL otherwise, as for nobody.
  { sig: 'property_advertiser_name(uuid)', call: 'property_advertiser_name($1)',
    open: 'the advertiser name REGA requires beside a live advert, which the page publishes; NULL for anything not live' },
  // 0518 (the owner, 25 Nov 2026, pathwalk item 37): the same kind for a sponsored advert's publisher: the display name the card
  // and the page publish, for an advert the strip shows, NULL for anything else and for an account id.
  { sig: 'ad_publisher_name(uuid)', call: 'ad_publisher_name($1)',
    open: 'the advertiser\'s display name beside a live sponsored advert, which the card and the page publish; NULL for anything not live, and for an account id' },
  // S-A (0396): the property deal. Each derives the caller and refuses one with no session; the deal's three doors answer
  // `unknown` for a deal or an ad that is not the caller's, as for one that is not there.
  { sig: 'advert_contact_note(text,uuid)', call: "advert_contact_note('property', $1)", open: null },
  { sig: 'property_deal_propose(uuid,uuid)', call: 'property_deal_propose($1, $2)', open: null },
  { sig: 'property_deal_answer(uuid,boolean)', call: 'property_deal_answer($1, true)', open: null },
  { sig: 'property_deal_withdraw(uuid)', call: 'property_deal_withdraw($1)', open: null },
  // 0481: a project's milestones, agreed in its chat. Each derives the caller and refuses one with no session; each answers
  // `unknown` for a chat, a milestone or an ask that is not the caller's hire, as for one that is not there.
  { sig: 'milestone_propose(uuid,text,text,date,date,numeric)', call: "milestone_propose($1, 'x', '', current_date, current_date, 1)", open: null },
  { sig: 'milestone_change(uuid,text,text,date,date,numeric)', call: "milestone_change($1, 'x', '', current_date, current_date, 1)", open: null },
  { sig: 'milestone_ask(uuid,text)', call: "milestone_ask($1, 'done')", open: null },
  { sig: 'project_close_ask(uuid)', call: 'project_close_ask($1)', open: null },
  // 0487: a fourth argument, the revision the answer saw (DEFAULT NULL, so the three-argument call is this one).
  { sig: 'project_ask_answer(uuid,boolean,text,integer)', call: 'project_ask_answer($1, true, NULL)', open: null },
  { sig: 'project_ask_withdraw(uuid)', call: 'project_ask_withdraw($1)', open: null },
  // S-B (0402): the property rating. The doors derive the caller and refuse one with no session; the button's question answers false for it.
  { sig: 'property_review_write(uuid,numeric,text)', call: "property_review_write($1, 4, 'x')", open: null },
  { sig: 'property_review_reply(uuid,text)', call: "property_review_reply($1, 'x')", open: null },
  { sig: 'property_review_can_write(uuid)', call: 'property_review_can_write($1)',
    open: 'answers only about the caller\'s own deal as the person named; a caller with no session is nobody, and gets false' },
  // S-G1 (0413): the goods deal and the goods rating, the property's twins. Each derives the caller and refuses one with no
  // session; the question answers false for it.
  // 0556 (goods PT1c-b): a third argument, the amount (DEFAULT NULL, so the two-argument call is this one).
  { sig: 'listing_deal_propose(uuid,uuid,numeric)', call: 'listing_deal_propose($1, $2)', open: null },
  // 0557 (goods PT1c-c): what is free of a good, for the deal strip's candidates. Answers the good's own seller alone, NULL to
  // anyone else, a caller with no session included.
  { sig: 'listing_free(uuid)', call: 'listing_free($1)', open: null },
  { sig: 'listing_deal_answer(uuid,boolean)', call: 'listing_deal_answer($1, true)', open: null },
  { sig: 'listing_deal_withdraw(uuid)', call: 'listing_deal_withdraw($1)', open: null },
  { sig: 'listing_review_write(uuid,numeric,text)', call: "listing_review_write($1, 4, 'x')", open: null },
  { sig: 'listing_review_reply(uuid,text)', call: "listing_review_reply($1, 'x')", open: null },
  { sig: 'listing_review_can_write(uuid)', call: 'listing_review_can_write($1)',
    open: 'answers only about the caller\'s own goods deal as the person named; a caller with no session is nobody, and gets false' },
  // 0558 (goods PT1d): the banner's question (core deal-tasks.ts): the button's own, and for a good rated once by each buyer only the
  // newest of the caller's open deals on it. Answers only about the caller's own goods deal; a caller with no session gets false.
  { sig: 'listing_review_asks(uuid)', call: 'listing_review_asks($1)', open: null },
  { sig: 'property_firestore_id(uuid)', call: 'property_firestore_id($1)',
    open: 'a live advert\'s Firestore auto-id, already in its public URL; NULL for anything not live' },
  // 0480: G3, the public map's pins, read as the owner so the planner has the statistics RLS withholds; 0490 adds
  // floors and the type's own questions (two arguments at the end).
  { sig: 'property_map_pins(text,text,text[],integer,integer,integer,numeric,numeric,numeric,numeric,timestampwithtimezone,integer,integer,doubleprecision,doubleprecision,doubleprecision,doubleprecision,integer,integer,jsonb)',
    call: 'property_map_pins()',
    open: 'the public map: exactly the adverts an anonymous reader sees through properties_live, with a pin\'s fields only; '
          + 'the caller passes values, never SQL (property-pins.db.test.ts holds the set and the clauses)' },
  // 0493: G1, the property board's page, read as the owner so the planner has the statistics RLS withholds.
  { sig: 'property_board_page(text,text,text[],integer,integer,integer,numeric,numeric,numeric,numeric,timestampwithtimezone,integer,integer,integer,jsonb,text,text,uuid,integer)',
    call: 'property_board_page()',
    open: 'the property board: the page row security gives its caller through properties_live, a card\'s fields only; '
          + 'the caller passes values, never SQL (property-board-page.db.test.ts holds the gate, the statement and the pages)' },
  { sig: 'contractor_is_visible(uuid)', call: 'contractor_is_visible($1)',
    open: 'a policy predicate every role must be able to run; it answers whether an id is a contractor '
          + 'the public directory shows, and false for anything else' },
  // The OTP flow. Pre-identity by nature, like `complaint_register`: the caller
  // has no account yet and that is what these are for. What bounds them is that
  // none hands out what it was given — `otp_verify` takes a hash and returns an
  // outcome, never the stored hash — and every ceiling is enforced inside,
  // where the caller cannot reach it. The tables are unreachable by the app
  // entirely, which is `push_quota`'s arrangement.
  { sig: 'otp_issue(text,bytea,otp_channel,interval,interval,inet)',
    call: "otp_issue('+966555000999', sha256('x'), 'whatsapp'::otp_channel, "
          + "interval '5 min', interval '60 sec')",
    open: 'requesting a code is what an anonymous caller does; the ceilings are inside' },
  { sig: 'otp_verify(text,bytea,bytea)',
    call: "otp_verify('+966555000999', sha256('y'), sha256('p'))",
    open: 'takes a hash and returns an outcome; the stored hash and the proof never leave the database' },
  // FIREBASE-SMS (0380): the number a Firebase ID token proved, recorded as verified. Takes hashes and answers an
  // outcome; the token check is the API's, and the ceilings (once per token, A1's daily cap) are inside.
  { sig: 'otp_verify_firebase(text,bytea,bytea,inet)',
    call: "otp_verify_firebase('+966555000999', sha256('p'), sha256('t'), NULL)",
    open: 'takes hashes and returns an outcome; the proof and the token\'s hash never leave the database' },
  { sig: 'otp_bind_account(text,uuid)', call: 'otp_bind_account($1::text,$2)',
    open: 'binds an account to a code already verified; a no-op for anything else' },
  { sig: 'otp_account(text,bytea)', call: "otp_account('+966555000999', sha256('p'))",
    open: 'names the account for one number, and only to the caller holding the live, unspent proof that number\'s verification minted; a stranger holds none and is refused (0219)' },
  // The three doors on a quote. Each refuses a caller who is not the right party,
  // and that is proven in `as-the-app-role.test.mjs` with real quotes and real
  // session identities. Said plainly because this entry cannot prove it: the
  // no-session probe only has ACCOUNT ids to bind, so it passes one as the quote
  // and these refuse with «no such quote» before the caller is ever asked. That
  // is a refusal for the wrong reason. It is here so the grant is reconciled,
  // not as evidence the caller check works.
  { sig: 'application_decide(uuid,application_status,integer)',
    call: "application_decide($1, 'approved'::application_status)", open: null },
  { sig: 'application_withdraw(uuid)', call: 'application_withdraw($1)', open: null },
  // 35 (0262): a round in the negotiation, and a site visit — each refuses a caller who is
  // not a party with the same «no such quote» a missing quote gets.
  // 0512: the door grew three optional arguments (the amounts by key, the rounds the page read): ONE function, the 8-argument one.
  { sig: 'application_round(uuid,round_kind,numeric,integer,text,jsonb,jsonb,integer)',
    call: "application_round($1, 'counter'::round_kind, 1, 0, '')", open: null },
  // The audit strips spaces from `regprocedure::text`, so the spelling here is the stripped
  // one. `visit_moment_label` is NOT in this list: it is a plain IMMUTABLE sql function, not a
  // definer, and this list reconciles definers only.
  { sig: 'application_visit(uuid,visit_status,timestampwithtimezone)',
    call: "application_visit($1, 'proposed'::visit_status, now() + interval '1 day')", open: null },
  { sig: 'rate_limit_take(text,text,integer,interval,integer)',
    call: "rate_limit_take('probe','k',1000,interval '1 hour',1000)",
    open: 'a ceiling charged against a key the caller supplies, counted inside' },
  // Both refuse a stranger now: a ticket needs the proof a verification of the
  // number minted, and an account needs a ticket (`mokawlon-2f`, `mokawlon-e6`).
  // The probe holds neither.
  { sig: 'signup_ticket_issue(text,bytea,bytea,inet)', call: "signup_ticket_issue($1, sha256('p'), sha256('w'))",
    open: null },
  { sig: 'account_register(bytea,party_role,text)',
    call: "account_register(sha256('z'), 'customer'::party_role)", open: null },
  { sig: 'complaint_register(text,text,complaint_category,text,text,text,bytea,text,text,text,inet)',
    call: `complaint_register('x','x','other'::complaint_category,'xxxxx','${'x'.repeat(25)}','',NULL,'','','web',NULL)`,
    open: 'Q1 — a complaints channel that refuses an anonymous complainant is not one' },
  // Q2–Q6, the complainant's half of the register. There is no account to ask
  // about: the credential is the case number together with the phone it was
  // filed under, asked inside each of these through `complaint_open`, which
  // answers the same NULL for a case that does not exist and a phone that does
  // not match. Without the pair they answer nothing — no row, `false`, NULL —
  // which is the refusal this probe accepts. Until these were granted the app
  // could file a complaint and then never let the complainant see it, answer
  // it, appeal it or withdraw it (`mokawlon-e6`, who put them ahead of the
  // moderator doors for that reason: a regulatory channel going dark at cutover).
  { sig: 'complaint_track(text,text)', call: "complaint_track('x','x')", open: null },
  // 43: the actions taken and the files attached, for the same pair (0275) — never `by_id`.
  { sig: 'complaint_track_timeline(text,text)', call: "complaint_track_timeline('x','x')", open: null },
  { sig: 'complaint_track_evidence(text,text)', call: "complaint_track_evidence('x','x')", open: null },
  // TAP GAP part 2: the case a complaint's notice opens, to a party to it (0375) — no row for anyone else.
  { sig: 'complaint_case_for_me(uuid)', call: "complaint_case_for_me('01890a5d-ac96-774b-bcce-b30209a00999')", open: null },
  // G2: a project's customer's stars as a customer (0382) — open to everyone by the owner's decision (6 Nov).
  { sig: 'request_poster_rating(uuid)', call: "request_poster_rating('01890a5d-ac96-774b-bcce-b30209a00999')",
    open: 'the average and count of a project customer\'s reviews as a customer, which the owner shows to everyone (G2); never who the customer is' },
  // G2's list: those reviews themselves, each a rate and a comment (0391) — open to everyone by the owner's decision (9 Nov).
  { sig: 'request_poster_reviews(uuid,timestampwithtimezone,uuid,integer)',
    call: "request_poster_reviews('01890a5d-ac96-774b-bcce-b30209a00999', NULL, NULL, 1)",
    open: 'a project customer\'s reviews as a customer, a rate and a comment each, which the owner shows to everyone (G2, 9 Nov); never the reviewer nor the customer' },
  // S-C1: a person's public profile and the ratings they received, opened through a thing (0427) — open to everyone by the owner's
  // decisions (10 Nov item 14: avatars open profiles everywhere, no contact; 12 Nov: «the same rating ... so other users can see it»).
  { sig: 'public_profile(text,text)', call: "public_profile('property', '01890a5d-ac96-774b-bcce-b30209a00999')",
    open: 'a person\'s public header and rating counters, resolved from a thing its own public page serves; never an id or a contact' },
  { sig: 'public_ratings(text,text,text,timestampwithtimezone,uuid,integer)',
    call: "public_ratings('property', '01890a5d-ac96-774b-bcce-b30209a00999', NULL, NULL, NULL, 1)",
    open: 'the ratings a person received, the rater as a name and a picture, through the same doors; never a rater\'s or a deal\'s id' },
  // S-C2: what the person publishes, through the same doors (0429): only the ids of their live items; core reads each card as the caller.
  { sig: 'public_items(text,text,text,timestampwithtimezone,uuid,integer)',
    call: "public_items('property', '01890a5d-ac96-774b-bcce-b30209a00999', 'property', NULL, NULL, 1)",
    open: 'the ids of a person\'s live ads, goods listings or published projects, through the same doors; never an account id' },
  // TAKEDOWN-RO: whether the caller's OWN row was hidden by a takedown that still stands (0384: a report's; 0532: for a project, also a moderator's cancel of it) — false for
  // anybody else's row and for nobody signed in, and never the report itself.
  { sig: 'my_content_taken_down(report_kind,uuid,timestampwithtimezone)',
    call: "my_content_taken_down('property', '01890a5d-ac96-774b-bcce-b30209a00999', now())", open: null },
  // 44: a file's two moments (0277) — what was signed, and the store's numbers against it.
  { sig: 'complaint_evidence_completing(text,text,integer)', call: "complaint_evidence_completing('x','x',1)", open: null },
  { sig: 'complaint_evidence_complete(text,text,integer,bigint,text)', call: "complaint_evidence_complete('x','x',1,1,'x')", open: null },
  // 45 fix: `stuck`, per page row, false for anybody but an elevated moderator (0282).
  { sig: 'complaint_stuck(uuid)', call: 'complaint_stuck($1)', open: null },
  // B4b: `routed`, per page row, the door's refusal read ahead — false for anybody but an elevated moderator the case routes away (0529).
  { sig: 'complaint_routed_away(uuid)', call: 'complaint_routed_away($1)', open: null },
  { sig: 'complaint_respond(text,text,text)', call: "complaint_respond('x','x','xx')", open: null },
  { sig: 'complaint_appeal(text,text,text)', call: "complaint_appeal('x','x','xxxxxxxxxx')", open: null },
  { sig: 'complaint_withdraw(text,text,text)', call: "complaint_withdraw('x','x')", open: null },
  { sig: 'complaint_attach(text,text,text,text,bigint)',
    call: "complaint_attach('x','x','x','image/jpeg',1)", open: null },
  // SI-a: a file whose signature died unfinished, releasing it, and what is left, for the same pair (0353).
  { sig: 'complaint_evidence_dead(text,text)', call: "complaint_evidence_dead('x','x')", open: null },
  { sig: 'complaint_evidence_release(text,text,integer)', call: "complaint_evidence_release('x','x',1)", open: null },
  { sig: 'complaint_evidence_slots_left(text,text)', call: "complaint_evidence_slots_left('x','x')", open: null },
  { sig: 'content_view(notification_target,uuid,text)',
    call: "content_view('request'::notification_target,$1,'guest')",
    open: 'a view counter; writes its own row, reads none back, names nobody' },
  { sig: 'conversation_open(uuid,text,uuid,text,uuid)', call: 'conversation_open($1)',
    open: null },
  // `plan_role_of(uuid)` was here until 0544 (pathwalk D5b; the owner, 27 Nov 2026: «the payemnt plan remove it») dropped the payment plan's doors and its party helper.
  // What a signed-in person does to their own inbox, thread, device and
  // project. Every one was reachable only by the worker until a reviewer asked
  // how the API would call them, and the tempting answer — the worker's
  // connection with the account set — is the unsafe one: `session_user` is then
  // the worker, `app_is_system()` is true for a user's request, and
  // `verification_record_*` believes it. (`mokawlon-e6`.)
  { sig: 'notification_mark_read(uuid)', call: 'notification_mark_read($1)', open: null },
  { sig: 'notification_delete(uuid)', call: 'notification_delete($1)', open: null },
  { sig: 'notifications_mark_all_read()', call: 'notifications_mark_all_read()', open: null },
  { sig: 'notifications_unread_count(notification_type[])', call: 'notifications_unread_count()',
    open: 'no account argument (its one is the muted types, 0342, defaulting to none), counts the caller’s own inbox; with no session that is nobody’s, and zero' },
  { sig: 'conversation_mark_read(uuid)', call: 'conversation_mark_read($1)', open: null },
  { sig: 'push_token_register(text,device_platform)',
    call: "push_token_register('probe-token-for-nobody-at-all', 'android'::device_platform)",
    open: null },
  { sig: 'push_token_forget(text)', call: "push_token_forget('probe-token-for-nobody-at-all')",
    open: null },
  // 50: نفاذ's two halves of one handshake (0293), first called from core. The STATE is the
  // credential — 32 random bytes, single use — so a state nobody minted claims no row and
  // settles nothing (refused by name).
  { sig: 'nafath_transaction_claim(text)', call: "nafath_transaction_claim('probe-state-nobody-minted')", open: null },
  { sig: 'nafath_transaction_settle(text,text,bytea,bytea,text)', call: "nafath_transaction_settle('probe-state-nobody-minted', 'error')", open: null },
  // نفاذ in the app (0483): the number picked in تطبيق نفاذ. Both are the signed-in caller's own: no caller, no answer.
  { sig: 'nafath_mfa_precheck(bytea)', call: "nafath_mfa_precheck(decode(repeat('00', 32), 'hex'))", open: null },
  { sig: 'nafath_mfa_close(uuid,text)', call: "nafath_mfa_close('01890a5d-ac96-774b-bcce-b30209a00999', 'error')", open: null },
  // 0484: the publisher's licences checked at REGA. The record and the in-use question are the signed-in caller's own (no
  // caller, refused); the fit answers NULL for anybody but the advertisement's owner; the two FAL questions are a badge's
  // boolean about an account id, false for one that is nobody.
  { sig: 'rega_check_record(text,text,text,smallint,text,date)',
    call: "rega_check_record('ad', '7000000001', 'villa', NULL::smallint, 'not_found', NULL::date)", open: null },
  { sig: 'ad_licence_in_use(text,uuid)', call: "ad_licence_in_use('7000000001', NULL::uuid)", open: null },
  { sig: 'rega_ad_check_fits(uuid,uuid,text,text,smallint)',
    call: "rega_ad_check_fits('01890a5d-ac96-774b-bcce-b30209a00999', $1, '7000000001', 'villa', NULL::smallint)", open: null },
  { sig: 'account_fal_current(uuid)', call: 'account_fal_current($1)', open: null },
  { sig: 'account_fal_lapsed(uuid)', call: 'account_fal_lapsed($1)', open: null },
  // 0559: is REGA's holder the signed-in caller. The caller's own: no caller, refused.
  { sig: 'rega_holder_is_me(bytea)', call: "rega_holder_is_me(decode(repeat('00', 32), 'hex'))", open: null },
  // 0498: nobody publishes or contacts anyone without Nafath. The switch is the platform's, the same for everyone (GET
  // /api/v1/config/nafath serves it unsigned); the stop is the caller's own, false with no caller.
  { sig: 'nafath_required()', call: 'nafath_required()',
    open: 'a switch, not a door: whether the platform asks for Nafath, one boolean, the same for everyone' },
  { sig: 'nafath_stops_me()', call: 'nafath_stops_me()', open: null },
  // `plan_save_structure` and `plan_stage_move` were here until 0544 (pathwalk D5b; the owner, 27 Nov 2026: «the payemnt plan remove it») dropped the payment plan's doors.
  { sig: 'request_complete(uuid,text)', call: 'request_complete($1)', open: null },
  // 0390 (item 14): «إلغاء المشروع», the customer's own; with no session, 42501 before the project is read.
  { sig: 'request_cancel(uuid)', call: 'request_cancel($1)', open: null },
  // 0486's request_resubmit has no caller since 0511, and EXECUTE is revoked from every app-facing role: it is not a door the app may execute.
  // 0511: a refused or taken-down project, edited, is replaced by a new one; with no session, 42501 before the project is read.
  { sig: 'request_replace(uuid,text,jsonb,smallint[],jsonb,jsonb)',
    call: "request_replace($1, 'x', '{}'::jsonb, '{}'::smallint[], '[]'::jsonb, '[]'::jsonb)", open: null },
  // 0532 (MOD-CANCEL): the ONE answer to «may this project be replaced?»: NULL for the caller's own project they may replace, else the refusal's name. Scoped by `customer_id = app_account_id()`: a project that is not the caller's
  // and one that is not there are the one answer `unknown`, so it cannot be asked whose a project is; with no session, 42501 before the project is read, as `request_replace`'s first line (so this sweep guards it).
  { sig: 'request_replace_refusal(uuid)', call: 'request_replace_refusal($1)', open: null },
  // `plan_open`, `plan_accept`, `plan_close` and E7's three (0385: `plan_close_ask`, `plan_close_withdraw`,
  // `plan_close_answer`) were here until 0544 (pathwalk D5b; the owner, 27 Nov 2026: «the payemnt plan remove it») dropped the payment plan's doors.
  // The moderator's doors and sign-in steps, reached through the API as the app
  // role. Every one asks `app_is_moderator()` or the `moderators` table first,
  // and `moderator_step_down` refuses a caller with no session like the other
  // writers. Before these were named, the test that claimed they all refused
  // the app passed on «permission denied» for every one.
  { sig: 'request_review(uuid,request_status,text)', call: "request_review($1,'open'::request_status)", open: null },
  // 36 (0264): the customer closes or reopens their own project. Derives the caller; "not
  // yours" and "not there" are one answer, as the completion door's.
  { sig: 'request_set_open(uuid,boolean)', call: 'request_set_open($1, false)', open: null },
  // H4g-1c (0299): the edit tells the applicants. Derives the caller; "not yours" and "not
  // there" are one answer, so the probe's account id names no project and is refused by name.
  // 0299's request_edit_tells_applicants: no caller and no app grant since 0511.
  // H4h-2 (0300): a withdrawal tells the applicants, a completion tells the hire. Each derives the
  // caller; "not yours" and "not there" are one answer, so the probe's account id names no project.
  { sig: 'request_withdraw_tells_applicants(uuid)', call: 'request_withdraw_tells_applicants($1)', open: null },
  { sig: 'request_complete_tells_contractor(uuid)', call: 'request_complete_tells_contractor($1)', open: null },
  // H5-1b-1 (0307): a new quote tells its customer. Derives the caller; "not yours" and "not there"
  // are one answer, so the probe's account id names no quote and is refused by name.
  { sig: 'quote_filed_tells_customer(uuid)', call: 'quote_filed_tells_customer($1)', open: null },
  // 0376's `quote_refiled_tells_customer` and 0489's `quote_reoffered_tells_customer` were declared here while core called them;
  // nothing has since 0515 and 0510, and the migration `…the_two_notice_writers_nothing_calls_are_dropped` dropped both.
  // W-8i (0343): A3 welcomes the account it made. No argument; the caller's own, and only in the transaction that
  // created it, so a probe with no session writes nothing and answers 0.
  // W-8i (0344): C9's notice to a contractor. It derives the caller (the actor) and takes the contractor; with no
  // session it writes nothing and answers 0.
  { sig: 'contractor_contacted(uuid)', call: 'contractor_contacted($1)',
    open: 'the caller is the actor, derived; with no session nobody, and 0 — it writes only for a signed-in caller' },
  { sig: 'account_welcome()', call: 'account_welcome()',
    open: 'no argument, writes only for the caller in the transaction that made their account; with no session, nobody, and 0' },
  // W-8i (0345): a customer invites a contractor to quote. Derives the caller; "not yours" and "not there" are one
  // answer, so with no session the probe's ids name no project of the caller's and it is refused by name.
  { sig: 'request_invite(uuid,uuid)', call: 'request_invite($1, $2)', open: null },
  { sig: 'ad_review(uuid,moderation_status,text,integer)', call: "ad_review($1,'approved'::moderation_status)", open: null },
  { sig: 'property_review(uuid,moderation_status,text,integer)', call: "property_review($1,'approved'::moderation_status)", open: null },
  { sig: 'listing_review(uuid,moderation_status,text,integer)', call: "listing_review($1,'approved'::moderation_status)", open: null },
  { sig: 'verification_decide(uuid,integer,verification_status,text)', call: "verification_decide($1, 1, 'verified'::verification_status)", open: null },
  // pwR5-Q3a: a press on a queue item says what the moderator SAW; this says whether the item still holds it. A caller with no session is refused by name (the elevation gate), before anything is read.
  { sig: 'moderation_state_holds(text,text,text,text,text,text)', call: "moderation_state_holds('ad', $1, 'pending')", open: null },
  // 0531: the removal of a badge already given, its own door. A caller with no session is refused by name (the elevation gate), before anything is read.
  { sig: 'verification_remove(uuid,integer,text)', call: 'verification_remove($1, 1)', open: null },
  // 0524: the moderator's own card asks whether ANOTHER live moderator exists. No argument; false with no session and for anybody who is not an elevated moderator.
  { sig: 'verification_another_moderator()', call: 'verification_another_moderator()',
    open: 'no argument, answers about the caller: whether another live moderator exists, and false for anybody who is not an elevated moderator' },
  // 46a: the contractor's ask and its withdrawal (0283) — a caller with no session is refused by name.
  { sig: 'verification_submit(verification_document,text,uuid)', call: "verification_submit('commercialRegistration'::verification_document, '1010101010', $1)", open: null },
  { sig: 'verification_withdraw()', call: 'verification_withdraw()', open: null },
  // 46b: a moderator's look at a document, recorded (0284).
  { sig: 'verification_document_open(uuid,integer)', call: 'verification_document_open($1, 1)', open: null },
  { sig: 'complaint_decide(text,complaint_status,complaint_action,text)', call: "complaint_decide('x','resolved'::complaint_status)", open: null },
  { sig: 'report_resolve(uuid,report_status,text,boolean)', call: "report_resolve($1,'dismissed'::report_status)", open: null },
  { sig: 'report_restore(uuid,text)', call: 'report_restore($1)', open: null },
  // 0399: which reports (at most 100) another moderator must decide because the CALLER is tied to a party — the door's
  // predicate as a read. A set, so a caller with no session gets no row (the probe reads that as a refusal, as
  // `moderation_bars` is read); the behaviour itself is 0399's test.
  { sig: 'reports_routed_away(uuid[])', call: 'reports_routed_away(ARRAY[$1]::uuid[])', open: null },
  // 0519: the other half of the card's question: which reports the CALLER is tied to and may decide anyway, because no other live moderator is
  // free (Decision W's deadlock permit). A set again; the behaviour is 0519's test.
  { sig: 'reports_decidable_despite_tie(uuid[])', call: 'reports_decidable_despite_tie(ARRAY[$1]::uuid[])', open: null },
  // 0519: and the third: which the CALLER is himself a party of (a party never decides), so the card says that and not «another moderator decides».
  { sig: 'reports_party_to(uuid[])', call: 'reports_party_to(ARRAY[$1]::uuid[])', open: null },
  { sig: 'review_delete(uuid,text)', call: 'review_delete($1)', open: null },
  { sig: 'moderator_elevate(uuid,bigint,inet)', call: 'moderator_elevate($1, 1)', open: null },
  { sig: 'moderator_totp_challenge()', call: 'moderator_totp_challenge()', open: null },
  { sig: 'moderator_totp_fail(uuid)', call: 'moderator_totp_fail($1)', open: null },
  { sig: 'moderator_enrol(bytea)', call: "moderator_enrol(sha256('x'))", open: null },
  { sig: 'moderator_step_down(uuid)', call: 'moderator_step_down($1)', open: null },
  // The session lifecycle, the only writer of `sessions` (`mokawlon-2f`). A
  // refresh is pre-identity by nature — the access token may have expired, so
  // the refresh token's hash is all the caller has — and like `otp_verify` it
  // answers an outcome and never hands back what it was given.
  { sig: 'session_start(bytea,bytea,device_platform,integer,text,inet)',
    call: "session_start(sha256('x'), sha256('p'))", open: null },
  { sig: 'session_rotate(bytea,bytea,integer,text,inet)',
    call: "session_rotate(sha256('x'), sha256('y'))",
    open: 'refreshing is what a caller whose access token expired does; it is found by the hash and answers an outcome' },
  { sig: 'session_logout()', call: 'session_logout()', open: null },
  { sig: 'session_logout_all()', call: 'session_logout_all()', open: null },
  { sig: 'account_record_consent(text,text)', call: "account_record_consent('terms','x')", open: null },
  { sig: 'slug_resolve(notification_target,text)',
    call: "slug_resolve('request'::notification_target,'x')",
    open: 'resolving a published address is what following a year-old link does' },
  // 0582 (legal issue 31e): a contractor's old address, a bare phone, charged to the caller's meter before it is looked up.
  { sig: 'slug_resolve_worker(text,text)',
    call: "slug_resolve_worker('x','audit-probe')",
    open: "following a contractor's year-old link is what an anonymous visitor does; the caller's address is charged first, 30 an hour" },
];

// ---------------------------------------------------------------------------
// One definition of "the code, without the prose about it"
// ---------------------------------------------------------------------------
// Three checks in this file read a function body looking for a shape, and all
// three had to learn the same thing separately: a file explaining what it does
// NOT do reads to a regex exactly like a file doing it. The query extraction ate
// a paragraph about `max(created_at)`. `ledger_lint` refused the drill over the
// sentence in its own header. This file's own lints matched their own comments.
//
// Three sites, three spellings, and `mokawlon-40` found the fourth shape none of
// them handled — a `/* */` block, which matched and therefore fired ON a comment.
// That is the safe direction for a refusing lint, and the reason to close it
// anyway is narrower: a false positive on real code is fixed by fixing the code,
// and a false positive on a COMMENT can only be fixed by rewriting somebody's
// prose or adding an allowance entry. An allowance keyed on a name, asserting
// nothing about a body, is the mechanism that switched `MAY_BE_INVOKER` off.
//
// Sharing moves the risk rather than removing it, so the helper has its own
// cases below — including a string literal containing `--`, which none of the
// three sites handled and which is the next shape in this family.
/**
 * SQL text with its comments, string literals and dollar-quoted bodies blanked, in
 * ONE left-to-right pass: whichever opens first wins, which is how the server reads
 * it. Three regexes applied in some order were wrong in either order — a `--` inside
 * a literal ate the closing quote and the INSERT after it, and literals first breaks
 * on the hundreds of comments that contain an apostrophe (`mokawlon-3e`). The bodies
 * of DO blocks are returned, since no catalogue holds them.
 *
 * DEFERRED, with no member today: an `E'…'` string with a backslash-escaped quote
 * (`E'it\\'s'`) is read as ending at that quote, so the rest of its line is misread.
 * 0 migration lines and 0 function bodies hold one (`mokawlon-3e`, measured). Add
 * the case the day one lands. This instrument's rounds closed at 653f5e40: a latent
 * hole with no member is noted here rather than fixed, unless it is behaviour or a
 * disclosure.
 */
function sqlTokens(src) {
  let code = '';
  const doBodies = [];
  let i = 0;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    if (two === '--') { const j = src.indexOf('\n', i); i = j < 0 ? src.length : j; continue; }
    if (two === '/*') { const j = src.indexOf('*/', i + 2); i = j < 0 ? src.length : j + 2; code += ' '; continue; }
    if (src[i] === "'") {
      let j = i + 1;
      while (j < src.length && !(src[j] === "'" && src[j + 1] !== "'")) j += src[j] === "'" ? 2 : 1;
      code += "''"; i = j + 1; continue;
    }
    const tag = src[i] === '$' ? /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(src.slice(i, i + 64)) : null;
    if (tag && !/[A-Za-z0-9_]$/.test(code)) {
      const end = src.indexOf(tag[0], i + tag[0].length);
      const body = src.slice(i + tag[0].length, end < 0 ? src.length : end);
      if (/\bDO\s*$/i.test(code)) doBodies.push(body);
      code += ' '; i = end < 0 ? src.length : end + tag[0].length; continue;
    }
    code += src[i]; i++;
  }
  return { code, doBodies };
}

const stripComments = (col) =>
  `regexp_replace(regexp_replace(${col}, '--[^\\n]*', '', 'g'), '/\\*.*?\\*/', '', 'gs')`;

describe('the instrument that reads code, and does not read the prose about it', () => {
  const cases = [
    ['a real guard',                    'IF p_x < 1 THEN', true],
    ['a guard split across lines',      'IF p_x\n  < 1 THEN', true],
    ['one commented out with --',       '-- IF p_x < 1 THEN', false],
    ['one inside a block comment',      '/* IF p_x < 1 THEN */', false],
    ['a block comment spanning lines',  '/* a note\n IF p_x < 1 THEN\n */', false],
    ['a block comment BESIDE a guard',  '/* about it */ IF p_x < 1 THEN', true],
    // THE KNOWN MISS, asserted rather than hoped for. A `--` inside a string
    // literal is data, not a comment, and this stripper cannot tell — so it
    // eats the rest of that line, and a guard sharing the line is hidden.
    // `mokawlon-40` named it as the next shape in this family before it was
    // written; none of the three sites it replaces handled it either.
    //
    // Left, with its direction stated: for a REFUSING lint a miss leaves you
    // exactly where you were with no check at all, while a false positive on a
    // comment can only be answered by rewriting prose or adding an allowance
    // entry — and an allowance keyed on a name, asserting nothing about a body,
    // is the mechanism that switched `MAY_BE_INVOKER` off. Closing it properly
    // needs quote tracking, which is a parser, and a parser inside a test is
    // the second implementation this file keeps deleting.
    //
    // Asserted so it cannot change silently, and so the limit is a line in a
    // test rather than a fact somebody rediscovers.
    ['a guard hidden behind -- in a string literal',
     "RAISE NOTICE 'see -- IF p_x < 1 THEN';", false],
  ];
  for (const [name, src, want] of cases) {
    test(`${name} is ${want ? 'seen' : 'not seen'}`, async () => {
      const { rows: [r] } = await db.query(
        `SELECT EXISTS (SELECT 1 FROM regexp_matches(${stripComments('$1')},
           '(IF[[:space:]]+((NOT|[(])[[:space:]]*)*p_[a-z_]+[[:space:]]*(<|>|<=|>=|=|<>))', 'g')) AS v`,
        [src.replace(/\\n/g, '\n')]);
      assert.equal(r.v, want);
    });
  }
});

// ---------------------------------------------------------------------------
// Where a trigger body uses a row WHOLE
// ---------------------------------------------------------------------------
// In a BEFORE trigger a stored generated column is NULL in NEW, so any use of the
// row as a whole — a comparison, a serialisation, a copy — carries a NULL where
// the row holds a value. Written as the forms that are SAFE, reporting everything
// else: the first version named the one unsafe form it had met, and `mokawlon-2f`
// measured four more reading a no-op update as an edit while it stayed green —
// `NEW IS DISTINCT FROM OLD`, `to_jsonb(NEW) <> to_jsonb(OLD)`, a `- ARRAY[…]`
// subtraction and `row_to_json`.
//
// The safe forms: a field (`NEW.status`), the row returned (`RETURN NEW`, `RETURN
// OLD`, and the loader's `RETURN coalesce(NEW, OLD)`), a key read (`to_jsonb(NEW)
// ->> …`), and the one comparison that can be made safe — `to_jsonb(NEW) - 'key'
// - …` — whose list the trigger check holds to every generated column. String
// literals are emptied first, so the word inside a message is not a use.
//
// BOTH ROWS, AND THE LISTS IN PAIRS. The second version read only NEW, and 2f
// measured the realistic next mistake green: somebody who knows the column is
// NULL in NEW subtracts it from NEW and compares with a bare `to_jsonb(OLD)`,
// which still holds the value. So OLD is held to the same forms, and a list on one
// side needs a list leaving out the same keys on the other. The `#>` path read is
// no longer safe either: `#> '{}'` is the whole document.
const rowUses = (src) => {
  const lists = { NEW: [], OLD: [] };
  for (const m of src.matchAll(/to_jsonb\s*\(\s*(NEW|OLD)\s*\)((?:\s*-\s*'[^']*')+)/gi)) {
    lists[m[1].toUpperCase()].push([...m[2].matchAll(/'([^']*)'/g)].map((k) => k[1]).sort().join(', '));
  }
  const unpaired = [];
  const olds = [...lists.OLD];
  for (const keys of lists.NEW) {
    const i = olds.indexOf(keys);
    if (i < 0) unpaired.push(`to_jsonb(NEW) leaves out {${keys}} and no to_jsonb(OLD) leaves out the same`);
    else olds.splice(i, 1);
  }
  for (const keys of olds) unpaired.push(`to_jsonb(OLD) leaves out {${keys}} and no to_jsonb(NEW) leaves out the same`);

  const code = src.replace(/'(?:[^']|'')*'/g, "''");
  const whole = [];
  for (const m of code.matchAll(/\b(NEW|OLD)\b/gi)) {
    const before = code.slice(0, m.index);
    const after = code.slice(m.index + m[0].length);
    const row = m[1].toUpperCase();
    if (/^\s*\.\s*"?[a-z_]/i.test(after)) continue;
    if (/\bRETURN\s+$/i.test(before) && /^\s*;/.test(after)) continue;
    if (row === 'NEW' && /\bRETURN\s+coalesce\s*\(\s*$/i.test(before) && /^\s*,\s*OLD\s*\)\s*;/i.test(after)) continue;
    if (row === 'OLD' && /\bRETURN\s+coalesce\s*\(\s*NEW\s*,\s*$/i.test(before) && /^\s*\)\s*;/.test(after)) continue;
    if (/\bto_jsonb\s*\(\s*$/i.test(before) && /^\s*\)\s*(->|-\s*'')/.test(after)) continue;
    whole.push(code.slice(Math.max(0, m.index - 25), m.index + 28).replace(/\s+/g, ' ').trim());
  }
  return { whole, unpaired };
};

describe('the instrument that finds a trigger using a row whole', () => {
  const cases = [
    // The four that passed the first version, each measured reading a no-op update as an edit.
    ['NEW compared whole',             'IF NEW IS DISTINCT FROM OLD THEN', true],
    ['to_jsonb compared with no list', 'IF to_jsonb(NEW) <> to_jsonb(OLD) THEN', true],
    ['a text[] subtraction',           "IF (to_jsonb(NEW) - ARRAY['label']) <> (to_jsonb(OLD) - ARRAY['label']) THEN", true],
    ['row_to_json',                    'IF row_to_json(NEW)::text <> row_to_json(OLD)::text THEN', true],
    // The two that passed the second, measured the same way.
    ['a list on NEW against the bare OLD', "IF (to_jsonb(NEW) - 'label_folded') IS DISTINCT FROM to_jsonb(OLD) THEN", true],
    ['the whole-document path',        "IF to_jsonb(NEW) #> '{}' IS DISTINCT FROM to_jsonb(OLD) #> '{}' THEN", true],
    ['lists leaving out different keys', "IF (to_jsonb(NEW) - 'a' - 'b') IS DISTINCT FROM (to_jsonb(OLD) - 'a') THEN", true],
    ['NEW.*',                          'SELECT NEW.* INTO r;', true],
    ['NEW serialised into a variable', 'new_j := to_jsonb(NEW);', true],
    ['OLD serialised into a variable', 'old_j := to_jsonb(OLD);', true],
    ['in lower case',                  'if new is distinct from old then', true],
    ['a field',                        "NEW.status := 'pending';", false],
    ['a field of OLD',                 'IF OLD.closed_at IS NOT NULL THEN', false],
    ['the row returned',               'RETURN NEW;', false],
    ['the old row returned',           'RETURN OLD;', false],
    ['the loader\'s bypass',           'RETURN coalesce(NEW, OLD);', false],
    ['a key read',                     '(to_jsonb(NEW) ->> TG_ARGV[0])::uuid', false],
    ['a pair of lists',                "(to_jsonb(NEW) - 'a' - 'b') IS DISTINCT FROM (to_jsonb(OLD) - 'b' - 'a')", false],
    ['a pair of lists, unbracketed',   "IF to_jsonb(NEW) - 'a' IS DISTINCT FROM to_jsonb(OLD) - 'a' THEN", false],
    ['the word inside a message',      "RAISE EXCEPTION 'a new advert, NEW as a word, needs review';", false],
  ];
  for (const [name, src, reported] of cases) {
    test(`${name} is ${reported ? 'reported' : 'not reported'}`, () => {
      const got = rowUses(src);
      assert.equal(got.whole.length + got.unpaired.length > 0, reported, JSON.stringify(got));
    });
  }
});

describe('the instrument that blanks SQL before reading it', () => {
  const cases = [
    // [name, source, a fragment the code must keep, a fragment it must not keep, DO bodies expected]
    ['a -- inside a literal does not eat what follows',
     "RAISE NOTICE 'storing -- please wait'; INSERT INTO t VALUES (f(x));", 'INSERT INTO t VALUES (f(x))', 'please', 0],
    ['an apostrophe inside a comment does not open a literal',
     "-- the owner's note" + String.fromCharCode(10) + 'UPDATE t SET a = f(a);', 'UPDATE t SET a = f(a)', 'owner', 0],
    ['a $tag$ inside $$ closes on the outer tag',
     'SELECT $$ EXECUTE $q$ SELECT g(1) $q$ $$; UPDATE t SET a = f(a);', 'UPDATE t SET a = f(a)', 'g(1)', 0],
    ['and the reverse', 'SELECT $fn$ EXECUTE $$ SELECT g(1) $$ $fn$; UPDATE t SET a = f(a);', 'UPDATE t SET a = f(a)', 'g(1)', 0],
    ['a doubled quote stays inside its literal', "SELECT 'it''s -- fine'; UPDATE t SET a = f(a);", 'UPDATE t SET a = f(a)', 'fine', 0],
    ['a positional parameter is not a dollar-quote', 'UPDATE t SET a = f($1) WHERE id = $2;', 'f($1) WHERE id = $2', 'NOT-IN-THE-SOURCE', 0],
    ['a DO body is blanked in the code and returned', 'DO $$ BEGIN UPDATE t SET a = f(a); END $$;', 'DO', 'UPDATE', 1],
  ];
  for (const [name, src, keep, drop, dos] of cases) {
    test(name, () => {
      const got = sqlTokens(src);
      assert.ok(got.code.includes(keep), JSON.stringify(got.code));
      assert.ok(!got.code.includes(drop), JSON.stringify(got.code));
      assert.equal(got.doBodies.length, dos);
    });
  }
});

describe('every foreign key can be followed cheaply', () => {
  test('each FK column is the leading column of some index', async () => {
    // Postgres indexes the REFERENCED side automatically and the referencing
    // side never. Without one, `DELETE FROM accounts` scans every child table
    // in full to check the constraint — and `deleteAccount` cascades through
    // a dozen of them.
    const missing = await rows(`
      SELECT c.conrelid::regclass::text AS tbl,
             (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                FROM unnest(c.conkey) WITH ORDINALITY k(att, ord)
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.att) AS cols
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE c.contype = 'f' AND n.nspname = 'public'
         AND NOT EXISTS (
           SELECT 1 FROM pg_index i
            WHERE i.indrelid = c.conrelid
              AND (i.indkey::smallint[])[0:array_length(c.conkey,1)-1] @> c.conkey[1:1])
         -- A foreign key whose PARENT is reference data needs no index on the
         -- child: the parent is written by a seed and never deleted, so the
         -- scan this protects against cannot happen.
         AND c.confrelid::regclass::text <> ALL ($1::text[])
       ORDER BY 1, 2`, [[...REFERENCE_TABLES]]);
    assert.deepEqual(missing, [],
      `unindexed foreign keys:\n${missing.map((m) => `  ${m.tbl}(${m.cols})`).join('\n')}`);
  });
});

describe('every table can be addressed and secured', () => {
  // Reference data is public on every board already and written only by a seed;
  // a policy on a table joined by nearly every query is a cost with no benefit.
  const NO_RLS_NEEDED = new Set([...REFERENCE_TABLES, 'pgmigrations']);

  test('every table has a primary key', async () => {
    const orphans = await rows(`
      SELECT t.relname AS tbl FROM pg_class t
        JOIN pg_namespace n ON n.oid = t.relnamespace
       WHERE n.nspname = 'public' AND t.relkind = 'r'
         AND NOT EXISTS (SELECT 1 FROM pg_constraint c
                          WHERE c.conrelid = t.oid AND c.contype = 'p')
       ORDER BY 1`);
    assert.deepEqual(orphans.map((r) => r.tbl), []);
  });

  test('every uuid primary key defaults to uuidv7, not v4', async () => {
    // Time-ordered, so it keeps index locality and so SSE backfill can be
    // `id > lastEventId` instead of a timestamp column and a tiebreak.
    const wrong = await rows(`
      SELECT c.relname AS tbl, a.attname AS col,
             pg_get_expr(d.adbin, d.adrelid) AS deflt
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        JOIN pg_constraint p ON p.conrelid = c.oid AND p.contype = 'p'
                            AND a.attnum = ANY(p.conkey) AND array_length(p.conkey,1) = 1
       WHERE n.nspname = 'public' AND a.atttypid = 'uuid'::regtype
         AND (d.adbin IS NULL OR pg_get_expr(d.adbin, d.adrelid) NOT LIKE '%uuidv7%')
       ORDER BY 1`);
    // A uuid PK that is a foreign key to its parent has no default of its own.
    const notFk = [];
    for (const r of wrong) {
      const [{ isfk }] = await rows(`
        SELECT EXISTS (SELECT 1 FROM pg_constraint c
          WHERE c.conrelid = $1::regclass AND c.contype = 'f'
            AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute
                                   WHERE attrelid = $1::regclass AND attname = $2)]::smallint[]) AS isfk`,
        [r.tbl, r.col]);
      if (!isfk) notFk.push(`${r.tbl}.${r.col}`);
    }
    assert.deepEqual(notFk, []);
  });

  test('every table has row-level security, and the debt list is gone', async () => {
    // This assertion spent nineteen migrations as a ratchet — a number that got
    // raised, twice, each time it was in the way, which is the one thing a debt
    // ceiling must not do. Then it was a named list, which could only shrink.
    // `0190_rls` is what emptied it.
    const unprotected = (await rows(`
      SELECT c.relname AS tbl FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
       ORDER BY 1`)).map((r) => r.tbl).filter((t) => !NO_RLS_NEEDED.has(t));
    assert.deepEqual(unprotected, [],
      `these tables have no row-level security:\n  ${unprotected.join('\n  ')}`);
  });

  test('and a policy that filters nothing is named or it is a bug', async () => {
    // The failure mode a reviewer named before this migration was written: a
    // policy present, syntactically correct, and filtering nothing. `USING
    // (true)` on the directory and the catalogue is the product; anywhere else
    // it is a policy that looks like a control and is not one.
    // ONE LIST, READ OUT OF THE MIGRATION, for the same reason as
    // `REFERENCE_TABLES` and with better evidence: these two copies had already
    // drifted. The migration is the original — it refuses to APPLY on a
    // `USING (true)` it does not excuse, which is earlier than any test — and
    // this file describes that decision.
    //
    // THREE tables have left the list: `applications`, whose quote was readable
    // by every rival contractor; `accounts`, now scoped to the directory, the
    // counterparties and the moderator; and `legacy_slugs`, whose `USING
    // (true)` published 3,071 phone numbers to analytics.
    //
    // All three left the POLICY and stayed on this LIST, which pre-authorised
    // putting them back: a reviewer recreated `legacy_slugs_read` verbatim and
    // the entire audit passed green. An entry here is a standing permission, so
    // the staleness check below is not tidiness — it is what stops the list
    // outliving the decision. (`mokawlon-40`, who re-added one and watched.)
    //
    // And `accounts` was still on the MIGRATION's copy until `mokawlon-90`
    // diffed the two, because the commit that removed it here — `72ba05b`, «The
    // allowlist outlived the policy» — touched only one of them.
      // ## WHAT 0190 OPENS IS NOT WHAT IS STILL OPEN
      //
      // `publicByDesignFromMigration()` reads the array in `0190_rls.sql`, and
      // that array is a statement about what THAT MIGRATION creates — it sits
      // inside 0190's own self-check, which refuses to apply if a policy it
      // makes filters nothing without being named. So a name cannot be removed
      // from it when a LATER migration scopes the table: 0190 would fail to
      // apply. Measured, by trying it — the rebuild raised out of
      // `exec_stmt_raise` on a from-empty run.
      //
      // So the allowlist for "is still open" is the migration's list minus what
      // later migrations scoped, and that subtraction is declared here.
      const SCOPED_LATER = new Map([
        ['contractor_portfolio',
         '0201: USING (NOT is_hidden) — the contractor detail page had already '
         + 'published work its owner had hidden, and nothing could stop it'],
        ['contractor_comments_legacy',
         '0201: USING (deleted_at IS NULL) — a soft delete that lived only in '
         + 'whichever query remembered it'],
        ['contractor_profiles',
         '0212, as replaced by 0214: USING (owner_visible OR app_is_moderator()) — deletion '
         + 'keeps the contact numbers (0210), so the row stops at the policy'],
        // Closed rather than scoped: its policy is dropped, so no row reaches any role but the owner.
        ['stage_transitions',
         '0544: the payment plan is retired (the owner, 27 Nov 2026: «the payemnt plan remove it»), and its matrix '
         + 'keeps its rows with row security on and no policy, like the plan\'s four other tables (pathwalk D5b)'],
      ]);
      const PUBLIC_BY_DESIGN = new Set(
        publicByDesignFromMigration().filter((t) => !SCOPED_LATER.has(t)));
    const open = (await rows(`
      SELECT tablename AS t, policyname AS p FROM pg_policies
       WHERE schemaname = 'public' AND qual = 'true' ORDER BY 1, 2`))
      .filter((r) => !PUBLIC_BY_DESIGN.has(r.t))
      .map((r) => `${r.t}.${r.p}`);
    assert.deepEqual(open, [],
      `present and filtering nothing:\n  ${open.join('\n  ')}`);

      // AND THE LIST ONLY SHRINKS.
      //
      // The three Map-shaped exemption lists in this file each have a staleness
      // check. The Set-shaped ones did not — and this is the Set where a stale
      // entry is a pre-authorised RLS regression, because it says "an open policy
      // on this table is fine" about a table whose policy was removed for cause.
      // `accounts` and `legacy_slugs` both sat here after being scoped away, so
      // re-adding either passed green. (`mokawlon-40`, who re-added one and
      // watched.)
      const withOpen = new Set((await rows(
        "SELECT tablename AS t FROM pg_policies WHERE schemaname = 'public' AND qual = 'true'"))
        .map((r) => r.t));
      // AND THE SUBTRACTION HAS THE SAME STALENESS PROBLEM IT SOLVES. An entry
      // in `SCOPED_LATER` claims a table was scoped away; if one is still open,
      // the claim is false and the subtraction is silently widening the
      // allowlist — which is the exact failure the check below exists for, one
      // level up. So it is asserted in both directions.
      const wronglyScoped = [...SCOPED_LATER.keys()].filter((t) => withOpen.has(t));
      assert.deepEqual(wronglyScoped, [],
        'these are recorded as scoped by a later migration and still carry an open '
        + `policy: ${wronglyScoped.join(', ')}`);

      const staleOpen = [...PUBLIC_BY_DESIGN].filter((t) => !withOpen.has(t));
      assert.deepEqual(staleOpen, [],
        'these tables are allowlisted to carry an open policy and carry none — an entry here '
        + 'is a standing permission, so a stale one pre-authorises its return:\n  '
        + staleOpen.join('\n  '));
  });

  test('and no table is more readable than its own children', async () => {
    // The check that would have named `applications` on the day 0190 landed.
    //
    // Being on the list above is a judgement — "public is the product here" —
    // and a judgement is what a reviewer confirms by agreeing with it. Three
    // sessions read `applications_read USING (true)`, checked it against
    // `firestore.rules:1172`, found `allow read: if true`, and marked it
    // faithful. Faithfulness is a FLOOR: it detects a port weaker than the rule
    // it replaces and is silent when the rule was itself wrong.
    //
    // This is the complement, and it needs no judgement. If a table is readable
    // by everyone while a table holding a foreign key TO it is scoped, the
    // schema disagrees with itself, and the child is the half that thought about
    // it. `negotiation_rounds` and `proposed_stages` both carried the party
    // predicate in full while their parent was open: the answer sat two policies
    // below the question. (`mokawlon-3a`, who proposed it as a query rather than
    // a habit.)
    const CHILD_MAY_BE_STRICTER = new Map([
      ['complaint_actions', 'a vocabulary; the complaints referencing it are private'],
      ['complaint_categories', 'a vocabulary; the complaints referencing it are private'],
      ['complaint_statuses', 'a vocabulary; the complaints referencing it are private'],
      ['registry_decisions', 'a vocabulary; verification requests referencing it are private'],
      ['report_reasons', 'a vocabulary; the reports referencing it are private'],
      ['report_targets', 'a vocabulary; the reports referencing it are private'],
      ['view_targets', 'a vocabulary; content_views rows are per-viewer'],
      // `contractor_portfolio` WAS HERE and left on 14 September 2026: it is no
      // longer a public parent, because `0201` scoped its read arm on
      // `is_hidden`. The staleness check below is what said so — an exemption
      // describing a pair that no longer exists is an exemption nobody
      // rechecked, and this one stopped describing anything the moment the
      // table it excused stopped being open.
      //
      // AO's entry for `contractor_profiles` left in 0212: the directory row is no
      // longer open (a deleted or suspended contractor's is refused), so the pair it
      // excused is gone — which the staleness check below said.
    ]);
    const pairs = await rows(`
      SELECT parent.relname AS parent, child.relname AS child
        FROM pg_constraint fk
        JOIN pg_class child  ON child.oid  = fk.conrelid
        JOIN pg_class parent ON parent.oid = fk.confrelid
        JOIN pg_namespace n  ON n.oid = child.relnamespace
       WHERE fk.contype = 'f' AND n.nspname = 'public'
         AND parent.relname <> child.relname
         AND EXISTS (SELECT 1 FROM pg_policies p
                      WHERE p.schemaname = 'public' AND p.tablename = parent.relname
                        AND p.cmd IN ('SELECT','ALL') AND p.qual = 'true')
         AND child.relrowsecurity
         AND NOT EXISTS (SELECT 1 FROM pg_policies p
                          WHERE p.schemaname = 'public' AND p.tablename = child.relname
                            AND p.cmd IN ('SELECT','ALL') AND p.qual = 'true')
       GROUP BY 1, 2 ORDER BY 1, 2`);
    const unexplained = pairs
      .filter((r) => !CHILD_MAY_BE_STRICTER.has(r.parent))
      .map((r) => `${r.parent} is public but ${r.child}, which references it, is scoped`);
    assert.deepEqual(unexplained, [],
      'a parent more readable than its own child is where a sensitive value hides behind '
      + `a table that looks like a lookup:\n  ${unexplained.join('\n  ')}`);

    // The list only shrinks: an exemption for a pair that no longer exists is an
    // exemption nobody rechecked.
    const parents = new Set(pairs.map((r) => r.parent));
    const stale = [...CHILD_MAY_BE_STRICTER.keys()].filter((k) => !parents.has(k));
    assert.deepEqual(stale, [],
      `these exemptions no longer describe anything: ${stale.join(', ')}`);
  });

  test('and no trigger stamps now() over a timestamp the ETL supplied', async () => {
    // The ETL replays history. A trigger that writes `now()` into a `*_at`
    // column replaces that history with the moment of migration, and the row
    // still looks perfectly valid afterwards.
    //
    // Found twice by hand before it was written down. `trg_ideabook_items_touch`
    // set its parent's `updated_at = now()` on every item insert, so a migrated
    // ideabook came out stamped with the migration and no UPDATE could put it
    // back — `touch_updated_at` would overwrite that too. Fixing the shared
    // helper fixed thirteen triggers at once and did NOT reach the fourteenth:
    // `trg_plan_stage_move` had `IF app_is_etl() THEN NEW.updated_at := now();
    // RETURN NEW; END IF;`, where the early return is the exemption and the
    // stamp beside it was incidental. That line reads as a bypass rather than
    // as an assignment, which is why a human sweep passed over it.
    //
    // So it is a catalogue query rather than a habit. (`mokawlon-90`, who found
    // the survivor and proposed the sweep.)
    const MAY_STAMP = new Map([
      // The one column where the rule inverts, and it has to be declared HERE
      // rather than argued in a comment beside the trigger — a rule with an
      // undeclared exception is a rule nobody can trust.
      //
      // `accounts.row_created_at` means "when this row arrived in THIS
      // database". For a migrated row that is load time and nothing else, so
      // the ETL is not the writer to exempt — it is precisely the writer whose
      // value would be wrong. The restore drill's count floor asks the primary
      // how many accounts existed at the instant it is restoring to, and
      // answering that with a date the ETL carried over fails a correct
      // point-in-time restore aimed before the migration. (`mokawlon-90`, on
      // the commit that added the column and locked it against the only role
      // that was never going to write it.)
      ['row_arrival',
       'row_created_at is arrival time, not history: the ETL is the writer it must override'],
    ]);
    const fns = await rows(`
      SELECT p.proname, p.prosrc FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype`);
    const stamping = fns.filter((f) => /NEW\.[a-z_]*_at\s*:=\s*now\(\)/i.test(f.prosrc));
    assert.ok(stamping.length >= 4,
      `only ${stamping.length} trigger functions stamp a timestamp — the pattern this `
      + 'test matches has probably changed, and a test that matches nothing passes');

    const unguarded = stamping
      .filter((f) => !/app_is_etl\(\)\s*THEN\s*RETURN/i.test(f.prosrc))
      .filter((f) => !MAY_STAMP.has(f.proname))
      .map((f) => f.proname);
    assert.deepEqual(unguarded, [],
      'these triggers overwrite a timestamp the ETL supplied, so a migrated row keeps the '
      + `migration's clock instead of its own history:\n  ${unguarded.join('\n  ')}\n`
      + '  Add `IF app_is_etl() THEN RETURN NEW; END IF;` before the assignment, or name '
      + 'the function in MAY_STAMP with the reason it is right.');

    const stale = [...MAY_STAMP.keys()].filter((k) => !stamping.some((f) => f.proname === k));
    assert.deepEqual(stale, [], `these exemptions describe nothing: ${stale.join(', ')}`);
  });

  test('and no loader slices a value wider than the column it writes to', async () => {
    // A class the `FIELDS` map cannot catch by construction.
    //
    // Sharing one definition between a loader and its verifier removes drift
    // between THOSE TWO and is blind to drift with the third party: both would
    // compute the same too-long string, agree with each other perfectly, and be
    // refused by the column. Eleven such caps existed in the two newest loaders
    // — `reports.details` sliced to 2000 against a column of 500, and so on —
    // and every one was latent, because no production value came close.
    //
    // Latent is the reason to fix it rather than not. A value between the two
    // caps is sliced to the wider one and then refused by the CHECK, and a
    // loader group is ONE transaction: a single over-long document number
    // aborts the whole load, at cutover, which is the moment with the least
    // appetite for a surprise. (`mokawlon-90`.)
    //
    // Attribution has to be per table block. A loose matcher blames the wrong
    // one — `social.mjs` slices `ideabooks.title` to 60 and
    // `ideabook_items.title` to 120 — and reports artifacts, which is how a
    // check like this gets switched off.
    const capOf = new Map();
    for (const r of await rows(`
      SELECT rel.relname AS tbl, att.attname AS col, pg_get_constraintdef(con.oid) AS def
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
        JOIN pg_namespace n ON n.oid = rel.relnamespace
       WHERE con.contype = 'c' AND n.nspname = 'public'`)) {
      const m = /length\((?:\(?[a-z_]+\)?)\)\s*(?:<=|BETWEEN\s+\d+\s+AND)\s*(\d+)/i
        .exec(r.def.replace(/\s+/g, ' '));
      if (!m) continue;
      const k = `${r.tbl}.${r.col}`;
      capOf.set(k, Math.min(capOf.get(k) ?? Infinity, Number(m[1])));
    }
    assert.ok(capOf.size > 50,
      `only ${capOf.size} length caps parsed out of the schema — the CHECK shape has `
      + 'probably changed, and a test that parses nothing passes');

    const dir = new URL('../../etl/src/load/', import.meta.url);
    const wider = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.mjs'))) {
      const src = readFileSync(new URL(file, dir), 'utf8');
      const at = src.indexOf('export const FIELDS');
      if (at < 0) continue;
      const body = braced(src, src.indexOf('{', at));
      for (const [table, block] of tableBlocks(body)) {
        const re = /([a-z_]+):\s*\([^)]*\)\s*=>[^,]*?str\([^,]+,\s*(\d+)\)/g;
        let m;
        while ((m = re.exec(block)) !== null) {
          const cap = capOf.get(`${table}.${m[1]}`);
          if (cap !== undefined && Number(m[2]) > cap) {
            wider.push(`${file}: ${table}.${m[1]} slices to ${m[2]}, the column allows ${cap}`);
          }
        }
      }
    }
    assert.deepEqual(wider, [],
      'a loader that slices wider than its column produces a value the column refuses, and a '
      + `loader group is one transaction:\n  ${wider.join('\n  ')}`);
  });


  test('and every definer the app can reach refuses a caller with no session', async () => {
    // The class, rather than the spelling. Two of these were asserted only
    // after each had leaked; the other four were safe because `mokawlon-40`
    // read their bodies, which is the standing this repository calls untested.
    //
    // Six is the whole list and it is the cheapest it will ever be — the same
    // argument as naming the grants while no API exists to break.
    const url = (databaseUrl())
      .replace('mokawlon_owner', 'mokawlon_app');
    const app = new pg.Client({ connectionString: url });
    await app.connect();
    const CALLS = APP_DEFINERS.map((d) => [d.call, d.open]);
    // THERE MUST BE SOMETHING TO LEAK. Without a real block between the two
    // ids, `false` is the honest answer as well as the refusal, and this whole
    // test passes whatever the guard does — which is what it did when first
    // written: a differently-spelled reintroduction of the NULL bug was caught
    // by 0150's test and sailed past this one.
    //
    // CREATED, not borrowed. The first version took `ORDER BY id LIMIT 2` from
    // whatever other files had left behind. Run this file alone and there are
    // none: `ids` is empty, the INSERT dies on a missing `$1`, the BEGIN is
    // never closed, and twenty later tests on this shared connection fail as
    // collateral — catalogue checks about views and spellings, red on a
    // database where nothing is wrong with any of them. The guard below sat
    // AFTER the INSERT, so the case it was written to diagnose was the one case
    // it could not reach. (`mokawlon-40`, who ran the file by itself.)
    const ids = [];
    try {
      await db.query('BEGIN');
      for (const phone of ['+966550000901', '+966550000902']) {
        ids.push((await db.query(
          `INSERT INTO accounts (phone, name) VALUES ($1,'تدقيق') RETURNING id`,
          [phone])).rows[0].id);
      }
      await db.query("SELECT set_config('app.account_id',$1,true)", [ids[0]]);
      await db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', ids);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
    assert.equal((await db.query(
      'SELECT blocked_between($1,$2) AS v', ids)).rows[0].v, true,
      'the fixture this test needs is not there, so it would pass vacuously');
    const leaked = [];
    for (const [call, open] of CALLS) {
      const n = (call.match(/\$\d/g) || []).length;
      let refused = false, answer;
      try {
        await app.query('BEGIN');
        await app.query("SELECT set_config('app.role','guest',true)");
        const r = await app.query(`SELECT ${call} AS v`, ids.slice(0, n));
        answer = r.rows[0].v;
      } catch (e) { refused = true; answer = e.code; }
      finally { await app.query('ROLLBACK').catch(() => {}); }
      // Refused outright, or refused by returning the answer that tells the
      // caller nothing — `false` for the block checks, NULL for `plan_role_of`,
      // which says "you are not a party to this" — or open and saying why.
      // Anything else is a definer answering a stranger.
      const ok = refused || answer === false || answer === null || open !== null;
      if (!ok) leaked.push(`${call} answered ${JSON.stringify(answer)} to a caller with no session`);
    }
    await app.end();
    // Exact rather than scoped-by-luck, now that the rows are this test's own.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE id = ANY($1)', [ids]);
    await db.query('COMMIT');
    assert.deepEqual(leaked, [],
      `these answered a caller who proved nothing:\n  ${leaked.join('\n  ')}`);
  });

  test('every relation the app may SELECT can actually be read by the app', async () => {
    // The general form of four separate findings this week, all of which are
    // one thing: A TEST THAT CANNOT OCCUPY THE POSITION IT IS ASSERTING ABOUT.
    // `trg_slug_not_reserved` verified as the owner. `SET LOCAL` outside a
    // transaction, so a test about the ETL ran as an ordinary owner session.
    // A fixture that could not reach its own state. And the project board,
    // which every test read as the owner — the one role that bypasses RLS and
    // therefore the one role for which the recursion never happened.
    //
    // Reading every app-visible relation AS THE APP, with a session, would have
    // caught `plan_board` the day it landed rather than the day somebody swept.
    // Nothing else here requires a new view or policy to be read by the role
    // that will read it in production. (`mokawlon-40`.)
    //
    // The assertion is "does not raise", not "returns rows" — most of these are
    // legitimately empty for a caller who is party to nothing, and an empty
    // answer is the policy working.
    const url = (databaseUrl());
    // ALL THREE non-owner roles, not just the app. `project_plans_party` names
    // three, and all three blew the stack — measuring one would have found the
    // bug and understated it. (`mokawlon-90`.)
    const who = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966550000903','قارئ') RETURNING id`)).rows[0].id;
    // WHAT THIS PROVES DEPENDS ON THE DATA, and saying so is the difference
    // between a claim about the schema and a claim about the schema and the
    // rows it happened to have. `mokawlon-90` rebuilt from empty, put the
    // recursive `plan_role_of` back, and watched this pass: a policy needs a
    // row to be evaluated on, so on an empty database the sweep cannot see the
    // bug it was written for — and `run-each-alone.sh` is exactly the context
    // that empties it. The detector below covers that case and this does not.
    //
    // So it reports what it could not exercise, the way the generated-column
    // check two tests down already does. Nothing can fix the coverage short of
    // seeding every table; this converts the green from "the app can read
    // everything" into "the app can read everything, and here are the N I could
    // not put a row in".
    const seen = {}, vacuous = {};
    // The bill for an exact count arrived one commit later and in the form we
    // predicted: the number is in a different file from the change that moves
    // it. So the failure names the DELTA rather than the totals — the person
    // editing this can see it is the three tables they just revoked rather than
    // counting to a hundred and twelve. (`mokawlon-40`, who caught it stale.)
    // `mokawlon_app` DROPPED FROM 113 TO 110 ON PURPOSE, and the three are
    // `listings`, `properties` and `sponsored_ads`. Each now hides its
    // login-phone columns — `legacy_slug`, `legacy_key`, `legacy_contact_phone`
    // — and `location_raw` from the app role, and `app_hide_cols` implements
    // that by taking the table-level grant away and giving back the columns that
    // remain. So `has_table_privilege(…, 'SELECT')` is false for those three
    // while every safe column is still readable, and `SELECT *` on them is
    // "permission denied for table" rather than a seller's phone number.
    //
    // That is the intended state and the count is the evidence for it: the app
    // holds no blanket read on any table carrying a login phone. If this number
    // goes back UP, a table-level grant has been restored and the columns came
    // with it.
    // `mokawlon_app` 110 -> 106 and `mokawlon_ro` 77 -> 76: `app_hide_cols` on
    // `reviews`, `conversations`, `messages` and `notifications` takes the TABLE
    // grant away and gives the columns back by name, so `has_table_privilege`
    // goes false for a role that can still read almost every column. Four tables
    // for the app, and `reviews` for analytics as well. Losing table-level SELECT
    // is the mechanism, not a side effect: it is what makes a wildcard view over
    // one of these tables refuse to resolve.
    // `mokawlon_worker: 0`, AND THE NUMBER IS THE POINT. It was 117 — every
    // relation in the schema — from a blanket `ALTER DEFAULT PRIVILEGES ... GRANT
    // SELECT ... TO mokawlon_worker` sitting directly beneath a comment saying
    // the worker "is granted **nothing** by default, and that is the whole
    // design". Same commit, so a self-contradiction rather than drift; the write
    // half of that design was enforced below and the read half was only ever a
    // sentence.
    //
    // It was 1 until 0332: `project_plans`, whose RLS policy names the worker, and
    // which showed it nothing. The policy admits a party to the plan, and
    // `app_account_id()` believes only the app and the owner, so with a real plan
    // in place the worker read no row with no account set, as the customer or as
    // the contractor (mokawlon-2a's reviewer, GR-1 G3), and 0332 revoked it.
    // Everything it needs it reaches through a definer function, which is what
    // the comment describes: "it reads, and it asks the functions to write".
    // (`mokawlon-fa` found the contradiction; `mokawlon-3a` and I each measured
    // the cost of removing it at three functional assertions.)
    // `mokawlon_app` 105 -> 106 and `mokawlon_ro` 76 -> 77: `request_shown` (0317), the view of
    // every project a visitor may open, which the closed tab and the project page read. It holds
    // `request_board`'s grants exactly (0317's test compares the two), so the two roles that read
    // the open board read it, and the worker does not.
    // `mokawlon_app` 106 -> 103, `mokawlon_worker` 1 -> 0 and `mokawlon_ro` 77 -> 75: 0332 revoked
    // the reads that could return no row. The app's `app_write_surface`, `complaint_counters` and
    // `outbox`, and analytics' first two, were table grants; the app's `moderators` and analytics'
    // six were column grants, which this count never saw (GR-1).
    // `mokawlon_app` 103 -> 104 and `mokawlon_ro` 75 -> 76: `contractor_portfolio_photos` (0365), a project's pictures
    // after its cover, read as the project is read (its policy asks the parent), by the two roles that read the
    // portfolio; the worker reads neither.
    // `mokawlon_app` 104 -> 106: `advert_contacts` and `property_deals` (0396), the property deal's two tables. The app reads
    // them under their policies (the owner reads the contacts of their own ads; the two parties read their deal); the
    // reporting role and the worker read neither.
    // `mokawlon_app` 106 -> 108: `property_reviews` and `account_ratings` (0402), the property rating and the two counters. The app
    // reads them under their policies (a live account's are public); the reporting role and the worker read neither.
    // `mokawlon_app` 108 -> 110: `listing_deals` and `listing_reviews` (0413), the goods deal and the goods rating, read under
    // their policies (the two parties read their deal; a live account's ratings are public); the other two roles read neither.
    // `mokawlon_app` 110 -> 112: `milestones` and `project_asks` (0481), a project's milestones and the asks about them, read
    // under their policies (the hire's two people); the other two roles read neither.
    // `mokawlon_app` 112 -> 113: `quote_price_lines` (0501), an offer's own price lines, read under its policies (the quote's
    // contractor, its project's customer, a moderator); the other two roles read none.
    // `mokawlon_app` 113 -> 114: `offer_changes` (0513), the log of what a contractor did to a sent offer («حدد السعر», «تحديث التفاصيل», the
    // one re-split of an agreed offer), read under its policies (the offer's contractor, its project's customer, a moderator); the other two
    // roles read none.
    // `mokawlon_app` 114 -> 115: `offer_message_log` (0513, the review's HIGH-1), every message a contractor wrote through «تحديث التفاصيل», in order. Granted
    // SELECT under ONE policy, `app_is_moderator()`: a party to the offer is a `mokawlon_app` connection too and reads none of it (column grants cannot tell a
    // moderator from a party, so the record is a table of its own); the other two roles read none.
    // `mokawlon_app` 115 -> 116: `schedule_rounds` (0514), the schedule talk of an offer, read under its policies (the offer's contractor, its project's
    // customer, an elevated moderator); the other two roles read none.
    // `mokawlon_app` 116 -> 110: 0544 (pathwalk D5b) took the app's read of the payment plan's five tables (`project_plans`,
    // `plan_stages`, `plan_stage_photos`, `plan_stage_events`, `stage_transitions`) and dropped its view (`plan_board`): the rows
    // are kept, and only the owner reads them. `mokawlon_ro` 76 -> 74 by the same migration: analytics read `plan_board` and
    // `stage_transitions` (measured on a database before and after 0544), and reads neither now.
    const EXPECTED_READABLE = {
      mokawlon_app: 110, mokawlon_worker: 0, mokawlon_ro: 74,
    };
    const rels_total = (role) => EXPECTED_READABLE[role];
    const lastSeen = {};
    // Every role's client is closed in the `finally` below. The exact-count `assert.fail` further down fires between the connect
    // and the `c.end()`, and an open client keeps node alive after the last test: a red here did not fail the run, it never
    // finished it (a grant given to mokawlon_ro hung this file for 15 minutes, found by a mutation round).
    const opened = [];
    try {
      for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
        const c = new pg.Client({ connectionString: url.replace('mokawlon_owner', role) });
        await c.connect();
        opened.push(c);
        const rels = (await db.query(`
          SELECT c.relname AS r FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m')
             AND has_table_privilege($1, c.oid, 'SELECT')
           ORDER BY 1`, [role])).rows.map((x) => x.r);
        // An exact count per role, not a floor: `>= 60` would permit half the
        // schema becoming unreadable while still reading as a guard, which is
        // the `got > want` shape in a different costume. (`mokawlon-90`.)
        //
        // The figure lives in `EXPECTED_READABLE` and nowhere else. This comment
        // said "there are 118 app-readable relations" beside a constant of 110 —
        // a second copy of a number, already stale, in the argument for pinning
        // it exactly. (`mokawlon-52`.)
        lastSeen[role] = rels;
        if (rels.length !== EXPECTED_READABLE[role]) {
          const other = role === 'mokawlon_app' ? 'mokawlon_worker' : 'mokawlon_app';
          const diff = lastSeen[other]
            ? rels.filter((x) => !lastSeen[other].includes(x)).join(', ') : '';
          assert.fail(
            `${role} can SELECT ${rels.length} relations, not ${EXPECTED_READABLE[role]}. `
            + 'A grant appeared or vanished; update the constant once you know which. '
            + (diff ? `Readable by ${role} and not by ${other}: ${diff}` : ''));
        }
        const broke = [], empty = [];
        const ctx = async () => {
          await c.query('BEGIN');
          await c.query("SELECT set_config('app.role','user',true)");
          await c.query("SELECT set_config('app.account_id',$1,true)", [who]);
        };
        await ctx();
        for (const r of rels) {
          try {
            const got = await c.query(`SELECT * FROM "${r}" LIMIT 1`);
            if (got.rowCount === 0) empty.push(r);
          }
          catch (e) { broke.push(r); await c.query('ROLLBACK').catch(() => {}); await ctx(); }
        }
        await c.query('ROLLBACK').catch(() => {});
        await c.end();
        seen[role] = broke; vacuous[role] = empty;
      }
    } finally {
      for (const c of opened) await c.end().catch(() => {});
      await db.query('BEGIN');
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query('DELETE FROM accounts WHERE id = $1', [who]);
      await db.query('COMMIT');
    }

    assert.deepEqual(seen.mokawlon_app, [],
      `the application cannot read these at all, whatever the policy says:\n  ${seen.mokawlon_app.join('\n  ')}`);
    assert.deepEqual(seen.mokawlon_worker, [],
      `the worker cannot read these at all:\n  ${seen.mokawlon_worker.join('\n  ')}`);

    // ANALYTICS HOLDS SEVENTEEN GRANTS IT CANNOT USE, and this pins the set so
    // it can only change deliberately. Thirteen predate today: the view is
    // `security_invoker`, so reading it needs SELECT on a base table analytics
    // never had. Four became refusals when the twelve unusable table grants
    // were revoked — `plan_board`, `hire_history`, `contractor_directory` and
    // `saved_all` returned a plausible zero before that and name a table now,
    // which is the direction to fail in.
    //
    // Not revoked here, because several of these are boards analytics plainly
    // ought to read — `listings_live`, `properties_live`, `complaints_public`,
    // `contractor_directory` — and making them readable is a decision about
    // what the platform measures rather than a grant to delete. It is owner
    // decision G in `YOUR-STEPS.md`. What this assertion buys meanwhile is that
    // an eighteenth cannot arrive quietly. (`mokawlon-90`, who found the class
    // and did the transitive walk that showed it was views, not tables.)
    // `plan_board` left this list when 0544 dropped the view with the payment plan (pathwalk D5b): it shrank because the
    // view is gone, not because analytics was granted anything.
    const ANALYTICS_CANNOT_READ = [
      'chat_threads', 'chat_threads_open', 'complaint_evidence_public', 'complaint_queue',
      'complaint_timeline_public', 'complaints_public', 'contractor_directory',
      'hire_history', 'ideabook_contents', 'listings_awaiting_category', 'listings_live',
      'properties_live', 'report_queue', 'saved_all', 'sponsored_ads_live',
      'verification_queue',
    ];
    // Reported, not asserted: a long list here is the correct answer under
    // `run-each-alone.sh` and a short one is the correct answer under `npm
    // test`. Asserting either would be asserting which files ran.
    for (const role of Object.keys(vacuous)) {
      if (vacuous[role].length > rels_total(role) * 0.9) {
        // eslint-disable-next-line no-console
        console.log(`    (${role}: read ${vacuous[role].length} relations with no rows — `
          + 'this run proves little about policies that need one)');
      }
    }
    assert.deepEqual(seen.mokawlon_ro, ANALYTICS_CANNOT_READ,
      'the set of views analytics holds but cannot read has changed. Growing means a new grant '
      + 'that can never be used. Shrinking is good ONLY if a view left because a reporting view '
      + 'without contact columns replaced it (owner decision G) — if it left because analytics was '
      + 'granted a contact column, that is the disclosure the next test forbids: undo the grant.');
  });

  test('analytics never holds a contact column, whatever it is granted to read the boards (decision G)', async () => {
    // OWNER DECISION G: reporting sees the money and the public boards. The two board
    // views carry the advertiser's phone, so the boards open to reporting as separate
    // views WITHOUT the contact columns — never by granting reporting the phone.
    //
    // This is that rule, executable. It was prose in YOUR-STEPS, and the only test
    // that noticed `GRANT SELECT (contact_phone) ON properties TO mokawlon_ro` was the
    // unusable-grant list above — whose message then told the person who had just
    // granted the phone that a shrinking list was good (`mokawlon-84`, measured).
    //
    // A LITERAL LIST, measured on 16 Sep 2026 as every phone, email, national-id and
    // raw-location column analytics is refused — and on 17 Sep, every IP address it
    // is refused (`mokawlon-84`, K1). Exact coordinates, national addresses and map
    // links are NOT here: the owner answered on 17 Sep that reporting keeps them. Not derived from the catalogue: a
    // guard reading its expectation from the grants it guards cannot see them change.
    const NEVER = [
      'account_identity.national_id_enc', 'account_identity.national_id_hmac',
      'accounts.email', 'accounts.legacy_phone', 'accounts.location_raw', 'accounts.phone',
      'accounts.previous_phone',
      'complaints.against_phone', 'complaints.intake_ip', 'complaints.complainant_email',
      'complaints.complainant_national_id_enc', 'complaints.complainant_phone',
      'contractor_profiles.contact_phone', 'contractor_profiles.whatsapp_phone',
      'demo_accounts.phone',
      'moderator_elevations.ip', 'nafath_transactions.ip',
      'listings.contact_phone', 'listings.legacy_contact_phone', 'listings.location_raw',
      'otp_requests.phone', 'otp_requests.request_ip',
      'properties.contact_phone', 'properties.legacy_contact_phone', 'properties.location_raw',
      'requests.location_raw',
      'sessions.ip',
      'signup_tickets.ip', 'signup_tickets.phone',
      'sponsored_ads.contact_phone', 'sponsored_ads.legacy_contact_phone', 'sponsored_ads.location_raw',
    ];
    const held = [];
    for (const tc of NEVER) {
      const [t, c] = tc.split('.');
      const { rows: [r] } = await db.query(
        `SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = $1::regclass AND attname = $2 AND NOT attisdropped) AS exists,
                has_column_privilege('mokawlon_ro', $1::regclass, $2, 'SELECT') AS granted`, [t, c]);
      assert.ok(r.exists, `${tc} no longer exists, so this entry guards nothing — remove it or name its successor`);
      if (r.granted) held.push(tc);
    }
    assert.deepEqual(held, [],
      'analytics can read a contact column. Owner decision G opens the boards to reporting through '
      + 'views WITHOUT contact columns, never by granting them — revoke this, and build the reporting view.');
    // CONTROL: the function discriminates — analytics does hold a public column.
    const { rows: [ctl] } = await db.query(
      `SELECT has_column_privilege('mokawlon_ro', 'properties'::regclass, 'title', 'SELECT') AS v`);
    assert.equal(ctl.v, true, 'analytics holds no ordinary column either, so the refusals above prove nothing');
  });

  test('and no policy calls an invoker that reads the policy own table', () => {
    // The class the project board belonged to, as a catalogue query rather than
    // as a memory. A policy whose USING or WITH CHECK calls a NON-definer
    // function whose body reads the policy's own table recurses: reading the
    // table evaluates the policy, the policy calls the function, the function
    // reads the table. Postgres's own "infinite recursion detected in policy"
    // cannot see it, because the self-reference is inside a function rather
    // than in the policy expression — so it blows the stack instead of naming
    // the cause. That is what `plan_role_of` did to `project_plans`, and it
    // made the project board unreadable by every role except the owner.
    //
    // `mokawlon-40` wrote it and verified it BOTH ways: it names
    // `project_plans_party -> plan_role_of` when the invoker is put back, and
    // it is silent on the schema as it stands. `mokawlon-90` then walked past
    // it twice — once through a `security_invoker` VIEW and once through a
    // second function — with both probes recursing identically. Both are caught
    // now, and neither was contrived: the view hop is the house convention and
    // the function hop is a refactor. It reports the ROOT only —
    // `plan_stages` and `plan_board` recursed through `project_plans` rather
    // than through themselves — which is right, because fixing the root fixed
    // all three and listing the victims makes the output harder to act on.
    return db.query(`
      WITH RECURSIVE
      -- EXACT, because pg_rewrite records view -> base. The view hop needs no
      -- text at all, and it is the realistic one: security_invoker views are
      -- the house convention here, so a helper written against the read view
      -- rather than the table is the natural thing to reach for.
      viewdep AS (
        SELECT v.oid AS root, t.oid AS base
          FROM pg_class v
          JOIN pg_rewrite rw ON rw.ev_class = v.oid
          JOIN pg_depend d ON d.objid = rw.oid AND d.classid = 'pg_rewrite'::regclass
          JOIN pg_class t ON t.oid = d.refobjid AND t.relkind IN ('r','v','m','p')
         WHERE v.relkind = 'v' AND t.oid <> v.oid
        UNION
        SELECT vd.root, t.oid FROM viewdep vd
          JOIN pg_rewrite rw ON rw.ev_class = vd.base
          JOIN pg_depend d ON d.objid = rw.oid AND d.classid = 'pg_rewrite'::regclass
          JOIN pg_class t ON t.oid = d.refobjid AND t.relkind IN ('r','v','m','p')
         WHERE t.oid <> vd.base),
      -- TEXT, AND THIS HOP STAYS TEXT. Postgres records no function -> relation
      -- dependency for a \$\$-quoted body — which is why you can drop a table a
      -- function reads — so no version of this can be exact at the last step.
      -- Widening it further would buy coverage without buying a boundary.
      reach AS (
        SELECT f.oid AS fn, f.proname, c.oid AS rel
          FROM pg_proc f
          JOIN pg_class c ON c.relnamespace = 'public'::regnamespace
                         AND c.relkind IN ('r','v','m','p')
         WHERE f.pronamespace = 'public'::regnamespace AND NOT f.prosecdef
           AND f.prosrc ~ ('\\m' || c.relname || '\\M')),
      -- One hop of function indirection, also text. Extracting a lookup into a
      -- helper is a refactor rather than a mistake, so it is the one to expect.
      reach2 AS (
        SELECT g.oid AS fn, g.proname, r.rel
          FROM pg_proc g
          JOIN reach r ON g.prosrc ~ ('\\m' || r.proname || '\\s*\\(')
         WHERE g.pronamespace = 'public'::regnamespace AND NOT g.prosecdef
           AND g.oid <> r.fn),
      all_reach AS (
        SELECT fn, proname, rel FROM reach
        UNION SELECT fn, proname, rel FROM reach2
        UNION SELECT r.fn, r.proname, vd.base FROM reach r JOIN viewdep vd ON vd.root = r.rel
        -- BOTH SIDES. The view expansion was applied to the direct reach and
        -- not to the indirect one, so policy -> helper -> helper -> view ->
        -- table walked past: both of the hops at once, and by the argument for
        -- each of them separately — if you extract a lookup into a helper, the
        -- read view is what you reach for, so the combination is likelier than
        -- either alone rather than rarer. (mokawlon-40, who built it and
        -- watched it blow the stack.)
        --
        -- This does not widen the stated boundary. It is still one function
        -- hop; the exact half now reaches wherever the text half does.
        UNION SELECT r2.fn, r2.proname, vd.base
          FROM reach2 r2 JOIN viewdep vd ON vd.root = r2.rel)
      SELECT DISTINCT p.tablename || '.' || p.policyname || ' -> ' || a.proname || '()' AS hit
        FROM pg_policies p
        JOIN pg_class pc ON pc.relname = p.tablename
                        AND pc.relnamespace = 'public'::regnamespace
        JOIN all_reach a ON a.rel = pc.oid
       WHERE p.schemaname = 'public'
         AND coalesce(p.qual, '') || coalesce(p.with_check, '')
             ~ ('\\m' || a.proname || '\\s*\\(')
       ORDER BY 1`).then(({ rows }) => {
      const hits = rows.map((r) => r.hit);
      assert.deepEqual(hits, [],
        'these policies call a SECURITY INVOKER function that reads the policy own table, '
        + `which recurses until the stack runs out for every role but the owner:\n  ${hits.join('\n  ')}`);
    });
  });

  test('and every write the app is declared to do is admitted by some policy', () => {
    // The write side of the readability sweep, and it found the same shape with
    // the verb changed: `otp_requests`, `rate_limits` and `signup_tickets` were
    // declared app-writable, granted, RLS on, and had NO POLICY AT ALL. Every
    // write the application attempted raised `new row violates row-level
    // security policy` — the OTP path, the rate limit that guards it, and
    // signup. The whole of login, for everyone, at cutover.
    //
    // It hid in the same place `plan_board` did. `app_write_surface` reconciles
    // the DECLARATION against the GRANTS, and the grants were right. Whether
    // any policy admits the write is a third fact nothing compared.
    // (`mokawlon-40`.)
    //
    // Static on purpose. It proves less than attempting each write would — a
    // policy can exist and still refuse every row — but it needs no valid row
    // per table, which is where the behavioural version would rot. Same
    // division as the recursion detector and the readability sweep: a cause
    // named statically, a symptom proved by running.
    return db.query(`
      WITH d AS (SELECT table_name, unnest(ARRAY['INSERT','UPDATE','DELETE']) AS cmd,
                        unnest(ARRAY[ins, upd, del]) AS declared FROM app_write_surface)
      SELECT d.table_name || ' ' || d.cmd AS hit
        FROM d JOIN pg_class c ON c.relname = d.table_name AND c.relkind = 'r'
       WHERE d.declared AND c.relrowsecurity
         AND NOT EXISTS (SELECT 1 FROM pg_policies p
                          WHERE p.schemaname = 'public' AND p.tablename = d.table_name
                            AND (p.cmd = d.cmd OR p.cmd = 'ALL')
                            -- A RESTRICTIVE policy is not an admission. It only
                            -- subtracts, and with no permissive policy beside
                            -- it every write is denied — the same error, on the
                            -- same shape, that this test exists to prevent.
                            -- Latent today, since the schema uses none, and
                            -- worth closing because a restrictive policy is
                            -- exactly what somebody reaches for to add a SECOND
                            -- condition to a table that already has one.
                            -- (mokawlon-90, who planted one and watched this
                            -- stay silent. No backticks: this comment is inside
                            -- a JS template literal, which has now eaten three.)
                            AND p.permissive = 'PERMISSIVE'
                            AND ('mokawlon_app' = ANY(p.roles) OR 'public' = ANY(p.roles)))
       ORDER BY 1`).then(({ rows }) => {
      const hits = rows.map((r) => r.hit);
      assert.deepEqual(hits, [],
        'the write surface declares these and no policy admits them, so every attempt '
        + `raises rather than writing:\n  ${hits.join('\n  ')}`);
    });
  });

  test('and no role holds SELECT it can never use', async () => {
    // `mokawlon-90`: `mokawlon_ro` held SELECT on the plan tables while the
    // only policy naming it keys on `app_account_id()` — which analytics does
    // not have, in any session, by design. A crash hid that until `plan_role_of`
    // became a definer; then it became a clean zero, and an analytics query
    // returning 0 reads as "no projects" rather than as "you may not ask".
    //
    // Twelve tables were in that state, and 0190 revoked them. `bootstrap.sql`
    // grants SELECT on every table to analytics by default, so the next
    // party-scoped table arrives in exactly this condition.
    //
    // TWO WAYS TO HOLD A READ THAT RETURNS NOTHING, and the sweep asks both:
    //   - every policy that admits the role keys on a caller it can never be —
    //     asked of analytics and the worker, which have no account id. The worker
    //     reads through SECURITY DEFINER functions that run as the owner, which
    //     is what `bootstrap.sql` means by "it reads, and it asks the functions to
    //     write", but a direct SELECT it cannot use is asserted all the same;
    //   - row security is on and NO permissive policy for reading admits the role
    //     at all, which hides every row from every role but the owner — asked of
    //     the app too, since no session of any login can use it. Until GR-1's
    //     round this arm did not exist: the population was tables with a policy,
    //     so the plainest zero was outside it (mokawlon-2a's reviewer, GR-1 F2).
    //
    // ASKED OF ANY COLUMN since GR-1, through `has_any_column_privilege`. Until
    // then it asked `has_table_privilege`, and `app_hide_cols` takes a role's
    // table grant away and gives back the columns it does not hide, by name — so
    // six tables were invisible here (LB-6g F3's class, found by the sweep of
    // every privilege question in this package).
    //
    // KNOWN held thirteen until 0332 revoked them: analytics' column grants on six tables from
    // 0140, 0150 and 0160; analytics' and the app's SELECT on `app_write_surface` and
    // `complaint_counters`; the app's on `moderators` and `outbox`; and the worker's
    // `project_plans`. It is empty now, and stays a list so that the next one is a decision.
    //
    // AN EMPTY LIST IS A SWEEP WITH NO MEMBER, so each arm shows it can find one for every role
    // it asks, on a table made for it in a transaction that is rolled back. While the thirteen
    // were listed, their staleness check was that control.
    const KNOWN = [];
    const ZERO = `
      WITH sel AS (
        SELECT tablename, qual, roles FROM pg_policies WHERE cmd IN ('ALL','SELECT'))
      SELECT r.rolname || ' ' || s.tablename AS hit
        FROM sel s
        CROSS JOIN (VALUES ('mokawlon_ro'), ('mokawlon_worker')) r(rolname)
       WHERE (r.rolname = ANY(s.roles) OR 'public' = ANY(s.roles))
       GROUP BY r.rolname, s.tablename
      HAVING bool_and(s.qual LIKE '%app_account_id()%' OR s.qual LIKE '%plan_role_of%')
         AND bool_and(s.qual NOT LIKE '%app_is_system%')
         AND bool_and(s.qual NOT LIKE '%app_is_moderator%')
         AND bool_or(has_any_column_privilege(r.rolname, s.tablename, 'SELECT'))
      UNION
      SELECT r.rolname || ' ' || c.relname
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN (VALUES ('mokawlon_app'), ('mokawlon_ro'), ('mokawlon_worker')) r(rolname)
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
         AND has_any_column_privilege(r.rolname, c.oid, 'SELECT')
         -- A restrictive policy only subtracts: beside no permissive one, it
         -- admits nothing, so it does not take a table out of this arm.
         AND NOT EXISTS (SELECT 1 FROM pg_policies p
                          WHERE p.schemaname = 'public' AND p.tablename = c.relname
                            AND p.cmd IN ('ALL', 'SELECT') AND p.permissive = 'PERMISSIVE'
                            AND (r.rolname = ANY(p.roles) OR 'public' = ANY(p.roles)))
       ORDER BY 1`;
    const found = async (q) => (await db.query(q)).rows.map((r) => r.hit);
    const hits = await found(ZERO);
    const stale = KNOWN.filter((t) => !hits.includes(t));
    assert.deepEqual(stale, [], `paid, so take them off the list: ${stale.join(', ')}`);
    const fresh = hits.filter((t) => !KNOWN.includes(t));
    assert.deepEqual(fresh, [],
      'these roles hold SELECT on tables whose policies admit no row they can ever see, so every '
      + `query against them returns a plausible zero:\n  ${fresh.join('\n  ')}`);

    const planted = async (plant) => {
      await db.query('BEGIN');
      try { await db.query(plant); return await found(ZERO); } finally { await db.query('ROLLBACK'); }
    };
    // The first arm: a read policy for analytics and the worker, keyed on an account id.
    const keyed = await planted(`
      CREATE TABLE zz_zero_probe (id int PRIMARY KEY, account_id uuid);
      ALTER TABLE zz_zero_probe ENABLE ROW LEVEL SECURITY;
      GRANT SELECT ON zz_zero_probe TO mokawlon_ro, mokawlon_worker;
      CREATE POLICY zz_zero_probe_own ON zz_zero_probe FOR SELECT TO mokawlon_ro, mokawlon_worker
        USING (account_id = app_account_id())`);
    // The second: row security on and no policy at all.
    const bare = await planted(`
      CREATE TABLE zz_zero_probe (id int PRIMARY KEY);
      ALTER TABLE zz_zero_probe ENABLE ROW LEVEL SECURITY;
      GRANT SELECT ON zz_zero_probe TO mokawlon_app, mokawlon_ro, mokawlon_worker`);
    for (const [arm, got, roles] of [['keyed', keyed, ['mokawlon_ro', 'mokawlon_worker']],
                                     ['bare', bare, ['mokawlon_app', 'mokawlon_ro', 'mokawlon_worker']]]) {
      for (const role of roles) {
        assert.ok(got.includes(`${role} zz_zero_probe`),
          `control: the ${arm} arm did not find ${role}'s planted read, so it cannot have a member`);
      }
    }
  });

  test('and no CHECK relating two columns lapses when one of them is NULL', () => {
    // The same NULL question as the guards below, asked of the constraint
    // layer. A CHECK passes when it evaluates to NULL, so a rule relating two
    // columns silently stops applying the moment either is unset — `CHECK
    // (a <= b)` is no rule at all for a row with no `b`.
    //
    // Single-column range checks are exempt on purpose and are the large
    // majority: `hourly_rate_minor >= 0` over a nullable column means "when it
    // is set, it is not negative", which is what an optional field should say.
    //
    // THE CLEARING TERM MUST NAME THE NULLABLE COLUMN IT CLEARS. The first
    // version asked only whether the constraint text mentioned `IS NULL`,
    // `coalesce` and friends anywhere — a clearing text check, written one test
    // above the comment explaining why those are the dangerous direction.
    // `mokawlon-90` planted `CHECK (coalesce(budget,0) >= 0 AND opened_at <=
    // closed_at)`: cleared by a coalesce on a third column while the
    // cross-column rule lapsed exactly as advertised. They also pulled all 38
    // constraints the loose version cleared and confirmed the ANSWER was right
    // in every one — it was the mechanism that could be talked into it.
    // `\b`, not `\m`/`\M` — those are Postgres's word boundaries and in a
    // JavaScript regex they are the literal letters `m` and `M`, so the first
    // version of this pattern matched nothing and flagged every constraint in
    // the schema. A sweep that flags everything is as useless as one that
    // flags nothing; it just fails in the direction you notice.
    const SAFE = (col) => [
      `\\b${col}\\b\\s+IS\\s+(NOT\\s+)?(NULL|DISTINCT)`,
      // `IS NOT FALSE` and its siblings are NULL-safe too, and the schema was
      // already using one before anybody swept it.
      `\\b${col}\\b\\s+IS\\s+(NOT\\s+)?(TRUE|FALSE|UNKNOWN)`,
      `coalesce\\s*\\([^)]*\\b${col}\\b`,
      `num_nonnulls\\s*\\([^)]*\\b${col}\\b`,
    ].join('|');
    const EXEMPT = new Map([
      // `CHECK (reporter_id IS NULL OR reporter_id <> reported_id)`.
      // `reported_id` is nullable only through `ON DELETE SET NULL`
      // (`0120_reports.sql:132`), and when it is NULL there is no reported
      // account for the reporter to equal — the lapse is vacuous.
      ['reports_check', 'reported_id is nullable only by ON DELETE SET NULL; the lapse is vacuous'],
      // 0322: `property_licence_complete` asks `p_expiry IS NOT NULL` itself, inside the one
      // definition the check and the publish trigger share, where this text scan cannot see it.
      // Not taken on trust: 0322's test switches on an advert with no expiry and sees the refusal.
      ['properties_check1', 'the NULL expiry is asked inside property_licence_complete (0322), and 0322 drives it'],
    ]);
    return db.query(`
      SELECT t.relname || '.' || c.conname AS name, c.conname AS con,
             pg_get_constraintdef(c.oid) AS def, a.attname AS col
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        JOIN unnest(c.conkey) k(attnum) ON true
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
       WHERE n.nspname = 'public' AND c.contype = 'c'
         AND array_length(c.conkey, 1) > 1
         AND NOT a.attnotnull
       ORDER BY 1, 4`).then(({ rows }) => {
      const bad = rows
        .filter((r) => !EXEMPT.has(r.con))
        .filter((r) => !new RegExp(SAFE(r.col), 'i').test(r.def))
        .map((r) => `${r.name} (${r.col} nullable): ${r.def}`);
      assert.deepEqual(bad, [],
        'these relate two or more columns without saying what happens when the named '
        + 'nullable one is unset, so the rule silently lapses for exactly the rows that '
        + `have least filled in:\n  ${bad.join('\n  ')}`);
      const stale = [...EXEMPT.keys()].filter((k) => !rows.some((r) => r.con === k));
      assert.deepEqual(stale, [], `these exemptions describe nothing: ${stale.join(', ')}`);
    });
  });

  test('no function that takes a ceiling treats a missing one as no limit', async () => {
    // THE CLASS, not the spelling. Three functions take a ceiling where NULL
    // would silently mean "no limit", and all three shipped with the same bug
    // in three different spellings — an `IF <param> < 1`, an `IF <param> >
    // <param>`, and a `WHERE <col> < <param>` that was never in any `IF` at
    // all. The lint above found two of the three and could not have found the
    // third, because it checks the head of an `IF`. (`mokawlon-40`, who went
    // looking for the class after the second instance.)
    //
    // The population is deliberately not "every plpgsql function taking a
    // parameter" — that is 48, and most would raise on a NOT NULL column
    // anyway. It is functions where a missing ceiling reads as permission, and
    // three is the same size as the six-definer test, with the same
    // relationship to the lint: a cheap wide net over one spelling, and a small
    // behavioural check over what actually matters.
    const CEILINGS = [
      ["rate_limit_take('probe','k',NULL,NULL,NULL)", 'rate_limit_take: p_per_day'],
      ["rate_limit_take('probe','k',3,NULL,10)", 'rate_limit_take: p_window with a per-window cap'],
      ["otp_issue('+966555000998', sha256('x'), 'whatsapp', interval '5 min', NULL)",
       'otp_issue: p_cooldown'],
      ["otp_issue('+966555000998', sha256('x'), 'whatsapp', NULL, interval '60 sec')",
       'otp_issue: p_ttl'],
      ['push_quota_take($1, NULL)', 'push_quota_take: p_limit'],
    ];
    const acct = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966550000905','سقف') RETURNING id`)).rows[0].id;
    const permitted = [];
    try {
      for (const [call, what] of CEILINGS) {
        const n = (call.match(/\$\d/g) || []).length;
        try {
          await db.query(`SELECT ${call}`, n ? [acct] : []);
          permitted.push(what);
        } catch (e) {
          if (e.code !== '22023') permitted.push(`${what} (raised ${e.code}, not 22023)`);
        }
      }
    } finally {
      await db.query('BEGIN');
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query('DELETE FROM accounts WHERE id = $1', [acct]);
      await db.query('COMMIT');
    }
    assert.deepEqual(permitted, [],
      'these accepted a missing ceiling, so a meter with no limit is a meter that '
      + `permits: \n  ${permitted.join('\n  ')}`);
  });

  test('the cron sweeps answer to the worker, by grant AND by check', async () => {
    // The README's debt list called these «cron functions with no caller check
    // and an unbounded limit». The limit is `app_batch` now; this is the other
    // half, and it is worth being exact about what it does today.
    //
    // IT CANNOT FIRE RIGHT NOW, and that is not a reason to leave it out. The
    // only roles that would fail `app_is_system()` — `mokawlon_app` and
    // `mokawlon_ro` — have no EXECUTE on these functions, so the grant refuses
    // first. The check is what remains true on the day somebody grants EXECUTE
    // to the API for an admin screen, which is the ordinary way that happens.
    //
    // So BOTH layers are asserted. Removing either one is a visible edit here,
    // and a test that asserted only the grant would go green the moment the
    // grant was widened — which is the moment the check starts mattering.
    const fns = await rows(`
      SELECT p.proname AS fn,
             (p.prosrc ~ 'app_is_system') AS checks,
             has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
             has_function_privilege('mokawlon_ro',  p.oid, 'EXECUTE') AS ro,
             has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND (p.proname LIKE 'retire\\_expired\\_%' OR p.proname IN ('owner_visibility_sweep', 'suspension_end_sweep'))
       ORDER BY 1`);
    // Three boards that expire, the sweep that puts adverts back when a
    // suspension's end date passes (0205), and the one that ends it (0211).
    assert.equal(fns.length, 5, 'a sweep has appeared or gone');
    assert.deepEqual(fns.filter((f) => !f.checks).map((f) => f.fn), [],
      'a sweep with no caller check: it would run for whoever could reach it');
    assert.deepEqual(fns.filter((f) => f.app || f.ro).map((f) => f.fn), [],
      'a sweep the application or analytics role can execute');
    assert.deepEqual(fns.filter((f) => !f.worker).map((f) => f.fn), [],
      'a sweep the worker cannot execute is a sweep that never runs');
  });

  test('and no definer WRITES when handed nothing at all', async () => {
    // THE CHEAP HALF OF WHAT THE LINT ABOVE CANNOT SEE. The lint anchors on a
    // parameter next to a comparison operator, so `norm_phone(p_phone) <> '…'`
    // is invisible to it — one call deep and the same three-valued logic.
    // (`mokawlon-90`, who planted that spelling and confirmed the lint stayed
    // silent.) Widening the regex to match inside calls invites a false
    // positive on every function that passes a parameter to anything, so the
    // boundary gets written down and a behavioural test goes under it instead.
    //
    // The invariant needs no allowance list, which is why it is this one and
    // not "must raise": a read-only definer answering `false` to nonsense is
    // fine, and one that DELETES ROWS is not, whatever it returns. Measured
    // with `pg_stat_xact_all_tables`, which accumulates per session rather than
    // per transaction — so the reading is a delta across the call, and it
    // counts a write that a later ROLLBACK discards, which is what we want: the
    // question is whether the function TRIED.
    //
    // ITS BOUNDARY, because a green here is not the class:
    //
    //   All-NULL is a CORNER of "one NULL among otherwise valid arguments", and
    //   the corner would have caught NEITHER of this week's two worst findings.
    //   `plan_save_structure(NULL, NULL)` is refused by the party check, since
    //   `plan_role_of(NULL)` is NULL and `IS DISTINCT FROM 'customer'` is true.
    //   `otp_verify(NULL, NULL)` finds no row and returns `no_pending_code`.
    //   Both only wrote when a REAL first argument met a NULL second one.
    //
    // So this catches a definer that writes on total garbage — unambiguously
    // wrong, and cheap to keep — and says nothing about the class that produced
    // the login bypass and the schedule wipe. 90's suggestion for that one is
    // to harvest the calls the suite already makes and re-issue each with one
    // argument nulled; both findings sit inside that set. Not built yet.
    const defs = (await db.query(`
      SELECT p.proname AS fn, p.proretset AS setof,
             (SELECT string_agg('NULL::' || format_type(t, NULL), ', ' ORDER BY o)
                FROM unnest(p.proargtypes) WITH ORDINALITY AS a(t, o)) AS args
        FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
       WHERE ns.nspname = 'public' AND p.prosecdef
         AND p.prorettype <> 'trigger'::regtype
         AND array_length(p.proargtypes, 1) > 0
       ORDER BY 1`)).rows;
    // A floor, for the same reason the lint above now has one: an empty sweep
    // and a clean sweep look identical from the outside.
    assert.ok(defs.length >= 40,
      `only ${defs.length} definers with arguments were found — the catalogue query `
      + 'has probably stopped matching, and a sweep over nothing passes everything');

    const touched = async () => Number((await db.query(
      `SELECT coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0)::bigint AS n
         FROM pg_stat_xact_all_tables`)).rows[0].n);
    const wrote = [];
    await db.query('BEGIN');
    try {
      for (const d of defs) {
        await db.query('SAVEPOINT s');
        const before = await touched();
        let outcome = 'raised';
        try {
          await db.query(d.setof ? `SELECT count(*) FROM ${d.fn}(${d.args})`
                                 : `SELECT ${d.fn}(${d.args})`);
          outcome = 'answered';
        } catch { /* refusing is the expected answer, and not the one under test */ }
        // ROLLBACK FIRST: after a raise the transaction is aborted and the
        // reading query itself would fail with 25P02. The counter survives the
        // rollback, which is the whole reason this works.
        await db.query('ROLLBACK TO s');
        const after = await touched();
        if (after !== before) wrote.push(`${d.fn}  ${outcome}, and changed ${after - before} row(s)`);
      }
    } finally { await db.query('ROLLBACK'); }
    assert.deepEqual(wrote, [],
      'these definers wrote to a table when every argument was NULL, which no caller '
      + `can have meant:\n  ${wrote.join('\n  ')}`);
  });

  test('and the ZERO-ARGUMENT definers, which the sweep above cannot see', async () => {
    // BEFORE YOU MUTATE ANYTHING IN THIS FILE: creating a function to mutate with first
    // reddens `every function in the schema is one this file has been told about`, which
    // fires on ANY new function and masks whichever test you were actually aiming at. Run
    // the target by name (`--test-name-pattern`) or you will read the inventory guard's red
    // as your own. (`mokawlon-a0`, who nearly reported a false finding against this test for
    // a different reason: their first mutant's INSERT violated a CHECK, so the function
    // RAISED — and raising is one of the two safe answers, so the green was correct. A
    // mutant for this test must be shown to WRITE before its green means anything.)
    // THE MISSING HALF OF THE TEST ABOVE. It selects `array_length(proargtypes, 1) > 0`,
    // because its instrument is "pass NULL for every argument" and a function with no
    // arguments has no such call. So seven definers the worker may execute have never been
    // in it — including `session_logout_all()` and `notifications_mark_all_read()`, which
    // both WRITE and both derive their caller. (Batch 30, chasing `mokawlon-a0`'s finding
    // that the written argument for the worker grant covered 100 definers of 118.)
    //
    // RUN AS THE WORKER, not the owner, and that is the point rather than a detail: the
    // owner and the app are the two logins `app_account_id()` believes, so a probe as either
    // is asking a different question. This asks the one the grant actually raises — what a
    // login that holds EXECUTE by a blanket default, and no identity at all, can make happen.
    const worker = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_worker') });
    await worker.connect();
    try {
      assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker',
        'the URL substitution did not produce the worker login, so this measures the wrong role');

      // THE WORKER HOLDS NO TABLE WRITE ANYWHERE, which is what makes the definer the only
      // route and therefore makes this test the whole question for that login.
      // Every write, asked so that a column grant counts (GR-1).
      const direct = (await worker.query(`
        SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r'
           AND (has_any_column_privilege('mokawlon_worker', c.oid, 'INSERT')
             OR has_any_column_privilege('mokawlon_worker', c.oid, 'UPDATE')
             OR has_table_privilege('mokawlon_worker', c.oid, 'DELETE')
             OR has_table_privilege('mokawlon_worker', c.oid, 'TRUNCATE'))`)).rows[0].n;
      assert.equal(direct, 0,
        `the worker can write ${direct} table(s) directly. Every write it can cause is `
        + 'supposed to go through a definer, and this test only covers the definer route.');

      const zero = (await worker.query(`
        SELECT p.proname AS fn, p.proretset AS setof
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.prosecdef AND p.prorettype <> 'trigger'::regtype
           AND coalesce(array_length(p.proargtypes, 1), 0) = 0
           AND has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE')
         ORDER BY 1`)).rows;
      // THE WORKER'S SET IS EMPTY SINCE 0332, AND THE FLOOR MOVED TO THE QUERY. When this was
      // written the worker could execute seven zero-argument definers, all but one of them by
      // the blanket default; 0258 left it `app_is_moderator()`, which a policy on its one table
      // read evaluated; 0332 revoked that read and the predicate with it (GR-2). So the sweep
      // below is now purely the TRIPWIRE for the next zero-argument definer that arrives
      // worker-reachable — which, until `bootstrap.sql`'s event trigger reaches a given
      // database, is still every one of them. An empty set must not read as a query that has
      // stopped matching, so the same query is asked of the app, which executes several. (A new
      // worker-reachable definer of any arity is the named-definers test's to refuse; here it is
      // probed, as before.)
      const appZero = (await worker.query(`
        SELECT count(*)::int AS n
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.prosecdef AND p.prorettype <> 'trigger'::regtype
           AND coalesce(array_length(p.proargtypes, 1), 0) = 0
           AND has_function_privilege('mokawlon_app', p.oid, 'EXECUTE')`)).rows[0].n;
      assert.ok(appZero >= 5,
        `control: the query finds ${appZero} zero-argument definers the app may execute, so it `
        + 'has stopped matching and the empty set above proves nothing');

      const touched = async () => Number((await worker.query(
        `SELECT coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0)::bigint AS n
           FROM pg_stat_xact_all_tables`)).rows[0].n);

      // The control's fixture, made by the OWNER because the worker can write no table —
      // which is the assertion two blocks up, so it is the reason this cannot be done inline.
      // Declared in backend/etl/fixtures/known-numbers.txt.
      await db.query("DELETE FROM accounts WHERE phone = '+966552180013'");
      const quotaAccount = (await db.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ('+966552180013', 'مقياس', true)
         RETURNING id`)).rows[0].id;

      const wroteAsNobody = [];
      await worker.query('BEGIN');
      try {
        // POSITIVE CONTROL, and it has to go through a definer too, since the assertion
        // above says the worker can write no table directly. Without it a row of zeroes
        // below is equally well a counter that never moves.
        //
        // IT USED TO BE `rate_limit_take` AND BATCH 31 REVOKED THAT, which is worth a line:
        // a control is code like any other, it can be broken by the change under test, and a
        // control that raises makes the test red for a reason that is not the finding. The
        // replacement is chosen from the set the worker KEEPS, so it moves with that list
        // rather than with the whole catalogue — and it takes a REAL account, because
        // `push_quota` has a foreign key and a random uuid raises 23503 instead of writing,
        // which is a control that proves nothing while looking like it failed.
        await worker.query('SAVEPOINT c');
        const c0 = await touched();
        await worker.query('SELECT push_quota_take($1, 100, false)', [quotaAccount]);
        const c1 = await touched();
        await worker.query('ROLLBACK TO SAVEPOINT c');
        assert.ok(c1 > c0,
          'the write counter did not move for a write we caused on purpose, so every zero '
          + 'below is the instrument rather than the schema');

        for (const d of zero) {
          await worker.query('SAVEPOINT s');
          const before = await touched();
          let outcome = 'raised';
          try {
            await worker.query(d.setof ? `SELECT count(*) FROM ${d.fn}()` : `SELECT ${d.fn}()`);
            outcome = 'answered';
          } catch { /* refusing is one of the two safe answers, and not the one under test */ }
          await worker.query('ROLLBACK TO SAVEPOINT s');
          const after = await touched();
          if (after !== before) wroteAsNobody.push(`${d.fn}()  ${outcome}, and changed ${after - before} row(s)`);
        }
      } finally {
        await worker.query('ROLLBACK');
        await db.query("DELETE FROM accounts WHERE phone = '+966552180013'");
      }

      assert.deepEqual(wroteAsNobody, [],
        'these definers wrote rows for a caller with no identity, reached by a login that '
        + `holds EXECUTE only because of the blanket default:\n  ${wroteAsNobody.join('\n  ')}`);
    } finally { await worker.end(); }
  });

  test('and no plpgsql guard compares a PARAMETER without saying what NULL means', () => {
    // Rebuilt, because the first version matched NOTHING. Its pattern required
    // the parameter to be the first operand immediately after IF, so of the
    // eight guards in this schema that compare a parameter it saw none — and
    // its green was read in a commit message as "there are none unsafe left"
    // when it meant "it is looking at nothing". An authentication bypass was
    // sitting inside that difference: otp_verify compared a hash with <>, and
    // <> against NULL is NULL, so a NULL hash skipped the wrong-code branch and
    // fell through to marking the code verified. (`mokawlon-90`, who listed the
    // eight while arguing about the lint rather than about a hole.)
    //
    // THE PARAMETER LIST IS `proargnames`, NOT THE `p_` PREFIX. The prefix is a
    // convention: `otp_verify` declares a LOCAL called `p_max_attempts`, and a
    // lint keyed on spelling would have reported it forever.
    //
    // Either side of the comparison, because `held <> p_id` and `p_id <> held`
    // are the same bug.
    //
    // And the NULL test has to NAME THE PARAMETER. Both real instances read
    // `holder IS NOT NULL AND holder <> p_account` — the IS NOT NULL is on the
    // COLUMN, so a lint clearing a guard for containing the phrase would have
    // cleared exactly the two it needed to catch. Same error as clearing a
    // definer because its source mentions `app_is_system`.
    const SAFE_BY_SHAPE = [
      // An EXISTS is a boolean and is never NULL; a NULL parameter makes the
      // subquery match nothing, which is a row-level effect rather than a
      // three-valued one. Cleared as a shape, and the residual is polarity —
      // which is why the four such guards here were each read before this line
      // was written rather than after.
      'EXISTS[[:space:]]*[(]',
    ];
    // KEYED BY FUNCTION AND PARAMETER, because a reason is about a parameter.
    // Keyed by function alone it went green while `complaint_decide` had three
    // parameters on the exempted line and only one of them had been read — the
    // same shape as a definer cleared because some other line in its body
    // mentions `app_is_system`, which this file already refuses to do twice.
    // EMPTY, AND THAT IS A DECISION RATHER THAN A FINDING. The first draft had
    // two entries here — `complaint_decide` and `plan_stage_move` — each with a
    // paragraph arguing that a NULL could not hurt. Both arguments were true.
    // Both were also about a mechanism nobody had chosen: a NOT NULL column two
    // statements downstream, a scalar subquery that answers NULL when it
    // matches nothing. Writing the argument down is what showed that the
    // cheaper move was to make the argument unnecessary, so both functions now
    // check their arguments and neither needs a line here.
    //
    // Keyed `fn(arg)` when it is not empty, because a reason is about a
    // parameter: keyed by function alone this went green while
    // `complaint_decide` had three parameters on the exempted line and only one
    // of them had been read. Same shape as clearing a definer because some
    // other line in its body mentions `app_is_system`, which this file already
    // refuses to do twice.
    const NAMED = new Map();
    // ONE DEFINITION OF THE POPULATION, used by the assertion and by the floor
    // under it. Two spellings of "every plpgsql guard that mentions a
    // parameter" would drift, and the floor's whole job is to be true about the
    // set the assertion actually looked at.
    const HITS = `
      WITH src AS (
        SELECT p.proname, ${stripComments('p.prosrc')} AS body, p.proargnames AS args
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.prolang = (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')),
      a AS (SELECT s.proname, s.body, x.arg FROM src s, unnest(s.args) x(arg)
             WHERE x.arg IS NOT NULL),
      hits AS (
        SELECT a.proname, a.arg, a.body, m[1] AS guard FROM a,
        LATERAL regexp_matches(a.body,
          '(IF[^;]{0,250}?(\\m' || a.arg || '\\M[[:space:]]*(<>|<=|>=|<|>|=)'
          || '|(<>|<=|>=|<|>|=)[[:space:]]*\\m' || a.arg || '\\M)[^;]{0,120}?THEN)', 'g') m)`;
    const POPULATION = `${HITS} SELECT count(*)::int AS n FROM hits`;
    return db.query(`${HITS}
      SELECT DISTINCT proname AS fn, arg,
             regexp_replace(guard, '[[:space:]]+', ' ', 'g') AS guard
        FROM hits
       WHERE guard !~ '${SAFE_BY_SHAPE[0]}'
         -- A precondition at the top of the function counts: somebody named
         -- this parameter and NULL in the same breath.
         AND body !~ ('\\m' || arg || '\\M[[:space:]]+IS[[:space:]]+NULL')
         AND guard !~ ('\\m' || arg || '\\M[[:space:]]+IS[[:space:]]+(NOT[[:space:]]+)?(NULL|DISTINCT)')
         AND guard !~ ('IS[[:space:]]+(NOT[[:space:]]+)?DISTINCT[[:space:]]+FROM[[:space:]]+\\m' || arg || '\\M')
         AND guard !~ ('coalesce[[:space:]]*[(][^)]*\\m' || arg || '\\M')
       ORDER BY 1, 2`).then(async ({ rows }) => {
      const key = (r) => `${r.fn}(${r.arg})`;
      const bare = rows.filter((r) => !NAMED.has(key(r)))
        .map((r) => `${r.fn} [${r.arg}]  ${r.guard}`);
      assert.deepEqual(bare, [],
        'these compare a function PARAMETER without an IS NULL that names it, and every '
        + 'parameter in PostgreSQL is nullable — so each is a guard that does not fire for '
        + `the caller who supplied least:\n  ${bare.join('\n  ')}`);
      const stale = [...NAMED.keys()].filter((k) => !rows.some((r) => key(r) === k));
      assert.deepEqual(stale, [], `these exemptions describe nothing: ${stale.join(', ')}`);
      // A FLOOR ON THE POPULATION, WHICH IS WHAT THE FIRST VERSION LACKED.
      // Empty `bare` and empty `stale` is the state a perfectly clean schema is
      // in AND the state a regex that has stopped matching is in, and the
      // commit message for the first version read the second as the first.
      // `seen` is the row count BEFORE the clearance clauses, so repairing a
      // guard does not lower it — otherwise fixing everything would trip the
      // floor, and a floor that punishes repair gets deleted.
      //
      // The idiom is already twice in this file, one of them the trigger sweep
      // at ~1247 written on the first night of this work. This lint did not
      // carry it, and 40 — who asked for the lint and supplied the pattern —
      // is the one who noticed that. A floor of 8 against today's count would
      // have made the first version fail on arrival instead of reading as an
      // empty allowance list.
      // COUNTED SEPARATELY, because when every guard is clean the query above
      // returns no rows and a count carried on a row would be unavailable in
      // exactly the state the floor exists to distinguish from silence.
      const seen = Number((await db.query(POPULATION)).rows[0].n);
      assert.ok(seen >= 8,
        `the guard pattern matched only ${seen} comparisons across every plpgsql `
        + 'function in the schema. It has probably stopped matching, and a lint that '
        + 'matches nothing has an empty allowance list for the wrong reason — which '
        + 'is exactly the state this one was rebuilt from.');
    });
  });

  test('no definer the app can reach uses the NULL-unsafe guard SPELLING', async () => {
    // `mokawlon-90` swept the 26 definers the audit clears by name and found
    // the house idiom, which predates both leaks by three files: every NULL-safe
    // guard here is written `IS DISTINCT FROM`. `request_complete` has
    // `r.customer_id IS DISTINCT FROM app_account_id()`, `slug_retire` has
    // `owner_ IS DISTINCT FROM app_account_id()`, `plan_save_structure` has
    // `plan_role_of(p_plan) IS DISTINCT FROM 'customer'`. That operator returns
    // a boolean and never NULL, so all three refuse a caller with no id.
    //
    // The two that leaked were the two that departed from it — `app_account_id()
    // IN (…)` under a `CASE WHEN NOT`, where a NULL caller makes the whole
    // expression NULL and the CASE falls to its ELSE.
    //
    // This FLAGS a known-bad spelling rather than CLEARING anything, which is
    // the direction a text check is safe in: a clearing check's miss is a
    // silent hole AND manufactures confidence, while a refusing check's miss
    // leaves you exactly where you were and its false positive costs five
    // minutes and a look.
    //
    // THE NAME IS THE PROTECTION. A refusing lint becomes a clearing check the
    // moment its green is read as coverage of the class, which is one careless
    // rename away — so this one claims a SPELLING and nothing more. The class
    // is closed by the test below, which calls each reachable definer with no
    // session and does not care how its guard is written. (`mokawlon-40`.)
    const bad = (await rows(`
      SELECT p.proname AS f, p.prosrc AS src FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prosecdef`))
      // `[^)]*` cannot cross a `)`, and the body this was written for is
      // `WHEN NOT (app_is_system() OR app_account_id() IN (…))` — where
      // `app_is_system()` closes a paren before the call is reached. So the
      // shipped pattern was FALSE on the exact bug it claims, and true only on
      // a variant nobody wrote. `mokawlon-90` restored the original body
      // character for character and this test stayed green over it.
      //
      // Wide: a `WHEN NOT` whose condition mentions `app_account_id()` anywhere
      // before its `THEN`, plus the two spellings that move the negation inside
      // the operator. A refusing check should err wide — its false positive
      // costs five minutes and a look — and today it over-matches nothing.
      //
      // `\bTHEN\b`, because `(?!THEN)` under `/i` matches inside a word:
      // `strengthen`, `lengthen`, any identifier containing it, and the
      // tempering ends early.
      //
      // WHAT THIS DOES NOT COVER, stated rather than implied, because an
      // uncovered case that is written down is not a hole and one that is not
      // written down is. `mokawlon-90` planted six definers, each a different
      // spelling of the same NULL-propagating guard, and all six answered a
      // signed-out caller. Two are caught below. The other four are not:
      //
      //   * the plpgsql form — `IF NOT (…) THEN RAISE`. Same fail-open, no
      //     `WHEN` to anchor on. Every `IF NOT … THEN RAISE` guard in this
      //     schema is outside this pattern; they are safe because they use
      //     `IS DISTINCT FROM`, and that idiom is what makes them safe, not
      //     this test.
      //   * an extracted helper — `WHEN NOT caller_is_party(a, b)`, which moves
      //     `app_account_id()` into another function. That is not a mistake, it
      //     is a refactor, and it is the one to expect.
      //   * a nested `CASE` in the condition, which breaks the tempered dot.
      //
      // The spelling space has no boundary, so this is the THIRD line of
      // defence and is allowed to be partial: the first is the behavioural
      // test below that calls each definer with no session, and the second is
      // `APP_DEFINERS`, which refuses any of the six outright because their
      // names are not declared. A partial third line is only dangerous if its
      // green is read as the first one's.
      .filter((r) => /WHEN\s+NOT\b(?:(?!\bTHEN\b)[\s\S])*?app_account_id\s*\(\)(?:(?!\bTHEN\b)[\s\S])*?\bTHEN\b|app_account_id\s*\(\)\s*(NOT\s+IN|<>\s*ALL)/i.test(
        r.src.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')))
      .map((r) => r.f);
    assert.deepEqual(bad, [],
      'these decide a refusal from an expression that is NULL for a caller with no session, '
      + 'so the refusal branch cannot be reached by the caller who proved least:\n  '
      + `${bad.join('\n  ')}\n  `
      + 'Put the permit under a positively-true WHEN, or use IS DISTINCT FROM.');
  });

  test('no test matches the WORDS of a refusal that has a NAME', async () => {
    // BATCH 32. The defect class: a test asserting `/only a rejected or withdrawn quote/`
    // against `err.message` is a denylist over spellings. Reword the message — in English or
    // in Arabic — and the test either goes red far from the change or, worse, silently stops
    // testing what it says. Four migrations (0250, 0253, 0256, 0257) each converted the door
    // they were about and the class did not shrink, because nobody swept the others: batch 30
    // inherited three stale matchers in a file two directories away and found them by going
    // red. **A class is drained by a gate, not by a fifth conversion.**
    //
    // THE TWO SIDES COME FROM DIFFERENT PLACES ON PURPOSE. The refusals are read from
    // `pg_proc` — what the database actually raises — and the matchers from the test files on
    // disk. A gate reading both from one place would agree with itself.
    //
    // AND IT MATCHES ON THE VALUE, NOT ON A SPELLING OF THE MATCHER, which is the same
    // lesson one level up. The first version of this instrument enumerated matcher SYNTAXES
    // and found 111 of the form `/…/.test(e.message)` — then a second count found 14 more as
    // `.message.includes(`, 22 as `.message ===` and 7 as `assert.match(e…`. An instrument
    // that enumerates spellings of the thing it is policing has the defect it is policing. So
    // this extracts every REGEX LITERAL and asks whether its text appears inside a message we
    // raise. That also means Postgres's OWN wording — `permission denied`, `null value in
    // column`, `ECONNREFUSED` — is excluded by construction rather than by an allowlist
    // somebody has to maintain: those strings are in no `RAISE` of ours.
    const bodies = (await rows(`
      SELECT p.proname AS fn, ${stripComments('p.prosrc')} AS body
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'`));

    const NAMED = new Map();   // message text -> constraint name
    const ALL = new Set();     // every message we raise, named or not
    const named = /RAISE\s+EXCEPTION\s+'((?:[^']|'')*)'[\s\S]{0,200}?CONSTRAINT\s*=\s*'([a-z_]+)'/gi;
    const any = /RAISE\s+EXCEPTION\s+'((?:[^']|'')*)'/gi;
    for (const r of bodies) {
      for (const m of r.body.matchAll(named)) NAMED.set(m[1].replaceAll("''", "'"), m[2]);
      for (const m of r.body.matchAll(any)) ALL.add(m[1].replaceAll("''", "'"));
    }
    // FLOORS, because an empty catalogue read passes everything.
    assert.ok(ALL.size >= 150, `only ${ALL.size} RAISE messages were found; the extractor has stopped matching`);
    assert.ok(NAMED.size >= 10, `only ${NAMED.size} raises carry a CONSTRAINT; the extractor has stopped matching`);

    const roots = [join(REPO, 'backend/db/test'), join(REPO, 'backend/api/test'),
                   join(REPO, 'backend/api/src'), join(REPO, 'backend/core/src'),
                   join(REPO, 'backend/etl/src')];
    const files = [];
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const full = join(d, e.name);
        if (e.isDirectory()) { if (e.name !== 'node_modules') walk(full); }
        else if (/\.(mjs|ts|js)$/.test(e.name)) files.push(full);
      }
    };
    // PER ROOT, because a global floor cannot see one root go. Measured (mokawlon-c8, batch
    // 40): with `backend/db/test` dropped from the list the walk still found 170 files against
    // a floor of 150, and the assertion whose message says "the roots are wrong" passed — the
    // debt floor below did all the work, and only because 55 of the 56 unnamed sites happen
    // to sit in that one root. As doors are named from `backend/api/test` too the debt
    // spreads, and a lost root would then land between a file control 92 files too loose
    // and a debt floor that sees part of the loss. So each root must exist and must have
    // contributed at least the floor beside it (about four fifths of what it holds today).
    const ROOT_FLOOR = { 'backend/db/test': 55, 'backend/api/test': 55, 'backend/api/src': 18,
                         'backend/core/src': 28, 'backend/etl/src': 26 };
    for (const r of roots) {
      const name = relative(REPO, r);
      assert.ok(existsSync(r), `the root ${name} is gone: the roots are wrong`);
      const before = files.length;
      walk(r);
      assert.ok(files.length - before >= ROOT_FLOOR[name],
        `only ${files.length - before} source files under ${name} (floor ${ROOT_FLOOR[name]}): the roots are wrong`);
    }
    assert.ok(files.length >= 150, `only ${files.length} source files were walked; the roots are wrong`);

    // TWO DIRECTIONS, BECAUSE EITHER ALONE HAS A POPULATED HOLE. Measured, both ways:
    //
    //   A  a LITERAL contained in one of our messages   named 0   unnamed 85
    //   B  one of our messages contained in a LINE      named 4   unnamed 36
    //   UNION                                           named 4   unnamed 101
    //
    // The first version of this gate shipped with A alone and claimed zero on the named half.
    // It was not zero: `/villa is not advertised as barter/` is LONGER than the message
    // fragment it quotes (the trigger's `%s` placeholders are filled in), so "literal inside
    // message" is false while "message text inside line" is true. Four such matchers were
    // invisible to it. (`mokawlon-a0` found the hole by feeding candidate shapes to the
    // extractor; these four came out of building the fix.)
    //
    // A's blind spot is the other way round: it only sees REGEX literals, so a needle written
    // `e.message === 'blocked'` or `.includes('case_closed')` is invisible — 13 of those
    // exist. Escaping "enumerate the matcher syntax" by asking for a regex literal is just
    // enumerating the NEEDLE syntax, one level down. B has no needle extraction at all: it
    // searches for OUR TEXT, so `new RegExp(…)`, a needle held in a variable and a matcher
    // split across lines are all caught, because each still has to contain our words.
    //
    // B's own floor is 12 characters (and a quoted whole message for anything shorter),
    // which is what keeps it off prose — the earlier 14-character PREFIX search over ALL
    // lines returned 19 hits and every one was a test title. A catches what that floor steps
    // over. Neither is complete; the union is what is asserted.
    const LITERAL = /\/((?:[^/\\\n[]|\\.|\[[^\]]*\])+)\/[gimsuy]*/g;
    const TERMS = [];
    for (const msg of ALL) {
      // A message built with `format()` never appears whole, so its placeholder-free
      // segments are the searchable text.
      for (const seg of msg.split(/%[A-Za-z]?/)) {
        const t = seg.trim();
        if (t.length >= 12) TERMS.push({ t, con: NAMED.get(msg) ?? null, short: false });
      }
      const whole = msg.trim();
      if (!msg.includes('%') && whole.length >= 5 && whole.length < 12) {
        TERMS.push({ t: whole, con: NAMED.get(msg) ?? null, short: true });
      }
    }
    assert.ok(TERMS.length >= 150, `only ${TERMS.length} search terms were built from ${ALL.size} messages`);

    const onNamed = [];
    const unnamedSites = new Set();
    for (const f of files) {
      const rel = relative(REPO, f);
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const t = line.trim();
        if (t.startsWith('//') || t.startsWith('*')) return;
        // Only comparison lines, so a regex used for parsing is not swept in.
        if (!line.includes('.message') && !line.includes('match(')) return;
        const site = `${rel}:${i + 1}`;
        let named = null, unnamed = false;

        // DIRECTION A — any QUOTED NEEDLE that is part of one of our messages. Regex
        // literals AND string literals, because `new RegExp('…')`, `=== '…'` and
        // `.includes('…')` are the same act with different punctuation — and a version of
        // this that read only regex literals let `new RegExp('only the two parties')` through
        // a mutation round while killing the other four shapes.
        //
        // A STRING needle must be a WHOLE message or at least 12 characters; a regex literal
        // needs only 6. The asymmetry is measured, not taste: at 6 characters the string half
        // reported 19 sites, of which 6 were `'approved'`, `'pending'`, `'details'`,
        // `'property'`, `'message'` and `'whatsapp'` — ordinary words that happen to sit
        // inside some refusal, on lines asserting SQL text or a payload field. A regex
        // literal on a comparison line is unambiguous; a short quoted word is not.
        const needles = [...line.matchAll(LITERAL)].map((m) => m[1].replace(/\\(.)/g, '$1'))
          .filter((x) => x.length >= 6)
          .concat([...line.matchAll(/'([^'\\]{5,})'|"([^"\\]{5,})"/g)].map((m) => m[1] ?? m[2])
            .filter((x) => x.length >= 12 || ALL.has(x)));
        for (const text of needles) {
          // AN EXACT WHOLE MESSAGE NAMES ITS OWN DOOR. `e.message === 'blocked'` matches
          // `conversation_open`'s one-word raise, which is unnamed — debt, not a violation —
          // even though 'blocked' is also a substring of 0260's NAMED «one of you has blocked
          // the other». Without this precedence, naming a refusal whose words happen to
          // contain another door's whole message produced six false hits (batch 33).
          if (ALL.has(text) && !NAMED.has(text)) { unnamed = true; continue; }
          for (const [msg, con] of NAMED) if (msg.includes(text)) { named = named ?? con; break; }
          if (named) break;
          for (const msg of ALL) if (msg.includes(text)) { unnamed = true; break; }
        }
        // DIRECTION B — our own message text appearing in the line, in any spelling.
        if (!named) {
          for (const { t: term, con, short } of TERMS) {
            if (!line.includes(term)) continue;
            // A short whole message must be QUOTED, not merely present as a word.
            if (short && !(line.includes(`'${term}'`) || line.includes(`"${term}"`)
                           || line.includes(`/${term}/`))) continue;
            if (con) { named = con; break; }
            unnamed = true;
          }
        }
        if (named) onNamed.push(`${site}  is ${named}\n       ${t.slice(0, 92)}`);
        else if (unnamed) unnamedSites.add(site);
      });
    }

    // THE GATE. Zero, and it stays zero as more doors get named — a conversion that names a
    // refusal makes every matcher on its words fail here, in the commit that names it.
    assert.deepEqual(onNamed, [],
      'these match the WORDS of a refusal that already carries a NAME. Match `err.constraint` '
      + 'instead — the name is the contract, the message is prose and may be reworded or '
      + 'translated. If the message carries something the name cannot (a value the door '
      + 'interpolated), assert THAT VALUE, which is data you chose, not wording the schema '
      + `owns:\n  ${onNamed.join('\n  ')}`);

    // AND THE DEBT IS DECLARED SO IT CANNOT GROW QUIETLY. Each is a door waiting to be
    // named. The number may FALL freely and may not rise.
    //
    // IT COUNTS SITES, NOT MATCHERS, and that is deliberate: counting matchers let the
    // ratchet be turned by a RENAME — rewriting `/x/.test(e.message)` as
    // `e.message.includes('x')` moved a site from one spelling to another and dropped the
    // declared number while nothing improved. A ratchet a rename can turn is satisfied
    // without the property being satisfied, which is the very class this gate drains.
    // 56 since batch 40: batches 37–40 converted 45 matchers to constraint names (0060, 0070,
    // 0110, 0140, 0150, as-the-app-role) as their doors were named.
    // 45 since 0444, two sites in its test, said here as this gate asks. The two quote doors
    // (the gate and the re-file) refuse an account that has left in app_session_assert's own
    // words, «session_invalid: …» (0221, unnamed there), because that prefix is what core's
    // isSessionEnded reads to answer 401 `session_revoked`: the prose is the API's contract.
    // Each site asserts the refusal's own name (quote_contractor_here) beside the prefix.
    const DECLARED_UNNAMED = 45;
    const debt = unnamedSites.size;
    assert.ok(debt <= DECLARED_UNNAMED,
      `${debt} lines now test our own refusal text, up from ${DECLARED_UNNAMED}. A new one is `
      + 'this defect class returning: give the refusal a CONSTRAINT name and match that. If a '
      + 'door was legitimately added with prose and no name, say so here and raise the number '
      + 'in the same commit.');
    // THE ONE SHAPE NEITHER DIRECTION CAN SEE, banned rather than chased (`mokawlon-a0`,
    // who fed ten candidate shapes to the extractor and found exactly one survivor).
    //
    //     const why = /only the two parties/;      <- the text is here
    //     ...
    //     assert.rejects(f, (e) => why.test(e.message));   <- `.message` is here
    //
    // Neither line carries both, so A finds no needle at the use site and B finds no message
    // text there. Closing it properly means searching across lines, which means dropping the
    // comparison-line filter — the thing keeping the false positives down, and this gate has
    // already paid once for a search that ranged too widely (19 hits, all prose).
    //
    // IT IS UNPOPULATED — measured at zero, before the fix and after — so this is a fence
    // around an empty field, and it is cheap enough to be worth it: one regex, no exception
    // list, and it fails CLOSED. A structural claim cannot drift into false positives the way
    // a wider search can.
    //
    // AND IT CAUGHT ITSELF FIRST. The example two paragraphs up — `const why = /…/` and
    // `why.test(e.message)` — is the banned shape, written to explain the ban, and the first
    // run reported this file. Describing a forbidden pattern is one more occurrence of it, so
    // the scan reads the source with comments stripped. The catch is also the proof the ban
    // works on a real instance, which no empty field could have given.
    const bound = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8').split('\n')
        .filter((l) => { const t = l.trim(); return !t.startsWith('//') && !t.startsWith('*'); })
        .join('\n');
      // `const x = /…/;` or `const x = new RegExp(…)` — a needle given a name.
      for (const m of src.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\/(?:[^/\\\n[]|\\.|\[[^\]]*\])+\/[gimsuy]*|new\s+RegExp\s*\()/g)) {
        const name = m[1];
        const used = new RegExp(`\\b${name}\\.test\\s*\\([^)]*\\.message`);
        if (used.test(src)) bound.push(`${relative(REPO, f)}  ${name}`);
      }
    }
    assert.deepEqual(bound, [],
      'these bind a regex to a variable and then test it against an error MESSAGE, which puts '
      + 'the text and the comparison on different lines where neither half of this gate can '
      + 'see them. Inline the matcher, or match `err.constraint` — the shape is banned '
      + `because it is the one way to evade this test:\n  ${bound.join('\n  ')}`);

    // THE FLOOR IS A CONTROL THAT THE SCAN STILL MATCHES, not a target: it sat at 60 while the
    // debt was 101 and 88; batch 40 brought the debt to 56 and batch 43 to 48, batch 45 to 47 and batch 47 to 43, so the control moves under it.
    // It falls with the debt and never sits above it; when the debt reaches zero this control
    // needs a different shape (a seeded site the scan must find).
    assert.ok(debt >= 27,
      `only ${debt} lines were found where ${DECLARED_UNNAMED} were measured — the scan has `
      + 'probably stopped matching, and a sweep over nothing passes everything. Lower the '
      + 'declared number only in a commit that shows the conversions.');
  });

  test('and the definers the WORKER may execute are the ones we named', async () => {
    // THE OTHER HALF OF THE ONE BELOW, and it did not exist until batch 31. The event
    // trigger in `bootstrap.sql` takes the blanket EXECUTE back from PUBLIC, `mokawlon_ro`
    // and `mokawlon_app` on every new definer; it never named `mokawlon_worker`. So the
    // REVOKE-by-default / GRANT-by-name discipline — and the reconciliation below that makes
    // it stick — covered one of the two roles that get the blanket grant, and the asymmetry
    // was invisible because it is an ABSENCE: every reading of either confirms the roles they
    // NAME are handled.
    //
    // 0258 revoked the ones the worker does not use and `bootstrap.sql` now names it in the
    // trigger. THIS TEST IS WHAT ACTUALLY HOLDS THE PROPERTY, because the bootstrap edit
    // reaches only databases built from empty AFTER it — and an event trigger cannot be
    // changed by a migration at all, since it and its function are owned by `postgres` while
    // migrations run as the non-superuser `mokawlon_owner` (measured: `CREATE OR REPLACE`
    // from a migration is refused 42501 `must be owner of function`). A database built before
    // that edit keeps the old behaviour forever, and only this list will say so.
    //
    // WHY IT IS A LIST AND NOT A RULE. There is no predicate separating "the worker needs
    // this" from "the worker happens to hold this" — it is a product decision per function,
    // and the list below was derived by REVOKE-AND-RUN (revoke all, run both suites, read the
    // needed set from what breaks) rather than by reading `worker.ts`, which is one of two
    // declared consumers: `bootstrap.sql` says "the outbox worker AND THE CRON JOBS", and
    // most of the cron half is not written yet.
    const WORKER_NAMED = [
      // The outbox loop. Held only by the blanket default until 0258 — revoking it without
      // measuring would have stopped the worker claiming, acking or failing a single job.
      'outbox_claim(integer,interval)', 'outbox_claim_kinds(text[],integer,interval)',
      'outbox_ack(uuid)', 'outbox_fail(uuid,text)',
      // Push delivery.
      'push_allowed(uuid,uuid)', 'push_quota_take(uuid,integer,boolean)', 'push_job(uuid)',
      'push_message_job(uuid)',                          // 40: a chat message's push (0273)
      'push_token_bury(text,text)',
      'nafath_bind(uuid,bytea,bytea,text)',              // 50: the identity is bound by the worker (0293)
      'nafath_mfa_expire_sweep(integer)',                // 0483: an in-app attempt nobody came back to is closed, its seal erased
      'fal_expiry_sweep(integer)',                       // 0484: a broker's FAL reminded, then lapsed and their ads hidden
      'property_licence_remind_sweep(integer)',          // 0484: an ad licence ending within 7 days, its owner reminded once
      // 0484: named by trg_properties_publish, which runs on every UPDATE the sweeps make; a function's privilege is
      // checked when the trigger's expression is prepared, not when its arm is reached.
      'account_fal_lapsed(uuid)',
      // The sweeps — the cron half of the charter. No suite calls these AS THE WORKER, and
      // they are kept deliberately: `a sweep the worker cannot execute is a sweep that never
      // runs` is asserted elsewhere in this file, and the consumer is unwritten rather than
      // absent.
      'retire_expired_ads(integer)', 'retire_expired_listings(integer)',
      'retire_expired_properties(integer)', 'owner_visibility_sweep(integer)',
      'suspension_end_sweep(integer)', 'property_licence_sweep(integer)',
      'session_expire_due(integer)',
      // 0540, 0541: what a sign-in leaves behind is deleted, or loses its address, ninety days past its end (the privacy policy's «٩٠ يومًا»).
      'otp_requests_prune(integer)', 'signup_tickets_prune(integer)', 'rate_limits_prune(integer)', 'session_traces_clear(integer)',
      'moderator_elevation_ips_clear(integer)', 'nafath_transaction_ips_clear(integer)', 'complaint_intake_ips_clear(integer)',
      // 0543: the log of who viewed what is deleted ninety days after its day (the policy: «ونحذف سجل المشاهدات بعد ٩٠ يومًا من يوم المشاهدة»).
      'content_views_prune(integer)',
      'ended_runs_tell_owners(integer)',                 // NOTIFY-ALL B1: an ended run tells its owner (0394)
      'rating_reminders_sweep(integer)',                 // 0453: a rating not given is asked for once (owner, 14 Nov)
      'view_digest_sweep(integer,timestampwithtimezone)',    // 0473: yesterday's views, told once a person (owner, 16 Nov)
      'conversation_opened_sweep(integer,timestampwithtimezone)',  // 0477: a chat opened and not written in, told once
      // F (0431): the worker runs the stuck-complaint alert at last, and turns the three owner alerts into notices.
      'complaints_undecided_alert()', 'owner_alerts_sweep(integer)',
      // 0519: the worker raises a pending report of which nobody may decide (every live moderator is a party of it).
      'reports_undecided_alert()',
      // 0524: and a pending verification request of which nobody may decide (its applicant is the only live moderator).
      'verifications_undecided_alert()',
      // Uploads: what nobody finished, what nobody references, and forgetting one.
      'uploads_stale(integer)', 'uploads_detached(integer)', 'upload_forget(uuid)',
      'uploads_let_go(integer)',                         // 59d-1: letting go what nothing holds (0296)
      'complaint_evidence_stale(integer)', 'complaint_evidence_forget(uuid,integer)',  // 44: evidence nobody finished (0277)
      // Verification: the scan it claims and the two results it records.
      'verification_claim_scan(uuid,integer)',
      'verification_record_scan(uuid,uuid,integer,boolean,boolean,text)',
      'verification_record_registry(uuid,uuid,registry_outcome,text,text)',
      // AND NO PREDICATE A POLICY EVALUATES UNDERNEATH THE WORKER'S OWN READS, since 0332.
      // Those are derived from the catalogue — every definer named in a policy expression on a
      // table the worker may SELECT — and were `app_is_moderator()` and `plan_role_of(uuid)`
      // while it could SELECT `project_plans`. 0332 revoked that read, which showed it no row,
      // and the two with it: the worker may SELECT no table, so the set is empty.
    ].sort();

    const actual = (await rows(`
      SELECT replace(p.oid::regprocedure::text, ' ', '') AS f
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.prosecdef
         AND p.prorettype <> 'trigger'::regtype
         AND has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE')
       ORDER BY 1`)).map((r) => r.f);

    // TWO CLOSURES THAT ARE STRUCTURAL TODAY AND COULD STOP BEING, held here rather than
    // measured once (`mokawlon-a0`, who attacked the derivation behind `plan_role_of` and
    // could not make it leak — these are the two sources it went after).
    //
    // The kept list's policy half is derived from "every definer named in a policy expression
    // on a table the worker may SELECT". That query has two blind spots, and both are empty
    // for a REASON rather than by luck:
    //
    //   * A `security_invoker` VIEW calling a definer needs the INVOKER's EXECUTE, so a
    //     worker-readable view naming one would be a second source the query never sees. The
    //     worker can read no view at all, so the class cannot arise — until somebody grants
    //     it one, which is the day this assertion earns its place.
    //   * A VIRTUAL generated column CALLS its expression on read (PG18). Every generated
    //     column here is STORED, so reading one calls nothing. A virtual column added later
    //     reopens it silently.
    const views = Number((await rows(`
      SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('v', 'm')
         AND has_any_column_privilege('mokawlon_worker', c.oid, 'SELECT')`))[0].n);
    assert.equal(views, 0,
      `the worker can now read ${views} view(s). A security_invoker view calls a definer as `
      + 'its INVOKER, so the worker may now need EXECUTE on definers no policy names — '
      + 're-derive the kept list over view definitions as well as policy expressions.');

    const virtual = (await rows(`
      SELECT c.relname || '.' || a.attname AS col
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND a.attgenerated NOT IN ('', 's')`)).map((r) => r.col);
    assert.deepEqual(virtual, [],
      'these are VIRTUAL generated columns, evaluated on read rather than on write, so '
      + 'selecting one calls its expression as the reader. If one names a definer, the kept '
      + `list needs a third source:\n  ${virtual.join('\n  ')}`);

    // A floor, because two empty lists are also deepEqual.
    assert.ok(WORKER_NAMED.length >= 20,
      `the declared list has ${WORKER_NAMED.length} entries; it has been emptied rather than edited`);
    assert.deepEqual(actual, WORKER_NAMED,
      'the worker\'s definer surface is not the one declared here. A definer it GAINED is the '
      + 'blanket ALTER DEFAULT PRIVILEGES creeping back — decide whether the worker should '
      + 'reach it and add it here, or REVOKE it in a migration. One it LOST is either a '
      + '`CREATE OR REPLACE` that dropped the grant without restating it, or a database built '
      + 'before 0258.');
  });

  test('and the definers the application may execute are the ones we named', async () => {
    // `bootstrap.sql`'s event trigger takes EXECUTE on every new definer away
    // from `mokawlon_app`, because for a definer EXECUTE is the privilege: the
    // body runs as the owner and the only thing between a signed-in caller and
    // the owner's view is whatever check the body happens to contain. Sixty-
    // eight were reachable by nothing but the blanket default, five had ever
    // been revoked by name, and not one was a decision — the API does not exist
    // yet, so none has a caller. (`mokawlon-90`, who priced it.)
    //
    // This is the other half. A REVOKE by default and a GRANT by name is only
    // as good as somebody noticing a grant that crept back — and one already
    // did during this change, silently: `conversation_open` was granted in 0140
    // and `0150` does `CREATE OR REPLACE` on it, which re-fires the trigger and
    // takes the grant back. So the list is declared here and reconciled with
    // the database, the way `app_write_surface` is for tables.
    const NAMED = APP_DEFINERS.map((d) => d.sig).sort();
    const actual = (await rows(`
      SELECT replace(p.oid::regprocedure::text, ' ', '') AS f
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.prosecdef
         AND p.prorettype <> 'trigger'::regtype
         AND has_function_privilege('mokawlon_app', p.oid, 'EXECUTE')
         -- created and dropped by as-the-app-role, which grants it explicitly:
         -- the fixture obeying the same rule as the schema.
         AND p.proname <> 'audit_guard_probe'
       ORDER BY 1`)).map((r) => r.f);
    assert.deepEqual(actual, NAMED,
      'the definers the app can execute are not the ones declared here. A new name means '
      + 'a grant nobody decided — or one that crept back through a CREATE OR REPLACE, which '
      + 'is how `conversation_open` lost and regained its own. A missing name means a grant '
      + 'was undone and something will fail the first time it is called.');
  });

  test('and no guard decides a refusal from a table its caller may not see', async () => {
    // A plain trigger function runs as the INVOKING role. So a guard that
    // consults a row the caller cannot see gets nothing back, its condition
    // evaluates NULL, and the refusal never fires — for exactly the caller it
    // exists to constrain. Visibility belongs to the party being checked, which
    // is backwards.
    //
    // `trg_slug_not_reserved` failed precisely this way: `legacy_slugs` was
    // deny-all, the guard read an empty table as `mokawlon_app`, and every
    // published address was adoptable. It passed every test, because the suite
    // connects as the owner and a table owner is not subject to its own RLS —
    // so this whole class is invisible to a suite that never changes role.
    // Eight more had the same shape. (`mokawlon-90`, who swept for it after
    // correcting their own verification of the first one.)
    //
    // The exemptions are functions that name an RLS table without reading it to
    // decide anything — a counter, a wake-up. Each needs its reason.
    // NO EXEMPTIONS, and getting to zero is the point.
    //
    // Both entries that used to be here were false positives of the SOURCE
    // MATCH, from two different causes: `touch_updated_at` named `ideabooks`
    // only in a comment, and `trg_outbox_wake` named `outbox` only inside
    // `pg_notify('outbox', …)` — a channel name that happens to equal a table
    // name.
    //
    // They were not noise. A reviewer rewrote `touch_updated_at` to genuinely
    // read an RLS table as its caller to decide a refusal — the exact class this
    // test exists for, on a function attached to fourteen tables — and the test
    // stayed GREEN, because the exemption is keyed on the NAME and asserts
    // nothing about the body. The comment match did not merely add noise; it
    // manufactured the hole. (`mokawlon-40`.)
    //
    // So comments and single-quoted literals are stripped before matching, both
    // entries vanish, and the map is empty. The stale check below makes that
    // self-enforcing: the strip and the cleanup cannot be separated.
    //
    // What this still cannot see, named because the check will outlive the code
    // it was written against: a guard built with EXECUTE format(...), and one
    // selecting from a `security_invoker` view instead of the base table.
    // Neither exists today.
    const MAY_BE_INVOKER = new Map([]);
    const fns = await rows(`
      SELECT p.proname, p.prosecdef,
             (SELECT string_agg(DISTINCT c.relname, ', ')
                FROM pg_class c JOIN pg_namespace nn ON nn.oid = c.relnamespace
               WHERE nn.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
                 AND regexp_replace(
                       regexp_replace(
                         ${stripComments('p.prosrc')},
                       '/\\*.*?\\*/', '', 'gs'),
                     '''[^'']*''', '''''', 'g') ~ ('\\m' || c.relname || '\\M')) AS reads
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype
         AND NOT p.prosecdef`);
    const naming = fns.filter((f) => f.reads);
    // A floor on the POPULATION, not on the findings: a catalogue query that
    // stops matching passes silently, which is `got > want` again. Converting
    // eight of these to definers moved the number, so the floor is set against
    // what remains rather than what was there when it was written.
    assert.ok(fns.length >= 12,
      `only ${fns.length} non-definer trigger functions found — the catalogue query has `
      + 'probably stopped matching, and a query that matches nothing passes');

    const unexplained = naming
      .filter((f) => !MAY_BE_INVOKER.has(f.proname))
      .map((f) => `${f.proname} reads ${f.reads} as the CALLER`);
    assert.deepEqual(unexplained, [],
      'a guard that reads an RLS table as its caller cannot refuse what the caller cannot '
      + `see:\n  ${unexplained.join('\n  ')}\n`
      + '  Add SECURITY DEFINER SET search_path = public, or name it in MAY_BE_INVOKER '
      + 'with the reason it reads nothing it decides on.');

    const stale = [...MAY_BE_INVOKER.keys()]
      .filter((k) => !naming.some((f) => f.proname === k));
    assert.deepEqual(stale, [], `these exemptions describe nothing: ${stale.join(', ')}`);
  });


  test('and no view runs as its definer, which would bypass every one of them', async () => {
    // The third failure mode, and the one specific to this schema: 21 views
    // were written before any policy existed. One added later without
    // `security_invoker` would read the base tables as the owner and bypass
    // everything above it, silently, while every test stayed green.
    const bypass = (await rows(`
      SELECT c.relname AS v FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'v'
         AND NOT coalesce((SELECT option_value::boolean
                             FROM pg_options_to_table(c.reloptions)
                            WHERE option_name = 'security_invoker'), false)
       ORDER BY 1`)).map((r) => r.v);
    assert.deepEqual(bypass, [], `these views bypass row-level security: ${bypass.join(', ')}`);
    assert.ok(await one(`SELECT count(*)::int AS v FROM pg_class c
       JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='v'`) >= 20, 'the views this checks are not there');

  });

  test('the deliberately-public list names only tables that exist', async () => {
    const present = new Set((await rows(
      `SELECT relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname='public' AND c.relkind='r'`)).map((r) => r.t));
    const phantom = [...NO_RLS_NEEDED].filter((t) => !present.has(t));
    assert.deepEqual(phantom, []);
  });
});

describe('time is stored one way', () => {
  test('no column is a naive timestamp', async () => {
    // A `timestamp` has no zone, and this product spans one — every stamp in
    // Firestore is either a Riyadh wall clock or a UTC instant, and mixing the
    // two silently is how an SLA due date lands three hours out.
    const naive = await rows(`
      SELECT c.relname || '.' || a.attname AS col
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0
         AND NOT a.attisdropped AND a.atttypid = 'timestamp'::regtype
         AND c.relname <> 'pgmigrations'      -- node-pg-migrate's own bookkeeping
       ORDER BY 1`);
    assert.deepEqual(naive.map((r) => r.col), []);
  });

  test('a column named *_at is a timestamp or a date, nothing else', async () => {
    const wrong = await rows(`
      SELECT c.relname || '.' || a.attname AS col, format_type(a.atttypid, NULL) AS typ
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0
         AND NOT a.attisdropped AND a.attname LIKE '%\\_at'
         AND format_type(a.atttypid, NULL) NOT IN ('timestamp with time zone', 'date')
         AND c.relname <> 'pgmigrations'
       ORDER BY 1`);
    assert.deepEqual(wrong, []);
  });
});

describe('free text is bounded', () => {
  test('every text column has a length CHECK, a domain, or a stated reason', async () => {
    // An unbounded text column is a row a client can make a megabyte wide.
    // `firestore.rules` bounds every string it accepts; this is the same
    // discipline, and the exemptions are the columns where a bound would be a
    // guess.
    const EXEMPT = new Set([
      // Generated from a bounded column, so already bounded.
      'accounts.name_folded', 'cities.name_folded', 'districts.name_folded',
      'trades.label_folded', 'complaints.case_number', 'listings.brand_folded',
      // Catalogue labels: written by a seed, never by a client.
      'countries.name_ar', 'countries.dial', 'countries.flag', 'regions.name_ar',
      'cities.name_ar', 'districts.name_ar', 'trades.label', 'trades.icon',
      'offer_groups.label', 'property_groups.label', 'property_offer_types.label',
      'property_offer_types.price_unit_label', 'property_offer_types.extra_licence_label',
      'property_types.label', 'listing_families.label', 'listing_groups.label',
      'listing_offer_types.label', 'listing_offer_types.price_unit_label',
      'listing_types.label', 'project_families.label', 'project_scopes.label',
      'project_scopes.hint', 'project_types.label', 'spec_fields.label',
      'spec_fields.unit', 'reject_reasons.text_ar', 'place_aliases.alias_folded',
      // Keys and enum-like columns, all CHECKed by pattern or IN-list instead.
      'countries.iso', 'offer_groups.key', 'property_groups.key',
      'property_offer_types.key', 'property_offer_types.group_key',
      'property_types.key', 'property_types.group_key', 'listing_families.key',
      'listing_groups.key', 'listing_groups.family_key', 'listing_offer_types.key',
      'listing_offer_types.group_key', 'listing_units.key', 'listing_types.key',
      'listing_types.group_key', 'listing_type_units.type_key',
      'listing_type_units.unit_key', 'listing_type_offers.type_key',
      'listing_type_offers.offer_key', 'property_type_offers.type_key',
      'property_type_offers.offer_key', 'project_families.key',
      'project_scopes.key', 'project_scopes.group_key', 'project_types.key',
      'project_types.family_key', 'project_type_scopes.type_key',
      'project_type_scopes.scope_key', 'project_type_trades.type_key',
      'spec_fields.catalogue', 'spec_fields.owner_key', 'spec_fields.key',
      'spec_fields.kind', 'reject_reasons.catalogue',
      // Legacy stamps kept verbatim: the whole point is that nothing was
      // imposed on them, and they came from documents already written.
      'accounts.legacy_date_text', 'accounts.legacy_serial', 'accounts.legacy_stars',
      'contractor_portfolio.legacy_date_text', 'contractor_portfolio.legacy_photo_id',
      'contractor_jobs_done.legacy_date_text', 'contractor_comments_legacy.legacy_date_text',
      'contractor_legacy_assessments.legacy_date_text',
      // Legacy stamps, continued.
      'requests.legacy_key', 'requests.legacy_date_text',
      'applications.legacy_date_text', 'negotiation_rounds.legacy_date_text',
      // Bookkeeping.
      'pgmigrations.name',
    ]);
    const unbounded = (await rows(`
      SELECT c.relname || '.' || a.attname AS col
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0
         AND NOT a.attisdropped AND a.atttypid = 'text'::regtype
         -- A foreign key bounds a column more tightly than any length check:
         -- the value has to exist in a table whose keys are already bounded.
         AND NOT EXISTS (
           SELECT 1 FROM pg_constraint f
            WHERE f.conrelid = c.oid AND f.contype = 'f' AND a.attnum = ANY(f.conkey))
         AND NOT EXISTS (
           SELECT 1 FROM pg_constraint k
            WHERE k.conrelid = c.oid AND k.contype = 'c'
              AND a.attnum = ANY(k.conkey)
              -- A length() call, a regex, or an IN-list: all three bound it.
              AND pg_get_constraintdef(k.oid) ~
                    ('length\\(' || a.attname || '\\)|' || a.attname || ' ~|'
                     || a.attname || '\\)? = ANY|' || a.attname || ' IN \\('))
       ORDER BY 1`)).map((r) => r.col).filter((c) => !EXEMPT.has(c));
    assert.deepEqual(unbounded, [],
      `unbounded text columns:\n  ${unbounded.join('\n  ')}`);
  });
});

describe('privileges say what they mean', () => {
  test('the analytics role can only read', async () => {
    // Every privilege but SELECT, asked as 0180_grants asks it: the three with a
    // column form of any column, the four without of the relation. Until GR-1
    // this read `role_table_grants`, which lists whole-table grants alone, and
    // analytics' column grant on a completed job's title passed it
    // (mokawlon-2a's reviewer, LB-6g F3).
    const writable = await rows(`
      SELECT c.relname || ' ' || p AS g
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace,
             unnest(ARRAY['INSERT', 'UPDATE', 'REFERENCES', 'DELETE', 'TRUNCATE', 'TRIGGER', 'MAINTAIN']) AS p
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
         AND CASE WHEN p IN ('INSERT', 'UPDATE', 'REFERENCES') THEN has_any_column_privilege('mokawlon_ro', c.oid, p)
                  ELSE has_table_privilege('mokawlon_ro', c.oid, p) END
       ORDER BY 1`);
    assert.deepEqual(writable.map((r) => r.g), []);
  });

  test('the app role owns nothing', async () => {
    const owned = await rows(`
      SELECT c.relname AS t FROM pg_class c
        JOIN pg_roles r ON r.oid = c.relowner
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND r.rolname <> 'mokawlon_owner'
         AND c.relkind IN ('r','v','m','S')`);
    assert.deepEqual(owned.map((r) => r.t), [],
      'a table owner bypasses its own RLS policies unless FORCE is set');
  });

  test('no column carrying a phone number is readable by analytics', async () => {
    const leaks = await rows(`
      SELECT c.relname || '.' || a.attname AS col
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0
         AND NOT a.attisdropped
         AND (a.attname LIKE '%phone%' OR a.attname = 'email' OR a.attname LIKE '%national_id%')
         AND a.attname NOT LIKE '%\_at'      -- phone_verified_at is a moment, not a number
         AND has_column_privilege('mokawlon_ro', c.oid, a.attname, 'SELECT')
       ORDER BY 1`);
    assert.deepEqual(leaks.map((r) => r.col), []);
  });

  test('every table the app can write is one it should be able to', async () => {
    // Reference data and server-owned tables are read-only to the application;
    // this catches a new table that picked up the default grant by accident.
    // A THIRD COPY OF THE REFERENCE TABLES LIVED HERE, spelled out by hand four
    // lines below the one derived from `0190_rls.sql` and already in scope.
    // `mokawlon-90` found it by scoring every list of string literals in this
    // package against every other — 39 in SQL, 10 in JS — and it was the only
    // 100% overlap left after `REFERENCE_TABLES` itself.
    //
    // AND ITS FAILURE DIRECTION WAS SILENT, which is what made it worth more
    // than tidiness. The assertion below is `[...READ_ONLY].filter(t =>
    // writable.has(t))` — it only looks at names the list CONTAINS, so a
    // reference table MISSING from the copy is invisible. 90 measured it:
    // `GRANT INSERT ON reject_reasons TO mokawlon_app` is caught as shipped and
    // NOT caught with that one name removed from the hand-written copy. The app
    // could write a reference table and the suite would say nothing, whenever
    // this copy fell behind the derived one.
    //
    // The four names after it are a different claim and belong here: they are
    // not catalogue, they are tables the app reads and the owner or a definer
    // writes.
    const READ_ONLY = new Set([
      ...REFERENCE_TABLES,
      'moderators', 'contractor_criteria_avg', 'contractor_comments_legacy',
      'contractor_legacy_assessments',
    ]);
    // Asked so that a column grant counts, and one to PUBLIC: `role_table_grants`
    // lists whole-table grants made to the app by name, which is what this read
    // until GR-1 (LB-6g F3's class).
    const writable = new Set((await rows(`
      SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
         AND (has_any_column_privilege('mokawlon_app', c.oid, 'INSERT')
           OR has_any_column_privilege('mokawlon_app', c.oid, 'UPDATE')
           OR has_table_privilege('mokawlon_app', c.oid, 'DELETE'))`))
      .map((r) => r.t));
    const wrong = [...READ_ONLY].filter((t) => writable.has(t));
    assert.deepEqual(wrong, [], `the app role can write these and should not: ${wrong.join(', ')}`);
  });
});

describe('nothing is declared and then forgotten', () => {
  test('every enum is used by a column, or reserved by name', async () => {
    // Types for tables that have not landed yet. The list shrinks as they do,
    // and an enum on it that is never used is one nobody needed.
    //
    // EMPTY, AND ALL FOUR ENTRIES WERE DEAD. Every one named an enum a column
    // uses now, so each passed the check below without its reservation and the
    // sentence above could never fire. `mokawlon-40` reported three; the
    // assertion under this found the fourth, which is the argument for the
    // assertion rather than the review — a list is checked by asking the
    // catalogue, not by reading it.
    const RESERVED = new Set([]);
    const unusedNow = (await rows(`
      SELECT t.typname AS e FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = 'public' AND t.typtype = 'e'
         AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                          WHERE a.atttypid = t.oid AND a.attnum > 0 AND NOT a.attisdropped)
       ORDER BY 1`)).map((r) => r.e);
    const unused = unusedNow.filter((e) => !RESERVED.has(e));
    assert.deepEqual(unused, [], `enums nobody uses and nobody reserved: ${unused.join(', ')}`);
    // AND THE RESERVATION EXPIRES WHEN THE COLUMN ARRIVES. The comment above
    // says «an enum on it that is never used is one nobody needed», and three
    // of the four entries were stopping that sentence from ever firing: they
    // name enums a column uses now, so they pass the check above without the
    // reservation. The harm is the third shape from `OPEN_BY_DESIGN` — the day
    // the column using `notification_type` is dropped, a dead entry silently
    // resumes excusing it. (`mokawlon-40`, asking my own staleness question of
    // every list in this file rather than only the one I had just fixed.)
    const claimed = [...RESERVED].filter((e) => !unusedNow.includes(e));
    assert.deepEqual(claimed, [],
      'these are reserved as unused and a column now uses them, so the reservation '
      + `is excusing nothing and would silently resume if the column went:\n  ${claimed.join('\n  ')}`);
  });

  test('and the app can actually READ every reference table', async () => {
    // THE EXEMPTION NOW OWES A CHECK RATHER THAN SILENCING ONE. Being on
    // `REFERENCE_TABLES` excuses a table from the RLS sweep in `0190`, and
    // `mokawlon-90` measured what that hides: enable RLS on `spec_fields` with
    // no policy and the whole suite stays green — 61 pass, 0 fail — while the
    // app reads 0 of its 1,241 rows. `spec_fields` is the specification
    // catalogue behind every property and listing form, so that state is every
    // spec dropdown in the product going empty, silently, with nothing in 835
    // tests noticing.
    //
    // THE READABILITY SWEEP DOES NOT CATCH IT, and the reason is the one 90
    // raised when it was written: it asserts «does not raise», and RLS with no
    // policy does not raise, it returns zero. For a party-scoped table an empty
    // answer IS the policy working, which is why that assertion is right there
    // and wrong here. Nobody is scoped out of `cities`.
    //
    // So reference tables get the assertion that only they can safely carry:
    // a non-zero count. A dead entry on the list then fails twice — once for
    // being dead, and once for the table it names having become unreadable.
    const url = (databaseUrl())
      .replace('mokawlon_owner', 'mokawlon_app');
    const app = new pg.Client({ connectionString: url });
    await app.connect();
    try {
      const empty = [];
      for (const t of REFERENCE_TABLES) {
        try {
          const n = Number((await app.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n);
          if (n === 0) empty.push(`${t}: 0 rows`);
        } catch (e) { empty.push(`${t}: ${e.code} ${e.message}`); }
      }
      assert.deepEqual(empty, [],
        'the application role reads nothing from these reference tables. They are '
        + 'exempt from the RLS sweep, so nothing else will tell you — and an empty '
        + `catalogue is an empty dropdown in the product:\n  ${empty.join('\n  ')}`);
    } finally { await app.end(); }
  });

  test('the reserved list names only enums that exist', async () => {
    const present = new Set((await rows(`
      SELECT t.typname AS e FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname='public' AND t.typtype='e'`)).map((r) => r.e));
    for (const e of ['request_status', 'saved_kind', 'outbox_status'])
      assert.ok(present.has(e), `${e} was reserved and does not exist`);
  });

  // A VARIABLE NAMED `found` SHADOWS PL/pgSQL'S BUILT-IN, and `SELECT … INTO` leaves a
  // shadowing variable NULL when nothing matched — so `IF NOT FOUND` becomes `NOT NULL`,
  // which is NULL, which is not true, and the guard never fires. Not a style preference:
  // 0241's first version let a STRANGER withdraw another seller's listing, and every arm of
  // it looked right (batch 22, measured).
  //
  // THE FIRST VERSION OF THIS RULE WAS A DENYLIST OVER SYNTAX and a0 walked past it. It
  // matched `IF [NOT] FOUND THEN` and read declarations only before the first `BEGIN`, and
  // this schema already contains four other spellings — `IF NOT FOUND OR …` in
  // `account_delete_code_issue`, `IF FOUND AND …` in `otp_issue`, `CONTINUE WHEN NOT FOUND`
  // in `owner_visibility_sweep`, `RETURN FOUND` in `content_view`. Worse, a declaration in a
  // NESTED block was invisible: a0 built a function that way, reproduced the 0241 bug
  // exactly, and this rule said nothing.
  //
  // So it asks for the PRESENCE OF BOTH HALVES instead, case-sensitively, over the whole
  // body with line comments stripped — the identifier `found` and the built-in `FOUND`.
  // Over-matching is the safe direction when the assertion is a conjunction: a false
  // positive is a function worth renaming anyway. Comments are stripped because the prose in
  // this schema says "found this" often enough to flag half of it.
  //
  // NOT a concern, measured by a0 rather than assumed: an OUT PARAMETER named `found` does
  // NOT shadow the built-in, so looking at the body alone is right.
  test('no function shadows the built-in FOUND and then tests it', async () => {
    const STRIP = "regexp_replace(prosrc, '--[^\n]*', '', 'g')";
    const { rows } = await db.query(
      `SELECT proname FROM pg_proc
        WHERE pronamespace = 'public'::regnamespace
          AND ${STRIP} ~ '\\mfound\\M' AND ${STRIP} ~ '\\mFOUND\\M'
        ORDER BY proname`);
    assert.deepEqual(rows.map((r) => r.proname), [],
      'these hold BOTH a variable named `found` and the built-in FOUND, so a test of the '
      + 'built-in reads the variable and `NOT NULL` is not true. Keep the value and test '
      + '`IS NULL`, as `conversation_open` does.');
    // TWO CONTROLS, because a conjunction can match nothing for either reason — and a rule
    // that matches nothing is the failure this whole file exists to catch.
    const { rows: [n] } = await db.query(
      `SELECT count(*) FILTER (WHERE ${STRIP} ~ '\\mFOUND\\M')::int AS builtin,
              count(*) FILTER (WHERE ${STRIP} ~ '\\mfound\\M')::int AS named
         FROM pg_proc WHERE pronamespace = 'public'::regnamespace`);
    assert.ok(n.builtin > 40, `only ${n.builtin} functions mention the built-in — the detector is broken`);
    assert.ok(n.named > 0, `no function mentions a lowercase found — the other half matches nothing`);
  });

  test('every function in the schema is one this file has been told about', async () => {
    // RENAMED, because the old name — «called by something, or is an entry
    // point» — promised a check this does not perform. `mokawlon-40` read it as
    // an exemption list and reported eleven of its fifteen «entry points» as
    // dead, on the ground that they ARE called by another function. They are;
    // the list is not an exemption list. It is an exhaustive inventory,
    // compared with `deepEqual` against every function in `public`, so nothing
    // on it can go stale — a name that stops describing a function fails
    // immediately, in the other direction.
    //
    // That is worth having: a function appearing without a migration behind it
    // fails here, which is what caught `app_batch` the day it was added. But
    // the name claimed a second thing, and a test whose name overstates what it
    // does is the same class as an exemption whose reason is no longer the
    // reason. The missing half — «is this function reachable from anything at
    // all» — is real and unbuilt: `pg_depend` records no function→function
    // dependency for a `$$` body, so it needs a source sweep across policies,
    // defaults, triggers and other bodies. Named here rather than pretended.
    const ENTRY = new Set([
      'app_account_id', 'app_session_id', 'app_role', 'app_is_moderator',   // called by policies and handlers
      'app_is_listed_moderator',                          // W-12 F0: the /admin gate's «not for you» (0346)
      'app_session_assert',                               // every signed-in transaction's first check (0221)
      'contact_proof_issue', 'contact_proof_verify',      // BE: proving a contractor's typed number (0222)
      'contractor_profiles_unprove',                      // and the trigger that unproves a changed one
      'ar_fold', 'ar_digits', 'norm_phone', 'complaint_phone',
      'app_trim',                                         // btrim by the set both clients trim (0339)
      'spec_count',                                       // the four room-count columns on properties (0204)
      // 0490: the board's and the map's filters on one type's own questions read specs as G5 publishes them
      // (core/properties.ts writes them into G1; property_map_pins into G3); spec_other_answer is the «أخرى» half
      // spec_choices_published asks.
      'spec_number', 'spec_choices_published', 'spec_other_answer',
      // 0497: 0490's reading of that gate, kept for the option lists spec_choices_published cannot read whole.
      'spec_choices_published_each',
      // 0494: what a yes, a choice and a multiChoice ask specs to contain (core/properties.ts writes them into G1,
      // property_board_sql and property_map_pins into theirs); the planner calls them while it plans.
      'spec_answer_is', 'spec_answer_holds',
      'jsonb_key_count', 'rating_score', 'add_business_days',                  // called by the API
      'app_lock_cols', 'app_hide_cols',                   // called by migrations
      // The four batch functions put their argument straight into a LIMIT, and
      // three are LANGUAGE sql with nowhere to put an IF. This is where "a
      // batch size is not NULL" is decided, once.
      'app_batch',
      'app_is_etl', 'app_is_system',                      // the two role-backed gates
      // The API resolves a legacy address through this. It has no caller in the
      // database on purpose: the table it reads is unreadable to every role, so
      // this IS the read path, one address at a time.
      'slug_resolve',
      // 0582 (legal issue 31e): the same read path for a contractor's old address, which is a bare phone, so it charges
      // the caller's meter (rate_limit_take) before it looks.
      'slug_resolve_worker',
      'push_quota_take',                                  // the worker's, before every send
      'trg_accounts_identity',                            // only the ETL may load a phoneless row
      'moderator_elevate', 'moderator_enrol', 'moderator_step_down', 'moderator_totp_challenge',
      'moderator_totp_fail', 'trg_moderator_elevations_family', 'trg_sessions_revoke_elevations',
      'session_start', 'session_rotate', 'session_logout', 'session_logout_all', 'session_expire_due',
      // 0540, 0541: the worker's privacy sweeps, and the one number they read (the policy's ninety days).
      'otp_requests_prune', 'signup_tickets_prune', 'rate_limits_prune', 'session_traces_clear',
      'moderator_elevation_ips_clear', 'nafath_transaction_ips_clear', 'complaint_intake_ips_clear', 'identity_record_retention', 'content_views_prune',
      'account_record_consent',
      'trg_accounts_email_unverified',
      'request_review', 'request_complete', 'job_key',
      'moderation_state_holds',                           // pwR5-Q3a: asked first by each of the seven decision doors' core functions: does the item still hold what the moderator saw?
      'request_set_open',                                 // 36: the customer's open/close (0264)
      'request_edit_tells_applicants',                    // H4g-1c: an edit tells the applicants, a quarter hour at a time (0299)
      'request_withdraw_tells_applicants',                // H4h-2: a withdrawal tells the applicants (0300)
      'request_complete_tells_contractor',                // H4h-2: a completion tells the hire, once (0300)
      'request_cancel',                                   // item 14: the customer cancels a hired project (0390)
      'request_resubmit',                                 // audit 18 Nov: a refused project edited goes back to the queue (0486)
      'request_replace',                                  // 0511: a refused or taken-down project, edited, is replaced by a new one
      'request_replace_refusal',                          // 0532: the ONE answer to «may this project be replaced?», asked by request_replace, editRequest and D9/D10
      'project_cancel_by_moderator',                      // 0533: a moderator's takedown of a PUBLISHED project cancels it (the project, its offers, the hire, the visits, W2 and W3): the owner's alone, called by report_tells_owner and request_review
      'quote_filed_tells_customer',                       // H5-1b-1: a new quote tells its customer, once (0307)
      'account_welcome',                                  // W-8i: A3 welcomes the account it made (0343)
      'contractor_contacted',                             // W-8i: C9, a contact tells the contractor (0344)
      'request_invite',                                   // W-8i: a customer invites a contractor to quote (0345)
      'deny_change', 'touch_updated_at',                  // trigger functions
      'row_arrival',                                      // and the one that must not exempt the ETL
      'otp_issue', 'otp_verify', 'otp_bind_account',      // A1/A2, called by the API
      'otp_account',                                      // A2: which account a verified number signs in to (0219)
      'otp_verify_firebase',                              // FIREBASE-SMS: a number Firebase verified by SMS (0380)
      'rate_limit_take', 'signup_ticket_issue', 'account_register',
      'otp_max_attempts', 'otp_max_sends_per_day',        // the two factors of the guess budget
      'otp_demo_max_attempts_per_day',                    // and the demo meter, all pinned to the JS
      // Per-domain triggers. Each is named so a function that appears without
      // a migration behind it fails rather than accumulating.
      'trg_rounds_frozen', 'trg_applications_count', 'trg_applications_gate',
      'application_decide', 'application_withdraw',
      'application_round', 'application_visit', 'visit_moment_label',  // 35: rounds, visits, the label (0262)
      'trg_applications_hired_terms', 'trg_proposed_stages_offer',
      'trg_engagement_parties', 'trg_engagement_parties_frozen',
      'trg_application_approval', 'trg_applications_answer_first',   // 0515: «answer first», asked at the move to approved
      'trg_applications_block_closed_stays',              // 0525: an offer a block ended keeps its status (block_closed), outside the loader
      'trg_applications_moderator_cancelled_stays',       // 0532: an offer a moderator's cancel of the project ended keeps its status (moderator_cancelled), outside the loader
      'engagement_between',                               // asked directly by the API
      // The payment plan's fifteen (its four triggers, its party helper, its nine doors and its recount) left in 0544 (pathwalk D5b).
      'trg_reviews_gate', 'trg_reviews_reply', 'trg_reviews_aggregate',
      'trg_review_criteria_touch', 'review_delete', 'can_review',
      'trg_properties_publish', 'trg_property_photo_floor', 'trg_property_nafath',
      'trg_properties_void_deals',                         // S-A: an ad that left the live set voids its open proposal (0396)
      'trg_properties_reopen_deals',                       // a reopened ad's closing deal stops naming its taker (0424)
      'advert_contact_note', 'property_deal_propose', 'property_deal_answer', 'property_deal_withdraw',  // S-A: the property deal (0396)
      'property_review_write', 'property_review_reply', 'property_review_can_write',  // S-B: the property rating (0402)
      'account_rating_add', 'trg_rating_delta',            // S-B: the rating counters, by delta (0402)
      'rating_overall_of', 'trg_profile_overall_start',    // 0456: a contractor's stored overall, and a profile born with it
      'trg_listings_void_deals',                           // S-G1: a listing that left the live set voids its open proposal (0413)
      'listing_deal_propose', 'listing_deal_answer', 'listing_deal_withdraw',  // S-G1: the goods deal (0413)
      'listing_review_write', 'listing_review_reply', 'listing_review_can_write',  // S-G1: the goods rating (0413)
      'listing_rated_per_deal', 'listing_review_open', 'listing_review_asks',  // 0558: once by each buyer, once per rental: the rule, the open deal, the banner's question
      'trg_property_offer_fits_type',                      // 24: the offer fits the type (0245)
      'property_photos_set',                               // and the pictures are checked uploads (0246)
      'ad_photos_set',                                     // 26: and the announcement's, too (0251)
      'request_photos_set',                                // 28: a project's two galleries (0254)
      'listing_photos_put', 'property_photos_put',        // H4i: an edit keeps the migrated photographs (0302)
      'ad_photos_put', 'request_photos_put',
      'ad_trades_set',                                    // W-13c: the announcement's trades, through a door (0347)
      'quote_stages_set',                                // H5-1a: a quote's milestones, through a door (0303)
      'quote_price_lines_set',                           // 0501: a quote's price lines, through a door
      'quote_terms_check',                               // 0501: a save's terms checked together, by name
      'quote_send_lock',                                 // 0512 (H-5): the first send's lock: the account FOR SHARE, then the project FOR UPDATE
      'offer_edit_lock',                                 // 0513: the first step of the three doors below: the project, then the quote, then the state
      'quote_price_set', 'quote_details_set', 'quote_amounts_resplit',   // 0513: «حدد السعر», «تحديث التفاصيل», the one re-split of an agreed offer
      'application_schedule',                              // 0514: one move in an offer's schedule talk, by either side
      'notice_first_name',                                 // 0514: how a notice names the customer to a contractor: his first name, or «العميل"
      'review_write', 'review_reply',                      // 39: a review and its reply (0271)
      'review_written_by_me',                              // and the rule the door and the button's question share (0313)
      'a_takedown_names_its_actor', 'a_cancellation_names_its_actor', // S-2: a new takedown or cancellation names who made it (0315)
      'message_send', 'push_message_job',                  // 40: a message, and its push for the worker (0273)
      'message_send_photo', 'message_post',               // CHAT-PHOTOS: a message with a picture, and the one writer (0364)
      'property_review',                                  // 25: and it tells the owner (0249)
      'property_withdraw',                                // 25: off the board, pictures let go (0248)
      'ad_withdraw',                                      // 27: and the announcement's (0252)
      'ad_renew',                                         // R22-W13-2: an ended announcement runs again (0349)
      'request_withdraw',                                 // 29: and the project's (0256)
      'retire_expired_properties',
      'property_licence_complete',                        // 0322: one definition of a complete licence
      'property_licence_sweep',                           // 18a: the worker's, and the notice (0226)
      'ended_runs_tell_owners',                           // NOTIFY-ALL B1: the worker's, an ended run's notice (0394)
      'rating_reminders_sweep',                           // 0453: the worker's, the reminder to rate (owner, 14 Nov)
      'view_digest_sweep',                                // 0473: the worker's, yesterday's views told once a person (owner, 16 Nov)
      'conversation_opened_sweep',                        // 0477: the worker's, a chat opened and not written in told once
      'owner_alerts_sweep',                               // F: the worker's, the three owner alerts as notices (0431)
      'outbox_claim_kinds', 'push_job',                   // 18b: the queue by kind, and one push (0228)
      'push_legacy_until', 'push_token_deliverable',      // 56b: a push goes only where a sign-in lives (0294)
      'upload_sign', 'upload_complete', 'upload_completing',  // 19a/19b: U1 and U2 (0230, 0234)
      'uploads_stale', 'upload_forget',                   // and the worker's sweep of what nobody finished (0231)
      'account_photo_set', 'account_photo_clear',         // 19c: the picture, from an upload (0235)
      'uploads_detached',                                 // and the sweep of the one it replaced
      'uploads_hold', 'uploads_let_go',                   // 59d-1: what holds an upload, and letting go what nothing does (0296)
      'uploads_release', 'trg_uploads_held_stays',         // H4i-3: the one release door, and a held upload never let go (0304)
      'trg_submission_tells_moderators',                  // H4b: a submission tells the moderators, a quarter hour at a time (0298)
      'trg_complaint_step_tells',                         // NOTIFY-ALL D: every public complaint step tells its parties (0373)
      'report_tells_owner',                               // NOTIFY-ALL C2/C3: a takedown and its undoing tell the owner (0377)
      'report_tells_reporter',                            // item 4 N4: a report leaving the queue tells its reporter (0387)
      'review_tells_subject',                             // NOTIFY-ALL D3: a review taken down or put back tells the account it is about (0400)
      'report_restore_tells_reporter',                    // NOTIFY-ALL D2: a restore tells its reporter the report was looked at again (0400)
      'trg_saved_advert_tells_owner',                     // NOTIFY-ALL E: an advert's first save by an account tells its owner (0378)
      'trg_saved_person_or_project_tells_owner',          // NOTIFY-ALL A: a contractor's or a project's first save tells its owner (0393)
      'trg_idea_saved_tells_contractor',                  // NOTIFY-ALL A: a gallery photo's first idea-book save tells its contractor (0393)
      'portfolio_add', 'portfolio_remove',                // 19d: past work, from checked uploads (0237)
      'portfolio_photos_put',                             // GALLERY-EDIT: a project's pictures edited in place (0368)
      'trg_requests_customer_only',                       // NOT-A-CUSTOMER: a contractor's account posts no request (0369, 0457)
      'trg_contractor_profile_holds_no_project',          // and an account holding one is not made a contractor's (0457)
      'portfolio_report_hold',                            // REPORT-HOLD: a reported project's dropped pictures held (0370)
      'trg_report_closed_lets_held_photos_go',            // REPORT-HOLD: a report leaving pending lets its holds go (0370)
      'trg_report_held_photo_let_go',                     // REPORT-HOLD: each hold let go through uploads_release (0370)
      'parse_loose_price',                                // the free-text price, at last
      'trg_listings_publish', 'trg_listing_photo_floor',
      'trg_listing_offer_fits_type',                      // 20: the offer is one the category is listed under (0239)
      'listing_photos_set',                               // and the pictures are checked uploads
      'listing_withdraw',                                 // 22: off the marketplace, pictures let go (0241)
      // AA: a deleted or suspended owner's adverts stay in the table and come
      // off the board. The second one is the insert path a fan-out design
      // forgets — an advert created by an already-suspended seller.
      'trg_owner_visibility', 'trg_set_owner_visible',
      // OC-4: the poster's first name on each project, kept with the account's name (0318).
      'first_name_of', 'trg_set_poster_first_name', 'trg_poster_first_name',
      // The gallery's city, stored on each photograph for its index and carried when its contractor moves (0335).
      'trg_portfolio_effective_city', 'trg_accounts_city_reaches_portfolio',
      'owner_visibility_sweep',                           // and the clock half: a suspension's end date (0205)
      'suspension_end_sweep',                             // which ends it and tells the person (0211)
      'listing_review', 'retire_expired_listings',
      'trg_sponsored_ads_publish', 'ad_review', 'retire_expired_ads',
      'verification_digits', 'verification_number_problem', 'verification_number_ok',
      'verification_scan_cooldown', 'verification_claim_scan',
      'trg_verification_submit', 'trg_verification_badge', 'trg_verification_badge_gone',
      'trg_accounts_rename_unverifies',        // Y: the badge outliving its name
      'verification_record_scan', 'verification_record_registry', 'verification_decide',
      'verification_remove',                                // 0531: a badge already given is taken away, and the person told
      'verification_submit', 'verification_withdraw',       // 46a: the contractor's ask (0283)
      'verification_document_open',                         // 46b: the look, recorded (0284)
      'trg_reports_tell_moderators',                        // 47: a filing is heard (0288)
      'trg_reports_insert', 'report_resolve', 'report_restore', 'reports_open_against',
      'reports_routed_away',                              // 0399: which reports another moderator must decide (0519: where a free moderator exists)
      'reports_decidable_despite_tie',                    // 0519: which the caller is tied to and may decide anyway, no other moderator being free
      'reports_party_to',                                 // 0519: which the caller is himself a party of (a party never decides)
      'reports_undecided_alert',                          // 0519: the worker raises a report nobody may decide (every live moderator is a party)
      'verification_nobody_may_decide',                   // 0524: nobody may decide this applicant's request (every live moderator IS the applicant)
      'verification_another_moderator',                   // 0524: the moderator's own card asks whether another live moderator exists
      'verifications_undecided_alert',                    // 0524: the worker raises a verification request nobody may decide
      // 0519: W on the reports door, as the complaints' three above: the per-moderator bar, "is anybody able to act", and the deadlock permit;
      // and the identity, and the net (nobody may decide).
      'report_conflict', 'report_has_decider', 'report_undecidable', 'report_is_party', 'report_nobody_may_decide',
      'arabic_duration', 'riyadh_year', 'case_token',
      'complaint_sla_days', 'complaint_appeal_window', 'complaint_digest',
      'complaint_processing', 'complaint_stage', 'complaint_open',
      'complaint_register', 'complaint_decide', 'complaint_respond',
      'complaint_action_fits',                            // e2e E2: which action each move may record (0581)
      'complaint_appeal', 'complaint_withdraw', 'complaint_attach', 'complaint_track',
      'complaint_track_timeline', 'complaint_track_evidence',  // 43: the pair's readers (0275)
      'complaint_case_for_me',                             // TAP GAP: a party's case from its notice (0375)
      'request_poster_rating',                             // G2: a project's customer's stars, to everyone (0382)
      'request_poster_reviews',                            // G2: and the reviews behind them, each with its comment (0391)
      'profile_subject', 'public_profile', 'public_ratings',    // S-C1: the public profile through a thing (0427)
      'public_items',                                      // S-C2: what the person publishes, through the same doors (0429)
      'my_content_taken_down',                             // TAKEDOWN-RO: the owner's lists keep a takedown (0384)
      'complaint_evidence_completing', 'complaint_evidence_complete',  // 44: a file's two moments (0277)
      'complaint_evidence_stale', 'complaint_evidence_forget', 'complaint_evidence_change_guard',
      'complaint_evidence_signature_life', 'complaint_evidence_dead', 'complaint_evidence_release',
      'complaint_evidence_slots_left',                    // SI-a: a dead upload gives its place back (0353)
      'complaint_takes_evidence',                            // 44 fix: the one question both halves ask (0278)
      'complaint_stuck',                                     // 45 fix: per row, not per table (0282)
      'complaint_routed_away',                               // B4b: the door's refusal asked per row, for the tied moderator (0529)
      'complaint_intake_quota', 'complaint_track_quota',  // published ceilings
      'undated_stand_in',                                 // LB-5: the loader's stand-in, which the register's clock reads as no time (0328)
      'complaints_guard', 'complaint_counter_guard',      // the register's lock
      'complaint_evidence_guard',
      'conversation_has', 'conversation_open', 'conversation_mark_read',
      'conversation_advert_label', 'trg_conversation_names_its_advert',   // a chat filed under an advert names it (0439)
      'trg_conversation_opened_by',                      // 0477: a chat names who opened it, so the sweep can tell the other
      'trg_applications_lost_to_hire_follows',           // 0479: a quote's hire mark goes with its state
      'trg_applications_closed_terms',                   // 0510: a refused or withdrawn quote keeps the terms it was closed on
      'trg_applications_period_days',                    // 0501: an offer's days follow its period
      'trg_quote_price_lines_offer',                     // 0501: a quote's price lines are its contractor's, frozen once hired
      'advert_closure', 'advert_chats_sync', 'trg_advert_chats_follow',  // a chat closes with its listing: the rule, the sync, at COMMIT (0447)
      'trg_conversation_born_closed', 'trg_listings_reopen_deals',       // and a chat born about a closed one; the goods twin of 0424 (0447)
      'trg_listings_sold_round_resets',                   // 0553: a good put back on sale starts its sold amount again
      'listing_count_words',                              // 0553: the app's listingCount in SQL, for the part-take notices (goods PT1c)
      'listing_takes_in_part', 'listing_free',            // 0556: whether a good is taken in parts, and how much of the caller's own is free
      'deal_conversation',                                // the chat a deal is shown in, where its notices open (0450)
      'deal_chat_wake', 'trg_property_deals_move', 'trg_listing_deals_move',      // 0520: a deal that moves tells its chat and reads its question
      'trg_listing_deals_mode',                           // 0561: a good's deal keeps its own copy of the good's mode (a rental's words)
      'trg_listings_met_wish_stays_closed',               // 0568: a met wanted post never leaves «تم البيع» (wish_met)
      'trg_property_deals_mode',                          // 0570: a property's deal keeps its own copy of the property's group
      'trg_properties_met_wish_stays_closed',             // 0570: a met wanted property never leaves «مغلق» (wish_met)
      'listing_mode_problem', 'listing_mode_folded',      // 0574: the rules of a good's four modes, once; and what a good written the old way becomes
      'listing_fold_old_modes', 'trg_listings_fit_their_mode',  // 0574: the fold, once and quietly; a person's write outside its mode refused
      'trg_requests_type_offered', 'trg_trade_offered',   // 0575 (legal issue 19): a type or a trade the app no longer offers, refused to a person
      'trg_property_reviews_wake', 'trg_listing_reviews_wake',                    // 0520: a rating moves the strip too, so its chat is told
      'notice_cut',                                       // what a notice quotes, cut at a word with «…» (0454)
      'notice_money', 'notice_quote',                     // 0512: a notice's money (two decimals only when not zero) and its quoted message (isolated)
      'notice_day',                                       // 0503: a day as a notice says it, «10 ديسمبر»
      'message_preview', 'trg_messages_insert', 'trg_messages_fanout',
      'trg_messages_immutable', 'trg_messages_withdrawn',
      'blocked_between', 'conversation_blocked',          // P: the send-side guard
      'conversation_other_gone',                         // 0443: the send-side question, the other party has left
      'conversation_read_only',                          // 0448: the send-side question, the chat closed with its advert
      'trg_ideabooks_cap', 'trg_ideabook_items_touch',
      'trg_blocks_own', 'conversation_recount',
      'trg_blocks_tell',                                 // 0467: a block and its lifting tell the person blocked
      'trg_advert_reserved_tells',                       // 0468: «محجوز» on or off tells the advert's contacts and savers
      'trg_saved_advert_tells_savers',                   // 0471: a saved advert leaving the board, or back, tells its savers
      'trg_saved_project_tells_savers',                  // 0472: a saved project leaving the board, or back, tells its savers
      'trg_saved_contractor_tells_savers',               // 0476: a saved contractor leaving the directory, or back, tells the savers
      'outbox_emit', 'outbox_claim', 'outbox_ack', 'outbox_fail', 'trg_outbox_wake',
      'trg_notifications_emit', 'notification_mark_read', 'notifications_mark_all_read',
      'trg_notifications_skip_deleted',                  // 0464: a deleted account is written no notice, by any writer
      'notification_delete', 'notifications_unread_count', 'push_allowed',
      'push_token_register', 'push_token_forget', 'push_token_bury',
      'trg_content_views_count', 'trg_content_views_frozen', 'content_view',
      'slug_retire', 'nafath_assert', 'trg_slug_not_reserved',
      'nafath_transaction_claim', 'nafath_transaction_settle', 'nafath_bind',  // 50: the handshake's doors (0293)
      'nafath_mfa_precheck', 'nafath_mfa_close', 'nafath_mfa_expire_sweep',  // 0483: نفاذ in the app
      // 0484: the publisher's licences checked at REGA.
      'rega_check_record', 'rega_ad_check_fits', 'ad_licence_in_use', 'account_fal_current', 'account_fal_lapsed',
      'trg_properties_ad_licence_check', 'fal_expiry_sweep', 'property_licence_remind_sweep',
      'rega_holder_is_me',                               // 0559: a licence counts only when it is the poster's own
      'authority_lookup',                                // 0560: REGA's request for an advertiser's details (owner only)
      // 0577 (legal issue 28-a): a person's copy of their own data, the record of the request, the record a deletion leaves,
      // and the copy's two helpers (how it writes a point, and how it names another person).
      'account_data_copy', 'trg_accounts_deletion_recorded', 'app_point_json', 'app_public_name',
      // 0578 (legal issue 28-a, batch B): the two doors of a number change, and every number an account has held.
      'phone_change_issue', 'phone_change_confirm', 'app_account_numbers',
      // 0580 (legal issue 29-a): the sign-up's «أقر بأن عمري 18 سنة أو أكثر», kept on the account.
      'account_declare_adult',
      // 0579: the account a number belongs to, now or when a complaint was filed with it.
      'app_phone_holder',
      // 0498: nobody publishes or contacts anyone without Nafath: the switch, the badge, the caller's stop, the refusal and
      // the one guard every publication and contact table fires.
      'nafath_required', 'account_nafath_verified', 'nafath_stops_me', 'nafath_gate', 'trg_needs_nafath',
      // Suspension (0165). `account_is_suspended` is the one definition of
      // "suspended right now"; `account_is_live` is the same question from
      // outside, for a caller holding an id and not the row. `accounts_related`
      // is decision W's helper and `accounts_conflict_arms` its counterpart —
      // the arms too weak to refuse on, recorded instead.
      'account_is_suspended', 'account_is_live',
      'contractor_is_visible',                            // accounts_read's directory arm (0214)
      'property_advertiser_name', 'property_firestore_id', // a live property page's extras (0215)
      'ad_publisher_name',                                // a live sponsored advert's publisher, by display name (0518)
      'property_map_pins',                                // G3, the public map's pins, as the owner (0480)
      // 0495: whether G3's viewport holds so many pins it is read in order, and from how many; property_map_pins asks.
      'property_map_viewport_is_wide', 'property_map_viewport_cap',
      'property_board_page', 'property_board_sql',        // G1, the board's page as the owner, and its statement (0493)
      'accounts_related', 'accounts_conflict_arms',
      'account_suspend', 'account_unsuspend', 'moderation_bars',
      'account_delete',                                   // decision AA, self-service
      'account_delete_code_issue', 'account_delete_confirm', // and BG: only with a code (0224)
      'account_away_tells_hires',                         // NOTIFY-ALL C (0398): what a deletion or a suspension tells a hire's other side
      'account_suspended_tells_applicants', 'account_back_tells_counterparties', // S2 (0414): what a suspension and its end tell the applicants and the hires' other side
      // W on the complaints register: the per-moderator bar, the shared
      // "is anybody able to act" predicate, the deadlock permit built on it,
      // and the standing list of cases nobody may decide.
      'complaint_conflict', 'complaint_has_decider', 'complaint_undecidable',
      'complaints_no_decider',
      // The worker's, on a schedule: a list nobody reads is a light nobody is
      // standing in front of, and the SLA clock runs whether or not anyone looks.
      'complaints_undecided_alert',
      'milestone_propose', 'milestone_change', 'milestone_ask',          // 0481: a project's milestones, agreed in its chat
      'project_close_ask', 'project_ask_answer', 'project_ask_withdraw', // and its asks, answered or withdrawn; a close by both
      'project_ask_tell', 'engagement_chat', 'milestone_fields_refusal', // a step told (card + notice), the hire's chat, the fields
      'trg_engagement_seeds_milestones',                                  // and the accepted offer's milestones as the first ones
      'trg_engagement_ends_open_asks',                                    // 0487: a hire that ends ends the asks still open on it
      'trg_engagement_period_follows_the_offer',                          // 0503: a hire's period is its offer's, moved when late
      'trg_milestones_offered_end_follows',                               // 0503: a milestone's offered end goes with its dates
    ]);
    // Ours are the ones no extension owns. pg_trgm and pgcrypto both install
    // into `public`, so a name-prefix filter is guesswork; `pg_depend` is not.
    const ours = (await rows(`
      SELECT DISTINCT p.proname AS f FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prokind = 'f'
         -- bootstrap's event-trigger function, not a migration's: it is what
         -- keeps a new function from being born executable by PUBLIC, and the
         -- superuser owns it.
         AND p.proname <> 'mokawlon_no_public_functions'
         AND NOT EXISTS (SELECT 1 FROM pg_depend d
                          WHERE d.objid = p.oid AND d.deptype = 'e')
       ORDER BY 1`)).map((r) => r.f);
    assert.deepEqual(ours, [...ENTRY].sort(),
      'a helper exists that is not an entry point, or an entry point does not exist');
  });
});

describe('a grant cannot be talked into anything', () => {
  // Two audits that exist because two separate reviews found holes of exactly
  // these shapes: a milestone that could be moved to another customer's plan
  // because nobody had locked `plan_id`, and a definer function that would
  // hand out the verified badge to whoever called it.

  // Reference tables are the catalogue; re-pointing a row at a different city
  // or trade is an edit, not a change of owner.
  const CATALOGUE = new Set([...REFERENCE_TABLES, 'report_targets', 'report_reasons',
    'complaint_statuses', 'complaint_categories', 'complaint_actions',
    'registry_decisions', 'stage_transitions', 'verification_documents']);

  // Columns that name a parent or an owner and are still app-updatable, each
  // with the reason it is safe.
  const MAY_MOVE = {
    'verification_requests.document_ordinal':
      'points at one of this account own documents; the account is the primary key',
    // 0484: trg_properties_ad_licence_check holds every change of it to a VALID ad check of the row's own owner, of the
    // row's number, type and city, made in the last day (rega_ad_check_fits answers NULL for anybody else's).
    'properties.ad_licence_check_id':
      'points at a REGA check the trigger proves is the owner\'s own, of this advertisement\'s licence, under a day old',
  };

  // A control's table, so that a sweep can be shown to find a member of the
  // shape it looks for: made in a transaction that is always rolled back, with
  // the share the default privileges hand the app and analytics taken back, and
  // then INSERT on three of its columns and UPDATE on one granted to `grantee`.
  const PROBE = 'zz_lock_probe';
  const probe = (grantee) => `
    CREATE TABLE ${PROBE} (id int PRIMARY KEY, owner_id int NOT NULL, note text, rating int);
    REVOKE ALL ON ${PROBE} FROM mokawlon_app, mokawlon_ro;
    GRANT INSERT (id, note, rating), UPDATE (note) ON ${PROBE} TO ${grantee}`;
  const planted = async (plant, sql) => {
    await db.query('BEGIN');
    try { await db.query(plant); return (await db.query(sql)).rows; }
    finally { await db.query('ROLLBACK'); }
  };

  test('the worker writes nothing of its own', async () => {
    // Every REVOKE in this schema names `mokawlon_app` literally, `app_lock_cols`
    // included — so a second role holding the same blanket default privilege
    // would hold everything those revokes took away. It did, for twenty
    // minutes: the badge column, `moderators`, and the moderation log.
    //
    // Asked per column for INSERT and UPDATE, and per relation for DELETE and
    // TRUNCATE, through the functions that fold every grant and every inherited
    // membership (one held without inheritance is 0180_grants' last rule's). Until
    // GR-1 it read `role_table_grants`, which lists whole-table grants alone, so
    // a worker's column grant passed it (mokawlon-2a's reviewer, LB-6g F3).
    const WORKER_OVER_APP = `
      SELECT c.relname || '.' || a.attname || ' ' || p AS v
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped,
             unnest(ARRAY['INSERT', 'UPDATE']) AS p
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
         AND has_column_privilege('mokawlon_worker', c.oid, a.attnum, p)
         AND NOT has_column_privilege('mokawlon_app', c.oid, a.attnum, p)
      UNION ALL
      SELECT c.relname || ' ' || p
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace,
             unnest(ARRAY['DELETE', 'TRUNCATE']) AS p
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
         AND has_table_privilege('mokawlon_worker', c.oid, p)
         AND NOT has_table_privilege('mokawlon_app', c.oid, p)
       ORDER BY 1`;
    const extra = (await rows(WORKER_OVER_APP)).map((r) => r.v);
    assert.deepEqual(extra, [], `the worker can write what the app cannot:\n  ${extra.join('\n  ')}`);
    // One control per privilege the rule asks, each planted alone: one planted privilege cannot
    // tell when another is dropped from the list (mokawlon-2a's reviewer, GR-1 P1).
    for (const [grant, want] of [['INSERT (note)', `${PROBE}.note INSERT`], ['UPDATE (note)', `${PROBE}.note UPDATE`],
                                 ['DELETE', `${PROBE} DELETE`], ['TRUNCATE', `${PROBE} TRUNCATE`]]) {
      const plant = `
        CREATE TABLE ${PROBE} (id int PRIMARY KEY, owner_id int NOT NULL, note text, rating int);
        REVOKE ALL ON ${PROBE} FROM mokawlon_app, mokawlon_ro;
        GRANT ${grant} ON ${PROBE} TO mokawlon_worker`;
      assert.ok((await planted(plant, WORKER_OVER_APP)).map((r) => r.v).includes(want),
        `\`GRANT ${grant}\` to the worker, which the app lacks, was not found: this sweep cannot see it`);
    }
  });

  // THE TWO LOCK SWEEPS ASK WHETHER THE APP MAY WRITE A TABLE AT ALL THROUGH
  // `has_any_column_privilege`, which folds a whole-table grant, a column grant,
  // PUBLIC's, and one inherited from a role the app belongs to. Until GR-1 they asked
  // `has_table_privilege`, which reads the whole-table grant alone — and a
  // whole-table privilege covers every column, so "the app holds it on the table
  // and lacks it on this column" could never be true. Neither sweep could have a
  // member: a planted lock passed both, and the four exemptions written under the
  // second excused nothing (mokawlon-2a's reviewer, LB-6g F2). So each now shows
  // it can find one, with the grant made to the app and then to PUBLIC.

  // Each of these is a column a row legitimately arrives with: its identity, its
  // parent, the moment it was made.
  const ARRIVES_WITH = /^(id|.*_id|slug|phone|legacy_phone|signed_up_as|ordinal|kind|\w*created_at|filed_at|uploaded_at|written_at|asserted_at|phone_verified_at|expires_at|refresh_hash|family_id|platform|app_build|state|nonce|provider|ip|request_ip|object_path|rate|body|trans_id|random|nid_hmac|nid_enc)$/;
  const BORN = `
      SELECT c.relname AS tbl, a.attname AS col
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0
             AND NOT a.attisdropped AND a.attgenerated = ''
       WHERE n.nspname = 'public' AND c.relkind = 'r'
         AND NOT has_column_privilege('mokawlon_app', c.oid, a.attname, 'UPDATE')
         AND has_column_privilege('mokawlon_app', c.oid, a.attname, 'INSERT')
         -- Only tables the app may update at all: where UPDATE is revoked
         -- wholesale the row is append-only by design (negotiation_rounds,
         -- reports, account_identity) and every column reads as locked, which
         -- says nothing about the pattern this is looking for.
         AND has_any_column_privilege('mokawlon_app', c.oid, 'UPDATE')
       ORDER BY 1, 2`;
  const born = (found) => found.filter((r) => !ARRIVES_WITH.test(r.col)).map((r) => `${r.tbl}.${r.col}`);

  test('a column the app cannot update, it cannot create either', async () => {
    // The insert-side twin of the sweep below. `app_lock_cols` revoked UPDATE
    // and nothing else, so 218 columns it had "locked" could still be set at
    // creation — which is a row simply being born in the state the lock exists
    // to prevent.
    const found = born(await rows(BORN));
    assert.deepEqual(found, [],
      `these are refused to an UPDATE and handed to an INSERT:\n  ${found.join('\n  ')}`);
    for (const grantee of ['mokawlon_app', 'PUBLIC']) {
      assert.ok(born(await planted(probe(grantee), BORN)).includes(`${PROBE}.rating`),
        `a column granted to ${grantee} for INSERT and not for UPDATE was not found: this sweep cannot have a member`);
    }
  });

  const LOCKED = `
      SELECT c.relname AS tbl, a.attname AS col
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0
             AND NOT a.attisdropped AND a.attgenerated = '' AND a.attidentity = ''
             AND a.attnotnull
       WHERE n.nspname = 'public' AND c.relkind = 'r'
         AND NOT EXISTS (SELECT 1 FROM pg_attrdef d
                          WHERE d.adrelid = c.oid AND d.adnum = a.attnum)
         AND has_any_column_privilege('mokawlon_app', c.oid, 'INSERT')
         AND NOT has_column_privilege('mokawlon_app', c.oid, a.attname, 'INSERT')
       ORDER BY 1, 2`;
  const locked = (found) => found.map((r) => `${r.tbl}.${r.col}`);

  test('and the ordinary row can still be created', async () => {
    // The other half of the lock. Tightening a grant has now broken a legitimate
    // path twice — `moderator_elevations` revoked with no elevation function,
    // and `contractor_profiles` locked so that no account could ever become a
    // contractor — and both failed quietly. A required column the app cannot
    // supply, with no default and no identity, fails every insert the app's grant
    // allows. A definer function that writes the column needs no grant of the
    // app's, so its table gives the app none — `contractor_jobs_done` since 0331,
    // whose two entries here excused that dead grant; a BEFORE INSERT trigger
    // that fills the column would be the one exception, and none does today.
    const found = locked(await rows(LOCKED));
    assert.deepEqual(found, [],
      `required, and the app cannot supply it — a lock with no key:\n  ${found.join('\n  ')}`);
    for (const grantee of ['mokawlon_app', 'PUBLIC']) {
      assert.ok(locked(await planted(probe(grantee), LOCKED)).includes(`${PROBE}.owner_id`),
        `a required column kept from an insert granted to ${grantee} was not found: this sweep cannot have a member`);
    }
  });

  test('no column naming a parent or an owner is app-updatable', async () => {
    const open = (await rows(`
      SELECT c.relname AS tbl, a.attname AS col, cf.relname AS parent
        FROM pg_constraint k
        JOIN pg_class c  ON c.oid = k.conrelid
        JOIN pg_class cf ON cf.oid = k.confrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY (k.conkey)
       WHERE k.contype = 'f' AND n.nspname = 'public'
         AND has_column_privilege('mokawlon_app', c.oid, a.attname, 'UPDATE')
       ORDER BY 1, 2`))
      .filter((r) => !CATALOGUE.has(r.parent))
      .map((r) => `${r.tbl}.${r.col}`)
      .filter((k) => !(k in MAY_MOVE));
    assert.deepEqual(open, [],
      `these can be re-pointed at another row by an UPDATE:\n  ${open.join('\n  ')}`);
  });

  test('no definer function decides anything from current_user', async () => {
    // Inside a SECURITY DEFINER function `current_user` is the function's
    // owner, so any authorization written against it is true for every caller.
    // `session_user` is the role that logged in and no function body changes
    // it. This is the one-word difference that made `app_is_etl()` inert
    // exactly where it was load-bearing.
    const wrong = (await rows(`
      SELECT p.proname AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prosecdef
         AND pg_get_functiondef(p.oid) ~ 'current_user'
       ORDER BY 1`)).map((r) => r.f);
    assert.deepEqual(wrong, [], `these read current_user inside a definer: ${wrong.join(', ')}`);
  });

  test('no guard compares the caller with = or <>', async () => {
    // `x <> app_account_id()` is NULL when no context is set, and plpgsql does
    // not take a NULL branch — so a guard written that way refuses everyone who
    // identifies themselves and admits the caller who does not. Which is the
    // caller it was written for. `IS DISTINCT FROM` is the only safe form.
    //
    // Only `<>` is flagged. `=` against a context function is either an
    // assignment or a SQL lookup, and a lookup fails CLOSED on NULL: no rows
    // match, so EXISTS is false. It is the plpgsql IF branch that fails open.
    const loose = (await rows(`
      SELECT p.proname AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND p.prosrc ~ '<>[[:space:]]*app_account_id'
       ORDER BY 1`)).map((r) => r.f);
    assert.deepEqual(loose, [],
      `these compare the caller with = or <> instead of IS DISTINCT FROM: ${loose.join(', ')}`);
  });

  test('no function lets a parameter outrank the caller', async () => {
    // `coalesce(p_account, app_account_id())` reads as "the caller, by default"
    // and behaves as "whoever asks". It shipped twice in one migration — in
    // `content_view`, where a signed-in caller counted itself fifty-one times,
    // and in `notifications_unread_count`, where it read any account's badge.
    // The safe order is the caller first and the parameter only as the fallback
    // a guest or a system caller needs.
    const inverted = (await rows(`
      SELECT p.proname AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND p.prosrc ~ 'coalesce\\([[:space:]]*p_[a-z_]+,[[:space:]]*app_account_id'
       ORDER BY 1`)).map((r) => r.f);
    assert.deepEqual(inverted, [],
      `these prefer a supplied value to the authenticated one: ${inverted.join(', ')}`);
  });

  test('no CHECK constraint is a tautology', async () => {
    // `... OR true` reads in `\\d` as a live rule and enforces nothing. There
    // was one, on `applications`, with no comment beside it.
    const fake = (await rows(`
      SELECT c.conrelid::regclass::text || '.' || c.conname AS k
        FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE n.nspname = 'public' AND c.contype = 'c'
         AND pg_get_constraintdef(c.oid) ~* '(OR true|OR 1 ?= ?1|AND false)'
       ORDER BY 1`)).map((r) => r.k);
    assert.deepEqual(fake, [], `constraints that cannot fail: ${fake.join(', ')}`);
  });

  test('no definer function is reachable by analytics or by PUBLIC', async () => {
    // A definer runs as its owner, so who may call it is the whole question.
    // PostgreSQL grants EXECUTE on a new function to PUBLIC, which made 36 of
    // 38 of them callable by the read-only role — and two of those were enough
    // to complete a stranger's project from an analytics connection.
    // `app_is_moderator()` is granted back to analytics by `0190`, because two
    // policies call it and a policy whose own predicate is unexecutable fails
    // with "permission denied for function" instead of with zero rows. It reads
    // one row of `moderator_elevations` for the caller and returns a boolean;
    // analytics cannot name itself a person, so it can only ever answer false.
    //
    // `plan_role_of` is the second, granted to `mokawlon_ro` in `0190_rls.sql`
    // for the same reason: `project_plans_party` names analytics, and the
    // predicate calls it. THE ROLE RATHER THAN A LINE NUMBER, because this
    // citation said `0190:598` — which was that grant when it was written at
    // `88ff095` and is prose today, pushed along by later insertions. It is the
    // third such pointer found in this repository, all three true when written
    // and all three moved by an edit to a file OTHER than the one holding the
    // comment, so no reviewer of the breaking change could have seen it and
    // nothing reds (`mokawlon-3a`, who swept ten and found three decayed). The
    // role is what the sentence is about and it cannot drift. It is
    // a definer at all only because as an invoker it recursed with that very
    // policy until the stack ran out. It reports the CALLER's own role in a
    // plan, and analytics has no `app_account_id()`, so it can only answer NULL.
    // `account_is_live` is the third, granted to analytics by 0020 for the same
    // reason: the board policies on requests, listings, properties, ads and
    // reviews all name analytics, and every one of them calls it. It answers
    // whether an account's content is still served — false for a deleted or
    // suspended one, and false for an id that is nobody, so there is nothing to
    // learn from asking. Analytics can already read `accounts` and compute the
    // same answer; what it cannot do is skip the predicate.
    const POLICY_PREDICATE = new Set(['app_is_moderator', 'plan_role_of', 'account_is_live', 'contractor_is_visible']);
    const reachable = (await rows(`
      SELECT p.proname AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prosecdef
         AND (has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE')
              OR has_function_privilege('public', p.oid, 'EXECUTE'))
       ORDER BY 1`)).map((r) => r.f).filter((f) => !POLICY_PREDICATE.has(f));
    assert.deepEqual(reachable, [],
      `analytics or PUBLIC can execute:\n  ${reachable.join('\n  ')}`);
  });

  test('the seeded rows survived the run', async () => {
    // `TRUNCATE accounts, legacy_slugs CASCADE` — which every test file opens
    // with — reaches `app_version` and `app_config` through `updated_by`.
    //
    // `legacy_slugs` is named explicitly because it is the one table CASCADE
    // cannot reach: `entity_id` has no foreign key, on purpose, so a 301
    // outlives the row it points at — and its rows outlive the reset too. Four
    // survived long enough for a reviewer to read them as seeds and for `L17` to
    // report four redirects pointing at deleted rows. Both readings were correct.
    // (`mokawlon-90`.)
    //
    // This paragraph was first inserted INTO the middle of the sentence above,
    // leaving `— reaches` with nothing after it and orphaning the clause that
    // says why this test exists. In the file whose subject is claims nobody
    // checks, and invisible to the suite because comments do not run.
    // (`mokawlon-40`.)
    //
    // A reviewer's first pass at the force-update trap ran against an emptied
    // table and every probe came back ACCEPTED, because `UPDATE … WHERE
    // platform='ios'` matched nothing. An assertion about a control, over zero
    // rows, is the same vacuity the drift test grew a detector for.
    for (const [tbl, n] of [['app_version', 3], ['view_targets', 4],
                            ['report_targets', 10], ['registry_decisions', 6],
                            ['stage_transitions', 5], ['complaint_statuses', 7]]) {
      assert.equal(await one(`SELECT count(*)::int AS v FROM ${tbl}`), n,
        `${tbl} was emptied by the run — an assertion over it would say nothing`);
    }
  });

  test('every generated column matches the expression that generates it', async () => {
    // Postgres does not recompute a STORED column when the function under it
    // changes, and `node-pg-migrate` matches applied migrations by name with no
    // checksum — so a database that ran an older `ar_fold` keeps folding by the
    // old rules, silently, in ten columns across eight tables, while reporting
    // every test green. This is the one check that can tell the two apart.
    // Every schema, not only public: a table an extension or a later migration puts
    // elsewhere keeps stale rows just the same. `regclass` prints the schema only
    // where the search path would not find the table. (`mokawlon-3e`, `mokawlon-84`.)
    const cols = await rows(`
      SELECT c.oid::regclass::text AS tbl, quote_ident(a.attname) AS col, pg_get_expr(d.adbin, d.adrelid) AS expr
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
       WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
         AND a.attgenerated = 's' AND c.relkind IN ('r', 'p')
       ORDER BY 1, 2`);
    assert.ok(cols.length >= 10, `only ${cols.length} generated columns found`);
    // A count over an empty table is trivially zero, so the columns that were
    // compared against no rows are named rather than counted as covered. The
    // reference seed is what gives this test its teeth: 830 folded rows across
    // cities, districts and trades, which is where the live `ar_fold` problem
    // would have shown.
    const NO_ROWS_IN_A_FRESH_DATABASE = new Set([
      // The three on `listings` are one decision, not three: a live listing needs
      // an account, a category, a valid offer pair, a title over the length
      // CHECK and photos that satisfy a DEFERRED floor, which is the fixture in
      // `backend/api/test/listings.db.test.ts` and not something to duplicate
      // here. `brand_folded` joins its two siblings for the same reason.
      'listings.search', 'listings.delivery_available', 'listings.brand_folded',
      'properties.search', 'requests.search',
      // The four room counts from 0204 share `properties.search`'s reason: a live
      // property needs an account, a licence and a deferred photo floor. They are
      // not left unchecked — `0204_properties_room_counts.test.mjs` compares every
      // stored count with `spec_count` over rows it builds, and asserts that each
      // column held a value in at least one of them.
      'properties.rooms', 'properties.bedrooms', 'properties.bathrooms', 'properties.floors',
      'sponsored_ads.search', 'sponsored_ads.price',
      'contractor_portfolio.search', 'complaints.case_number',
      // 0568's two share `listings.search`'s reason, and more: a deal needs a live listing and a party who contacted it. They call no
      // function, so they cannot go stale the way this test looks for; and they are not left unchecked: 0568's test (S) builds a deal
      // of each mode and reads both columns against the deal's mode.
      'listing_deals.rater_id', 'listing_deals.rated_id',
      // 0570's two, for a property, for the same reasons: a deal needs a live property and a party who contacted it; 0570's test (S)
      // builds a deal of each group and reads both columns against the deal's group.
      'property_deals.rater_id', 'property_deals.rated_id',
    ]);
    // THE ROWS THIS TEST NEEDS, CREATED RATHER THAN BORROWED. Five of the ten
    // generated columns live on `accounts`, `contractor_profiles` and
    // `verification_requests`, and they had rows only because other files run
    // first and leave some behind. Run this file alone and the assertion
    // reported five columns "checked against zero rows" — correctly, and for a
    // reason that is about file order rather than about the schema.
    //
    // That is the same shape `mokawlon-40` caught in the fixture two tests
    // above, and the same one that let the project board ship unreadable: a
    // check whose reach depends on something outside it. The allowance list
    // below now holds only what this file genuinely cannot seed cheaply.
    const seeded = (await db.query(`
      WITH a AS (
        INSERT INTO accounts (phone, name, about_me)
        VALUES ('+966550000904', 'مولّد', 'نص للفحص') RETURNING id),
      c AS (
        INSERT INTO contractor_profiles (account_id) SELECT id FROM a RETURNING account_id),
      v AS (
        INSERT INTO verification_requests (account_id, document, document_number)
        SELECT id, 'commercialRegistration'::verification_document, '١٢٣٤٥٦٧٨٩٠' FROM a
        RETURNING account_id)
      SELECT (SELECT id FROM a) AS id`)).rows[0].id;

    const stale = [], vacuous = [];
    for (const { tbl, col, expr } of cols) {
      const { rows: [r] } = await db.query(
        `SELECT count(*)::int AS n,
                count(*) FILTER (WHERE ${col} IS DISTINCT FROM (${expr}))::int AS bad
           FROM ${tbl}`);
      if (r.bad > 0) stale.push(`${tbl}.${col} (${r.bad} of ${r.n} rows)`);
      if (r.n === 0 && !NO_ROWS_IN_A_FRESH_DATABASE.has(`${tbl}.${col}`)) {
        vacuous.push(`${tbl}.${col}`);
      }
    }
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE id = $1', [seeded]);
    await db.query('COMMIT');

    assert.deepEqual(stale, [],
      `these were computed by a different definition:\n  ${stale.join('\n  ')}`);
    assert.deepEqual(vacuous, [],
      `checked against zero rows, so this assertion said nothing:\n  ${vacuous.join('\n  ')}`);
  });

  test('every function whose result the database keeps is declared here, body and all', async () => {
    // THE TEST ABOVE CANNOT SEE A CHANGED FUNCTION ON A FRESH DATABASE. Postgres
    // does not recompute a stored column when a function under it is replaced, so
    // the damage is STALE ROWS — and a suite built from empty has none: every row
    // it makes is computed by whatever function is current, and agrees with it.
    // The check above bites only on a database that already had rows.
    //
    // So the functions themselves are pinned, from the catalogue. 0204 pinned
    // `spec_count` alone, and `mokawlon-2f` measured the hole beside it: spec_count
    // CALLS `ar_digits`, and replacing `ar_digits` to fold another digit set left
    // every 0204, helpers and audit test green while every stored count on an
    // existing database went stale. `pg_depend` records the functions an
    // expression names but not the functions a body calls — 0 edges from
    // spec_count to ar_digits — so callees are found by scanning bodies for
    // `name(`, to a fixpoint.
    //
    // WHAT KEEPS A RESULT is four things, not one. A STORED generated column keeps
    // its value; an index keeps the entries its expression or predicate computed; a
    // CHECK constraint keeps the verdict it gave every existing row, which nothing
    // re-asks until a restore does — and a restore that finds a row the new body
    // refuses fails. `mokawlon-84` named the index; the CHECK brought
    // `jsonb_key_count`, under five constraints and pinned by nothing until here.
    //
    // And a function body that WRITES a function's result into a row — a trigger,
    // a definer. pg_depend records none of it. `mokawlon-3e` found the member that
    // matters most: `trg_set_owner_visible` stores `account_is_suspended(…)` into
    // `owner_visible`, which properties_live filters on, and replacing the function
    // left this pin green with the stored flag disagreeing with it. Asked of every
    // function rather than of triggers, the question returns many more, and most
    // of them are not caches: `app_account_id` records who acted, and a
    // complaint's `due_at` is what the SLA said on the day, which a new rule must
    // not move. A scan cannot tell a cache from a record, so the lists below declare
    // each one, the scan holds the declaration to what the writers actually call in
    // both directions, and only the caches are pinned.
    //
    // WHAT COUNTS AS WRITTEN is deliberately too much. The first version asked for a
    // call and a write in the same statement, and plpgsql writes the other way —
    // `clock := complaint_processing(…)`, then `UPDATE … SET processing_label =
    // clock.label` — so a result carried through a variable was invisible, five of
    // the schema's own writes among them (`mokawlon-3e`, `mokawlon-84`). Now every
    // user function called ANYWHERE in a body that writes at all counts, and the
    // declaration does the narrowing. That is how `complaint_phone` surfaced: the
    // register stores the phone through it and `complaint_open` finds a complainant's
    // case by calling it again on what they type — a cache neither version named.
    //
    // AND THE WRITERS ARE NOT ONLY IN THE CATALOGUE. The reference seed stores
    // `place_aliases.alias_folded = ar_fold(alias)` and the loaders store phones
    // through `norm_phone`; `mokawlon-84` replaced ar_fold, followed the printed
    // remedy exactly, and left 8 of 13 aliases unmatchable with schema-audit green.
    // So the seeds and the ETL sources are read as writers too, by name.
    //
    // THE SCAN'S REACH, measured by `mokawlon-3e` and `mokawlon-84`: every schema
    // but pg_catalog and information_schema, on the keeper's side as well as the
    // function's (a table in another schema over a public function passed green); a
    // function behind an operator, followed to its `oprcode` (an expression written
    // `a ### 'x'` passed green); names matched without regard to case and inside
    // double quotes (`NORM_PHONE(t)` was not reached). Still out of reach: a callee
    // named in a string built for EXECUTE, an operator used inside a BODY, and an
    // index's operator-class support functions, which change with an extension.
    //
    // THE TUPLE is everything about a function that can change what it returns:
    // the body (SQL-standard bodies included), the return type, volatility,
    // language, STRICT — which alone turns a `false` into NULL — SECURITY DEFINER,
    // and the settings it runs with, whose `search_path` decides which function an
    // unqualified call resolves to.
    //
    // IF THIS IS RED BECAUSE YOU CHANGED ONE OF THESE FUNCTIONS: replacing it
    // recomputes nothing that was kept, so the migration that replaces it redoes
    // every keeper over it, in the same transaction:
    //   a generated column — `ALTER TABLE t ALTER COLUMN c SET EXPRESSION AS (…)`
    //     with the same expression, once per column. It rewrites the table under
    //     ACCESS EXCLUSIVE, keeps the views, grants and security_invoker over it,
    //     fires no trigger and leaves `updated_at` alone. Not DROP COLUMN: a view
    //     reading the column refuses it, and CASCADE drops the view and its grants.
    //     Not `UPDATE … SET specs = specs`: it recomputes, and a touch trigger
    //     stamps `updated_at` on every row. (`mokawlon-3e`, all three measured.)
    //   an index — `REINDEX INDEX`.
    //   a CHECK — drop it and add it back, which re-asks every row under the
    //     ACCESS EXCLUSIVE lock the DROP took: a migration is one transaction, so a
    //     VALIDATE in the same file is not the weaker lock. For that, add it
    //     `NOT VALID` here and `VALIDATE CONSTRAINT` in a LATER migration; new writes
    //     are checked in between. FIRST repair or exclude the rows the new body
    //     refuses: under NOT VALID a refused row is not exempt, it is refused at its
    //     next write — it cannot be paused, moderated or swept, the loader's bypass
    //     included, and a set-based UPDATE touching it moves no row at all.
    //     (`mokawlon-3e`, all measured.)
    //   a cache a function writes — an UPDATE setting the column from the new
    //     function, in the same migration. Touch triggers stamp `updated_at` on every
    //     row it changes, so say so in the migration or disable them for it.
    //   a cache written OUTSIDE the database — the reference seed's
    //     `place_aliases.alias_folded`, the loaders' folded names and normalised
    //     phones — is recomputed by nothing in it. Re-run its writer: the seed's
    //     alias block, or a reload. `alias_folded` cannot be repaired by an UPDATE,
    //     because the alias as typed is not stored beside it — and re-running the
    //     block alone is not enough either: it upserts ON its folded key, so it adds
    //     the new keys and leaves every stale one, 13 rows became 21 and 0010's tests
    //     failed. `DELETE FROM place_aliases` first, in the same transaction; only the
    //     seed writes that table and nothing references it. (`mokawlon-84`, measured.)
    // And since it is being replaced anyway, qualify what it calls
    // (`public.ar_digits(…)`) or give it `SET search_path`. Some of these call
    // unqualified today, and an unqualified call resolves against the WRITER's
    // path: `mokawlon-2f` put a `verification_number_problem` in a schema ahead of
    // public and `verification_number_ok` flipped from true to false. Latent while
    // only the owner can create functions, and exactly what a loader or a repair
    // script with its own search_path would store.
    // Then update the entry below. If it is red because a new keeper brought a new
    // function, declare that function the same way.
    const DECLARED = [
      // [signature, returns, md5 of the body, volatility, language, strict, definer, settings]
      // — typed from the catalogue.
      ['account_is_suspended(accounts)', 'boolean', 'fbfc7bd52d392ecf9f75eb39bdd4c085', 's', 'sql', false, false, ''],
      // IMMUTABLE, and its body calls now(). Pinned as it is, which is not a ruling
      // that it is right: an IMMUTABLE function may be folded at plan time when its
      // arguments are constants, freezing "now". Every call measured passes row
      // columns, which do not fold. (`mokawlon-3e` noticed; 0020's to settle.)
      // 0312: STABLE, not IMMUTABLE — the body reads now(). The body is unchanged, so nothing it
      // wrote needs recomputing; only the label, and with it the planner's freedom to inline it.
      ['account_is_suspended(timestamp with time zone,timestamp with time zone)', 'boolean', '5c669e6d966e5e77157dc36a09d13c93', 's', 'sql', false, false, ''],
      // 0339: the set the app's Dart trim() and the site's JavaScript trim() remove. A new set leaves every
      // reply and review body as the old one trimmed it, and the doors' blank checks change with it.
      // 0447: the one rule of a closed chat, whose answer conversations.closed_as / closed_at keep.
      ['advert_closure(text,uuid)', 'record', '37346d80db41e97de5f0b09e6a9f718a', 's', 'plpgsql', false, false, 'search_path=public'],
      ['app_trim(text)', 'text', 'c1f2ef91dd795fa505dd1c9a573da87e', 'i', 'sql', true, false, ''],
      ['ar_digits(text)', 'text', '87526b04509e418fd6beac5bd40f80ab', 'i', 'sql', true, false, ''],
      ['ar_fold(text)', 'text', '946b8ade68d1b69f3c91a00061e95d42', 'i', 'sql', true, false, ''],
      ['complaint_digest(text,text,text,complaint_category,text,text,text,text)', 'bytea', '7788d984c44bb3f93576b43c83f354f2', 'i', 'sql', false, false, ''],
      ['complaint_phone(text)', 'text', '8057566e9044fc1cf2146bfd00f1fc84', 'i', 'plpgsql', false, false, ''],
      ['first_name_of(text)', 'text', '7f569f08890205a26ce7ad4880896c28', 'i', 'sql', false, false, ''],   // 0514: «أم» joins the two-word starters; every stored poster_first_name is derived again in the same migration
      ['job_key(uuid)', 'text', 'a116845971eeaa26ce2816faa7ddc261', 'i', 'sql', false, false, ''],
      ['jsonb_key_count(jsonb)', 'integer', 'b5ac636e01124394faf94e26ecc6e5b2', 'i', 'sql', false, false, ''],
      ['message_preview(text,text)', 'text', '026f3d6ee25004a70a0f016e8c13b5fa', 'i', 'sql', false, false, ''],
      ['norm_phone(text)', 'text', 'd444ff27d118aa7838d873a9506bba1d', 'i', 'plpgsql', false, false, ''],
      ['parse_loose_price(text)', 'numeric', '0c037d08296df928861bca5042819465', 'i', 'plpgsql', false, false, ''],
      // 0322: the one definition of a complete licence, read by `properties_check1` (so a CHECK keeps
      // its answer) and by the publish trigger. Replacing it re-checks nothing: drop and re-add the check.
      ['property_licence_complete(text,date,advertiser_role,text)', 'boolean', '4e1c1a2c155a7e3937a8138ecb4328c2', 'i', 'sql', false, false, ''],
      // 0456: the overall rating from the three counters, core's ratingSummaryColumns in SQL; contractor_profiles keeps its answer.
      ['rating_overall_of(integer,numeric,integer,numeric,integer,numeric)', 'numeric', '92398949486b4d6dd83350facee74c5d', 'i', 'sql', false, false, ''],
      ['rating_score(integer,numeric)', 'numeric', 'e0f0a382bd620d30ff3ddb2e4e4a621d', 'i', 'sql', false, false, ''],
      ['spec_count(jsonb)', 'smallint', '495f1045b5dcb47a493b41202ebfbbfc', 'i', 'plpgsql', false, false, ''],
      // 0502: what the board's and the map's number filters read, which the nine properties_number_* indexes keep.
      ['spec_number(jsonb)', 'numeric', 'a53febd8a214af53fc1b121eff67ddcf', 'i', 'sql', false, false, ''],
      ['verification_digits(text)', 'text', '341bce7d0c4c1879b70ad3249c529cc4', 'i', 'sql', true, false, ''],
      ['verification_number_ok(verification_document,text)', 'boolean', '3b59771d0f221ec8a046531f1230d31e', 'i', 'sql', false, false, ''],
      ['verification_number_problem(verification_document,text)', 'text', 'e4156eea17445710d321ddd4b1b3ec1a', 'i', 'sql', false, false, ''],
    ];
    // Every user function called by a WRITER, declared as a cache (pinned, with what it
    // keeps) or not (with why a changed body must not recompute what it wrote). A
    // writer is a sql/plpgsql body containing any write — `NEW.x :=`, `INTO NEW.x`,
    // UPDATE … SET, INSERT INTO — or a body that calls a writer; a file under
    // backend/db/seeds, backend/etl/src, backend/core/src or backend/api/src; or a
    // writing statement at the top level of a migration.
    // Per function, not per call site: a function that is a cache anywhere is pinned.
    const CACHES = new Map([
      ['account_is_suspended', 'owner_visible on the five tables that keep it — properties, listings, '
        + 'sponsored_ads, contractor_profiles (0214) and requests (0309) — which the boards and their '
        + 'policies filter on; it has to equal the owner\'s suspension today'],
      ['rating_score', 'contractor_profiles.rating_score (the project figure) and rating_fair, generated from the stored '
        + 'overall (0456), which the directory sorts on'],
      ['rating_overall_of', 'contractor_profiles.rating_overall and rating_overall_count (0456): the card\'s stars and the '
        + 'star floor, and through rating_fair the directory\'s order. It has to equal core\'s ratingSummaryColumns today, '
        + 'and a new body leaves every stored overall as the old rule made it — re-run 0456\'s backfill in the migration that '
        + 'replaces it'],
      ['spec_number', 'the properties_number_* indexes (0502): the number each advert answers to the drawer\'s number '
        + 'filters, which the board and the map read a range from; a new body leaves every indexed number as the old one '
        + 'read it — REINDEX the nine in the migration that replaces it'],
      ['app_trim', 'reviews.reply and reviews.body as the reviews doors stored them (0339): a person\'s text trimmed '
        + 'by the set both clients trim; a new body leaves each stored one as the old set trimmed it'],
      ['message_preview', 'conversations.last_message_text, a copy of the newest message'],
      ['advert_closure', 'conversations.closed_as and closed_at (0447): the stored answer of the one rule of a closed chat, '
        + 'which the chats page\'s tabs and counts (and the send refusal) read; a new body leaves every chat marked as the old '
        + 'rule marked it — re-run 0447\'s backfill (advert_chats_sync over every advert a chat is about) in the migration that '
        + 'replaces it'],
      ['job_key', 'the key a completed job is recorded and deduplicated under; a new body records every job twice'],
      ['complaint_digest', 'complaints.source_digest, which proves the intake unaltered by being recomputed'],
      ['complaint_phone', 'complaints.complainant_phone, which complaint_open matches by normalising what the '
        + 'complainant types; a new body locks every complainant out of their own case'],
      ['norm_phone', 'accounts.phone as the loader wrote it, which the verifier and every phone lookup match by '
        + 'normalising again'],
      ['ar_fold', 'the folded names the loaders and the reference seed store (place_aliases.alias_folded among '
        + 'them), which the place resolver matches with ar_fold($1)'],
      ['first_name_of', 'requests.poster_first_name, which the board and the project page publish (0318); it has '
        + 'to say what the rule makes of the account\'s name today, and a new body leaves every stored one as '
        + 'the old rule made it — re-run the backfill in the migration that replaces it'],
    ]);
    const NOT_CACHES = [
      ['a record of a moment — who acted, which session, a fresh id or token, what a clock, a rule or a check '
       + 'said then — which a new rule must not rewrite',
       ['app_account_id', 'app_session_id', 'gen_random_uuid', 'case_token', 'add_business_days',
        'complaint_sla_days', 'complaint_processing', 'riyadh_year', 'accounts_conflict_arms',
        'verification_number_problem', 'parse_loose_price',
        // 0328: decides that a closing complaint registered at the loader's stand-in stores no time and no
        // verdict; what it said on the day of the close is the record.
        'undated_stand_in',
        // 0439: the label a thread about an advert is given when its writer left it blank, the advert's title on the day
        // the thread was named. A label is how the conversation began, written once and never updated (0140), so a new rule
        // must not rename the threads already named.
        'conversation_advert_label',
        // 0450: the chat a deal is shown in (core's dealThreadSql), written into a notice's target_id as where its tap opens. A
        // notice is a message about a moment, so a new rule must not re-point the notices already written.
        // 0481: the chat a hire's milestones are agreed in, written into a notice's target_id and a card's conversation; the
        // words of a step, written as the card's text and the notice's; and the fields' check, whose refusal wrote nothing and
        // whose pass let the values through as they were said. Each is a record of the moment of the step.
        'engagement_chat', 'project_ask_tell', 'milestone_fields_refusal',
        'deal_conversation',
        // 0520: tells a channel (pg_notify at COMMIT) that a deal's chat should read its strip again, and writes nothing a later rule
        // could recompute: a wake is a moment, and a rule that changed what wakes a chat changes the wakes still to come, not the ones sent.
        'deal_chat_wake',
        // 0454: what a notice quotes, cut at a word with «…», written into the notice's body when the notice is written. A notice
        // is a message about a moment, so a new rule must not re-cut the notices already written.
        'notice_cut',
        // 0512: the money and the quoted message of a round's notice, written into the notice's body when the notice is written. A notice
        // is a message about a moment, so a new rule must not re-word the notices already written (as notice_cut, above).
        'notice_money', 'notice_quote',
        // 0503: a day as a notice says it, «10 ديسمبر», written into the winner's notice and the offer card's sentence when the
        // hire is made. Both are messages about a moment, so a new rule must not re-word the ones already written.
        'notice_day',
        // 0514: the customer's first name as a contractor's notice says it, written into the notice's body when the notice is written; a later rule on first
        // names must not re-word the notices already written.
        'notice_first_name',
        // 0555 (goods PT1c-a): an amount with its count words in its case, «120 كيسًا», written into a part take's notices when the
        // deal is answered. A notice is a message about a moment, so a new rule on the words must not re-word the notices already written.
        'listing_count_words',
        // 0574 (goods B12a): what a good written in an old mode becomes, written ONCE by listing_fold_old_modes (the migration's own
        // run, and the loader's at ship, B12c). From then on the values are the seller's, changed only by their own edit, so a new
        // fold rule must not re-fold the goods already folded.
        'listing_mode_folded']],
      ['decides WHETHER or WHERE a write happens — a guard, a lookup, a limit, a configured ceiling — and its '
       + 'answer is not the value stored',
       ['app_is_etl', 'app_is_moderator', 'app_session_assert', 'app_is_system', 'blocked_between', 'conversation_blocked',
        // 0513: the first step of the three doors that edit a sent offer: it locks the project and then the quote and refuses by name (no quote of
        // the caller's, a closed one, a project that takes no offers, a block). It writes nothing and answers the quote's id, which is read at once.
        'offer_edit_lock',
        // 0443: decides WHETHER a message is written (the other party has left, so it is refused); its answer is the
        // refusal, never stored.
        'conversation_other_gone',
        // 0448: decides WHETHER a message is written (the chat is read-only: its advert closed, and they are not the pair who
        // agreed); its answer is the refusal, never stored. The mark it reads is 0447's, kept by advert_chats_sync.
        'conversation_read_only',
        // 0556 (goods PT1c-b): decide WHETHER a proposal is written, and with what refusal: a good taken whole or in parts, and how
        // much of it is free. The amount stored is the one the seller sent, never their answer.
        'listing_takes_in_part', 'listing_free',
        'conversation_has', 'complaint_open', 'complaint_appeal_window', 'complaint_undecidable',
        'complaint_conflict', 'accounts_related', 'verification_scan_cooldown', 'app_batch',
        // 0581 (e2e E2): decides WHETHER a moderator's move on a complaint is written (the action it names fits the move); the
        // refusal is its answer, and the action stored is the one the moderator sent.
        'complaint_action_fits',
        'otp_demo_max_attempts_per_day', 'otp_max_attempts', 'otp_max_sends_per_day', 'rate_limit_take',
        'slug_resolve', 'complaint_has_decider',
        // 0582 (legal issue 31e): where a contractor's old address went, or a refusal past the caller's meter. The meter row it
        // charges is rate_limit_take's; the id it answers is read at once to find the page, never stored.
        'slug_resolve_worker',
        // 0519: Decision W on the reports door: whether the caller is tied to a party, and the deadlock permit built on it (report_has_decider
        // sits between them and is called by neither a writer nor a file that writes). They decide WHETHER report_resolve refuses (or flags
        // and tells); the answer is never stored.
        'report_conflict', 'report_undecidable', 'report_is_party', 'report_nobody_may_decide',
        // 0524: the same net for a verification request: whether every live moderator is the applicant. Read by the worker's sweep, which
        // writes the alert; the answer itself is never stored. And its negation for the moderator's own card (`verification_another_moderator`), which core
        // reads in the queue's SELECT list (a file that also calls the verdict door): whether the promise «another moderator decides it» is true; nothing stores it.
        'verification_nobody_may_decide', 'verification_another_moderator',
        // 0498: decide WHETHER a publish or a contact is written (the caller has not verified with Nafath while the
        // switch is on): the refusal, core's first question at every door and the switch it reads; none is stored.
        'nafath_gate', 'nafath_stops_me', 'nafath_required',
        // 11b: sign-in asks which account a verified number signs in to, then acts on the answer.
        'otp_account',
        // 0313: `review_written_by_me` decides WHETHER review_write refuses — the caller's review of
        // that job, taken down or not — and its answer is the refusal, never stored.
        'review_written_by_me',
        // 36: `account_is_live` decides WHETHER a contractor is announced a project (0264): a
        // predicate over the account, kept nowhere.
        'account_is_live',
        // 39: `can_review` is the button's question — whether a review may be written now — read
        // by core for F2 and kept nowhere (0271).
        'can_review',
        // 0322: `property_licence_complete` decides WHETHER an advert may be shown or switched on —
        // `properties_check1` and the publish trigger ask it at write time — and is kept nowhere.
        'property_licence_complete']],
      ['a read a page renders and nothing stores — core calls it inside a SELECT whose rows go to a caller, '
       + 'never into a table (0215)',
       ['property_advertiser_name', 'property_firestore_id',
        // 0518: the sponsored strip's and page's publisher name: core asks it in the SELECT whose rows go to a caller, and nothing keeps
        // what it answered (a name copied onto the advert when it was posted was the Firebase build's, and went stale).
        'ad_publisher_name',
        // 0490: a filter on the board and the map: core and property_map_pins ask it in a WHERE whose rows go to a
        // caller, and nothing keeps what it answered. (spec_number was here too until 0502 indexed it: CACHES.)
        'spec_choices_published',
        // 0494: the containments those filters ask for, built while the statement is planned and kept nowhere.
        'spec_answer_is', 'spec_answer_holds',
        // 0480: G3's pins — core reads them into the map's GeoJSON, and nothing stores them.
        'property_map_pins',
        // 0493: G1's page — core reads it into the board's cards, and nothing stores them.
        'property_board_page',
        // W-12 F0: which of two refusals the site's /admin gate draws — core's moderatorStanding returns it (0346).
        'app_is_listed_moderator',
        // 0399: which reports on a page the caller may not decide — reports-admin.ts folds it into each card's `routed`
        // and the card says so; it is the door's refusal read ahead, and nothing stores it.
        'reports_routed_away',
        // 0519: the other half of it — the reports the caller is tied to and may decide anyway; the card draws its warning from it and nothing stores it.
        'reports_decidable_despite_tie', 'reports_party_to',
        // 0577: how the copy writes a point and names another person — inside the jsonb that goes to the caller, kept nowhere.
        'app_point_json', 'app_public_name',
        // 0578: the numbers an account has held — read by the copy, the authority lookup and the register's matches, kept nowhere.
        'app_account_numbers',
        // 0579: the account a number belongs to — read by the register's matches, kept nowhere.
        'app_phone_holder']],
      ['itself a writer another body or the loader calls; its own body is scanned, and what it returns is not '
       + 'stored', ['outbox_emit', 'conversation_recount', 'complaint_stage',
        // 0447: marks an advert's chats from advert_closure (the cache, pinned above) and tells; it returns how many it marked.
        'advert_chats_sync',
        // (0544: plan_recount, plan_accept, plan_open, plan_save_structure and plan_role_of left these lists with the payment plan.)
        // 11b: the sign-in doors core/src/auth.ts calls — each writes its own rows and answers an
        // outcome, an id or an expiry that the caller returns to the client and never stores.
        'otp_issue', 'otp_verify', 'otp_bind_account', 'signup_ticket_issue', 'account_register',
        'session_start', 'session_rotate',
        // FIREBASE-SMS (0380): writes its own verified row and token use, and answers an outcome core never stores.
        'otp_verify_firebase',
        // T-1: A3 records the acceptance of both texts through the consent door (0170). It writes its own
        // rows and answers the first date of the acceptance, which core discards.
        'account_record_consent',
        // 12: the sign-out doors — each ends sessions and answers how many, which A6 returns.
        'session_logout', 'session_logout_all',
        // 13: A7's doors — each writes its own challenge or elevation and answers a challenge
        // id, a sealed secret the API opens, or an expiry the route returns; none is stored.
        'moderator_totp_challenge', 'moderator_totp_fail', 'moderator_elevate',
        // 15: the proof doors (0222) — each writes its own pending code or proof and answers
        // an outcome, a number to send to, or attempts left; none is stored.
        'contact_proof_issue', 'contact_proof_verify',
        // 16/17: B6 — a code for the caller's own number, then the delete it confirms (0224);
        // each writes its own rows and answers an outcome, never a stored value.
        'account_delete_code_issue', 'account_delete_confirm',
        // and the delete itself, now reached only through the confirm (0224): it marks the
        // account and ends what it holds, and returns nothing.
        'account_delete',
        // 0577 (legal 28-a): a person's copy of their own data — writes its own record row and answers the copy, which
        // core's myDataCopy hands to the route and never stores.
        'account_data_copy',
        // 0578 (legal 28-a B): the number change's two doors — each writes its own pending code or the change, and answers an
        // outcome, the numbers to send to or attempts left; none is stored.
        'phone_change_issue', 'phone_change_confirm',
        // 0580 (legal 29-a): the sign-up's statement — writes the account's own date once and answers it; core discards it.
        'account_declare_adult',
        // NOTIFY-ALL C (0398): what a deletion and a suspension tell the other side of a live hire — its own rows, and a
        // count its two callers discard.
        'account_away_tells_hires',
        // S2 (0414): what a suspension tells the applicants of the customer's open projects, and what its end tells the other side
        // of each live hire and those applicants — their own rows, and a count their callers discard.
        'account_suspended_tells_applicants', 'account_back_tells_counterparties',
        // 18a: the worker's sweeps (api/src/worker.ts). Each writes its own rows — retires an
        // advert, ends a suspension, marks a session expired, writes a notice — and answers a
        // count or the rows it handled, which the worker logs and never stores. The ETL's
        // sweep called the three retire_* before this, by a name assembled at run time, which
        // is why the scan never saw them until the worker named them.
        'property_licence_sweep', 'retire_expired_ads', 'retire_expired_listings', 'retire_expired_properties',
        'suspension_end_sweep', 'session_expire_due',
        // 0540, 0541: the privacy sweeps delete a record or clear its address ninety days past its end and answer a count the worker logs and never
        // stores; what they removed is gone, and a new rule (a different period) applies to the next sweep, never to what an earlier one did. The period
        // is read at the moment, like `complaint_sla_days`: nothing stores it.
        'otp_requests_prune', 'signup_tickets_prune', 'rate_limits_prune', 'session_traces_clear',
        'moderator_elevation_ips_clear', 'nafath_transaction_ips_clear', 'complaint_intake_ips_clear', 'identity_record_retention', 'content_views_prune',
        // NOTIFY-ALL B1 (0394): writes run_end_notices and the notices; answers a count the worker logs and never stores.
        'ended_runs_tell_owners',
        // 0453: writes rating_reminders and the notices; answers a count the worker logs and never stores.
        'rating_reminders_sweep',
        // 0473: writes view_digest_items, view_digests and the notices; answers a count the worker logs and never stores.
        'view_digest_sweep',
        // 0477: marks each thread it reaches and writes the notices; answers a count the worker logs and never stores.
        'conversation_opened_sweep',
        // 0483: closes the نفاذ numbers nobody came back to, erases their seals and writes the notices; answers a count the
        // worker logs and never stores.
        'nafath_mfa_expire_sweep',
        // 0484: REGA's end date, as the check said it, written onto the advertisement (rega_ad_check_fits); and whether a
        // broker's FAL had lapsed when an advertisement was switched on (account_fal_lapsed), which refuses and writes nothing.
        'rega_ad_check_fits', 'account_fal_lapsed',
        // 0484: the badge's and the create's questions (account_fal_current, ad_licence_in_use) answer a boolean nothing
        // stores; the door records what REGA SAID and tells the person (rega_check_record); the two sweeps write their
        // reminders, the lapse and its hiding, and answer a count the worker logs and never stores.
        'account_fal_current', 'ad_licence_in_use', 'rega_check_record', 'fal_expiry_sweep', 'property_licence_remind_sweep',
        // 0559: whether REGA's holder is the caller answers a boolean nothing stores; the route records it through the door.
        'rega_holder_is_me',
        // 0560: the owner's lookup for REGA's request writes its own log rows (authority_requests) and answers the record,
        // which the report prints and nothing stores. The owner role only: no app, worker or analytics grant.
        'authority_lookup',
        // F (0431): the stuck-complaint alert writes its outbox rows, and the owner-alert sweep writes the notices and marks each
        // event done; each answers a count the worker logs and never stores.
        'complaints_undecided_alert', 'owner_alerts_sweep',
        // 0519: the stuck-report alert writes its outbox rows the same way and answers a count.
        'reports_undecided_alert',
        // 0524: and the stuck-verification alert.
        'verifications_undecided_alert',
        // 18b: delivering a push. The queue's own doors write the row's state; the worker
        // takes the ceiling itself (0229) and retires a dead device. `push_job` is not here:
        // since 0229 it writes nothing — it answers the words and the live devices, and the
        // guards it asks (push_allowed, account_is_live) are read by a reader, not a writer.
        'outbox_claim_kinds', 'outbox_ack', 'outbox_fail', 'push_token_bury', 'push_quota_take',
        'push_job',
        // 19a: U1 mints the key and records the signature; U2 records what the STORE reported.
        // Each writes its own row and answers an outcome, an id, or a key the API uses once.
        'upload_sign', 'upload_complete', 'upload_completing',
        // 19a: the sweep of signatures nobody finished — the worker deletes the object, then
        // forgets the row, and neither answer is stored anywhere (0231).
        'uploads_stale', 'upload_forget',
        // 19c: the picture write and the sweep of the picture it replaced (0235). Each writes
        // its own rows and answers an outcome the caller acts on once; nothing keeps them.
        'account_photo_set', 'account_photo_clear', 'uploads_detached',
        // 59d-1: letting go what nothing has held for a day (0296). It writes `detached_at` — WHEN
        // the upload was let go, a record a new rule must not move — and answers a count the
        // worker logs and keeps nowhere.
        'uploads_let_go',
        // H4i-3: the one release door the seventeen sites call after their rows change (0304). It
        // writes `detached_at` for what nothing holds and answers a count every caller discards.
        'uploads_release',
        // 19d: the portfolio writes. Each writes its own rows and answers an outcome and a
        // count the caller acts on once; nothing keeps either answer (0237).
        'portfolio_add', 'portfolio_remove',
        // GALLERY-EDIT: a project's pictures, on the same terms — its own rows, an outcome and a count the
        // caller acts on once (0368).
        'portfolio_photos_put',
        // REPORT-HOLD: holds what B5/B6 are about to release for each open report on the project — its own rows,
        // answering a count both callers discard (0370).
        'portfolio_report_hold',
        // 20: the listing's pictures. Writes its own rows and answers an outcome and a count
        // the caller acts on once; nothing keeps either answer (0239).
        'listing_photos_set',
        // 24: the property advertisement's pictures, on the same terms (0246).
        'property_photos_set',
        // 26: and the sponsored announcement's, the third of the family (0251).
        'ad_photos_set',
        // 28: a project's site and inspiration galleries, set together (0254). Writes its
        // own rows and answers an outcome and a count the caller acts on once.
        'request_photos_set',
        // H4i: the four galleries again, as ordered lists that may keep a migrated photograph —
        // their own rows, an outcome and a count the caller acts on once (0302).
        'listing_photos_put', 'property_photos_put', 'ad_photos_put', 'request_photos_put',
        // W-13c: the sponsored announcement's trades, on the same terms — its own rows and an outcome
        // the caller acts on once (0347).
        'ad_trades_set',
        // H5-1a: a quote's milestones, on the same terms — its own rows, an outcome and a count the
        // caller acts on once (0303).
        'quote_stages_set',
        // 0501: a quote's price lines, on the same terms — its own rows, an outcome and a count the caller acts on once.
        'quote_price_lines_set',
        // 0501: the terms check writes nothing and answers nothing: it raises under a name or returns, read once by core.
        'quote_terms_check',
        // 0512: the first send's lock writes nothing and answers nothing: it takes two row locks and returns.
        'quote_send_lock',
        // 0513: the three doors that edit a SENT offer — «حدد السعر», «تحديث التفاصيل», the one re-split of an agreed offer — write the offer's own
        // rows and its change row and answer the offer's id, which core reads once to read the steps back; nothing keeps the answer.
        'quote_price_set', 'quote_details_set', 'quote_amounts_resplit',
        // 0514: one move in an offer's schedule talk: it writes the talk's own row and the offer's dates and answers the row's ordinal, which core reads once to read
        // the rows back; nothing keeps the answer. (Declared once core calls it: the scan reads core's files, and an earlier run without the call said the opposite.)
        'application_schedule',
        // 22: withdrawal writes its own rows and answers an outcome the caller acts on once.
        'listing_withdraw',
        // 25: the property advertisement's withdrawal, on the same terms (0248).
        'property_withdraw',
        // 27: and the announcement's, the third of that family (0252).
        'ad_withdraw',
        // R22-W13-2: an ended announcement renewed, on the same terms — its own row and an outcome the caller acts on
        // once (0349).
        'ad_renew',
        // 29: and the project's, the fourth (0256).
        'request_withdraw',
        // 30: and a contractor's own quote (0040, reached for the first time in 0257). It
        // writes the row's standing and stamps `withdrawn_at`, and returns nothing a caller
        // keeps — `trg_applications_count` maintains the project's count and the contractor's
        // quote-response timing, so a new body must not recompute either.
        'application_withdraw',
        // 30: the undo of a decision, `application_requote`, was declared here while core called it (0257). Since 0510 it
        // moved nothing (a refused or withdrawn quote stays closed) and core no longer called it; 0525 dropped it.
        // 35: a round writes its own row AND the quote's summary (`negotiation`, and the
        // contractor's number) — the summary is a DERIVATION of the rounds, maintained by the
        // door, so a new body must not recompute it from the rows (0262). A visit writes the
        // quote's three visit columns and returns the status it was handed.
        'application_round', 'application_visit',
        // 35: the visit label lands INSIDE a notification body — «يقترح معاينة الموقع الأحد 25
        // مايو، 4:30 م» — and stays there. That is a message about a moment, not a cache of
        // `visit_at`: a later proposal sends a later notice with its own label, and rewording
        // the old notice would rewrite what somebody was told. So it must NOT be recomputed
        // from the column, which is this list's whole meaning (0262).
        'visit_moment_label',
        // 33: the decision. It writes the quote's standing; the trigger writes the rivals, the
        // request, the engagement, the parties and the plan; the door then writes the notices
        // and opens the thread — and returns the status it was handed, which nothing keeps
        // (0259). The rejected set and the told set are the same rows by construction, and
        // 0259's test reads each from a different place.
        'application_decide',
        // 33: and the thread it opens for the winner. `conversation_open` writes the
        // conversation row (or finds the pair's existing one) and returns its id; the door
        // discards the id, and the row's own trigger-maintained counters are the only thing
        // derived from it (0140, 0259).
        'conversation_open',
        // 29: finishing a project writes the request, the engagement and the contractor's
        // completed-job credit in one transaction, and returns nothing a caller keeps — the
        // outcome reaches core as a named refusal or as success (0256).
        'request_complete',
        // 36: the customer's open/close writes the status and the applicants' notices in one
        // transaction, and answers the status it set, which nothing keeps (0264).
        'request_set_open',
        // H4g-1c: the edit's door wrote the applicants' notices in the edit's own transaction and answered how many were told (0299).
        // 0511: no writer calls it any more — nobody edits a project, so an edit has nobody to tell — so it is not declared here.
        // H4h-2: the withdrawal's and the completion's doors write the notices in the caller's
        // transaction and answer how many were told — a count nothing keeps (0300).
        'request_withdraw_tells_applicants', 'request_complete_tells_contractor',
        // 0390 (item 14): the cancel writes the project, its hires and their notices in one transaction and answers
        // how many were told — a count nothing keeps.
        'request_cancel',
        // 0486: the resubmission wrote the project's state alone and answered the state it left, which D4 said to its caller.
        // 0511: no writer calls it any more — a refused project is replaced by a new one (request_replace), not moved back in
        // place — so it is not declared here; it stays in SQL, uncalled.
        // 0511: the replacement writes the new project, its trades and photographs, the old project's offers and deletion in one
        // transaction and answers (outcome, new id), which core acts on once and nothing keeps.
        'request_replace',
        // H5-1b-1: a new quote's door writes the customer's notice in the save's transaction and
        // answers how many were told — a count nothing keeps (0307).
        'quote_filed_tells_customer',
        // NOTIFY-ALL B1: the re-file's door, `quote_refiled_tells_customer` (0376), was declared here while core called it; since
        // 0515 a quote is sent once and core no longer called it. B9: the re-offer's door, `quote_reoffered_tells_customer` (0489),
        // was declared here while core called it; since 0510 a withdrawn quote is never filed again and core no longer called it.
        // Both were dropped by `…the_two_notice_writers_nothing_calls_are_dropped`.
        // NOTIFY-ALL C2/C3: a takedown's and a restore's notice to the owner, written in the moderator's transaction;
        // it returns nothing (0377).
        'report_tells_owner',
        // Item 4 N4: a closed report's notice to its reporter, written in the moderator's transaction; it returns
        // nothing (0387).
        'report_tells_reporter',
        // NOTIFY-ALL D3: a review's takedown or return, told to the account it is about, written in the moderator's
        // transaction; it returns nothing (0400).
        'review_tells_subject',
        // NOTIFY-ALL D2: a restore's notice to its reporter, the same; it returns nothing (0400).
        'report_restore_tells_reporter',
        // W-8i: A3's welcome writes the new account's first inbox row in A3's transaction and answers 0 or 1 —
        // a count nothing keeps (0343).
        'account_welcome',
        // W-8i: C9's notice writes the contractor's inbox row and answers 0 or 1, which the route does not pass on —
        // a count nothing keeps (0344).
        'contractor_contacted',
        // W-8i: the invitation writes the pair's row and the contractor's inbox row, and answers whether this call
        // invited — which the route passes on and nothing keeps (0345).
        'request_invite',
        // 23: the decision writes the listing and the seller's notice in one transaction, and
        // answers `decided` or `unknown` — nothing keeps either (0243).
        'listing_review',
        // 25: the property decision writes the advertisement and the owner's notice in one
        // transaction, and answers `decided` or `unknown` — nothing keeps either (0249).
        'property_review',
        // 27: the announcement's decision writes the row and the publisher's notice in one
        // transaction, and answers `decided` or `unknown` — nothing keeps either (0253).
        'ad_review',
        // 36: the project decision writes the status, the customer's notice and the announcement
        // rows in one transaction, and answers how many were announced — a count nothing keeps
        // (0264). `content_view` writes its own dedup row and answers whether it counted (0224).
        'request_review', 'content_view',
        // (The payment plan's six doors only core called — plan_stage_move, plan_close, plan_close_ask, plan_close_withdraw,
        // plan_close_answer, plan_stage_photos_set — left this list with core/src/plan.ts: pwD4, the owner, 27 Nov 2026, «the
        // payemnt plan remove it». No writer calls them now, and the half below refuses a declared name nobody calls. The
        // doors themselves go in D5; the three the plan's loader still calls stay above until then.)
        // 39: a review is written with its scores and the subject's notice in one transaction
        // and answers its id; the reply writes the text, its moment and the rater's notice and
        // answers the moment. The aggregate that follows is the trigger's (0271).
        'review_write', 'review_reply',
        // 40: a message is written with the thread's counters (the fanout trigger's) and the
        // push event queued, answering its id and moment; the worker's job reads and answers
        // devices, kept nowhere (0273).
        'message_send', 'push_message_job',
        // CHAT-PHOTOS (0364): the photograph's door and the one writer both doors call, answering the message's id
        // and moment as message_send did; the row and the outbox event are written, nothing derived is kept.
        'message_send_photo', 'message_post',
        // 40: marking read writes the reader's own stamp and recounts their counter (a
        // derivation of the messages, the recount's), answering nothing (0273).
        'conversation_mark_read',
        // 41: the inbox's four doors (0160), first called from core. Read-one and delete
        // write the caller's own row and answer nothing; read-all answers how many rows it
        // flipped; the badge counts to twenty-one and answers a number kept nowhere.
        'notification_mark_read', 'notification_delete', 'notifications_mark_all_read',
        'notifications_unread_count',
        // 43: the register's complainant doors (0130, named in 0275), first called from core.
        // Filing writes the row, its counter and its first stage and answers the number and
        // two dates; respond, appeal and withdraw write a stage and answer true; track and
        // its two readers answer the pair's own case, computed from the rows and kept nowhere.
        'complaint_register', 'complaint_respond', 'complaint_appeal', 'complaint_withdraw',
        'complaint_track', 'complaint_track_timeline', 'complaint_track_evidence',
        // TAP GAP (0375): a party's case from its notice — its number, the caller's role, the status and the dates,
        // read from the rows and kept nowhere.
        'complaint_case_for_me',
        // G2 (0382): a project's customer's stars as a customer — an average and a count computed from the reviews
        // on every call and kept nowhere (0272: a customer's reviews feed no stored rating).
        'request_poster_rating',
        // G2's list (0391): those reviews, a page at a time — rows read from the reviews on every call and kept nowhere.
        'request_poster_reviews',
        // S-C1 (0427): a person's public header and counters, and the ratings they received — read on every call, kept nowhere.
        'public_profile', 'public_ratings',
        // S-C2 (0429): the ids of a person's live items, a page at a time — read from the boards' views on every call, kept nowhere.
        'public_items',
        // TAKEDOWN-RO (0384): the four owner lists ask it per hidden row and hand the boolean to the response; the
        // files that call it also write rows, but nothing writes its answer — the record is the report, or (0532, a project) a moderator's cancel: the mark.
        'my_content_taken_down',
        // 0532 (MOD-CANCEL): who may replace a project, as ONE answer read from the project and its offers on every call; kept nowhere.
        'request_replace_refusal',
        // 0533 (MOD-CANCEL): the moderator's cancel writes the project, its offers, the hire, the visits and the notices in the door's transaction, and answers (cancelled, visits_ended, hire_ended), which the door reads
        // once for its notice to the customer and nothing keeps. Its stamps are ONE now(), which the project CHECK holds equal, so a new body must not recompute one from another.
        'project_cancel_by_moderator',
        // pwR5-Q3a: whether a queue item still holds the state a moderator saw — read FROM the item's own row (and locked FOR UPDATE, the lock its door takes next) on every call; it writes nothing and keeps nothing.
        'moderation_state_holds',
        // 44: a file's two moments (0277). Attach mints the row and answers its key; completing
        // answers what was signed; complete stamps the row and writes the stage, answering a
        // word; the sweep's two answer rows and a count, and delete only what never completed.
        'complaint_attach', 'complaint_evidence_completing', 'complaint_evidence_complete',
        'complaint_evidence_stale', 'complaint_evidence_forget',
        // SI-a (0353): the pair's dead files and their objects, releasing one (a count), and what is left (a
        // count), answered to Q6a and to the tracked case and kept nowhere.
        'complaint_evidence_dead', 'complaint_evidence_release', 'complaint_evidence_slots_left']],
      ['decides WHETHER a case still takes evidence — asked by both halves of the attach (0278) — and its answer is a stage\'s audience, not a value stored',
       ['complaint_takes_evidence']],
      // 45: the moderator's door (0130, named in 0279), first called from core — the decision writes
      // the status, the clock, the stage and in conflict the admission, answering nothing; the
      // stuck list answers which open cases no eligible moderator can decide, computed, kept nowhere.
      ['the register\'s decision, whether a case is one nobody can decide (0279, 0282), and whether another moderator decides it for this one (0529)',
       ['complaint_decide', 'complaint_stuck', 'complaint_routed_away']],
      // 46a: the contractor's ask through a door (0283). Submit writes the document row and
      // upserts the request — the trigger decides the rest — and answers what it decided;
      // withdraw deletes a pending ask and answers a word.
      ['the contractor\'s ask to be verified, and its withdrawal (0283)',
       ['verification_submit', 'verification_withdraw']],
      // 46b: the verdict (0110, named in 0284) writes the status, the badge and who decided,
      // answering nothing; the look answers a key and writes the register's row of it.
      ['the moderator\'s verdict and their recorded look at a document (0284), and the removal of a badge already given (0531): the request, the record and the notice are written, nothing is answered',
       ['verification_decide', 'verification_document_open', 'verification_remove']],
      // 47: a report's verdict takes the content down in the same statement and signs the
      // report; the restore puts it back and dismisses. Both answer nothing (0120, named 0288).
      ['a report\'s verdict with its takedown, and the restore (0288)',
       ['report_resolve', 'report_restore']],
      // 48: a device's token is registered (upsert, newest twenty kept) and forgotten — the
      // rows are the token itself, answering nothing (0160), first called from core.
      ['a device\'s push token, registered and forgotten (0160)',
       ['push_token_register', 'push_token_forget']],
      // 50: نفاذ (0293). The claim consumes the single-use state and answers the row's own
      // fields; the settlement writes the outcome and queues the binding; the binding writes
      // the final outcome and the notices through `nafath_assert`, which writes the identity
      // row and the badge. Each writes what it was TOLD — nothing a new body could recompute.
      ['نفاذ\'s handshake: claimed, settled, bound (0293), and the identity written by nafath_assert (0170)',
       ['nafath_transaction_claim', 'nafath_transaction_settle', 'nafath_bind', 'nafath_assert']],
      // 0483: نفاذ in the app. The precheck reads the caller's own badge and binding and answers a word nothing stores; the
      // close writes the outcome Elm SAID onto the caller's own attempt, erases its seal and queues the same binding — a
      // record of a moment, nothing a new body could recompute.
      ['نفاذ in the app: the number flow\'s precheck and close (0483)',
       ['nafath_mfa_precheck', 'nafath_mfa_close']],
      // S-A (0396): the property deal. The contact is written down once; a proposal, an answer and a withdrawal write the state
      // the people SAID, with the notice that tells the other side — a record of a moment, called from core (chat.ts, deals.ts)
      // inside the write itself. No row holds a result of another function that a new body could recompute differently.
      ['the property deal: a contact noted, a proposal made, answered and withdrawn (0396), first called from core',
       ['advert_contact_note', 'property_deal_propose', 'property_deal_answer', 'property_deal_withdraw']],
      // S-B (0402): the property rating. A rating is a moment (the person's stars and words, the day), and the counters move by
      // the delta of the row that changed: no row holds a result of another function that a new body could recompute differently.
      ['the property rating: written, answered once, asked about (0402), first called from core; and the counter writer the trigger calls',
       ['property_review_write', 'property_review_reply', 'property_review_can_write', 'account_rating_add']],
      // S-G1 (0413) made them, S-G2 calls them from core (deals.ts, property-reviews.ts, deal-tasks.ts): the goods deal and rating, the
      // same moments for a listing — a proposal, an answer, a withdrawal, a rating, a reply, the button's question.
      ['the goods deal and rating: proposed, answered, withdrawn, written, answered once, asked about (0413), first called from core (S-G2)',
       ['listing_deal_propose', 'listing_deal_answer', 'listing_deal_withdraw', 'listing_review_write', 'listing_review_reply', 'listing_review_can_write']],
      // 0558 (goods PT1d): once by each buyer, once per rental. The rule's answer is stored on the rating (per_deal) as what it said
      // when the rating was written: a record of that moment, never recomputed (the good may change mode later). The open deal and the
      // banner's question decide WHETHER a rating or a reminder is written, or a banner row shown, and are kept nowhere.
      ['the goods rating once by each buyer (0558): the rule a rating records, the deal still open to a rating, the banner\'s question (core deal-tasks.ts)',
       ['listing_rated_per_deal', 'listing_review_open', 'listing_review_asks']],
      // 0481 made them, milestones batch 2 calls them from core (milestones.ts): a project's milestones agreed in its chat. A proposal,
      // a change, a done or removal ask, the close asked, an answer and a withdrawal each write what the two people SAID, with the card
      // and the notice that tell the other side, inside the write itself: no row holds a result of another function that a new body
      // could recompute differently.
      ['a project\'s milestones: proposed, changed, asked done or removed, the close asked, answered, withdrawn (0481), first called from core',
       ['milestone_propose', 'milestone_change', 'milestone_ask', 'project_close_ask', 'project_ask_answer', 'project_ask_withdraw']],
      ['a JS helper in the exporter shares the name; the SQL digest is reached, and pinned, through '
       + 'complaint_digest', ['digest']],
      // `pg_trgm`'s own function, read by D3's duplicate check (0028 batch). It computes and
      // returns a score that is compared once and never stored — there is no row for a new
      // body to recompute differently, which is the property this list is about.
      ['pg_trgm\'s similarity, compared once in the duplicate check and never written anywhere',
       ['similarity']],
    ];
    const DECLARED_WRITTEN = new Set([...CACHES.keys(), ...NOT_CACHES.flatMap(([, names]) => names)]);
    assert.equal(DECLARED_WRITTEN.size, CACHES.size + NOT_CACHES.reduce((n, [, names]) => n + names.length, 0),
      'a function is declared twice');

    const userNames = (await rows(`SELECT DISTINCT proname AS n FROM pg_proc
      WHERE pronamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)`)).map((r) => r.n);
    const calls = (code, n) => new RegExp(`(^|[^A-Za-z0-9_$.])"?${n.replace(/\W/g, '\\$&')}"?\\s*\\(`, 'i').test(code);
    const calledByWriters = new Map();
    const note = (n, by) => calledByWriters.set(n, [...(calledByWriters.get(n) ?? []), by]);
    const WRITE = /\bNEW\s*\.\s*"?\w+"?\s*:=|\bINTO\s+NEW\s*\.|\bUPDATE\b[\s\S]*?\bSET\b|\bINSERT\s+INTO\b|\bMERGE\s+INTO\b/i;
    const bodies = new Map((await rows(`SELECT p.proname AS f, p.prosrc AS src FROM pg_proc p
      WHERE p.pronamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
        AND p.prolang IN (SELECT oid FROM pg_language WHERE lanname IN ('sql', 'plpgsql'))`))
      .map((w) => [w.f, sqlTokens(w.src).code]));
    // A body that hands a result to a writer is a writer too — `PERFORM
    // zz_store(t, zz_g(t))` writes as surely as an INSERT — so the set is closed to a
    // fixpoint over calls (`mokawlon-84`, whose relay mutant passed every earlier form).
    const writerBodies = new Set([...bodies].filter(([, code]) => WRITE.test(code)).map(([f]) => f));
    for (let grew = true; grew;) {
      grew = false;
      for (const [f, code] of bodies) {
        if (!writerBodies.has(f) && [...writerBodies].some((w) => calls(code, w))) { writerBodies.add(f); grew = true; }
      }
    }
    for (const f of writerBodies) {
      for (const n of userNames) if (n !== f && calls(bodies.get(f), n)) note(n, f);
    }
    const outside = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        if (['node_modules', 'out', 'test'].includes(name)) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(sql|mjs|ts)$/.test(name)) outside.push(p);
      }
    };
    // Every source that sends SQL: the seed, the loaders, and the API and its queries —
    // the plan's next writers (auth, the remaining endpoints) land in these two, and
    // a write there declares itself the day it arrives (`mokawlon-3e`).
    walk(join(REPO, 'backend/db/seeds'));
    walk(join(REPO, 'backend/etl/src'));
    walk(join(REPO, 'backend/core/src'));
    walk(join(REPO, 'backend/api/src'));
    // And the migrations' own top level: a backfill such as `UPDATE t SET x_folded =
    // ar_fold(x)` stores a result as surely as a seed. Only the statements that
    // write, because every migration names the functions it creates, in every
    // spelling a writing statement has — an alias, ONLY, a CTE, MERGE (`mokawlon-84`).
    // A function body is dollar-quoted and read above, from the catalogue; a DO
    // block is dollar-quoted too and is in NO catalogue, so it is read here as a
    // writer body — the usual form of a conditional backfill (`mokawlon-3e`,
    // `mokawlon-84`, each of whom planted one and watched it pass).
    const MIGRATIONS = join(REPO, 'backend/db/migrations');
    const TOP_WRITE = /^\s*(WITH\b[\s\S]*)?(INSERT\s+INTO|UPDATE\s+(ONLY\s+)?\S+(\s+(AS\s+)?\w+)?\s+SET|MERGE\s+INTO)/i;
    for (const name of readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql'))) {
      const { code, doBodies } = sqlTokens(readFileSync(join(MIGRATIONS, name), 'utf8'));
      for (const stmt of code.split(';')) {
        if (!TOP_WRITE.test(stmt)) continue;
        for (const n of userNames) if (calls(stmt, n)) note(n, `backend/db/migrations/${name}`);
      }
      for (const body of doBodies) {
        const doCode = sqlTokens(body).code;
        if (!WRITE.test(doCode)) continue;
        for (const n of userNames) if (calls(doCode, n)) note(n, `backend/db/migrations/${name} (a DO block)`);
      }
    }
    for (const f of outside) {
      const code = readFileSync(f, 'utf8').split('\n').map((l) => (/^\s*(--|\/\/|\*|\/\*)/.test(l) ? '' : l)).join('\n');
      for (const n of userNames) if (calls(code, n)) note(n, relative(REPO, f));
    }
    // CONTROLS: a cache written through a variable-free call, a result carried
    // through a variable, and a cache written by a file outside the database.
    assert.ok(calledByWriters.get('account_is_suspended')?.includes('trg_set_owner_visible'),
      'the scan did not find trg_set_owner_visible storing account_is_suspended');
    assert.ok(calledByWriters.get('complaint_processing')?.includes('complaint_decide'),
      'the scan did not follow complaint_processing through a variable into complaint_decide');
    assert.ok(calledByWriters.get('ar_fold')?.includes('backend/db/seeds/0010_reference.sql'),
      'the scan did not read the reference seed as a writer');
    const undeclared = [...calledByWriters.keys()].filter((n) => !DECLARED_WRITTEN.has(n)).sort()
      .map((n) => `${n}, called by ${[...new Set(calledByWriters.get(n))].sort().join(', ')}`);
    assert.deepEqual(undeclared, [],
      'these functions are called by a body or a file that writes rows, and are declared neither in CACHES '
      + '(pinned) nor in NOT_CACHES (with the reason a new body must not recompute what they wrote)');
    assert.deepEqual([...DECLARED_WRITTEN].filter((n) => !calledByWriters.has(n)).sort(), [],
      'these are declared, and no writer calls them any more');

    const DERIVE = `
      WITH RECURSIVE keeper(kind, refclassid, refobjid) AS (
        SELECT 'written', 'pg_proc'::regclass, p.oid
          FROM pg_proc p
         WHERE p.proname = ANY ($1::text[])
           AND p.pronamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)
        UNION
        SELECT 'column', d.refclassid, d.refobjid
          FROM pg_depend d
          JOIN pg_attrdef ad ON d.classid = 'pg_attrdef'::regclass AND d.objid = ad.oid
          JOIN pg_attribute a ON a.attrelid = ad.adrelid AND a.attnum = ad.adnum AND a.attgenerated = 's'
        UNION
        SELECT 'index', d.refclassid, d.refobjid
          FROM pg_depend d
          JOIN pg_class i ON d.classid = 'pg_class'::regclass AND d.objid = i.oid AND i.relkind IN ('i', 'I')
        UNION
        SELECT 'check', d.refclassid, d.refobjid
          FROM pg_depend d
          JOIN pg_constraint con ON d.classid = 'pg_constraint'::regclass AND d.objid = con.oid AND con.contype = 'c'),
      direct(kind, fn) AS (
        SELECT kind, refobjid FROM keeper WHERE refclassid = 'pg_proc'::regclass
        UNION
        SELECT k.kind, o.oprcode::oid FROM keeper k
          JOIN pg_operator o ON k.refclassid = 'pg_operator'::regclass AND o.oid = k.refobjid),
      -- Built-ins in pg_catalog are out of scope: they change with the server, not
      -- with a migration.
      userfn AS (SELECT oid, proname FROM pg_proc
                  WHERE pronamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)),
      reach(fn) AS (
        SELECT d.fn FROM direct d JOIN userfn u ON u.oid = d.fn
        UNION
        SELECT u.oid FROM reach r JOIN pg_proc p ON p.oid = r.fn
          JOIN userfn u ON u.oid <> p.oid
           AND (p.prosrc || coalesce(pg_get_function_sqlbody(p.oid), ''))
               ~* ('(^|[^[:alnum:]_$])"?' || regexp_replace(u.proname, '([^[:alnum:]_])', '\\\\\\1', 'g') || '"?\\s*\\('))`;
    const reached = (await rows(`${DERIVE}
      SELECT p.oid::regprocedure::text AS sig, p.prorettype::regtype::text AS returns,
             md5(p.prosrc || coalesce(pg_get_function_sqlbody(p.oid), '')) AS body,
             p.provolatile AS vol, l.lanname AS lang, p.proisstrict AS strict, p.prosecdef AS definer,
             coalesce(array_to_string(p.proconfig, ','), '') AS settings
        FROM reach r JOIN pg_proc p ON p.oid = r.fn JOIN pg_language l ON l.oid = p.prolang
       ORDER BY 1`, [[...CACHES.keys()]])).map((r) => [r.sig, r.returns, r.body, r.vol, r.lang, r.strict, r.definer, r.settings]);

    // CONTROLS, beside the result: each kind of keeper found a function it alone
    // accounts for or shares, and the body scan found a callee no keeper names — so
    // no branch of the derivation is matching nothing. The operator branch has no
    // member in this schema; the mutant that planted one is its evidence.
    const byKind = Object.fromEntries((await rows(`${DERIVE}
      SELECT kind, array_agg(DISTINCT p.oid::regprocedure::text ORDER BY p.oid::regprocedure::text) AS fns
        FROM direct d JOIN userfn u ON u.oid = d.fn JOIN pg_proc p ON p.oid = d.fn
       GROUP BY kind`, [[...CACHES.keys()]])).map((r) => [r.kind, r.fns]));
    assert.ok(byKind.written?.some((s) => s.startsWith('account_is_suspended(')), 'the written caches yielded no account_is_suspended');
    assert.ok(byKind.column?.includes('spec_count(jsonb)'), 'the generated columns yielded no spec_count');
    assert.ok(byKind.index?.includes('ar_fold(text)'), 'the indexes yielded no ar_fold');
    assert.ok(byKind.check?.includes('jsonb_key_count(jsonb)'), 'the CHECK constraints yielded no jsonb_key_count');
    const named = new Set(Object.values(byKind).flat());
    assert.ok(reached.some((r) => r[0] === 'ar_digits(text)') && !named.has('ar_digits(text)'),
      'the body scan found no callee that only a body names');

    assert.deepEqual(reached, DECLARED,
      'a function whose result the database keeps changed, appeared or went away. Replacing it '
      + 'recomputes NOTHING that was kept — in the same migration, SET EXPRESSION each generated '
      + 'column over it, REINDEX each index, and drop and re-add each CHECK; then update DECLARED.');
  });

  test('a BEFORE trigger never reads a stored generated column out of NEW', async () => {
    // A STORED generated column is computed after the BEFORE triggers run, so inside
    // one it is NULL in NEW (measured on 0204). The publish triggers decide whether
    // the owner edited an advertisement by comparing `to_jsonb(NEW) - '…'` with
    // `to_jsonb(OLD) - '…'`, so a generated column left off that list reads as
    // changed on every UPDATE of a row that has a value in it — the moderator's
    // approval included, which resets the advertisement to pending. It can never be
    // approved.
    //
    // 0204's own tests caught two of its four names. Their fixtures gave `rooms` and
    // `bathrooms` values, and a column NULL on both sides compares equal: take
    // `floors` off the list and every suite stayed green while a villa, which
    // requires floors, could not be approved. (`mokawlon-84`, who took each name off
    // in turn.) So the rule is read here, for every table, in each form a body can
    // name a column: a subtraction list, `NEW.column`, a quoted key, and a trigger
    // argument — `trg_set_owner_visible` reads its column as `->> TG_ARGV[0]`. What
    // it cannot see is a name built at run time or held in a variable.
    //
    // And a row used WHOLE, which names no column at all: every use of NEW or OLD
    // that is not one of the safe forms `rowUses` lists is reported, unless it is
    // declared below with its reason, and so is a list without its pair.
    // (`mokawlon-2f`, twice.)
    const WHOLE_ROW_DECLARED = new Map([
      ['complaints complaints_immutable_intake',
       'serialises NEW and OLD once each and reads from them only the keys its frozen list names, and none '
       + 'of those is generated — which the quoted-key check holds, since a generated name in that list is quoted'],
    ]);
    const declaredInUse = new Set();
    const triggers = await rows(`
      SELECT t.tgrelid::regclass::text AS tbl, t.tgname AS trg,
             ${stripComments('p.prosrc')} AS src, encode(t.tgargs, 'escape') AS args,
             array(SELECT a.attname::text FROM pg_attribute a
                    WHERE a.attrelid = t.tgrelid AND a.attgenerated = 's' AND NOT a.attisdropped
                    ORDER BY 1) AS generated
        FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
       WHERE NOT t.tgisinternal AND (t.tgtype & 2) <> 0
         AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = t.tgrelid AND a.attgenerated = 's')
       ORDER BY 1, 2`);
    const LIST = /to_jsonb\s*\(\s*(NEW|OLD)\s*\)((?:\s*-\s*'[^']*')+)/gi;
    const problems = [];
    let lists = 0;
    for (const t of triggers) {
      for (const m of t.src.matchAll(LIST)) {
        lists++;
        const left = new Set([...m[2].matchAll(/'([^']*)'/g)].map((k) => k[1]));
        const kept = t.generated.filter((g) => !left.has(g));
        if (kept.length) {
          problems.push(`${t.tbl} ${t.trg}: to_jsonb(${m[1].toUpperCase()}) still compares ${kept.join(', ')}`);
        }
      }
      const elsewhere = t.src.replace(LIST, '');
      for (const g of t.generated) {
        if (new RegExp(`\\bNEW\\s*\\.\\s*"?${g}"?(?![a-z0-9_])`, 'i').test(t.src)) {
          problems.push(`${t.tbl} ${t.trg}: reads NEW.${g}`);
        }
        if (elsewhere.includes(`'${g}'`)) problems.push(`${t.tbl} ${t.trg}: names '${g}' as a key`);
        if (t.args.split('\\000').includes(g)) problems.push(`${t.tbl} ${t.trg}: is given '${g}' as an argument`);
      }
      const { whole, unpaired } = rowUses(t.src);
      const key = `${t.tbl} ${t.trg}`;
      for (const u of unpaired) problems.push(`${key}: ${u}`);
      if (whole.length && WHOLE_ROW_DECLARED.has(key)) declaredInUse.add(key);
      else for (const w of whole) problems.push(`${key}: uses a row whole, in «${w}»`);
    }
    // The declaration only shrinks: an entry whose body no longer uses a row whole
    // excuses nothing, and would excuse the next use without anyone reading it.
    assert.deepEqual([...WHOLE_ROW_DECLARED.keys()].filter((k) => !declaredInUse.has(k)), [],
      'these are declared to use a row whole and no longer do');
    // CONTROLS: the lists were found — three publish triggers, both sides each — and
    // the trigger this was written for is among what was read, with `floors` in view.
    assert.ok(lists >= 6, `only ${lists} subtraction lists read; the form has changed, and a check that reads nothing passes`);
    assert.ok(triggers.some((t) => t.trg === 'properties_publish' && t.generated.includes('floors')),
      'properties_publish was not among the triggers read');
    assert.deepEqual(problems, [],
      'a BEFORE trigger sees a stored generated column as NULL in NEW, so these read a value that is not '
      + `there:\n  ${problems.join('\n  ')}\n  Leave the column out of the comparison on BOTH sides, as `
      + 'trg_properties_publish does, or read it in an AFTER trigger.');
  });

  test('every definer function the APP OR THE WORKER can call authorises its caller', async () => {
    // A SECURITY DEFINER function runs as the owner. If the app role may
    // execute it and it checks nothing, it IS the hole the column grants were
    // put there to close.
    // A function is guarded if it asks one of the named guards, or if it
    // derives the caller itself and refuses somebody — the moderator
    // enrolment family does the second, keying on `app_account_id()` and a
    // `moderators` lookup that fails closed on a NULL context.
    const CHECKS = /app_is_moderator|app_is_etl|app_is_system|plan_role_of|complaint_open/;
    // Either it refuses an unauthorised caller, or it derives the caller and
    // scopes its statements by them — `WHERE … = app_account_id()` matches no
    // rows when there is no caller, so it fails closed.
    //
    // The second half is the part that needs care, because "mentions the
    // caller" cannot tell a scope from a DEFAULT. `notifications_unread_count`
    // took an account parameter defaulting to `app_account_id()`, which read as
    // derived and was an oracle over any account id — and it landed in exactly
    // the gap the first version of this predicate opened. So a function that
    // derives the caller must also not TAKE one: the safe siblings all take the
    // id of an object, never of an account.
    // Only names that would mean THE CALLER. A counterparty is a legitimate
    // parameter — `conversation_open(p_other)` opens a thread *with* somebody —
    // and so is the subject of a moderator's decision.
    const ACCOUNT_SHAPED = /^(p_)?(account|user|self|me|caller)(_id)?$/;
    const DERIVES = (r) => /app_account_id\(\)/.test(r.src)
      && !(r.args ?? []).some((n) => ACCOUNT_SHAPED.test(n));
    // FIVE ENTRIES WERE DEAD WHEN THE STALENESS CHECK BELOW WAS ADDED, for
    // three different reasons, and not one of them was visible by reading the
    // list — every reason on it was still a true sentence about its function:
    //
    //   complaint_digest, complaint_processing  are not SECURITY DEFINER at
    //     all, so they never enter this sweep. «A pure hash of its arguments»
    //     is correct and describes something the sweep was never looking at.
    //   app_is_moderator, content_view          are already cleared by DERIVES,
    //     because they read `app_account_id()` and take no account-shaped
    //     argument. The exemption was a second answer to a question already
    //     answered.
    //   retire_expired_ads and its two siblings gained `app_is_system()`, so
    //     CHECKS clears them now. «Touches only rows whose own expiry has
    //     passed» stayed true and stopped being the reason.
    //
    // That last one is the hardest kind of stale entry to notice: a reason that
    // is true and no longer load-bearing, which re-reading cannot detect.
    const OPEN_BY_DESIGN = {
      // 0484: the FAL badge's two questions. A public read, not a door: one boolean about an account id, false for an id
      // that is nobody; the board shows the badge it answers to everybody.
      account_fal_current: 'a badge, not a door: whether an account\'s FAL is current (verified, not lapsed, ending after today), one boolean, false for an id that is nobody; the board shows it to everyone as «مرخّص من فال»',
      // 0498: the Nafath switch. A public read, not a door: GET /api/v1/config/nafath serves it to everybody, unsigned.
      nafath_required: 'a switch, not a door: whether the platform asks for Nafath before a publish or a contact, one boolean, the same for everyone; GET /api/v1/config/nafath serves it unsigned',
      account_fal_lapsed: 'a guard\'s read, not a door: whether an account\'s FAL has lapsed, one boolean, false for an id that is nobody; the switch-on trigger and the approval ask it of the advertisement\'s owner',
      // REMOVED IN BATCH 31, and the removal is the point rather than tidying: `complaint_open`
      // and `conversation_recount` were exempted here because they were REACHABLE and
      // unguarded. Both were reachable only by `mokawlon_worker`, and only because of the
      // blanket default 0258 drained — the event trigger had already taken them from the app.
      // Now nothing can call either directly; both are still called from inside other
      // definers, which needs no grant. An entry here may never claim unreachability (see
      // below), so an entry that BECOMES unreachable has to leave rather than gain a sentence.
      complaint_register: 'anyone may file a complaint — that is the whole point of the register',
      // Nothing here may claim to be unreachable — a function whose EXECUTE is
      // actually revoked never reaches this filter, so an entry saying so is
      // the shape that hid `complaint_stage`: an unguarded definer INSERT into
      // an append-only register, exempted by a comment that was not true.
      otp_issue: 'requesting a code is the anonymous act; the cooldown and the daily cap are enforced inside it rather than by the caller',
      otp_verify: 'the credential IS the hash it takes, and it returns an outcome rather than the stored hash — there is nothing to read back',
      otp_verify_firebase: 'the sign-in before identity, as otp_verify: the API has checked the Firebase ID token whose hash it passes, the token signs in once and within A1\'s daily cap, and it answers an outcome — the proof and the hashes never leave the database',
      request_poster_rating: 'the owner shows a project customer\'s rating to everyone (G2, 6 Nov): it answers an average and a count for the project it is given — the same for a project that does not exist as for an unrated customer — and never who the customer is',
      request_poster_reviews: 'the owner shows a project customer\'s reviews to everyone, a rate and a comment each (G2, 9 Nov): it lists the live reviews they received as a customer for the project it is given — none for a project that does not exist, as for an unrated customer — at most 51 a call, and never the reviewer nor the customer',
      public_profile: 'the owner shows every person\'s profile without contacts to everyone, reached through a thing (10 Nov item 14; 12 Nov: «the same rating ... so other users can see it»): it resolves the person from a thing its own public page serves (profile_subject), answers nothing for a miss or a deleted or suspended account, and never an id or a contact; the thread door is the caller\'s own threads only',
      public_ratings: 'the same doors as public_profile: the live ratings a person received, the rater only as a name and a picture while their account stands, never a rater\'s or a deal\'s id; empty for a miss',
      otp_bind_account: 'scoped by its own WHERE to a code that has already verified; with no such row it updates nothing',
      rate_limit_take: 'a counter charged against a key the caller names; it returns a boolean, and the ceilings are its parameters rather than the table',
      signup_ticket_issue: 'issues a ticket only to the caller holding the proof a fresh, unspent verification of that number minted, and returns only its expiry',
      session_rotate: 'the credential IS the hash it takes — the refresh token only its holder has, unreadable to both roles — and it answers an outcome, never a stored hash',
      account_register: 'a single-use signup ticket IS the credential, spent in the same statement that makes the account for the number it proved',
      otp_account: 'the credential IS the proof it takes — minted by otp_verify for that number, live and unspent — and it answers one account id for that one number; without the code there is no proof, so it cannot tell whether a number is registered (0219)',
      property_advertiser_name: 'a public read, not a door: it returns the advertiser name REGA requires beside an advert, only for a row properties_live shows, and NULL for anything else — the page it serves prints the same name to everyone (0215)',
      ad_publisher_name: 'a public read, not a door: the display name the strip\'s card and the advert\'s page print beside a LIVE sponsored advert (sponsored_ads_live: approved, switched on, in its run, its owner neither deleted nor suspended), NULL for anything else and for an account id; it takes the ADVERT and returns one text, never an id, a phone or a picture (0518; the owner, 25 Nov 2026, item 37)',
      property_firestore_id: 'a public read, not a door: a live advert\'s Firestore auto-id, which is already its public URL, and NULL for anything not live; for the writes that stay on Firestore until the write flip (0215)',
      property_map_pins: 'a public read, not a door: G3, the map\'s pins — exactly the adverts an anonymous reader sees through properties_live, a pin\'s fields only, each filter a bound value; it runs as the owner so the planner reads the statistics row security withholds (0480)',
      contractor_is_visible: 'a policy predicate rather than a door: accounts_read calls it as the app AND analytics (as the worker too until batch 31 revoked it, the worker reading no table the policy guards), so it cannot authorise a caller. It answers whether an id is a contractor the public directory shows — which the directory itself publishes — and false for anything else',
      account_is_live: 'a board predicate rather than a door: every `*_board` policy calls it, as the app AND analytics, so it cannot authorise a caller (the worker held it until batch 31 and reads none of those tables, which is why revoking it broke nothing) — a policy whose own predicate is unexecutable fails with "permission denied" instead of with zero rows. It answers one boolean about an account id and returns false for one that is nobody, so it separates neither a suspended account from a deleted one nor either from an id that never existed',
      nafath_transaction_claim: 'the credential IS the state it takes — 32 random bytes minted by the start, single use, held by the browser that began the handshake — and it answers no row for a state nobody minted; T2 is anonymous by design, so there is no actor to authorise (0293)',
      nafath_transaction_settle: 'the same state, for the second half of the same handshake: it writes only the outcome the API learned onto a row that was claimed and not yet settled, and refuses by name for any other; the identity it carries is sealed to the account the start recorded, never to the caller (0293)',
      slug_resolve: 'takes an address and returns where it went. Resolving a published address is what an anonymous visitor following a year-old link does, so there is no caller to authorise — and it cannot enumerate, which is the property that matters: the table is unreadable to every role precisely because `old_slug` for a worker IS the account phone',
      slug_resolve_worker: 'slug_resolve for the one entity whose old address is a phone (0582, legal issue 31e): an anonymous visitor following a contractor\'s year-old link has no session to authorise, so the bound is the caller\'s address instead — charged through rate_limit_take before the lookup, 30 an hour and 100 a day, and refused past it before anything is read',
    };
    const reachable = await rows(`
      SELECT p.proname AS f, p.prosrc AS src, p.proargnames AS args FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.prosecdef AND p.prokind = 'f'
         AND p.prorettype <> 'trigger'::regtype
         AND (has_function_privilege('mokawlon_app', p.oid, 'EXECUTE')
              OR has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE'))
       ORDER BY 1`);
    const wouldReport = reachable.filter((r) => !CHECKS.test(r.src) && !DERIVES(r));
    const unguarded = wouldReport.filter((r) => !(r.f in OPEN_BY_DESIGN)).map((r) => r.f);
    assert.deepEqual(unguarded, [],
      `definer functions with no caller check:\n  ${unguarded.join('\n  ')}`);

    // AND THE LIST DESCRIBES SOMETHING. Without this, an entry survives every
    // change to the function it names — including the change that makes it
    // wrong. Three entries were already dead when this was written: the
    // `retire_expired_*` family gained `app_is_system()` and kept its
    // exemptions saying «touches only rows whose own expiry has passed», which
    // is still true and no longer the reason it passes. A reason that is true
    // and no longer load-bearing is the hardest kind to notice, because
    // re-reading it tells you nothing is wrong.
    //
    // Same assertion as the one under `MAY_STAMP` and the phone ledger's
    // staleness check, and this file has now needed it in five places.
    const stale = Object.keys(OPEN_BY_DESIGN).filter((f) => !wouldReport.some((r) => r.f === f));
    assert.deepEqual(stale, [],
      'these are exempted from the caller-check sweep and would not be reported anyway — '
      + `either they gained a guard, or they are no longer reachable:\n  ${stale.join('\n  ')}`);
  });
});

/** The text inside the braces starting at `open`, balanced. */
function braced(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) return src.slice(open + 1, i); }
  }
  return '';
}

/** `[tableName, blockBody]` for each `table: { … }` entry in a FIELDS object. */
function tableBlocks(body) {
  const out = [];
  const re = /([a-z_]+):\s*\{/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const open = body.indexOf('{', m.index + m[0].length - 1);
    out.push([m[1], braced(body, open)]);
  }
  return out;
}

describe('the indexes are the ones the README promises', () => {
  test('no two indexes cover the same thing', async () => {
    // A duplicate is write amplification on every insert for a read nobody
    // gains: the planner picks one and maintains both.
    const dupes = await rows(`
      SELECT tablename || ': ' || string_agg(indexname, ' = ') AS d
        FROM (SELECT tablename, indexname,
                     regexp_replace(indexdef, '^CREATE (UNIQUE )?INDEX \\S+ ON ', '') AS shape
                FROM pg_indexes WHERE schemaname = 'public') x
       GROUP BY tablename, shape HAVING count(*) > 1`);
    assert.deepEqual(dupes.map((r) => r.d), []);
  });

  test('the deferrable FOREIGN KEYS are exactly the ones decided, and none is deferred by default', async () => {
    // 0268 made one FK INITIALLY DEFERRED and c8 built the cost: a violation inside a savepoint
    // succeeds, core answers an outcome, and the error lands at the outer COMMIT past the
    // constraint switch — a 500 on a request the handler believed had worked. 0270 made it
    // INITIALLY IMMEDIATE, deferred only by the transaction that asks. A second deferrable FK,
    // or this one deferred by default again, is a decision that must be made here, not drift.
    const { rows } = await db.query(
      `SELECT conname, condeferred FROM pg_constraint WHERE contype = 'f' AND condeferrable ORDER BY conname`);
    assert.deepEqual(rows, [{ conname: 'plan_stage_photos_stage_id_fkey', condeferred: false }]);
  });
  test('the deferred CONSTRAINT TRIGGERS are exactly the ones decided', async () => {
    // 0270's reason holds for a trigger too: what fires at COMMIT fails past the handler that believed it had worked. Two kinds are
    // decided. The photo floors (0080, 0090) are deferred so an advert and its photographs commit together, and they RAISE: a
    // floor not met is refused at COMMIT. The chats that close with their advert (0447) are deferred because three doors move the
    // advert's row before the data the rule reads (report_resolve's takedown before its report, account_delete's projects before
    // the account, the doors' own notices after the row), and the sync NEVER raises. A new one is a decision made here, not drift.
    const { rows } = await db.query(
      `SELECT t.tgname, c.relname AS tbl, co.condeferred FROM pg_constraint co
         JOIN pg_trigger t ON t.tgconstraint = co.oid JOIN pg_class c ON c.oid = t.tgrelid
        WHERE co.contype = 't' AND co.condeferrable ORDER BY t.tgname`);
    assert.deepEqual(rows, [
      { tgname: 'listing_photo_floor', tbl: 'listings', condeferred: true },
      { tgname: 'listing_photo_floor_images', tbl: 'listing_images', condeferred: true },
      { tgname: 'listings_chats_follow', tbl: 'listings', condeferred: true },
      { tgname: 'properties_chats_follow', tbl: 'properties', condeferred: true },
      { tgname: 'property_photo_floor', tbl: 'properties', condeferred: true },
      { tgname: 'property_photo_floor_images', tbl: 'property_images', condeferred: true },
      { tgname: 'requests_chats_follow', tbl: 'requests', condeferred: true },
    ]);
    // And no constraint trigger that is not deferrable: such a one is an ordinary trigger with a constraint's name.
    const { rows: [n] } = await db.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE contype = 't' AND NOT condeferrable`);
    assert.equal(n.n, 0);
  });
  test('the deferrable PRIMARY and UNIQUE keys are exactly the ones decided, each deferred or not as decided', async () => {
    // A deferrable key is a trap for an upsert on its table: ON CONFLICT ON CONSTRAINT naming it is
    // refused (55000), and an untargeted ON CONFLICT DO NOTHING is refused the same way at RUN time,
    // on a row whose conflict lands on that key alone (rev1, measured on 0336's key) — so a new one
    // is a decision that must be made here, not drift. 0336 made ideabook_items' key deferrable so N3
    // can move a kept photo to its new ordinal in place; it is INITIALLY IMMEDIATE for the FK's reason
    // above, and N3 asks for the check again before it releases its savepoint. The UNIQUE keys are
    // the house pattern for a reorderable list: an ordinal kept unique, deferred to the end so a
    // reorder may pass two rows through one slot; each list's own migration decided it.
    const DEFERRED_UNIQUE = [
      'cities_region_id_ordinal_key', 'complaint_actions_ordinal_key', 'complaint_categories_ordinal_key',
      'complaint_statuses_ordinal_key', 'contractor_portfolio_account_id_ordinal_key',
      'contractor_trades_account_id_ordinal_key', 'countries_ordinal_key', 'districts_city_id_ordinal_key',
      'listing_families_ordinal_key', 'listing_groups_ordinal_key', 'listing_offer_types_ordinal_key',
      'listing_types_ordinal_key', 'listing_units_ordinal_key', 'offer_groups_ordinal_key',
      'plan_stages_plan_id_ordinal_key', 'project_families_ordinal_key', 'project_scopes_ordinal_key',
      'project_types_ordinal_key', 'property_groups_ordinal_key', 'property_offer_types_ordinal_key',
      'property_types_ordinal_key', 'proposed_stages_application_id_ordinal_key', 'regions_ordinal_key',
      'report_reasons_ordinal_key', 'report_targets_ordinal_key', 'request_trades_request_id_ordinal_key',
      'spec_fields_catalogue_owner_key_ordinal_key', 'sponsored_ad_trades_ad_id_ordinal_key', 'trades_ordinal_key',
    ];
    const { rows } = await db.query(
      `SELECT conname, contype, condeferred FROM pg_constraint WHERE contype IN ('p', 'u') AND condeferrable ORDER BY conname`);
    assert.deepEqual(rows, [
      { conname: 'ideabook_items_pkey', contype: 'p', condeferred: false },
      ...DEFERRED_UNIQUE.map((conname) => ({ conname, contype: 'u', condeferred: true })),
    ].sort((a, b) => (a.conname < b.conname ? -1 : 1)));
  });
  test('every ordered index ends in a tiebreak, so keyset pages cannot skip', async () => {
    // `ORDER BY posted_at DESC LIMIT n` with two rows sharing a timestamp makes
    // a page boundary that repeats one and drops the other. The id is what
    // makes the ordering total.
    const EXEMPT = new Set([
      // Sweeps and queues read to exhaustion rather than paginating.
      'accounts_suspended', 'sessions_expiry', 'otp_requests_expiry',
      'nafath_transactions_expiry', 'rate_limits_sweep', 'signup_tickets_expiry',
      'moderator_elevations_live',       // one row per session, read by account
      'contractor_profiles_rated',       // an aggregate, not a page
    ]);
    // THE LAST KEY COLUMN FROM THE CATALOGUE, NOT FROM A REGEX OVER THE
    // DEFINITION. This read `/\(([^)]*)\)/` over `indexdef`, and `[^)]*` stops at
    // the FIRST close paren — so the first ordered index with a nested paren in
    // an expression broke it. `properties_board_price_desc` is
    // `(offer_group, NULLIF(price, (0)::numeric) DESC NULLS LAST, id)`; the
    // regex read the column list as `offer_group, NULLIF(price, (0`, took `(0`
    // as the last column and reported an index that ends in `id` as untied.
    //
    // It had been correct for every index in the schema, which is what a text
    // parser buys: right until the first value it was not written against, and
    // then confidently wrong. `pg_get_indexdef(oid, n, true)` returns one key
    // column and does the parsing in the server.
    //
    // The scope also moves from `indexdef LIKE '%DESC%'` to the DESC bit of
    // `indoption`, which is the same question asked of the catalogue: a string
    // match would also find an index whose expression merely contains the word.
    const untied = (await rows(`
      SELECT c.relname AS n,
             pg_get_indexdef(i.indexrelid, i.indnkeyatts::int, true) AS last_key
        FROM pg_index i
        JOIN pg_class c ON c.oid = i.indexrelid
        JOIN pg_namespace ns ON ns.oid = c.relnamespace AND ns.nspname = 'public'
       WHERE EXISTS (SELECT 1 FROM generate_series(0, i.indnkeyatts - 1) k
                      WHERE (i.indoption[k] & 1) = 1)`))
      // `token` is the primary key of `push_tokens`, `content_id` of the view
      // ledger: the tiebreak is whatever makes the row unique, not the word "id".
      .filter((r) => !['id', 'account_id', 'ordinal', 'token', 'content_id']
        .includes(String(r.last_key).trim()))
      .map((r) => r.n).filter((n) => !EXEMPT.has(n));
    assert.deepEqual(untied, [],
      `ordered indexes with no tiebreak:\n  ${untied.join('\n  ')}`);
  });

  test('every tsvector column has a GIN index', async () => {
    // Without one a full-text predicate recomputes the match per row.
    const missing = await rows(`
      SELECT c.relname || '.' || a.attname AS col
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r'
         AND a.attnum > 0 AND NOT a.attisdropped
         AND a.atttypid = 'tsvector'::regtype
         AND NOT EXISTS (
           SELECT 1 FROM pg_index i JOIN pg_am am ON am.oid =
             (SELECT relam FROM pg_class WHERE oid = i.indexrelid)
            WHERE i.indrelid = c.oid AND am.amname = 'gin'
              AND a.attnum = ANY(i.indkey::smallint[]))
       ORDER BY 1`);
    assert.deepEqual(missing.map((r) => r.col), []);
  });

  test('every geography column has a GiST index', async () => {
    // A map viewport is a bounding-box containment query. Without GiST it is
    // four comparisons over every row on the board.
    const missing = await rows(`
      SELECT c.relname || '.' || a.attname AS col
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r'
         AND a.attnum > 0 AND NOT a.attisdropped
         AND a.atttypid = 'point'::regtype
         AND NOT EXISTS (
           SELECT 1 FROM pg_index i JOIN pg_am am ON am.oid =
             (SELECT relam FROM pg_class WHERE oid = i.indexrelid)
            WHERE i.indrelid = c.oid AND am.amname = 'gist'
              AND a.attnum = ANY(i.indkey::smallint[]))
       ORDER BY 1`);
    // accounts.location is [new] capacity with no board reading it yet; the
    // index lands with the query that needs it, per rule 1.
    assert.deepEqual(missing.map((r) => r.col).filter((c) => c !== 'accounts.location'), []);
  });

  test('every board index is partial, so it holds only what the board returns', async () => {
    // A marketplace keeps rejected and expired rows forever and shows neither.
    const boardish = await rows(`
      SELECT indexname AS n, indexdef AS d FROM pg_indexes
       WHERE schemaname = 'public'
         AND (indexname LIKE '%_board%' OR indexname LIKE '%_directory%'
              OR indexname LIKE '%_gallery%' OR indexname LIKE '%_strip%')`);
    const total = boardish.filter((r) => !/ WHERE /.test(r.d)).map((r) => r.n);
    assert.deepEqual(total, [],
      `board indexes covering rows the board never returns: ${total.join(', ')}`);
  });
});

describe('this database is the one these migrations describe', () => {
  // `node-pg-migrate` matches applied migrations by NAME and stores no
  // checksum, so a database that ran an older version of a file sees nothing
  // THE OTHER HALF OF THIS REASONING IS IN `backend/db/README.md`, under
  // §"When these files freeze", and each now names the other. They are two
  // copies on purpose — somebody deciding whether they may edit an applied
  // migration reads the README and will not open a test file, and somebody
  // changing this pin will not read the README's debt list — but two copies with
  // no link is exactly how the last version went stale: the next change reaches
  // whichever file the author has open, and nothing walks them to the other.
  // A pointer each way is the prose form of the single shared `rebuild()`
  // definition below, since a constant cannot span a README and a comment.
  // (`mokawlon-2f`, who found the divergence and then the mechanism behind it.)
  //
  // to do and says nothing. §"When these files freeze" allows editing an
  // applied migration in place until the first ETL run, and justifies it
  // because "every database is one `./sql/dev-up.sh` away from being rebuilt
  // from empty" — which leaves nothing to tell you WHICH database is one of the
  // ones that needs it.
  //
  // AND "ONE `dev-up.sh` AWAY" STOPPED BEING TRUE WHILE NOBODY WAS LOOKING.
  // `dev-up.sh` now refuses to reset a container it did not create — a guard
  // against an unrelated accident, added in a different file for a different
  // reason — and a container old enough to be STALE is old enough to predate
  // that guard. So the population these four messages address is exactly the
  // population for which the remedy they print answers "refusing to reset". Two
  // errors in sequence, once per container. (`mokawlon-3a`, who found it by
  // reading two commits against each other; neither could see it alone.)
  //
  // The remedy below therefore carries both steps. Worth the paragraph because
  // the freeze rule's whole argument is that rebuilding is cheap, and a remedy
  // that fails on its first attempt is not the cheap thing the rule assumes.
  //
  // Not hypothetical: `legacy_contact_phone` was added to three tables in
  // place, and a reviewer's container ran 29 tests green against a schema
  // without it. `sql/record-migrations.mjs` writes each hash the first time
  // its migration is applied and never updates it, so the difference survives
  // to be found here rather than by a loader three commits later.
  // One definition, so the four messages below cannot drift apart — which is how
  // this one went wrong: four copies of a remedy, and the thing that invalidated
  // it lived in another package.
  // TWO BRANCHES, BECAUSE THE FIRST ONE STOPS BEING POSSIBLE ON A SPECIFIC DAY.
  // This remedy said only "rebuild", which is dev-only by name and by mechanism,
  // and it is the ONLY guidance the pin offers. `backend/infra/scripts/provision-db.sh`
  // runs `bootstrap.sql` once against the real db box; after that the database
  // holds the migrated Firestore data and cannot be rebuilt. The convention this
  // pin exists to police — applied migrations edited in place — does not stop
  // that day, so the sequence is: somebody edits one, the pin reds, and the
  // message tells them to do the one thing that is no longer available.
  //
  // There is no silencing path either, deliberately: `record-migrations.mjs` uses
  // `ON CONFLICT (name) DO NOTHING`, so the sha cannot be quietly re-recorded.
  // Good choice, and it means the remedy text IS the whole of the guidance.
  //
  // `provision-db.sh` knows about the boundary and this guard did not. That is
  // the same two-audience split `d9b9020` fixed by making each copy name the
  // other, and this was the pair still missing the link. (`mokawlon-2f`, who
  // went looking for a silencing path first and reported not finding one.)
  // DERIVED FROM THE DATABASE, NOT ASSERTED BY THE COMMENT. The pointer that
  // tells a reader which branch applies used to be the words "which is today",
  // and that is the part that expires — on the day `provision-db.sh` runs, this
  // message would name the rebuild branch as current while the AFTER branch
  // below correctly said a rebuild destroys the data. Right warning, wrong
  // pointer, and a reader who trusts the pointer stops before the warning.
  //
  // `dev-passwords.sql` is the one step `dev-up.sh` runs and `provision-db.sh`
  // does not, so it stamps a comment on the database and this reads it. The two
  // files no longer have to be edited together, which matters because that
  // procedural link had to be remembered at step 4 of nine on a server nobody
  // has provisioned before.
  //
  // AND ABSENCE FALLS TO `after`, WHICH IS THE WHOLE POINT. The two wrong
  // answers are not symmetric: wrong-BEFORE advice on a real box destroys the
  // migrated Firestore data, wrong-AFTER advice on a dev container costs
  // somebody a migration they did not need. So a missing signal must produce the
  // expensive non-destructive path — the same inversion as `MK_DB_REQUIRED` and
  // `MK_PREPUSH_DB`. As a dated sentence it did the opposite: absence of any
  // signal produced the destructive branch, because "today" was hardcoded true.
  // (`mokawlon-2f` argued the asymmetry; it is the part of their message I would
  // keep if I could keep one line.)
  let disposable = false;
  before(async () => {
    disposable = (await db.query(
      `SELECT coalesce(shobj_description(oid, 'pg_database'), '')
                LIKE 'mokawlon:disposable%' AS v
         FROM pg_database WHERE datname = current_database()`)).rows[0]?.v === true;
  });
  const rebuild = () => (disposable
    ? 'this database is marked disposable (dev-up.sh stamped it), so rebuild it: '
      + 'CONTAINER=<its name> PORT=<its port> ./sql/dev-up.sh — the container this database '
      + 'is in, never one you did not build. If that answers "refusing to reset", the container predates '
      + 'the ownership guard, so remove it once by hand (docker rm -f -v <name>) and run '
      + 'dev-up again'
    : 'this database is NOT marked disposable, so treat it as the provisioned box: a '
      + 'rebuild would destroy the migrated data and is not the remedy. Write a NEW '
      + 'migration bringing the schema to match the edited file — the edited file will '
      + 'never re-run, because node-pg-migrate matches by name, and the recorded sha is '
      + 'never updated. 0195_worker_read_surface.sql is the worked example. (If this IS '
      + 'a dev container, it was built before the marker existed: rebuild it once with '
      + 'CONTAINER=<its name> PORT=<its port> ./sql/dev-up.sh and this message will change.)');

  test('every applied migration is the file that is on disk now', async () => {
    let rows;
    try {
      ({ rows } = await db.query(
        `SELECT p.name, encode(f.sha256, 'hex') AS recorded
           FROM pgmigrations p LEFT JOIN migration_files f ON f.name = p.name
          ORDER BY p.name`));
    } catch (e) {
      // `migration_files` is created by `0170_config.sql`, which was itself
      // edited in place to add it. So a database that ran the old `0170` never
      // gets the table — and the mechanism for detecting an in-place edit was
      // therefore absent from exactly the population it exists for, reporting
      // a Postgres internal about a missing relation instead of the two
      // paragraphs of instruction written for this moment.
      //
      // The missing table is the strongest evidence there is rather than an
      // obstacle: a database without it definitionally predates the current
      // `0170`. (`mokawlon-40`, from the container that proved it.)
      if (e.code === '42P01') {
        assert.fail('THIS DATABASE IS STALE — it predates migration_files itself, which means '
                    + `it ran an older 0170_config.sql. ${rebuild()}`);
      }
      throw e;
    }
    const stale = [], unrecorded = [];
    for (const r of rows) {
      const file = join(REPO, 'backend/db/migrations', `${r.name}.sql`);
      if (!existsSync(file)) continue;      // a migration whose file was renamed
      if (!r.recorded) { unrecorded.push(r.name); continue; }
      const now = createHash('sha256').update(readFileSync(file)).digest('hex');
      if (now !== r.recorded) stale.push(r.name);
    }
    assert.deepEqual(unrecorded, [],
      `these migrations ran before checksums existed; ${rebuild()}`);
    // THE MESSAGE SAYS «FILE», NOT «SCHEMA», AND THE DIFFERENCE COST SOMEBODY AN
    // HOUR. It used to end "so its schema is not what the repository says",
    // which is not always true: this compares the FILE byte for byte, so a
    // comment-only edit trips it while the schema is identical. `mokawlon-2f`
    // saw a migration change, checked whether it was comment-only by md5-ing
    // both revisions with `--` lines stripped, correctly concluded the schema
    // had not moved, and kept their container — then read the resulting
    // 1088/1089 as a defect in the code.
    //
    // The check is right to be byte-exact: it cannot know an edit was harmless
    // without parsing SQL, and a pin that tried would be a pin that could be
    // argued with. What was wrong was the sentence claiming more than the
    // comparison makes.
    //
    // Worth knowing if you review with a long-lived container: a stale one
    // produces exactly ONE failure in this suite, and the test's NAME reads like
    // a schema defect rather than an environment one. Rebuild after any change
    // under `migrations/`, comment-only included.
    assert.deepEqual(stale, [],
      `THIS DATABASE IS STALE — ${rebuild()}\n`
      + '  These migration FILES changed after this database ran them. That is a '
      + 'byte comparison, so a comment-only edit lands here too and the schema may '
      + 'be identical; the point is that this container is no longer the tree, and '
      + 'nothing else in this suite can tell you which of its results still hold.');
  });

  test('and every migration file on disk has been applied here — by NAME, which is weaker', async () => {
    // The other direction: a file added since this database was built.
    //
    // This is a NAME check and it is the weaker of the two, which matters
    // because it is the one that greens. A stale container passes it happily —
    // every migration name is recorded, and what changed is the content. The
    // hash test above is the one that knows. Named so a reader checking the
    // cheap one first is told which they are looking at.
    const onDisk = readdirSync(join(REPO, 'backend/db/migrations'))
      .filter((f) => f.endsWith('.sql')).map((f) => f.replace(/\.sql$/, ''));
    const { rows } = await db.query('SELECT name FROM pgmigrations');
    const applied = new Set(rows.map((r) => r.name));
    assert.deepEqual(onDisk.filter((n) => !applied.has(n)), [],
      `these migrations exist and have never run here; ${rebuild()}`);
  });
});

describe('the migration set stays runnable', () => {
  test('migrations are numbered, ordered, and none was inserted below an applied one', async () => {
    const applied = (await rows('SELECT name FROM pgmigrations ORDER BY id')).map((r) => r.name);
    const numbers = applied.map((n) => Number(n.slice(0, 4)));
    assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b),
      'a migration ran out of numeric order — see the numbering rule in README');
    assert.equal(new Set(numbers).size, numbers.length, 'two migrations share a number');
  });

  test('every migration file was applied', async () => {
    const { readdirSync } = await import('node:fs');
    const files = readdirSync(new URL('../migrations/', import.meta.url))
      .filter((f) => f.endsWith('.sql')).map((f) => f.replace(/\.sql$/, '')).sort();
    const applied = (await rows('SELECT name FROM pgmigrations ORDER BY name')).map((r) => r.name);
    assert.deepEqual(applied.sort(), files);
  });
});

// ---------------------------------------------------------------------------

describe('a partial index a route cannot prove it stays inside is not an index', () => {
  // WRITTEN AFTER ONE COST 13x, THEN REWRITTEN AFTER IT MISSED ONE COSTING 44x.
  //
  // A PARTIAL index only serves a query the planner can prove stays inside its
  // predicate. `listings_brand_trgm` is `WHERE brand <> ''` and H1's filter did
  // not say so: Seq Scan 45.2 ms against Bitmap Index Scan 3.5 ms, same 150 rows.
  //
  // The first version of this test exempted three shapes, and the third was
  // "a bare boolean column the route names directly" — which asserted something
  // it did not check. `contractor_profiles_rank` is `WHERE is_available`, and
  // `is_available` appears in `contractors.ts` twice, in the SELECT list and in
  // the card, never in a WHERE. Selecting a column proves nothing to the planner.
  // Measured on 20,001 directory rows:
  //
  //     C1's rating sort as emitted   Seq Scan x2 + full Sort   40,004 rows  22.9 ms
  //     the same with `is_available`  Index Only Scan on the
  //                                   rank index, Presorted Key      23 rows   0.5 ms
  //
  // The index was built for that exact sort, NULLS placement and all, and has
  // never been usable. A grep for the column would have agreed with the arm.
  //
  // ## So the only mechanical exemption left is the one this test can verify
  //
  // Arms about Postgres are safe: a predicate whose every conjunct also appears
  // in the `_live` view's WHERE is carried for free by any route on that view.
  // Arms about ROUTES are not, because this test cannot see the routes — that
  // was true of the old arm (c), and equally of "a nullness fact a strict filter
  // proves", which is only true if some route actually filters that column.
  //
  // Everything else is NAMED below, with how a route reaches it or why nothing
  // does. Twenty-five entries is the honest size of the question.
  // (`mokawlon-2f` found both instances, and declined to pick the fix for the
  // second — see `contractor_profiles_rank`.)
  const ROUTED = ['listings', 'properties', 'sponsored_ads', 'requests',
                  'contractor_profiles', 'accounts'];

  // The conjuncts a `_live` view's own WHERE contains. A predicate built only
  // from these is a subset of the view's filter, so a route on the view has it.
  const LIVE_IMPLIED = new Set([
    "status = 'approved'::moderation_status", 'is_active', 'owner_visible',
    'deleted_at IS NULL', "status = 'open'::request_status",
  ]);

  const A_QUEUE = 'the moderation queue; the admin route filters status verbatim (unbuilt)';
  // 0326 built the four moderators' queues; 0327 narrowed each to pending, which it now writes verbatim.
  const A_BUILT_QUEUE = "the moderators' queue (G13, H10, I10, D20), its pending tab: it writes `status = 'pending'` "
    + "verbatim (0327), and its route's other tabs read the history indexes (G5, 0379); 0326's test EXPLAINs it through core "
    + 'as an elevated moderator';
  const A_HISTORY = "the moderators' queue's «المرفوضة» tab (G5, 0379): core queue-history.ts writes `status = 'rejected'` "
    + "as a literal beside `deleted_at IS NULL`, and api/test/admin-lists.db.test.ts EXPLAINs every tab through core as an "
    + 'elevated moderator on the app login';
  const A_DEAL_TAB = "the moderators' property and goods queues' «المنشورة» and «المكتملة» tabs (0425): core queue-history.ts writes "
    + "`status = 'approved'` and `deal_status IN ('available', 'reserved')` (0492) / `deal_status = '<done>'` as literals beside `deleted_at IS NULL`; "
    + 'api/test/admin-completed-tab.db.test.ts EXPLAINs each through core as an elevated moderator and names the index';
  const A_SWEEP = "the worker's cron, which filters this column verbatim (unbuilt)";
  const A_RUN_END = "the worker's ended_runs_tell_owners (0394) writes status = 'approved' AND deleted_at IS NULL AND the run's end verbatim; "
    + '0394\'s test counts this index\'s scans through the real function with sequential scans priced out';
  const AN_ETL = 'an ETL worklist: no route reads it, verifiers and humans do';

  const ACCOUNTED = new Map([
    // Reached today, by a route that carries the clause.
    ['listings_brand_trgm',
      "H1 writes `l.brand <> ''` beside the equality; pinned in listings.db.test.ts"],
    // SAME PREDICATE, SAME ROUTE, AND IT REPLACES THE ONE ABOVE IN PRACTICE.
    // `0198` added it because the trigram index is unusable by `mokawlon_app`:
    // `ar_fold(brand)` applies a non-leakproof function to the COLUMN, and under
    // RLS such a qual cannot sink below the security qual to reach an index.
    // H1 now compares the stored fold instead and still writes the clause.
    // `listings_brand_trgm` stays on this list only until it is dropped in a
    // contract migration; nothing reaches it any more. 0478 replaced the btree
    // `listings_brand_folded` with SP-GiST, for H1's starts-with (`^@` is
    // leakproof, LIKE is not, so only a prefix reaches an index under RLS).
    ['listings_brand_prefix',
      "H1 writes `l.brand <> ''` beside `brand_folded ^@ ar_fold($n)`; pinned in listings.db.test.ts"],
    ['listings_board_cond', 'H1 filters `l.condition = $1`, and `=` is strict'],
    ['listings_board_deliv', 'H1 emits `l.delivery_available`, the same generated column'],
    ['properties_board_dist', 'G1 filters `p.district_id = $1`, and `=` is strict'],
    // 0206: the suspension sweep chooses its accounts from the adverts hidden now,
    // writing `WHERE NOT owner_visible` verbatim in its candidate query — the reason
    // these exist (`mokawlon-3e`: 5,161 buffers against 355,632 at steady state).
    ['listings_hidden_owner', "owner_visibility_sweep's candidate query writes `NOT owner_visible` verbatim"],
    ['properties_hidden_owner', "owner_visibility_sweep's candidate query writes `NOT owner_visible` verbatim"],
    ['sponsored_ads_hidden_owner', "owner_visibility_sweep's candidate query writes `NOT owner_visible` verbatim"],
    // 0312: the same sweep, taught the two tables 0214 and 0309 gave the flag.
    ['contractor_profiles_hidden_owner', "owner_visibility_sweep's candidate query writes `NOT owner_visible` verbatim"],
    ['requests_hidden_owner', "owner_visibility_sweep's candidate query writes `NOT owner_visible` verbatim"],
    ['requests_customer_published',
      "S-C2's public_items (0429) reads request_shown, whose WHERE carries `deleted_at IS NULL`, and writes `b.published_at IS NOT NULL` verbatim"],
    // 0213: suspension_end_sweep writes `suspended_until IS NOT NULL` and orders by
    // (suspended_until, id), so LIMIT reaches LockRows without sorting every due row.
    ['accounts_suspension_due', "suspension_end_sweep writes `suspended_until IS NOT NULL` verbatim"],

    // `contractor_profiles_rank` IS NO LONGER ON THIS LIST, and how it left is
    // the useful part. It was `WHERE is_available`, unreachable by C1, and the
    // two resolutions were "add the clause to the route" and "reissue the index
    // without the predicate" — same 44x, opposite effects on what the board
    // shows. The owner chose: the directory lists everyone, so the index was
    // wrong to be partial. It is now unconditional and does not belong here.
    // Held as a decision rather than patched to whichever made the plan prettier.

    // Indexes nothing queries. Not reachability problems — there is no consumer.
    ['contractor_profiles_newest',
      'indexes contractor_profiles.created_at; C1 sorts on the ACCOUNT created_at, '
      + 'which already runs on accounts_created'],
    ['contractor_profiles_rated', 'orders by rating_count, which no route sorts on'],
    ['listings_unit', 'no route filters unit_key'],
    ['sponsored_ads_district', 'no ads route exists yet'],

    // The moderators' queues, built, for pending only (0327): reached through the clause written verbatim,
    // and measured as well — 0326's test reads each through core as the app role.
    ['listings_queue', A_BUILT_QUEUE], ['properties_queue', A_BUILT_QUEUE],
    ['requests_queue', A_BUILT_QUEUE], ['sponsored_ads_queue', A_BUILT_QUEUE],
    // G5 (0379): the history's «المرفوضة» tab. «الكل» is implied by views, so it needs no entry (and «المنشورة» was, until 0425).
    ['listings_history_rejected', A_HISTORY], ['properties_history_rejected', A_HISTORY],
    ['requests_history_rejected', A_HISTORY], ['sponsored_ads_history_rejected', A_HISTORY],
    // 0425: on the two queues with a deal, «المنشورة» holds the open deals and «المكتملة» the done ones. Since 0492 «المنشورة» names the
    // open states as the boards' views do (0207). A view's conjuncts imply it, as they implied 0425's `<>`, which is how a board
    // could be planned onto it, and under row security was (0492). Its entry stays because LIVE_IMPLIED does not list the deal.
    ['listings_history_published', A_DEAL_TAB], ['properties_history_published', A_DEAL_TAB],
    ['listings_history_completed', A_DEAL_TAB], ['properties_history_completed', A_DEAL_TAB],
    // Admin and cron surfaces not built yet. Each will have to carry its predicate when it is,
    // which is what these entries are here to say.
    ['listings_reviewer', A_QUEUE], ['properties_reviewer', A_QUEUE],
    ['requests_reviewer', A_QUEUE], ['sponsored_ads_reviewer', A_QUEUE],
    ['listings_expiry', A_SWEEP], ['sponsored_ads_expiry', A_SWEEP],
    ['accounts_suspended', A_SWEEP], ['accounts_suspended_by', A_SWEEP],
    // `offer_group <> 'wanted'` is VALUE-DOMAIN and is not implied by
    // `properties_live`, whose predicate carries the opposite arm. No live
    // consequence — the sweep is the only consumer and it filters verbatim — but
    // it is the same shape as brand, one table over, and the old arm (a)
    // exempted it by substring rather than by subset.
    ['properties_licence_sweep', A_SWEEP],
    ['properties_run_end', A_RUN_END], ['listings_run_end', A_RUN_END], ['sponsored_ads_run_end', A_RUN_END],

    // H4a-1 (0297): the create's pending cap probes exactly a seller's live waiting rows.
    // Built and measured as the app role, not "unbuilt" like the queues above.
    ['listings_owner_pending',
      "H4 create's pending cap: core listing-write.ts PENDING_CAP_SQL carries "
      + "status = 'pending' AND deleted_at IS NULL verbatim, and listing-write.db.test.ts "
      + 'EXPLAINs it as the app role (0297)'],
    // 0388: the same cap for properties (the app's five), measured the same way.
    ['properties_owner_pending',
      "G7 create's pending cap: core property-write.ts PROPERTY_PENDING_CAP_SQL carries "
      + "status = 'pending' AND deleted_at IS NULL verbatim, and property-write.db.test.ts "
      + 'EXPLAINs it as the app role (0388)'],

    // 0317: the closed tab. `listRequests` with status 'closed' reads `request_shown` and writes
    // `b.status IN ('closed', 'inProgress', 'completed')` verbatim, beside the view's own
    // `deleted_at IS NULL`; 0317's test EXPLAINs both shapes as the app role, sequential scans priced out.
    ['requests_board_closed',
      "D1's closed tab: listRequests writes `b.status IN ('closed', 'inProgress', 'completed')` verbatim; "
      + "0317's test EXPLAINs it as the app role"],
    ['requests_board_closed_city',
      "the same tab with `city`: `b.city_id = $n` is strict, beside the same verbatim status clause; "
      + "0317's test EXPLAINs it as the app role"],

    // 0484: the publisher's licences. Each is read by a function that writes its predicate verbatim, and by no route.
    ['accounts_fal_ending', "0484 fal_expiry_sweep: writes `fal_verified_at IS NOT NULL AND fal_lapsed_at IS NULL` verbatim"],
    ['properties_ad_licence_check', "0484: the foreign key's referencing side; no route reads it"],
    ['properties_by_ad_licence', "0484 ad_licence_in_use: writes `deleted_at IS NULL AND offer_group <> 'wanted'` verbatim"],
    ['properties_fal_hidden', '0484 rega_check_record (the renewal): writes `fal_hidden_at IS NOT NULL` verbatim'],
    ['requests_unresolved_city', AN_ETL], ['accounts_unresolved_city', AN_ETL],
    ['accounts_unresolved_phone', AN_ETL],
  ]);

  test('every partial predicate is implied by its view, or named with how a route reaches it',
    async () => {
      const { rows } = await db.query(`
        SELECT c.relname AS tbl, x.relname AS idx,
               pg_get_expr(i.indpred, i.indrelid) AS pred
          FROM pg_index i
          JOIN pg_class c ON c.oid = i.indrelid
          JOIN pg_class x ON x.oid = i.indexrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
         WHERE i.indpred IS NOT NULL AND c.relname = ANY($1)`, [ROUTED]);

      // POSITIVE CONTROL FIRST: every assertion below is about a filtered
      // subset, and an empty scan satisfies all of them.
      assert.ok(rows.length > 30,
        `the scan found ${rows.length} partial indexes on the routed tables; `
        + 'the table list or the catalogue query is wrong');

      // SUBSET, NOT SUBSTRING. The old arm tested the whole predicate against
      // `/approved|pending|deleted_at IS NULL/`, so a predicate that merely
      // CONTAINED one of those words was exempted along with whatever else it
      // carried — which is how `properties_licence_sweep`'s value-domain
      // `offer_group <> 'wanted'` slipped through. Split and check every part.
      const conjuncts = (pred) => String(pred).split(' AND ')
        .map((c) => c.replace(/^[\s(]+|[\s)]+$/g, ''));

      const unnamed = rows
        .filter((r) => !conjuncts(r.pred).every((c) => LIVE_IMPLIED.has(c)))
        .filter((r) => !ACCOUNTED.has(String(r.idx)))
        .map((r) => `${r.idx} ON ${r.tbl}  ${r.pred}`);
      assert.deepEqual(unnamed, [],
        `these partial indexes carry a predicate no view implies, and nobody has said `
        + `how a route reaches it:\n  ${unnamed.join('\n  ')}\n`
        + 'Postgres proves nothing from a column merely being SELECTed, and nothing '
        + 'about a value predicate from a filter on the same column. Either a route '
        + 'carries the clause verbatim, or say here that none does. Measure with '
        + 'enable_seqscan = off, which separates "chose not to" from "cannot".');

      // And the list does not rot: an entry whose index is gone would read as a
      // decision about something that no longer exists.
      const alive = new Set(rows.map((r) => String(r.idx)));
      const dead = [...ACCOUNTED.keys()].filter((k) => !alive.has(k));
      assert.deepEqual(dead, [], `named here, but the index is gone: ${dead.join(', ')}`);
    });
});
