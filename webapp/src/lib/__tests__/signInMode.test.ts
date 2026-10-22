// منصة مقاولون — who signs a visitor in: the two values, the default, and the pair refused; the gate's cookie
// for each, and the Firebase identity refused while the new backend signs visitors in.
import { describe, it, expect } from "vitest";
import { refuseFirebaseIdentity, refuseSignInBuildMismatch, signedInCookie, signInFrom } from "../auth/signInMode";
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

const API = { MOKAWLON_SIGN_IN: "api", MOKAWLON_PUBLIC_READS: "postgres" };

describe("signedInCookie: the cookie the proxy's gate looks for", () => {
  it("is Firebase's session cookie while visitors sign in through Firebase", () => {
    expect(signedInCookie({})).toBe("mokawlon_session");
    expect(signedInCookie({ MOKAWLON_SIGN_IN: "firebase", MOKAWLON_PUBLIC_READS: "postgres" })).toBe("mokawlon_session");
  });

  it("is the API's access token when they sign in on the new backend: the other sign-in's cookie opens nothing", () => {
    expect(signedInCookie(API)).toBe("mk_at");
  });
});

describe("refuseFirebaseIdentity: the Firebase sign-in's server doors, in api mode", () => {
  it("lets the caller through while visitors sign in through Firebase", () => {
    expect(() => refuseFirebaseIdentity({}, "currentPhone()")).not.toThrow();
    expect(() => refuseFirebaseIdentity({ MOKAWLON_SIGN_IN: "firebase" }, "currentPhone()")).not.toThrow();
  });

  it("refuses by name when they sign in on the new backend, and says what to read instead", () => {
    for (const caller of ["currentPhone()", "requirePhone()", "currentSession()"]) {
      expect(() => refuseFirebaseIdentity(API, caller)).toThrow(
        new RegExp(`^${caller.replace(/[()]/g, "\\$&")} reads the Firebase sign-in, .*currentAccount\\(\\)`));
    }
  });

  it("is a programming error, not a startup refusal: the process is up, and the page fails by name", () => {
    try {
      refuseFirebaseIdentity(API, "currentPhone()");
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(StartupRefused);
      return;
    }
    throw new Error("refuseFirebaseIdentity() let a Firebase read through in api mode");
  });
});

describe("refuseSignInBuildMismatch: a build starts only in the sign-in mode it was built for", () => {
  const refused = (built: string | undefined, env: Record<string, string | undefined>): StartupRefused => {
    try {
      refuseSignInBuildMismatch(built, env);
    } catch (err) {
      if (err instanceof StartupRefused) return err;
      throw err;
    }
    throw new Error("refuseSignInBuildMismatch() started what it should refuse");
  };

  it("starts a build in its own mode", () => {
    expect(() => refuseSignInBuildMismatch("", {})).not.toThrow();
    expect(() => refuseSignInBuildMismatch("firebase", { MOKAWLON_SIGN_IN: "firebase" })).not.toThrow();
    expect(() => refuseSignInBuildMismatch("api", API)).not.toThrow();
  });

  it("A BUILD WITH NO VALUE WAS BUILT FOR FIREBASE: started for api it is refused, failing closed", () => {
    for (const built of [undefined, ""]) {
      expect(refused(built, API).message).toMatch(/^this build signs visitors in through firebase and is started for api/);
    }
  });

  it("refuses a build for api started for Firebase", () => {
    expect(refused("api", {}).message).toMatch(/^this build signs visitors in through api and is started for firebase/);
    expect(refused("api", { MOKAWLON_SIGN_IN: "firebase", MOKAWLON_PUBLIC_READS: "postgres" }).message).toContain("Build it for the mode it runs in");
  });

  it("refuses a build value that is neither mode, naming where it came from and not printing it", () => {
    const err = refused("Sign-In-Secret-3307", {});
    expect(err.message).toMatch(/^the build's MOKAWLON_SIGN_IN is set to something other than 'api' or 'firebase'/);
    expect(err.message).not.toContain("Sign-In-Secret-3307");
  });

  it("still refuses api without public reads on Postgres, by that rule's own message", () => {
    expect(refused("api", { MOKAWLON_SIGN_IN: "api" }).message).toContain("MOKAWLON_SIGN_IN=api needs MOKAWLON_PUBLIC_READS=postgres");
  });
});
