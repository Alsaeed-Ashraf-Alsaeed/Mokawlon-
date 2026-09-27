// منصة مقاولون — every id a route takes is a uuid, held by VALUE across the whole set (H4i-1c).
//
// The loose `^[0-9a-fA-F-]{36}$` admitted thirty-six hyphens, or thirty-six hex digits with none,
// and died on the uuid cast: a 500 for a signed-in caller on every route that took an id. This walks
// EVERY route's schema — params, querystring, body, headers — as Fastify registers it, finds every
// pattern that admits a canonical uuid, and holds each to the malformed shapes being refused. By
// value, not by spelling: a new route whose id pattern is loose fails here however it is written.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { RouteOptions } from 'fastify';
import { buildServer } from '../src/server.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const CANONICAL = '0192f4c1-7b3e-7cde-8a11-0000000000a1';
/** A uuid's layout with a letter no hex digit is: an id pattern refuses it, a text pattern does not. */
const NOT_HEX = 'g192f4c1-7b3e-7cde-8a11-0000000000a1';
/** Each passes the loose pattern and fails PostgreSQL's uuid cast. */
const MALFORMED: Record<string, string> = {
  'thirty-six hyphens': '-'.repeat(36),
  'thirty-six hex digits, no hyphen': 'a'.repeat(36),
  'a hyphen one place off': '0192f4c17-b3e-7cde-8a11-0000000000a1',
  'hyphens where the digits go': '0192f4c1-7b3e-7cde-8a11-00000000----',
};

/** Every `pattern` in a schema, with where it sits. */
function patterns(node: unknown, at: string, out: Array<{ at: string; pattern: string }>): void {
  if (Array.isArray(node)) { node.forEach((n, i) => patterns(n, `${at}[${i}]`, out)); return; }
  if (node === null || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    if (k === 'pattern' && typeof v === 'string') out.push({ at, pattern: v });
    else patterns(v, `${at}/${k}`, out);
  }
}

describe('an id a route takes is a uuid, or the schema refuses it (H4i-1c)', () => {
  const routes: RouteOptions[] = [];
  const app = buildServer({ probes: [], keys: [], onRoute: (r) => { routes.push(r); } });
  const found: Array<{ at: string; pattern: string }> = [];
  for (const r of routes) {
    const s = (r.schema ?? {}) as Record<string, unknown>;
    for (const part of ['params', 'querystring', 'body', 'headers']) {
      patterns(s[part], `${String(r.method)} ${r.url} ${part}`, found);
    }
  }
  // AN ID PATTERN, by value: it admits a uuid and refuses a non-hex letter where a uuid has a
  // digit. A pattern admitting any letter is TEXT — a name, a catalogue key — which also admits a
  // uuid's characters, and is not an id. Declared limit: an id pattern written to admit every
  // character (`^.{36}$`) would be read as text here and escape.
  const ids = found.filter((p) => { const re = new RegExp(p.pattern, 'u'); return re.test(CANONICAL) && !re.test(NOT_HEX); });

  test('the walk saw the routes and their ids — a floor, so this cannot pass by finding nothing', () => {
    // Measured when written: 225 routes, 128 id patterns (45 spellings replaced, several of them
    // constants shared by many routes). Floors a little under, so a walk that lost its reach fails.
    assert.ok(routes.length >= 200, `only ${routes.length} routes registered`);
    assert.ok(ids.length >= 110, `only ${ids.length} id-shaped patterns found`);
    // And the collector reaches bodies, not only paths: the photo lists' ids and the uploads' ids.
    assert.ok(ids.some((p) => / body\//.test(p.at) && p.at.includes('photos')), 'no photos entry id was walked');
    assert.ok(ids.some((p) => / body\//.test(p.at) && p.at.includes('uploadIds')), 'no uploadIds item was walked');
  });

  test('EVERY id-shaped pattern refuses what the uuid cast would refuse, and takes a uuid in either case', () => {
    const loose: string[] = [];
    for (const { at, pattern } of ids) {
      const re = new RegExp(pattern, 'u');
      for (const [what, bad] of Object.entries(MALFORMED)) if (re.test(bad)) loose.push(`${at}: admits ${what}`);
      if (!re.test(CANONICAL.toUpperCase())) loose.push(`${at}: refuses an upper-case uuid`);
    }
    assert.deepEqual(loose, [], `a loose id pattern:\n  ${loose.join('\n  ')}`);
  });

  test('the shared spelling itself, and a malformed path id answering 400 before any sign-in is asked for', async () => {
    const re = new RegExp(UUID_PATTERN, 'u');
    assert.equal(re.test(CANONICAL), true);
    for (const bad of Object.values(MALFORMED)) assert.equal(re.test(bad), false, bad);
    // Validation runs before the handler, so a malformed id never reaches the guard — or the
    // database behind it. With the loose pattern this answered the sign-in's refusal instead.
    const res = await app.inject({ method: 'GET', url: `/api/v1/me/listings/${'-'.repeat(36)}` });
    assert.deepEqual([res.statusCode, res.json().error.code], [400, 'validation_failed']);
    const ok = await app.inject({ method: 'GET', url: `/api/v1/me/listings/${CANONICAL}` });
    assert.notEqual(ok.statusCode, 400, 'a well-formed id was refused by the schema');
    await app.close();
  });
});
