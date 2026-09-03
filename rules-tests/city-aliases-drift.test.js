/**
 * The city alias table exists three times, and this is what keeps the copies
 * honest.
 *
 *   tools/normalize_cities.js               the migration, and the origin
 *   webapp/src/lib/generated/cityAliases.ts the site's read-time fold
 *   functions/city_aliases.js               the notification fan-out's fold
 *
 * Three copies because the three deploy separately and can import from none of
 * each other. That is a fact about the packaging, not a decision worth
 * defending — but a silent disagreement between them is worse than the
 * duplication: whichever copy is behind stops matching a spelling the others
 * do, and the symptom is a contractor who exists, is in the right city, and is
 * notified about nothing.
 *
 * Runs offline — no emulator, no network.
 *
 *   node --test rules-tests/city-aliases-drift.test.js
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const repo = (p) => path.resolve(__dirname, '..', p);
const fns = require(repo('functions/city_aliases.js'));

/** The entries of a TS/JS object literal of string -> string. */
function objectLiteral(source, declaration) {
  const start = source.indexOf(declaration);
  assert.ok(start > 0, `'${declaration}' not found — the file moved`);
  const open = source.indexOf('{', start);
  const close = source.indexOf('};', open);
  assert.ok(open > 0 && close > open, `'${declaration}' is not an object`);

  const out = {};
  for (const line of source.slice(open + 1, close).split('\n')) {
    const m = /^\s*["']([^"']+)["']\s*:\s*["']([^"']+)["']\s*,?\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const webapp = fs.readFileSync(
  repo('webapp/src/lib/generated/cityAliases.ts'), 'utf8');
const migration = fs.readFileSync(repo('tools/normalize_cities.js'), 'utf8');

test('the functions table matches the webapp table', () => {
  assert.deepStrictEqual(
    fns.CITY_ALIASES,
    objectLiteral(webapp, 'export const CITY_ALIASES'),
    'functions/city_aliases.js has drifted from cityAliases.ts');
  assert.deepStrictEqual(
    fns.CITY_ALIASES_UNLISTED,
    objectLiteral(webapp, 'export const CITY_ALIASES_UNLISTED'),
    'the UNLISTED tables disagree');
});

test('both tables match the migration they came from', () => {
  // `normalize_cities.js` is the origin: it is what rewrote the stored values,
  // so a fold the readers apply but it never applied is a fold no document
  // needs, and one it applied that they do not is a document they cannot find.
  const listed = objectLiteral(migration, 'const LISTED');
  const unlisted = objectLiteral(migration, 'const UNLISTED');
  assert.deepStrictEqual(fns.CITY_ALIASES, listed,
    'the alias readers disagree with the migration table');
  assert.deepStrictEqual(fns.CITY_ALIASES_UNLISTED, unlisted,
    'the unlisted readers disagree with the migration table');
});

test('every canonical target is a real city in the Dart source', () => {
  // A fold onto a value that is not in `AllCities.cities` moves a document from
  // one unmatchable spelling to another.
  const dart = fs.readFileSync(repo('mobile-app/lib/data.dart'), 'utf8');
  const start = dart.indexOf('static const cities = ');
  const cities = new Set(
    dart.slice(dart.indexOf('[', start), dart.indexOf('];', start))
      .split('\n')
      .map((l) => /^\s*'(.*)',?\s*$/.exec(l.replace(/\/\/.*$/, '')))
      .filter(Boolean)
      .map((m) => m[1]));

  for (const target of Object.values(fns.CITY_ALIASES)) {
    assert.ok(cities.has(target), `${target} is not in AllCities.cities`);
  }
  // The UNLISTED table is the deliberate exception: neither spelling is in the
  // list, so its *targets* still must be.
  for (const target of Object.values(fns.CITY_ALIASES_UNLISTED)) {
    assert.ok(cities.has(target), `${target} is not in AllCities.cities`);
  }
});

test('no variant is also a canonical city', () => {
  // A key that is itself a listed city would fold real stored values away.
  const dart = fs.readFileSync(repo('mobile-app/lib/data.dart'), 'utf8');
  for (const variant of Object.keys(fns.CITY_ALIASES)) {
    assert.ok(!dart.includes(`'${variant}',`),
      `${variant} is both a variant and a city in data.dart`);
  }
});

test('the sentinel is never a fold target', () => {
  const targets = Object.values(fns.CITY_ALIASES)
    .concat(Object.values(fns.CITY_ALIASES_UNLISTED));
  assert.ok(!targets.includes(fns.ALL_CITIES_SENTINEL),
    'a spelling folds onto the all-cities sentinel');
});
