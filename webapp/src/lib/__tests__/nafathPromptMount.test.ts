// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

// The app asks for Nafath on its home (C8's NafathPrompt: once per browser session, again after 30 min hidden), so the
// site mounts the new introduction on its home and «حسابي» / «ملفي» keep only the banner.
describe("the Nafath introduction is the home's", () => {
  it("the home mounts the new NafathPrompt, with no props", () => {
    const home = read("app/page.tsx");
    expect(home).toContain('import { NafathPrompt } from "@/components/me/nafath/NafathPrompt";');
    expect(home).toMatch(/<NafathPrompt \/>/);
  });

  it("«حسابي» and «ملفي» no longer mount the old prompt, and keep the banner", () => {
    for (const p of ["app/me/page.tsx", "app/me/profile/page.tsx"]) {
      const src = read(p);
      expect(src).not.toMatch(/<NafathPrompt\b/);
      expect(src).toMatch(/<NafathBanner\b/);
    }
  });
});
