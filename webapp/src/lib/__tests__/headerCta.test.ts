// منصة مقاولون — the site's main call to action is the app's centre destination (CENTRE-BUTTON; owner, 6 Nov 2026:
// "Centre button «أعلن» for all", the site "Yes, same as the app"): held to `publishLabel` and `openPrimaryAction` in
// home_page.dart by reading them, and to the header that draws it.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ADVERTISE, ESTIMATE, headerCta } from "@/lib/headerCta";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const home = repo("mobile-app/lib/ui/pages/home_page.dart");

describe("the header's call to action is the app's centre", () => {
  it("«أعلن» for a signed-in account, «احسب» for a guest — publishLabel's two, word for word", () => {
    const body = home.slice(home.indexOf("String get publishLabel {"), home.indexOf("}", home.indexOf("String get publishLabel {")));
    expect(body).toContain(`if (isGuestUser) return '${ESTIMATE.label}';`);
    expect(body).toContain(`return '${ADVERTISE.label}';`);
    expect(headerCta(true)).toEqual(ADVERTISE);
    expect(headerCta(false)).toEqual(ESTIMATE);
  });

  it("each opens what the app's opens: the advert form, the cost estimator — pages the site has", () => {
    const run = home.slice(home.indexOf("void openPrimaryAction() {"), home.indexOf("\n  }", home.indexOf("void openPrimaryAction() {")));
    expect(run).toMatch(/if \(isGuestUser\) \{\s*openCostEstimator\(\);\s*return;\s*\}\s*openPublishAd\(\);/);
    expect(existsSync(join(SRC, "app/me/ads/new/page.tsx"))).toBe(true);
    expect(existsSync(join(SRC, "app/cost-estimator/page.tsx"))).toBe(true);
    expect([ADVERTISE.href, ESTIMATE.href]).toEqual(["/me/ads/new", "/cost-estimator"]);
  });

  it("the header draws it from the browser's sign-in mark, in all three places, and no fixed one is left", () => {
    const header = web("components/SiteHeader.tsx");
    expect(header).toContain("const CTA = headerCta(useSignedIn());");
    expect(header.split("{CTA.label}").length - 1).toBe(3);
    expect(header).not.toMatch(/const CTA = \{/);
    // The property form is not lost: it stays in «العقارات».
    expect(header).toContain('{ href: "/me/properties/new", label: "أضف عقارك"');
  });
});
