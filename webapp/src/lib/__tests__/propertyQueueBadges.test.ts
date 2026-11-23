// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The moderators' property queue (admin/properties, PropertyQueueApi) draws the licence badges every viewer of the advert
// reads, BESIDE the numbers a moderator checks: the app's 040b565c2 (the owner, 21 Nov 2026: «every one who sees the
// listing should see the badges»), which ended the 13 Nov rule that traded each badge for its number on the review queue's
// page. The app's queue opens the advert's own page with the review bar; the site's queue is its rows, so the row draws
// what that page draws of the row's facts: REGA's mark and «موثّق من الهيئة العامة للعقار» beside the offer's word, REGA's
// seal beside the licence number, «فال» beside the advertiser, and «إعلان موثّق».
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }), usePathname: () => "/admin/properties" }));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});

import { PropertyQueueApi } from "@/components/admin/PropertyQueueApi";
import { VERIFIED_BY_REGA, drawLicenceBadges } from "@/components/properties/PropertyLiveParts";
import { VERIFIED_AD } from "@/lib/models/licenceBadges";
import { withAdLicenceBadge } from "@/lib/models/propertyDetail";
import {
  PROPERTY_QUEUE_COPY as COPY, licenceLine, propertyRow, queueAdLicenceLive, queueLicenceBadges, type PropertyRowApi,
} from "@/lib/models/propertyQueueApi";
import type { QueuedProperty } from "../../../../backend/core/src/property-write.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

const LIVE = { lapsed: false as const, number: "7000012345", until: "2027-06-30" };
const row = (over: Partial<PropertyRowApi> = {}): PropertyRowApi => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0031", title: "فيلا واسعة", description: "", photos: [], typeLabel: "فيلا",
  offerLabel: "للبيع", city: "الرياض", district: null, price: "1,800,000", meta: "", advertiser: "مكتب النرجس العقاري (وسيط عقاري)",
  contactPhone: null, pin: null, licence: LIVE, fal: "1100012345", falVerified: true, dispute: null,
  checks: [{ label: COPY.checkNafath, ok: true }, { label: COPY.checkAdLicence, ok: true }, { label: COPY.checkFal, ok: true }],
  ...over,
});
const draw = (r: PropertyRowApi) => renderToStaticMarkup(h(PropertyQueueApi, { initial: [r] }));
/** The html from `start` to the end of the paragraph it opens. */
const paragraph = (html: string, start: string) => {
  const at = html.indexOf(start);
  return at < 0 ? "" : html.slice(at, html.indexOf("</p>", at));
};
const marks = (html: string, mark: string) => html.split(`data-official-badge="${mark}"`).length - 1;
const HEAD = '<p class="text-xs text-ink-faint">';

