// منصة مقاولون — what a sweep reads of the source as CODE, through TypeScript's own parser: a comment that mentions a
// name is not a use of it, and a use spelled another way than the one a text match looks for is still a use.
import ts from "typescript";
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";

/** Every .ts and .tsx file under `root`, the tests left out, relative to it with forward slashes, sorted. */
export function sourceFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((p) => /\.(ts|tsx)$/.test(p) && !p.includes("__tests__"))
    .map((p) => p.split(sep).join("/"))
    .sort();
}

function each(path: string, visit: (node: ts.Node) => void): void {
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const walk = (node: ts.Node): void => {
    visit(node);
    ts.forEachChild(node, walk);
  };
  walk(file);
}

/** The dotted reads in the file's code, as written (`process.env.NAME`). */
export function propertyReads(path: string): string[] {
  const found: string[] = [];
  each(path, (node) => {
    if (ts.isPropertyAccessExpression(node)) found.push(node.getText());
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
