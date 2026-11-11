// منصة مقاولون — the refusals in `deps.ts`, with no database.
//
// What needs a real one — the entrypoint's deps serving a route, the owner URL
// refused by a real server, the probe watching the routes' handle — is in
// `entrypoint.db.test.ts`. These are the decisions that do not.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { depsFromEnv, moderatorCodeNotice } from '../src/deps.ts';
import { assertAppRole, assertSessionBounds, refuseNonstandardStrings, StartupRefused, APP_ROLE } from '../../core/src/connection.ts';

const as = (who: unknown) => ({ query: async () => ({ rows: who === undefined ? [] : [{ who }] }) });

describe('the role is asserted, and anything else is a refusal', () => {
  test('the app role passes', async () => {
    await assertAppRole(as(APP_ROLE));
  });

  for (const who of ['mokawlon_owner', 'mokawlon_worker', 'mokawlon_ro', 'postgres']) {
    test(`'${who}' is refused, by name`, async () => {
      await assert.rejects(assertAppRole(as(who)), (err: unknown) =>
        err instanceof StartupRefused && err.message.includes(`'${who}'`));
    });
  }

  test('no answer at all is refused — absent is not the app role', async () => {
    await assert.rejects(assertAppRole(as(undefined)), StartupRefused);
  });
});

describe('the environment is not guessed at', () => {
  test('no DATABASE_URL is a refusal, not a pool pointed at pg\'s defaults', async () => {
    await assert.rejects(depsFromEnv({}), (err: unknown) =>
      err instanceof StartupRefused && /DATABASE_URL/.test(err.message));
  });

  test('an unreachable database is a refusal that carries the reason and not the password', async () => {
    const PW = 'Unr3achable_pw_probe';
    await assert.rejects(depsFromEnv({ DATABASE_URL: `postgres://someone:${PW}@127.0.0.1:1/x` }),
      (err: unknown) => {
        assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
        assert.match(err.message, /could not be reached: .+/, 'the reason was lost');
        assert.ok(!err.message.includes(PW), 'the refusal printed the password');
        assert.equal(err.cause, undefined, 'a cause would print pg\'s error object whole');
        return true;
      });
  });
});

