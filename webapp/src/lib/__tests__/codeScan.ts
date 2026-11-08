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

/**
 * The modules a file loads with itself: an import's, an `export … from`'s, a require()'s — a template literal's too,
 * which the bundler puts in its caller's chunk — and an import()'s, wherever it sits: at a module's top level it runs
 * when the module loads, in a mount-time effect when its component mounts, in next/dynamic's or lazy()'s argument when
 * the part renders (the W-1 round-8 review's F2 and its verification's R2). Not followed: a type-only import or
 * export, all-inline-type included, which is erased; and an import() inside a function `onDemand` names, the nearest
 * named function around it deciding (a callback has no name of its own), which the caller declares runs only when
 * asked. A specifier that is not a literal is "(computed)", so a road the walk cannot follow is seen, not dropped.
 *
 * With `build`, what a build for the new backend loads on demand as well: a declared function's import() is followed
 * unless it sits on the Firebase side of a test of the build (builtSide), since asked, it runs; the form that fetches
 * its engine on opening and «خروج» load what is on their api side in that build (the W-1g-b guard).
 */
export function staticSpecifiers(path: string, onDemand: ReadonlySet<string> = new Set(), build?: ApiBuild, onAction: ReadonlySet<string> = new Set()): string[] {
  const found: string[] = [];
  const built = build !== undefined && readsBuiltSignIn(path, build.src);
  const typeOnly = (clause: ts.NamedImportBindings | ts.NamedExportBindings | undefined) =>
    clause !== undefined && (ts.isNamedImports(clause) || ts.isNamedExports(clause)) && clause.elements.length > 0 && clause.elements.every((e) => e.isTypeOnly);
  const literal = (node: ts.Node | undefined): string =>
    node !== undefined && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : COMPUTED;
  each(path, (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      if (clause?.isTypeOnly || (clause && !clause.name && typeOnly(clause.namedBindings))) return;
      found.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      if (node.isTypeOnly || typeOnly(node.exportClause)) return;
      found.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "require") {
      found.push(literal(node.arguments[0]));
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      // A function run only by a person's action (FIREBASE-SMS's loadSmsSignIn: «أو عبر رسالة نصية»), in either build:
      // what it loads is not what a page, or a form opening, loads.
      if (onAction.has(enclosingName(node))) return;
      const asked = onDemand.has(enclosingName(node));
      if (!asked || (build !== undefined && (!built || builtSide(node) !== "firebase"))) found.push(literal(node.arguments[0]));
    }
  });
  return found;
}

/** A build for the new backend: `src` holds lib/auth/builtSignIn, its one reading of the build's mode (W-1c). */
export type ApiBuild = { readonly src: string };

/**
 * Whether the file reads the build's mode by builtSignIn alone: the name is bound once in it, by an import, not renamed,
 * of the module that src's lib/auth/builtSignIn resolves to. A file where anything else is named builtSignIn — a
 * parameter, a variable (destructured or not), a function, a class, a catch clause, another import, or a property,
 * which this does not tell from a binding and counts the same — has no test of the build the walk reads, since a shadow
 * there is read by its spelling as the build's own (the W-1 round-9 review's F1). With one binding, every reference to
 * the name is that import.
 */
export function readsBuiltSignIn(path: string, src: string): boolean {
  const want = resolveFrom(src, path, "@/lib/auth/builtSignIn");
  if (want === null) return false;
  let imported = false;
  let other = 0;
  each(path, (node) => {
    if (!ts.isIdentifier(node) || node.text !== "builtSignIn" || (node.parent as ts.NamedDeclaration).name !== node) return;
    const owner = node.parent;
    const spec = ts.isImportSpecifier(owner) && !owner.propertyName ? owner.parent.parent.parent.moduleSpecifier : undefined;
    if (spec !== undefined && ts.isStringLiteral(spec) && resolveFrom(src, path, spec.text) === want) imported = true;
    else other++;
  });
  return imported && other === 0;
}

