// منصة مقاولون — what the sweeps read (./codeScan): every file the build compiles, as code, and a name however it is
// spelt (the W-1 round-3 review's X4); and outside src, every file src's code imports, and theirs (the round-5 Z1). Held against a directory written for the test: one file per extension, each
// naming the mark or the Admin SDK another way, a comment that names both, text a page shows, and files the build
// does not compile. Each file is parsed as its own kind: read as TypeScript, the text a .jsx page shows would be a
// name, and an apostrophe in a .tsx page's text would open a string that hides the read after it.
import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { COMPILED, COMPUTED, compiledFiles, compiledWhere, filesWhere, names, ROUTE_CONVENTIONS, routeEntries, sourceFiles, staticReach, stringValues } from "./codeScan";

const MARK = "MOKAWLON_SCAN_MARK";
const FILES: Record<string, string> = {
  "dotted.ts": `export const a = process.env.${MARK};`,
  "destructured.tsx": `const { ${MARK}: b } = process.env;\nexport const B = () => <i>{b}</i>;`,
  "indexed.js": `export const c = process.env["${MARK}"];`,
  "template.jsx": `export const d = process.env[\`${MARK}\`];\nexport const D = () => <i>{d}</i>;`,
  "door.mjs": `export const e = () => import("firebase-admin/auth");`,
  "door.cjs": `module.exports = require("firebase-admin");`,
  "module.mts": `export const f: string | undefined = process.env.${MARK};`,
  "module.cts": `export const g = process.env.${MARK};`,
  "comment.ts": `// process.env.${MARK}, and import("firebase-admin/auth"), in a comment\nexport const h = 1;`,
  "shown.jsx": `export const S = () => <p>${MARK}</p>;`,
  "apostrophe.tsx": `export const C = () => <p>it's</p>; export const k = process.env.${MARK};`,
  "notes.md": `process.env.${MARK}`,
  "data.json": `{ "m": "${MARK}" }`,
  "__tests__/inside.test.ts": `export const i = process.env.${MARK};`,
};

let root: string;
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "mokawlon-codescan-"));
  mkdirSync(join(root, "__tests__"));
  for (const [path, text] of Object.entries(FILES)) writeFileSync(join(root, path), text);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("codeScan reads every file the build compiles, as code", () => {
  it("every extension the build compiles, and nothing else: the tests, notes and data left out", () => {
    expect(sourceFiles(root)).toEqual([
      "apostrophe.tsx", "comment.ts", "destructured.tsx", "door.cjs", "door.mjs", "dotted.ts", "indexed.js", "module.cts",
      "module.mts", "shown.jsx", "template.jsx",
    ]);
    for (const ext of ["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts"]) expect(COMPILED.test(`a.${ext}`), ext).toBe(true);
    for (const ext of ["md", "json", "css", "map"]) expect(COMPILED.test(`a.${ext}`), ext).toBe(false);
  });

  it("a name however the code spells it: dotted, destructured, indexed, a template; never in a comment or in text a page shows", () => {
    expect(filesWhere(root, (f) => names(f).includes(MARK))).toEqual([
      "apostrophe.tsx", "destructured.tsx", "dotted.ts", "indexed.js", "module.cts", "module.mts", "template.jsx",
    ]);
  });

  it("a module however the code reaches it, import() or require(), in .mjs and .cjs files too; never in a comment", () => {
    const admin = (f: string) => stringValues(f).some((v) => v === "firebase-admin" || v.startsWith("firebase-admin/"));
    expect(filesWhere(root, admin)).toEqual(["door.cjs", "door.mjs"]);
  });
});

