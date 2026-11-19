// منصة مقاولون — opening a conversation on the new backend (W-14c): J2's body and what its answer does
// (`lib/models/chatOpen.ts`), the request (`lib/api/chat.ts`), the «مراسلة» button (`StartChatApi`), and where the
// pages put it — by account from a contractor's page and an offer, by advert from a property's and a listing's page —
// each against the app's API build's own rule and words.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_PROJECT_SUMMARY, OWN_ADVERT, cutText, offerChatWith, openBody, openedTo, projectLabelOf, type ChatWith,
} from "@/lib/models/chatOpen";
import { openChat } from "@/lib/api/chat";
import type { ApiResult } from "@/lib/api/client";

// The button's hooks, stood in: the mark as the test sets it, state as a cell the test reads, the router recorded.
const ui = vi.hoisted(() => ({ marked: false, pushed: [] as string[], state: [] as unknown[] }));
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  let i = 0;
  return {
    ...real,
    useSyncExternalStore: () => ui.marked,
    useState: (initial: unknown) => {
      const at = i++ % 2;
      if (ui.state.length <= at) ui.state[at] = initial;
      return [ui.state[at], (v: unknown) => { ui.state[at] = v; }];
    },
  };
});
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: (to: string) => ui.pushed.push(to), refresh: () => {} }),
}));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink() { return null; } }));

const SRC = join(__dirname, "..", "..");
const APP = join(SRC, "..", "..", "mobile-app", "lib");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const dart = (p: string) => readFileSync(join(APP, p), "utf8").replace(/'\s*\n\s*'/g, "");

const ACCOUNT = "01a1c0c0-0000-7000-8000-000000000001";
const OTHER = "01a1c0c0-0000-7000-8000-000000000002";
const PROPERTY = "01a1d0d0-0000-7000-8000-000000000003";
const LISTING = "01a1e0e0-0000-7000-8000-000000000004";
const REQUEST = "01a1f0f0-0000-7000-8000-000000000005";
const AD = "01a1c1c1-0000-7000-8000-000000000007";
const THREAD = "01a1abab-0000-7000-8000-000000000006";
const ok = (data: unknown): ApiResult<{ id?: unknown; otherId?: unknown }> => ({ ok: true, status: 200, data: data as never });
const no = (status: number, error: { code: string; reason?: string; field?: string }): ApiResult<never> => ({ ok: false, status, error });
const byAccount: ChatWith = { otherUserId: ACCOUNT };
const byProperty: ChatWith = { propertyId: PROPERTY };
const byListing: ChatWith = { listingId: LISTING };
const bySponsoredAd: ChatWith = { sponsoredAdId: AD };

