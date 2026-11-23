// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — what the offer sheet is given of the project (the app's 4c4af9409; plan phone/PLAN-offer-form.md §1.4b items 3, 4,
// 7): the customer's budget beside «السعر الإجمالي» and under it the verdict the customer reads on that offer's card, the start
// they asked for over the period, and whose draft the sheet keeps in this browser. The project page and «عرضي على هذا المشروع»
// each hand them to the sheet's form; without them the sheet showed no budget, no verdict and no «موعد البدء», and kept no draft
// (the round-14 wave-B finding). Nothing is disclosed that the page does not show: the budget is its price line, the start its
// «البدء» line.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { myQuotePageOf, type ProjectRead } from "@/components/me/myQuote/myQuotePage";
import { signedInAccountId } from "@/lib/models/ownAdvert";

const page = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", found: null as unknown }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
vi.mock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => page.found }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {} }),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  for (const v of Object.values(el.props)) if (v && typeof v === "object") all(v, pick, out);
  return out;
}

const core = async (over: Record<string, unknown> = {}) => (await import("@/lib/models/requestDetail")).requestDetailFromCore({
  id: P, slug: "sabaka-riyadh", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null, projectTypeKey: null,
  contractScope: null, budgetMin: 20000, budgetMax: 40000, isUrgent: false, status: "open", applicationsCount: 0, views: 0,
  publishedAt: "2026-10-20T09:00:00.000Z", specs: { startWindow: "خلال أسبوع" }, trades: [7], sitePhotos: [], inspirationPhotos: [],
  posterFirstName: "", posterRating: { average: null, count: 0 }, posterReviews: { items: [], nextCursor: null }, ...over,
} as never, { trades: ["سباك"], city: "الرياض" });

describe("the view carries the customer's budget as numbers, 0 for a bound not stated", () => {
  it("a Postgres page: both bounds, either, or neither", async () => {
    expect(await core()).toMatchObject({ budgetMin: 20000, budgetMax: 40000 });
    expect(await core({ budgetMin: null })).toMatchObject({ budgetMin: 0, budgetMax: 40000 });
    expect(await core({ budgetMin: null, budgetMax: null })).toMatchObject({ budgetMin: 0, budgetMax: 0 });
  });

  it("a Firebase page: its own row's bounds", async () => {
    const { detailFromRequest } = await import("@/lib/models/requestDetail");
    const { askedServiceFromJson } = await import("@/lib/models/askedService");
    const row = (extra: Record<string, unknown>) => detailFromRequest(askedServiceFromJson({
      customerPhone: "+966590008020", date: "2026-10-23 09:00:00.000000", status: "open", serviceDetails: "ترميم دورة مياه", ...extra,
    }) as never);
    expect(row({ budgetMin: 15000, budgetMax: 30000 })).toMatchObject({ budgetMin: 15000, budgetMax: 30000 });
    expect(row({})).toMatchObject({ budgetMin: 0, budgetMax: 0 });
  });
});

describe("the project page hands the form the budget and the start it already shows", () => {
  afterEach(() => vi.unstubAllGlobals());
  async function forms(view: unknown) {
    vi.stubGlobal("document", undefined);
    page.mode = "api";
    page.found = { kind: "page", view };
    const { default: RequestPage } = await import("@/app/requests/[slug]/page");
    const { OfferForm } = await import("@/components/OfferForm");
    const tree = await RequestPage({ params: Promise.resolve({ slug: "sabaka-riyadh" }) } as never);
    return all(tree, (e) => e.type === OfferForm).map((e) => e.props);
  }

  it("the bounds, and the start the page's «البدء» line reads", async () => {
    expect(await forms(await core())).toEqual([expect.objectContaining({ budgetMin: 20000, budgetMax: 40000, startWindow: "خلال أسبوع" })]);
    // None stated, and «غير محدد» (which says nothing): 0, 0 and no start.
    expect(await forms(await core({ budgetMin: null, budgetMax: null, specs: { startWindow: "غير محدد" } })))
      .toEqual([expect.objectContaining({ budgetMin: 0, budgetMax: 0, startWindow: null })]);
  });

  it("no account: the page is one cached render for everybody, so the form learns whose draft it keeps", () => {
    const src = site("app/requests/[slug]/page.tsx");
    expect(src).not.toContain("draftAccount=");
    expect(src).toContain("budgetMin={request.budgetMin}");
    expect(src).toContain("startWindow={request.face.start}");
  });
});

describe("signedInAccountId: the account B1 names, and nothing from any answer that does not", () => {
  const ok = (data: unknown, status = 200) => ({ ok: true as const, status, data });
  it("a 200 with an id", () => {
    expect(signedInAccountId(ok({ id: "01a1aaaa-c0c0-7000-8000-000000000001", role: "contractor" }))).toBe("01a1aaaa-c0c0-7000-8000-000000000001");
  });
  it("a refusal, a lapsed sign-in, no answer, no id, an id that is not text: '' (no draft is kept)", () => {
    const failed = (status: number) => ({ ok: false as const, status, error: { code: "unauthenticated" } });
    for (const r of [failed(401), failed(0), ok(null), ok({}), ok({ id: 7 }), ok({ id: "x" }, 204)]) {
      expect(signedInAccountId(r as never), JSON.stringify(r)).toBe("");
    }
  });
});

describe("«عرضي على هذا المشروع» hands its editor the same four", () => {
  const project = (over: Partial<ProjectRead> = {}): ProjectRead => ({
    id: P, slug: null, details: "ترميم مطبخ", status: "open", applicationsCount: 1, budgetMin: 20000, budgetMax: 40000,
    projectTypeKey: null, contractScope: null, sitePhotos: [], specs: { startWindow: " خلال شهر " }, siteLocation: null,
    city: "الرياض", district: null, trades: ["سباكة"], ...over,
  });
  const view = (p: ProjectRead, accountId?: string) => myQuotePageOf(p, null, { contractor: true, own: false, ...(accountId ? { accountId } : {}) });

  it("the budget, the start the customer chose, and the reader's account", () => {
    expect(view(project(), "01a1aaaa-c0c0-7000-8000-000000000001").sheet)
      .toEqual({ budgetMin: 20000, budgetMax: 40000, startWindow: "خلال شهر", draftAccount: "01a1aaaa-c0c0-7000-8000-000000000001" });
  });
  it("none stated, «غير محدد» or no reader's account: 0, none, '' (no draft is kept)", () => {
    expect(view(project({ budgetMin: null, budgetMax: null, specs: { startWindow: "غير محدد" } })).sheet)
      .toEqual({ budgetMin: 0, budgetMax: 0, startWindow: null, draftAccount: "" });
  });
  it("the page reads the account from the read that answered for the visitor, and the view spreads it into the editor", () => {
    expect(site("components/me/myQuote/readMyQuotePage.ts")).toContain("accountId: found.accountId");
    expect(site("components/me/myQuote/MyQuoteView.tsx")).toContain("<EditMyOffer requestId={view.requestId} filed={bar.filed} {...view.sheet} />");
  });
});

beforeEach(() => vi.resetModules());
