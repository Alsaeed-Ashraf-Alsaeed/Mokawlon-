// منصة مقاولون — which database public pages read, and what a refusal prints.
import { describe, it, expect } from "vitest";
import { StartupRefused } from "../../../../backend/core/src/connection.ts";
import { publicReadsFrom } from "../postgres/mode";
import { printableRefusal } from "../postgres/startup";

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