/**
 * Which build runs `node`, by the nearest test of the build around it — a conditional's or an if's, `builtSignIn ===
 * "api"` or `!==`, either way round: "api" on its api side, "firebase" on the other, "both" under none. Any other test
 * is no test, so what sits under it counts in both builds: a spelling this does not read makes the walk follow more,
 * never less. (The test's own condition holds no import(): read, it is a name and a literal.)
 */
function builtSide(node: ts.Node): "api" | "firebase" | "both" {
  for (let child: ts.Node = node, n = node.parent; n; child = n, n = n.parent) {
    let test: ts.Expression, yes: ts.Node;
    if (ts.isConditionalExpression(n)) [test, yes] = [n.condition, n.whenTrue];
    else if (ts.isIfStatement(n)) [test, yes] = [n.expression, n.thenStatement];
    else continue;
    const api = apiTest(test);
    if (api !== null) return (child === yes) === api ? "api" : "firebase";
  }
  return "both";
}

/** true for `builtSignIn === "api"`, false for `!==`, either way round, in parentheses or not; null for any other test. */
function apiTest(test: ts.Expression): boolean | null {
  let e = test;
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  if (!ts.isBinaryExpression(e)) return null;
  const op = e.operatorToken.kind;
  if (op !== ts.SyntaxKind.EqualsEqualsEqualsToken && op !== ts.SyntaxKind.ExclamationEqualsEqualsToken) return null;
  const name = (x: ts.Expression) => ts.isIdentifier(x) && x.text === "builtSignIn";
  const api = (x: ts.Expression) => ts.isStringLiteral(x) && x.text === "api";
  return (name(e.left) && api(e.right)) || (api(e.left) && name(e.right)) ? op === ts.SyntaxKind.EqualsEqualsEqualsToken : null;
}

/** What staticSpecifiers reads a specifier that is not a literal as: a road nobody can follow, kept in sight. */
export const COMPUTED = "(computed)";

/** The name of the nearest named function around `node` — its own, or the variable, property or method it is bound to
 *  — skipping callbacks, which have none; "" at a module's top level. */
function enclosingName(node: ts.Node): string {
  for (let n = node.parent; n; n = n.parent) {
    if (!ts.isFunctionLike(n)) continue;
    if ((ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n)) && n.name) return n.name.text;
    if ((ts.isMethodDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n)) && ts.isIdentifier(n.name)) return n.name.text;
    const bound = n.parent;
    if (bound && (ts.isVariableDeclaration(bound) || ts.isPropertyAssignment(bound)) && ts.isIdentifier(bound.name)) return bound.name.text;
  }
  return "";
}

/**
 * FIREBASE-SMS (7 Nov): the functions whose import() runs only when a PERSON acts, in either build — not when a page
 * loads and not when a form opens. The SMS half of the sign-in (Firebase's auth SDK) is fetched when «أو عبر رسالة نصية»
 * is used and the code asked for, so a WhatsApp sign-in on the new backend downloads no Firebase. One declaration for
 * every walk that passes through the sign-in's engine; engineOnDemand.test.ts pins who may call each.
 */
export const ON_ACTION: Readonly<Record<string, readonly string[]>> = {
  "components/auth/apiEngine.ts": ["loadSmsSignIn"],
};

/**
 * What loads with `entries` (relative to `src`): every file of ours their staticSpecifiers reach, relative to `src`,
 * and every package, each with a file that imports it. `onDemand` declares, per file (relative to `src`), the functions
 * whose import()s run only when asked; every other import() is followed, so one added anywhere in the reach is seen
 * until somebody declares it (the round-8 verification's R2). The entries are the caller's: for a page, routeEntries
 * lists what Next loads with it. With `build` "api", the declared functions' api sides are followed too: what a build
 * for the new backend loads, with the page and when asked (staticSpecifiers), its builtSignIn src's.
 */
