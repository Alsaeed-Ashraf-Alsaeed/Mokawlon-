// منصة مقاولون — the worker's delivery round, without a database (18b).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { deliverPushes } from '../src/worker.ts';
import { logPushSender, type PushResult, type PushSender } from '../src/push-sender.ts';

const HOUR = 3600_000;
/** A database of events and jobs, answering the SQL the round actually sends. */
function fakeDb(events: { id: string; aggregate_id: string; created_at: Date; attempts?: number; event_type?: string }[],
                jobs: Record<string, Record<string, unknown>[]>, meter: () => boolean = () => true) {
  const ran: string[] = [];
  return {
    ran,
    async query(sql: string) {
      ran.push(sql);
      if (sql.includes('outbox_claim_kinds')) return { rows: events };
      if (sql.includes('push_quota_take')) return { rows: [{ ok: meter() }] };
      const job = /push_job\('([^']+)'\)/.exec(sql);
      if (job) return { rows: jobs[job[1]] ?? [] };
      const message = /push_message_job\('([^']+)'\)/.exec(sql);
      if (message) return { rows: jobs[message[1]] ?? [] };
      return { rows: [] };
    },
  };
}
const job = (recipient: string, tokens: string[]) => tokens.map((token) => ({
  recipient, actor: '01890a5d-ac96-774b-bcce-b30209a00001', by_system: false,
  token, platform: 'android', title: 'عنوان', body: 'نص', target_type: 'property', target_id: 'p1',
}));
const capture = (results: (t: string) => PushResult): PushSender & { sent: string[][] } => {
  const sent: string[][] = [];
  return {
    name: 'capture', sent,
    async send(targets) { sent.push(targets.map((t) => t.token)); return targets.map((t) => results(t.token)); },
  };
};

