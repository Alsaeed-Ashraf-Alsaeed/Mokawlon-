// منصة مقاولون — while visitors sign in on the new backend, every server door of the Firebase sign-in
// refuses, and the proxy's gate reads the new sign-in's cookie.
//
// Read from the SOURCE, because none of these files loads here: `server.ts` imports `server-only`,
// the session route imports the Admin SDK, and the proxy imports the database reader. What
// `signedInCookie` and `refuseFirebaseIdentity` answer is held in signInMode.test.ts; what this
// holds is that their callers call them, first, with the arguments that make them mean it.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compiledWhere, stringValues } from "./codeScan";

const src = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

/** The statements of an exported function's body, comments and blank lines left out, in order. */
function body(file: string, name: string): string[] {
  const text = src(file);
  const start = text.search(new RegExp(`export async function ${name}\\(`));
  expect(start, `${name} in ${file}`).toBeGreaterThanOrEqual(0);
  // The body opens on the first line ending in " {" — not "<{", which opens an object return type
  // that runs over several lines (currentSession's).
  const rest = text.slice(start).split("\n");
  const first = rest.findIndex((l) => / \{$/.test(l) && !/<\{$/.test(l));
  const lines: string[] = [];
  let depth = 0;
  for (const line of rest.slice(first).map((l, i) => (i === 0 ? "{" : l))) {
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
    const t = line.trim();
    if (t && !t.startsWith("//") && t !== "{") lines.push(t);
    if (depth === 0) break;
  }
  return lines;
}

describe("the Firebase sign-in's server doors refuse in api mode", () => {
  it.each(["currentPhone", "requirePhone", "currentSession"])(
    "%s() asks refuseFirebaseIdentity first, under its own name",
    (name) => {
      expect(body("lib/auth/server.ts", name)[0]).toBe(`refuseFirebaseIdentity(process.env, "${name}()");`);
    },
  );

  it("server.ts has no other export that reads the Firebase session cookie", () => {
    const exported = [...src("lib/auth/server.ts").matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
    expect(exported.sort()).toEqual(["currentPhone", "currentSession", "requirePhone"]);
  });

  it("adminAuth(), the way to the Admin SDK's auth, refuses first, so a door nobody listed fails by name too", () => {
    const admin = src("lib/firebase/admin.ts");
    expect(admin).toMatch(/export const adminAuth = \(\): Auth => \{\n {2}refuseFirebaseIdentity\(process\.env, "adminAuth\(\)"\);\n {2}return getAuth\(adminApp\(\)\);\n\};/);
    expect(admin.match(/getAuth\(/g)).toHaveLength(1);
  });

  it("no other server file reaches the Admin SDK's auth: admin.ts alone names any firebase-admin module", () => {
    // By value, over every source file, so a new importer is seen whatever it is called (Z4); and as CODE, through
    // the parser, so it is seen however it imports (A5, the W-1 round-2 review): an import, an import() and a
    // require() each name the module in a string, so every string in the code is read, and a comment that
    // mentions it is not one. In every file the build compiles, a .js file's import() included (X4, the round-3
    // review), and outside src every file src's code imports, and theirs: backend/core's (Z1, the round-5 review).
    // Any firebase-admin module, not only its auth: the package's root has no auth in 14.3.0, but a version that
    // brings back `admin.auth()` would open that door without a word in this diff.
    const naming = compiledWhere(join(__dirname, "..", ".."),
      (f) => stringValues(f).some((v) => v === "firebase-admin" || v.startsWith("firebase-admin/")));
    expect(naming).toEqual(["lib/firebase/admin.ts"]);
  });

  it("the session route's POST refuses before it reads the body or asks the Admin SDK; its DELETE does not", () => {
    const post = body("app/api/session/route.ts", "POST");
    expect(post.slice(0, 3)).toEqual([
      'if (signInFrom(process.env) === "api") {',
      'return NextResponse.json({ error: "firebase_sign_in_off" }, { status: 409 });',
      "}",
    ]);
    expect(body("app/api/session/route.ts", "DELETE").join("\n")).not.toContain("signInFrom");
  });
});

describe("the proxy's gate", () => {
  const proxy = src("proxy.ts");

  it("reads whichever sign-in is on, and is the only cookie the proxy reads", () => {
    expect(proxy).toContain("if (isSignedInRoute(pathname) && !request.cookies.has(signedInCookie(process.env))) {");
    expect(proxy.match(/request\.cookies\./g)).toHaveLength(1);
  });

  it("no longer names Firebase's cookie in its code (its comment may)", () => {
    const code = proxy.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(proxy).toContain("mokawlon_session"); // CONTROL: the comment that names it is what the stripping removes
    expect(code).not.toContain("mokawlon_session");
  });

  it("signInMode's copy of Firebase's cookie name is the session route's", () => {
    const route = /export const SESSION_COOKIE = "([^"]+)";/.exec(src("app/api/session/route.ts"));
    const copy = /const FIREBASE_SESSION_COOKIE = '([^']+)';/.exec(src("lib/auth/signInMode.ts"));
    expect(route?.[1]).toBe("mokawlon_session");
    expect(copy?.[1]).toBe(route?.[1]);
  });
});
