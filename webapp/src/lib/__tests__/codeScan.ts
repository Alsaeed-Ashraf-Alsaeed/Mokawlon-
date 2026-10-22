// منصة مقاولون — what a sweep reads of the source as CODE, through TypeScript's own parser: a comment that mentions a
// name is not a use of it, and a use spelled another way than the one a text match looks for is still a use.
import ts from "typescript";
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";

/**
 * Every extension the build compiles: TypeScript's and JavaScript's, ES module and CommonJS, since tsconfig has
 * allowJs. A sweep that read .ts and .tsx alone passed a .js file the build ships (the W-1 round-3 review's X4).
 */
export const COMPILED = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;

/** Every compiled file under `root`, the tests left out, relative to it with forward slashes, sorted. */
export function sourceFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((p) => COMPILED.test(p) && !p.includes("__tests__"))
    .map((p) => p.split(sep).join("/"))
    .sort();
}

/** How the parser reads a file, by its extension. */
function kind(path: string): ts.ScriptKind {
  if (path.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (path.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (/\.(js|mjs|cjs)$/.test(path)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function each(path: string, visit: (node: ts.Node) => void): void {
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, kind(path));
  const walk = (node: ts.Node): void => {
    visit(node);
    ts.forEachChild(node, walk);
  };
  walk(file);
}

/**
 * The names the file's code uses: every identifier, and every string literal's value. A read of `process.env.X`
 * names X however it is spelt — dotted, destructured (`const { X } = process.env`) or indexed (`process.env["X"]`)
 * — where a match on one spelling sees that one alone (X4). A comment names nothing.
 */
export function names(path: string): string[] {
  const found: string[] = [];
  each(path, (node) => {
    if (ts.isIdentifier(node)) found.push(node.text);
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) found.push(node.text);
  });
  return found;
}

/** The values of the string literals in the file's code: an import's, an import()'s, a require()'s, any other. */
export function stringValues(path: string): string[] {
  const found: string[] = [];
  each(path, (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) found.push(node.text);
  });
  return found;
}

/** The files under `root` whose code `has`, relative to it. */
export function filesWhere(root: string, has: (path: string) => boolean): string[] {
  return sourceFiles(root).filter((p) => has(join(root, p)));
}
