// منصة مقاولون — a customer's own project page in design F (/me/requests/[date]): the blocks in the app's order, the
// top's photos (the site's, else the reference photos, said so), the words written on them, the publisher's counts,
// and «عدّل وأعد الإرسال» at the top only on a project a moderator refused or took down (0511; E-a: never once hired). The
// «أضف صور الموقع» card is gone (0511: nobody edits a posted project). The project's read is a stand-in here; offersFlow holds the
// read itself, the door and the hire's cards.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
const stood = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/myProjectOffers", () => ({ readMyProject: async () => stood.found }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

import MyRequestPage from "@/app/me/requests/[date]/page";
import { ProjectGallery } from "@/components/project/ProjectGallery";
import { ProjectOwnerActions } from "@/components/project/ProjectOwnerActions";
import * as Sections from "@/components/project/ProjectSections";
import {
  DescriptionCard, HeroWords, PageBand, PublisherBlock, ReferenceStrip, SpecsCard,
} from "@/components/project/ProjectSections";
import { AppLink } from "@/components/nav/AppLink";
import { CompleteProject } from "@/components/me/CompleteProject";
import { CancelProject } from "@/components/me/CancelProject";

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
  it("in the app's order: the photos, the bands, the publisher, the door, the description, the specs, the reference photos — and no «أضف صور الموقع» after them", async () => {
    const els = await draw();
    const order = [ProjectGallery, PageBand, PublisherBlock, DescriptionCard, SpecsCard, ReferenceStrip];
    const at = order.map((t) => els.findIndex((e) => e.type === t));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const door = els.findIndex((e) => e.type === AppLink && e.props["data-offers-door"]);
    expect(door).toBeGreaterThan(els.findIndex((e) => e.type === PublisherBlock));
    expect(door).toBeLessThan(els.findIndex((e) => e.type === DescriptionCard));
    const page = repo("mobile-app/lib/ui/pages/full_asked_service_page.dart");
    const dart = ["_hero(),", "FadeSlideIn(child: _posterBlock()),", "child: _allOffersButton(),", "child: _descriptionCard()),",
      "child: _briefCard()),", "SitePhotoStrip("].map((w) => page.indexOf(w));
    expect(dart.every((i) => i > 0)).toBe(true);
    expect([...dart].sort((a, b) => a - b)).toEqual(dart);
    // The card is gone from both: the app's page has no `_addPhotosPrompt`, and the site's has no component for it.
    expect(page).not.toContain("_addPhotosPrompt");
    expect("AddSitePhotos" in Sections).toBe(false);
    expect(repo("webapp/src/app/me/requests/[date]/page.tsx")).not.toContain("AddSitePhotos");
  });

  it("the words on the top: the urgency, the status, the contract and the place with the district, the price as words", async () => {
    const [words] = of(await draw(), HeroWords).map((e) => e.props);
    expect(words).toMatchObject({
      urgent: true, reference: true, place: "توريد وتنفيذ · الرياض، الملقا", price: "من 10,000 إلى 20,000 ريال", onPhoto: true,
    });
    expect(words.title).toBeUndefined();
  });

  it("the top shows the site's photos; with none, the reference photos, said so; no «أضف صور الموقع» card for a project with none, on any state (0511)", async () => {
    let els = await draw();
    expect(of(els, ProjectGallery)[0].props.photos).toEqual([IDEA]);
    expect(els.filter((e) => e.props["data-add-photos"] !== undefined)).toEqual([]);
    stood.found = project({ site: [SITE] });
    els = await draw();
    expect(of(els, ProjectGallery)[0].props.photos).toEqual([SITE]);
    expect(of(els, HeroWords)[0].props.reference).toBe(false);
    // With no site photo of its own, a project that is open, waiting, refused, closed by hand or hired draws no card to add one: the
    // photographs are asked for in the post form, before the send.
    for (const over of [{}, { status: "pending" }, { status: "rejected" }, { status: "closed" }, { status: "inProgress" }, { status: "completed" }, { status: "closed", cancelled: true }]) {
      stood.found = project(over);
      expect(walk(await MyRequestPage({ params: Promise.resolve({ date: P }) })).filter((e) => e.props["data-add-photos"] !== undefined), JSON.stringify(over)).toEqual([]);
    }
  });

  it("the publisher: the job as the heading (the owner's own row names no customer), the counts, the start, the age", async () => {
    const [block] = of(await draw(), PublisherBlock).map((e) => e.props);
    expect(block).toMatchObject({ heading: "سباك · كهربائي", offers: "كن أول من يقدّم", views: 7, start: "خلال أسبوع", posted: "منذ 3 أيام" });
    stood.found = project({ status: "inProgress", count: 3 });
    expect(of(await draw(), PublisherBlock)[0].props.offers).toBe("3 عروض");
    expect(repo("mobile-app/lib/data/api/requests_owner.dart")).toContain("'customerName': '',");
  });

  it("«حذف» at the top, and «عدّل وأعد الإرسال» only on a refused project, by the project's id; «مشروعك» to its publisher", async () => {
    const els = await draw();
    expect(of(els, ProjectOwnerActions).map((e) => e.props)).toEqual([{ phone: "", projectId: P, editHref: null, deletable: true, takenDown: false }]);
    stood.found = project({ status: "rejected" });
    expect(of(await draw(), ProjectOwnerActions).map((e) => e.props)).toEqual([{ phone: "", projectId: P, editHref: `/me/requests/${P}/edit`, deletable: true, takenDown: false }]);
    expect(of(els, PageBand).map((e) => e.props.children)).toEqual(["مشروعك"]);
  });
});

