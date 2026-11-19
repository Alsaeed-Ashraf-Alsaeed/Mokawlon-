// منصة مقاولون — المعاينة on «عرضي على هذا المشروع»: the contractor's own visit card, which the app keeps under their
// quote whatever the project's state, in the visit's step of the quote's page since 243870b0; and the card drawn again
// from the server once a visit write is answered, since router.refresh() redraws the page and leaves a card held in the
// browser's own state as it was. React's state is a stand-in here, so a press is the handler the browser calls and each
// draw is what the browser would draw.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => router }));
const offers = vi.hoisted(() => ({ step: { ok: true } as { ok: true } | { ok: false; message: string }, broken: false, setVisit: vi.fn() }));
vi.mock("@/components/offers/offersChoice", () => ({
  loadOffersEngine: async () => { if (offers.broken) throw new Error("chunk"); return { setVisit: offers.setVisit }; },
}));

import { SiteVisitCard } from "@/components/offers/SiteVisitCard";
import { applicationFromJson } from "@/lib/models/application";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
const HOUR = 3_600_000;
// Filed an hour ago and held fourteen days: live today. Filed forty days ago and held fourteen: past its date.
const filed = (ago: number) => new Date(Date.now() - ago).toISOString();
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

beforeEach(() => {
  hooks.states = [];
  router.refresh.mockClear();
  offers.step = { ok: true }; offers.broken = false;
  offers.setVisit.mockReset().mockImplementation(async () => offers.step);
});

describe("the app's rule, and where the site draws the card", () => {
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

  it("«عرضي على هذا المشروع» draws it once, in the visit's step, by the project's id; the project page draws none (243870b0)", () => {
    const view = read("components/me/myQuote/MyQuoteView.tsx");
    expect(view.split("visit={view.pieces.visit ? <MyQuoteVisit requestId={view.requestId} offer={q} /> : null}")).toHaveLength(2);
    expect(read("components/me/myQuote/myQuotePage.ts")).toContain("visit: q !== null && visitShown(q, p.status),");
    // The project's public page left the contractor's quote, its visit with it: no card, and nothing asked for one.
    const pg = read("app/requests/[slug]/page.tsx");
    for (const gone of ["MyOfferVisit", "MyQuoteVisit", "SiteVisitCard"]) expect(pg, gone).not.toContain(gone);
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
