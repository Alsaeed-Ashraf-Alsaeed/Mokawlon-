'use strict';

/**
 * The parts of the Wathq integration that can be checked without an API key.
 *
 * The network call itself is unverified — nobody here has a Wathq account — so
 * everything around it is tested instead: the Arabic name matching, the status
 * reading, and the tolerant field lookup. Those are where the damage would be.
 *
 * A false *negative* in name matching costs a human review. A false *positive*
 * hands somebody else's commercial registration a verified badge. The tests
 * below are weighted accordingly.
 *
 * Run: node --test backend/rules-tests/wathq.test.js
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');

const wathq = require('../functions/wathq');

describe('Arabic folding matches the Flutter app', () => {
  test('alef forms, taa marbuta and alef maqsura fold', () => {
    // Must agree with `normalizeArabic` in lib/data/arabic_text.dart, or a name
    // the app treats as equal is refused here.
    assert.strictEqual(wathq.foldArabic('أحمد'), wathq.foldArabic('احمد'));
    assert.strictEqual(wathq.foldArabic('صيانة'), wathq.foldArabic('صيانه'));
    assert.strictEqual(wathq.foldArabic('مبنى'), wathq.foldArabic('مبني'));
  });

  test('hamza carriers fold', () => {
    assert.strictEqual(wathq.foldArabic('كهربائي'), wathq.foldArabic('كهربايي'));
  });

  test('harakat and tatweel are dropped', () => {
    assert.strictEqual(wathq.foldArabic('مُقَاوِل'), wathq.foldArabic('مقاول'));
    assert.strictEqual(wathq.foldArabic('كهربـــائي'), wathq.foldArabic('كهربائي'));
  });
});

describe('name tokens', () => {
  test('legal boilerplate is stripped', () => {
    // A registry name carries a legal form an app name never does.
    const tokens = wathq.nameTokens('مؤسسة عبدالله محمد للمقاولات العامة');
    assert.ok(tokens.includes('عبدالله'));
    assert.ok(tokens.includes('محمد'));
    assert.ok(!tokens.includes('مؤسسه'));
    assert.ok(!tokens.includes('للمقاولات'));
  });

  test('single letters and latin noise are dropped', () => {
    assert.deepStrictEqual(wathq.nameTokens('و ا LLC 123'), []);
  });

  test('an empty name yields no tokens', () => {
    assert.deepStrictEqual(wathq.nameTokens(''), []);
    assert.deepStrictEqual(wathq.nameTokens(null), []);
  });
});

describe('namesAgree — the false-positive boundary', () => {
  test('a person\'s name inside a registry name agrees', () => {
    // The ordinary genuine case. Demanding equality would refuse nearly every
    // real contractor.
    assert.strictEqual(
      wathq.namesAgree('عبدالله محمد', 'مؤسسة عبدالله محمد للمقاولات العامة'),
      true,
    );
  });

  test('spelling variation still agrees', () => {
    assert.strictEqual(
      wathq.namesAgree('عبد الله احمد', 'مؤسسة عبد اللّه أحمد للمقاولات'),
      true,
    );
  });

  test('a DIFFERENT person does not agree', () => {
    // The attack: photograph a competitor's certificate and type their number.
    assert.strictEqual(
      wathq.namesAgree('سعد الغامدي', 'مؤسسة عبدالله محمد للمقاولات العامة'),
      false,
    );
  });

  test('one shared common name is not identification', () => {
    // "محمد" appears in a large fraction of Saudi business names. A single
    // token match must never be enough to award a badge.
    assert.strictEqual(
      wathq.namesAgree('محمد', 'مؤسسة محمد عبدالعزيز للمقاولات'),
      false,
    );
  });

  test('a partial match does not agree', () => {
    // Every distinctive word the person gave must be present.
    assert.strictEqual(
      wathq.namesAgree('عبدالله محمد الشهري', 'مؤسسة عبدالله محمد للمقاولات'),
      false,
    );
  });

  test('empty input never agrees', () => {
    assert.strictEqual(wathq.namesAgree('', 'مؤسسة عبدالله'), false);
    assert.strictEqual(wathq.namesAgree('عبدالله محمد', ''), false);
  });
});

describe('status reading', () => {
  test('active spellings read as active', () => {
    for (const s of ['نشط', 'قائم', 'سارية', 'Active', 'valid']) {
      assert.strictEqual(wathq.looksActive(s), true, s);
    }
    assert.strictEqual(wathq.looksActive(true), true);
  });

  test('anything else reads as not active', () => {
    assert.strictEqual(wathq.looksActive('ملغي'), false);
    assert.strictEqual(wathq.looksActive('cancelled'), false);
    assert.strictEqual(wathq.looksActive(false), false);
  });

  test('an ABSENT status is unknown, never "inactive"', () => {
    // This distinction decides whether a contractor is auto-rejected. An
    // unreadable status must escalate to a human, not refuse them.
    assert.strictEqual(wathq.looksActive(undefined), undefined);
    assert.strictEqual(wathq.looksActive(''), undefined);
    assert.strictEqual(wathq.looksActive(null), undefined);
  });

  test('an UNREADABLE status is unknown too, even carrying نشط', () => {
    // The same principle as above, for the shapes the real service is most
    // likely to send. `statusPaths` reaches a nested object through its bare
    // `'status'` fallback, and `String({…})` is '[object Object]' — which
    // matches no active word and used to read as a refusal. A contractor whose
    // registration is live must not be rejected because we could not parse the
    // field naming it live.
    assert.strictEqual(wathq.looksActive({id: 1, nameAr: 'نشط'}), undefined);
    assert.strictEqual(wathq.looksActive([{name: 'نشط'}]), undefined);
    assert.strictEqual(wathq.looksActive(1), undefined);
    assert.strictEqual(wathq.looksActive(0), undefined);
  });
});

describe('rejection policy', () => {
  test('a 404 is not believed until the endpoint is confirmed', () => {
    // `crPath` is a documented guess. A wrong one answers 404 for every
    // contractor alive, so trusting 404 by default turns a misconfiguration
    // into a wave of automatic rejections — the one failure the file's policy
    // forbids outright.
    assert.strictEqual(wathq.DEFAULT_CONFIG.trustNotFound, false);
  });
});

describe('tolerant field lookup', () => {
  test('finds a value at any of the candidate paths', () => {
    assert.strictEqual(wathq.pick({crName: 'x'}, ['crName', 'name']), 'x');
    assert.strictEqual(wathq.pick({data: {name: 'y'}},
      ['crName', 'data.name']), 'y');
  });

  test('returns undefined rather than a falsy value', () => {
    // An empty string must not be mistaken for a present name.
    assert.strictEqual(wathq.pick({name: ''}, ['name']), undefined);
    assert.strictEqual(wathq.pick({}, ['name']), undefined);
  });

  test('does not crash on a null or unexpected shape', () => {
    assert.strictEqual(wathq.pick(null, ['a.b']), undefined);
    assert.strictEqual(wathq.pick({a: 5}, ['a.b']), undefined);
  });
});

describe('describeShape', () => {
  test('reports structure without leaking values', () => {
    // Logged on the first real response so the field mapping can be corrected
    // from a log line — and it must never print the data itself.
    const shape = wathq.describeShape({
      crName: 'مؤسسة عبدالله', status: {name: 'نشط'}, owners: [{id: 123}],
    });
    const text = JSON.stringify(shape);
    assert.ok(text.includes('string'));
    assert.ok(!text.includes('عبدالله'), 'must not leak values');
    assert.ok(!text.includes('123'), 'must not leak values');
  });
});

describe('configuration', () => {
  test('reports not-configured rather than throwing without a key', () => {
    // The whole feature has to be inert until a key exists.
    assert.strictEqual(wathq.isConfigured(), false);
  });

  test('an explicit "disabled" sentinel is recognised as off', () => {
    // The deploy tooling will not ship a function declaring a secret with no
    // value, so "off" has to be expressible as a value. A truthy placeholder
    // would make the function call the registry with a bad key on every
    // submission.
    assert.strictEqual(wathq.DISABLED, 'disabled');
  });
});
