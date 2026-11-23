// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The room's top card's rows, pressed (ChatAboutBand with its hooks stood in): the first row and the offer row each read their own
// reads and open the page the read names, or say «لم يعد هذا العنصر متاحا» in the toast for a SnackBar's four seconds; the
// milestones row reads nothing. chatTopCardTaps.test.ts holds the reads themselves and the tap's rules.
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BandView, RowOpen } from "@/lib/models/chatAbout";

const ui = vi.hoisted(() => ({
  pushed: [] as string[],
  asked: [] as string[][],
  found: null as string | null,
  said: [] as { message: string; tone?: string; duration?: number }[],
}));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return { ...real, useState: (init: unknown) => [typeof init === "function" ? (init as () => unknown)() : init, () => {}] };
});
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: (to: string) => ui.pushed.push(to), refresh: () => {} }),
}));
vi.mock("@/lib/api/chatTargets", () => ({
  firstThatOpens: async (reads: readonly RowOpen[]) => {
    ui.asked.push(reads.map((r) => r.read));
    return ui.found;
  },
}));
vi.mock("@/components/ui/toastStore", () => ({
  toast: (message: string, o?: { tone?: string; duration?: number }) => (ui.said.push({ message, ...o }), 1),
}));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink(p: { children?: ReactNode }) { return p.children ?? null; } }));

type El = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
const elements = (node: unknown, out: El[] = []): El[] => {
  if (Array.isArray(node)) node.forEach((n) => elements(n, out));
  else if (node && typeof node === "object" && "props" in node) {
    out.push(node as El);
    elements((node as El).props.children, out);
  }
  return out;
};
const settle = () => new Promise((r) => setTimeout(r, 0));

const ABOUT_READS: RowOpen[] = [{ read: "/me/properties/p1", href: "/properties/p1" }, { read: "/properties/p1", href: "/properties/p1" }];
const OFFER_READS: RowOpen[] = [{ read: "/requests/r1", href: "/me/offers/r1" }];

describe("the top card's rows, pressed", () => {
  beforeEach(() => {
    ui.pushed.length = 0; ui.asked.length = 0; ui.said.length = 0; ui.found = null;
  });
  const rows = async (band: BandView) => {
    const { ChatAboutBand, Row } = await import("@/components/chat/ChatAboutBand");
    return elements(ChatAboutBand({ band })).filter((e) => e.type === Row);
  };
  const press = async (row: El) => {
    (row.props.onOpen as () => void)();
    await settle();
  };

  it("the first row reads ITS reads and opens the page the read names", async () => {
    const [about, offer] = await rows({
      about: { kind: "property", line: "بخصوص العقار: فيلا", href: "/properties/p1", reads: ABOUT_READS },
      second: { row: "offer", label: "عرضي على هذا المشروع", hire: "", href: "/me/offers/r1", reads: OFFER_READS },
    });
    ui.found = "/properties/p1";
    await press(about);
    expect(ui.asked).toEqual([["/me/properties/p1", "/properties/p1"]]);
    expect(ui.pushed).toEqual(["/properties/p1"]);
    expect(ui.said).toEqual([]);
    ui.found = "/me/offers/r1";
    await press(offer);
    expect(ui.asked[1]).toEqual(["/requests/r1"]);
    expect(ui.pushed[1]).toBe("/me/offers/r1");
  });

  it("nothing found: «لم يعد هذا العنصر متاحا» in the toast, an error, for a SnackBar's four seconds, and nothing opened", async () => {
    const [about, offer] = await rows({
      about: { kind: "request", line: "بخصوص المشروع: فيلا", href: "/requests/r1", reads: [] },
      second: { row: "offer", label: "العرض المقبول", hire: "", href: "/me/requests/r1/accepted", reads: OFFER_READS },
    });
    await press(about);
    await press(offer);
    expect(ui.pushed).toEqual([]);
    expect(ui.said).toEqual([
      { message: "لم يعد هذا العنصر متاحا", tone: "error", duration: 4000 },
      { message: "لم يعد هذا العنصر متاحا", tone: "error", duration: 4000 },
    ]);
  });

  it("the milestones row opens its page as a link, with no read", async () => {
    const all = await rows({
      about: { kind: "request", line: "بخصوص المشروع: فيلا", href: "/me/requests/r1", reads: [{ read: "/me/requests/r1", href: "/me/requests/r1" }] },
      second: {
        row: "milestones", title: "المراحل", line: "لا مراحل بعد", waiting: false, href: "/me/chats/c-1/milestones",
        period: { line: "مدة التنفيذ: من 1 ديسمبر إلى 31 ديسمبر", moved: "" },
      },
    });
    // The period row under it opens nothing: no link of its own (the app's `onTap: null`).
    expect(all.map((r) => r.props.href)).toEqual(["/me/requests/r1", "/me/chats/c-1/milestones"]);
    expect(typeof all[0].props.onOpen).toBe("function");
    expect(all[1].props.onOpen).toBeUndefined();
  });

  it("the hire's period under it (0503): its line and why its dates moved, in a row that opens nothing; none without a period", async () => {
    const { ChatAboutBand, Row } = await import("@/components/chat/ChatAboutBand");
    const band = (period: { line: string; moved: string } | null): BandView => ({
      about: { kind: "request", line: "بخصوص المشروع: فيلا", href: "/me/requests/r1", reads: [] },
      second: { row: "milestones", title: "المراحل", line: "الجارية: التبليط", waiting: false, href: "/me/chats/c-1/milestones", period },
    });
    const drawn = (b: BandView) => elements(ChatAboutBand({ band: b }));
    const moved = "نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر";
    const tree = drawn(band({ line: "مدة التنفيذ: من 10 ديسمبر إلى 9 يناير 2027", moved }));
    const row = tree.find((e) => e.props["data-band"] === "period-row")!;
    const inside = elements(row.props.children);
    expect(inside.some((e) => e.props.text === "مدة التنفيذ: من 10 ديسمبر إلى 9 يناير 2027")).toBe(true);
    expect(inside.find((e) => e.props["data-band"] === "period-moved")!.props.children).toBe(moved);
    expect(inside.some((e) => e.type === Row || typeof e.props.href === "string")).toBe(false);
    expect(drawn(band({ line: "مدة التنفيذ: من 1 ديسمبر إلى 31 ديسمبر", moved: "" })).some((e) => e.props["data-band"] === "period-moved")).toBe(false);
    expect(drawn(band(null)).some((e) => e.props["data-band"] === "period-row")).toBe(false);
  });
});
