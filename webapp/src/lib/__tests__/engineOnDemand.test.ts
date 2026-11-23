// منصة مقاولون — the sign-in's and the signup's engines load when their form asks for them (W-1g): nothing Next loads
// with /login or /join — the page, and the layouts, error boundaries and the rest of its conventions on the page's
// path from the root, which every page shares — reaches Firebase, in either build, but by the form's own fetch; so
// neither those pages' own chunks nor a prefetch of them carries it. In a build for the new backend that fetch, and
// «خروج»'s, carry none either (W-1g-b). Measured before this: every build's /login
// downloaded both engines and Firebase's auth SDK, and so did every page a signed-out visitor opened, because the
// header's «دخول» links to /login and Next prefetches /login's chunks (W-1d, W-1f). What a page downloads is wider
// than its own chunks: a link prefetched once it scrolls into view brings its page's, and the footer's to /complaints
// still carries Firebase (the W-1 round-8 review's F1).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { COMPUTED, ON_ACTION, filesWhere, names, routeEntries, specifiers, staticReach, staticSpecifiers } from "./codeScan";

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/**
 * The functions whose import()s run only when asked, written out: each form's fetch of its engine, and «خروج». Every
 * other import() the walk meets is followed, at a module's top level and in a mount-time effect alike (the round-8
 * verification's R2), so a new one is seen until it is declared here; the map's loader is followed too, since what it
 * loads is Mapbox, not Firebase. A declaration excuses a function wherever it is called (R3), so who may call each is
 * pinned below; and it excuses whatever the function loads, the build's own engine with the other, so what each loads
 * in a build for the new backend is walked as well (W-1g-b).
 */
const ON_DEMAND: Record<string, string[]> = {
  "components/auth/engine.ts": ["loadSignInEngine"],
  "components/auth/signupChoice.ts": ["loadSignupEngine"],
  "components/auth/AccountMenu.tsx": ["signOut"],
};