describe("the rule: the advert page's `_adLicenceLive`, on what the queue's row carries", () => {
  it("live on an offer with a number the server does not call lapsed; a «مطلوب», a lapsed one or none is not", () => {
    expect(queueAdLicenceLive({ licence: LIVE })).toBe(true);
    expect(queueAdLicenceLive({ licence: { lapsed: true } })).toBe(false);
    expect(queueAdLicenceLive({ licence: null })).toBe(false);
    expect(queueAdLicenceLive({ licence: { ...LIVE, number: "" } })).toBe(false);
    expect(queueAdLicenceLive({ licence: { ...LIVE, number: "  " } })).toBe(false);
    // «إعلان موثّق» as the advert's page keys and orders it, alone: G13's row carries no specs and no extra licence.
    expect(queueLicenceBadges({ licence: LIVE })).toEqual(withAdLicenceBadge(true, []));
    expect(queueLicenceBadges({ licence: LIVE })).toEqual([{ key: "verifiedAd", label: VERIFIED_AD }]);
    expect(queueLicenceBadges({ licence: { lapsed: true } })).toEqual([]);
  });

  it("«فال» is the server's mark (0484's checks.falVerified), as the app's queue reader takes it", () => {
    const queued = {
      id: "q", slug: "s", title: "t", description: "", propertyType: "villa", offerType: "sale", offerGroup: "sale", price: null,
      area: 0, rooms: null, bedrooms: null, bathrooms: null, floors: null, status: "pending", dealStatus: "available", reviewNote: "",
      cityId: null, districtId: null, lat: null, lng: null, contactPhone: null, hasDisputes: false, rightsNotes: "", adLicenseNumber: "7000012345",
      adLicenseExpiry: "2027-06-30", licenceLapsed: false, advertiserRole: "broker", falLicenseNumber: "1100012345", photos: [],
      checks: { adLicenceChecked: true, falVerified: true, nafathVerified: true, falHidden: false },
      ownerId: "o", ownerName: "مكتب", ownerImageUrl: null, postedAt: "2026-10-27T00:00:00.000Z", updatedAt: "2026-10-27T00:00:00.000Z",
    } satisfies QueuedProperty;
    const place = { city: null, district: null };
    expect(propertyRow(queued, place).falVerified).toBe(true);
    expect(propertyRow({ ...queued, checks: { ...queued.checks, falVerified: false } }, place).falVerified).toBe(false);
    // Each from its own check: the FAL's mark set beside the ad licence's check unset.
    expect(propertyRow({ ...queued, checks: { ...queued.checks, adLicenceChecked: false } }, place).falVerified).toBe(true);
    expect(dart("data/api/property_queue_api.dart")).toContain("doc['falVerified'] = checks['falVerified'] == true;");
  });

  it("the app's queue opens the advert's page with the review bar, whose badges stand for every viewer and whose moderator's number row carries REGA's seal", () => {
    expect(dart("ui/pages/property_queue_api_page.dart")).toMatch(/onTap: \(\) => openPropertyPage\(context, property,\s+reviewBar: ReviewDecisionBar\(/);
    const page = dart("ui/pages/property_page.dart");
    expect(page).toMatch(/bool get _adLicenceLive =>\s+property\.offerGroup != PropertyOfferGroup\.wanted &&\s+property\.adLicenseNumber\.trim\(\)\.isNotEmpty &&\s+!property\.isLicenceExpired;/);
    expect(page).toMatch(/_disclosureRow\(Icons\.confirmation_number_outlined, 'رقم ترخيص الإعلان', property\.adLicenseNumber,\s+lead: _adLicenceLive\s+\? OfficialBadge\(OfficialMark\.rega, key: const ValueKey<String>\('propertyAdLicenceRega'\), size: 18\.r, labelled: false\)/);
    expect(page).toMatch(/if \(_adLicenceLive\)\s+const AppChip\(key: ValueKey<String>\('propertyVerifiedAd'\), label: kVerifiedAd/);
  });
});

describe("a moderator reads every number AND every badge in the queue (040b565c2)", () => {
  it("a live licence and a broker's current FAL: REGA beside the offer's word, REGA's seal beside the number, «فال» beside the advertiser, «إعلان موثّق»; the numbers stay", () => {
    const html = draw(row());
    const head = paragraph(html, HEAD);
    expect(head.indexOf("للبيع")).toBeGreaterThan(-1);
    expect(head.indexOf('data-official-badge="rega"')).toBeGreaterThan(head.indexOf("للبيع"));
    expect(head, "the sentence beside the mark").toContain(VERIFIED_BY_REGA);
    expect(head.indexOf("الرياض")).toBeGreaterThan(head.indexOf(VERIFIED_BY_REGA));
    const who = paragraph(html, "<p>المعلن: ");
    expect(who).toContain("مكتب النرجس العقاري (وسيط عقاري)");
    expect(marks(who, "fal")).toBe(1);
    const number = paragraph(html, '<p class="flex items-center gap-1.5">');
    expect(marks(number, "rega"), "REGA's seal beside the number").toBe(1);
    expect(number).toContain(licenceLine(LIVE));
    expect(number, "the seal alone, no word").not.toContain("mk-official-word");
    expect(html).toContain(`data-badge="verifiedAd"`);
    // The page's chips, closer inside the facts' box than under the advert's strip (whose room stays the page's).
    expect(html).toContain('<ul class="my-1.5 flex flex-wrap gap-2" data-licence-badges="true">');
    expect(renderToStaticMarkup(h("div", null, drawLicenceBadges([{ key: "verifiedAd", label: VERIFIED_AD }]))))
      .toContain('<ul class="mt-4 flex flex-wrap gap-2" data-licence-badges="true">');
    expect(html).toContain(VERIFIED_AD);
    expect(html).toContain("<p>فال: 1100012345</p>");
    expect([marks(html, "rega"), marks(html, "fal")]).toEqual([2, 1]);
    // In the facts' order: the advertiser, the licence's number, the FAL's, the chips, then the checks.
    const at = ["<p>المعلن: ", licenceLine(LIVE), "<p>فال: 1100012345</p>", 'data-badge="verifiedAd"', "data-checks"].map((s) => html.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("each badge on its own fact: a lapsed licence none of the ad licence's, a FAL unverified no «فال», a «مطلوب» no licence at all", () => {
    for (const [why, over, rega, fal, verified] of [
      ["lapsed", { licence: { lapsed: true } }, 0, 1, false],
      ["no number", { licence: { ...LIVE, number: "" } }, 0, 1, false],
      ["FAL unverified", { falVerified: false }, 2, 0, true],
      ["wanted", { licence: null, offerLabel: "مطلوب للشراء" }, 0, 1, false],
      ["CONTROL: both", {}, 2, 1, true],
    ] as const) {
      const html = draw(row(over));
      expect([marks(html, "rega"), marks(html, "fal"), html.includes(VERIFIED_AD)], why).toEqual([rega, fal, verified]);
      expect(html, `${why}: the FAL's number stays`).toContain("<p>فال: 1100012345</p>");
    }
    const lapsed = draw(row({ licence: { lapsed: true }, falVerified: false }));
    expect(lapsed).toContain(COPY.licenceLapsed);
    expect(lapsed).not.toContain("data-official-badge");
    expect(lapsed).not.toContain("data-licence-badges");
  });
});