export function staticReach(
  src: string, entries: string[], onDemand: Readonly<Record<string, readonly string[]>> = {}, build?: "api",
  onAction: Readonly<Record<string, readonly string[]>> = {},
): { files: string[]; packages: Map<string, string> } {
  const seen = new Set(entries.map((e) => join(src, e)));
  const queue = [...seen];
  const packages = new Map<string, string>();
  for (let i = 0; i < queue.length; i++) {
    const file = queue[i];
    const rel = relative(src, file).split(sep).join("/");
    for (const spec of staticSpecifiers(file, new Set(onDemand[rel] ?? []), build === "api" ? { src } : undefined, new Set(onAction[rel] ?? []))) {
      if (spec === COMPUTED || (!spec.startsWith(".") && !spec.startsWith("@/"))) {
        if (!packages.has(spec)) packages.set(spec, relative(src, file).split(sep).join("/"));
        continue;
      }
      const target = resolveFrom(src, file, spec);
      if (target !== null && !seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  return { files: [...seen].map((f) => relative(src, f).split(sep).join("/")).sort(), packages };
}

/** Next's file conventions that load with the pages under the folder holding them (routeEntries). */
export const ROUTE_CONVENTIONS = ["layout", "template", "error", "loading", "not-found", "forbidden", "unauthorized", "default", "global-error"];
const PAGE_EXTENSIONS = [".tsx", ".ts", ".jsx", ".js"];

/**
 * The files of Next's conventions that load with a route's page besides it: on every folder from app/ down to the
 * page's — route groups `(…)` included, when the page is inside one — each layout, template, error boundary,
 * loading state, not-found, forbidden and unauthorized page, default and global-error; a parallel route's slot on
 * the path is refused, not read. The root error
 * boundary downloads and runs on every page, and the root not-found's client part downloads on every page (measured
 * by the W-1 round-8 review, F2), so a list written by hand misses the file nobody named; this one is read from the
 * directory, and a file added there joins by itself. And Next's client instrumentation file, instrumentation-client,
 * under src/ or the project root beside it, which every page loads (the round-8 verification's R1). `route` is a path
 * of literal segments ("/login"); none, or more than one page for it, is an error, so a moved page cannot silently
 * empty the list. Relative to `src` (the root's file as `../`), sorted.
 */
export function routeEntries(src: string, route: string): string[] {
  const app = join(src, "app");
  const want = route.split("/").filter(Boolean);
  const prefix = (url: string[]) => url.length <= want.length && url.every((s, i) => s === want[i]);
  const pages: string[] = [];
  const walk = (dir: string, url: string[]): void => {
    if (url.length === want.length) {
      for (const ext of PAGE_EXTENSIONS) if (existsSync(join(dir, `page${ext}`))) pages.push(join(dir, `page${ext}`));
    }
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      // A private folder (`_x`) is no route. A parallel route's slot (`@x`) renders beside the pages under its
      // folder, with files of its own this list does not read; the site has none, and one is refused here rather
      // than left out.
      if (e.isDirectory() && e.name.startsWith("@")) throw new Error(`${route}: a parallel route's slot, ${relative(src, join(dir, e.name))}, on its path: routeEntries does not read slots`);
      if (!e.isDirectory() || e.name.startsWith("_")) continue;
      const next = e.name.startsWith("(") && e.name.endsWith(")") ? url : [...url, e.name];
      if (prefix(next)) walk(join(dir, e.name), next);
    }
  };
  walk(app, []);
  if (pages.length !== 1) throw new Error(`${route}: ${pages.length} page files found under app/, not one`);
  const out = [pages[0]];
  for (let dir = dirname(pages[0]); ; dir = dirname(dir)) {
    for (const name of ROUTE_CONVENTIONS) for (const ext of PAGE_EXTENSIONS) if (existsSync(join(dir, name + ext))) out.push(join(dir, name + ext));
    if (dir === app) break;
  }
  for (const dir of [src, dirname(src)]) {
    for (const ext of PAGE_EXTENSIONS) if (existsSync(join(dir, `instrumentation-client${ext}`))) out.push(join(dir, `instrumentation-client${ext}`));
  }
  return out.map((f) => relative(src, f).split(sep).join("/")).sort();
}

/** The files the build compiles whose code `has`, relative to `src` (a file outside it starts with `../`), sorted. */
export function compiledWhere(src: string, has: (path: string) => boolean): string[] {
  return [...compiledFiles(src).keys()]
    .map((file) => relative(src, file).split(sep).join("/"))
    .sort()
    .filter((p) => has(join(src, p)));
}