// The hire's card and the top bar's «حذف» (f6239dfca; the owner, 22 Nov 2026, «4-fix it»): the card — «إنجاز المشروع» /
// «تم إنجاز المشروع» and «إلغاء المشروع», the rating once the hire ended — is right under the status band and «مشروعك», above the
// publisher and every specification, where it was the page's last block; and no «حذف» at the top while the work is under way.
describe("the hire's card is at the top, and no «حذف» while the project is in progress", () => {
  const HIRED = { contractorName: "مؤسسة السباكة", contractorId: "c-1", customerName: "", contractorPhone: "" };
  const hired = (status: string) => ({ ...project({ status, count: 3 }), approved: HIRED });
  const index = (els: El[], type: unknown) => els.findIndex((e) => e.type === type);

  it("in progress, completed or cancelled with a hire: the card comes after «مشروعك» and before the publisher, the description and the specs", async () => {
    for (const status of ["inProgress", "completed"]) {
      stood.found = hired(status);
      const els = await draw();
      const card = index(els, CompleteProject);
      expect(card, status).toBeGreaterThan(index(els, PageBand));
      for (const after of [PublisherBlock, DescriptionCard, SpecsCard, ReferenceStrip]) {
        expect(card, `${status} before ${after.name}`).toBeLessThan(index(els, after));
      }
      // In progress the cancel is the card's own, named for the contractor; an ended hire offers no exit.
      expect(of(els, CancelProject).map((e) => e.props), status).toEqual(status === "inProgress" ? [{ projectId: P, contractorName: "مؤسسة السباكة" }] : []);
    }
    // With no accepted quote there is no card, and the cancel stands alone: at the top too.
    stood.found = project({ status: "inProgress" });
    const alone = await draw();
    expect(of(alone, CompleteProject)).toEqual([]);
    expect(index(alone, CancelProject)).toBeGreaterThan(index(alone, PageBand));
    expect(index(alone, CancelProject)).toBeLessThan(index(alone, PublisherBlock));
  });

  it("a project nobody is hired on draws no card and no gap: the card's holder is empty and hidden", async () => {
    stood.found = project({ status: "open" });
    const els = await draw();
    expect([CompleteProject, CancelProject].map((t) => of(els, t).length)).toEqual([0, 0]);
    const holder = els.find((e) => String(e.props.className ?? "").includes("empty:hidden"));
    expect(holder?.props.className).toContain("[&>*]:mt-0!");
    expect([holder?.props.children].flat().filter(Boolean)).toEqual([]);
  });

  it("the top bar's «حذف» is drawn in every state but in progress; the bar itself draws nothing when it has neither door", async () => {
    for (const [over, deletable] of [
      [{ status: "inProgress" }, false], [{ status: "open" }, true], [{ status: "pending" }, true], [{ status: "rejected" }, true],
      [{ status: "closed" }, true], [{ status: "completed" }, true], [{ status: "closed", cancelled: true }, true],
    ] as const) {
      stood.found = project(over);
      expect(of(await draw(), ProjectOwnerActions).map((e) => e.props.deletable), JSON.stringify(over)).toEqual([deletable]);
    }
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const bar = (editHref: string | null, deletable: boolean) =>
      renderToStaticMarkup(createElement(ProjectOwnerActions, { phone: "", projectId: P, editHref, deletable }));
    expect(bar(null, false)).toBe("");
    expect(bar(null, true)).toContain("حذف");
    expect(bar("/e", false)).toContain("عدّل وأعد الإرسال");
    expect(bar("/e", false)).not.toContain("حذف");
  });

  it("the app's: the section for the owner under «مشروعك» and before the poster block; for everyone else where it was; no «حذف» in progress", () => {
    const page = repo("mobile-app/lib/ui/pages/full_asked_service_page.dart");
    const own = page.indexOf("if (_isOwner || _mineOnServer) const OwnContentBanner.project(),");
    // 0511 (the review's L3): a project a report's takedown hid is READ-ONLY — its takedown line stands where the hire's card would, and the
    // card and the «حذف» are not drawn for it (takenDownReadOnly.test.ts draws the site's).
    const pill = page.indexOf("if (_isOwner && s.takenDown) const Padding(");
    const section = page.indexOf("if (_isOwner && !s.takenDown) section,");
    const poster = page.indexOf("FadeSlideIn(child: _posterBlock()),");
    expect(own).toBeGreaterThan(0);
    expect(pill).toBeGreaterThan(own);
    expect(section).toBeGreaterThan(pill);
    expect(poster).toBeGreaterThan(section);
    expect(page).toContain("TakenDownPill())),");
    expect(page).toContain("if (!_isOwner) section,");
    expect(page).toContain("if (_isOwner && !widget.askedService.isInProgress && !widget.askedService.takenDown)");
  });
});
