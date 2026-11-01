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
import { openConnection, reasonWithoutSecrets, StartupRefused, APP_ROLE } from '../../core/src/connection.ts';
import { describeRejection } from '../../core/src/errors.ts';

interface FakePool {
  ended: boolean;
  errorListeners: ((err: unknown) => void)[];
  query(sql: string): Promise<{ rows: Record<string, unknown>[] }>;
  end(): Promise<void>;
  on(event: 'error', listener: (err: unknown) => void): FakePool;
}

/** A pool that answers the two startup checks with what it is told, and records `end()`. */
function fakePool(answers: { who?: unknown; statement_timeout?: string; idle?: string; jit?: string; scs?: string; datestyle?: string; timezone?: string; raw?: Error }): FakePool {
  const pool: FakePool = {
    ended: false,
    async query(sql) {
      if (answers.raw) throw answers.raw;
      if (sql.includes('current_user')) return { rows: [{ who: answers.who ?? APP_ROLE }] };
      return { rows: [{
        statement_timeout: answers.statement_timeout ?? '15s',
        idle_in_transaction_session_timeout: answers.idle ?? '30s',
        jit: answers.jit ?? 'off',
        standard_conforming_strings: answers.scs ?? 'on',
        datestyle: answers.datestyle ?? 'ISO, MDY',
        timezone: answers.timezone ?? 'UTC',
      }] };
    },
    async end() { pool.ended = true; },
    errorListeners: [],
    on(_event, listener) { pool.errorListeners.push(listener); return pool; },
  };
  return pool;
}

