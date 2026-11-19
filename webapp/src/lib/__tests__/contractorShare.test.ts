// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contractorShareText, SHARE_INTRO, type ContractorDetailView } from "@/lib/models/contractorDetail";
import { cardStarsShareLine } from "@/lib/models/contractorCard";
import { shareData } from "@/components/ShareButton";

/**
 * «مشاركة» on a contractor's page sends the app's WhatsApp message (each_worker_page.dart's `_shareProfile`, ca314bb9), with
 * the card's stars in words (reputation_badge.dart's cardStarsShareLine), beside the page's link.
 */
const REPO = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(REPO, "mobile-app/lib", p), "utf8");
const PAGE_DART = dart("ui/pages/each_worker_page.dart");
const BADGE_DART = dart("ui/widgets/request/reputation_badge.dart");
const SITE = (p: string) => readFileSync(join(__dirname, "../..", p), "utf8");

type Shared = Pick<ContractorDetailView, "name" | "trades" | "city" | "overall" | "rating" | "writeKey">;
const view = (over: Partial<Shared> = {}): Shared => ({
  name: "مؤسسة البناء", trades: ["سباكة", "كهرباء", "دهانات", "بلاط"], city: "الرياض",
  overall: { count: 12, avg: 4.8 }, rating: { value: 4.6, count: 5 }, writeKey: null, ...over,
});
const lines = (v: Shared) => contractorShareText(v).split("\n");

describe("a shared contractor is the app's message", () => {
  it("in the app's words", () => {
    expect(PAGE_DART).toContain(`<String>['${SHARE_INTRO}', '']`);
    expect(PAGE_DART).toContain("lines.add('الاسم: ${worker.name}');");
    expect(PAGE_DART).toContain("lines.add('التخصص: ${trades.take(3).join('، ')}');");
    expect(PAGE_DART).toContain("lines.add('المنطقة: ${worker.location.trim()}');");
    expect(PAGE_DART).toContain("lines.join('\\n')");
    expect(BADGE_DART).toContain("? 'التقييم: $number من 5، ${arabicCounted(stars.count, kRatingCountForms)}'");
    expect(BADGE_DART).toContain(": 'التقييم: $number من 5';");
    expect(BADGE_DART).toContain("rating.clamp(0, 5).toStringAsFixed(1)");
    expect(BADGE_DART).toContain("kRatingCountForms = <String>['تقييم واحد', 'تقييمان', 'تقييمات', 'تقييمًا']");
  });

  it("line for line: the intro, a blank line, the name, three trades, the city, the overall with its count", () => {
    expect(contractorShareText(view())).toBe([
      SHARE_INTRO, "", "الاسم: مؤسسة البناء", "التخصص: سباكة، كهرباء، دهانات", "المنطقة: الرياض", "التقييم: 4.8 من 5، 12 تقييمًا",
    ].join("\n"));
  });

  it("drops a blank trade before it takes three, and a line with nothing to say", () => {
    expect(lines(view({ trades: ["  ", "سباكة", "", " كهرباء "] }))).toContain("التخصص: سباكة، كهرباء");
    const bare = lines(view({ trades: [" "], city: "  ", overall: { count: 0, avg: null } }));
    expect(bare).toEqual([SHARE_INTRO, "", "الاسم: مؤسسة البناء"]);
    expect(lines(view({ city: null })).some((l) => l.startsWith("المنطقة"))).toBe(false);
    expect(lines(view({ city: " جدة " }))).toContain("المنطقة: جدة");
  });

  it("says the card's stars: the overall counted, none for an overall of nothing, the project rating where none is served", () => {
    expect(lines(view({ overall: { count: 1, avg: 5 } })).at(-1)).toBe("التقييم: 5.0 من 5، تقييم واحد");
    expect(lines(view({ overall: { count: 7, avg: 4.3 } })).at(-1)).toBe("التقييم: 4.3 من 5، 7 تقييمات");
    // An overall served with no rating in it is the card's «جديد»: no line, whatever the project rating was.
    expect(lines(view({ overall: { count: 0, avg: null } })).some((l) => l.startsWith("التقييم"))).toBe(false);
    // A Firestore page serves no overall: the project rating, with no count, as the share said before.
    expect(lines(view({ overall: null })).at(-1)).toBe("التقييم: 4.6 من 5");
    expect(lines(view({ overall: null, rating: null })).some((l) => l.startsWith("التقييم"))).toBe(false);
    expect(cardStarsShareLine({ value: 5.4, count: 0, overall: false })).toBe("التقييم: 5.0 من 5");
    expect(cardStarsShareLine({ value: 0, count: 3, overall: true })).toBeNull();
    expect(cardStarsShareLine(null)).toBeNull();
  });

  it("carries no number: a Firestore page headed by the phone is shared as «مقاول»", () => {
    const phone = "+9665XXXXXXXX";
    const text = contractorShareText(view({ name: phone, writeKey: { phone } }));
    expect(text.split("\n")[2]).toBe("الاسم: مقاول");
    expect(text).not.toContain("+9665");
    expect(lines(view({ name: "  " }))[2]).toBe("الاسم: مقاول");
  });
});

describe("the button hands the sheet the message with the link", () => {
  it("the title, the message and the link; a page with no message keeps the title and the link", () => {
    expect(shareData("مؤسسة البناء", "https://example.test/c", "نص")).toEqual({ title: "مؤسسة البناء", text: "نص", url: "https://example.test/c" });
    expect(shareData("عقار", "https://example.test/p")).toEqual({ title: "عقار", url: "https://example.test/p" });
    expect(SITE("components/ShareButton.tsx")).toContain("await navigator.share(shareData(title, url, text));");
  });

  it("the contractor's page gives it the app's message", () => {
    expect(SITE("app/contractor/[address]/page.tsx")).toMatch(/<ShareButton\s+title=\{[^}]+\}\s+text=\{contractorShareText\(worker\)\}/);
  });
});
