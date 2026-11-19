// منصة مقاولون — المعاينة once a project takes no offers: the contractor's own visit card on a project under way (or
// closed while their quote is still pending), as the app keeps it under their quote whatever the project's state; and
// both of the contractor's cards drawn again from the server once a visit write is answered, since router.refresh()
// redraws the page and leaves a card held in the browser's own state as it was. React's state, effect and store are
// stand-ins here, so a press is the handler the browser calls and each draw is what the browser would draw.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, deps: [] as unknown[][], e: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // Run when its inputs change, as React runs it after a render.
  useEffect: (fn: () => void, deps?: unknown[]) => {
    const k = hooks.e++;
    const last = hooks.deps[k];
    if (last && deps && last.length === deps.length && last.every((d, j) => Object.is(d, deps[j]))) return;
    hooks.deps[k] = deps ?? [];
    fn();
  },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => router }));
const net = vi.hoisted(() => ({ d12: [] as unknown[], calls: [] as string[], fetchers: [] as unknown[] }));
vi.mock("@/lib/api/quotes", async (original) => ({
  ...(await original<object>()),
  myQuote: async (p: string, f?: unknown) => { net.calls.push(`D12 ${p}`); net.fetchers.push(f); return net.d12.shift(); },
}));
const offers = vi.hoisted(() => ({ step: { ok: true } as { ok: true } | { ok: false; message: string }, broken: false, setVisit: vi.fn() }));
vi.mock("@/components/offers/offersChoice", () => ({
  loadOffersEngine: async () => { if (offers.broken) throw new Error("chunk"); return { setVisit: offers.setVisit }; },
}));
const quote = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@/components/offers/quoteChoice", () => ({ loadQuoteEngine: async () => ({ open: quote.open }) }));

import { askVisitable, MyOfferVisit, VISIT_AFTER_OFFERS, visitableQuote } from "@/components/MyOfferVisit";
import { SiteVisitCard } from "@/components/offers/SiteVisitCard";
import { applicationFromJson } from "@/lib/models/application";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
const HOUR = 3_600_000;
// Filed an hour ago and held fourteen days: live today. Filed forty days ago and held fourteen: past its date.
const filed = (ago: number) => new Date(Date.now() - ago).toISOString();
const D12 = (extra: Record<string, unknown> = {}) => ({
  id: "01a16801-0000-7000-8000-00000000000a", message: "عرضي", filedAt: filed(HOUR), status: "approved", price: 15000,
  durationDays: 10, validDays: 14, materials: "included", vat: "excluded", vatRate: 0, costLabour: 0, costMaterials: 0,
  costEquipment: 0, costOther: 0, negotiation: "none", thread: [], proposedStages: [], visitAt: null, visitStatus: "none",
  visitProposedByMe: false, ...extra,
});
const ok = (data: Record<string, unknown>) => ({ ok: true as const, status: 200, data });
const no = (status: number, code = "x") => ({ ok: false as const, status, error: { code } });
const settle = async () => { for (let k = 0; k < 10; k++) await Promise.resolve(); };

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const text = (node: unknown): string =>
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" || typeof node === "number" ? String(node) : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";

