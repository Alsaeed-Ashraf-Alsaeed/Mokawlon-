// منصة مقاولون — what heads the publisher's block on a project's page, as the app's asked_service_model.dart says it
// (`heading`, `publicHeading`): the poster's first name where the row carries one (0318), else the trades the project was
// filed under, else «طلب مشروع» — never the project type's name, which is the page's title (the site drew that).
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const stood = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => stood.found }));

import RequestPage from "@/app/requests/[slug]/page";
import { PublisherBlock } from "@/components/project/ProjectSections";
import { publicHeading, publisherHeading } from "@/lib/models/projectPage";
import { requestDetailFromCore } from "@/lib/models/requestDetail";
import type { RequestDetail as CoreDetail } from "../../../../backend/core/src/request-detail.ts";

const model = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/models/asked_service_model.dart"), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: P, slug: "sabaka-riyadh", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null, projectTypeKey: "structure",
  contractScope: null, budgetMin: 5000, budgetMax: 9000, isUrgent: false, status: "open", applicationsCount: 0, views: 0,
  publishedAt: "2026-10-20T09:00:00.000Z", specs: {}, trades: [7, 8], sitePhotos: [], inspirationPhotos: [],
  posterFirstName: "سعد", posterImageUrl: null, customerBlockedByCaller: false, posterRating: { average: null, count: 0 },
  posterReviews: { items: [], nextCursor: null }, cancelledAt: null, siteLocation: null, ...over,
});
type El = ReactElement<Record<string, unknown>>;
function blocks(n: unknown, out: El[] = []): El[] {
  if (Array.isArray(n)) { for (const c of n) blocks(c, out); return out; }
  if (!isValidElement(n)) return out;
  if (n.type === PublisherBlock) out.push(n as El);
  for (const v of Object.values(n.props as Record<string, unknown>)) if (Array.isArray(v) || isValidElement(v)) blocks(v, out);
  return out;
}
const heading = async (over: Partial<CoreDetail>, trades: string[]) => {
  stood.found = { kind: "page", view: requestDetailFromCore(core(over), { trades, city: "الرياض" }) };
  const page = (await RequestPage({ params: Promise.resolve({ slug: "sabaka-riyadh" }) })) as ReactNode;
  const found = blocks(page);
  expect(found).toHaveLength(1);
  return found[0].props.heading;
};

describe("the publisher's heading, the app's rule", () => {
  it("in the model's Dart lines", () => {
    expect(model).toContain("String get publicHeading => services.isNotEmpty ? services.join(' · ') : 'طلب مشروع';");
    expect(model).toContain("String get heading => customerName.isNotEmpty\n      ? customerName\n      : posterFirstName.isNotEmpty ? posterFirstName : publicHeading;");
    expect([publicHeading(["سباك", "كهربائي"]), publicHeading([])]).toEqual(["سباك · كهربائي", "طلب مشروع"]);
    expect([publisherHeading("سعد", ["سباك"]), publisherHeading(null, ["سباك"]), publisherHeading("", []), publisherHeading(undefined, [])])
      .toEqual(["سعد", "سباك", "طلب مشروع", "طلب مشروع"]);
  });

  it("on the public page: the first name, else the trades, else «طلب مشروع» — not the project type's name", async () => {
    // A project of a type this build knows, whose name («بناء عظم») is the page's title and never the publisher's heading.
    stood.found = { kind: "page", view: requestDetailFromCore(core({ posterFirstName: "" }), { trades: ["سباك"], city: "الرياض" }) };
    expect((stood.found as { view: { face: { title: string } } }).view.face.title).toBe("بناء عظم");
    expect(await heading({}, ["سباك", "كهربائي"])).toBe("سعد");
    expect(await heading({ posterFirstName: "" }, ["سباك", "كهربائي"])).toBe("سباك · كهربائي");
    expect(await heading({ posterFirstName: "", trades: [] }, [])).toBe("طلب مشروع");
  });
});
