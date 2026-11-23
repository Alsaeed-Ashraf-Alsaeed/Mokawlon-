// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «تعديل عرضك» on a quote the server has closed since the page was drawn (the second review of push #6, L1): the press reads the quote
// again (D12), and a quote that now reads refused, withdrawn, passed over for another or hired is not opened in the sheet — the sheet
// that opened to read it closes, the app's refusal for that state is said in a toast (apiMessage: quote_refused, quote_withdrawn,
// not_picked, already_approved) and the page is read again, so the bar loses its door and the lock line stands where it was (the
// app's page does the same after a read: `apply` is null while `myQuoteLockLine` says one, and its sheet, opened from a copy that
// is not read again at the press, says the same refusal when it sends). An open quote still opens the sheet. The component runs as a
// function with React's hooks stood in (as offerSheetDraftAccount.test.ts does).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
const said = vi.hoisted(() => ({ alerts: [] as string[], refreshed: 0 }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: () => { said.refreshed++; } }) }));
vi.mock("@/components/properties/sayToast", () => ({ sayAlert: (m: string) => { said.alerts.push(m); return 1; }, sayDone: () => 1 }));
const engine = vi.hoisted(() => ({ opened: null as unknown, open: vi.fn(), file: vi.fn() }));
vi.mock("@/components/offers/quoteChoice", () => ({ loadQuoteEngine: async () => engine }));
vi.mock("@/components/me/nafath/requireNafath", () => ({ requireNafath: async () => true }));

import { applicationFromJson } from "@/lib/models/application";
import { SIGN_IN_CONFLICTS } from "@/lib/api/messages";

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
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

const P = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const filed = (status: string, lostToHire = false) => ({
  ...applicationFromJson({ message: "نستطيع البدء خلال أسبوع", status, price: 15000, durationDays: 10, validDays: 14, materials: "included", vat: "excluded", vatRate: 15 }),
  apiId: "01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a5b",
  lostToHire,
});

beforeEach(() => {
  hooks.states = [];
  said.alerts = [];
  said.refreshed = 0;
  engine.open.mockReset().mockImplementation(async () => engine.opened);
  engine.file.mockReset();
  vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 } });
});
afterEach(() => { vi.unstubAllGlobals(); });

/** «تعديل عرضك» pressed over the quote the read brings back; the sheet as drawn after it. */
async function press(existing: unknown) {
  engine.opened = { me: "", existing };
  const { EditMyOffer } = await import("@/components/quote/EditMyOffer");
  const draw = () => { hooks.i = 0; return EditMyOffer({ requestId: P, filed: true } as never); };
  const button = all(draw(), (e) => e.type !== "a" && typeof e.props.onClick === "function" && text(e.props.children).includes("تعديل عرضك"))[0];
  expect(button, "the bar's button").toBeDefined();
  (button.props.onClick as () => void)();
  await settle();
  const sheet = all(draw(), (e) => typeof e.type === "function" && (e.type as { name?: string }).name === "QuoteSheet")[0];
  return sheet.props as { open: boolean; initial: unknown; mine: unknown };
}

describe("«تعديل عرضك» reads the quote again at the press and opens the sheet only on a quote that stands", () => {
  it("CONTROL: a quote that waits (open) opens the sheet on it, says nothing and does not read the page again", async () => {
    const sheet = await press(filed("pending"));
    expect(engine.open).toHaveBeenCalledTimes(1);
    expect(sheet.open).toBe(true);
    expect(sheet.initial).not.toBeNull();
    expect(sheet.mine).not.toBeNull();
    expect(said.alerts).toEqual([]);
    expect(said.refreshed).toBe(0);
  });

  const CLOSED: [string, ReturnType<typeof filed>, string][] = [
    ["refused by the customer", filed("rejected"), "quote_refused"],
    ["withdrawn by its contractor", filed("withdrawn"), "quote_withdrawn"],
    ["passed over for another hire (not picked)", filed("rejected", true), "not_picked"],
    ["hired (the customer accepted it)", filed("approved"), "already_approved"],
  ];
  for (const [name, quote, reason] of CLOSED) {
    it(`${name}: the sheet is not opened on it, the app's sentence is said (${reason}), and the page is read again`, async () => {
      const sheet = await press(quote);
      expect(sheet.open, "the sheet that opened to read it is closed again").toBe(false);
      expect(sheet.initial, "no form is built on the closed quote").toBeNull();
      expect(sheet.mine).toBeNull();
      expect(said.alerts).toEqual([SIGN_IN_CONFLICTS[reason]]);
      expect(said.refreshed).toBe(1);
    });
  }

  it("the four sentences are the app's own refusals for those states, each its own", () => {
    const lines = ["quote_refused", "quote_withdrawn", "not_picked", "already_approved"].map((r) => SIGN_IN_CONFLICTS[r]);
    expect(new Set(lines).size).toBe(4);
    expect(lines).toEqual([
      "رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع",
      "سحبت عرضك على هذا المشروع، ولا يمكنك التقديم عليه مرة أخرى",
      "اختار العميل عرضًا آخر، ولا يمكن تعديل هذا العرض",
      "قبل العميل عرضك، ولا يُعدَّل العرض بعد قبوله",
    ]);
  });
});
