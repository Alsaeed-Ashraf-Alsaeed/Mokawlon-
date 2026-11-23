// منصة مقاولون — «عروضي» DRAWN (src/components/me/myOffers): the nine chips in the app's order and words, each with its
// count and a link to its own list that keeps the order, the star on «مقبول - جارٍ», the line under the chosen chip, the
// order menu, each chip's own empty line, the list's foot; and each card as the app's _OfferCard draws it — its chip's word
// in its colour, the project's title as the card's one link to «عرضي على هذا المشروع», the offer line, what the customer
// did and whose move it is with the card's edge, «مراسلة العميل» on work won only, «سحب العرض» by the project. Rendered
// with react-dom/server, as the browser first receives them. Every word expected is written out here.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { MyOffer } from "../../../../backend/core/src/application-read.ts";

const ui = vi.hoisted(() => ({ refreshed: 0, pushed: [] as string[] }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => { ui.refreshed++; }, push: (to: string) => { ui.pushed.push(to); } }),
}));

const P = (n: number) => `01a1680${n}-2c3d-7e4f-8a9b-0c1d2e3f4a5b`;
const Q = (n: number) => `01a1681${n}-aaaa-7e4f-8a9b-0c1d2e3f4a5b`;
const ME = "01a1aaaa-c0c0-7000-8000-000000000001";
const PROPOSER = "01a1bbbb-c0c0-7000-8000-000000000002";
const CUSTOMER = "01a1cccc-c0c0-7000-8000-000000000003";

/** core's D19 offer, as myOffers hands it to the page. */
function mine(n: number, over: Partial<MyOffer> = {}): MyOffer {
  return {
    id: Q(n), requestId: P(n),
    contractor: { id: ME, name: "مؤسسة السباكة", slug: "sabaka", imageUrl: "", ratingScore: 4.5, ratingCount: 8, overall: { count: 8, avg: 4.5 }, fair: 4.4 },
    message: "نستطيع البدء", price: 50000, durationDays: 30, validDays: 0, materials: "unspecified", vat: "unspecified", vatRate: 0,
    status: "pending", negotiation: "none", rounds: 0,
    visit: { at: null, status: "none", proposedBy: null, proposedByMe: false },
    filedAt: "2026-11-12T08:00:00.000Z", decidedAt: null, lostToHire: false, proposedStages: [],
    costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0,
    request: { id: P(n), slug: `مشروع-${n}`, details: `ترميم رقم ${n}`, status: "open", cityId: 10 },
    chip: "open", thread: [],
    ...over,
  } as MyOffer;
}
const turn = (ordinal: number, byRole: "customer" | "contractor", kind: "counter" | "accepted" | "declined", price = 0, durationDays = 0) =>
  ({ ordinal, byId: byRole === "customer" ? CUSTOMER : ME, byRole, kind, price, durationDays, note: "", at: `2026-11-18T0${ordinal}:00:00.000Z` });

/** The text a reader sees, tags and React's text separators gone, spaces collapsed. */
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** Each element carrying `attr`, by its value: the element's whole markup up to its own closing tag (no nesting of the same tag). */
function marked(html: string, tag: string, attr: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of html.matchAll(new RegExp(`<${tag}\\b[^>]*\\b${attr}="([^"]*)"[^>]*>[\\s\\S]*?</${tag}>`, "g"))) out.set(m[1], m[0]);
  return out;
}
const hrefOf = (tagHtml: string) => /href="([^"]*)"/.exec(tagHtml)?.[1]?.replace(/&amp;/g, "&") ?? null;