describe('openConnection ends the pool whenever it refuses', () => {
  const URL = 'postgres://someone:not-a-password@db.invalid/x';

  for (const [name, answers] of [
    ['the wrong role', { who: 'mokawlon_owner' }],
    ['a session with no statement limit', { statement_timeout: '0' }],
    ['a session with JIT on (rev, batch B)', { jit: 'on' }],
    ['a session with standard strings off (the review of W-7c, N1)', { scs: 'off' }],
    ["a session printing instants in SQL's DateStyle (rev11, F1's set, F-b)", { datestyle: 'SQL, DMY' }],
    ['a session printing instants in Riyadh time (rev11, F-b)', { timezone: 'Asia/Riyadh' }],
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

  test("Connection.tx lends the POOL's own connections for a transaction, and is absent without them", async () => {
    // Without a lender a writer must find no `tx` at all, rather than a transaction run
    // on whatever connection `query` happens to pick (actor.ts).
    assert.equal((await openConnection(URL, () => fakePool({}))).tx, undefined);
    let lent = 0;
    const client = { query: async () => ({ rows: [] }), release: () => {} };
    const lending = Object.assign(fakePool({}), { connect: async () => { lent++; return client; } });
    const { tx } = await openConnection(URL, () => lending);
    assert.ok(tx, 'a pool that can lend a connection offered no tx');
    assert.equal(await tx.connect(), client);
    assert.equal(lent, 1);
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
  // an escaped password matches none of the forms the scrub knew. Two more rounds
  // recognised reshapings and 2f measured more each time, so the boundary is now an
  // ALLOWLIST — only a message and known scalar fields reach the text, and the text
  // is scrubbed. These cases span every round; the text-layer ones are the Error
  // message, the plain object's message and code, the lower-case escape and the
  // AggregateError, since those carry the password in text the allowlist admits.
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
      return { query: async () => { throw reject; }, end: async () => {}, on: () => undefined };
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
    // A JSON body carried as a string, as HTTP and database client wrappers do: the
    // password escaped once inside the body and again on serialising — a form no list
    // of encodings anticipates. `body` is not a field the allowlist carries, so it
    // never reaches the text at all.
    ['a JSON body carried as a string — the password escaped twice', { body: JSON.stringify({ password: PW }) }, 'query'],
    // And the fields the allowlist DOES carry, which the text scrub must clean.
    ['a plain object whose message holds the password', { message: `auth failed for ${PW}` }, 'factory'],
    ['a known scalar field holding the password', { code: PW, port: 5432 }, 'query'],
  ] as const) {
    test(`${name}: refused, and no form of the password survives`, async () => {
      await assert.rejects(refusal(reject, at), (err: unknown) => {
        assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
        assert.ok(clean(err.message), `a form of the password survived: ${JSON.stringify(err.message)}`);
        return true;
      });
    });
  }

  test('a Symbol described with the password — not a string, so not described', async () => {
    // `describeRejection` would print it as `Symbol(<description>)`. The allowlist
    // admits strings, Errors and known scalar fields, and a Symbol is none of them.
    await assert.rejects(refusal(Symbol(PW), 'factory'), (err: unknown) =>
      err instanceof StartupRefused && clean(err.message));
  });

  test('a value that throws when read is refused, not rethrown — the boundary says less', async () => {
    const hostile = new Proxy({}, { get() { throw new Error(`trap ${PW}`); }, ownKeys() { throw new Error('no'); } });
    await assert.rejects(refusal(hostile, 'factory'), (err: unknown) => err instanceof StartupRefused && clean(err.message));
  });

  test('a url that does not parse withholds the reason rather than guessing what is secret', () => {
    // Asked of the function directly: `openConnection` now refuses such a URL as
    // `config` before anything can fail, so this branch is reached only by a caller
    // that describes a rejection itself — and it must still say less, not guess.
    const bad = `not a url ${PW}`;
    const reason = reasonWithoutSecrets({ echo: bad }, bad);
    assert.ok(clean(reason) && /withheld/.test(reason), `reason: ${reason}`);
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

  /**
   * Whether the password can be rebuilt from a message.
   *
   * MAXIMALLY SENSITIVE, because a detector's blindness reads as a clean result.
   * It parses any JSON in the message and flattens EVERY string and number leaf in
   * document order — index keys sorted, other keys and nulls skipped — twice: numbers
   * read as character codes, and numbers read as digits. A reshaping that survives
   * in any order-preserving form shows up in one of them. The first version keyed on
   * "every key is an index" and put a space for a null, and 2f's array-like with a
   * `length` key and characters interleaved with nulls both walked straight past it —
   * which the control below caught.
   */
  function rebuilds(message: string): boolean {
    if (message.includes(MARK)) return true;
    const at = message.search(/[{[]/);
    if (at < 0) return false;
    let value: unknown;
    try { value = JSON.parse(message.slice(at)); } catch { return false; }
    let asCodes = '';
    let asDigits = '';
    const walk = (x: unknown): void => {
      if (typeof x === 'string') { asCodes += x; asDigits += x; return; }
      if (typeof x === 'number') { asCodes += String.fromCharCode(x); asDigits += String(x); return; }
      if (x === null || typeof x !== 'object') return;
      const keys = Object.keys(x);
      const indexed = keys.filter((k) => /^\d+$/.test(k)).sort((a, b) => Number(a) - Number(b));
      const ordered = indexed.length > 0 ? [...indexed, ...keys.filter((k) => !/^\d+$/.test(k))] : keys;
      for (const k of ordered) walk((x as Record<string, unknown>)[k]);
    };
    walk(value);
    return asCodes.includes(MARK) || asDigits.includes(MARK);
  }

  const bytes = Buffer.from(PW);
  const forms: ReadonlyArray<readonly [string, unknown]> = [
    ['a Buffer', { raw: bytes }],
    ['a Uint8Array', { raw: new Uint8Array(bytes) }],
    ['a String object', { pw: new String(PW) }],
    ['an array of characters', { pw: [...PW] }],
    ['an index-keyed object of characters', { pw: Object.fromEntries([...PW].map((c, i) => [String(i), c])) }],
    ['an array of character codes', { pw: [...PW].map((c) => c.charCodeAt(0)) }],
    // The three `mokawlon-2f` measured leaking past the recognisers, and the reason
    // the boundary became an allowlist: each evaded one specific clause.
    ['an array-like with a length key', { pw: { ...Object.fromEntries([...PW].map((c, i) => [String(i), c])), length: PW.length } }],
    ['a chunked array', { pw: [[...PW.slice(0, 11)], [...PW.slice(11)]] }],
    ['characters interleaved with nulls', { pw: [...PW].flatMap((c) => [c, null]) }],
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

  test('NO STRUCTURE SURVIVES — whatever encoding the bytes are in', async () => {
    // The allowlist's promise, asserted directly rather than through a detector that
    // would have to decode every encoding there is: UTF-16 puts a zero byte between
    // every character and spells nothing element by element. Not one field of a
    // payload that is not a known scalar reaches the message.
    for (const payload of [
      { raw: Buffer.from(PW, 'utf16le') },
      { raw: new Uint8Array(Buffer.from(PW)), note: { nested: [PW] } },
      { config: { connectionString: url }, detail: [url] },
    ]) {
      await assert.rejects(openConnection(url, () => { throw payload; }), (err: unknown) => {
        assert.ok(err instanceof StartupRefused);
        assert.ok(!/[{[]/.test(err.message), `structure reached the message: ${err.message}`);
        return true;
      });
    }
  });

  test('a field the allowlist does not carry is absent — even holding the password transformed', async () => {
    // The FIELD allowlist needs a fixture the text scrub cannot clean on its own.
    // Every other fixture here carries the password contiguously, which the text
    // scrub removes whether or not the allowlist exists — so widening the allowlist
    // to every key passed all of them. A transformed password can tell: base64 and
    // reversal defeat any scrub over text, and only the allowlist keeps them out.
    // Paired with 'a known scalar field holding the password' above, both
    // directions are pinned: an allowed field is scrubbed, a disallowed one is
    // absent. (`mokawlon-2f`, who measured the widened allowlist passing 33 of 33.)
    const b64 = Buffer.from(PW).toString('base64');
    const reversed = [...PW].reverse().join('');
    await assert.rejects(openConnection(url, () => { throw { hint: b64, detail: reversed, code: 'E_KEPT' }; }),
      (err: unknown) => {
        assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
        assert.ok(!err.message.includes(b64), `a base64 password reached the refusal: ${err.message}`);
        assert.ok(!err.message.includes(reversed), `a reversed password reached the refusal: ${err.message}`);
        assert.ok(err.message.includes('E_KEPT'), 'control: the known field beside them should still survive');
        return true;
      });
  });

  test('an Error with no message still gives its known fields — outer, and each inner error', async () => {
    // `pg` refusing every address a hostname resolved to is an AggregateError with
    // an empty message. When the inner errors' messages are empty too, the reason
    // used to be the bare class name, "AggregateError", while every inner error
    // still carried its code, address and port. The field harvest only ran for plain
    // objects — the shape that does not occur. (`mokawlon-3a`.)
    const inner = () => Object.assign(new Error(''), { code: 'ECONNREFUSED', address: '10.0.0.5', port: 5432 });
    await assert.rejects(openConnection(url, () => { throw new AggregateError([inner(), inner()], ''); }),
      (err: unknown) => err instanceof StartupRefused
        && /ECONNREFUSED/.test(err.message) && /10\.0\.0\.5/.test(err.message) && /5432/.test(err.message));
    const outer = Object.assign(new Error(''), { code: 'ENOTFOUND', syscall: 'getaddrinfo' });
    await assert.rejects(openConnection(url, () => { throw outer; }),
      (err: unknown) => err instanceof StartupRefused && /ENOTFOUND/.test(err.message) && /getaddrinfo/.test(err.message));
    // And a field harvested this way is still scrubbed.
    const leaky = Object.assign(new Error(''), { code: PW });
    await assert.rejects(openConnection(url, () => { throw leaky; }),
      (err: unknown) => err instanceof StartupRefused && !err.message.includes(MARK));
  });

  test('CONTROL — what a refusal needs survives: a message, and the known scalar fields', async () => {
    // Without this, a boundary that printed nothing at all would pass every test above.
    await assert.rejects(
      openConnection(url, () => { throw { message: 'connection reset', code: 'ECONNRESET', syscall: 'read', address: '10.8.0.2', port: 6432 }; }),
      (err: unknown) => err instanceof StartupRefused
        && ['connection reset', 'ECONNRESET', 'read', '10.8.0.2', '6432'].every((part) => err.message.includes(part)));
  });
});

describe('a refusal says what KIND it is, and its reason class comes from the rejection', () => {
  // A printer whose logs may leave the host must not print the locator, and only
  // the "unreachable" refusal can carry one — the role and limits refusals name a
  // role and a setting, never a host. So the refusal says which it is. And the
  // reason class is read from the REJECTION, not from the formed message: `pg`'s
  // DatabaseError puts no SQLSTATE in its message, so a failed password has no code
  // in its text at all. (`mokawlon-e6`, `mokawlon-2f`.)
  const MARK = '7731940286';
  const PW = `${MARK}"q\\u/o%t\nw${MARK}`;
  const url = `postgres://app:${encodeURIComponent(PW)}@127.0.0.1:1/mokawlon_staging`;
  const refusedWith = async (p: Promise<unknown>) => {
    try { await p; } catch (err) { return err; }
    throw new Error('expected a refusal');
  };

  test('no URL is a config refusal', async () => {
    const err = await refusedWith(openConnection(undefined, () => fakePool({})));
    assert.ok(err instanceof StartupRefused && err.kind === 'config', `kind: ${(err as StartupRefused).kind}`);
  });

  test('a URL that does not parse is a config refusal, made before any pool, and the value is not printed', async () => {
    // It was refused as 'unreachable' — the message said the parse failed while the
    // kind said the network did, and the kind is what a reader acts on: retry and
    // check the network, when the fix is editing a variable. (`mokawlon-3a`.)
    for (const bad of [`not a url ${PW}`, `postgres://app:${encodeURIComponent(PW)}@db.internal:notaport/x`]) {
      let made = 0;
      const err = await refusedWith(openConnection(bad, () => { made += 1; return fakePool({}); }));
      assert.ok(err instanceof StartupRefused && err.kind === 'config', `kind: ${(err as StartupRefused).kind}`);
      assert.equal(made, 0, 'a pool was made for a URL that does not parse');
      assert.ok(!err.message.includes(MARK), `the refusal printed the value: ${err.message}`);
    }
  });

  test('a URL that leaves pg to fill in a host, a user or a database is a config refusal — no silent fallback', async () => {
    // Given no host, user or database, pg reads PGHOST, PGUSER and PGDATABASE and then
    // defaults to localhost as the OS user: a database nobody chose. Refusing only an
    // ABSENT url left that open for a present one — `mokawlon-3a` measured
    // 'htp:/broken', which parses as a URL, connecting to 127.0.0.1:5432.
    //
    // EACH CASE PINS ITS REASON, not only its kind. A URL cannot name a user without
    // a host, so every host-less case is ALSO user-less, and a kind-only table stayed
    // green with the host check deleted — and with the protocol check deleted, since
    // 'htp:/broken' has no host either. The reason is what tells the operator which
    // part to fix, and a complete URL with the wrong protocol is what isolates that check.
    for (const [why, bad, reason] of [
      ['not a postgres URL, and no host', 'htp:/broken', /is not a postgres:\/\/ URL/],
      ['not a postgres URL, otherwise complete', 'mysql://app:pw@db.internal/mokawlon', /is not a postgres:\/\/ URL/],
      ['no host', 'postgres:///mokawlon', /names no host/],
      ['no user', 'postgres://db.internal/mokawlon', /names no user/],
      ['no database', 'postgres://app:pw@db.internal', /names no database/],
      ['no database, a bare slash', 'postgres://app:pw@db.internal/', /names no database/],
    ] as const) {
      let made = 0;
      const err = await refusedWith(openConnection(bad, () => { made += 1; return fakePool({}); }));
      assert.ok(err instanceof StartupRefused && err.kind === 'config', `${why}: kind ${(err as StartupRefused).kind}`);
      assert.match(err.message, reason, `${why}: the refusal gave another reason`);
      assert.equal(made, 0, `${why}: a pool was made`);
    }
  });

  test('CONTROL — a URL naming protocol, host, user and database reaches the pool', async () => {
    for (const good of [url, 'postgresql://app@[::1]:5432/db?options=-c%20statement_timeout%3D15000']) {
      let made = 0;
      const { close } = await openConnection(good, () => { made += 1; return fakePool({}); });
      await close();
      assert.equal(made, 1, `a complete URL was refused before its pool: ${good}`);
    }
  });

  test('the wrong role, and a missing limit, say so', async () => {
    const role = await refusedWith(openConnection(url, () => fakePool({ who: 'mokawlon_owner' })));
    assert.ok(role instanceof StartupRefused && role.kind === 'role');
    const limits = await refusedWith(openConnection(url, () => fakePool({ statement_timeout: '0' })));
    assert.ok(limits instanceof StartupRefused && limits.kind === 'limits');
  });

  test('JIT ON IS REFUSED like a missing limit, naming where it is set — and anything but "off" counts as on (rev, batch B)', async () => {
    for (const jit of ['on', '']) {
      const err = await refusedWith(openConnection(url, () => fakePool({ jit })));
      assert.ok(err instanceof StartupRefused && err.kind === 'limits', `jit ${String(jit)} was not refused as a limit`);
      assert.match(err.message, /bootstrap\.sql/);
      // The remedy, verbatim: the statement the mutation round ran as superuser to restore the role,
      // after which every test that had refused went green again (rev, batch J).
      assert.ok(err.message.includes('ALTER ROLE mokawlon_app SET jit = off;'), 'the refusal does not name its remedy');
      // Run in the topology that motivated it (a stand-in reviewer's F2, batch J): the statement
      // reaches a session when it starts, and pgbouncer hands back the server connection it holds —
      // so the remedy names who can run it and what makes new server connections.
      // No database for psql (N1e): ALTER ROLE is cluster-wide, so the line runs on any box and names none.
      assert.ok(err.message.includes('(sudo -u postgres psql):'), err.message);
      assert.ok(!err.message.includes('psql -d'), 'psql is given a database again');
      assert.match(err.message, /RECONNECT mokawlon/);
      assert.ok(!/may alter it/.test(err.message), 'the old wording named nobody who could');
    }
    // The control: the same pool with JIT off opens.
    const { close } = await openConnection(url, () => fakePool({ jit: 'off' }));
    await close();
  });

  test('an unreachable database carries its reason class, read from the rejection', async () => {
    // pg's DatabaseError: the code is a property, and not in the message.
    const auth = Object.assign(new Error('password authentication failed for user "app"'), { code: '28P01' });
    const err = await refusedWith(openConnection(url, () => fakePool({ raw: auth })));
    assert.ok(err instanceof StartupRefused && err.kind === 'unreachable');
    assert.equal(err.reasonClass, '28P01');
    assert.ok(!err.message.includes('28P01'), 'control: the class really is absent from the message');
  });

  test("an AggregateError's class comes from its inner errors when it has none of its own", async () => {
    const inner = () => Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), { code: 'ECONNREFUSED' });
    const err = await refusedWith(openConnection(url, () => { throw new AggregateError([inner(), inner()], ''); }));
    assert.ok(err instanceof StartupRefused && err.reasonClass === 'ECONNREFUSED', `class: ${(err as StartupRefused).reasonClass}`);
  });

  test('a reason class holding the password is withheld — it is printed where the message is not', async () => {
    const err = await refusedWith(openConnection(url, () => fakePool({ raw: Object.assign(new Error('x'), { code: PW }) })));
    assert.ok(err instanceof StartupRefused);
    assert.ok(!String(err.reasonClass).includes(MARK), `the class leaked: ${err.reasonClass}`);
  });

  test('a code that is not SHAPED like a code is not a class — the field exists to say what without where', async () => {
    // `mokawlon-2f`: the class was admitted if it held no known form of the
    // password, so a `code` carrying free text brought the host straight through the
    // one field built for the locator-free printer — and a base64 or reversed
    // password came through too. Real codes have a shape; the shape is admitted.
    const b64 = Buffer.from(PW).toString('base64');
    const reversed = [...PW].reverse().join('');
    for (const code of [b64, reversed, 'could not reach db.internal:5432', 'econnrefused', 'E', 'ERR_']) {
      const err = await refusedWith(openConnection(url, () => fakePool({ raw: Object.assign(new Error('x'), { code }) })));
      assert.ok(err instanceof StartupRefused);
      assert.equal(err.reasonClass, undefined, `a code shaped like ${JSON.stringify(code)} was admitted as a class`);
    }
  });

  test('CONTROL — real codes are admitted as their class', async () => {
    for (const code of ['28P01', '57P01', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ERR_SOCKET_CLOSED']) {
      const err = await refusedWith(openConnection(url, () => fakePool({ raw: Object.assign(new Error('x'), { code }) })));
      assert.ok(err instanceof StartupRefused && err.reasonClass === code, `${code} was not admitted: ${(err as StartupRefused).reasonClass}`);
    }
  });

  test('a password that happens to be shaped like a code is still withheld by the scrub', async () => {
    const coded = 'postgres://app:ZX9Q4@127.0.0.1:1/db';
    const err = await refusedWith(openConnection(coded, () => fakePool({ raw: Object.assign(new Error('x'), { code: 'ZX9Q4' }) })));
    assert.ok(err instanceof StartupRefused);
    assert.notEqual(err.reasonClass, 'ZX9Q4', 'a five-character password passed the shape and was published as the class');
  });

  test('no code at all is no class, not an invented one', async () => {
    const err = await refusedWith(openConnection(url, () => fakePool({ raw: new Error('boom') })));
    assert.ok(err instanceof StartupRefused && err.reasonClass === undefined);
  });
});

describe('a connection lost while idle is heard, reported through the boundary, and never rethrown', () => {
  // The real-database half — a backend actually terminated under the pool — is in
  // entrypoint.db.test.ts. These pin what the listener does with what it hears.
  const MARK = '7731940286';
  const PW = `${MARK}"q\\u/o%t\nw${MARK}`;
  const url = `postgres://app:${encodeURIComponent(PW)}@127.0.0.1:1/mokawlon_staging`;

  test('openConnection attaches exactly one error listener to the pool it opens', async () => {
    const pool = fakePool({});
    await openConnection(url, () => pool);
    assert.equal(pool.errorListeners.length, 1, `listeners attached: ${pool.errorListeners.length}`);
  });

  test("the report is scrubbed like a refusal: no password, and the class by its shape", async () => {
    const pool = fakePool({});
    const heard: { reason: string; reasonClass: string | undefined }[] = [];
    await openConnection(url, () => pool, (failure) => { heard.push(failure); });
    pool.errorListeners[0]!(Object.assign(new Error(`terminating connection for ${url}`), { code: '57P01' }));
    assert.equal(heard.length, 1);
    assert.ok(!heard[0]!.reason.includes(MARK), `the idle report carried the password: ${heard[0]!.reason}`);
    assert.equal(heard[0]!.reasonClass, '57P01');
  });

  test('with no reporter, and with a reporter that throws, the listener itself never throws', async () => {
    const quiet = fakePool({});
    await openConnection(url, () => quiet);
    assert.doesNotThrow(() => quiet.errorListeners[0]!(new Error('connection reset')));
    const loud = fakePool({});
    await openConnection(url, () => loud, () => { throw new Error('the reporter broke'); });
    assert.doesNotThrow(() => loud.errorListeners[0]!(new Error('connection reset')));
  });
});