describe("the cut, the project's line and J2's body, as the app sends them", () => {
  it("cutText: at most `max` UTF-16 units, never splitting a letter, as text_cut.dart", () => {
    expect(cutText("abc", 3)).toBe("abc");
    expect(cutText("abcdef", 4)).toBe("abcd");
    // A letter with its marks is one letter: «مَ» is two units, and a cut through it leaves it out whole.
    expect(cutText("مَرحبا", 1)).toBe("");
    expect(cutText("مَرحبا", 3)).toBe("مَر");
    // A family emoji is eleven units and one letter.
    const family = "👨‍👩‍👧‍👦";
    expect(cutText(`ab${family}`, 5)).toBe("ab");
    expect(cutText(`ab${family}`, 13)).toBe(`ab${family}`);
    for (let max = 0; max < 20; max++) expect(cutText(`مَ${family}x`, max).length).toBeLessThanOrEqual(max);
  });

  it("projectLabelOf: one line, at most 80 units and «...» after, as applications_section.dart", () => {
    expect(projectLabelOf("  ترميم\n\nحمامين   في شقة  ")).toBe("ترميم حمامين في شقة");
    const long = "أ".repeat(81);
    expect(projectLabelOf("أ".repeat(80))).toBe("أ".repeat(80));
    expect(projectLabelOf(long)).toBe(`${"أ".repeat(80)}...`);
    const src = dart("ui/widgets/applications_section.dart");
    expect(src).toContain("return raw.length <= 80 ? raw : '${cutText(raw, 80)}...';");
  });

  it("the body: whom; the summary trimmed, cut to J2's 200, and none when empty; the project only beside an account, only an id", () => {
    expect(openBody(byAccount, "")).toEqual({ otherUserId: ACCOUNT });
    expect(openBody({ otherUserId: ACCOUNT, requestId: REQUEST }, "  ترميم  ")).toEqual({ otherUserId: ACCOUNT, requestId: REQUEST, projectSummary: "ترميم" });
    expect(openBody({ otherUserId: ACCOUNT, requestId: "2026-10-31" }, "x")).toEqual({ otherUserId: ACCOUNT, projectSummary: "x" });
    expect(openBody({ otherUserId: ACCOUNT, requestId: "" }, "   ")).toEqual({ otherUserId: ACCOUNT });
    expect(openBody(byProperty, "فيلا للبيع")).toEqual({ propertyId: PROPERTY, projectSummary: "فيلا للبيع" });
    expect(openBody(byListing, "اسمنت")).toEqual({ listingId: LISTING, projectSummary: "اسمنت" });
    // A sponsored ad by its own id, about its title (W-P; the app's ChatParty(sponsoredAdId: …), J2's fourth `oneOf`).
    expect(openBody(bySponsoredAd, " خصم على العزل ")).toEqual({ sponsoredAdId: AD, projectSummary: "خصم على العزل" });
    expect(openBody({ sponsoredAdId: AD, requestId: REQUEST } as never, "")).toEqual({ sponsoredAdId: AD });
    expect(read("../../backend/api/src/chat-routes.ts")).toContain("{ required: ['sponsoredAdId'] }");
    // A requestId smuggled beside an advert is not sent: J2 refuses one there.
    expect(openBody({ propertyId: PROPERTY, requestId: REQUEST } as never, "")).toEqual({ propertyId: PROPERTY });
    expect(openBody(byProperty, "ب".repeat(250)).projectSummary).toHaveLength(MAX_PROJECT_SUMMARY);
    expect(MAX_PROJECT_SUMMARY).toBe(200);
    expect(read("../../backend/api/src/chat-routes.ts")).toContain("projectSummary: { type: ['string', 'null'], maxLength: 200,");
    expect(dart("data/api/chat_store.dart")).toContain("static const int maxProjectSummary = 200;");
  });

  it("an offer's conversation: its contractor's account and the project, on the new backend only", () => {
    expect(offerChatWith(ACCOUNT, REQUEST, "api")).toEqual({ otherUserId: ACCOUNT, requestId: REQUEST });
    expect(offerChatWith(ACCOUNT, REQUEST, "firebase")).toBeNull();
    expect(offerChatWith(undefined, REQUEST, "api")).toBeNull();
    expect(offerChatWith("", REQUEST, "api")).toBeNull();
  });
});

