// منصة مقاولون — the header's mark on the new backend (W-1f): `mk_in`, read the way the API reads its own cookies,
// under the name the API sets it by, and the header drawing «حسابي» from it and signing out through A5.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SIGNED_IN_MARK, holdsSignIn } from "@/lib/auth/signedInMark";

const webapp = (p: string) => readFileSync(join(__dirname, "..", "..", "..", p), "utf8");
const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");

describe("the mark", () => {
  it("is held only by mk_in=1: the first of a repeated name, as core reads a cookie, and nothing that only resembles it", () => {
    expect(holdsSignIn("mk_in=1")).toBe(true);
    expect(holdsSignIn("mk_at=x; mk_in=1; other=2")).toBe(true);
    expect(holdsSignIn("mk_in=1; mk_in=0")).toBe(true);
    for (const header of ["", undefined, null, "mk_in=0", "mk_in=", "mk_in=true", "mk_inx=1", "xmk_in=1", "mk_in=0; mk_in=1", "mokawlon_uid=+966590008001"]) {
      expect(holdsSignIn(header), String(header)).toBe(false);
    }
  });

  it("is the cookie the API sets: the site reads the name the API writes", () => {
    const set = /const SIGNED_IN_COOKIE = '([^']*)';/.exec(repo("backend/api/src/auth-routes.ts"));
    expect(set?.[1]).toBe(SIGNED_IN_MARK);
    expect(SIGNED_IN_MARK).toBe("mk_in");
  });
});

describe("the header in a build for the new backend", () => {
  const menu = webapp("src/components/auth/AccountMenu.tsx");
  const signOut = menu.slice(menu.indexOf("async function signOut()"));
  const apiBranch = signOut.slice(signOut.indexOf('if (builtSignIn === "api") {'), signOut.indexOf("} else {"));

  it("draws «حسابي» from the mark, and from Firebase's uid cookie only in a Firebase build", () => {
    expect(menu).toContain('return builtSignIn === "api" ? holdsSignIn(document.cookie) : readUid() !== "";');
    expect(menu).toContain("const signedIn = ready && readSignedIn();");
    expect(menu).toContain("if (!signedIn) {");
  });

  it("signs out through A5, and only once A5 has done it: the mark is dropped and the person sent home after", () => {
    expect(apiBranch).toContain('const { logout } = await import("@/lib/api/auth");');
    const asked = apiBranch.indexOf("if (!(await logout()).ok) return;");
    expect(asked).toBeGreaterThan(0);
    expect(apiBranch.indexOf("document.cookie = `${SIGNED_IN_MARK}=; Max-Age=0; path=/`;")).toBeGreaterThan(asked);
    expect(signOut.indexOf('router.replace("/");')).toBeGreaterThan(signOut.indexOf("} else {"));
  });

  it("takes Firebase's branch only in a Firebase build: the SDK is imported in that branch alone", () => {
    expect(apiBranch).not.toMatch(/firebase/);
    const fb = signOut.slice(signOut.indexOf("} else {"));
    expect(fb).toContain('import("firebase/auth")');
    expect(menu.split('import("firebase/auth")').length - 1, "the SDK imported anywhere else in the header").toBe(1);
  });

  it("draws no Nafath dot in that build: nothing there writes the cookie it reads", () => {
    expect(menu).toContain('signedIn && builtSignIn !== "api"');
  });
});
