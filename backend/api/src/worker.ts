// منصة مقاولون — the background worker: the sweeps nothing else runs (plan §6, "C" rows).
//
//   DATABASE_URL=<the WORKER url> node backend/api/src/worker.ts
//
// What it replaces, and why each matters:
//   * property_licence_sweep   — Firebase's hourly `retireExpiredListings`: a property whose ad
//                                licence lapsed leaves the board, and its owner is told (0226).
//   * retire_expired_ads,
//     retire_expired_listings  — an advert past its end leaves the board. The views already
//                                hide it; the sweep keeps the partial indexes small, which is
//                                what keeps the boards fast (etl/src/sweep.mjs, measured).
//   * suspension_end_sweep     — a fixed-term suspension ends, the adverts come back, and the
//                                person is told (owner, 17 September; 0211).
//   * session_expire_due       — a sign-in past its ninety days is marked expired, so "live"
//                                keeps meaning live (0020).
//
// NOT run, on purpose: `owner_visibility_sweep` — YOUR-STEPS AW says it is not scheduled and
// does not know about contractor profiles; `complaints_undecided_alert` belongs with the push
// delivery (the next batch), because an alert nobody receives is not an alert.
//
// Every sweep answers to the worker role only (`app_is_system()`), so this refuses to start
// on any other login: the app role would be refused sweep by sweep, and the owner role would
// work — which is the wrong reason to work. Each sweep runs in batches of 200 until it
// answers 0 (every one takes what it handles out of its own predicate, so the loop ends), in
// its own transaction, and one sweep failing does not stop the others: it is reported and
// tried again next round.

import pg from 'pg';

export interface Sweep { name: string; sql: string }

/** In this order: the one that notifies first, so a slow round still tells owners promptly. */
export const SWEEPS: readonly Sweep[] = [
  { name: 'property_licence_sweep', sql: 'SELECT property_licence_sweep(200) AS n' },
  { name: 'retire_expired_ads', sql: 'SELECT count(*)::int AS n FROM retire_expired_ads(200)' },
  { name: 'retire_expired_listings', sql: 'SELECT count(*)::int AS n FROM retire_expired_listings(200)' },
  { name: 'suspension_end_sweep', sql: 'SELECT suspension_end_sweep(200) AS n' },
  { name: 'session_expire_due', sql: 'SELECT session_expire_due(500) AS n' },
];

interface Db { query(sql: string): Promise<{ rows: Record<string, unknown>[] }> }

export type Round = Record<string, number | { error: string }>;

/** One round: every sweep to exhaustion. Answers how many rows each handled, or its error. */
export async function runSweeps(db: Db, report: (line: string) => void = () => {}): Promise<Round> {
  const round: Round = {};
  for (const s of SWEEPS) {
    let total = 0;
    try {
      // A ceiling nobody should reach: 1,000 batches is 200,000 rows in one round.
      for (let batch = 0; batch < 1000; batch++) {
        const n = Number((await db.query(s.sql)).rows[0]?.n ?? 0);
        total += n;
        if (n === 0) break;
      }
      round[s.name] = total;
    } catch (err) {
      // The code and the sweep, never the message's values: a sweep's error is the database's,
      // and says nothing a log should not; the code is what an operator searches for.
      const why = errorClass(err);
      round[s.name] = { error: why };
      report(`worker: ${s.name} failed (${why}); it runs again next round`);
    }
  }
  return round;
}

/**
 * What kind of failure, never its values: the database's error code when it gave one, else
 * the error's class — a dropped connection has no code (pg: "Connection terminated
 * unexpectedly"), and "no code" alone was not enough to tell it from anything else (a0, 18a).
 */
export function errorClass(err: unknown): string {
  try {
    const e = err as { code?: unknown; name?: unknown; message?: unknown } | null;
    if (typeof e?.code === 'string') return e.code;
    if (typeof e?.message === 'string' && /connection terminated|ECONNRESET|ECONNREFUSED/i.test(e.message)) return 'connection';
    return typeof e?.name === 'string' ? e.name : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Refuses anything but the worker login: see the header. */
export async function assertWorkerRole(db: Db): Promise<void> {
  const who = String((await db.query('SELECT current_user AS u')).rows[0]?.u);
  if (who !== 'mokawlon_worker') {
    throw new Error(`the worker must connect as mokawlon_worker, not ${who}`);
  }
}

/**
 * Runs a round now and then every `everyMs`. Rounds never overlap: the next is scheduled when
 * the last one ends. Answers a stop function.
 */
export function startWorker(db: Db, everyMs: number, report: (line: string) => void): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  const tick = async () => {
    if (stopped) return;
    // A round that throws — only `report` can, since each sweep is caught — must not end
    // the process as an unhandled rejection, nor stop the schedule (a0, 18a).
    try {
      const round = await runSweeps(db, report);
      const handled = Object.entries(round).filter(([, v]) => typeof v === 'number' && v > 0);
      if (handled.length) report(`worker: ${handled.map(([k, v]) => `${k}=${v}`).join(' ')}`);
    } catch {
      /* the next round is still scheduled below */
    }
    if (!stopped) timer = setTimeout(tick, everyMs);
  };
  void tick();
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('DATABASE_URL is required: this never guesses a database'); process.exit(2); }
  const every = Number(process.env.WORKER_EVERY_SECONDS ?? 300) * 1000;
  if (!Number.isFinite(every) || every < 10_000) { console.error('WORKER_EVERY_SECONDS must be 10 or more'); process.exit(2); }
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  // A pool's idle-client error is an event, not a rejection: heard, or it ends the process raw.
  pool.on('error', () => console.error('worker: a pooled connection failed; it will be replaced'));
  await assertWorkerRole(pool);
  const stop = startWorker(pool, every, (line) => console.log(line));
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => { stop(); void pool.end().then(() => process.exit(0)); });
  }
}