describe("what J2's answer does (ChatApi.open, ChatCubit.openFailure)", () => {
  it("a conversation with somebody the API names: to its room", () => {
    for (const created of [true, false]) {
      for (const to of [byAccount, byProperty, byListing, bySponsoredAd]) {
        expect(openedTo(ok({ id: THREAD, created, otherId: OTHER }), to)).toEqual({ go: `/me/chats/${THREAD}` });
      }
    }
  });

  it("otherId NULL is a conversation a block has closed, whatever `created` says: the block's sentence, and no room", () => {
    for (const created of [true, false]) {
      for (const to of [byAccount, byProperty, byListing]) {
        expect(openedTo(ok({ id: THREAD, created, otherId: null }), to)).toEqual({ say: "لا يمكن التواصل مع هذا الحساب" });
      }
    }
  });

  it("naming no conversation, or nobody the API names — otherId absent, empty, a phone — is no answer: the app's `network`", () => {
    const network = { say: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" };
    for (const data of [{ id: THREAD, created: true }, { id: THREAD, otherId: "" }, { id: THREAD, otherId: "+966590008012" },
      { id: THREAD, otherId: 7 }, { id: "", otherId: OTHER }, { otherId: OTHER }, null]) {
      expect(openedTo(ok(data), byAccount), JSON.stringify(data)).toEqual(network);
    }
  });

  it("refusals in the app's words; `self` on an advert is the visitor's own advert, by account their own account", () => {
    const self = no(409, { code: "conflict", reason: "self" });
    expect(openedTo(self, byAccount)).toEqual({ say: "لا يمكنك التعامل مع حسابك" });
    expect(openedTo(self, byProperty)).toEqual({ say: OWN_ADVERT });
    expect(openedTo(self, byListing)).toEqual({ say: OWN_ADVERT });
    expect(openedTo(self, bySponsoredAd)).toEqual({ say: OWN_ADVERT });
    expect(OWN_ADVERT).toBe("هذا إعلانك، ولا يمكنك مراسلة نفسك");
    // The app's own label for that `self` (kApiMessages' `own_advert`), word for word.
    expect(dart("data/api/api_messages.dart")).toContain(`'own_advert': '${OWN_ADVERT}',`);
    expect(openedTo(no(403, { code: "blocked" }), byProperty)).toEqual({ say: "لا يمكن التواصل مع هذا الحساب" });
    expect(openedTo(no(404, { code: "not_found" }), byListing)).toEqual({ say: "العنصر غير موجود" });
    expect(openedTo(no(404, { code: "not_found", field: "requestId" }), byAccount)).toEqual({ say: "العنصر غير موجود" });
    expect(openedTo(no(429, { code: "rate_limited" }), byProperty)).toEqual({ say: "محاولات كثيرة من هذا الجهاز، برجاء المحاولة لاحقا" });
    expect(openedTo(no(0, { code: "network" }), byAccount)).toEqual({ say: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    // Another conflict is not `self`: its own sentence, on an advert too.
    expect(openedTo(no(409, { code: "conflict", reason: "own_project" }), byProperty)).toEqual({ say: "لا يمكنك تقديم عرض على مشروعك" });
  });
});

describe("the request (J2)", () => {
  let sent: Array<{ url: string; init?: RequestInit }>;
  beforeEach(() => {
    sent = [];
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      sent.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: THREAD, created: true, otherId: OTHER }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("POST /api/v1/chats with openBody's body, signed", async () => {
    const r = await openChat({ otherUserId: ACCOUNT, requestId: REQUEST }, "ترميم");
    expect(r).toEqual({ ok: true, status: 200, data: { id: THREAD, created: true, otherId: OTHER } });
    expect(sent.map((s) => `${s.init?.method} ${s.url}`)).toEqual(["POST /api/v1/chats"]);
    expect(JSON.parse(String(sent[0].init?.body))).toEqual({ otherUserId: ACCOUNT, requestId: REQUEST, projectSummary: "ترميم" });
  });

  it("nothing is sent once the browser no longer holds the sign-in", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const r = await openChat(byProperty, "x");
    expect(sent).toEqual([]);
    expect(r.ok ? "ok" : r.error.code).toBe("unauthenticated");
  });
});

describe("the «مراسلة» button (StartChatApi)", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  beforeEach(() => {
    ui.marked = false; ui.pushed.length = 0; ui.state.length = 0;
    vi.stubGlobal("document", { cookie: "mk_in=1" });
  });
  afterEach(() => vi.unstubAllGlobals());
  const render = async (to: ChatWith, summary = "") => {
    const { StartChatApi } = await import("@/components/chat/StartChatApi");
    return StartChatApi({ to, projectSummary: summary, back: "/properties/villa-1", className: "btn", children: "مراسلة" }) as unknown as El;
  };
  const answer = (body: unknown, status = 200) => vi.stubGlobal("fetch", async () =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

  it("without the sign-in's mark: the same control, as a link to sign in that comes back to the page — nothing asked", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const el = await render(byProperty);
    expect((el.type as { name?: string }).name).toBe("AppLink");
    expect(el.props).toMatchObject({ href: `/login?next=${encodeURIComponent("/properties/villa-1")}`, className: "btn", children: "مراسلة" });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("signed in: a button; pressed, J2 by the advert with its title, then the room", async () => {
    ui.marked = true;
    const asked: unknown[] = [];
    vi.stubGlobal("fetch", async (_u: string, init?: RequestInit) => {
      asked.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ id: THREAD, created: true, otherId: OTHER }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const el = (await render(byProperty, "فيلا للبيع")) as unknown as { props: { children: El[] } };
    const [button] = el.props.children;
    expect(button.type).toBe("button");
    await (button.props.onClick as () => Promise<void>)();
    expect(asked).toEqual([{ propertyId: PROPERTY, projectSummary: "فيلا للبيع" }]);
    expect(ui.pushed).toEqual([`/me/chats/${THREAD}`]);
  });

  it("a conversation a block has closed: the block's sentence, and the visitor stays on the page", async () => {
    ui.marked = true;
    answer({ id: THREAD, created: false, otherId: null });
    const el = (await render(byAccount)) as unknown as { props: { children: El[] } };
    await (el.props.children[0].props.onClick as () => Promise<void>)();
    expect(ui.pushed).toEqual([]);
    expect(ui.state).toEqual([false, "لا يمكن التواصل مع هذا الحساب"]);
  });

  it("the visitor's own advert: said as theirs", async () => {
    ui.marked = true;
    answer({ error: { code: "conflict", reason: "self" } }, 409);
    const el = (await render(byListing)) as unknown as { props: { children: El[] } };
    await (el.props.children[0].props.onClick as () => Promise<void>)();
    expect(ui.pushed).toEqual([]);
    expect(ui.state[1]).toBe(OWN_ADVERT);
  });

  it("pressed while busy, it asks nothing more", async () => {
    ui.marked = true;
    ui.state[0] = true;
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const el = (await render(byAccount)) as unknown as { props: { children: El[] } };
    await (el.props.children[0].props.onClick as () => Promise<void>)();
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("where the pages open one, as the app's API build does", () => {
  it("a contractor's page: by their account, where its actions grant it, on the new backend; Firebase's button there", () => {
    const page = read("app/contractor/[address]/page.tsx");
    expect(page).toContain('{actions.chat && (signIn === "api"');
    expect(page).toContain("<StartChatApi to={{ otherUserId: worker.saveKey }} back={worker.canonicalPath}");
    expect(page).toContain("<StartChatButton");
    // The app's word for it, on both builds, and the page's one door, so its primary button (W-P): «مراسلة داخل المنصة»
    // said «inside the platform» beside a call and a WhatsApp that are gone.
    expect([...page.matchAll(/>\s*(مراسلة[^<]*?)\s*</g)].map((m) => m[1])).toEqual(["مراسلة", "مراسلة"]);
    expect(page).not.toContain("مراسلة داخل المنصة");
    expect([...page.matchAll(/<StartChat(?:Api|Button)[\s\S]*?className="([^"]*)"/g)].map((m) => m[1])).toEqual(["btn btn-primary w-full", "btn btn-primary w-full"]);
    expect(read("lib/models/contractorDetail.ts")).toContain('chat: signIn === "api" ? v.saveKey !== null : writable,');
    // The app's profile opens by account and sends no summary (each_worker_page.dart's _message).
    const app = dart("ui/pages/each_worker_page.dart");
    expect(app).toContain("accountId: eachWorker!.apiId,");
  });

  it("a property's page: by the advert, about its title, primary when there is no number to dial", () => {
    const page = read("app/properties/[id]/page.tsx");
    expect(page).toContain("{widgets.chat && p.saveKey && (");
    expect(page).toContain("to={{ propertyId: p.saveKey }}");
    expect(page).toContain("projectSummary={p.title}");
    expect(page).toContain('className={contact ? "btn btn-quiet w-full" : "btn btn-primary w-full"}');
    const app = dart("ui/pages/property_page.dart");
    expect(app).toContain("projectSummary: property.title,");
    expect(app).toContain("'مراسلة',");
  });

  it("a sponsored ad's page: by the advert, about its title, on the new backend's page only, the app's word (W-P)", () => {
    const page = read("app/ads/[id]/page.tsx");
    expect(page).toContain('{signInFrom(process.env) === "api" && ad.advertKey && (');
    expect(page).toContain("<HiddenFromOwner owned={{ adId: ad.advertKey }}>");
    expect(page).toContain("to={{ sponsoredAdId: ad.advertKey }}");
    expect(page).toContain("projectSummary={ad.title}");
    expect(page).toContain("back={ad.canonicalPath}");
    expect([...page.matchAll(/>\s*(مراسلة[^<]*?)\s*</g)].map((m) => m[1])).toEqual(["مراسلة"]);
    // The app's: by the advert while it is live, about its title, «مراسلة» its one door (sponsored_ad_page.dart).
    const app = dart("ui/pages/sponsored_ad_page.dart");
    for (const s of ["sponsoredAdId: ad.isLive ? ad.id : '',", "projectSummary: ad.title,", "'مراسلة',"]) expect(app, s).toContain(s);
  });

  it("a listing's page: by the advert, about its title, on the new backend's page only", () => {
    const page = read("app/marketplace/[slug]/page.tsx");
    expect(page).toContain('{signInFrom(process.env) === "api" && l.advertKey && (');
    expect(page).toContain("to={{ listingId: l.advertKey }}");
    expect(page).toContain("projectSummary={l.title}");
    expect(dart("ui/pages/listing_page.dart")).toContain("projectSummary: listing.title,");
  });

  it("an offer: «مراسلة» on every card the chat can address, «مراسلة المقاول» over the hired one, about the project; a hire goes on to it", () => {
    const list = read("components/me/OffersList.tsx");
    expect(list).toContain("offerChatWith(o.contractorId, serviceDate, builtSignIn)");
    // Design C (01541695): «مراسلة» is a door of each card, the hired one's too, wherever the chat can address the
    // contractor; on «العرض المقبول» it is the band's «مراسلة المقاول», so the card's row has none.
    expect(list).toContain("      chat={messageInBand ? null : chatWith(o)}\n");
    expect(list).toContain("        {chat && (\n          <StartChatApi to={chat} projectSummary={projectSummary} back={back} className={DOOR}>\n            <Icon name=\"chat\" />\n            <span>{OFFER_DOOR.message}</span>");
    expect(list).toContain("            message={chat && (\n              <StartChatApi to={chat} projectSummary={projectSummary}");
    expect(list).toContain("{OFFERS_PAGE.acceptedMessage}");
    // The customer's card no longer says «فتح المحادثة» (the contractor's own card on «عرضي» still does).
    expect(list).not.toContain("فتح المحادثة\"");
    expect(list).toContain("const out = openedTo(await openChat(chat, projectSummary), chat);");
    expect(list).toContain('setError("تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات");');
    // Both pages that draw an offer (01541695, 22b6aef7) hand the list the project's line.
    for (const page of ["app/me/requests/[date]/offers/page.tsx", "app/me/requests/[date]/accepted/page.tsx"]) {
      expect(read(page), page).toContain("projectSummary={projectLabelOf(request.serviceDetails)}");
    }
    const app = dart("ui/widgets/applications_section.dart");
    for (const s of ["if (_opensChat(application) && !messageInBand)\n        OfferFooterCell(\n          key: ValueKey<String>('offerMessage-$key'),",
      "          label: 'مراسلة',", "onMessage: _opensChat(hired) ? () => _message(hired) : null,",
      "'تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات'", "projectSummary: _projectLabel,",
      "requestId: widget.askedService.apiId,"]) {
      expect(app, s).toContain(s);
    }
    expect(dart("ui/widgets/quotes/accepted_offer_band.dart")).toContain("const String kAcceptedOfferMessage = 'مراسلة المقاول';");
  });
});
