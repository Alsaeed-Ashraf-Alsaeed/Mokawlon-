// منصة مقاولون — which database public pages read, and what a refusal prints.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StartupRefused } from "../../../../backend/core/src/connection.ts";
import { publicReadsFrom, requestBoardTabFor, requestBoardTabs } from "../postgres/mode";
import { printableRefusal, printableIdleFailure } from "../postgres/startup";

describe("MOKAWLON_PUBLIC_READS", () => {
  it("absent or empty is Firestore — what production runs today", () => {
    expect(publicReadsFrom({})).toBe("firestore");
    expect(publicReadsFrom({ MOKAWLON_PUBLIC_READS: "" })).toBe("firestore");
    expect(publicReadsFrom({ MOKAWLON_PUBLIC_READS: "firestore" })).toBe("firestore");
  });

  it("postgres is postgres", () => {
    expect(publicReadsFrom({ MOKAWLON_PUBLIC_READS: "postgres" })).toBe("postgres");
  });

  it("anything else is refused, not read as the default — and the value is not echoed", () => {
    const pasted = "postgres://app:S3cret-Paste@db.internal:5432/mokawlon";
    for (const value of ["Postgres", "pg", "true", pasted]) {
      let thrown: unknown;
      try { publicReadsFrom({ MOKAWLON_PUBLIC_READS: value }); } catch (err) { thrown = err; }
      expect(thrown).toBeInstanceOf(StartupRefused);
      expect((thrown as StartupRefused).kind).toBe("config");
      expect((thrown as StartupRefused).message).not.toContain(value);
    }
  });

  // The requests board page asks this before drawing a chip (rev, H5-0b-2c; 0317): Postgres has
  // a closed tab and no «الكل», Firestore the other way about.
  it("the requests board's tabs: «المفتوحة» and «الكل» on Firestore, «المفتوحة» and «المغلقة» on Postgres", () => {
    expect(requestBoardTabs({})).toEqual(["open", "all"]);
    expect(requestBoardTabs({ MOKAWLON_PUBLIC_READS: "firestore" })).toEqual(["open", "all"]);
    expect(requestBoardTabs({ MOKAWLON_PUBLIC_READS: "postgres" })).toEqual(["open", "closed"]);
    expect(() => requestBoardTabs({ MOKAWLON_PUBLIC_READS: "pg" })).toThrow(StartupRefused);
  });

  it("a board URL's `status` picks a tab its mode has, and the reader's status for it; anything else is the open board", () => {
    const pg = requestBoardTabs({ MOKAWLON_PUBLIC_READS: "postgres" });
    const fs = requestBoardTabs({});
    const on = (tabs: typeof pg, ...asked: (string | undefined)[]) => asked.map((s) => requestBoardTabFor(tabs, s));
    const OPEN = { tab: "open", status: "open" };
    expect(on(pg, "closed")).toEqual([{ tab: "closed", status: "closed" }]);
    expect(on(fs, "all")).toEqual([{ tab: "all", status: "any" }]);
    // The tab the OTHER mode has, and every word neither has, is the open board.
    expect(on(pg, undefined, "", "open", "all", "any", "pending", "rejected", "inProgress", "CLOSED"))
      .toEqual(Array(9).fill(OPEN));
    expect(on(fs, undefined, "", "open", "closed", "any", "pending", "ALL")).toEqual(Array(7).fill(OPEN));
  });
});

// EVERY line that can carry the database's locator, each under the same pins. Two
// printers were once pinned unevenly, and the unpinned one drifted with the suite
// green (`mokawlon-2f`: any flag value opted in, a missing class fell back to the
// reason). A new printer of this kind joins this table, or it is unpinned again.
const locatorLines = [
  {
    name: "an unreachable refusal",
    lead: "refusing to start: the database could not be reached",
    print: (reasonClass: string | undefined, env: Record<string, string | undefined>) => printableRefusal(
      new StartupRefused("the database could not be reached: getaddrinfo ENOTFOUND db.internal", "unreachable", reasonClass),
      env),
  },
  {
    name: "a connection lost while idle",
    lead: "database connection lost while idle",
    print: (reasonClass: string | undefined, env: Record<string, string | undefined>) => printableIdleFailure(
      { reason: "terminating connection due to administrator command on db.internal:5432", reasonClass },
      env),
  },
];

