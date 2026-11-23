// منصة مقاولون — design C's offer card on the customer's two offer pages, drawn as the browser gets it (the app's
// 01541695, 22b6aef7, 6ebdb435, publisher side; applications_section.dart's `_applicationTile` and `_hiredView`):
// «قبول» beside the price only while nobody is hired and the offer is live; «مراسلة» a door of every card the chat can
// address, the hired one's too; on «العرض المقبول» the hired card alone, under the band whose «مراسلة المقاول» replaces
// the card's own; «رفض» on an open project's undecided offers, never once somebody is hired.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
// The new backend's build: the chat opens by the contractor's account (J2), so «مراسلة» has someone to address.
vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
import { OffersList } from "@/components/me/OffersList";
import { applicationFromJson, type Application } from "@/lib/models/application";

const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
const at = new Date(Date.now() - 3_600_000).toISOString().replace("T", " ").replace("Z", "000");
// Declared numbers (backend/etl/fixtures/known-numbers.txt), written whole.
const PHONES = ["+966590008001", "+966590008002", "+966590008003"];
const offer = (n: number, status: string, extra: Partial<Application> = {}): Application => ({
  ...applicationFromJson({ contractorPhone: PHONES[n], contractorName: `مقاول ${n}`, message: `عرض ${n}`, date: at, status, price: 15000 + n }),
  apiId: `01a16810-0000-7e4f-8a9b-0c1d2e3f4a0${n}`,
  contractorId: `01a1aaaa-c0c0-7000-8000-00000000000${n}`,
  ...extra,
});
const draw = (offers: Application[], more: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(OffersList, {
  offers, customerPhone: "+966590008020", serviceDate: P, requestIsOpen: true, projectStatus: "open", ...more,
}));
/** Each card's doors, by name, in the row's order (`data-door`; the chat's door by its word). */
const doors = (html: string) => html.split("<article").slice(1).map((card) =>
  [...card.matchAll(/data-door="(\w+)"|<span>(مراسلة)<\/span>/g)].map((m) => m[1] ?? "message"));
/** «قبول» beside the price: V's MorphButton, the decision named on it, «قبول» its label at rest. */
const ACCEPT = /<button[^>]*data-decision="accept"[^>]*>(?:(?!<\/button>).)*?قبول<\/span>/g;

describe("«قبول» beside the price", () => {
  it("on every live offer while nobody is hired; on none once somebody is", () => {
    expect(draw([offer(0, "pending"), offer(1, "pending")]).match(ACCEPT)).toHaveLength(2);
    // A withdrawn offer keeps its card, not «قبول»: there is nothing left to accept at that price.
    expect(draw([offer(0, "pending"), offer(1, "withdrawn")]).match(ACCEPT)).toHaveLength(1);
    const hired = draw([offer(0, "approved"), offer(1, "pending")], { requestIsOpen: false, projectStatus: "inProgress" });
    expect(hired.match(ACCEPT)).toBeNull();
    expect(dart("ui/widgets/applications_section.dart")).toContain("final bool canAccept = _approvedApplication == null && actionable;");
  });
});