describe("no static road to Firebase", () => {
  it("from what Next loads with /login and /join, the shell every page shares included, and with / and /contractors, in either build", () => {
    for (const route of ["/login", "/join", "/", "/contractors"]) {
      const { packages } = staticReach(SRC, routeEntries(SRC, route), ON_DEMAND);
      expect([...packages].filter(([spec]) => isFirebase(spec) || spec === COMPUTED), route).toEqual([]);
    }
  });

  it("the declared functions are the one exception: each holds an import(), and with none declared the walk reaches Firebase through a form's fetch", () => {
    for (const [file, fns] of Object.entries(ON_DEMAND)) {
      for (const fn of fns) {
        expect(staticSpecifiers(join(SRC, file), new Set([fn])).length, `${file}: ${fn}`).toBeLessThan(staticSpecifiers(join(SRC, file)).length);
      }
    }
    expect([...staticReach(SRC, routeEntries(SRC, "/login")).packages.keys()].filter(isFirebase)).toContain("firebase/auth");
  });

  it("nor, in a build for the new backend, from what its forms fetch when they open and «خروج» when it is pressed: each declared function followed on its api side, its Firebase side alone left out (W-1g-b)", () => {
    for (const route of ["/login", "/join", "/", "/contractors"]) {
      const { packages } = staticReach(SRC, routeEntries(SRC, route), ON_DEMAND, "api", ON_ACTION);
      expect([...packages].filter(([spec]) => isFirebase(spec) || spec === COMPUTED), route).toEqual([]);
    }
    // CONTROL: without its action declared, the api build's /login reaches Firebase's auth SDK through the SMS half —
    // the silence above is the declaration's, not a walk that never got there.
    expect([...staticReach(SRC, routeEntries(SRC, "/login"), ON_DEMAND, "api").packages.keys()].filter(isFirebase)).toContain("firebase/auth");
    // CONTROL: what the build adds to each declared function's file is its api side, exactly, so the silence above is
    // the api sides' and not a walk that skipped them; the Firebase side is the rest of its import()s.
    const apiSide: Record<string, string[]> = {
      "components/auth/engine.ts": ["./apiEngine"],
      "components/auth/signupChoice.ts": ["./apiSignupEngine"],
      "components/auth/AccountMenu.tsx": ["@/lib/api/auth"],
    };
    expect(Object.keys(apiSide).sort()).toEqual(Object.keys(ON_DEMAND).sort());
    for (const [file, api] of Object.entries(apiSide)) {
      const asked = staticSpecifiers(join(SRC, file), new Set(ON_DEMAND[file]), { src: SRC });
      const added = [...asked];
      for (const spec of staticSpecifiers(join(SRC, file), new Set(ON_DEMAND[file]))) {
        const at = added.indexOf(spec);
        expect(at, `${file}: ${spec}`).toBeGreaterThanOrEqual(0);
        added.splice(at, 1);
      }
      expect(added, file).toEqual(api);
    }
  });

  it("and the walk sees one where it is: its entries are read from app/, each Firebase engine imports Firebase, and the pages reach their forms and choosers", () => {
    // The entries are the directory's, so the root's error boundary and not-found page are among them, and a file added
    // on either path joins by itself; the round-8 review's F2 found both left out of a list written by hand.
    expect(routeEntries(SRC, "/login")).toEqual(expect.arrayContaining(["app/error.tsx", "app/layout.tsx", "app/login/layout.tsx", "app/login/page.tsx", "app/not-found.tsx"]));
    expect(routeEntries(SRC, "/join")).toEqual(expect.arrayContaining(["app/error.tsx", "app/join/page.tsx", "app/layout.tsx", "app/not-found.tsx"]));
    // A walk that saw nothing at all would pass the test above too.
    expect([...staticReach(SRC, ["components/auth/firebaseEngine.ts"]).packages.keys()].filter(isFirebase)).toContain("firebase/auth");
    expect([...staticReach(SRC, ["components/auth/firebaseSignupEngine.ts"]).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
    expect(staticReach(SRC, ["app/login/page.tsx"], ON_DEMAND).files).toEqual(expect.arrayContaining(["components/auth/PhoneOtpFlow.tsx", "components/auth/engine.ts"]));
    expect(staticReach(SRC, ["app/join/page.tsx"], ON_DEMAND).files).toEqual(expect.arrayContaining(["components/auth/SignupForm.tsx", "components/auth/signupChoice.ts"]));
  });
});

describe("each declared function runs when it is asked: its callers are pinned (the round-8 verification's R3)", () => {
  it("each engine loader is named by its own form alone, and each form by its own page alone", () => {
    const naming = (name: string) => filesWhere(SRC, (path) => names(path).includes(name));
    expect(naming("loadSignInEngine")).toEqual(["components/auth/PhoneOtpFlow.tsx", "components/auth/engine.ts"]);
    expect(naming("loadSignupEngine")).toEqual(["components/auth/SignupForm.tsx", "components/auth/signupChoice.ts"]);
    // The sign-in form is drawn by /login and by the public funnel (the review's S2, B0 round 3: one sign-in, the app's wall words, role fixed to customer).
    expect(naming("PhoneOtpFlow")).toEqual(["app/login/page.tsx", "components/QuoteRequestForm.tsx", "components/auth/PhoneOtpFlow.tsx"]);
    // The SMS half: named in the API engine alone, and called only from its two SMS branches.
    expect(naming("loadSmsSignIn")).toEqual(["components/auth/apiEngine.ts"]);
    const engine = readFileSync(join(SRC, "components/auth/apiEngine.ts"), "utf8");
    expect(engine.match(/await loadSmsSignIn\(\)/g)).toHaveLength(2);
    expect(engine).toMatch(/if \(channel === "sms"\) return \(await loadSmsSignIn\(\)\)\.sendSms\(phone\);/);
    expect(engine).toMatch(/if \(channel !== "sms"\) return step\(await verifyCode\(phone, code\), \(f\) => apiMessage\(f\.error\)\);\s+const sms = await loadSmsSignIn\(\);/);
    expect([...staticReach(SRC, ["components/auth/smsEngine.ts"]).packages.keys()].filter(isFirebase)).toEqual(expect.arrayContaining(["firebase/app", "firebase/auth"]));
    expect(naming("SignupForm")).toEqual(["app/join/page.tsx", "components/auth/SignupForm.tsx"]);
  });

  it("what the shell, / and /contractors load reaches neither form nor its loader, /login not the signup's, /join not the sign-in's", () => {
    const signIn = ["components/auth/PhoneOtpFlow.tsx", "components/auth/engine.ts"];
    const signUp = ["components/auth/SignupForm.tsx", "components/auth/signupChoice.ts"];
    const kept: Array<[string, string[]]> = [["/", [...signIn, ...signUp]], ["/contractors", [...signIn, ...signUp]], ["/login", signUp], ["/join", signIn]];
    for (const [route, none] of kept) {
      expect(staticReach(SRC, routeEntries(SRC, route), ON_DEMAND).files.filter((f) => none.includes(f)), route).toEqual([]);
    }
    // CONTROL: each page reaches its own form and loader, so the walk sees them where they are.
    expect(staticReach(SRC, routeEntries(SRC, "/login"), ON_DEMAND).files).toEqual(expect.arrayContaining(signIn));
    expect(staticReach(SRC, routeEntries(SRC, "/join"), ON_DEMAND).files).toEqual(expect.arrayContaining(signUp));
  });

  it("«خروج»'s signOut is called by the button's click alone", () => {
    const path = join(SRC, "components/auth/AccountMenu.tsx");
    const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const uses: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && node.text === "signOut") {
        const up = node.parent;
        const declared = ts.isFunctionDeclaration(up) && up.name === node;
        // `signOut: fbSignOut`, Firebase's own, renamed where the SDK is loaded.
        const sdk = ts.isBindingElement(up) && up.propertyName === node;
        if (!declared && !sdk) uses.push(ts.isJsxExpression(up) && ts.isJsxAttribute(up.parent) ? `${up.parent.name.getText()}={signOut}` : up.getText().slice(0, 60));
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    expect(uses).toEqual(["onClick={signOut}"]);
  });
});

describe("each chooser reaches its engines by import() alone", () => {
  const engines: Record<string, string[]> = {
    "components/auth/engine.ts": ["./apiEngine", "./firebaseEngine"],
    "components/auth/signupChoice.ts": ["./apiSignupEngine", "./firebaseSignupEngine"],
  };
  for (const [chooser, both] of Object.entries(engines)) {
    it(`${chooser}: both engines named, neither loaded with it but by its loader, declared on demand`, () => {
      const file = join(SRC, chooser);
      expect(specifiers(file)).toEqual(expect.arrayContaining(both));
      for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND[chooser])), engine).not.toContain(engine);
      // Undeclared, its loader's import()s are followed like any other.
      expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
    });
  }
});

