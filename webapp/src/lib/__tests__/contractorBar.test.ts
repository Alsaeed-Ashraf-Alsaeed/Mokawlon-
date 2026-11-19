// منصة مقاولون — the contractor's bar on a project's public page (design F's `_quoteBarView`): its own words beside the
// offer form, by what the form's one read told it (barStanding), and its mount on /requests/[slug] — the form inside it,
// in every state of the project, and the publisher's block opening their profile through the project.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The bar listens to the form's word: read the store as the browser would, not the server's empty snapshot.
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
const page = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", found: null as unknown }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
vi.mock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => page.found }));

const SRC = join(__dirname, "..", "..");
const P = "01a1c0de-0000-7000-8000-0000000000b1";
const AT = { customerPhone: "", serviceDate: P };

async function drawBar(open: boolean, completed: boolean, price: string | null): Promise<string> {
  const { ContractorBar } = await import("@/components/project/ContractorBar");
  return renderToStaticMarkup(h(ContractorBar, { at: AT, open, completed, price }, h("span", { "data-form": "" }, "FORM")));
}

describe("the bar writes only its own words, by what the form told it", () => {
  beforeEach(async () => {
    const { standingKey, tellStanding } = await import("@/components/project/barStanding");
    tellStanding(standingKey(AT), "none");
  });

  it("nothing told, or none filed: the budget on a project taking offers, «بدون ميزانية» without one; the form beside it", async () => {
    const html = await drawBar(true, false, "من 20,000 إلى 40,000 ريال");
    expect(html).toContain('data-contractor-bar="budget"');
    expect(html).toContain("الميزانية");
    expect(html).toContain("من 20,000 إلى 40,000 ريال");
    expect(html).toContain("FORM");
    expect(await drawBar(true, false, null)).toContain("بدون ميزانية");
  });

  it("a quote filed, or a read that failed: no words of its own — the form says how it stands, or what failed", async () => {
    const { standingKey, tellStanding } = await import("@/components/project/barStanding");
    for (const told of ["mine", "failed"] as const) {
      tellStanding(standingKey(AT), told);
      for (const [open, completed] of [[true, false], [false, true], [false, false]] as const) {
        const html = await drawBar(open, completed, "9,000 ريال");
        expect(html, `${told} ${open}`).toContain(`data-contractor-bar="${told}"`);
        for (const words of ["الميزانية", "9,000 ريال", "لم يعد هذا الطلب يستقبل عروضًا", "اكتمل هذا المشروع"]) {
          expect(html, `${told} ${words}`).not.toContain(words);
        }
        expect(html).toContain("FORM");
      }
    }
  });

  it("none filed on a project taking none: the lock line, «اكتمل …» once it is done", async () => {
    expect(await drawBar(false, false, "9,000 ريال")).toContain("لم يعد هذا الطلب يستقبل عروضًا");
    const done = await drawBar(false, true, "9,000 ريال");
    expect(done).toContain("اكتمل هذا المشروع ولم يعد يستقبل عروضًا");
    expect(done).toContain('data-contractor-bar="locked"');
    expect(done).not.toContain("الميزانية");
  });

  it("another project's word is not this one's", async () => {
    const { standingKey, tellStanding } = await import("@/components/project/barStanding");
    tellStanding(standingKey({ customerPhone: "", serviceDate: "01a1c0de-0000-7000-8000-0000000000b2" }), "mine");
    expect(await drawBar(true, false, "9,000 ريال")).toContain('data-contractor-bar="budget"');
  });

  it("the bar reads nothing: no engine, no API, no quote standing of its own", () => {
    const bar = readFileSync(join(SRC, "components/project/ContractorBar.tsx"), "utf8");
    for (const gone of ["quoteChoice", "@/lib/api", "fetch(", "quoteStanding", "myQuote"]) expect(bar, gone).not.toContain(gone);
  });
});

type El = ReactElement<Record<string, unknown>>;
function all(node: ReactNode, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!isValidElement(node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children as ReactNode, pick, out);
  return out;
}

