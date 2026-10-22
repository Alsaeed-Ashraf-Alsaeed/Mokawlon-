// منصة مقاولون — what a sweep reads of the source as CODE, through TypeScript's own parser: a comment that mentions a
// name is not a use of it, and a use spelled another way than the one a text match looks for is still a use. And
// which files: every one the build compiles, src's and, outside it, what src's code imports (compiledWhere).
import ts from "typescript";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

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

/** The modules a file's code names to load: an import's, an `export … from`'s, an import()'s and a require()'s. */
export function specifiers(path: string): string[] {
  const found: string[] = [];
  each(path, (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      found.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require")) &&
      node.arguments.length > 0 &&
      (ts.isStringLiteral(node.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))
    ) {
      found.push(node.arguments[0].text);
    }
  });
  return found;
}

/** The compiled file a specifier in `from` names, `@/` read as tsconfig reads it; a package's, or none, is null. */
function resolveFrom(src: string, from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(src, spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
  if (base === null) return null;
  for (const tail of ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", "/index.ts", "/index.tsx", "/index.js"]) {
    const path = base + tail;
    if (COMPILED.test(path) && existsSync(path) && statSync(path).isFile()) return path;
  }
  return null;
}

/**
 * Every file the build compiles, with the hop it is first reached at: src's own files, the tests left out (hop 0),
 * and every file their code imports, and the files those import in turn. The website's server code calls
 * backend/core in-process, and a sweep of src alone read none of it (the W-1 round-5 review's Z1); and a test's file
 * that src's own code imports is compiled too, though no test is a start: what a test imports, vitest compiles, not
 * the build. Every road counts, a type-only import too, since the build's type check reads it and reading more only
 * makes a sweep stricter; a package is not ours to read.
 */
export function compiledFiles(src: string): Map<string, number> {
  const hop = new Map(sourceFiles(src).map((p) => [join(src, p), 0]));
  const queue = [...hop.keys()];
  for (let i = 0; i < queue.length; i++) {
    const file = queue[i];
    for (const spec of specifiers(file)) {
      const target = resolveFrom(src, file, spec);
      if (target !== null && !hop.has(target)) {
        hop.set(target, (hop.get(file) ?? 0) + 1);
        queue.push(target);
      }
    }
  }
  return hop;
}

/** The files the build compiles whose code `has`, relative to `src` (a file outside it starts with `../`), sorted. */
export function compiledWhere(src: string, has: (path: string) => boolean): string[] {
  return [...compiledFiles(src).keys()]
    .map((file) => relative(src, file).split(sep).join("/"))
    .sort()
    .filter((p) => has(join(src, p)));
}
