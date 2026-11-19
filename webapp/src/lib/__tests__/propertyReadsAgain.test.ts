// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// «عقاراتي» and the two boards read again when shown, as the app's my_properties_page, properties_page and
// marketplace_page do (ReadsAgainWhenShown): through D's one site helper (components/nav/ReadsAgainWhenShown.tsx), which
// hears the tab back in view, a back-forward restore and a return inside the site, at most once per QUIET_MS — where
// each had a visibilitychange listener of its own that heard the first alone.
const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (f: string) => readFileSync(join(ROOT, "mobile-app/lib/ui/pages", f), "utf8");
const site = (f: string) => readFileSync(join(__dirname, "..", "..", f), "utf8");

describe("the property lists read again through D's ReadsAgainWhenShown", () => {
  it("the app's three pages carry the mixin", () => {
    for (const f of ["my_properties_page.dart", "properties_page.dart", "marketplace_page.dart"]) {
      expect(dart(f), f).toMatch(/with [\w<>, ]*ReadsAgainWhenShown/);
    }
  });

  it("«عقاراتي» draws D's component, and its own stand-in is gone", () => {
    const page = site("app/me/properties/page.tsx");
    expect(page).toContain('import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
    expect(page).toContain("<ReadsAgainWhenShown />");
    expect(page).not.toContain("ReadsAgainOnReturn");
    expect(site("components/properties/MyPropertiesChrome.tsx")).not.toContain("visibilitychange");
  });

  it("both boards' scope reads again through the hook, a plain transition that does not dim the board", () => {
    const scope = site("components/boards/BoardScope.tsx");
    expect(scope).toContain("useReadsAgainWhenShown(() => startTransition(() => router.refresh()));");
    expect(scope).not.toContain("visibilitychange");
    for (const board of ["app/properties/(board)/page.tsx", "app/marketplace/(board)/page.tsx"]) {
      expect(site(board), board).toContain("BoardScope");
    }
  });
});
