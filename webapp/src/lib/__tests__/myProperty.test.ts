// منصة مقاولون — «عقاراتي» as the app draws it since 696f76e2 (design C: each ad a compact card with its status, views
// and «تعديل» inside) and 650525ef (0484: «مخفي حتى تجديد رخصة فال», «مخفي حتى تجديد ترخيص الإعلان», the FAL's check in
// a sheet → «عادت إعلاناتك المخفية»): the words are the Dart's, the rules its rules, and the card renders them.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});

import {
  checksFrom, FAL_HIDDEN_STATUS, LICENCE_HIDDEN_STATUS, ownerPillOf, propertyFromJson, type CheckedProperty,
} from "@/lib/models/property";
import {
  DEAL_TIP_SEEN_KEY, editLabelOf, MINE_DEAL_CHIPS, MY_PROPERTY_WORDS, mineDealFrom, mineEmptyText, myPropertyCardOf,
  myPropertyNotices, showsDealHint,
} from "@/lib/models/myProperty";
import { MyPropertyCard } from "@/components/properties/MyPropertyCard";
import { falRenewed } from "@/components/properties/FalRenewal";
import { mineDealHref } from "@/components/properties/MyPropertiesChrome";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
/** A Dart source with its adjacent literals joined, as the sentence reads on screen. */
const dart = (p: string) => repo(p).replace(/'\s*\n\s*'/g, "");
const PAGE = "mobile-app/lib/ui/pages/my_properties_page.dart";
const CARD = "mobile-app/lib/ui/widgets/properties/property_card.dart";

const NOW = Date.parse("2026-11-19T12:00:00+03:00");
const LIVE = {
  title: "شقة للبيع", propertyType: "apartment", offerType: "sale", offerGroup: "sale", price: 450000, status: "approved",
  dealStatus: "available", isActive: true, adLicenseNumber: "7200000001", adLicenseExpiry: "2099-01-01T00:00:00+03:00",
  images: ["https://files.mokawlon.com/public/images/t2_a.webp"], city: "الرياض", district: "النرجس", expiresAt: "",
};
/** An ad as «عقاراتي» holds it: the stored fields through the model, and what the publisher checks say of it beside them (0484). */
const ad = (over: Record<string, unknown> = {}): CheckedProperty => ({ ...propertyFromJson({ ...LIVE, ...over }, "p-1"), ...checksFrom(over) });
const LAPSED = { adLicenseExpiry: "2020-01-01T00:00:00+03:00" };

