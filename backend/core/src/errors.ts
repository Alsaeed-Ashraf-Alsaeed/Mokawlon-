// منصة مقاولون — describing a failure, safely, for any caller.
//
// Moved from `backend/api/src/health.ts`, where it was written for the health
// probe. It has three callers now — the probe, the API's startup, and the
// website's startup — and all three print what it returns, so there is one
// definition. Its history travels with it below.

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