describe.each(locatorLines)("$name, as the website prints it", ({ lead, print }) => {
  it("CONTROL — with the opt-in, the line really does name the host, so withholding it means something", () => {
    expect(print("ENOTFOUND", { MOKAWLON_STARTUP_DETAIL: "1" })).toContain("db.internal");
  });

  it("strict by default: the lead and the class, never the reason", () => {
    const line = print("ENOTFOUND", {});
    expect(line).toContain(lead);
    expect(line).toContain("ENOTFOUND");
    expect(line).not.toContain("db.internal");
  });

  it("strict for any value but exactly '1' — the opt-in is not guessed at", () => {
    for (const value of ["0", "true", "yes", "", " 1", "1 ", "01"]) {
      expect(print("ENOTFOUND", { MOKAWLON_STARTUP_DETAIL: value })).not.toContain("db.internal");
    }
  });

  it("no class says so — it does not fall back to the reason it exists to withhold", () => {
    const line = print(undefined, {});
    expect(line).toContain("no reason class");
    expect(line).not.toContain("db.internal");
  });
});

describe("a startup refusal that cannot name a host", () => {
  it("role, limits and config refusals print whole", () => {
    for (const [message, kind] of [
      ["connected as 'mokawlon_owner', not 'mokawlon_app' — refusing to serve.", "role"],
      ["statement_timeout is '0' — refusing to serve with no limit.", "limits"],
      ["DATABASE_URL is not set — refusing to start with no database", "config"],
    ] as const) {
      expect(printableRefusal(new StartupRefused(message, kind), {})).toContain(message);
    }
  });
});

// The review of N1, F4: a limits refusal for a setting stored on the role in one database names that database in its
// remedy, which cannot be run without it — so it is withheld as an unreachable one is, by core's own refusal, not by
// a message written here.
describe("a limits refusal whose remedy names the database", () => {
  it("is withheld unless MOKAWLON_STARTUP_DETAIL=1, saying what is wrong without where; the same from another source prints whole", async () => {
    const { refuseNonstandardStrings } = await import("../../../../backend/core/src/connection.ts");
    const refused = (source: string): StartupRefused => {
      try { refuseNonstandardStrings("off", { role: "mokawlon_app", source, database: "mk_db_n1" }); } catch (e) { return e as StartupRefused; }
      throw new Error("not refused");
    };
    const inDb = refused("database user");
    expect(inDb.message).toContain("IN DATABASE mk_db_n1");
    expect([inDb.kind, inDb.namesDatabase]).toEqual(["limits", true]);
    const strict = printableRefusal(inDb, {});
    expect(strict).not.toContain("mk_db_n1");
    expect(strict).toContain("standard_conforming_strings is 'off', set on the role in one database (its remedy names the database)");
    expect(printableRefusal(inDb, { MOKAWLON_STARTUP_DETAIL: "1" })).toContain("IN DATABASE mk_db_n1");
    // The CONTROL: from the role, or the connection, the remedy names no database, and prints whole.
    for (const source of ["user", "client"]) {
      const other = refused(source);
      expect(other.namesDatabase).toBe(false);
      expect(other.message).not.toContain("mk_db_n1");
      expect(printableRefusal(other, {})).toBe(`refusing to start: ${other.message}`);
    }
  });
});

describe("the startup hook EXITS on a refusal — a throw alone leaves Next serving 500s", () => {
  // Measured on Next 16: a throw from register() keeps the server listening and
  // answering every request 500. So the refusal path calls process.exit(1), and
  // nothing but this file would notice that line deleted. (mokawlon-2f.)
  // The module runs at import, so each case re-imports it fresh.
  let exited: number[];
  let printed: string[];

  beforeEach(() => {
    vi.resetModules();
    exited = [];
    printed = [];
    vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
      exited.push(code ?? 0);
      throw new Error(`exit ${code}`);
    }) as never);
    vi.spyOn(console, "error").mockImplementation((...parts: unknown[]) => { printed.push(parts.join(" ")); });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("a connection string pasted as the mode: exit 1, and the value is not printed", async () => {
    vi.stubEnv("MOKAWLON_PUBLIC_READS", "postgres://app:PASTED-SECRET-19@db.internal/x");
    await expect(import("../../instrumentation-node")).rejects.toThrow("exit 1");
    expect(exited).toEqual([1]);
    expect(printed.join("\n")).not.toContain("PASTED-SECRET-19");
    expect(printed.join("\n")).toContain("refusing to start");
  });

  it("postgres mode with no DATABASE_URL: exit 1", async () => {
    vi.stubEnv("MOKAWLON_PUBLIC_READS", "postgres");
    vi.stubEnv("DATABASE_URL", "");
    await expect(import("../../instrumentation-node")).rejects.toThrow("exit 1");
    expect(exited).toEqual([1]);
  });

  it("CONTROL — Firestore mode, the default: no exit, nothing opened, nothing printed", async () => {
    vi.stubEnv("MOKAWLON_PUBLIC_READS", "");
    await import("../../instrumentation-node");
    expect(exited).toEqual([]);
    expect(printed).toEqual([]);
  });
});
