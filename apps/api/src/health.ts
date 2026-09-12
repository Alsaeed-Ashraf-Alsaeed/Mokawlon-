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
export async function healthReport(probes: readonly Probe[]): Promise<HealthReport> {
  if (probes.length === 0) {
    return { status: 'unconfigured', checked: [], probes: {} };
  }
  const results = await Promise.all(probes.map(async (p) => {
    try {
      const detail = await p.run();
      return [p.name, { ok: true, ...(detail ? { detail } : {}) }] as const;
    } catch (err) {
      // The message, never the stack or the connection string: this endpoint is
      // unauthenticated by design — a load balancer has no token — so anything
      // it returns is public.
      return [p.name, { ok: false, detail: (err as Error).message.slice(0, 200) }] as const;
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

/** `SELECT 1`, which is the only question this endpoint should ask a database. */
export function databaseProbe(query: (sql: string) => Promise<unknown>): Probe {
  return {
    name: 'db',
    async run() {
      await query('SELECT 1');
    },
  };
}