describe("each form fetches its engine when it opens, and asks the chooser at every step", () => {
  it("the sign-in form: on opening, and in each of its three handlers", () => {
    const form = webapp("src/components/auth/PhoneOtpFlow.tsx");
    // On opening — and it says whether this sign-in can text the code, which draws the picker (FIREBASE-SMS).
    expect(form).toMatch(/useEffect\(\(\) => \{\s+loadSignInEngine\(\)\.then\(\(e\) => \{ if \(open\.current\) setSmsOffered\(e\.sms === true\); \}, \(\) => \{\}\);\s+\}, \[\]\);/);
    expect(form.match(/const engine = await loadSignInEngine\(\);/g)).toHaveLength(3);
  });

  it("the signup form: on opening, and in each of its two handlers", () => {
    const form = webapp("src/components/auth/SignupForm.tsx");
    // On opening — and, as the sign-in's, it says whether this signup can text the code, which draws the picker.
    expect(form).toMatch(/useEffect\(\(\) => \{\s+loadSignupEngine\(\)\.then\(\(e\) => \{ if \(open\.current\) setSmsOffered\(e\.sms === true\); \}, \(\) => \{\}\);\s+\}, \[\]\);/);
    expect(form.match(/const engine = await loadSignupEngine\(\);/g)).toHaveLength(2);
  });
});
