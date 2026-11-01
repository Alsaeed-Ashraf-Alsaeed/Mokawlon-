// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Each advert's on/off switch reads as the app's does (LABEL-1, 1 November 2026).
 *
 * The site's goods switch read «استئناف» where the app's my_listings_page reads «إعادة التشغيل», and the notice PS-1
 * sends a paused owner says «أعد تشغيله»: one product, two words for one button. The set is every switch an owner's
 * list draws, read from both clients' sources, so a label changed on one side alone fails here: the goods, the
 * property and the sponsored announcement. Each pair is the `isActive ? '<on>' : '<off>'` the source writes.
 */

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");

/** The one `<subject>.isActive ? '<on>' : '<off>'` a source writes, either quote. */
function pairIn(source: string, subject: string): [string, string][] {
  const re = new RegExp(`${subject}\\.isActive\\s*\\?\\s*(["'])([^"']+)\\1\\s*:\\s*(["'])([^"']+)\\3`, "g");
  return [...source.matchAll(re)].map((m) => [m[2], m[4]]);
}

const SWITCHES: [string, string, string, string, string][] = [
  ["the goods listing", "mobile-app/lib/ui/pages/my_listings_page.dart", "listing", "webapp/src/components/me/MyListingActions.tsx", "listing"],
  ["the property", "mobile-app/lib/ui/pages/my_properties_page.dart", "property", "webapp/src/components/properties/MyPropertyActions.tsx", "property"],
  ["the sponsored announcement", "mobile-app/lib/ui/pages/my_sponsored_ads_page.dart", "ad", "webapp/src/components/me/MyAdActions.tsx", "ad"],
];

describe("an owner's on/off switch reads the same on both clients", () => {
  for (const [what, dart, dartSubject, site, siteSubject] of SWITCHES) {
    it(what, () => {
      const app = pairIn(repo(dart), dartSubject), web = pairIn(repo(site), siteSubject);
      // Exactly one switch on each side: a second one would be a pair this test did not choose between.
      expect([app.length, web.length], `${dart}: ${JSON.stringify(app)}; ${site}: ${JSON.stringify(web)}`).toEqual([1, 1]);
      expect(web[0]).toEqual(app[0]);
    });
  }

  it("the goods switch says what the notice to a paused owner says (PS-1: «أعد تشغيله»)", () => {
    expect(pairIn(repo("webapp/src/components/me/MyListingActions.tsx"), "listing")[0]).toEqual(["إيقاف مؤقت", "إعادة التشغيل"]);
  });
});
