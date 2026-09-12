// منصة مقاولون — what `/health` is allowed to say, and when it must refuse.
//
// A health endpoint's characteristic failure is that it goes green BEFORE the
// things it reports on exist. Nothing is wired yet, so nothing can fail, so it
// answers ok — and it will keep answering ok through every deploy where a
// dependency was forgotten rather than broken. That is not a check that passed;
// it is a check that never ran, wearing the face of one that did.
// (`mokawlon-3a`, who named the three shapes this API is most likely to hit
// before any of it was written.)
//
// So two rules, both enforced below rather than remembered:
//
//   1. AN EMPTY PROBE LIST IS NOT HEALTHY. With nothing registered the endpoint
//      answers 503 `unconfigured`. The alternative — 200 with an empty body —
//      is the exact green-before-the-mechanism this exists to refuse, and it is
//      what a first commit naturally produces.
//   2. THE ANSWER NAMES WHAT WAS PROBED. `{"db":"ok"}` from a build with no
//      database probe registered and `{"db":"ok"}` from one that queried it are
//      indistinguishable to a reader, so the response carries the list and a
//      caller can see the absence.

/** One dependency this process can be asked about. */
export interface Probe {
  /** Appears verbatim as a key in the response. */
  readonly name: string;
  /** Resolves when healthy; throws or rejects when not. May return a detail. */
  run(): Promise<string | void>;
}

/** Where a failure's real text goes, since the response may not carry it. */
export interface HealthSink {
  /**
   * `void | Promise<void>` because the `void` alone was an invitation the
   * language will not refuse: a signature returning `void` accepts an `async`
   * function, no compiler objects, and the rejection then goes unhandled.
   * `async (n, m) => { await logService.write(…) }` is what anyone wiring a
   * real log service writes. Declared honestly, and handled below.
   */
  onFailure?(name: string, message: string): void | Promise<void>;
}

/**
 * Reports a failure without letting the REPORTER become one.
 *
 * The third step in one family, and the last one there is. `describeRejection(err)` made
 * reading the error total and the recovery total; this makes the CALL total.
 * A sink that throws re-entered the same failure by the next door along —
 * `Promise.all` rejects, the degraded report is lost, and the framework's
 * default handler renders the sink's own message into a body that anybody can
 * read. Measured on both endpoints: 500, and the sink's text in the response.
 * That is precisely the disclosure the probe path had already been cleaned of,
 * arriving through the logger's failure instead. (`mokawlon-3a`.)
 *
 * And a rejecting `async` sink took the process with it — measured as a failed
 * run from an unhandled rejection, after the 503 had been delivered. A health
 * endpoint a load balancer polls continuously, exiting when the log service is
 * down, is a crash loop keyed to the flakiest thing in the system.
 *
 * A typecheck does not catch the async half: void-returning signatures accept
 * any return type by design, so this has to be handled at runtime whatever the
 * declaration says.
 */
export function reportFailure(
  sink: HealthSink | undefined, name: string, message: string,
): void {
  try {
    const settled: unknown = sink?.onFailure?.(name, message);
    if (settled && typeof (settled as { then?: unknown }).then === 'function') {
      // `Promise.resolve` FIRST, because `.catch()` on a hostile thenable can
      // itself return a rejecting promise — the original rejection is handled
      // and the DERIVED one is not, which ends the process after the 503 has
      // gone out. Normalising gives a real promise, whose `.catch(() => {})`
      // cannot reject; a `then` that throws while being adopted lands in the
      // try around this. (`mokawlon-2f`, measured as exit 1.)
      void Promise.resolve(settled as Promise<void>).catch(() => {});
    }
  } catch {
    // Deliberately silent, and the only place in this file that is: there is
    // nowhere left to report to, and the report is not worth the endpoint.
  }
}

export interface HealthReport {
  status: 'ok' | 'degraded' | 'unconfigured';
  /** Every probe that ran, by name — so "not checked" cannot read as "fine". */
  checked: string[];
  probes: Record<string, { ok: boolean; detail?: string }>;
}

/**
 * Runs every probe and reports on all of them.
 *
 * Not fail-fast: a caller reading this wants to know everything that is wrong,
 * and stopping at the first failure hides the second. Probes run concurrently
 * because they are independent and one slow dependency should not decide the
 * endpoint's latency.
 */
export async function healthReport(
  probes: readonly Probe[], sink: HealthSink = {},
): Promise<HealthReport> {
  if (probes.length === 0) {
    return { status: 'unconfigured', checked: [], probes: {} };
  }
  const results = await Promise.all(probes.map(async (p) => {
    // THE NAME IS READ ONCE, DEFENSIVELY, AND BEFORE THE TRY. It was read as
    // `p.name` inside the catch — and a throw in a catch block is not caught by
    // that block's own try, so a probe whose `name` is a throwing getter took
    // the endpoint out with a 500 and put the getter's message in the body: the
    // disclosure this file is built to prevent, arriving through the argument
    // list. Reading it up here also covers the success path, which had the same
    // exposure with no try around it at all. (`mokawlon-2f`, built rather than
    // reasoned about, and reproduced here at 500/leaks=true before the fix.)
    const name = safeName(p);
    try {
      const detail = await p.run();
      return [name, { ok: true, ...(detail ? { detail } : {}) }] as const;
    } catch (err) {
      // THE REASON GOES TO THE LOG, NOT TO THE CALLER. This returned
      // `(err as Error).message`, on the argument that it carries no
      // credentials — which is true and is not the whole of it. `mokawlon-2f`
      // measured a real `pg` failure and the message is
      // `connect ECONNREFUSED <host>:<port>`: no username, no password, and the
      // topology. On an endpoint this file documents as unauthenticated by
      // design, that is an address published to anyone who asks.
      //
      // The trade is real — an operator wants the reason — but an operator has
      // the log and a load balancer has the status code, so nobody who needs
      // the text is reading the body to get it. `ok: false` beside the probe's
      // name still says WHICH dependency is down, which is the part a public
      // reader legitimately needs.
      reportFailure(sink, name, describeRejection(err));
      return [name, { ok: false }] as const;
    }
  }));
  const byName = Object.fromEntries(results);
  const allOk = results.every(([, r]) => r.ok);
  return {
    status: allOk ? 'ok' : 'degraded',
    checked: results.map(([n]) => n),
    probes: byName,
  };
}

