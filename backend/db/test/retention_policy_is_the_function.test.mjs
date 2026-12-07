// منصة مقاولون — the privacy policy's «٩٠ يومًا» is `identity_record_retention()`: the number the policy publishes and the number the sweeps keep are held to each other (privacy batch R).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 7 Dec 2026: sign-in records are kept ninety days past their end. The published policy (its retention paragraph, mobile-app/lib/data/privacy_policy.dart) says so in one sentence and the
// worker's sweeps (0540, 0541, 0543) keep exactly that, through ONE function, `identity_record_retention()`. The two live in two stacks and two lanes, and a change to either alone is a policy that
// lies or a sweep that deletes early. This file reads the policy's Dart text and the function and refuses the pair when they disagree:
//   * the retention paragraph says «بعد ٩٠ يومًا» for each kind of record it names (the requests, the session's address and device, the Nafath verification's address, the complaint's address,
//     the rate counters, the views log), each number read in its own clause, and no clause says another number of days; the sentence under «عدد المشاهدات» says it of the views log too;
//   * the number of days each clause says is the number of days the function returns, which is what the sweeps read.
//
// MK_POLICY_FILE names another copy of the policy text. It exists for the mutation round (a clause changed to thirty days, a clause removed); nothing else sets it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const POLICY = process.env.MK_POLICY_FILE ?? new URL('../../../mobile-app/lib/data/privacy_policy.dart', import.meta.url);
const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
/** «٩٠» or «90» as a number. */
const toNumber = (digits) => Number([...digits].map((c) => (ARABIC_INDIC.includes(c) ? ARABIC_INDIC.indexOf(c) : c)).join(''));
const DAYS = /بعد\s+([٠-٩0-9]+)\s+يومًا/;
const ALL_DAYS = /([٠-٩0-9]+)\s+يوم(?:ًا)?/g;

// The clauses of the published sentence, in the order it says them. Each ANCHOR is words only that clause has; a clause that is reworded
// moves its anchor, and this test says so instead of reading the wrong number. `shared` clauses are said once: «…مع كل جلسة دخول، وعنوان IP … النفاذ الوطني، بعد ٩٠ يومًا من انتهائهما».
const KINDS = [
  { kind: 'the requests for a sign-in code, and the requests to register', anchor: 'نحذف سجلات طلبات رمز الدخول وطلبات التسجيل' },
  { kind: 'the address and the device kept with a sign-in session', anchor: 'ونمسح عنوان IP ونوع الجهاز المحفوظين مع كل جلسة دخول', sharesNumberWithNext: true },
  { kind: 'the address kept with a Nafath verification', anchor: 'وعنوان IP المحفوظ مع كل عملية تحقق عبر النفاذ الوطني' },
  { kind: 'the address kept with a complaint', anchor: 'ونمسح عنوان IP المحفوظ مع الشكوى' },
  { kind: 'the counters that limit how often a request may be repeated', anchor: 'ونحذف عدّادات الحدّ من تكرار الطلبات' },
  { kind: 'the log of who viewed what', anchor: 'وسجل المشاهدات' },
];
// The same log, said again under «عدد المشاهدات»: «…ونحذف سجل المشاهدات بعد ٩٠ يومًا من يوم المشاهدة، ويبقى العدد وحده.»
const VIEWS_ITEM = 'ونحذف سجل المشاهدات';

let db, text, paragraph;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() }); await db.connect();
  text = readFileSync(POLICY, 'utf8');
  paragraph = text.split(/\n\s*\n/).find((p) => p.includes(KINDS[0].anchor)) ?? '';
});
after(async () => { await db?.end(); });

/** What the policy says for each kind: the days in the first «بعد N يومًا» after the kind's own words and before the next kind's. */
function daysSaid() {
  const at = KINDS.map((k) => paragraph.indexOf(k.anchor));
  return KINDS.map((k, i) => {
    if (at[i] < 0) return { ...k, days: null, why: 'the paragraph no longer names it (its words are not there)' };
    if (i > 0 && at[i] <= at[i - 1]) return { ...k, days: null, why: 'the paragraph names it before the one this test expects first: the order changed' };
    const end = i + 1 < KINDS.length && at[i + 1] > at[i] ? at[i + 1] : paragraph.length;
    const mine = paragraph.slice(at[i] + k.anchor.length, k.sharesNumberWithNext ? paragraph.length : end);
    // A clause that shares its number with the next one reads up to the end of THAT clause.
    const upto = k.sharesNumberWithNext && i + 2 < KINDS.length && at[i + 2] > at[i] ? paragraph.slice(at[i] + k.anchor.length, at[i + 2]) : mine;
    const m = DAYS.exec(upto);
    return m ? { ...k, days: toNumber(m[1]) } : { ...k, days: null, why: 'no «بعد N يومًا» follows it before the next clause' };
  });
}

