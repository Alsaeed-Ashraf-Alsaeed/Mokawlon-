// منصة مقاولون — `openConnection` ends what it opened whenever it refuses.
//
// Not an error when it fails: a refused start that leaks its pool raises nothing,
// it just holds connections — and on the website, whose startup runs again on
// every development restart, they accumulate. The property worked before this
// file existed and nothing asserted it. (`mokawlon-2f`, who measured it working
// against the real driver before calling it unguarded.)
//
// The pool is a fake handed in through the factory, so every refusal is
// deterministic and needs no network or database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { openConnection, StartupRefused, APP_ROLE } from '../../core/src/connection.ts';
import { describeRejection } from '../../core/src/errors.ts';

interface FakePool {
  ended: boolean;
  query(sql: string): Promise<{ rows: Record<string, unknown>[] }>;
  end(): Promise<void>;
}

/** A pool that answers the two startup checks with what it is told, and records `end()`. */
function fakePool(answers: { who?: unknown; statement_timeout?: string; idle?: string; raw?: Error }): FakePool {
  const pool: FakePool = {
    ended: false,
    async query(sql) {
      if (answers.raw) throw answers.raw;
      if (sql.includes('current_user')) return { rows: [{ who: answers.who ?? APP_ROLE }] };
      return { rows: [{
        statement_timeout: answers.statement_timeout ?? '15s',
        idle_in_transaction_session_timeout: answers.idle ?? '30s',
      }] };
    },
    async end() { pool.ended = true; },
  };
  return pool;
}

describe('openConnection ends the pool whenever it refuses', () => {
  const URL = 'postgres://someone:not-a-password@db.invalid/x';

  for (const [name, answers] of [
    ['the wrong role', { who: 'mokawlon_owner' }],
    ['a session with no statement limit', { statement_timeout: '0' }],
    ['a raw failure from the database', { raw: new Error('connection reset') }],
  ] as const) {
    test(`${name}: refused, and the pool is ended`, async () => {
      const pool = fakePool(answers);
      await assert.rejects(openConnection(URL, () => pool), StartupRefused);
      assert.equal(pool.ended, true, `refused on ${name} and left its pool open`);
    });
  }

  test('a connection that passes is returned OPEN, and close() ends it', async () => {
    // The control: without it, "ended" could be true because every path ends
    // the pool — including the one that is meant to hand it back live.
    const pool = fakePool({});
    const { db, close } = await openConnection(URL, () => pool);
    assert.equal(pool.ended, false, 'a passing connection came back already closed');
    assert.equal((await db.query('SELECT current_user')).rows[0]?.who, APP_ROLE);
    await close();
    assert.equal(pool.ended, true);
  });

  test('a factory that throws is refused too — there is no pool to end', async () => {
    await assert.rejects(openConnection(URL, () => { throw new Error('bad options'); }), (err: unknown) =>
      err instanceof StartupRefused && /could not be reached: bad options/.test(err.message));
  });

  test('no URL is refused before any pool exists', async () => {
    let made = 0;
    await assert.rejects(openConnection(undefined, () => { made += 1; return fakePool({}); }), StartupRefused);
    assert.equal(made, 0, 'a pool was made for an absent URL');
  });
});