// A src and what lies outside it, as the website's src and backend/core: every road out of src, a file only a second
// hop reaches, a test's file that src's own code imports (by `@/`, as tsconfig reads it), one only a test reaches, and
// one nothing reaches.
const TREE: Record<string, string> = {
  "src/imports.ts": `import { x } from "../outside/one.ts";\nexport const a = x;`,
  "src/required.js": `module.exports = require("../outside/required.cjs");`,
  "src/reexports.ts": `export * from "../outside/reexported";`,
  "src/types.ts": `import type { T } from "../outside/typed.ts";\nexport type U = T;`,
  "src/helped.tsx": `export const H = () => import("@/__tests__/helper");`,
  "src/package.ts": `export const p = () => import("firebase-admin/auth");`,
  "src/__tests__/helper.ts": `export { q } from "../../outside/helper-dep.ts";\nexport const r = process.env.${MARK};`,
  "src/__tests__/a.test.ts": `import "../../outside/test-only.ts";`,
  "outside/one.ts": `export { y as x } from "./two.ts";`,
  "outside/two.ts": `export const y = process.env.${MARK};`,
  "outside/required.cjs": `module.exports = 1;`,
  "outside/reexported.ts": `export const z = 1;`,
  "outside/typed.ts": `export type T = string;`,
  "outside/helper-dep.ts": `export const q = 1;`,
  "outside/test-only.ts": `export const w = process.env.${MARK};`,
  "outside/nobody.ts": `export const v = process.env.${MARK};`,
};
let tree: string;
beforeAll(() => {
  tree = mkdtempSync(join(tmpdir(), "mokawlon-codescan-tree-"));
  for (const dir of ["src/__tests__", "outside"]) mkdirSync(join(tree, dir), { recursive: true });
  for (const [path, text] of Object.entries(TREE)) writeFileSync(join(tree, path), text);
});
afterAll(() => rmSync(tree, { recursive: true, force: true }));

describe("codeScan reads what src's code imports, outside src too (the W-1 round-5 review's Z1)", () => {
  it("every road, an import, a require(), an `export … from`, a type-only import, an import() by `@/`, and on through the files it reaches; never what only a test or nothing imports, nor a package", () => {
    const src = join(tree, "src");
    const beyond = Object.fromEntries([...compiledFiles(src)].filter(([, hop]) => hop > 0).map(([file, hop]) => [relative(src, file), hop]));
    expect(beyond).toEqual({
      "../outside/one.ts": 1,
      "../outside/two.ts": 2,
      "../outside/required.cjs": 1,
      "../outside/reexported.ts": 1,
      "../outside/typed.ts": 1,
      "__tests__/helper.ts": 1,
      "../outside/helper-dep.ts": 2,
    });
  });

  it("so a sweep sees a reader two hops out of src, and one in a test's file src's code imports, and only those the build compiles", () => {
    expect(compiledWhere(join(tree, "src"), (f) => names(f).includes(MARK))).toEqual(["../outside/two.ts", "__tests__/helper.ts"]);
  });

  it("the website's src: backend/core's files it imports, and theirs, spec-filter.ts among them, which only a second hop reaches", () => {
    const src = join(__dirname, "..", "..");
    const outside = new Map([...compiledFiles(src)].filter(([file]) => !file.startsWith(src + sep)).map(([file, hop]) => [relative(src, file).split(sep).join("/"), hop]));
    const beyond = [...outside].filter(([, hop]) => hop > 1).map(([file]) => file);
    console.info(`codeScan: ${outside.size} files outside src, ${beyond.length} beyond the first hop: ${beyond.join(", ")}`);
    expect(outside.size).toBeGreaterThan(0);
    expect(outside.get("../../backend/core/src/spec-filter.ts")).toBe(2);
  });
});