/** The days the sentence under «عدد المشاهدات» says (the first «بعد N يومًا» after «ونحذف سجل المشاهدات»), or null. */
function viewsItemDays() {
  const at = text.indexOf(VIEWS_ITEM);
  const m = at < 0 ? null : DAYS.exec(text.slice(at, text.indexOf('\n', at)));
  return m ? toNumber(m[1]) : null;
}

describe('the policy\'s ninety days and the function the sweeps read', () => {
  test('the retention paragraph is found, and names every kind of record this test knows', () => {
    assert.ok(text.length > 0, 'the policy text is empty');
    assert.ok(paragraph !== '', `no paragraph of ${POLICY} begins to say «${KINDS[0].anchor}»: the retention paragraph moved or was reworded, and this test reads the wrong text`);
    for (const k of KINDS) assert.ok(paragraph.includes(k.anchor), `the retention paragraph does not name ${k.kind}`);
  });

  test('each kind says «بعد ٩٠ يومًا», in its own clause, and no clause says another number of days', () => {
    for (const row of daysSaid()) {
      assert.equal(row.why, undefined, `${row.kind}: ${row.why}`);
      assert.equal(row.days, 90, `${row.kind}: the policy says ${row.days} days, and the retention is ninety`);
    }
    const every = [...paragraph.matchAll(ALL_DAYS)].map((m) => toNumber(m[1]));
    assert.ok(every.length >= KINDS.length - 1, `the paragraph states its number of days ${every.length} times: a clause lost its number`);
    assert.deepEqual([...new Set(every)], [90], `the paragraph says a number of days other than ninety: ${every.join(', ')}`);
  });

  test('the number of days the policy says is the number of days the function the sweeps read returns', async () => {
    const said = [...new Set([...daysSaid().map((r) => r.days), viewsItemDays()])];
    assert.equal(said.length, 1, `the policy says more than one number of days: ${said.join(', ')}`);
    const { rows: [r] } = await db.query(`SELECT identity_record_retention() = make_interval(days => $1::int) AS same, identity_record_retention()::text AS kept`, [said[0]]);
    assert.equal(r.same, true, `the policy says ${said[0]} days and identity_record_retention() keeps ${r.kept}: a sweep deletes at a different age than the policy says`);
  });

  test('every sweep reads that one function, so the policy\'s number is the only one in play', async () => {
    const SWEEPS = ['otp_requests_prune', 'signup_tickets_prune', 'rate_limits_prune', 'session_traces_clear', 'moderator_elevation_ips_clear',
      'nafath_transaction_ips_clear', 'complaint_intake_ips_clear', 'content_views_prune'];
    const { rows } = await db.query(
      `SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = ANY($1)
          AND (prosrc !~ 'identity_record_retention\\(\\)' OR prosrc ~* 'interval ''[0-9]')`, [SWEEPS]);
    assert.deepEqual(rows, [], 'a sweep carries a period of its own, or does not read the one the policy is held to');
    const { rows: found } = await db.query('SELECT proname FROM pg_proc WHERE pronamespace = \'public\'::regnamespace AND proname = ANY($1) ORDER BY 1', [SWEEPS]);
    assert.deepEqual(found.map((r) => r.proname), [...SWEEPS].sort(), 'a sweep this test names is not installed');
  });

  test('the sentence under «عدد المشاهدات» says ninety days of the views log, from the day of the viewing, and that the count stays', () => {
    const at = text.indexOf(VIEWS_ITEM);
    assert.ok(at >= 0, `the policy no longer says «${VIEWS_ITEM}»: the sentence about the views log moved or was reworded, and this test reads the wrong text`);
    const sentence = text.slice(at, text.indexOf('\n', at));
    assert.equal(viewsItemDays(), 90, `the policy says ${viewsItemDays()} days for the views log, and content_views_prune keeps ninety`);
    assert.match(sentence, /من يوم المشاهدة/, 'the clock of the views log is the day of the viewing, and the policy no longer says so');
    assert.match(sentence, /ويبقى العدد وحده/, 'the policy no longer says the count stays: content_view_counts is kept, and deleting the log lowers no total');
  });
});
