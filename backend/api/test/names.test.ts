// منصة مقاولون — one rule for a person's name, for both writers of accounts.name (the W-1 round-2 review's Y3): B2
// (updateMe) and A3 (register) take the same names, and count their length as the column counts it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, acceptedName } from '../../core/src/me.ts';
import { register } from '../../core/src/auth.ts';

test('a name has a letter or a digit in it, in any script, and is trimmed', () => {
  const taken: [string, string][] = [
    ['علي', 'علي'], ['  مؤسسة التطبيق  ', 'مؤسسة التطبيق'], ['Ali', 'Ali'], ['٧', '٧'], ['7', '7'], ['ع!', 'ع!'],
  ];
  for (const [raw, want] of taken) assert.equal(acceptedName(raw), want, JSON.stringify(raw));
  // A3 took the first and the fifth (measured by the review); B2 refused them all.
  for (const raw of ['!!!', '...', ' ', '', '​', '​​', '‏', '😀😀', '-_-']) {
    assert.equal(acceptedName(raw), null, JSON.stringify(raw));
  }
});

test('at most LIMITS.text.name characters, counted by code point as the column counts them, not in UTF-16 units', () => {
  assert.equal(LIMITS.text.name, 120);
  const at = 'ع' + '😀'.repeat(119);
  assert.deepEqual([[...at].length, at.length], [120, 239]); // CONTROL: the two counts differ for this name
  assert.equal(acceptedName(at), at);
  assert.equal(acceptedName(at + '😀'), null);
  assert.equal(acceptedName('ع'.repeat(120)), 'ع'.repeat(120));
  assert.equal(acceptedName('ع'.repeat(121)), null);
});

test('register refuses such a name before it reads the ticket: nothing is asked of the database', async () => {
  const asked: string[] = [];
  const tx = {
    query: async (sql: string) => { asked.push(sql); return { rows: [] }; },
    as: async () => {},
  } as unknown as Parameters<typeof register>[0];
  for (const name of ['!!!', '​']) {
    const consents = { terms: 'terms-x', privacy: 'privacy-x' };
    await assert.rejects(register(tx, { signupToken: 't'.repeat(40), role: 'contractor', name, consents, adult: true }), /^Error: name_invalid/, JSON.stringify(name));
  }
  assert.deepEqual(asked, []);
});
