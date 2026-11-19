// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import {
  GATE_OFF,
  NAFATH_MESSAGE,
  gateFrom,
  nafathCopy,
  nafathMessage,
  shouldPrompt,
  dotFromCookie,
  nafathCookieValue,
  badgeFrom,
  startFailureCode,
  isNafathFailure,
} from "@/lib/nafath";

/**
 * The pure half of النفاذ الوطني الموحد on the browser side.
 *
 * `gateFrom` is the one with teeth: it decides whether publishing a property is
 * blocked, and it is read from a document the client does not control. Every
 * unreadable shape has to answer "off" — nobody carries `nafathVerified` yet,
 * so a gate that switched itself on would refuse every publisher on the
 * platform.
 */
describe("the publish gate", () => {
  it("is off for anything that is not an explicit true", () => {
    for (const shape of [
      undefined, null, {}, [], "true", 1,
      { requiredForPublishers: false },
      { requiredForPublishers: "true" },   // a string is not a boolean
      { requiredForPublishers: 1 },
      { requiredForPublishers: null },
      { RequiredForPublishers: true },     // wrong case, wrong field
    ]) {
      expect(gateFrom(shape), JSON.stringify(shape)).toEqual(GATE_OFF);
    }
  });

  it("is on only for the exact field, exactly true", () => {
    expect(gateFrom({ requiredForPublishers: true })).toEqual({
      requiredForPublishers: true,
    });
  });
});

describe("the copy", () => {
  it("does not claim publishing is blocked while the gate is off", () => {
    // The gate is off today and stays off until Elm/TCC issue credentials.
    // Telling a seller they cannot publish would be the product lying.
    const off = nafathCopy(GATE_OFF);
    expect(off.blocked).toBe("");
    expect(off.title).not.toContain("مطلوب");
  });

  it("says plainly that it is required once the gate is on", () => {
    const on = nafathCopy({ requiredForPublishers: true });
    expect(on.title).toContain("مطلوب");
    expect(on.blocked).not.toBe("");
  });

  it("is the app's NafathCopy word for word: the gate on, and the gate off with Nafath open (kNafathComingSoon false)", () => {
    const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/nafath/nafath_gate.dart"), "utf8")
      .replace(/'\s*\n\s*'/g, "");
    expect(dart).toContain("const bool kNafathComingSoon = false;");
    const on = nafathCopy({ requiredForPublishers: true }), off = nafathCopy(GATE_OFF);
    for (const w of [on.title, on.body, on.cta, on.blocked, off.title, off.body, off.cta]) expect(dart, w).toContain(`'${w}'`);
    // The open words, the third of NafathCopy.of's three: after `soon`'s.
    expect(dart.indexOf(`body: '${off.body}'`)).toBeGreaterThan(dart.indexOf("soon: true,"));
  });

  it("offers the same call to action either way", () => {
    expect(nafathCopy(GATE_OFF).cta).toBe(
      nafathCopy({ requiredForPublishers: true }).cta,
    );
  });
});

describe("the server's refusals", () => {
  it("reads not-configured as our problem, not the user's", () => {
    // It is the honest state until the credentials exist, and it must not
    // read like the person did something wrong.
    const text = nafathMessage("not_configured");
    expect(text).toContain("غير متاحة");
    expect(text).not.toContain("خطأ");
  });

  it("names the one-identity-one-account case specifically", () => {
    expect(nafathMessage("identity_taken")).toContain("حساب آخر");
  });

  it("falls back rather than showing a raw code", () => {
    expect(nafathMessage("something_new")).toBe(nafathMessage("error"));
    expect(nafathMessage("")).toBe("");
    expect(nafathMessage(null)).toBe("");
  });

  it("has Arabic for every code the server can send", () => {
    // Transcribed from `backend/functions/index.js`. A code with no entry would reach a
    // user as the generic fallback and hide what actually happened — so the
    // assertion is that each one is a KEY, not merely that it renders. `error`
    // is itself the fallback, which is why "differs from the fallback" would be
    // the wrong test.
    for (const code of [
      "ok", "not_configured", "too_many_attempts", "unknown_state",
      "state_used", "state_expired", "nonce_mismatch", "bad_request",
      "bad_code", "no_identity", "identity_taken", "error",
    ]) {
      expect(NAFATH_MESSAGE, code).toHaveProperty(code);
      expect(nafathMessage(code).length, code).toBeGreaterThan(10);
    }
  });
});

describe("when the prompt appears", () => {
  const base = {
    verified: false,
    dismissedForever: false,
    dismissedThisSession: false,
  };

  it("appears for an unverified account that has not dismissed it", () => {
    expect(shouldPrompt(base)).toBe(true);
  });

  it("never appears once verified, whatever was dismissed", () => {
    expect(shouldPrompt({ ...base, verified: true })).toBe(false);
  });

  it("respects «تخطٍّ الآن» and «لا تظهر مرة أخرى» alike", () => {
    expect(shouldPrompt({ ...base, dismissedThisSession: true })).toBe(false);
    expect(shouldPrompt({ ...base, dismissedForever: true })).toBe(false);
  });
});

// ------------------------------------------------------------ the header dot