describe('the session must carry its limits', () => {
  const session = (statement_timeout: unknown, idle_in_transaction_session_timeout: unknown, jit: unknown = 'off',
                   standard_conforming_strings: unknown = 'on', datestyle: unknown = 'ISO, MDY', timezone: unknown = 'UTC') => ({
    query: async () => ({ rows: [{ statement_timeout, idle_in_transaction_session_timeout, jit, standard_conforming_strings,
                                   datestyle, timezone }] }),
  });

  test('both limits set passes — whatever their values, which are tuning', async () => {
    await assertSessionBounds(session('15s', '30s'));
    await assertSessionBounds(session('2min', '500ms'));
  });

  for (const name of ['statement_timeout', 'idle_in_transaction_session_timeout'] as const) {
    test(`${name} = '0' is no limit, and is refused by name`, async () => {
      const s = name === 'statement_timeout' ? session('0', '30s') : session('15s', '0');
      await assert.rejects(assertSessionBounds(s), (err: unknown) =>
        err instanceof StartupRefused && err.message.includes(name) && !err.message.includes(
          name === 'statement_timeout' ? 'idle_in_transaction_session_timeout' : 'statement_timeout is'));
    });
  }

  test('JIT on is refused by name, with both limits set — the role carries it off (rev, batch B)', async () => {
    await assert.rejects(assertSessionBounds(session('15s', '30s', 'on')), (err: unknown) =>
      err instanceof StartupRefused && err.message.startsWith("jit is 'on'") && err.kind === 'limits');
  });

  test('no answer, or one that is not a duration, is not a limit', async () => {
    await assert.rejects(assertSessionBounds({ query: async () => ({ rows: [] }) }), StartupRefused);
    await assert.rejects(assertSessionBounds(session('', 'off')), StartupRefused);
  });

  // The review of W-7c, N1: with the setting off a backslash in '…' is an escape, so the schema's U&'…' constants refuse,
  // its plain patterns change meaning, and a value spliced between quotes can end its string.
  test('STANDARD STRINGS anything but "on" is refused by name, with both limits set and JIT off, naming its remedy', async () => {
    const unanswered = { query: async () => ({ rows: [{ statement_timeout: '15s', idle_in_transaction_session_timeout: '30s', jit: 'off' }] }) };
    for (const [why, s, shown] of [['off', session('15s', '30s', 'off', 'off'), 'off'], ['empty', session('15s', '30s', 'off', ''), ''],
                                    ['not answered', unanswered, 'undefined']] as const) {
      await assert.rejects(assertSessionBounds(s), (err: unknown) =>
        err instanceof StartupRefused && err.kind === 'limits'
        && err.message.startsWith(`standard_conforming_strings is '${shown}'`)
        && err.message.includes('ALTER ROLE mokawlon_app SET standard_conforming_strings = on;')
        && /RECONNECT mokawlon/.test(err.message), `${why}: not refused for the setting, or without its remedy`);
    }
    // The control: the same session with the setting on passes.
    await assertSessionBounds(session('15s', '30s', 'off', 'on'));
  });

  // rev11, F1's set, F-b: a cursor's key is minted `<col>::text`, which prints in the session's DateStyle and TimeZone,
  // and isInstantKey takes back ISO's form in UTC only. Under SQL, Postgres or German, a board refused its own page two.
  test('THE KEY PRINTER: DateStyle whose output is not ISO, and a TimeZone that is not UTC, are refused by name with a remedy', async () => {
    // Written out, not through `session`, whose defaults would answer for an `undefined`: absent is not ISO.
    const printing = (datestyle: unknown, timezone: unknown) => ({ query: async () => ({ rows: [{
      statement_timeout: '15s', idle_in_transaction_session_timeout: '30s', jit: 'off', standard_conforming_strings: 'on',
      ...(datestyle === undefined ? {} : { datestyle }), ...(timezone === undefined ? {} : { timezone }),
    }] }) });
    for (const style of ['SQL, DMY', 'SQL, MDY', 'Postgres, MDY', 'German, DMY', '', 'ISO', undefined]) {
      await assert.rejects(assertSessionBounds(printing(style, 'UTC')), (err: unknown) =>
        err instanceof StartupRefused && err.kind === 'limits' && err.message.startsWith(`DateStyle is '${String(style)}'`)
        && err.message.includes("ALTER ROLE mokawlon_app SET DateStyle = 'ISO, MDY';") && /RECONNECT mokawlon/.test(err.message),
        `DateStyle ${String(style)}: not refused for the setting, or without its remedy`);
    }
    for (const zone of ['Asia/Riyadh', 'Europe/London', 'GMT', 'utc', '', undefined]) {
      await assert.rejects(assertSessionBounds(printing('ISO, MDY', zone)), (err: unknown) =>
        err instanceof StartupRefused && err.kind === 'limits' && err.message.startsWith(`TimeZone is '${String(zone)}'`)
        && err.message.includes("ALTER ROLE mokawlon_app SET TimeZone = 'UTC';"),
        `TimeZone ${String(zone)}: not refused for the setting, or without its remedy`);
    }
    // The controls: ISO output whatever the order dates are read in, and UTC by either of its names.
    for (const [style, zone] of [['ISO, MDY', 'UTC'], ['ISO, DMY', 'UTC'], ['iso, ymd', 'Etc/UTC']]) {
      await assertSessionBounds(printing(style, zone));
    }
  });

  test('THE KEY PRINTER\'S REMEDY IS FOR WHERE THE SETTING CAME FROM, as JIT\'s and standard strings\'', async () => {
    const at = (name: 'DateStyle' | 'TimeZone', source: unknown) => ({ query: async () => ({ rows: [{
      statement_timeout: '15s', idle_in_transaction_session_timeout: '30s', jit: 'off', standard_conforming_strings: 'on',
      datestyle: name === 'DateStyle' ? 'SQL, DMY' : 'ISO, MDY', timezone: name === 'TimeZone' ? 'Asia/Riyadh' : 'UTC',
      datestyle_source: name === 'DateStyle' ? source : 'configuration file',
      timezone_source: name === 'TimeZone' ? source : 'configuration file', database: 'mk_f1',
    }] }) });
    for (const [name, want] of [['DateStyle', "'ISO, MDY'"], ['TimeZone', "'UTC'"]] as const) {
      for (const source of ['user', 'database', 'configuration file', undefined, 'database user', 'client', 'session']) {
        let m = '';
        try { await assertSessionBounds(at(name, source)); } catch (err) {
          assert.ok(err instanceof StartupRefused && err.kind === 'limits', `${name} ${String(source)}: not a limits refusal`);
          assert.equal(err.namesDatabase, source === 'database user', `${name} ${String(source)}: namesDatabase`);
          m = err.message;
        }
        assert.ok(m.startsWith(`${name} is '`), `${name} from ${String(source)} was not refused for it: ${m}`);
        if (source === 'database user') assert.ok(m.includes(`\n  ALTER ROLE mokawlon_app IN DATABASE mk_f1 SET ${name} = ${want};\n`), m);
        else if (source === 'client') assert.ok(m.includes(`remove ${name} from DATABASE_URL's options and from PGOPTIONS`) && !m.includes('ALTER ROLE'), m);
        else if (source === 'session') assert.ok(m.includes(`find what runs SET ${name} on the connection`) && !m.includes('ALTER ROLE'), m);
        else assert.ok(m.includes(`\n  ALTER ROLE mokawlon_app SET ${name} = ${want};\n`) && !m.includes('IN DATABASE'), m);
      }
    }
  });

  test('the remedy names the login it is for: the worker\'s is not the app\'s', () => {
    assert.throws(() => refuseNonstandardStrings('off', { role: 'mokawlon_worker' }), (err: unknown) =>
      err instanceof StartupRefused && err.message.includes('ALTER ROLE mokawlon_worker SET standard_conforming_strings = on;')
      && !err.message.includes('mokawlon_app'));
    refuseNonstandardStrings('on', { role: 'mokawlon_worker' });
  });

  // The review of N1, F1, measured: the role's remedy, printed whatever the cause, was refused again word for word when
  // the setting came from the role in this database or from the connection itself. Each refusal now reads where its
  // setting came from (pg_settings.source) in the statement it already makes, and prints the remedy for that place. The
  // statements here are the ones the reviewer's probe and wire/n1/n1-remedy-probe.py run verbatim against a database.
  test('THE REMEDY IS FOR WHERE THE SETTING CAME FROM, for standard strings and for JIT alike', async () => {
    const at = (bad: 'jit' | 'scs', source: unknown) => ({ query: async () => ({ rows: [{
      statement_timeout: '15s', idle_in_transaction_session_timeout: '30s',
      jit: bad === 'jit' ? 'on' : 'off', standard_conforming_strings: bad === 'scs' ? 'off' : 'on',
      jit_source: bad === 'jit' ? source : 'user', standard_conforming_strings_source: bad === 'scs' ? source : 'default',
      database: 'mk_n1',
    }] }) });
    const refusal = async (bad: 'jit' | 'scs', source: unknown): Promise<string> => {
      try { await assertSessionBounds(at(bad, source)); } catch (err) {
        assert.ok(err instanceof StartupRefused && err.kind === 'limits', `${bad} ${String(source)}: not a limits refusal`);
        // It says it names the database exactly when its remedy does, so a printer can withhold it.
        assert.equal(err.namesDatabase, source === 'database user', `${bad} ${String(source)}: namesDatabase`);
        return err.message;
      }
      assert.fail(`${bad} from ${String(source)} was not refused`);
    };
    for (const [bad, name, want] of [['jit', 'jit', 'off'], ['scs', 'standard_conforming_strings', 'on']] as const) {
      for (const source of ['user', 'database', 'configuration file', 'command line', undefined]) {
        const m = await refusal(bad, source);
        assert.ok(m.includes(`\n  ALTER ROLE mokawlon_app SET ${name} = ${want};\n`), `${name} from ${String(source)}: ${m}`);
        // The database is named nowhere but a role-in-database remedy (the review of N1, F4), and psql is given none
        // (N1e): ALTER ROLE is cluster-wide.
        assert.ok(!m.includes('IN DATABASE') && !m.includes('mk_n1') && m.includes('(sudo -u postgres psql):')
          && !m.includes('psql -d') && /RECONNECT mokawlon/.test(m), m);
      }
      const inDb = await refusal(bad, 'database user');
      assert.ok(inDb.includes(`\n  ALTER ROLE mokawlon_app IN DATABASE mk_n1 SET ${name} = ${want};\n`), inDb);
      for (const source of ['client', 'session']) {
        const m = await refusal(bad, source);
        assert.ok(!m.includes('ALTER ROLE') && !m.includes('RECONNECT'), `${name} from ${source}: a stored remedy for it: ${m}`);
        assert.ok(source === 'client'
          ? m.includes(`remove ${name} from DATABASE_URL's options and from PGOPTIONS`)
          : m.includes(`find what runs SET ${name} on the connection`), m);
      }
    }
  });
});