describe('one delivery round', () => {
  test('with no sender it claims nothing at all: a queue marked sent by nobody is worse than one left alone', async () => {
    const db = fakeDb([{ id: 'e1', aggregate_id: 'n1', created_at: new Date() }], {});
    const heard: string[] = [];
    const out = await deliverPushes(db, null, (l) => heard.push(l));
    assert.deepEqual([out.claimed, out.sent, db.ran.length], [0, 0, 0]);
    assert.match(heard[0], /no push sender/);
  });

  test('sent, stale, nothing-to-send and coalesced each end the event exactly once', async () => {
    const now = new Date();
    const old = new Date(Date.now() - 30 * HOUR);
    const events = [
      { id: 'e-sent', aggregate_id: 'n-sent', created_at: now },
      { id: 'e-old', aggregate_id: 'n-old', created_at: old },
      { id: 'e-none', aggregate_id: 'n-none', created_at: now },
      // Four more for the same recipient. With the first, that is five pushes wanted and a
      // cap of three: three sent, two coalesced away (the notifications stay in the inbox).
      ...[1, 2, 3, 4].map((i) => ({ id: `e-many${i}`, aggregate_id: `n-many${i}`, created_at: now })),
    ];
    const jobs: Record<string, Record<string, unknown>[]> = {
      'n-sent': job('A', ['tok-a']),
      'n-old': job('A', ['tok-a']),
      'n-none': [],
    };
    for (const i of [1, 2, 3, 4]) jobs[`n-many${i}`] = job('A', ['tok-a']);
    const db = fakeDb(events, jobs);
    const sender = capture(() => ({ token: 'tok-a', ok: true }));
    const out = await deliverPushes(db, sender, () => {}, { maxAgeHours: 24, perRecipient: 3 });
    assert.deepEqual(out, { claimed: 7, sent: 3, stale: 1, coalesced: 2, nothing: 1, retried: 0, retired: 0, overCeiling: 0 });
    // THE CEILING IS SPENT ONLY ON A PUSH THAT GOES OUT (mokawlon-a0, 18b): three sends,
    // three takes — not one for each of the seven that were coalesced or stale.
    assert.equal(db.ran.filter((s) => s.includes('push_quota_take')).length, 3);
    // Every claimed event was acknowledged or failed exactly once.
    const acks = db.ran.filter((s) => s.includes('outbox_ack')).length;
    const fails = db.ran.filter((s) => s.includes('outbox_fail')).length;
    assert.equal(acks + fails, events.length);
    assert.equal(sender.sent.length, 3, 'the cap did not hold');
    // The stale one was never sent.
    assert.ok(!db.ran.some((s) => s.includes("push_job('n-old')")));
  });

  test('a dead token is retired and the rest still go; every device refusing leaves the event for next time', async () => {
    const now = new Date();
    const db = fakeDb([
      { id: 'e1', aggregate_id: 'n1', created_at: now },
      { id: 'e2', aggregate_id: 'n2', created_at: now },
    ], { n1: job('A', ['dead-token', 'live-token']), n2: job('B', ['busy-token']) });
    const sender: PushSender = {
      name: 'mixed',
      async send(targets) {
        return targets.map((t) => t.token === 'dead-token'
          ? { token: t.token, ok: false as const, dead: true, why: 'UNREGISTERED' }
          : t.token === 'busy-token'
            ? { token: t.token, ok: false as const, dead: false, why: 'QUOTA_EXCEEDED' }
            : { token: t.token, ok: true as const });
      },
    };
    const out = await deliverPushes(db, sender, () => {});
    assert.deepEqual([out.sent, out.retired, out.retried], [1, 1, 1]);
    assert.ok(db.ran.some((s) => s.includes('push_token_bury') && s.includes('UNREGISTERED')));
    assert.ok(db.ran.some((s) => s.includes('outbox_fail') && s.includes('QUOTA_EXCEEDED')));
    // The event whose only device refused was NOT acknowledged.
    assert.ok(!db.ran.some((s) => s.includes("outbox_ack('e2')")));
  });

  test('a sender that throws leaves the event for the next round, by the kind of failure', async () => {
    const db = fakeDb([{ id: 'e1', aggregate_id: 'n1', created_at: new Date() }], { n1: job('A', ['tok']) });
    const sender: PushSender = { name: 'broken', async send() { throw Object.assign(new Error('x'), { code: 'EAI_AGAIN' }); } };
    const out = await deliverPushes(db, sender, () => {});
    assert.deepEqual([out.sent, out.retried], [0, 1]);
    assert.ok(db.ran.some((s) => s.includes('outbox_fail') && s.includes('EAI_AGAIN')));
  });

  test("a reason with a quote cannot break the worker's own SQL", async () => {
    const db = fakeDb([{ id: 'e1', aggregate_id: 'n1', created_at: new Date() }], { n1: job('A', ['tok']) });
    const sender: PushSender = {
      name: 'quoting',
      async send() { return [{ token: 'tok', ok: false, dead: true, why: "it's gone'; DROP TABLE outbox; --" }]; },
    };
    await deliverPushes(db, sender, () => {});
    const bury = db.ran.find((s) => s.includes('push_token_bury'))!;
    assert.ok(bury.includes("it''s gone''; DROP TABLE outbox; --"), bury);
  });

  test('the development sender reports every token delivered, and says what it would have sent', async () => {
    const heard: string[] = [];
    const sender = logPushSender((l) => heard.push(l));
    const out = await sender.send([{ token: 'abcdef12345', platform: 'ios' }], { title: 'ع', body: 'ن', targetType: null, targetId: null, type: null, notificationId: null, applicationId: null });
    assert.deepEqual(out, [{ token: 'abcdef12345', ok: true }]);
    assert.match(heard[0], /push to ios abcdef12…: ع/);
  });

  test('a notice\'s push names its notice, the event\'s aggregate; a chat message\'s push names none', async () => {
    const now = new Date();
    const db = fakeDb([
      { id: 'e1', aggregate_id: '0197c2a0-0000-7000-8000-0000000000b1', created_at: now },
      { id: 'e2', aggregate_id: '0197c2a0-0000-7000-8000-0000000000b2', created_at: now, event_type: 'message.created' },
    ], { '0197c2a0-0000-7000-8000-0000000000b1': job('A', ['tok-a']), '0197c2a0-0000-7000-8000-0000000000b2': job('B', ['tok-b']) });
    const messages: { notificationId: string | null; type: string | null }[] = [];
    const s: PushSender = { name: 'capture', async send(targets, message) { messages.push(message); return targets.map((t) => ({ token: t.token, ok: true as const })); } };
    const out = await deliverPushes(db, s, () => {});
    assert.equal(out.sent, 2);
    assert.deepEqual(messages.map((m) => [m.type, m.notificationId]), [[null, '0197c2a0-0000-7000-8000-0000000000b1'], ['newMessage', null]]);
  });

  test('a notice about an offer names the offer in its push (0537); one about none, and a chat message, name none', async () => {
    const now = new Date();
    const OFFER = '0197c2a0-0000-7000-8000-0000000000c1';
    const db = fakeDb([
      { id: 'e1', aggregate_id: 'n-offer', created_at: now },
      { id: 'e2', aggregate_id: 'n-project', created_at: now },
      { id: 'e3', aggregate_id: 'm-chat', created_at: now, event_type: 'message.created' },
    ], {
      'n-offer': job('A', ['tok-offer']).map((r) => ({ ...r, application_id: OFFER })),
      'n-project': job('B', ['tok-project']).map((r) => ({ ...r, application_id: null })),
      // A chat message's job comes from `push_message_job`, which has no such column at all.
      'm-chat': job('C', ['tok-chat']),
    });
    const offerOf = new Map<string, string | null>();
    const s: PushSender = { name: 'capture', async send(targets, message) { offerOf.set(targets[0]!.token, message.applicationId); return targets.map((t) => ({ token: t.token, ok: true as const })); } };
    const out = await deliverPushes(db, s, () => {});
    assert.equal(out.sent, 3);
    assert.deepEqual([offerOf.get('tok-offer'), offerOf.get('tok-project'), offerOf.get('tok-chat')], [OFFER, null, null]);
  });

  test('a retry does not charge the ceiling again: only an event\'s first attempt takes it', async () => {
    const now = new Date();
    const db = fakeDb([{ id: 'e1', aggregate_id: 'n1', created_at: now, attempts: 3 }], { n1: job('A', ['tok']) });
    const out = await deliverPushes(db, capture(() => ({ token: 'tok', ok: true })), () => {});
    assert.equal(out.sent, 1);
    assert.equal(db.ran.filter((s) => s.includes('push_quota_take')).length, 0, 'a retry charged the ceiling');
  });

  test('an actor at its ceiling: the event is finished unsent, and nothing is sent', async () => {
    const db = fakeDb([{ id: 'e1', aggregate_id: 'n1', created_at: new Date(), attempts: 1 }], { n1: job('A', ['tok']) }, () => false);
    const s = capture(() => ({ token: 'tok', ok: true }));
    const out = await deliverPushes(db, s, () => {});
    assert.deepEqual([out.overCeiling, out.sent], [1, 0]);
    assert.equal(s.sent.length, 0);
    assert.ok(db.ran.some((q) => q.includes("outbox_ack('e1')")));
  });
});
