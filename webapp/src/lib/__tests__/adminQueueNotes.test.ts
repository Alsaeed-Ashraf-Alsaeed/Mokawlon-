// منصة مقاولون — the refusal's reason and the verdict's question in three queues, as the app's pages ask them (the parity
// sweep of 9 Nov): a market listing's reasons fill a field the moderator may write in, up to 300
// (listing_queue_api_page.dart); an advert's and a verification's reason is sent with a refusal only, never with an
// approval (ad_queue_api_page.dart, verification_queue_api_page.dart); a verdict of «موثق» is asked first, in the app's
// words, and said once it lands. Each half runs as a function, its state held by stand-ins for React's hooks, so a tap
// is the handler the browser calls and the body is what reaches fetch.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, refreshed: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useTransition: () => [false, (run: () => void) => run()],
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { hooks.refreshed++; } }),
}));
// The queue halves hear «shown again» (useQueueReadsAgain); a half drawn as a function has no renderer for its effects, and the
// hook is pinned by moderationQueuesReadAgain.test.ts and readsAgainWhenShown.test.ts.
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ useReadsAgainWhenShown: () => {} }));

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}
const text = (el: El) => [el.props.children].flat().filter((c) => typeof c === "string").join("");

/** A stand-in for the API: each request recorded as "METHOD path body", answered 200. */
function api() {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    sent.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  return sent;
}

/** The browser's confirm, answering `yes`, recording what it was asked. */
function confirmer(yes: boolean) {
  const asked: string[] = [];
  vi.stubGlobal("window", { confirm: (q: string) => (asked.push(q), yes) });
  return asked;
}

const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

/** A half mounted: drawn afresh on each read, its buttons tapped by their words, its field written in. */
function mounted(draw: () => unknown) {
  const tree = () => { hooks.i = 0; return draw(); };
  return {
    tree,
    field: () => all(tree(), "textarea")[0],
    write: (value: string) => (all(tree(), "textarea")[0].props.onChange as (e: unknown) => void)({ target: { value } }),
    tap: async (words: string) => {
      const b = all(tree(), "button").find((x) => text(x) === words);
      expect(b, words).toBeDefined();
      (b!.props.onClick as () => void)();
      await settle();
    },
    said: () => all(tree(), "p").filter((p) => p.props.role).map((p) => `${p.props.role as string}: ${text(p)}`),
  };
}

