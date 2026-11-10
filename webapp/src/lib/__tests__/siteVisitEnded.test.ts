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
    expect(dart.match(/isActionableAt\(DateTime\.now\(\)\) && !_visitsOver\(/g)).toHaveLength(2);
  });
});

describe("the customer's offers", () => {
  // Filed an hour ago, in the shape the loader writes, so the offer is live today.
  const at = new Date(Date.now() - 3_600_000).toISOString().replace("T", " ").replace("Z", "000");
  const offer = (status: string) => applicationFromJson({
    contractorPhone: "+966500000002", contractorName: "مقاول", message: "عرضي", date: at, status, price: 15000,
  });
  const draw = (status: string, project: string) => renderToStaticMarkup(createElement(OffersList,
    { offers: [offer(status)], customerPhone: "+966590008020", serviceDate: P, requestIsOpen: project === "open", projectStatus: project }));

  it("the hired offer offers a visit while the work is under way, and none once it is finished or cancelled", () => {
    expect(draw("approved", "inProgress")).toContain(VISIT);
    expect(draw("approved", "completed")).not.toContain(VISIT);
    expect(draw("approved", "closed")).not.toContain(VISIT);
    // The rest of the offer is still drawn: the price stays on the record.
    expect(draw("approved", "closed")).toContain("مقاول");
  });

  it("a pending offer on an open project still offers one; on a closed one, only the hired offer loses it", () => {
    expect(draw("pending", "open")).toContain(VISIT);
    expect(draw("pending", "closed")).toContain(VISIT);
    expect(draw("pending", "completed")).not.toContain(VISIT);
  });

  it("the page hands the list its project's status", () => {
    expect(read("app/me/requests/[date]/page.tsx")).toContain("          requestIsOpen={request.isOpen}\n          projectStatus={request.status}\n");
    expect(read("components/me/OffersList.tsx")).toContain("{actionable && !visitsOver(o, projectStatus) && (\n                <SiteVisitCard");
  });

  it("the contractor's own card is on the project page's offer form, drawn only while the project takes offers", () => {
    expect(read("components/OfferFormLive.tsx").match(/<SiteVisitCard/g)).toHaveLength(1);
    expect(read("lib/models/requestDetail.ts")).toContain('offer: (signIn === "api" ? v.quoteKey !== null : writable) && v.status === "open",');
    expect(read("app/requests/[slug]/page.tsx")).toContain("{actions.offer ? (");
  });
});
