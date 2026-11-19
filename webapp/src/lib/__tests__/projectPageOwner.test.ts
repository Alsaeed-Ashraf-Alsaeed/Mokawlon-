// منصة مقاولون — a customer's own project page in design F (/me/requests/[date]): the blocks in the app's order, the
// top's photos (the site's, else the reference photos, said so), the words written on them, the publisher's counts,
// and «أضف صور الموقع» only while the project has no site photo and may still be edited (E-a). The project's read is a
// stand-in here; offersFlow holds the read itself, the door and the hire's cards.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
const stood = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/myProjectOffers", () => ({ readMyProject: async () => stood.found }));

import MyRequestPage from "@/app/me/requests/[date]/page";
import { ProjectGallery } from "@/components/project/ProjectGallery";
import { ProjectOwnerActions } from "@/components/project/ProjectOwnerActions";
import {
  AddSitePhotos, DescriptionCard, HeroWords, PageBand, PublisherBlock, ReferenceStrip, SpecsCard,
} from "@/components/project/ProjectSections";
import { AppLink } from "@/components/nav/AppLink";

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
const SITE = "https://firebasestorage.googleapis.com/v0/b/x/o/site.webp";
const IDEA = "https://firebasestorage.googleapis.com/v0/b/x/o/idea.webp";
const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");

function project(over: { site?: string[]; status?: string; count?: number; cancelled?: boolean } = {}) {
  const status = over.status ?? "open";
  return {
    phone: "", next: null, approved: null, offers: [], total: 0, budget: { budgetMin: 10000, budgetMax: 20000 }, hasTrades: true,
    picture: "", district: "الملقا",
    request: {
      id: P, serviceDetails: "ترميم حمامين في شقة مسكونة", location: "الرياض", date: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      isOpen: status === "open", status, applicationsCount: over.count ?? 0, views: 7, services: ["سباك", "كهربائي"],
      isUrgent: true, reviewNote: "", publicPath: "/requests/sabaka-riyadh", cancelled: over.cancelled ?? false, readiness: null,
    },
    mine: {
      sitePhotos: (over.site ?? []).map((url) => ({ uploadId: null, url })), inspirationPhotos: [{ uploadId: null, url: IDEA }],
      budgetMin: 10000, budgetMax: 20000, contractScope: "supplyAndInstall", projectTypeKey: null,
      specs: { startWindow: "خلال أسبوع" },
    },
  };
}

type El = { type: unknown; props: Record<string, unknown> };
function walk(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) walk(n, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  out.push(node as El);
  walk((node as El).props.children, out);
  return out;
}
const draw = async () => walk(await MyRequestPage({ params: Promise.resolve({ date: P }) }));
const of = (els: El[], type: unknown) => els.filter((e) => e.type === type);

beforeEach(() => { stood.found = project(); });

describe("the customer's project page, design F", () => {
  it("in the app's order: the photos, the bands, the publisher, the door, the description, the specs, the reference photos, «أضف صور الموقع»", async () => {
    const els = await draw();
    const order = [ProjectGallery, PageBand, PublisherBlock, DescriptionCard, SpecsCard, ReferenceStrip, AddSitePhotos];
    const at = order.map((t) => els.findIndex((e) => e.type === t));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const door = els.findIndex((e) => e.type === AppLink && e.props["data-offers-door"]);
    expect(door).toBeGreaterThan(els.findIndex((e) => e.type === PublisherBlock));
    expect(door).toBeLessThan(els.findIndex((e) => e.type === DescriptionCard));
    const page = repo("mobile-app/lib/ui/pages/full_asked_service_page.dart");
    const dart = ["_hero(),", "FadeSlideIn(child: _posterBlock()),", "child: _allOffersButton(),", "child: _descriptionCard()),",
      "child: _briefCard()),", "SitePhotoStrip(", "_addPhotosPrompt(),"].map((w) => page.indexOf(w));
    expect(dart.every((i) => i > 0)).toBe(true);
    expect([...dart].sort((a, b) => a - b)).toEqual(dart);
  });

  it("the words on the top: the urgency, the status, the contract and the place with the district, the price as words", async () => {
    const [words] = of(await draw(), HeroWords).map((e) => e.props);
    expect(words).toMatchObject({
      urgent: true, reference: true, place: "توريد وتنفيذ · الرياض، الملقا", price: "من 10,000 إلى 20,000 ريال", onPhoto: true,
    });
    expect(words.title).toBeUndefined();
  });

  it("the top shows the site's photos; with none, the reference photos, said so; «أضف صور الموقع» only while none, and only while the project may be edited (E-a)", async () => {
    let els = await draw();
    expect(of(els, ProjectGallery)[0].props.photos).toEqual([IDEA]);
    expect(of(els, AddSitePhotos).map((e) => e.props.href)).toEqual([`/me/requests/${P}/edit`]);
    stood.found = project({ site: [SITE] });
    els = await draw();
    expect(of(els, ProjectGallery)[0].props.photos).toEqual([SITE]);
    expect(of(els, HeroWords)[0].props.reference).toBe(false);
    expect(of(els, AddSitePhotos)).toEqual([]);
    // E-a: adding a photograph is an edit, which D4 refuses once an offer is accepted (`edit_hired`): none in progress,
    // completed or cancelled, with no site photo either; waiting, refused and closed by hand (no hire) still have it.
    for (const over of [{ status: "inProgress" }, { status: "completed" }, { status: "closed", cancelled: true }]) {
      stood.found = project(over);
      expect(of(await draw(), AddSitePhotos), JSON.stringify(over)).toEqual([]);
    }
    for (const over of [{ status: "pending" }, { status: "rejected" }, { status: "closed" }]) {
      stood.found = project(over);
      expect(of(await draw(), AddSitePhotos).map((e) => e.props.href), JSON.stringify(over)).toEqual([`/me/requests/${P}/edit`]);
    }
    expect(repo("mobile-app/lib/ui/pages/full_asked_service_page.dart"))
      .toContain("if (!_isOwner || widget.askedService.hasImages || !ownerMayEdit(widget.askedService)) {");
  });

  it("the publisher: the job as the heading (the owner's own row names no customer), the counts, the start, the age", async () => {
    const [block] = of(await draw(), PublisherBlock).map((e) => e.props);
    expect(block).toMatchObject({ heading: "سباك · كهربائي", offers: "كن أول من يقدّم", views: 7, start: "خلال أسبوع", posted: "منذ 3 أيام" });
    stood.found = project({ status: "inProgress", count: 3 });
    expect(of(await draw(), PublisherBlock)[0].props.offers).toBe("3 عروض");
    expect(repo("mobile-app/lib/data/api/requests_owner.dart")).toContain("'customerName': '',");
  });

  it("«تعديل» and «حذف» at the top, by the project's id; «مشروعك» to its publisher", async () => {
    const els = await draw();
    expect(of(els, ProjectOwnerActions).map((e) => e.props)).toEqual([{ phone: "", projectId: P, editHref: `/me/requests/${P}/edit` }]);
    expect(of(els, PageBand).map((e) => e.props.children)).toEqual(["مشروعك"]);
  });
});