// What loads with a page, and what only on demand (W-1g): each road from an entry to a file that imports a package of
// its own, so the packages the walk reports say which roads it took.
const LOADS: Record<string, string> = {
  "entry.ts": [
    `import type { T } from "./typed";`,
    `import { type D } from "./inline-typed";`,
    `export type { C } from "./type-exported";`,
    `import { a } from "./value";`,
    `export { b } from "./reexported";`,
    `const r = require("./required.cjs");`,
    "const t = require(`./templated.cjs`);",
    `export const later = () => import("./lazy");`,
    `import dynamic from "next/dynamic";`,
    `export const Part = dynamic(() => import("./dynamic-part"));`,
    `import { lazy as react_lazy } from "react";`,
    `export const Named = react_lazy(() => import("./lazy-named"));`,
    `import * as R from "react";`,
    `export const Member = R.lazy(() => import("./lazy-member"));`,
    `const wrap = (load: () => unknown) => load;`,
    `export const wrapped = wrap(() => import("./wrapped"));`,
    `void import("./top");`,
    `export function Component() { useEffect(() => { void import("./effect"); }, []); return null; }`,
    `export async function onClick() { return import("./asked"); }`,
    `export const which = (name: string) => import(name);`,
    `export const all = [a, r, t];`,
  ].join("\n"),
  "typed.ts": `import "pkg-typed";\nexport type T = 1;`,
  "inline-typed.ts": `import "pkg-inline-typed";\nexport type D = 1;`,
  "type-exported.ts": `import "pkg-type-exported";\nexport type C = 1;`,
  "value.ts": `import "pkg-value";\nexport const a = 1;`,
  "reexported.ts": `import "pkg-reexported";\nexport const b = 1;`,
  "required.cjs": `require("pkg-required");\nmodule.exports = 1;`,
  "lazy.ts": `import "pkg-lazy";\nexport const l = 1;`,
  "templated.cjs": `require("pkg-templated");\nmodule.exports = 1;`,
  "dynamic-part.ts": `import "pkg-dynamic";\nexport default function Part() { return null; }`,
  "lazy-named.ts": `import "pkg-lazy-named";\nexport default function Named() { return null; }`,
  "lazy-member.ts": `import "pkg-lazy-member";\nexport default function Member() { return null; }`,
  "wrapped.ts": `import "pkg-wrapped";\nexport default 1;`,
  "top.ts": `import "pkg-top";\nexport default 1;`,
  "effect.ts": `import "pkg-effect";\nexport default 1;`,
  "asked.ts": `import "pkg-asked";\nexport default 1;`,
};
let loads: string;
beforeAll(() => {
  loads = mkdtempSync(join(tmpdir(), "mokawlon-codescan-loads-"));
  for (const [path, text] of Object.entries(LOADS)) writeFileSync(join(loads, path), text);
});
afterAll(() => rmSync(loads, { recursive: true, force: true }));

describe("codeScan's static walk: what loads with an entry, every import() included but those declared on demand (W-1g)", () => {
  it("an import, an `export … from`, a require() (a template literal's too) and every import() — at the top level, in an effect, in next/dynamic, lazy() or any call — are followed; a type-only import or export is not; a computed specifier is seen as one", () => {
    // The round-8 review's F2 and its verification's R2: each of these loads its module with the page, or when the page
    // first renders, and each was a road the walk once missed.
    const { files, packages } = staticReach(loads, ["entry.ts"]);
    expect(files).toEqual([
      "asked.ts", "dynamic-part.ts", "effect.ts", "entry.ts", "lazy-member.ts", "lazy-named.ts", "lazy.ts", "reexported.ts",
      "required.cjs", "templated.cjs", "top.ts", "value.ts", "wrapped.ts",
    ]);
    expect([...packages.keys()].sort()).toEqual([
      COMPUTED, "next/dynamic", "pkg-asked", "pkg-dynamic", "pkg-effect", "pkg-lazy", "pkg-lazy-member", "pkg-lazy-named", "pkg-reexported",
      "pkg-required", "pkg-templated", "pkg-top", "pkg-value", "pkg-wrapped", "react",
    ]);
  });

  it("an import() inside a function declared on demand is not followed, the nearest named function around it deciding, through a callback", () => {
    const declared = (fns: string[]) => staticReach(loads, ["entry.ts"], { "entry.ts": fns }).files;
    expect(declared(["onClick", "later"])).not.toEqual(expect.arrayContaining(["asked.ts"]));
    expect(declared(["onClick", "later"])).not.toContain("lazy.ts");
    expect(declared(["onClick", "later"])).toContain("effect.ts");
    // The effect's callback has no name: its import() is the component's, and declared with it.
    expect(declared(["Component"])).not.toContain("effect.ts");
    expect(declared(["Component"])).toEqual(expect.arrayContaining(["asked.ts", "lazy.ts", "top.ts"]));
    // The declaration is per file: another file's function of that name is not this one.
    expect(staticReach(loads, ["entry.ts"], { "value.ts": ["onClick"] }).files).toContain("asked.ts");
  });
});

