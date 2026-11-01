// منصة مقاولون — the reader hands a lost idle connection to the strict printer.
//
// The printer is pinned in postgres-startup.test.ts; this pins that the reader
// USES it. Printing `failure.reason` directly there kept the whole suite green
// (`mokawlon-2f`), because nothing fired the pool's 'error' event through the
// reader. Here a fake `pg.Pool` records the listener core attaches, and the test
// fires a lost-backend error at it the way `pg` would.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { pools } = vi.hoisted(() => ({
  pools: [] as Array<{ connectionString: string; errorListeners: Array<(err: unknown) => void> }>,
}));

vi.mock("pg", () => {
  class Pool {
    connectionString: string;
    errorListeners: Array<(err: unknown) => void> = [];
    constructor(config: { connectionString: string }) {
      this.connectionString = config.connectionString;
      pools.push(this);
    }
    on(event: string, listener: (err: unknown) => void) {
      if (event === "error") this.errorListeners.push(listener);
      return this;
    }
    // What the app role answers: the two startup assertions pass, so the reader opens — limits set
    // and JIT off, as bootstrap.sql leaves the role (rev, batch B).
    async query(sql: string) {
      if (sql.includes("current_user")) return { rows: [{ who: "mokawlon_app" }] };
      if (sql.includes("current_setting")) {
        return { rows: [{ statement_timeout: "15s", idle_in_transaction_session_timeout: "30s", jit: "off", standard_conforming_strings: "on", datestyle: "ISO, MDY", timezone: "UTC" }] };
      }
      throw new Error(`this fake pool was not told how to answer: ${sql}`);
    }
    async end() {}
  }
  return { default: { Pool }, Pool };
});

const DATABASE_URL = "postgres://mokawlon_app:Idle-Secret-4410@db.internal:5432/mokawlon";

// `pg` puts no SQLSTATE in a DatabaseError's message; the class travels on `.code`.
// The connection string is PLANTED in the message — a real 57P01 does not carry
// it — so that a reason printed without core's scrub would show the password, and
// the check for it can fail. (`mokawlon-2f`: without the plant it could not.)
function lostBackend(): Error {
  return Object.assign(
    new Error(`terminating connection due to administrator command for ${DATABASE_URL} on db.internal:5432`),
    { code: "57P01" });
}

describe("a connection lost while idle, through the reader", () => {
  let printed: string[];

  beforeEach(() => {
    // The reader keeps the process's one connection on globalThis (reader.ts): each test opens its own.
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("mokawlon.website.connection")];
    vi.resetModules();
    pools.length = 0;
    printed = [];
    vi.spyOn(console, "error").mockImplementation((...parts: unknown[]) => { printed.push(parts.join(" ")); });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function openAndLose(env: Record<string, string | undefined>): Promise<string> {
    const { publicReader } = await import("../postgres/reader");
    await publicReader(env);
    // CONTROL — the pool is the fake, it was given this URL, and core attached
    // exactly one listener: the event below goes through the reader's reporter.
    expect(pools).toHaveLength(1);
    expect(pools[0].connectionString).toBe(DATABASE_URL);
    expect(pools[0].errorListeners).toHaveLength(1);
    pools[0].errorListeners[0](lostBackend());
    return printed.join("\n");
  }

  // No password check in this arm: it prints no reason at all, so the password
  // could show only if strictness AND the scrub both broke, and the host check
  // already fails on the first.
  it("prints the class, never the host — the website's default audience", async () => {
    const out = await openAndLose({ MOKAWLON_PUBLIC_READS: "postgres", DATABASE_URL });
    expect(out).toContain("database connection lost while idle");
    expect(out).toContain("57P01");
    expect(out).not.toContain("db.internal");
  });

  it("with the opt-in: the reader passes its own env, and the reason it prints went through core's scrub", async () => {
    const out = await openAndLose({ MOKAWLON_PUBLIC_READS: "postgres", DATABASE_URL, MOKAWLON_STARTUP_DETAIL: "1" });
    expect(out).toContain("db.internal"); // CONTROL — the reason is printed, so the next line can fail
    expect(out).not.toContain("Idle-Secret-4410");
  });
});