async function board(props: Partial<{ filter: string; sort: string; counts: unknown; items: { key: string; card: unknown }[]; cursor: string | null; more: string | null }> = {}) {
  const { OffersBoard } = await import("@/components/me/myOffers/OffersBoard");
  return renderToStaticMarkup(createElement(OffersBoard, {
    filter: "all", sort: "latest", counts: null, items: [], cursor: null, more: null,
    load: async () => ({ rows: null, next: null, href: null }), ...props,
  } as Parameters<typeof OffersBoard>[0]));
}
async function card(o: MyOffer, city: string | null = "الرياض") {
  const { offerCardFromMine } = await import("@/lib/data/myOffers");
  const { OfferCard } = await import("@/components/me/myOffers/OfferCard");
  const shaped = offerCardFromMine(o, city);
  return { shaped, html: renderToStaticMarkup(createElement(OfferCard, { card: shaped })) };
}

const COUNTS = { all: 14, open: 1, accepted: 1, done: 1, notPicked: 3, notAccepted: 2, withdrawn: 1, cancelled: 1, closed: 4 };
const LABELS = ["الكل", "نشط", "مقبول - جارٍ", "مقبول - مكتمل", "لم يُختر", "مرفوض", "مسحوب", "ملغي", "مغلق"];
const WIRES = ["all", "open", "accepted", "done", "notPicked", "notAccepted", "withdrawn", "cancelled", "closed"];

beforeEach(() => { ui.refreshed = 0; ui.pushed.length = 0; });

describe("the chips", () => {
  it("THE NINE CHIPS in the owner's words and this order, each with its count, each a link to its list; «الكل» chosen", async () => {
    const html = await board({ counts: COUNTS, items: [{ key: "x", card: "c" }] });
    const chips = marked(html, "a", "data-chip");
    expect([...chips.keys()]).toEqual(WIRES);
    expect([...chips.values()].map((c) => text(c))).toEqual(LABELS.map((l, i) => `${l} ${COUNTS[WIRES[i] as keyof typeof COUNTS]} ${COUNTS[WIRES[i] as keyof typeof COUNTS]}`));
    expect([...chips.values()].map(hrefOf)).toEqual(["/me/offers", ...WIRES.slice(1).map((w) => `/me/offers?chip=${w}`)]);
    expect([...chips.entries()].filter(([, c]) => c.includes('aria-current="true"')).map(([w]) => w)).toEqual(["all"]);
    // One star, on «مقبول - جارٍ»: «the most important ones».
    expect([...chips.entries()].filter(([, c]) => c.includes("M11.525 2.295")).map(([w]) => w)).toEqual(["accepted"]);
    // What «الكل» holds, under the chips; the order, «الأحدث».
    expect(text(marked(html, "p", "data-offer-hint").get("") ?? "")).toBe("كل عروضك على المشاريع");
    expect(text(marked(html, "summary", "title").get("ترتيب العروض") ?? "")).toBe("الأحدث");
    // No «ملخص عروضك» box, and no commission (87294e15).
    for (const gone of ["ملخص عروضك", "عمولة", "أعمال مقبولة", "عروض نشطة"]) expect(text(html)).not.toContain(gone);
  });

  it("A CHOSEN CHIP and order: the chip marked, its line said, every chip's link keeping the order", async () => {
    const html = await board({ filter: "closed", sort: "priceLow", counts: COUNTS, items: [{ key: "x", card: "c" }] });
    const chips = marked(html, "a", "data-chip");
    expect([...chips.entries()].filter(([, c]) => c.includes('aria-current="true"')).map(([w]) => w)).toEqual(["closed"]);
    expect([...chips.values()].map(hrefOf)).toEqual(["/me/offers?sort=priceLow", ...WIRES.slice(1).map((w) => `/me/offers?chip=${w}&sort=priceLow`)]);
    expect(text(marked(html, "p", "data-offer-hint").get("") ?? "")).toBe("أُغلق المشروع قبل أن يختار العميل أحدًا، أو لم يعد متاحًا");
    // The order menu: the four, under the same chip, the chosen one ticked.
    const sorts = marked(html, "a", "data-sort");
    expect([...sorts.keys()]).toEqual(["latest", "oldest", "priceHigh", "priceLow"]);
    expect([...sorts.values()].map((s) => text(s))).toEqual(["الأحدث", "الأقدم", "الأعلى سعرًا", "الأقل سعرًا"]);
    expect([...sorts.values()].map(hrefOf)).toEqual(["/me/offers?chip=closed", "/me/offers?chip=closed&sort=oldest", "/me/offers?chip=closed&sort=priceHigh", "/me/offers?chip=closed&sort=priceLow"]);
    expect([...sorts.entries()].filter(([, s]) => s.includes('aria-current="true"')).map(([w]) => w)).toEqual(["priceLow"]);
    expect(text(marked(html, "summary", "title").get("ترتيب العروض") ?? "")).toBe("الأقل سعرًا");
  });

  it("each chip's line under it is the app's", async () => {
    const lines: string[] = [];
    for (const filter of WIRES) lines.push(text(marked(await board({ filter, items: [{ key: "x", card: "c" }] }), "p", "data-offer-hint").get("") ?? ""));
    expect(lines).toEqual([
      "كل عروضك على المشاريع", "أرسلت عرضك ولم يختر العميل أحدًا بعد", "قبل العميل عرضك والعمل جارٍ", "قبل العميل عرضك واكتمل المشروع",
      "اختار العميل عرضًا آخر", "رفض العميل عرضك", "سحبت عرضك", "قُبل عرضك ثم ألغى العميل المشروع",
      "أُغلق المشروع قبل أن يختار العميل أحدًا، أو لم يعد متاحًا",
    ]);
  });

  it("a page with no counts (a later one, reached first) draws the chips without numbers", async () => {
    const chips = marked(await board({ items: [{ key: "x", card: "c" }] }), "a", "data-chip");
    expect([...chips.values()].map((c) => text(c))).toEqual(LABELS);
  });
});

