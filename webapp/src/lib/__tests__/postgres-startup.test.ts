// منصة مقاولون — which database public pages read, and what a refusal prints.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StartupRefused } from "../../../../backend/core/src/connection.ts";
import { publicReadsFrom } from "../postgres/mode";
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
});

describe("a startup refusal, as the website prints it", () => {
  const unreachable = new StartupRefused(
    "the database could not be reached: getaddrinfo ENOTFOUND db.internal", "unreachable", "ENOTFOUND");

  it("CONTROL — the refusal really does name the host, so withholding it means something", () => {
    expect(unreachable.message).toContain("db.internal");
  });

  it("strict by default: an unreachable refusal prints its class and not its message", () => {
    const line = printableRefusal(unreachable, {});
    expect(line).toContain("ENOTFOUND");
    expect(line).not.toContain("db.internal");
  });

  it("strict for any value but exactly '1' — the opt-in is not guessed at", () => {
    for (const value of ["0", "true", "yes", ""]) {
      expect(printableRefusal(unreachable, { MOKAWLON_STARTUP_DETAIL: value })).not.toContain("db.internal");
    }
  });

  it("MOKAWLON_STARTUP_DETAIL=1 prints the full reason, for logs known to stay on the host", () => {
    expect(printableRefusal(unreachable, { MOKAWLON_STARTUP_DETAIL: "1" })).toContain("db.internal");
  });

  it("an unreachable refusal with no class says so rather than inventing one", () => {
    const bare = new StartupRefused("the database could not be reached: boom", "unreachable");
    const line = printableRefusal(bare, {});
    expect(line).toContain("no reason class");
    expect(line).not.toContain("boom");
  });

  it("role, limits and config refusals name no host, and print whole", () => {
    for (const [message, kind] of [
      ["connected as 'mokawlon_owner', not 'mokawlon_app' — refusing to serve.", "role"],
      ["statement_timeout is '0' — refusing to serve with no limit.", "limits"],
      ["DATABASE_URL is not set — refusing to start with no database", "config"],
    ] as const) {
      expect(printableRefusal(new StartupRefused(message, kind), {})).toContain(message);
    }
  });
});

describe("a connection lost while idle, as the website prints it", () => {
  const failure = { reason: "terminating connection for db.internal", reasonClass: "57P01" };

  it("strict by default: the class, never the reason", () => {
    const line = printableIdleFailure(failure, {});
    expect(line).toContain("57P01");
    expect(line).not.toContain("db.internal");
  });

  it("MOKAWLON_STARTUP_DETAIL=1 prints the scrubbed reason", () => {
    expect(printableIdleFailure(failure, { MOKAWLON_STARTUP_DETAIL: "1" })).toContain("db.internal");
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
