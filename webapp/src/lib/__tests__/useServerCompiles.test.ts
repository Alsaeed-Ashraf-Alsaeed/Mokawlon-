// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

// EVERY "use server" FILE COMPILES AS `next build` COMPILES IT (site-phase2/sN7-swc.cjs, as a test): Next's own native SWC
// binding, the options its loader builds (getLoaderSWCOptions), the server-components and server-actions transforms on, the
// React Server layer (the browser layer for a file that opens with "use client"). Each file's inline Server Functions must
// compile and each must be registered once. In memory only: the binding is required directly from node_modules, never through
// loadBindings (which can download one), and nothing is written. Where no binding loads, ONE test says so and is skipped.
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const WEBAPP = join(__dirname, "..", "..", "..");
const SRC = join(WEBAPP, "src");
const requireHere = createRequire(join(WEBAPP, "package.json"));

type Triple = { platformArchABI: string };
type Binding = { transformSync: (src: string, isModule: boolean, options: Buffer) => { code: string } };
type LoaderOptions = Record<string, unknown> & { serverActions?: unknown };
type GetLoaderSWCOptions = (o: Record<string, unknown>) => LoaderOptions;

// The candidates are Next's own list for this machine (loadNative's), so a Linux box tries the gnu and musl builds.
const triples: Triple[] =
  (requireHere("next/dist/build/swc/index.js") as { getSupportedArchTriples: () => Record<string, Record<string, Triple[]>> })
    .getSupportedArchTriples()[process.platform]?.[process.arch] ?? [];
const attempts: string[] = [];
let binding: Binding | undefined;
for (const triple of triples) {
  const name = `@next/swc-${triple.platformArchABI}`;
  try {
    binding = requireHere(name) as Binding;
    break;
  } catch (error) {
    attempts.push(`${name}: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
}

const { getLoaderSWCOptions } = requireHere("next/dist/build/swc/options.js") as { getLoaderSWCOptions: GetLoaderSWCOptions };
const { WEBPACK_LAYERS } = requireHere("next/dist/lib/constants.js") as {
  WEBPACK_LAYERS: { reactServerComponents: string; appPagesBrowser: string };
};
const jsConfig = JSON.parse(readFileSync(join(WEBAPP, "tsconfig.json"), "utf8"));

/** next-swc-loader's options for one file, production, as `next build` asks for them. */
const optionsFor = (file: string, browser: boolean): LoaderOptions =>
  getLoaderSWCOptions({
    filename: file,
    development: false,
    isServer: !browser,
    pagesDir: undefined,
    appDir: join(SRC, "app"),
    // As next-swc-loader sets it: true only under a pages/ directory, and this site has none.
    isPageFile: false,
    isCacheComponents: false,
    hasReactRefresh: false,
    configDir: WEBAPP,
    jsConfig,
    relativeFilePathFromRoot: relative(WEBAPP, file),
    serverComponents: true,
    serverReferenceHashSalt: "",
    bundleLayer: browser ? WEBPACK_LAYERS.appPagesBrowser : WEBPACK_LAYERS.reactServerComponents,
    esm: true,
    pageExtensions: ["tsx", "ts", "jsx", "js"],
    // next.config.ts sets neither, so Next's defaults (false; undefined would drop out of the JSON the binding reads).
    useCacheEnabled: false,
    taintEnabled: false,
    trackDynamicImports: false,
  });

const compile = (file: string, source: string, browser: boolean): string =>
  binding!.transformSync(
    source,
    false,
    Buffer.from(JSON.stringify({ ...optionsFor(file, browser), filename: file, sourceFileName: file, sourceMaps: false })),
  ).code;

const DIRECTIVE = /^\s*["']use server["'];?\s*$/gm;
const directives = (source: string): number => source.match(DIRECTIVE)?.length ?? 0;
/** A file that opens with "use client" (past its header comments) is compiled as the browser bundle compiles it. */
const opensWithUseClient = (source: string): boolean =>
  /^["']use client["']/.test(source.replace(/^(?:\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/))*\s*/, ""));

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" || entry.name === "node_modules" ? [] : walk(path);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [path] : [];
  });
const FILES = walk(SRC)
  .map((path) => ({ path, rel: relative(WEBAPP, path), source: readFileSync(path, "utf8") }))
  .filter((f) => directives(f.source) > 0);

// The twelve at 52131d810, each with one inline Server Function (a board's or a list's «more»). A new one is compiled too;
// these are here so a walk that finds nothing cannot pass.
const KNOWN = [
  "src/app/contractor/[address]/reviews/page.tsx",
  "src/app/contractor/[address]/works/page.tsx",
  "src/app/contractors/(board)/page.tsx",
  "src/app/marketplace/(board)/page.tsx",
  "src/app/me/notifications/(inbox)/page.tsx",
  "src/app/me/offers/page.tsx",
  "src/app/me/ratings/page.tsx",
  "src/app/people/[door]/[key]/ratings/page.tsx",
  "src/app/properties/(board)/page.tsx",
  "src/app/requests/(board)/page.tsx",
  "src/components/ratings/ContractorLists.tsx",
  "src/components/ratings/ProfileLists.tsx",
];

if (!binding) {
  const reason =
    `SKIPPED: no @next/swc binding loads here (${process.platform}/${process.arch}: ` +
    `${attempts.join("; ") || "Next lists no native build for this machine"}), so no "use server" file was compiled`;
  describe('"use server" files compile as next build compiles them', () => {
    it(reason, (ctx) => {
      console.warn(reason);
      ctx.skip(reason);
    });
  });
} else {
  describe('"use server" files compile as next build compiles them', () => {
    it("the walk finds every known file, a lone directive line each, and the server-actions transform is on", () => {
      expect(FILES.map((f) => f.rel)).toEqual(expect.arrayContaining(KNOWN));
      expect(FILES.length).toBeGreaterThanOrEqual(KNOWN.length);
      // A comment that only names the directive is not one (lib/cursorUrl.ts).
      expect(directives(readFileSync(join(SRC, "lib/cursorUrl.ts"), "utf8"))).toBe(0);
      const server = optionsFor(join(SRC, KNOWN[4]), false);
      expect(server.serverActions).toMatchObject({ isReactServerLayer: true, isDevelopment: false });
    });

    it.each(FILES.map((f) => [f.rel, f] as const))("%s compiles, each Server Function registered once", (_rel, file) => {
      const browser = opensWithUseClient(file.source);
      const code = compile(file.path, file.source, browser);
      const count = directives(file.source);
      expect(code.match(/registerServerReference\(/g)?.length ?? 0).toBe(count);
      const manifest = code.match(/__next_internal_action_entry_do_not_use__ (\{.*?\}) \*\//)?.[1];
      expect(Object.keys(JSON.parse(manifest ?? "{}"))).toHaveLength(count);
    });

    // The check bites: two sources compiled under the inbox page's own name, each refused the way `next build` refuses it.
    const INBOX = join(SRC, KNOWN[4]);
    it("controls: an action that is not async is refused", () => {
      const source = 'export default function Page() {\n  function more() {\n    "use server";\n    return 1;\n  }\n  return more;\n}\n';
      expect(() => compile(INBOX, source, false)).toThrow(/Server Actions must be async functions/);
    });
    it('controls: an inline "use server" in a "use client" file is refused', () => {
      const source =
        '"use client";\nexport function List() {\n  async function more() {\n    "use server";\n    return 1;\n  }\n  return more;\n}\n';
      expect(opensWithUseClient(`// header\n${source}`)).toBe(true);
      expect(() => compile(INBOX, source, true)).toThrow(/not allowed to define inline "use server"/);
    });
  });
}