describe("the list's states", () => {
  it("AN EMPTY CHIP names itself, in words that follow «عروض», with the app's line under it; no foot", async () => {
    const said: string[] = [];
    for (const filter of WIRES) {
      const html = await board({ filter, counts: COUNTS });
      // Everything the board says from the empty state on: it is the board's last word.
      const at = html.indexOf(`data-offer-empty="${filter}"`);
      said.push(at < 0 ? "" : text(html.slice(html.indexOf(">", at) + 1)));
      expect(html).not.toContain("data-offer-end");
      expect(html).not.toContain("data-append-end");
    }
    const caption = "تصفح المشاريع المعروضة وقدّم عرض سعر، وستجد كل عروضك هنا.";
    expect(said).toEqual([
      "لم تقدم أي عرض حتى الآن", "لا توجد عروض نشطة", "لا توجد عروض مقبولة قيد التنفيذ", "لا توجد عروض مكتملة بعد",
      "لا توجد عروض لم يخترها العميل", "لا توجد عروض مرفوضة", "لا توجد عروض مسحوبة", "لا توجد عروض ملغاة", "لا توجد عروض مغلقة",
    ].map((l) => `${l} ${caption}`));
  });

  it("the cards in the order given, each by its key, each a row of the list; «عرض المزيد» while there is a next page — a link to its own address — and «لا توجد عروض أخرى» under a first page that is the last", async () => {
    const items = [1, 2, 3].map((n) => ({ key: Q(n), card: createElement("p", { "data-card": n }, `بطاقة ${n}`) }));
    const more = "/me/offers?chip=open&cursor=abc";
    const paged = await board({ filter: "open", items, cursor: "abc", more });
    expect([...paged.matchAll(/data-card="(\d)"/g)].map((m) => m[1])).toEqual(["1", "2", "3"]);
    // Each card in its own row of one list, the rows in the order given.
    const list = /<ul class="relative grid grid-cols-1 gap-5 xl:grid-cols-2">([\s\S]*?)<\/ul>/.exec(paged)?.[1] ?? "";
    expect([...list.matchAll(/<li data-offer-row="" class="min-w-0"[^>]*><div class="rise-in h-full" style="--i:(\d)"><p data-card="(\d)"/g)].map((m) => [m[1], m[2]]))
      .toEqual([["0", "1"], ["1", "2"], ["2", "3"]]);
    // The list's control: «عرض المزيد», a real link to the next page's address, the one link in its row.
    const control = marked(paged, "div", "data-append-end").get("") ?? "";
    expect([...control.matchAll(/<a\b[^>]*>/g)].map((a) => hrefOf(a[0]))).toEqual([more]);
    expect(text(control)).toBe("عرض المزيد");
    expect(paged).not.toContain("data-offer-end");
    expect(text(paged)).not.toContain("لا توجد عروض أخرى");
    const last = await board({ filter: "open", items });
    expect(text(marked(last, "p", "data-offer-end").get("") ?? "")).toBe("لا توجد عروض أخرى");
    expect(last).not.toContain("data-append-end");
    expect(text(last).split("لا توجد عروض أخرى")).toHaveLength(2);
  });
});

