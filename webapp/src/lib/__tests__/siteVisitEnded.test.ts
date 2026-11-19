// منصة مقاولون — no site visit is offered once a project's work has ended (phone's walk C1, 9 Nov; the app's _visitsOver
// in d25ef889): finished, or cancelled — a cancelled project's status is `closed` to both sides (D2 also tells the hired
// contractor when, 0390; the site, paused, reads the status alone) and its hired offer stays approved, so the offer
// alone still read as live and the customer's list kept offering «حدد موعد المعاينة» on it.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: () => {} }) }));
import { OffersList } from "@/components/me/OffersList";
import { applicationFromJson, visitsOver } from "@/lib/models/application";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5e";
// Design C (01541695): with no visit in play the card offers one by its «معاينة» door; with one in play — proposed,
// confirmed, or declined and waiting for another time — it draws the visit card, whose headline here is «معاينة الموقع».
const DOOR = 'data-door="visit"';
const VISIT = "معاينة الموقع";

describe("when a visit is past arranging", () => {
  it("a finished project for every offer; a closed one under the hired offer alone; never while it is open or under way", () => {
    for (const offer of ["approved", "pending", "rejected", "withdrawn"]) expect(visitsOver({ status: offer as never }, "completed"), offer).toBe(true);
    expect(visitsOver({ status: "approved" }, "closed")).toBe(true);
    for (const offer of ["pending", "rejected", "withdrawn"]) expect(visitsOver({ status: offer as never }, "closed"), offer).toBe(false);
    for (const project of ["open", "inProgress", "pending", "rejected", ""]) {
      for (const offer of ["approved", "pending"]) expect(visitsOver({ status: offer as never }, project), `${project} ${offer}`).toBe(false);
    }
  });

  it("the app's rule, and both of its visit cards under it", () => {
    const dart = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(dart).toContain("return p.isCompleted || (offer.isApproved && p.status == AskedServiceStatus.closed);");
    // The customer's offer card (design C): the rule, then the card in play or the door before one.
    expect(dart).toContain("    final bool actionable = application.isActionableAt(DateTime.now());\n");
    expect(dart).toContain("    final bool visits = actionable && !_visitsOver(application);\n");
    expect(dart).toContain("    final bool visitInPlay = visits && application.visitStatus != SiteVisitStatus.none;\n");
    expect(dart).toContain("      if (visits && !visitInPlay)\n        OfferFooterCell(\n          key: ValueKey<String>('offerVisit-$key'),");
    // The contractor's own card, the other half of the same arrangement.
    expect(dart).toContain("visit: _mine!.isActionableAt(DateTime.now()) && !_visitsOver(_mine!)");
    expect(dart.match(/!_visitsOver\(/g)).toHaveLength(2);
  });
});

describe("the customer's offers", () => {
  // Filed an hour ago, in the shape the loader writes, so the offer is live today.
  const at = new Date(Date.now() - 3_600_000).toISOString().replace("T", " ").replace("Z", "000");
  // `visit` "none": nothing arranged yet, so the door; "declined": one in play, so the card.
  const offer = (status: string, visit = "none") => applicationFromJson({
    contractorPhone: "+966500000002", contractorName: "مقاول", message: "عرضي", date: at, status, price: 15000, visitStatus: visit,
  });
  const draw = (status: string, project: string, visit = "none") => renderToStaticMarkup(createElement(OffersList,
    { offers: [offer(status, visit)], customerPhone: "+966590008020", serviceDate: P, requestIsOpen: project === "open", projectStatus: project }));
  /** Whether the offer still offers a visit: the door with none in play, the card with one — and never both. */
  const offers = (status: string, project: string) => {
    const before = draw(status, project);
    const during = draw(status, project, "declined");
    expect(before, `${status} ${project}: no card before a visit is in play`).not.toContain(VISIT);
    expect(during, `${status} ${project}: no door while one is`).not.toContain(DOOR);
    expect(before.includes(DOOR), `${status} ${project}: the door and the card agree`).toBe(during.includes(VISIT));
    return before.includes(DOOR);
  };

  it("the hired offer offers a visit while the work is under way, and none once it is finished or cancelled", () => {
    expect(offers("approved", "inProgress")).toBe(true);
    expect(offers("approved", "completed")).toBe(false);
    expect(offers("approved", "closed")).toBe(false);
    // The rest of the offer is still drawn: the price stays on the record.
    expect(draw("approved", "closed")).toContain("مقاول");
    expect(draw("approved", "closed")).toContain("15,000 ريال");
  });

  it("a pending offer on an open project still offers one; on a closed one, only the hired offer loses it", () => {
    expect(offers("pending", "open")).toBe(true);
    expect(offers("pending", "closed")).toBe(true);
    expect(offers("pending", "completed")).toBe(false);
    // An offer withdrawn is a record: nobody is asked to a site over it.
    expect(offers("withdrawn", "open")).toBe(false);
  });

  it("the page hands the list its project's status", () => {
    // The offers' own page (01541695), and «العرض المقبول» with the hired offer alone (22b6aef7).
    for (const page of ["app/me/requests/[date]/offers/page.tsx", "app/me/requests/[date]/accepted/page.tsx"]) {
      expect(read(page), page).toContain("          requestIsOpen={request.isOpen}\n          projectStatus={request.status}\n");
    }
    expect(read("components/me/OffersList.tsx")).toContain("      visits={visitsOpen(o, projectStatus)}\n");
    expect(read("components/me/OffersList.tsx")).toContain("  const visitInPlay = visits && o.visitStatus !== \"none\";\n");
    expect(read("lib/models/projectOffers.ts")).toContain("offerLive(a) && !visitsOver(a, project);");
  });

  it("the contractor's own card is on «عرضي على هذا المشروع», in the visit's step, until the project's work has ended (243870b0)", () => {
    // The quote, its visit with it, left the project page: its bar and quote sheet draw none, nor does the page.
    expect(read("components/OfferFormLive.tsx")).not.toContain("<SiteVisitCard");
    expect(read("app/requests/[slug]/page.tsx")).not.toContain("Visit");
    expect(read("components/me/myQuote/MyQuoteView.tsx").match(/<MyQuoteVisit /g)).toHaveLength(1);
    expect(read("components/me/myQuote/myQuotePage.ts")).toContain("visit: q !== null && visitShown(q, p.status),");
    expect(read("components/me/myQuote/MyQuoteVisit.tsx")).toContain('return <SiteVisitCard offer={offer} myPhone="" customerPhone="" serviceDate={requestId} />;');
    // The app's: under the contractor's live quote, until the work has ended (_visitsOver), whatever else the project is.
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart")).toContain(
      "visit: _mine!.isActionableAt(DateTime.now()) && !_visitsOver(_mine!)");
  });
});