describe('a refusal never carries the password — whatever shape the failure takes', () => {
  // `describeRejection` is a TOTALITY function: a rejection that is not an Error
  // becomes every property it has, as JSON. Right for the health probe, wrong at a
  // redaction boundary — `mokawlon-e6` measured three of four shapes printing the
  // password. The first fix scrubbed the DESCRIBER'S OUTPUT, and `mokawlon-2f`
  // measured that leaking too: JSON escapes a quote, a backslash and a newline, and
  // an escaped password matches none of the forms the scrub knew.
  //
  // THE FIXTURE IS THE POINT. The first one, `PW-SENTINEL-8842`, reads the same raw,
  // JSON-escaped and percent-encoded, so no test could tell whether the scrub
  // understood encodings at all. This one differs in every form. And the leak check
  // looks for a DIGIT RUN at both ends: escaping, percent-encoding and a change of
  // case all leave digits alone, so any surviving form of the password contains it.
  const MARK = '7731940286';
  const PW = `${MARK}"q\\u/o%t\nw${MARK}`;
  const enc = encodeURIComponent(PW);
  const url = `postgres://app:${enc}@127.0.0.1:1/mokawlon_staging`;
  const clean = (text: string) => !text.includes(MARK);

  const refusal = (reject: unknown, at: 'factory' | 'query') =>
    openConnection(url, () => {
      if (at === 'factory') throw reject;
      return { query: async () => { throw reject; }, end: async () => {} };
    });

  const cyclic: Record<string, unknown> = { password: PW };
  cyclic.self = cyclic;

  for (const [name, reject, at] of [
    ['the raw password in an object — JSON escapes it', { password: PW }, 'factory'],
    ['the connection string in a nested config', { config: { connectionString: url } }, 'factory'],
    ['a string with the password percent-encoded in lower case', `bad password ${enc.toLowerCase()}`, 'factory'],
    ['an Error whose message holds the raw password', new Error(`auth failed for ${PW}`), 'query'],
    ['an AggregateError whose inner errors hold both forms',
      new AggregateError([new Error(`one ${PW}`), new Error(`two ${enc}`)], ''), 'query'],
    ['the password three objects deep', { a: { b: { c: PW } } }, 'query'],
    ['a cyclic object holding the password', cyclic, 'factory'],
    ['an object whose own toJSON returns the password', { toJSON: () => PW }, 'factory'],
    // The encoding the TEXT layer cannot know: a JSON body carried as a string, as
    // HTTP and database client wrappers do. The password is escaped once inside the
    // body and again when the describer serialises the object — a form no list of
    // encodings anticipates, and the reason the values are scrubbed first.
    ['a JSON body carried as a string — the password escaped twice', { body: JSON.stringify({ password: PW }) }, 'query'],
  ] as const) {
    test(`${name}: refused, and no form of the password survives`, async () => {
      await assert.rejects(refusal(reject, at), (err: unknown) => {
        assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
        assert.ok(clean(err.message), `a form of the password survived: ${JSON.stringify(err.message)}`);
        return true;
      });
    });
  }

  test('a Symbol described with the password — the case only the text layer catches', async () => {
    // The value walk passes non-objects through untouched, and the describer
    // prints a Symbol as `Symbol(<description>)`. So this is the shape that proves
    // the second layer is doing work rather than decoration.
    await assert.rejects(refusal(Symbol(PW), 'factory'), (err: unknown) =>
      err instanceof StartupRefused && clean(err.message));
  });

  test('a value that throws when read is refused, not rethrown — the boundary says less', async () => {
    const hostile = new Proxy({}, { get() { throw new Error(`trap ${PW}`); }, ownKeys() { throw new Error('no'); } });
    await assert.rejects(refusal(hostile, 'factory'), (err: unknown) => err instanceof StartupRefused && clean(err.message));
  });

  test('a url that does not parse withholds the reason rather than guessing what is secret', async () => {
    const bad = `not a url ${PW}`;
    await assert.rejects(openConnection(bad, () => { throw { echo: bad }; }), (err: unknown) =>
      err instanceof StartupRefused && clean(err.message) && /withheld/.test(err.message));
  });

  test('CONTROL — reasons with no secret in them survive the scrub', async () => {
    // Without these, a scrub that deleted the whole reason would pass every test above.
    await assert.rejects(refusal(new Error('connect ECONNREFUSED 127.0.0.1:1'), 'query'),
      (err: unknown) => err instanceof StartupRefused && err.message.includes('connect ECONNREFUSED 127.0.0.1:1'));
    await assert.rejects(refusal({ code: 'ECONNRESET', port: 5432 }, 'factory'),
      (err: unknown) => err instanceof StartupRefused && err.message.includes('ECONNRESET') && err.message.includes('5432'));
  });
});