describe("a card", () => {
  it("ITS CHIP'S WORD as its pill, in the app's colour: work won the accent, waiting amber, every other grey", async () => {
    const tone: Record<string, string> = {};
    for (const [chip, status] of [["open", "pending"], ["accepted", "approved"], ["done", "approved"], ["notPicked", "rejected"],
      ["notAccepted", "rejected"], ["withdrawn", "withdrawn"], ["cancelled", "approved"], ["closed", "pending"]] as const) {
      const { html } = await card(mine(1, { chip, status }));
      const pill = marked(html, "span", "data-pill").get(chip) ?? "";
      expect(text(pill), chip).toBe({ open: "نشط", accepted: "مقبول - جارٍ", done: "مقبول - مكتمل", notPicked: "لم يُختر", notAccepted: "مرفوض", withdrawn: "مسحوب", cancelled: "ملغي", closed: "مغلق" }[chip]);
      tone[chip] = pill.includes("text-accent") ? "accent" : pill.includes("text-[#B07A05]") ? "amber" : pill.includes("text-ink-muted") ? "grey" : "?";
    }
    expect(tone).toEqual({ open: "amber", accepted: "accent", done: "accent", notPicked: "grey", notAccepted: "grey", withdrawn: "grey", cancelled: "grey", closed: "grey" });
  });

  it("THE WHOLE CARD OPENS «عرضي على هذا المشروع» by the project's id: one link, the project's title, its city; the offer line under it", async () => {
    const { html } = await card(mine(1, { materials: "included" }));
    const links = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => hrefOf(m[0]));
    expect(links).toEqual([`/me/offers/${P(1)}`]);
    expect(text(marked(html, "a", "href").get(`/me/offers/${P(1)}`) ?? "")).toBe("ترميم رقم 1");
    expect(text(html)).toContain("ترميم رقم 1 الرياض");
    // ff3b3cf67: the days counted, and no materials chip (the sheet no longer asks who supplies them).
    expect(text(html)).toContain("50,000 ريال مدة التنفيذ 30 يومًا");
    expect(text(html)).not.toContain("شامل المواد");
    // A project D19 no longer lists still opens by the quote's own project id, titled by the offer's day.
    const gone = await card(mine(2, { request: null, chip: "closed" }), null);
    expect([...gone.html.matchAll(/<a\b[^>]*>/g)].map((m) => hrefOf(m[0]))).toEqual([`/me/offers/${P(2)}`]);
    expect(text(gone.html)).toContain("مشروع بتاريخ 2026-11-12");
    expect(gone.shaped.location).toBe("");
  });

  it("the offer line: «السعر بعد المعاينة» for no price, never «0 ريال»; the cost lines and the milestones with their notes", async () => {
    const free = await card(mine(1, { price: 0, durationDays: 0 }));
    expect(text(free.html)).toContain("السعر بعد المعاينة");
    expect(text(free.html)).not.toContain("0 ريال");
    const split = await card(mine(2, {
      costLabour: 30000, costMaterials: 21000, costEquipment: 0, costOther: 0,
      proposedStages: [{ stageKey: "a", title: "الهدم", amount: 20000, durationDays: 5, note: "إزالة البلاط", endsOn: null }, { stageKey: "b", title: "التبليط", amount: 28000, durationDays: 0, note: "", endsOn: null }],
    }));
    const said = text(split.html);
    expect(said).toContain("تفصيل السعر المصنعية 30,000 ريال المواد 21,000 ريال مجموع البنود 51,000 ريال ويختلف عن المبلغ المعلن");
    expect(said).not.toContain("المعدات");
    expect(said).not.toContain("سعر بالبنود");
    expect(said).toContain("عرض على مرحلتين الهدم 20,000 ريال 5 أيام إزالة البلاط التبليط 28,000 ريال مجموع المراحل 48,000 ريال ويختلف عن المبلغ المعلن");
  });

  it("THE NEW TERMS (ff3b3cf67): the period with its days, the own lines titled with the price as sent, «سعر بالبنود», each milestone «حتى D», the warranty last", async () => {
    const today = Number((await import("@/lib/models/quoteTerms")).riyadhToday().slice(0, 4));
    const dated = await card(mine(3, {
      price: 45000, filedPrice: 50000, durationDays: 31, startsOn: `${today}-12-01`, endsOn: `${today}-12-31`, priceMode: "parts",
      priceLines: [{ label: "المصنعية", amount: 30000 }, { label: "النقل", amount: 20000 }],
      costLabour: 0, costMaterials: 0, costEquipment: 0, costOther: 0, warranty: "سنتان على العزل",
      proposedStages: [{ stageKey: "a", title: "الهدم", amount: 15000, durationDays: 0, note: "", endsOn: `${today}-12-10` },
        { stageKey: "b", title: "التبليط", amount: 30000, durationDays: 0, note: "", endsOn: `${today + 1}-01-05` }],
    }));
    const said = text(dated.html);
    expect(said).toContain("45,000 ريال من 1 ديسمبر إلى 31 ديسمبر · 31 يومًا");
    // The lines explain the price as sent (50,000) and add up to it: no note that they differ.
    expect(said).toContain("تفصيل السعر كما أُرسل: 50,000 ريال سعر بالبنود المصنعية 30,000 ريال النقل 20,000 ريال عرض على مرحلتين");
    expect(said).not.toContain("مجموع البنود");
    expect(said).toContain(`الهدم 15,000 ريال حتى 10 ديسمبر التبليط 30,000 ريال حتى 5 يناير ${today + 1} الضمان: سنتان على العزل`);
    expect(said.endsWith("الضمان: سنتان على العزل") || said.indexOf("الضمان: سنتان على العزل") > said.indexOf("حتى 5 يناير")).toBe(true);
  });

  it("WHAT THE CUSTOMER DID: the new price with «بانتظار ردك», the card's edge amber; the contractor's own price plain, on a plain edge", async () => {
    const owed = await card(mine(1, { negotiation: "countered", thread: [turn(1, "customer", "counter", 45000, 20)] }));
    const line = marked(owed.html, "li", "data-update").get(`${Q(1)}:negotiation`) ?? "";
    expect(text(line)).toBe("العميل اقترح سعرًا جديدًا 45,000 ريال بدل 50,000 ريال · مدة التنفيذ 20 يومًا بانتظار ردك");
    expect(line).toContain('data-tone="owed"');
    expect(owed.html).toContain('data-edge="owed"');
    const mineOwn = await card(mine(2, { price: 48000, thread: [turn(1, "customer", "counter", 45000), turn(2, "contractor", "counter", 48000)] }));
    expect(text(marked(mineOwn.html, "li", "data-update").get(`${Q(2)}:negotiation`) ?? "")).toBe("اقترحت سعرًا جديدًا 48,000 ريال بانتظار رد العميل");
    expect(mineOwn.html).toContain('data-edge="plain"');
  });

  it("THE VISIT on the card, named on Riyadh's clock; the customer's request is owed, first, over work won's edge", async () => {
    const { html } = await card(mine(1, {
      status: "approved", chip: "accepted", thread: [],
      visit: { at: "2026-12-06T13:00:00.000Z", status: "proposed", proposedBy: PROPOSER, proposedByMe: false },
    }));
    expect(text(marked(html, "li", "data-update").get(`${Q(1)}:visit`) ?? "")).toBe("العميل طلب معاينة للموقع الأحد 6 ديسمبر، 4:00 م بانتظار ردك");
    expect(html).toContain('data-edge="owed"');
    const quiet = await card(mine(2, { status: "approved", chip: "accepted" }));
    expect([quiet.html.includes('data-edge="won"'), quiet.html.includes("data-update")]).toEqual([true, false]);
  });

  it("«مراسلة العميل» on «مقبول - جارٍ» and «مقبول - مكتمل» only; «سحب العرض» while undecided only — each by the project's id", async () => {
    const drawn: Record<string, [boolean, boolean]> = {};
    for (const [chip, status] of [["accepted", "approved"], ["done", "approved"], ["cancelled", "approved"], ["closed", "approved"],
      ["open", "pending"], ["closed", "pending"], ["notPicked", "rejected"], ["withdrawn", "withdrawn"]] as const) {
      const { html } = await card(mine(1, { chip, status }));
      drawn[`${chip}/${status}`] = [text(html).includes("مراسلة العميل"), text(html).includes("سحب العرض")];
    }
    expect(drawn).toEqual({
      "accepted/approved": [true, false], "done/approved": [true, false], "cancelled/approved": [false, false], "closed/approved": [false, false],
      "open/pending": [false, true], "closed/pending": [false, true], "notPicked/rejected": [false, false], "withdrawn/withdrawn": [false, false],
    });
  });

  it("hands the page no account id core's row carries: not the contractor's, the visit's proposer's, nor a round's author's", async () => {
    const o = mine(1, {
      thread: [turn(1, "customer", "counter", 45000)],
      visit: { at: "2026-12-06T13:00:00.000Z", status: "proposed", proposedBy: PROPOSER, proposedByMe: false },
    });
    // CONTROL: core's row carries all three.
    for (const id of [ME, PROPOSER, CUSTOMER]) expect(JSON.stringify(o)).toContain(id);
    const { shaped, html } = await card(o);
    for (const id of [ME, PROPOSER, CUSTOMER]) {
      expect(JSON.stringify(shaped), id).not.toContain(id);
      expect(html, id).not.toContain(id);
    }
  });
});