describe("the public page: the bar in every state, the form inside it, the publisher's profile", () => {
  async function tree(mode: "api" | "firebase", status: string) {
    page.mode = mode;
    const { requestDetailFromCore } = await import("@/lib/models/requestDetail");
    page.found = {
      kind: "page",
      view: requestDetailFromCore({
        id: P, slug: "sabaka-riyadh", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: 4, projectTypeKey: null,
        contractScope: null, budgetMin: 20000, budgetMax: 40000, isUrgent: false, status, applicationsCount: 0, views: 0,
        publishedAt: "2026-10-20T09:00:00.000Z", specs: {}, trades: [7], sitePhotos: [], inspirationPhotos: [],
        posterFirstName: "سعد", posterImageUrl: null, posterRating: { average: null, count: 0 }, posterReviews: { items: [], nextCursor: null },
      } as never, { trades: ["سباك"], city: "الرياض", district: "النرجس" }),
    };
    const { default: RequestPage } = await import("@/app/requests/[slug]/page");
    return (await RequestPage({ params: Promise.resolve({ slug: "sabaka-riyadh" }) } as never)) as ReactNode;
  }

  it("on the new backend the bar holds the form whatever the project's state, offering a quote only while it is open", async () => {
    const { ContractorBar } = await import("@/components/project/ContractorBar");
    const { ContractorsOnly } = await import("@/components/ContractorsOnly");
    const { OfferForm } = await import("@/components/OfferForm");
    for (const [status, takes] of [["open", true], ["inProgress", false], ["completed", false], ["closed", false]] as const) {
      const t = await tree("api", status);
      const gate = all(t, (e) => e.type === ContractorsOnly);
      expect(gate.map((e) => e.props.active), status).toEqual([true]);
      const bars = all(gate[0], (e) => e.type === ContractorBar);
      expect(bars.map((e) => [e.props.open, e.props.completed, e.props.price]), status)
        .toEqual([[status === "open", status === "completed", "من 20,000 إلى 40,000 ريال"]]);
      expect(bars[0].props.at).toEqual({ customerPhone: "", serviceDate: P });
      const forms = all(bars[0], (e) => e.type === OfferForm);
      expect(forms.map((e) => [e.props.serviceDate, e.props.takesOffers]), status).toEqual([[P, takes]]);
    }
  });

  it("the publisher's block opens their profile through the project on the new backend; a Firebase build's is no link", async () => {
    const { PublisherBlock } = await import("@/components/project/ProjectSections");
    const api = all(await tree("api", "open"), (e) => e.type === PublisherBlock);
    expect(api.map((e) => [e.props.heading, e.props.href])).toEqual([["سعد", `/people/by-request/${P}`]]);
    const fb = all(await tree("firebase", "open"), (e) => e.type === PublisherBlock);
    expect(fb.map((e) => e.props.href)).toEqual([null]);
    const html = renderToStaticMarkup(api[0]);
    expect(html).toContain("صاحب المشروع · عرض الملف");
    expect(html).toContain(`href="/people/by-request/${P}"`);
    expect(renderToStaticMarkup(fb[0])).not.toContain("عرض الملف");
  });

  it("the hero says the place with its district and the price in words; no plan card, no «قيّم العميل», no visit card", async () => {
    const { HeroWords } = await import("@/components/project/ProjectSections");
    const hero = all(await tree("api", "open"), (e) => e.type === HeroWords)[0];
    expect([hero.props.title, hero.props.place, hero.props.price]).toEqual(["سباك", "الرياض، النرجس", "من 20,000 إلى 40,000 ريال"]);
    const src = readFileSync(join(SRC, "app/requests/[slug]/page.tsx"), "utf8");
    for (const gone of ["PlanEntry", "RateCustomerCard", "MyOfferVisit", "PageHero", "band-deep"]) expect(src, gone).not.toContain(gone);
  });
});