const cookie = vi.hoisted(() => ({ value: "" }));
beforeEach(() => {
  hooks.states = []; hooks.deps = [];
  net.d12 = []; net.calls = []; net.fetchers = [];
  router.refresh.mockClear();
  offers.step = { ok: true }; offers.broken = false;
  offers.setVisit.mockReset().mockImplementation(async () => offers.step);
  quote.open.mockReset();
  cookie.value = "";
  vi.stubGlobal("document", { get cookie() { return cookie.value; } });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("the app's rule, and the site's states it is asked in", () => {
  it("the app's contractor card is drawn under their quote whatever the project's state, by its own rule", () => {
    const dart = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    // 243870b0: the card sits in «عرضي على هذا المشروع»'s path, in the visit's step (QuoteJourney's `visit`).
    expect(dart).toContain("visit: _mine!.isActionableAt(DateTime.now()) && !_visitsOver(_mine!)\n                    ? SiteVisitCard(");
    expect(dart).toContain("    if (_isContractor) return _contractorView();");
    // 6ebdb435: an offer never expires — actionable is live — and the site's page asks the same of its quote.
    expect(repo("mobile-app/lib/data/models/service_application_model.dart")).toContain("bool isActionableAt(DateTime now) => isLive;");
    expect(read("components/me/myQuote/myQuotePage.ts")).toContain(
      "export const visitShown = (quote: MyQuote, status: ShownStatus): boolean => isLive(quote) && !visitsOver(quote, status);");
  });

  it("a quote live and in date, on a project where a visit is not past arranging", () => {
    const now = Date.now();
    expect(visitableQuote(ok(D12()), "inProgress", now)?.status).toBe("approved");
    expect(visitableQuote(ok(D12({ status: "pending" })), "inProgress", now)?.status).toBe("pending");
    // Closed: under the hired quote, the cancelled project, over; a quote still pending there keeps its visit, as the app's.
    expect(visitableQuote(ok(D12()), "closed", now)).toBeNull();
    expect(visitableQuote(ok(D12({ status: "pending" })), "closed", now)?.status).toBe("pending");
    expect(visitableQuote(ok(D12()), "completed", now)).toBeNull();
    for (const status of ["rejected", "withdrawn"]) expect(visitableQuote(ok(D12({ status })), "inProgress", now), status).toBeNull();
    expect(visitableQuote(ok(D12({ status: "pending", filedAt: filed(40 * 24 * HOUR) })), "inProgress", now)).toBeNull();
    expect(visitableQuote(no(404, "not_found"), "inProgress", now)).toBeNull();
  });

  it("asked on the two states that take no offers and can still hold one; a finished project asks nothing", () => {
    expect([...VISIT_AFTER_OFFERS]).toEqual(["inProgress", "closed"]);
    for (const project of VISIT_AFTER_OFFERS) {
      expect(["approved", "pending"].some((s) => visitableQuote(ok(D12({ status: s })), project) !== null), project).toBe(true);
    }
    expect(["approved", "pending"].some((s) => visitableQuote(ok(D12({ status: s })), "completed") !== null)).toBe(false);
  });

  it("«عرضي على هذا المشروع» draws it once, in the visit's step, by the project's id; the project page draws none (243870b0)", () => {
    const view = read("components/me/myQuote/MyQuoteView.tsx");
    expect(view.split("visit={view.pieces.visit ? <MyQuoteVisit requestId={view.requestId} offer={q} /> : null}")).toHaveLength(2);
    expect(read("components/me/myQuote/myQuotePage.ts")).toContain("visit: q !== null && visitShown(q, p.status),");
    // The project's public page left the contractor's quote, its visit with it: no card, and nothing asked for one.
    const pg = read("app/requests/[slug]/page.tsx");
    for (const gone of ["MyOfferVisit", "MyQuoteVisit", "SiteVisitCard"]) expect(pg, gone).not.toContain(gone);
  });
});

describe("D12, read for the card", () => {
  it("signed past the browser's cache; none for a 404 or a 401; a read that failed leaves the card as drawn", async () => {
    net.d12 = [ok(D12()), no(404, "not_found"), no(401, "unauthenticated"), no(503, "unavailable")];
    expect((await askVisitable(P, "inProgress"))?.apiId).toBe("01a16801-0000-7000-8000-00000000000a");
    expect(await askVisitable(P, "inProgress")).toBeNull();
    expect(await askVisitable(P, "inProgress")).toBeNull();
    expect(await askVisitable(P, "inProgress")).toBeUndefined();
    expect(net.calls).toEqual([`D12 ${P}`, `D12 ${P}`, `D12 ${P}`, `D12 ${P}`]);
    // The fetcher it was handed sends the request with no-store.
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (_u: unknown, init: unknown) => { seen.push(init); return new Response("{}"); });
    await (net.fetchers[0] as typeof fetch)("https://api.invalid/x", { method: "GET" });
    expect(seen).toEqual([{ method: "GET", cache: "no-store" }]);
  });
});

/** One render: the card, then the reader it mounts while the mark is held. */
function draw(status: "inProgress" | "closed" = "inProgress"): El | null {
  hooks.i = 0;
  hooks.e = 0;
  const card = MyOfferVisit({ requestId: P, status }) as unknown as { type: (p: unknown) => unknown; props: unknown } | null;
  return card ? (card.type(card.props) as El | null) : null;
}

describe("the card on a project under way", () => {
  it("a guest's page draws nothing and asks nothing", async () => {
    expect(draw()).toBeNull();
    await settle();
    expect(net.calls).toEqual([]);
  });

  it("signed in: D12 once; the visit card under the quote, by the project's id, the caller known to the server", async () => {
    cookie.value = "mk_in=1";
    net.d12 = [ok(D12())];
    expect(draw()).toBeNull();
    await settle();
    const card = draw()!;
    expect(card.type).toBe(SiteVisitCard);
    expect(card.props).toMatchObject({ myPhone: "", customerPhone: "", serviceDate: P });
    expect((card.props.offer as { status: string }).status).toBe("approved");
    draw();
    await settle();
    expect(net.calls).toEqual([`D12 ${P}`]);
  });

  it("no quote of the caller's, or one past arranging: nothing drawn", async () => {
    cookie.value = "mk_in=1";
    net.d12 = [no(404, "not_found")];
    draw();
    await settle();
    expect(draw()).toBeNull();
    hooks.states = []; hooks.deps = [];
    net.d12 = [ok(D12())];
    draw("closed");
    await settle();
    expect(draw("closed")).toBeNull();
  });

  it("a write answered: D12 again, and the card drawn by it; a read again that failed keeps the card", async () => {
    cookie.value = "mk_in=1";
    net.d12 = [ok(D12()), ok(D12({ visitStatus: "proposed", visitAt: filed(-48 * HOUR), visitProposedByMe: true }))];
    draw();
    await settle();
    (draw()!.props.onWritten as () => void)();
    draw();
    await settle();
    const after = draw()!;
    expect((after.props.offer as { visitStatus: string }).visitStatus).toBe("proposed");
    expect(net.calls).toEqual([`D12 ${P}`, `D12 ${P}`]);
    net.d12 = [no(503, "unavailable")];
    (after.props.onWritten as () => void)();
    draw();
    await settle();
    expect((draw()!.props.offer as { visitStatus: string }).visitStatus).toBe("proposed");
    expect(net.calls).toHaveLength(3);
  });
});

describe("the visit card tells its holder once a write is answered", () => {
  const offer = () => ({
    ...applicationFromJson({ contractorPhone: "", message: "عرضي", date: filed(HOUR), status: "approved", price: 15000, validDays: 14,
      visitAt: filed(-48 * HOUR), visitStatus: "proposed", visitProposedBy: "" }),
    apiId: "a1", visitProposedByMe: false,
  });
  const press = async (onWritten: () => void) => {
    hooks.states = []; hooks.i = 0;
    const tree = SiteVisitCard({ offer: offer(), myPhone: "", customerPhone: "", serviceDate: P, onWritten });
    const yes = all(tree, (el) => el.type === "button" && text(el.props.children) === "يناسبني");
    expect(yes).toHaveLength(1);
    await (yes[0].props.onClick as () => Promise<void>)();
    await settle();
  };

  it("taken, or refused: the page redrawn and the holder told, once each", async () => {
    const told = vi.fn();
    await press(told);
    expect(offers.setVisit).toHaveBeenCalledTimes(1);
    expect(offers.setVisit.mock.calls[0][2]).toBe("confirmed");
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledTimes(1);
    offers.step = { ok: false, message: "لم يعد هذا العرض متاحًا" };
    await press(told);
    expect(router.refresh).toHaveBeenCalledTimes(2);
    expect(told).toHaveBeenCalledTimes(2);
  });

  it("its own surface and its own ink in every state: drawn on a light card, or on the project page's deep panel", () => {
    for (const [visit, surface] of [
      [{ visitStatus: "none", visitAt: "" }, "bg-card"], [{}, "bg-card"], [{ visitProposedByMe: true }, "bg-card"],
      [{ visitStatus: "confirmed" }, "bg-accent-soft"],
    ] as const) {
      hooks.states = []; hooks.i = 0;
      const root = SiteVisitCard({ offer: { ...offer(), ...visit }, myPhone: "", customerPhone: "", serviceDate: P }) as unknown as El;
      expect(String(root.props.className).split(/\s+/), JSON.stringify(visit)).toEqual(expect.arrayContaining(["text-ink", surface]));
    }
  });

  it("an engine that never arrived wrote nothing: nobody is told", async () => {
    offers.broken = true;
    const told = vi.fn();
    await press(told);
    expect(told).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("«عرضي على هذا المشروع»'s card (243870b0: the contractor's quote, its visit with it, left the project page)", () => {
  const mine = (extra: Record<string, unknown> = {}) => ({
    ...applicationFromJson({ contractorPhone: "", message: "نستطيع البدء خلال أسبوع", date: filed(HOUR), status: "pending", price: 15000,
      validDays: 14, visitStatus: "none", ...extra }),
    apiId: "q1", visitProposedByMe: false, lostToHire: false,
  });

  it("drawn under a live quote, however old (an offer never expires: 6ebdb435); never under one rejected or withdrawn — the app's rule", async () => {
    const { visitShown } = await import("@/components/me/myQuote/myQuotePage");
    for (const [extra, drawn] of [
      [{}, true], [{ status: "approved" }, true], [{ status: "rejected" }, false], [{ status: "withdrawn" }, false],
      [{ date: filed(40 * 24 * HOUR) }, true],
    ] as const) expect(visitShown(mine(extra), "open"), JSON.stringify(extra)).toBe(drawn);
    // The form on the project page draws none: the bar and the quote sheet are all of the contractor's there.
    expect(read("components/OfferFormLive.tsx")).not.toContain("SiteVisitCard");
  });

  it("a write answered: the page read again from the server, and the card drawn by what it reads, nothing held in the browser", async () => {
    const { MyQuoteVisit } = await import("@/components/me/myQuote/MyQuoteVisit");
    const offer = mine({ visitStatus: "proposed", visitAt: filed(-48 * HOUR) });
    const card = MyQuoteVisit({ requestId: P, offer }) as unknown as { type: unknown; props: Record<string, unknown> };
    // The card is the read's: the quote handed, by the project's id, the caller known to the server; no state of its own
    // to go stale, so the card's router.refresh() (SiteVisitCard, above) redraws it from the page's next read.
    expect(card.type).toBe(SiteVisitCard);
    expect(card.props).toEqual({ offer, myPhone: "", customerPhone: "", serviceDate: P });
    const page = read("app/me/offers/[id]/page.tsx");
    expect(page).toContain('export const dynamic = "force-dynamic";');
    expect(page).toContain("<ReadsAgainWhenShown />");
  });
});
