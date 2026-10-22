// منصة مقاولون — what the sweeps read (./codeScan): every file the build compiles, as code, and a name however it is
// spelt (the W-1 round-3 review's X4). Held against a directory written for the test: one file per extension, each
// naming the mark or the Admin SDK another way, a comment that names both, text a page shows, and files the build
// does not compile. Each file is parsed as its own kind: read as TypeScript, the text a .jsx page shows would be a
// name, and an apostrophe in a .tsx page's text would open a string that hides the read after it.
import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COMPILED, filesWhere, names, sourceFiles, stringValues } from "./codeScan";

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
