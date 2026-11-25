// منصة مقاولون — the hub's payload parser, without a database (batch 42).
//
// A payload is trusted for WHICH topic woke and nothing more, and one the hub does not
// understand is dropped rather than guessed at: these are the shapes.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { topicOf } from '../src/realtime.ts';

const C = '01890a5d-ac96-774b-bcce-b30209a00001', M = '01890a5d-ac96-774b-bcce-b30209a00002', A = '01890a5d-ac96-774b-bcce-b30209a00003';

describe('a wake names its topic, or is dropped', () => {
  test('the four shapes the database publishes', () => {
    assert.deepEqual(topicOf(JSON.stringify({ t: 'message', conv: C, id: M })), { topic: `conv:${C}`, wake: { t: 'message', conv: C, id: M } });
    assert.deepEqual(topicOf(JSON.stringify({ t: 'read', conv: C, by: A })), { topic: `conv:${C}`, wake: { t: 'read', conv: C, by: A } });
    assert.deepEqual(topicOf(JSON.stringify({ t: 'notification', to: A, id: M })), { topic: `to:${A}`, wake: { t: 'notification', to: A, id: M } });
    // 0520: a deal moved, told to the conversation it is shown in; the payload is the two words and the conversation's id.
    assert.deepEqual(topicOf(JSON.stringify({ t: 'deal', conv: C })), { topic: `conv:${C}`, wake: { t: 'deal', conv: C } });
  });
  test('anything else is null: not JSON, not an object, an unknown kind, a missing or non-uuid id', () => {
    for (const bad of ['', 'x', '[]', '1', 'null', JSON.stringify({ t: 'message', conv: C }), JSON.stringify({ t: 'message', conv: 'not-a-uuid', id: M }),
      JSON.stringify({ t: 'thread', conv: C, id: M }), JSON.stringify({ t: 'notification', to: A }), JSON.stringify({ t: 'read', conv: C }),
      JSON.stringify({ t: 'deal' }), JSON.stringify({ t: 'deal', conv: 'not-a-uuid' }), JSON.stringify({ t: 'deal', to: A })]) {
      assert.equal(topicOf(bad), null, `accepted ${bad}`);
    }
  });
});