describe('a password carried as bytes or characters, not as one string', () => {
  // Both scrub layers match CONTIGUOUS text. A password carried as a Buffer, a
  // typed array, a String object or an array of characters is printed element by
  // element, never forms a run, and passes both — `mokawlon-2f` measured it.
  //
  // THE DETECTOR REBUILDS, and is proven to before it is trusted. A check for the
  // digit run alone is blind here: the walk rebuilds a Buffer from its own keys as
  // an index-keyed object, and the bytes arrive one number at a time. That exact
  // blindness produced a false "clean" while this test was being written — a
  // control that saw a Buffer's toJSON array form, used on the index-keyed form.
  const MARK = '7731940286';
  const PW = `${MARK}"q\\u/o%t\nw${MARK}`;
  const url = `postgres://app:${encodeURIComponent(PW)}@127.0.0.1:1/mokawlon_staging`;

  /** Whether the password can be rebuilt from a message: as text, or as an ordered run of char codes or characters. */
  function rebuilds(message: string): boolean {
    if (message.includes(MARK)) return true;
    const at = message.search(/[{[]/);
    if (at < 0) return false;
    let value: unknown;
    try { value = JSON.parse(message.slice(at)); } catch { return false; }
    const seen = (x: unknown): boolean => {
      if (typeof x === 'string') return x.includes(MARK);
      if (x === null || typeof x !== 'object') return false;
      const keys = Object.keys(x);
      if (keys.length > 0 && keys.every((k) => /^\d+$/.test(k))) {
        const run = keys.map(Number).sort((a, b) => a - b).map((k) => {
          const e = (x as Record<number, unknown>)[k];
          return typeof e === 'number' ? String.fromCharCode(e) : typeof e === 'string' ? e : ' ';
        }).join('');
        if (run.includes(MARK)) return true;
      }
      return Object.values(x).some(seen);
    };
    return seen(value);
  }

  const bytes = Buffer.from(PW);
  const forms: ReadonlyArray<readonly [string, unknown]> = [
    ['a Buffer', { raw: bytes }],
    ['a Uint8Array', { raw: new Uint8Array(bytes) }],
    ['a String object', { pw: new String(PW) }],
    ['an array of characters', { pw: [...PW] }],
    ['an index-keyed object of characters', { pw: Object.fromEntries([...PW].map((c, i) => [String(i), c])) }],
    ['an array of character codes', { pw: [...PW].map((c) => c.charCodeAt(0)) }],
  ];

  test('CONTROL — the detector rebuilds every form when nothing scrubs it', () => {
    for (const [name, form] of forms) {
      assert.ok(rebuilds(`reason: ${describeRejection(form)}`),
        `the detector cannot see ${name}, so a clean result would mean nothing`);
    }
    // And the index-keyed shape the walk itself makes of a Buffer.
    const indexed = Object.fromEntries([...bytes].map((b, i) => [String(i), b]));
    assert.ok(rebuilds(`reason: ${JSON.stringify({ raw: indexed })}`), 'the detector cannot see an index-keyed byte object');
  });

  for (const [name, form] of forms) {
    test(`${name}: refused, and the password cannot be rebuilt from the message`, async () => {
      await assert.rejects(openConnection(url, () => { throw form; }), (err: unknown) => {
        assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
        assert.ok(!rebuilds(err.message), `the password can be rebuilt from: ${err.message.slice(0, 160)}`);
        return true;
      });
    });
  }

  test('raw bytes are withheld whole — even in an encoding that spells nothing byte by byte', async () => {
    // UTF-16LE puts a zero byte between every character, so neither the text nor
    // the character-code reading of the sequence spells the password. Only the rule
    // that raw bytes are opaque withholds it, and this asserts that rule's output
    // directly rather than trusting a detector to decode every encoding there is.
    await assert.rejects(openConnection(url, () => { throw { raw: Buffer.from(PW, 'utf16le') }; }),
      (err: unknown) => err instanceof StartupRefused && err.message.includes('"raw":"***"'));
  });

  test('CONTROL — ordinary arrays and numbers in a reason survive', async () => {
    await assert.rejects(openConnection(url, () => { throw { codes: ['ECONNRESET', 'EPIPE'], ports: [5432, 6432] }; }),
      (err: unknown) => err instanceof StartupRefused && /ECONNRESET/.test(err.message) && /6432/.test(err.message));
  });
});