describe('the owner\'s decision about the moderators\' code is said at every start, in the log and not in /health (0403)', () => {
  const answering = (open: unknown) => ({ query: async () => ({ rows: open === undefined ? [] : [{ open }] }) });

  test('open: the line names the setting, the decision and what it costs', async () => {
    const line = await moderatorCodeNotice(answering(true));
    assert.ok(line !== null);
    for (const word of ['WITHOUT an authenticator code', 'moderator_second_factor', 'required=false', '11 Nov 2026', 'holds the moderation panel']) {
      assert.ok(line.includes(word), `the line does not say ${word}: ${line}`);
    }
  });

  test('required: nothing is said — a line that says the code is off is never said of a database that asks for it', async () => {
    assert.equal(await moderatorCodeNotice(answering(false)), null);
  });

  test('an answer that is neither is a line of its own, and says the code is treated as required', async () => {
    for (const odd of [undefined, null, 'false', 0, 'true']) {
      const line = await moderatorCodeNotice(answering(odd));
      assert.ok(line !== null && /gave no answer/.test(line) && /treated as required/.test(line), `${String(odd)}: ${String(line)}`);
      assert.ok(!line.includes('WITHOUT'), `${String(odd)} was reported as the code being off`);
    }
  });

  test('a read that fails is a line, never a throw — it carries the error\'s code and never its message', async () => {
    const denied = Object.assign(new Error('permission denied for table app_config'), { code: '42501' });
    const line = await moderatorCodeNotice({ query: async () => { throw denied; } });
    assert.ok(line !== null && /could not be read \(42501\)/.test(line) && /treated as required/.test(line), String(line));
    assert.ok(!line.includes('permission denied') && !line.includes('WITHOUT'), 'the driver\'s words, or the code being off, came out');
    // A driver message that happens to hold a connection string stays out, and so does a code that is not a code.
    const leaky = Object.assign(new Error('connect ECONNREFUSED postgres://u:Sup3rSecret@10.0.0.1:5432/db'), { code: 'postgres://u:Sup3rSecret@10.0.0.1' });
    const said = String(await moderatorCodeNotice({ query: async () => { throw leaky; } }));
    assert.ok(!said.includes('Sup3rSecret') && /no error code/.test(said), said);
    for (const thrown of [null, undefined, 'plain string', 42]) {
      const l = await moderatorCodeNotice({ query: async () => { throw thrown; } });
      assert.ok(l !== null && /no error code/.test(l), String(thrown));
    }
  });

  test('it asks the way the predicate does: one key, an explicit false, and a false when there is no row', async () => {
    let asked = '';
    await moderatorCodeNotice({ query: async (sql: string) => { asked = sql; return { rows: [{ open: false }] }; } });
    assert.match(asked, /moderator_second_factor/);
    assert.match(asked, /value -> 'required' = 'false'::jsonb/);
    assert.match(asked, /coalesce\(\(SELECT[\s\S]*\), false\)/);
  });
});
