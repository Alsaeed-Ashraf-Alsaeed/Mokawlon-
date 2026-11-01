// منصة مقاولون — the signed-in pages' transactions come from the reader's own pool, and only
// when visitors sign in on the new backend.
//
// A fake `pg.Pool` answers the startup assertions as the app role does (as in
// postgres-reader.test.ts), and counts how many pools were made and how many connections
// were lent, so "the same pool" is a count and not a reading of the code.
import { describe, it, expect, vi, beforeEach } from "vitest";

const { pools } = vi.hoisted(() => ({
  pools: [] as Array<{ lent: number; canLend: boolean }>,
}));

vi.mock("pg", () => {
  class Pool {
    lent = 0;
    canLend = true;
    constructor() {
      pools.push(this);
    }
    on() {
      return this;
    }
    async query(sql: string) {
      if (sql.includes("current_user")) return { rows: [{ who: "mokawlon_app" }] };
      if (sql.includes("current_setting")) {
        return { rows: [{ statement_timeout: "15s", idle_in_transaction_session_timeout: "30s", jit: "off", standard_conforming_strings: "on", datestyle: "ISO, MDY", timezone: "UTC" }] };
      }
      throw new Error(`this fake pool was not told how to answer: ${sql}`);
    }
    async connect() {
      this.lent += 1;
      return { query: async () => ({ rows: [] }), release: () => {} };
    }
    async end() {}
  }
  return { default: { Pool }, Pool };
});

const API = {
  MOKAWLON_SIGN_IN: "api",
  MOKAWLON_PUBLIC_READS: "postgres",
  DATABASE_URL: "postgres://mokawlon_app:Pool-Secret-5521@db.internal:5432/mokawlon",
};

// The process's one connection lives here (reader.ts), not in the module: each test starts
// with none, and a fresh module graph, so a `vi.doMock` below reaches the next import.
const CONNECTION = Symbol.for("mokawlon.website.connection");

describe("signedInPool", () => {
  beforeEach(() => {
    delete (globalThis as Record<symbol, unknown>)[CONNECTION];
    vi.resetModules();
    pools.length = 0;
  });

  it("lends transactions from the SAME pool the public reader reads through", async () => {
    const { publicReader, signedInPool } = await import("../postgres/reader");
    await publicReader(API);
    const tx = await signedInPool(API);
    await tx.connect();
    expect(pools).toHaveLength(1);
    expect(pools[0].lent).toBe(1);
  });

  it("one pool per PROCESS: another instance of the module, as another layer of Next loads it, gets the same one", async () => {
    // Next compiles the startup hook, the server components and the proxy separately, and each
    // gets its own instance of reader.ts; a module-level memo opened a pool in each (Z3).
    const startup = await import("../postgres/reader");
    await startup.publicReader(API);
    vi.resetModules();
    const page = await import("../postgres/reader");
    expect(page).not.toBe(startup); // CONTROL: two instances of the module, not one imported twice
    const tx = await page.signedInPool(API);
    await tx.connect();
    await page.publicReader(API);
    expect(pools).toHaveLength(1);
    expect(pools[0].lent).toBe(1);
  });

  it("refuses while visitors sign in through Firebase, and opens nothing", async () => {
    const { signedInPool } = await import("../postgres/reader");
    for (const env of [{ ...API, MOKAWLON_SIGN_IN: "firebase" }, { ...API, MOKAWLON_SIGN_IN: undefined }]) {
      await expect(signedInPool(env)).rejects.toThrow("signedInPool() was called while visitors sign in through Firebase");
    }
    expect(pools).toHaveLength(0);
  });

  it("refuses a pool that cannot lend a connection, rather than running a transaction on any connection", async () => {
    vi.doMock("pg", () => {
      class Pool {
        constructor() { pools.push({ lent: 0, canLend: false }); }
        on() { return this; }
        async query(sql: string) {
          if (sql.includes("current_user")) return { rows: [{ who: "mokawlon_app" }] };
          return { rows: [{ statement_timeout: "15s", idle_in_transaction_session_timeout: "30s", jit: "off", standard_conforming_strings: "on", datestyle: "ISO, MDY", timezone: "UTC" }] };
        }
        async end() {}
      }
      return { default: { Pool }, Pool };
    });
    const { signedInPool } = await import("../postgres/reader");
    await expect(signedInPool(API)).rejects.toThrow("cannot lend a connection");
    expect(pools).toEqual([{ lent: 0, canLend: false }]);
    vi.doUnmock("pg");
  });
});
