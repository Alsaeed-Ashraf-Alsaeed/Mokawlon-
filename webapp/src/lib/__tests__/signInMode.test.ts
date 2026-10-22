// منصة مقاولون — who signs a visitor in: the two values, the default, and the pair refused.
import { describe, it, expect } from "vitest";
import { signInFrom } from "../auth/signInMode";
import { StartupRefused } from "../../../../backend/core/src/connection.ts";

const refusal = (env: Record<string, string | undefined>): StartupRefused => {
  try {
    signInFrom(env);
  } catch (err) {
    if (err instanceof StartupRefused) return err;
    throw err;
  }
  throw new Error("signInFrom() accepted what it should refuse");
};

describe("signInFrom", () => {
  it("is Firebase when the variable is absent, empty or says so: what production runs today", () => {
    expect(signInFrom({})).toBe("firebase");
    expect(signInFrom({ MOKAWLON_SIGN_IN: "" })).toBe("firebase");
    expect(signInFrom({ MOKAWLON_SIGN_IN: "firebase" })).toBe("firebase");
    // Firebase sign-in does not care which database public pages read.
    expect(signInFrom({ MOKAWLON_SIGN_IN: "firebase", MOKAWLON_PUBLIC_READS: "postgres" })).toBe("firebase");
  });

  it("is the new backend's when it says api and public pages read Postgres", () => {
    expect(signInFrom({ MOKAWLON_SIGN_IN: "api", MOKAWLON_PUBLIC_READS: "postgres" })).toBe("api");
  });

  it("refuses api while public pages read Firestore: one database per visitor", () => {
    for (const reads of [undefined, "", "firestore"]) {
      const err = refusal({ MOKAWLON_SIGN_IN: "api", MOKAWLON_PUBLIC_READS: reads });
      expect(err.message).toContain("MOKAWLON_PUBLIC_READS=postgres");
    }
  });

  it("refuses any other value", () => {
    for (const value of ["API", "apis", " api", "api ", "postgres", "true", "0"]) {
      const err = refusal({ MOKAWLON_SIGN_IN: value, MOKAWLON_PUBLIC_READS: "postgres" });
      expect(err.message).toContain("MOKAWLON_SIGN_IN is set to something other than");
    }
  });

  it("does not print the value it refuses: a secret pasted into the wrong variable stays out of the log", () => {
    const pasted = "postgres://mokawlon_app:Sign-In-Secret-3307@db.internal/x";
    const err = refusal({ MOKAWLON_SIGN_IN: pasted, MOKAWLON_PUBLIC_READS: "postgres" });
    expect(err.message).not.toContain("Sign-In-Secret-3307");
    expect(err.message).not.toContain("db.internal");
  });

  it("refuses api with an unreadable public-reads value through that variable's own refusal", () => {
    const err = refusal({ MOKAWLON_SIGN_IN: "api", MOKAWLON_PUBLIC_READS: "Postgres" });
    expect(err.message).toContain("MOKAWLON_PUBLIC_READS is set to something other than");
  });
});