// A declared function's import()s in a build for the new backend (W-1g-b): each file holds the build's own test in
// one spelling, or a test that is not the build's, and each import() a module of its own. The build's builtSignIn is
// lib/auth/builtSignIn here; other/ holds a module whose path only ends the same way.
const IMPORTED = `import { builtSignIn } from "@/lib/auth/builtSignIn";\nexport const keep = builtSignIn;\n`;
const BUILDS: Record<string, string> = {
  "lib/auth/builtSignIn.ts": `export const builtSignIn = "api" as string;\nexport const other = "api" as string;`,
  "chooser.ts": [
    `import { builtSignIn } from "@/lib/auth/builtSignIn";`,
    `export function load() { return builtSignIn === "api" ? import("./api-side") : import("./firebase-side"); }`,
    `export async function press() {`,
    `  if ("api" !== builtSignIn) { await import("./firebase-press"); } else { await import("./api-press"); }`,
    `  await import("./always");`,
    `}`,
    `export function loose(mode: string) { return mode === "api" ? import("./loose-api") : import("./loose-other"); }`,
    `export function joined() { return builtSignIn === "api" && import("./joined"); }`,
    `export function wrapped() { return (builtSignIn === "api") ? import("./paren-api") : import("./paren-firebase"); }`,
    `export function named() { return builtSignIn === "firebase" ? import("./named-firebase") : import("./named-other"); }`,
  ].join("\n"),
  "relative.ts": `import { builtSignIn } from "./lib/auth/builtSignIn";\nexport function load() { return builtSignIn === "api" ? import("./relative-api") : import("./relative-firebase"); }`,
  "shadowed.ts": `const builtSignIn = "api" as string;\nexport function load() { return builtSignIn === "api" ? import("./shadow-api") : import("./shadow-firebase"); }`,
  "renamed.ts": `import { other as builtSignIn } from "@/lib/auth/builtSignIn";\nexport function load() { return builtSignIn === "api" ? import("./renamed-api") : import("./renamed-firebase"); }`,
  "elsewhere.ts": `import { builtSignIn } from "./not-the-build";\nexport function load() { return builtSignIn === "api" ? import("./elsewhere-api") : import("./elsewhere-firebase"); }`,
  // The W-1 round-9 review's F1: with the import present, each of these binds the name again, and its test is the
  // shadow's, not the build's.
  "param.ts": IMPORTED + `export function load(builtSignIn: string) { return builtSignIn === "api" ? import("./param-api") : import("./param-firebase"); }`,
  "inner.ts": IMPORTED + `export function load() { const builtSignIn: string = "firebase"; return builtSignIn === "api" ? import("./inner-api") : import("./inner-firebase"); }`,
  "destructured.ts": IMPORTED + `export function load({ builtSignIn }: { builtSignIn: string }) { return builtSignIn === "api" ? import("./destructured-api") : import("./destructured-firebase"); }`,
  "block.ts": IMPORTED + `export function load(on: boolean) { if (on) { let builtSignIn = "firebase"; return builtSignIn === "api" ? import("./block-api") : import("./block-firebase"); } return null; }`,
  "caught.ts": IMPORTED + `export function load() { try { throw "firebase"; } catch (builtSignIn) { return builtSignIn === "api" ? import("./caught-api") : import("./caught-firebase"); } }`,
  "other/lib/auth/builtSignIn.ts": `export const builtSignIn = "api" as string;`,
  "other/suffix.ts": `import { builtSignIn } from "./lib/auth/builtSignIn";\nexport function load() { return builtSignIn === "api" ? import("./suffix-api") : import("./suffix-firebase"); }`,
  ...Object.fromEntries(
    ["api-side", "firebase-side", "firebase-press", "api-press", "always", "loose-api", "loose-other", "joined", "shadow-api", "shadow-firebase", "renamed-api", "renamed-firebase",
      "elsewhere-api", "elsewhere-firebase", "paren-api", "paren-firebase", "named-firebase", "named-other", "relative-api", "relative-firebase",
      "param-api", "param-firebase", "inner-api", "inner-firebase", "destructured-api", "destructured-firebase", "block-api", "block-firebase",
      "caught-api", "caught-firebase", "other/suffix-api", "other/suffix-firebase"]
      .map((name) => [`${name}.ts`, "export default 1;"]),
  ),
};
let builds: string;
beforeAll(() => {
  builds = mkdtempSync(join(tmpdir(), "mokawlon-codescan-builds-"));
  for (const [path, text] of Object.entries(BUILDS)) {
    mkdirSync(dirname(join(builds, path)), { recursive: true });
    writeFileSync(join(builds, path), text);
  }
});
afterAll(() => rmSync(builds, { recursive: true, force: true }));
// And a source holding no lib/auth/builtSignIn: nothing there is the build's test.
const BARE: Record<string, string> = {
  "chooser.ts": `import { builtSignIn } from "@/lib/auth/builtSignIn";\nexport function load() { return builtSignIn === "api" ? import("./bare-api") : import("./bare-firebase"); }`,
  "bare-api.ts": "export default 1;",
  "bare-firebase.ts": "export default 1;",
};
let bare: string;
beforeAll(() => {
  bare = mkdtempSync(join(tmpdir(), "mokawlon-codescan-bare-"));
  for (const [path, text] of Object.entries(BARE)) writeFileSync(join(bare, path), text);
});
afterAll(() => rmSync(bare, { recursive: true, force: true }));