describe("the row of doors", () => {
  it("«الملف», «مراسلة», «سعر مقابل», «معاينة», «رفض» on an open project's pending offer, in the app's order", () => {
    const one = offer(0, "pending", { contractorSlug: "sabaka" } as Partial<Application>);
    expect(doors(draw([one]))).toEqual([["profile", "message", "counter", "visit", "reject"]]);
    expect(draw([one])).toContain('href="/contractor/sabaka"');
  });

  it("«الملف» on every offer, by the contractor's account where it has no slug yet (the app's `_openContractorProfile`, unconditional)", () => {
    const section = dart("ui/widgets/applications_section.dart");
    const cells = section.slice(section.indexOf("final List<Widget> cells = <Widget>["));
    expect(cells).toMatch(/^final List<Widget> cells = <Widget>\[\n\s+OfferFooterCell\(\n\s+key: ValueKey<String>\('offerProfile-\$key'\),\n\s+icon: Icons.person_outline,\n\s+label: 'الملف',\n\s+onTap: \(\) => _openContractorProfile\(application\),/);
    // No slug: the page by the account's own id, which the contractor page answers (and sends on to a slug once there is one).
    const html = draw([offer(0, "pending"), offer(1, "approved", { contractorSlug: "sabaka" } as Partial<Application>)],
      { requestIsOpen: false, projectStatus: "inProgress" });
    expect(doors(html).map((row) => row[0])).toEqual(["profile", "profile"]);
    expect(html).toContain('href="/contractor/01a1aaaa-c0c0-7000-8000-000000000000"');
    expect(html).toContain('href="/contractor/sabaka"');
    // An offer that names no account and no slug (Firebase's) has nobody to open.
    expect(doors(draw([offer(2, "pending", { contractorId: undefined })])).flat()).not.toContain("profile");
  });

  it("«سعر مقابل» leaves the row while somebody's price waits: the contractor's is answered in the talk (0489)", () => {
    const round = (by: string) => ({ rounds: [{ by, kind: "counter" as const, price: 14000, durationDays: 0, note: "", at }] });
    const theirs = draw([offer(0, "pending", round("contractor") as Partial<Application>)]);
    expect(doors(theirs)).toEqual([["profile", "message", "visit", "reject"]]);
    expect(theirs).toContain("قبول السعر 14,000 ريال");
    expect(doors(draw([offer(0, "pending", round("customer") as Partial<Application>)]))).toEqual([["profile", "message", "visit", "reject"]]);
    // CONTROL: nobody's price waiting, the door is there.
    expect(doors(draw([offer(0, "pending")])).flat()).toContain("counter");
  });

  it("the hired offer keeps «مراسلة» on the offers page; «رفض» goes from every card once somebody is hired", () => {
    const html = draw([offer(0, "approved"), offer(1, "pending")], { requestIsOpen: false, projectStatus: "inProgress" });
    const [hired, rival] = doors(html);
    expect(hired).toContain("message");
    expect(rival).toContain("message");
    expect([...hired, ...rival]).not.toContain("reject");
    // Nobody hired is a rule of its own, not the project's state: a read that still says open beside a hire draws none.
    const raced = draw([offer(0, "approved"), offer(1, "pending")], { requestIsOpen: true, projectStatus: "open" });
    expect(doors(raced).flat()).not.toContain("reject");
    // CONTROL: the same open project with nobody hired draws «رفض» on the pending offer.
    expect(doors(draw([offer(1, "pending")])).flat()).toContain("reject");
  });
});

describe("«العرض المقبول» (hiredOnly)", () => {
  it("the band with «مراسلة المقاول» over the hired card alone, whose row has no «مراسلة»", () => {
    const html = draw([offer(0, "approved"), offer(1, "rejected")], { requestIsOpen: false, projectStatus: "inProgress", hiredOnly: true });
    expect(html).toContain("مقبول - جارٍ");
    expect(html).toContain("ابدأ مراسلة المقاول لترتيب بدء العمل");
    expect(html.match(/مراسلة المقاول</g)).toHaveLength(1);
    expect(doors(html)).toHaveLength(1);
    expect(doors(html)[0]).not.toContain("message");
    expect(html).toContain("مقاول 0");
    expect(html).not.toContain("مقاول 1");
    // CONTROL: the same hire on the offers page draws its «مراسلة» in its own row.
    expect(doors(draw([offer(0, "approved")], { requestIsOpen: false, projectStatus: "inProgress" }))[0]).toContain("message");
  });

  it("with nobody hired, the page says so and draws no card", () => {
    const html = draw([offer(0, "pending")], { hiredOnly: true });
    expect(html).toContain("لا يوجد عرض مقبول على هذا المشروع الآن");
    expect(html).not.toContain("<article");
  });

  it("held to the app's `_hiredView`: the band's message where the chat opens, the card with `messageInBand`", () => {
    const app = dart("ui/widgets/applications_section.dart");
    expect(app).toContain("onMessage: _opensChat(hired) ? () => _message(hired) : null,");
    expect(app).toContain("child: _applicationTile(hired, QuoteSummary.empty, messageInBand: true),");
  });
});

describe("THE CUSTOMER'S CARD DRAWS THE NEW TERMS as «عروضي»'s does (one QuoteLine in the app, ff3b3cf67)", () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  it("the period chip, the own lines, «سعر بالبنود», each milestone's end and the warranty, in the app's order; no materials chip", async () => {
    const year = Number((await import("@/lib/models/quoteTerms")).riyadhToday().slice(0, 4));
    const terms = applicationFromJson({
      contractorPhone: PHONES[0], contractorName: "مقاول 0", message: "عرض 0", date: at, status: "pending", price: 50000,
      materials: "included", startsOn: `${year}-12-01`, endsOn: `${year}-12-31`, priceMode: "parts",
      priceLines: [{ label: "المصنعية", amount: 30000 }, { label: "المواد", amount: 25000 }], warranty: "سنة على السباكة",
      proposedStages: [{ id: "a", title: "الهدم", amount: 50000, durationDays: 0, note: "", endsOn: `${year}-12-31` }],
    });
    const said = text(draw([{ ...offer(0, "pending"), ...terms }]));
    expect(said).toContain("من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا");
    expect(said).not.toContain("شامل المواد");
    // «سعر بالبنود» whose lines do not make the price they were sent for: said in red, not hidden.
    expect(said).toContain("تفصيل السعر سعر بالبنود المصنعية 30,000 ريال المواد 25,000 ريال مجموع البنود 55,000 ريال ويختلف عن المبلغ المعلن");
    expect(said).toContain("عرض على مرحلة واحدة الهدم 50,000 ريال حتى 31 ديسمبر الضمان: سنة على السباكة");
  });
});
