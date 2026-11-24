// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The site's own stylesheet compiled with Tailwind for the utilities a test names: the CSS the browser would be given for them (no network, no plugin;
 * the theme's rem is 16 px and the root has no font-size). A helper of the tests, not a test.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";

const WEB = join(__dirname, "..", "..", "..");
const SRC = join(WEB, "src");
const read = (path: string) => readFileSync(path, "utf8");

export async function compiled(utilities: string[]): Promise<string> {
  const globals = read(join(SRC, "app/globals.css"));
  expect(globals).not.toMatch(/\bhtml\s*\{[^}]*font-size/);
  const { compile } = await import("tailwindcss");
  const load = async (id: string, base: string) => {
    const path = id === "tailwindcss" ? join(WEB, "node_modules/tailwindcss/index.css") : join(base, id);
    return { path, base: join(path, ".."), content: read(path) };
  };
  return (await compile(globals, { base: join(SRC, "app"), loadStylesheet: load, loadModule: async () => { throw new Error("no plugin"); } })).build(utilities);
}