describe("codeScan's static walk for a build for the new backend: a declared function's import()s on its api side (W-1g-b)", () => {
  it("followed on the api side of builtSignIn's test, `===` or `!==`, either way round, in parentheses or not, and under none; left out on its Firebase side alone; a test of another name or value, or of a builtSignIn renamed, not imported, imported from another module, or bound again in the file, is no test", () => {
    const declared = {
      "chooser.ts": ["load", "press", "loose", "joined", "wrapped", "named"],
      ...Object.fromEntries(["relative.ts", "shadowed.ts", "renamed.ts", "elsewhere.ts", "param.ts", "inner.ts", "destructured.ts", "block.ts", "caught.ts", "other/suffix.ts"].map((f) => [f, ["load"]])),
    };
    const entries = Object.keys(declared);
    expect(staticReach(builds, entries, declared, "api").files).toEqual([
      "always.ts", "api-press.ts", "api-side.ts", "block-api.ts", "block-firebase.ts", "block.ts", "caught-api.ts", "caught-firebase.ts",
      "caught.ts", "chooser.ts", "destructured-api.ts", "destructured-firebase.ts", "destructured.ts", "elsewhere-api.ts",
      "elsewhere-firebase.ts", "elsewhere.ts", "inner-api.ts", "inner-firebase.ts", "inner.ts", "joined.ts", "lib/auth/builtSignIn.ts",
      "loose-api.ts", "loose-other.ts", "named-firebase.ts", "named-other.ts", "other/lib/auth/builtSignIn.ts", "other/suffix-api.ts",
      "other/suffix-firebase.ts", "other/suffix.ts", "param-api.ts", "param-firebase.ts", "param.ts", "paren-api.ts", "relative-api.ts",
      "relative.ts", "renamed-api.ts", "renamed-firebase.ts", "renamed.ts", "shadow-api.ts", "shadow-firebase.ts", "shadowed.ts",
    ]);
    // In a source with no builtSignIn of its own, an import of one that resolves to nothing reads nothing.
    expect(staticReach(bare, ["chooser.ts"], { "chooser.ts": ["load"] }, "api").files).toEqual(["bare-api.ts", "bare-firebase.ts", "chooser.ts"]);
    // Without the build, a declared function's import()s are not followed at all, as before.
    expect(staticReach(builds, entries, declared).files).toEqual([
      "block.ts", "caught.ts", "chooser.ts", "destructured.ts", "elsewhere.ts", "inner.ts", "lib/auth/builtSignIn.ts",
      "other/lib/auth/builtSignIn.ts", "other/suffix.ts", "param.ts", "relative.ts", "renamed.ts", "shadowed.ts",
    ]);
  });
});