describe("the badge cookie", () => {
  it("only ever draws a dot for an explicit no", () => {
    // The state that matters is the third one. A session minted before this
    // cookie existed carries no value, and telling that user they are
    // unverified when we have not looked is worse than telling them nothing.
    expect(dotFromCookie("0")).toBe(true);
    expect(dotFromCookie("1")).toBe(false);
    expect(dotFromCookie(null)).toBe(false);
    expect(dotFromCookie(undefined)).toBe(false);
    expect(dotFromCookie("")).toBe(false);
    expect(dotFromCookie("false")).toBe(false);
  });

  it("finds its own cookie and not one whose name merely ends the same way", () => {
    expect(nafathCookieValue("mokawlon_nafath=0")).toBe("0");
    expect(nafathCookieValue("a=1; mokawlon_nafath=1; b=2")).toBe("1");
    expect(nafathCookieValue("")).toBe(null);
    expect(nafathCookieValue("mokawlon_uid=%2B966500000001")).toBe(null);
    // `not_mokawlon_nafath` must not satisfy the match — the boundary is why
    // the pattern anchors on start-or-semicolon rather than searching loosely.
    expect(nafathCookieValue("not_mokawlon_nafath=0")).toBe(null);
  });
});

// ----------------------------------------------------------------- the badge

describe("the badge", () => {
  it("is granted only by a real boolean true", () => {
    // The lenient `asBool` would grant it for the STRING "true" and for any
    // non-zero number. This flag is what lets an account publish a regulated
    // property advertisement, and `firestore.rules` reads it as
    // `data.nafathVerified == true` — a client that were more generous would
    // show a verified badge on an account the rules refuse, which is the
    // product claiming the state vouched for somebody it did not.
    expect(badgeFrom(true)).toBe(true);
    for (const raw of ["true", "True", 1, -1, {}, [], "1", null, undefined]) {
      expect(badgeFrom(raw), JSON.stringify(raw)).toBe(false);
    }
  });
});

// ------------------------------------------------------- refusals from start

describe("what a failed nafathStart says", () => {
  it("treats a missing callable as an unfinished integration, not a retry", () => {
    // Observed on a device before the functions were deployed: the app said
    // «حاول مرة أخرى» for a callable that did not exist. Retrying cannot work,
    // and telling somebody to retry blames them for our own state.
    expect(startFailureCode({ code: "functions/not-found" })).toBe(
      "not_configured",
    );
    expect(startFailureCode({ code: "not-found" })).toBe("not_configured");
    expect(startFailureCode({ code: "functions/failed-precondition" })).toBe(
      "not_configured",
    );
  });

  it("strips the Firebase namespace and NOT a directory that looks like it", () => {
    // THE FIXTURE IS ASSEMBLED, NOT WRITTEN, and that is the whole point of this
    // test. Every other input here is a `"functions/…"` literal — path-shaped,
    // in a file that repo reorganisations demonstrably edit. A sweep that
    // rewrites both the strip in `nafath.ts` and those literals leaves them
    // agreeing with each other and every assertion green, while production —
    // which receives the real prefix from Firebase — falls through to a generic
    // error. The fixture and the thing it guards would have moved together.
    //
    // `join` defeats that: there is no `functions/` in this source to match.
    const NS = ["functions", "/"].join("");
    expect(startFailureCode({ code: NS + "not-found" })).toBe("not_configured");

    // AND THE NEGATIVE, which is what a directory rewrite would produce. A code
    // carrying a path prefix is not something Firebase sends, so it must NOT be
    // recognised — if this ever maps to `not_configured`, the strip has been
    // taught to accept a directory and the namespace check is gone.
    const AS_PATH = ["backend", "functions", "not-found"].join("/");
    expect(startFailureCode({ code: AS_PATH })).toBe("error");

    // The control: the mapping itself still works, so the two assertions above
    // are about the PREFIX rather than about a function that stopped resolving
    // anything at all.
    expect(startFailureCode({ code: "not-found" })).toBe("not_configured");
  });

  it("passes the server's own code through when there is one", () => {
    // `HttpsError`'s message is where the function puts the real reason.
    expect(startFailureCode({ message: "identity_taken" })).toBe(
      "identity_taken",
    );
    expect(startFailureCode({ message: "too_many_attempts" })).toBe(
      "too_many_attempts",
    );
    // A message that is not one of ours is not a code — fall to the class.
    expect(
      startFailureCode({ message: "INTERNAL", code: "functions/internal" }),
    ).toBe("error");
  });

  it("tells exhaustion apart, because the window refills on its own", () => {
    expect(startFailureCode({ code: "functions/resource-exhausted" })).toBe(
      "too_many_attempts",
    );
  });

  it("has an answer for nothing at all", () => {
    expect(startFailureCode(null)).toBe("error");
    expect(startFailureCode(undefined)).toBe("error");
    expect(startFailureCode({})).toBe("error");
  });
});

describe("what counts as a failure", () => {
  it("does not report a cancel as one", () => {
    // «إلغاء» is a choice. Drawing it in red is the product announcing a
    // failure at the moment it did what it was told.
    expect(isNafathFailure("cancelled")).toBe(false);
    expect(isNafathFailure("ok")).toBe(false);
    expect(isNafathFailure(null)).toBe(false);
    expect(isNafathFailure("")).toBe(false);
  });

  it("reports everything else as one", () => {
    for (const code of [
      "identity_taken",
      "not_configured",
      "state_expired",
      "no_identity",
      "start_failed",
      "error",
      "something_unknown",
    ]) {
      expect(isNafathFailure(code), code).toBe(true);
    }
  });

  it("has Arabic for every code the functions actually throw", () => {
    // `start_failed` is thrown by `nafathStart` and was missing from both
    // vocabularies; `cancelled` comes from the consent screen's own cancel
    // link. Both fell through to the generic fallback, and for `cancelled`
    // that fallback was wrong rather than merely vague.
    for (const code of ["start_failed", "cancelled"]) {
      expect(NAFATH_MESSAGE).toHaveProperty(code);
      expect(NAFATH_MESSAGE[code].length).toBeGreaterThan(0);
    }
  });
});
