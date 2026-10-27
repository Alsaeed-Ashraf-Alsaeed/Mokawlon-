// منصة مقاولون — W-8i without a database: the badge's `?muted=` is the enum's names, comma-joined, and nothing else.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MUTED_QUERY, mutedFrom } from '../src/notification-routes.ts';
import { NOTIFICATION_TYPES } from '../../core/src/notifications.ts';

const PATTERN = new RegExp(MUTED_QUERY.properties.muted.pattern, 'u');

describe('W-8i: `muted` names notification types and nothing else', () => {
  test('every type alone, all of them joined, and the empty value pass', () => {
    for (const t of NOTIFICATION_TYPES) assert.ok(PATTERN.test(t), t);
    assert.ok(PATTERN.test(NOTIFICATION_TYPES.join(',')));
    assert.ok(PATTERN.test(''));
    assert.ok(NOTIFICATION_TYPES.join(',').length <= MUTED_QUERY.properties.muted.maxLength, 'all of them do not fit');
  });

  test('a name outside the list, a prefix or an extension of one, a case change, a space or a stray comma do not', () => {
    for (const bad of ['notAType', 'system,', ',system', 'system,,newRating', 'system newRating', ' system', 'System',
      'syste', 'systems', 'newRatingx', 'system;newRating']) {
      assert.ok(!PATTERN.test(bad), bad);
    }
    assert.equal(MUTED_QUERY.additionalProperties, false, 'another key would be stripped, not refused');
  });

  test('the names a request gave, in its order; none for an absent or empty value', () => {
    assert.deepEqual(mutedFrom({ muted: 'system,newRating' }), ['system', 'newRating']);
    assert.deepEqual(mutedFrom({ muted: '' }), []);
    assert.deepEqual(mutedFrom({}), []);
    assert.deepEqual(mutedFrom(undefined), []);
  });
});