// What Next loads with a page besides it (the round-8 review's F2): the conventions on every folder from app/ down to
// the page's, read from the directory, route groups included, private folders and other routes left out.
const ROUTES: Record<string, string> = {
  "app/layout.tsx": "", "app/template.tsx": "", "app/error.tsx": "", "app/global-error.tsx": "", "app/loading.tsx": "",
  "app/not-found.tsx": "", "app/page.tsx": "",
  "app/(auth)/layout.tsx": "", "app/(auth)/login/page.tsx": "", "app/(auth)/login/error.tsx": "", "app/(auth)/login/Form.tsx": "",
  "app/join/layout.tsx": "", "app/join/page.tsx": "",
  "app/_parts/layout.tsx": "", "app/other/layout.tsx": "", "app/other/page.tsx": "",
  "instrumentation-client.ts": "",
};
const write = (files: Record<string, string>): string => {
  const root = mkdtempSync(join(tmpdir(), "mokawlon-codescan-routes-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
};
let routes: string;
beforeAll(() => { routes = write(ROUTES); });
afterAll(() => rmSync(routes, { recursive: true, force: true }));

describe("routeEntries: what Next loads with a route's page, read from app/", () => {
  it("the page, and each convention on its folders from the root, a route group's included", () => {
    expect(routeEntries(routes, "/login")).toEqual([
      "app/(auth)/layout.tsx", "app/(auth)/login/error.tsx", "app/(auth)/login/page.tsx",
      "app/error.tsx", "app/global-error.tsx", "app/layout.tsx", "app/loading.tsx", "app/not-found.tsx", "app/template.tsx",
      "instrumentation-client.ts",
    ]);
    expect(routeEntries(routes, "/join")).toEqual([
      "app/error.tsx", "app/global-error.tsx", "app/join/layout.tsx", "app/join/page.tsx",
      "app/layout.tsx", "app/loading.tsx", "app/not-found.tsx", "app/template.tsx", "instrumentation-client.ts",
    ]);
    expect(ROUTE_CONVENTIONS).toEqual(["layout", "template", "error", "loading", "not-found", "forbidden", "unauthorized", "default", "global-error"]);
  });

  it("Next's client instrumentation file at the project root, beside src/, is every route's too (the round-8 verification's R1)", () => {
    const root = write({ "src/app/layout.tsx": "", "src/app/x/page.tsx": "", "instrumentation-client.js": "" });
    try {
      expect(routeEntries(join(root, "src"), "/x")).toEqual(["../instrumentation-client.js", "app/layout.tsx", "app/x/page.tsx"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("no page, two pages for one route, or a parallel route's slot on the path is an error, not a shorter list", () => {
    expect(() => routeEntries(routes, "/nowhere")).toThrow("/nowhere: 0 page files found under app/, not one");
    const twice = write({ "app/(a)/x/page.tsx": "", "app/(b)/x/page.tsx": "" });
    const slot = write({ "app/layout.tsx": "", "app/x/page.tsx": "", "app/@modal/default.tsx": "" });
    try {
      expect(() => routeEntries(twice, "/x")).toThrow("/x: 2 page files found under app/, not one");
      expect(() => routeEntries(slot, "/x")).toThrow("a parallel route's slot, app/@modal, on its path");
    } finally {
      rmSync(twice, { recursive: true, force: true });
      rmSync(slot, { recursive: true, force: true });
    }
  });
});
