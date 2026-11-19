// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import ts from "typescript";
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * No public page that can answer 404 or redirect sits under a `loading.tsx` (PRE-1).
 *
 * A loading boundary streams the shell before the page under it runs, so the status line
 * is already 200 when the page decides: a `notFound()` answers 200 with a noindex (a soft
 * 404) and a `redirect()` or `permanentRedirect()` answers 200 with the redirect inside
 * the payload, where a crawler does not follow it. Measured on 1 November 2026 on a
 * production build: /marketplace/[slug], /properties/[id], /properties/city/[city],
 * /contractors/[city], /contractors/[city]/[trade] and /requests/[slug] answered 200 for
 * a missing address and for a variant city spelling, for a browser and a crawler alike.
 * The boards' skeletons moved into `(board)` route groups so they wrap the boards only.
 *
 * The mechanism read here is the import: a page can throw a navigation only through a
 * name imported from `next/navigation`. A helper that throws one on a page's behalf would
 * be invisible to that reading, so the second test holds that no module but a page
 * imports them, and fails rather than letting a helper widen the set unseen. And the
 * reading reads one spelling, `import { … } from "next/navigation"`, so the third holds
 * that every reference to the module is that spelling: a namespace import (`nav.notFound()`),
 * a default one, a re-export (a helper the page imports the throw through) or an `import()`
 * fails rather than passing blind (rev11's P-b on PRE-1).
 *
 * KNOWN BLIND SPOT, by construction: a `<Suspense>` in a layout or a template above a
 * throwing page streams the shell the same way (`loading.tsx` IS such a Suspense), and
 * nothing here reads one. None of the site's layouts or templates has one (2 Nov 2026).
 */

const APP = join(__dirname, "..", "..", "app");
const SRC = join(APP, "..");
const THROWS = ["notFound", "redirect", "permanentRedirect", "forbidden", "unauthorized"];

/** The signed-in trees, which keep their skeleton over every page: robots.ts disallows
 *  both, every response there is private, and no crawler or shared cache reads the status
 *  line — the not-found page and the client-side redirect render either way. A page in
 *  them may have a skeleton of its own for the same reason: «مراحل المشروع»'s, so its
 *  press draws the timeline's skeleton rather than /me's list rows first, and the inbox's, its notices' shapes (in a
 *  group, so the project door beside it is under none of it). */
const PRIVATE_BOUNDARIES = [
  "app/admin/loading.tsx", "app/me/loading.tsx", "app/me/chats/[id]/milestones/loading.tsx", "app/me/notifications/(inbox)/loading.tsx",
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? (name === "node_modules" ? [] : walk(path)) : [path];
  });
const rel = (path: string) => relative(SRC, path).split(sep).join("/");
const isModule = (path: string) => /\.(t|j)sx?$/.test(path) && !rel(path).includes("__tests__/");

/** The navigation throws a module imports from next/navigation, by name. */
function throwsImported(path: string): string[] {
  const text = readFileSync(path, "utf8");
  const names: string[] = [];
  for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']next\/navigation["']/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/)[0];
      if (THROWS.includes(name)) names.push(name);
    }
  }
  return names;
}

/** Every reference a module makes to next/navigation, and whether `throwsImported` reads it: a named import
 *  (`import { … }`, types too) is read; anything else is not. Read by TypeScript's parser, so a comment is none. */
function navigationReferences(path: string): { readable: boolean; text: string }[] {
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true,
    /x$/.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: { readable: boolean; text: string }[] = [];
  const named = (n: ts.Node) => ts.isStringLiteral(n) && n.text === "next/navigation";
  const visit = (n: ts.Node): void => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && named(n.moduleSpecifier)) {
      const clause = ts.isImportDeclaration(n) ? n.importClause : undefined;
      const readable = !!clause && !clause.name && !!clause.namedBindings && ts.isNamedImports(clause.namedBindings);
      found.push({ readable, text: n.getText() });
    } else if (ts.isCallExpression(n) && n.arguments.some(named)) {
      found.push({ readable: false, text: n.getText() });
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
  return found;
}

const files = walk(SRC).filter(isModule);
const pages = files.filter((f) => /\/page\.(t|j)sx?$/.test(f));
const boundaries = files.filter((f) => /\/loading\.(t|j)sx?$/.test(f));
const throwing = pages.filter((p) => throwsImported(p).length > 0);

describe("a loading boundary wraps no public page that answers 404 or redirects (PRE-1)", () => {
  it("no page under a public loading.tsx imports notFound, redirect or permanentRedirect", () => {
    const offenders: string[] = [];
    for (const boundary of boundaries) {
      if (PRIVATE_BOUNDARIES.includes(rel(boundary))) continue;
      const dir = join(boundary, "..");
      for (const page of throwing) {
        if (page.startsWith(dir + sep)) offenders.push(`${rel(page)} (${throwsImported(page).join(", ")}) under ${rel(boundary)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("only a page imports a navigation throw, so reading the pages reads the whole set", () => {
    const helpers = files.filter((f) => !pages.includes(f) && throwsImported(f).length > 0).map(rel);
    expect(helpers).toEqual([]);
  });

  it("every reference to next/navigation is the one spelling the reading reads, a named import", () => {
    const unread = files.flatMap((f) => navigationReferences(f).filter((r) => !r.readable).map((r) => `${rel(f)}: ${r.text}`));
    expect(unread).toEqual([]);
    // A presence control: the sweep reads the site's references, not nothing.
    expect(files.filter((f) => navigationReferences(f).length > 0).length).toBeGreaterThan(50);
  });

  it("the reading sees what it guards: the boards' boundaries, the measured pages, the private trees", () => {
    // Presence controls, so an empty walk or a regex that matches nothing cannot pass the first test.
    expect(boundaries.map(rel).sort()).toEqual([
      "app/admin/loading.tsx",
      "app/contractors/(board)/loading.tsx",
      "app/marketplace/(board)/loading.tsx",
      "app/me/chats/[id]/milestones/loading.tsx",
      "app/me/loading.tsx",
      "app/me/notifications/(inbox)/loading.tsx",
      "app/properties/(board)/loading.tsx",
      // The map's own skeleton (the whole screen, not the list's cards), under the same group: it wraps the map only.
      "app/properties/(board)/map/loading.tsx",
      "app/requests/(board)/loading.tsx",
    ]);
    expect(throwing.map(rel)).toEqual(expect.arrayContaining([
      "app/contractors/[city]/[trade]/page.tsx",
      "app/contractors/[city]/page.tsx",
      "app/marketplace/[slug]/page.tsx",
      "app/properties/[id]/page.tsx",
      "app/properties/city/[city]/page.tsx",
      "app/requests/[slug]/page.tsx",
    ]));
    // The private trees keep pages that throw under their skeleton: the exemption is in use, not stale.
    for (const boundary of PRIVATE_BOUNDARIES) {
      const dir = join(SRC, boundary, "..");
      expect(throwing.some((p) => p.startsWith(dir + sep)), boundary).toBe(true);
    }
  });
});
