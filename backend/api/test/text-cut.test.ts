// منصة مقاولون — a cap on text cut between characters, in the unit the schemas and Postgres count (W-7a), without a
// database: core's cutText, and each caller that cut with String.slice — O1's three texts (core's fileReport), the
// project's description on «عروضي» (core's myOffers), and the worker's نفاذ name and a push's refusal.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cutText } from '../../core/src/text.ts';
import { fileReport } from '../../core/src/reports.ts';
import { myOffers } from '../../core/src/application-read.ts';
import { bindIdentities, deliverPushes, DEAD_REASON_MAX } from '../src/worker.ts';
import type { PushSender } from '../src/push-sender.ts';

/** A string a UTF-8 encoder can write: no surrogate without its partner. */
const wellFormed = (s: string): boolean => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
const points = (s: string): number => Array.from(s).length;

describe('cutText', () => {
  test('a text within the cap by code points comes back whole, however many UTF-16 units it takes', () => {
    const s = 'م'.repeat(471) + '😀'.repeat(29); // 500 code points, 529 units
    assert.equal(cutText(s, 500), s);
    assert.equal(cutText('', 5), '');
  });

  test('the character across the cap is left out whole: an emoji, a flag, a family, a skin tone, a letter with its shadda', () => {
    const cases: Array<[string, number, string]> = [
      ['م'.repeat(500) + '😀', 500, 'م'.repeat(500)],
      ['م'.repeat(499) + '😀' + 'ب', 500, 'م'.repeat(499) + '😀'],
      ['a'.repeat(199) + '🇸🇦', 200, 'a'.repeat(199)], // not a lone regional letter
      ['a'.repeat(197) + '👨‍👩‍👧', 200, 'a'.repeat(197)], // five code points: not the first member alone
      ['a'.repeat(199) + '👍🏽', 200, 'a'.repeat(199)], // not the hand without its tone
      ['ب'.repeat(199) + 'شّ', 200, 'ب'.repeat(199)], // not the letter without the shadda typed on it
    ];
    for (const [text, max, want] of cases) {
      const got = cutText(text, max);
      assert.equal(got, want, JSON.stringify(text.slice(-6)));
      assert.ok(wellFormed(got) && points(got) <= max);
    }
  });
});

describe("O1's texts (fileReport)", () => {
  test('stored as the schema let them through, and past the cap cut between characters', async () => {
    const sent: unknown[][] = [];
    const tx = { query: async (_sql: string, values?: unknown[]) => { if (values) sent.push(values); return { rows: [] }; } };
    const details = 'م'.repeat(471) + '😀'.repeat(29); // at the schema's 500 by its count; slice(0, 500) kept half an emoji
    await fileReport(tx, { reportedUserId: 'u', kind: 'profile', reason: 'other', details, contentKey: 'a'.repeat(199) + '🇸🇦',
      contentSummary: 'ص'.repeat(999) + '😀' + 'ق' }, null);
    const [row] = sent;
    assert.deepEqual([row[3], row[5], row[6]], [details, 'a'.repeat(199), 'ص'.repeat(999) + '😀']);
  });
});

describe("«عروضي»: the project's description (myOffers)", () => {
  test('two hundred characters, cut between them', async () => {
    const row = (details: string) => ({
      id: 'q', request_id: 'r', contractor_id: 'c', filed_at: new Date('2026-03-04T09:00:00Z'), materials: 'excluded', vat: 'included',
      status: 'pending', negotiation: 'none', visit_status: 'none', request_id_seen: 'r', request_slug: 's', request_status: 'open',
      request_city: 3, request_details: details,
    });
    const read = async (details: string) => (await myOffers({ query: async () => ({ rows: [row(details)] }) })).items[0].request?.details;
    const within = 'ن'.repeat(150) + '😀'.repeat(50); // 200 code points, 250 units
    assert.equal(await read(within), within);
    assert.equal(await read('ن'.repeat(199) + '😀😀'), 'ن'.repeat(199) + '😀');
  });
});

describe('the worker', () => {
  test("نفاذ's name: two hundred characters, cut between them", async () => {
    const ran: string[] = [];
    const db = { query: async (sql: string) => {
      ran.push(sql);
      if (sql.includes('outbox_claim_kinds')) return { rows: [{ id: 'e1', attempts: 0, payload: {
        transaction: '01890a5d-ac96-774b-bcce-b30209a00001', hmac: 'a'.repeat(64), enc: 'QUJD', name: 'م'.repeat(199) + '👍🏽' } }] };
      return { rows: [{ verdict: 'verified' }] };
    } };
    await bindIdentities(db);
    const bind = ran.find((s) => s.includes('nafath_bind'))!;
    const name = /, '([^']*)'\) AS verdict$/.exec(bind)![1];
    assert.equal(name, 'م'.repeat(199));
  });

  test("a push refused by the gateway: a dead token's reason cut to its column's cap, a busy one's to 200, each between characters", async () => {
    const ran: string[] = [];
    const db = { query: async (sql: string) => {
      ran.push(sql);
      if (sql.includes('outbox_claim_kinds')) return { rows: [{ id: 'e1', aggregate_id: 'n1', created_at: new Date() }, { id: 'e2', aggregate_id: 'n2', created_at: new Date() }] };
      if (sql.includes('push_quota_take')) return { rows: [{ ok: true }] };
      const job = /push_job\('([^']+)'\)/.exec(sql);
      if (job) return { rows: [{ recipient: job[1], actor: null, by_system: true, token: `tok-${job[1]}`, platform: 'android', title: 't', body: 'b', target_type: 'property', target_id: 'p' }] };
      return { rows: [] };
    } };
    // Two caps in one reason: the dead token's (the column's 60) and the busy one's (200). A slice at either kept half an emoji.
    const why = 'x'.repeat(DEAD_REASON_MAX - 1) + '😀' + 'y'.repeat(199 - DEAD_REASON_MAX) + '😀' + 'z';
    const sender: PushSender = { name: 'refusing', async send(targets) {
      return targets.map((t) => ({ token: t.token, ok: false as const, dead: t.token === 'tok-n1', why }));
    } };
    await deliverPushes(db, sender, () => {});
    const bury = ran.find((s) => s.includes('push_token_bury'))!;
    const fail = ran.find((s) => s.includes("outbox_fail('e2'"))!; // e2's device is busy, not dead: its reason is the gateway's
    for (const sql of [bury, fail]) assert.ok(wellFormed(sql), sql.slice(-30));
    assert.ok(bury.endsWith(`, '${'x'.repeat(DEAD_REASON_MAX - 1)}😀')`), bury.slice(-30));
    assert.ok(fail.endsWith(`, '${'x'.repeat(DEAD_REASON_MAX - 1)}😀${'y'.repeat(199 - DEAD_REASON_MAX)}😀')`), fail.slice(-30));
  });
});