/** A probe's name, for a probe that may not want to give one. */
function safeName(p: Probe): string {
  try { return String(p.name); } catch { return 'unnamed probe'; }
}

/**
 * Any rejection reduced to text, including the ones that are not `Error`s.
 *
 * NOTHING REQUIRES A PROBE TO REJECT WITH AN ERROR, and `(err as Error).message`
 * on one that does not is `undefined` at best and a TypeError at worst — thrown
 * INSIDE the catch, so `Promise.all` rejects, the route's await throws, and the
 * degraded report this endpoint exists to produce is lost. The 500 that replaces
 * it comes from Fastify's default handler, which does none of the redaction
 * above, so the careful answer is bypassed by exactly the failure it was written
 * for.
 *
 * Measured rather than reasoned, and the shape is narrow enough to be worth
 * recording: with a sink registered, `undefined` and `null` were 500 while a
 * string, an object and a number were 503. Without a sink all five passed —
 * because `sink.onFailure?.()` short-circuits and never evaluates its argument,
 * so the suite's own fixtures hid the class until a sink was about to be wired
 * into `main.ts`. (`mokawlon-3a` found it; `mokawlon-2f` found the missing sink
 * that would have made it live.)
 */
export function describeRejection(err: unknown): string {
  // EVERY READ IS INSIDE THE TRY, and the catch returns a constant. The first
  // version put only `JSON.stringify` in a try and recovered with `String(err)`
  // — which is itself a read of the value, so a rejection whose `toString`
  // throws re-threw from the recovery path and the 500 came back by a second
  // route. `mokawlon-2f` named the escapes: a null-prototype object, a throwing
  // `toString` getter, a Proxy with a throwing `get`. A promise may reject with
  // any of them.
  //
  // Five values passing is evidence about five values; the property wanted here
  // is that this cannot throw for ANY value, and that is a property of the
  // structure rather than of a case list.
  try {
    if (err instanceof Error && typeof err.message === 'string') {
      if (err.message !== '') return err.message;
      // AN EMPTY MESSAGE IS STILL A STRING, and this line used to end here — so
      // an Error carrying no message returned nothing and the caller recorded
      // '' as the reason. That is not a corner: `pg` rejects a REFUSED
      // CONNECTION with an AggregateError, one Error per address it tried,
      // whose own `.message` is ''. The single most likely thing this endpoint
      // has to describe was the thing it described worst — a dead database
      // reported with no reason at all. (`mokawlon-3a`, who found the same
      // expression in the skip banner of `contractors.db.test.ts`; this is the
      // copy that runs in production.)
      //
      // Measured against a dead port rather than reasoned about: `.message` '',
      // `String(err)` "AggregateError", `.errors` two entries reading "connect
      // ECONNREFUSED ::1:59999" and "connect ECONNREFUSED 127.0.0.1:59999".
      //
      // BOTH ENTRIES, NOT `.errors[0]`. The two are one address family each and
      // they differ in the case worth reading: a server listening on IPv4 only
      // refuses ::1 and answers 127.0.0.1, so a reason quoting the first arm
      // alone sends the reader after the wrong stack.
      const inner: unknown = (err as { errors?: unknown }).errors;
      const parts: string[] = [];
      if (Array.isArray(inner)) {
        for (const one of inner) {
          const m = one instanceof Error && typeof one.message === 'string'
            ? one.message : String(one);
          if (m !== '' && !parts.includes(m)) parts.push(m);
        }
      }
      // `String(err)` last, so an empty-message Error with nothing in `.errors`
      // still names its class instead of reporting nothing. It is a read like
      // any other and the catch below covers it — the totality argument above
      // is unchanged, because every added read is inside the same try.
      return parts.length > 0 ? parts.join('; ') : String(err);
    }
    if (typeof err === 'string') return err;
    const json = JSON.stringify(err);
    if (typeof json === 'string') return json;
    return String(err);
  } catch {
    return 'unreportable rejection';
  }
}

/** `SELECT 1`, which is the only question this endpoint should ask a database. */
export function databaseProbe(query: (sql: string) => Promise<unknown>): Probe {
  return {
    name: 'db',
    async run() {
      // A SOCKET AND A SESSION, AND NOTHING MORE. 200 here proves the process
      // can reach the database and be answered; it does not prove a migration
      // ran, a table exists or a grant is right. "Healthy" reads wider than
      // that, so it is written down: a readiness check that wants schema
      // validation is a different probe, not a different query here.
      // (`mokawlon-2f`.)
      await query('SELECT 1');
    },
  };
}