const AD = { id: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a01", title: "إعلان", details: "تفاصيل", photos: [], place: null, publisherName: "سالم", contactPhone: "" };
const LISTING = {
  id: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a02", title: "حديد", description: "حديد تسليح", cover: null, photoCount: 0, typeLabel: "مواد",
  offerLabel: "للبيع", price: "100 ريال", quantity: null, condition: null, city: null, sellerName: "سالم",
};
const ROW = {
  accountId: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a03", submissions: 3, name: "مؤسسة البناء الحديث", phone: "", profileHref: "/contractor/x",
  documentLabel: "السجل التجاري", documentNumber: "1", numberMalformed: false, documentHref: null, scanNote: "", scanMismatch: false,
};

beforeEach(() => { hooks.states.length = 0; hooks.i = 0; hooks.refreshed = 0; });
afterEach(() => { vi.unstubAllGlobals(); });

describe("a market listing's refusal: the reasons fill a field the moderator may write in", () => {
  it("the field is drawn, three lines, up to 300, with the app's hint", async () => {
    const { ListingQueueApi } = await import("@/components/admin/ListingQueueApi");
    const q = mounted(() => ListingQueueApi({ initial: [LISTING] }));
    const f = q.field();
    expect([f.props.rows, f.props.maxLength, f.props.placeholder]).toEqual([3, 300, "يصل هذا النص لصاحب العرض — اشرح ما يجب تعديله"]);
  });

  it("a reason tapped fills it; written over, the moderator's own words are what the seller is sent", async () => {
    const { LISTING_REJECT_REASONS } = await import("@/lib/generated/listingSchema");
    const { ListingQueueApi } = await import("@/components/admin/ListingQueueApi");
    const sent = api();
    const q = mounted(() => ListingQueueApi({ initial: [LISTING] }));
    await q.tap(LISTING_REJECT_REASONS[0]);
    expect(q.field().props.value).toBe(LISTING_REJECT_REASONS[0]);
    // Tapped again, it stays: the app's chip sets the field, it does not clear it.
    await q.tap(LISTING_REJECT_REASONS[0]);
    expect(q.field().props.value).toBe(LISTING_REJECT_REASONS[0]);
    q.write("الصور لا تطابق الوصف، أعد تصوير الحديد");
    await q.tap("رفض");
    expect(sent).toEqual([`POST /api/v1/admin/listings/${LISTING.id}/decision {"status":"rejected","note":"الصور لا تطابق الوصف، أعد تصوير الحديد"}`]);
    expect(q.said()).toEqual(["status: تم رفض العرض وإبلاغ صاحبه"]);
  });

  it("refused with the field empty, the app's sentence and nothing sent", async () => {
    const { ListingQueueApi } = await import("@/components/admin/ListingQueueApi");
    const sent = api();
    const q = mounted(() => ListingQueueApi({ initial: [LISTING] }));
    q.write("   ");
    await q.tap("رفض");
    expect(sent).toEqual([]);
    expect(q.said()).toEqual(["alert: اختر سبب الرفض — يصل صاحب العرض كما هو."]);
  });
});

describe("an advert's reason goes with a refusal only", () => {
  it("the field: three lines, up to 300, the app's hint", async () => {
    const { AdQueueApi } = await import("@/components/admin/AdQueueApi");
    const f = mounted(() => AdQueueApi({ initial: [AD] })).field();
    expect([f.props.rows, f.props.maxLength, f.props.placeholder]).toEqual([3, 300, "يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله"]);
  });

  it("approved with words in the field: no note sent", async () => {
    const { AdQueueApi } = await import("@/components/admin/AdQueueApi");
    const sent = api();
    const q = mounted(() => AdQueueApi({ initial: [AD] }));
    q.write("صورة غير واضحة");
    await q.tap("اعتماد");
    expect(sent).toEqual([`POST /api/v1/admin/ads/${AD.id}/decision {"status":"approved","note":null}`]);
    expect(q.said()).toEqual(["status: تم اعتماد الإعلان"]);
  });

  it("refused: the words sent; refused empty: none, as the app's dialog lets it", async () => {
    const { AdQueueApi } = await import("@/components/admin/AdQueueApi");
    const sent = api();
    const q = mounted(() => AdQueueApi({ initial: [AD, { ...AD, id: `${AD.id.slice(0, -2)}99` }] }));
    q.write(" صورة غير واضحة ");
    await q.tap("رفض");
    expect(sent.at(-1)).toBe(`POST /api/v1/admin/ads/${AD.id}/decision {"status":"rejected","note":"صورة غير واضحة"}`);
    await q.tap("رفض");
    expect(sent.at(-1)).toBe(`POST /api/v1/admin/ads/${AD.id.slice(0, -2)}99/decision {"status":"rejected","note":null}`);
  });
});

describe("a verification: «موثق» asked first and sent with no note; a refusal with its reason", () => {
  it("the field: three lines, up to the app's 300, its hint; the button the app's «توثيق الحساب»", async () => {
    const { VerificationQueueApi } = await import("@/components/admin/VerificationQueueApi");
    const q = mounted(() => VerificationQueueApi({ initial: [ROW], next: null, paged: false }));
    const f = q.field();
    expect([f.props.rows, f.props.maxLength, f.props.placeholder]).toEqual([3, 300, "يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه"]);
    expect(all(q.tree(), "button").map(text)).toEqual(["توثيق الحساب", "رفض"]);
  });

  it("declined, nothing sent and the row stays", async () => {
    const { VerificationQueueApi } = await import("@/components/admin/VerificationQueueApi");
    const sent = api();
    const asked = confirmer(false);
    const q = mounted(() => VerificationQueueApi({ initial: [ROW], next: null, paged: false }));
    await q.tap("توثيق الحساب");
    expect(asked).toEqual(["سيظهر شعار «موثق» على حساب مؤسسة البناء الحديث لكل العملاء. هل راجعت الوثيقة؟"]);
    expect(sent).toEqual([]);
    expect(all(q.tree(), "button").map(text)).toEqual(["توثيق الحساب", "رفض"]);
  });

  it("accepted, P5 with no note whatever the field holds, and the app's toast where the row stood", async () => {
    const { VerificationQueueApi } = await import("@/components/admin/VerificationQueueApi");
    const sent = api();
    const asked = confirmer(true);
    const q = mounted(() => VerificationQueueApi({ initial: [ROW], next: null, paged: false }));
    q.write("الصورة غير واضحة");
    await q.tap("توثيق الحساب");
    expect(asked).toHaveLength(1);
    expect(sent).toEqual([`POST /api/v1/admin/verification/${ROW.accountId}/decision {"status":"verified","submissions":3,"note":null}`]);
    expect(q.said()).toEqual(["status: تم توثيق الحساب وإبلاغ صاحبه"]);
  });

  it("refused: not asked, the reason sent, the app's toast", async () => {
    const { VerificationQueueApi } = await import("@/components/admin/VerificationQueueApi");
    const sent = api();
    const asked = confirmer(true);
    const q = mounted(() => VerificationQueueApi({ initial: [ROW], next: null, paged: false }));
    q.write(" الصورة غير واضحة ");
    await q.tap("رفض");
    expect(asked).toEqual([]);
    expect(sent).toEqual([`POST /api/v1/admin/verification/${ROW.accountId}/decision {"status":"rejected","submissions":3,"note":"الصورة غير واضحة"}`]);
    expect(q.said()).toEqual(["status: تم رفض الطلب وإبلاغ صاحبه"]);
  });
});