describe("reading again on the way back (D's ReadsAgainWhenShown, which /me/offers mounts)", () => {
  it("a tab shown again asks again; a hidden one does not; the stop stops", async () => {
    const { watchShown } = await import("@/components/nav/ReadsAgainWhenShown");
    const listeners: Array<(e: Event) => void> = [];
    const tab = {
      visibilityState: "hidden" as DocumentVisibilityState,
      addEventListener: (_: string, f: (e: Event) => void) => { listeners.push(f); },
      removeEventListener: (_: string, f: (e: Event) => void) => { listeners.splice(listeners.indexOf(f), 1); },
    };
    let reads = 0;
    const stop = watchShown(() => { reads++; }, tab, tab, { quietMs: 0 });
    listeners.forEach((f) => f({ persisted: false } as unknown as Event));
    expect(reads).toBe(0);
    tab.visibilityState = "visible";
    listeners[0]({} as Event);
    expect(reads).toBe(1);
    stop();
    expect(listeners).toEqual([]);
  });

  it("a page met the first time is fresh; the same page restored by the back button is read again; a fresh visit is not", async () => {
    const { restoredFromCache } = await import("@/components/nav/ReadsAgainWhenShown");
    const seen = new Map<string, string>();
    expect([
      restoredFromCache("/me/offers", "a", seen), restoredFromCache("/me/offers", "a", seen),
      restoredFromCache("/me/offers", "b", seen), restoredFromCache("/me/offers", undefined, seen),
    ]).toEqual([false, true, false, false]);
    const page = readFileSync(join(__dirname, "..", "..", "app", "me", "offers", "page.tsx"), "utf8");
    expect(page).toContain("<ReadsAgainWhenShown />");
  });
});