describe("the words are the app's, each one", () => {
  const sources = [PAGE, "mobile-app/lib/ui/widgets/properties/deal_hint.dart", CARD, "mobile-app/lib/ui/widgets/home/home_dialogs.dart"]
    .map(dart).join("\n");
  for (const [key, word] of Object.entries(MY_PROPERTY_WORDS)) {
    it(`${key}: «${word.split("\n")[0]}»`, () => {
      // Dart writes a line break as the two characters «\n» inside its literal.
      expect(sources).toContain(`'${word.replace(/\n/g, "\\n")}`);
    });
  }

  it("the two statuses are the app's constants, and the tip's key is the app's", () => {
    const card = repo(CARD);
    expect(card).toContain(`const String kFalHiddenStatus = '${FAL_HIDDEN_STATUS}';`);
    expect(card).toContain(`const String kLicenceHiddenStatus = '${LICENCE_HIDDEN_STATUS}';`);
    expect(repo("mobile-app/lib/ui/widgets/properties/deal_hint.dart")).toContain(`const String kDealTipSeenKey = '${DEAL_TIP_SEEN_KEY}';`);
  });

  it("the chips are the app's, in its order, and a chip is the wire's word", () => {
    const page = repo(PAGE);
    const app = [...page.matchAll(/\((null|kMineDeal(?:Open|Closed)), '([^']+)'\)/g)].map((m) => m[2]);
    expect(MINE_DEAL_CHIPS.map(([, label]) => label)).toEqual(app);
    expect(MINE_DEAL_CHIPS.map(([deal]) => deal)).toEqual([null, "open", "closed"]);
    expect(repo("mobile-app/lib/data/api/properties_owner.dart")).toMatch(/kMineDealClosed = 'closed';\s+const String kMineDealOpen = 'open';/);
    expect([mineDealFrom("open"), mineDealFrom("closed"), mineDealFrom("all"), mineDealFrom(["open"]), mineDealFrom(undefined)])
      .toEqual(["open", "closed", null, null, null]);
    expect([null, "open", "closed"].map((d) => mineDealHref(d as never))).toEqual(["/me/properties", "/me/properties?deal=open", "/me/properties?deal=closed"]);
  });

  it("an empty list says what its chip is about (`_emptyMessage`)", () => {
    expect([mineEmptyText(null), mineEmptyText("open"), mineEmptyText("closed")])
      .toEqual([MY_PROPERTY_WORDS.emptyAll, MY_PROPERTY_WORDS.emptyOpen, MY_PROPERTY_WORDS.emptyClosed]);
  });
});

describe("the status, in the app's order and ink (PropertyStatusPill since 650525ef)", () => {
  it("the review, the deal, the FAL's end, the licence, the run, the pause, then «منشور»", () => {
    const cases: Array<[Record<string, unknown>, string, string]> = [
      [{ status: "rejected", falHidden: true }, "مرفوض", "danger"],
      [{ status: "pending", falHidden: true }, "قيد المراجعة", "pending"],
      [{ dealStatus: "closed", falHidden: true }, "تم البيع / التأجير", "muted"],
      [{ falHidden: true, ...LAPSED, isActive: false }, FAL_HIDDEN_STATUS, "danger"],
      [{ ...LAPSED, expiresAt: "2020-01-01T00:00:00Z", isActive: false }, LICENCE_HIDDEN_STATUS, "danger"],
      [{ expiresAt: "2020-01-01T00:00:00Z", isActive: false }, "منتهي الصلاحية", "danger"],
      [{ isActive: false }, "متوقف مؤقتًا", "muted"],
      [{}, "منشور", "live"],
      // A wanted ad carries no licence: never «مخفي حتى تجديد ترخيص الإعلان».
      [{ offerGroup: "wanted", offerType: "wanted", adLicenseNumber: "", adLicenseExpiry: "" }, "منشور", "live"],
    ];
    for (const [over, label, ink] of cases) expect(ownerPillOf(ad(over), NOW), JSON.stringify(over)).toEqual({ label, ink });
  });

  it("the app's pill reads them in that order", () => {
    const pill = /class PropertyStatusPill[\s\S]*?\n\}/.exec(repo(CARD))?.[0] ?? "";
    const at = ["PropertyStatus.rejected", "PropertyStatus.pending", "PropertyDealStatus.closed", "property.falHidden",
      "property.isLicenceExpired", "property.isExpired", "!property.isActive"].map((s) => pill.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe("what the card tells the owner (`_notices`), and its edit", () => {
  const kinds = (p: CheckedProperty) => myPropertyNotices(p, NOW).map((n) => n.kind);

  it("the refusal with its reason, and none without one", () => {
    expect(myPropertyNotices(ad({ status: "rejected", reviewNote: "الصور غير واضحة" }), NOW)).toEqual([{ kind: "rejected", text: "سبب الرفض: الصور غير واضحة" }]);
    expect(kinds(ad({ status: "rejected", reviewNote: "  " }))).toEqual([]);
  });

  it("the FAL's end, with no lapsed-licence box beside it; a lapsed licence on an approved ad otherwise; neither in review", () => {
    expect(kinds(ad({ falHidden: true, ...LAPSED }))).toEqual(["falHidden"]);
    expect(kinds(ad(LAPSED))).toEqual(["licence"]);
    expect(kinds(ad({ ...LAPSED, status: "pending" }))).toEqual([]);
  });

  it("the deal line on every live ad but a wanted one's — a FAL-hidden one too, as the app's isLive reads it", () => {
    expect(kinds(ad())).toEqual(["dealHint"]);
    expect(kinds(ad({ falHidden: true }))).toEqual(["falHidden", "dealHint"]);
    expect(showsDealHint(ad({ offerGroup: "wanted", offerType: "wanted", adLicenseExpiry: "" }), NOW)).toBe(false);
    expect([showsDealHint(ad({ isActive: false }), NOW), showsDealHint(ad({ dealStatus: "closed" }), NOW)]).toEqual([false, false]);
    expect(repo("mobile-app/lib/ui/widgets/properties/deal_hint.dart"))
      .toContain("bool showsDealHint(Property p) => p.isLive && p.offerGroup != PropertyOfferGroup.wanted;");
  });

  it("the app writes them in that order, with those conditions", () => {
    const page = repo(PAGE);
    const notices = page.slice(page.indexOf("List<Widget> _notices("), page.indexOf("Future<void> _renewFal()"));
    const at = ["property.status == PropertyStatus.rejected", "if (property.falHidden)",
      "if (needsFreshLicence && property.status == PropertyStatus.approved && !property.falHidden)", "if (showsDealHint(property))"]
      .map((s) => notices.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("«تعديل وإعادة الإرسال» over a refusal or a lapsed licence, «تعديل» otherwise", () => {
    expect([editLabelOf(ad({ status: "rejected" }), NOW), editLabelOf(ad(LAPSED), NOW), editLabelOf(ad(), NOW),
      editLabelOf(ad({ offerGroup: "wanted", adLicenseExpiry: "" }), NOW)])
      .toEqual(["تعديل وإعادة الإرسال", "تعديل وإعادة الإرسال", "تعديل", "تعديل"]);
  });
});

describe("the compact card as it renders", () => {
  const render = (p: CheckedProperty, takenDown = false, views: number | null = 12) =>
    renderToStaticMarkup(createElement("ul", null, createElement(MyPropertyCard, {
      view: myPropertyCardOf(p, { href: `/properties/${p.id}`, views, takenDown }, NOW),
      notices: takenDown ? [] : myPropertyNotices(p, NOW),
      row: takenDown ? null : { id: p.id, status: p.status, isActive: p.isActive, dealStatus: p.dealStatus, views, runOver: false, falHidden: p.falHidden, editLabel: editLabelOf(p, NOW) },
    })));

  it("its status, title, price, place, views and the verified mark, «تعديل» inside it, and its page behind the photo row", () => {
    const out = render(ad());
    expect(out).toContain('data-status="منشور"');
    expect(out).toContain("شقة للبيع");
    expect(out).toContain(">450,000<");
    expect(out).toContain("الرياض · النرجس");
    expect(out).toMatch(/data-views[^>]*>[\s\S]*?>12</);
    expect(out).toContain(">إعلان موثّق<");
    expect(out).toContain('href="/properties/p-1"');
    expect(out).toContain('data-actions="p-1"');
    expect(out).toContain(">تعديل<");
    // The number of the ad licence is not this card's to show (the app's card shows the mark alone).
    expect(out).not.toContain("7200000001");
  });

  it("a FAL-hidden ad: its status, the app's box, and «تحقق من رخصة فال» in it", () => {
    const out = render(ad({ falHidden: true }));
    expect(out).toContain(`data-status="${FAL_HIDDEN_STATUS}"`);
    expect(out).toContain(MY_PROPERTY_WORDS.falHidden);
    expect(out).toMatch(/data-fal-renew="p-1"[^>]*>تحقق من رخصة فال</);
  });

  it("a lapsed licence: its status and the app's box, and no verified mark; «محجوز» beside the status of a reserved ad", () => {
    const lapsed = render(ad(LAPSED));
    expect(lapsed).toContain(`data-status="${LICENCE_HIDDEN_STATUS}"`);
    expect(lapsed).toContain(MY_PROPERTY_WORDS.licenceLapsed);
    expect(lapsed).not.toContain("إعلان موثّق");
    expect(render(ad({ dealStatus: "reserved" }))).toMatch(/data-reserved[^>]*>محجوز</);
  });

  it("no place line where the list carries none (the API's owner list), and «على السوم» with no unit", () => {
    const out = render(ad({ city: "", district: "", price: 0 }));
    expect(out).not.toContain("·");
    expect(out).toContain(">على السوم<");
    expect(out).not.toContain(">ريال<");
  });
});

describe("the FAL's renewal from «عقاراتي»", () => {
  it("ends on the FAL reading current, and only then", () => {
    expect([falRenewed({ current: true } as never), falRenewed({ current: false } as never), falRenewed(null)]).toEqual([true, false, false]);
  });

  it("closes, says «عادت إعلاناتك المخفية» and reads the list again, as the app's `_renewFal`", () => {
    const src = repo("webapp/src/components/properties/FalRenewal.tsx");
    expect(src).toMatch(/if \(!falRenewed\(fal\)\) return;\s+setOpen\(false\);\s+sayDone\(W\.falRenewed\);\s+router\.refresh\(\);/);
    expect(src).toContain("<FalCheckCard enabled onChanged={changed} />");
    // In the site's own sheet, named by the button that opened it (the app's showModalBottomSheet).
    expect(src).toMatch(/<Sheet open=\{open\} onClose=\{\(\) => setOpen\(false\)\} title=\{W\.falRenew\}/);
    const page = repo(PAGE);
    expect(page).toContain("if (fal?.current == true) Navigator.of(ctx).pop(true);");
    expect(page).toMatch(/showDoneToast\(MyPropertiesFalText\.renewed, context\);\s+await readAgain\(\);/);
  });
});
