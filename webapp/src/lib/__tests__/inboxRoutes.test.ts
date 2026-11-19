// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

// THE INBOX'S ROUTES, AS `next build` RESOLVES THEM (no build here): every page and route handler under src/app, keyed the way
// the build keys them («/me/notifications/(inbox)/page») and normalized with Next's own normalizeAppPath, then held to the two
// refusals the build makes over that list — next-app-loader's «two parallel pages that resolve to the same path» and
// validateAppPaths (build/index.js). So /me/notifications is (inbox)/page.tsx and nothing else, and the notice's project door
// stays its own route outside the group. That the group's loading.tsx and error.tsx draw inside its layout's MeShell is Next's
// nesting (a folder's loading.js and error.js sit inside the same folder's layout.js), with the layout held in inboxStates.test.ts.
import { createRequire } from "node:module";
import { existsSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const WEBAPP = join(__dirname, "..", "..", "..");
const APP = join(WEBAPP, "src", "app");
const requireHere = createRequire(join(WEBAPP, "package.json"));
const { normalizeAppPath } = requireHere("next/dist/shared/lib/router/utils/app-paths.js") as {
  normalizeAppPath: (route: string) => string;
};
const { validateAppPaths } = requireHere("next/dist/build/validate-app-paths.js") as {
  validateAppPaths: (appPaths: string[]) => void;
};

const ENTRY = /^(page|route)\.(tsx|ts|jsx|js)$/;
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : ENTRY.test(entry.name) ? [join(dir, entry.name)] : [],
  );
/** The build's key for a file: its path under app/, no extension («/me/notifications/(inbox)/page»). */
const keyOf = (file: string): string => `/${relative(APP, file).replace(/\.(tsx|ts|jsx|js)$/, "")}`;
const ENTRIES = walk(APP).map((file) => ({ file: relative(WEBAPP, file), key: keyOf(file), route: normalizeAppPath(keyOf(file)) }));

describe("the inbox's routes, as next build resolves the app tree", () => {
  it("the walk is the app tree: pages and route handlers, the inbox's among them", () => {
    expect(ENTRIES.length).toBeGreaterThan(50);
    expect(ENTRIES).toContainEqual({ file: "src/app/me/notifications/(inbox)/page.tsx", key: "/me/notifications/(inbox)/page", route: "/me/notifications" });
  });

  it("no two entries resolve to one path (next-app-loader's refusal), and Next's validateAppPaths takes the list", () => {
    const byRoute = new Map<string, string[]>();
    for (const e of ENTRIES) byRoute.set(e.route, [...(byRoute.get(e.route) ?? []), e.file]);
    expect([...byRoute].filter(([, files]) => files.length > 1)).toEqual([]);
    expect(() => validateAppPaths([...byRoute.keys()])).not.toThrow();
  });

  it("/me/notifications is (inbox)/page.tsx alone, under its group's layout, loading and error", () => {
    expect(ENTRIES.filter((e) => e.route === "/me/notifications").map((e) => e.file)).toEqual(["src/app/me/notifications/(inbox)/page.tsx"]);
    for (const part of ["layout", "loading", "error"]) expect(existsSync(join(APP, "me/notifications/(inbox)", `${part}.tsx`))).toBe(true);
    // No layout between /me and the group: the door below is not drawn inside the inbox's shell.
    expect(existsSync(join(APP, "me/notifications/layout.tsx"))).toBe(false);
  });

  it("the project door is its own route beside the group, not inside it", () => {
    expect(ENTRIES.filter((e) => e.route === "/me/notifications/project/[id]").map((e) => e.file)).toEqual([
      "src/app/me/notifications/project/[id]/page.tsx",
    ]);
  });

  it("the refusals bite: a second page on the inbox's path, and two slug names at one level", () => {
    const dup = [...ENTRIES.map((e) => e.route), normalizeAppPath("/me/notifications/(other)/page")];
    expect(new Set(dup).size).toBeLessThan(dup.length);
    expect(() => validateAppPaths(["/me/notifications/project/[id]", "/me/notifications/project/[slug]"])).toThrow();
  });
});
