// منصة مقاولون — what the sweeps read (./codeScan): every file the build compiles, as code, and a name however it is
// spelt (the W-1 round-3 review's X4); and outside src, every file src's code imports, and theirs (the round-5 Z1). Held against a directory written for the test: one file per extension, each
// naming the mark or the Admin SDK another way, a comment that names both, text a page shows, and files the build
// does not compile. Each file is parsed as its own kind: read as TypeScript, the text a .jsx page shows would be a
// name, and an apostrophe in a .tsx page's text would open a string that hides the read after it.
import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { COMPILED, compiledFiles, compiledWhere, filesWhere, names, sourceFiles, stringValues } from "./codeScan";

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
