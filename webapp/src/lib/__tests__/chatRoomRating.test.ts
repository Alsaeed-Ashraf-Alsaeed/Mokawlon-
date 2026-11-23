// منصة مقاولون — THE RATING IN THE CHAT (R3), the site half of the app's 55877fb5: once a project's hire has ended, closed in the
// chat or cancelled, a card at the foot of the conversation asks each side to rate the other, for as long as the hire's page says
// this person may (GET /chats/:id/milestones canReview). Here:
//  - the app's words, read from its Dart;
//  - the gate (RoomRating's `thread`): nothing offered, and nothing read, while the hire is under way, about an account that is
//    gone, or once a rating was taken here; a read that fails changes nothing; of two reads the later; a read older than a rating
//    taken here does not bring the card back;
//  - the flow: the contractor's box (F4 over the wire, stubbed fetch): taken → «شكرًا على تقييمك» for good; already → its words and
//    the page read again; refused by name once the box closes, the card left; worth another try → in the box; the customer's box
//    (ReviewFormLive, handed THIS project) tells the room: filed → the thanks for good, nothing read; refused by name → said, «already»
//    with the page read again; a box closed with nothing sent reads nothing (the app's `_rate` and RatingBoxOutcome);
//  - the room (ChatRoomApi run as a function, its hooks held by stand-ins and its effects run after each draw, as React commits):
//    the card at the foot, in place of the invitation in an empty room, never to a gone account; the server page's read only once
//    the hire ended; a return inside the site reads J3 once and a fresh visit none (`ReadsAgainOnReturn`); a card's step shows its
//    ✓ for STEP_DONE_MS before its buttons give way.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  refs: [] as Array<{ current: unknown }>,
  effects: [] as Array<{ deps: readonly unknown[] | undefined; cleanup: unknown } | undefined>,
  queued: [] as Array<() => void>,
  i: 0, r: 0, e: 0,
}));
const api = vi.hoisted(() => ({
  calls: [] as string[],
  /** J3 reads out, answered by the test. */
  reads: [] as Array<(answer: unknown) => void>,
  /** GET /chats/:id/milestones reads out, answered by the test. */
  pages: [] as Array<(answer: unknown) => void>,
  /** POST /project-asks/:id/answer, answered by the test. */
  answers: [] as Array<(answer: unknown) => void>,
}));
const tab = vi.hoisted(() => ({ visibility: "visible", listeners: [] as Array<() => void> }));
const nav = vi.hoisted(() => ({ path: "/me/chats/x", bfcacheId: "b-0" as string | undefined }));
const server = vi.hoisted(() => ({ threads: [] as Record<string, unknown>[], hires: [] as Record<string, unknown>[], asked: [] as string[] }));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.r++;
    if (!(k in hooks.refs)) hooks.refs[k] = { current: initial };
    return hooks.refs[k];
  },
  useMemo: (f: () => unknown) => f(),
  // Run after the draw, as React commits; again only when a dependency changed, its cleanup first.
  useEffect: (effect: () => unknown, deps?: readonly unknown[]) => {
    const k = hooks.e++;
    const held = hooks.effects[k];
    if (held && deps && held.deps && deps.length === held.deps.length && deps.every((d, n) => Object.is(d, held.deps![n]))) return;
    hooks.queued.push(() => {
      if (typeof held?.cleanup === "function") (held.cleanup as () => void)();
      hooks.effects[k] = { deps, cleanup: effect() };
    });
  },
}));
vi.mock("next/image", () => ({ default: function Image() { return null; } }));
vi.mock("@/components/ReportOrBlock", () => ({ ReportOrBlock: function ReportOrBlock() { return null; } }));
vi.mock("@/lib/api/auth", () => ({ refresh: async () => ({ ok: false }) }));
vi.mock("@/lib/api/chat", () => ({
  chatPhotoPath: (t: string, m: string) => `/api/v1/chats/${t}/messages/${m}/photo`,
  markChatRead: async () => ({ ok: true }),
  olderChatMessages: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
  openChatStream: (_t: string, _last: string, signal: AbortSignal) =>
    new Promise((resolve) => signal.addEventListener("abort", () => resolve({ ok: false, status: 0, error: { code: "network" } }), { once: true })),
  readChat: () => { api.calls.push("J3"); return new Promise((resolve) => api.reads.push(resolve)); },
  sendChatMessage: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  sendChatPhoto: async () => ({ ok: false, status: 0, error: { code: "network" } }),
}));
vi.mock("@/lib/api/milestones", () => ({
  readMilestones: () => { api.calls.push("page"); return new Promise((resolve) => api.pages.push(resolve)); },
  answerProjectAsk: (id: string, a: { accept: boolean }) => {
    api.calls.push(`answer ${id} ${a.accept}`);
    return new Promise((resolve) => api.answers.push(resolve));
  },
  withdrawProjectAsk: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  proposeMilestone: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  askProjectClose: async () => ({ ok: false, status: 0, error: { code: "network" } }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ bfcacheId: nav.bfcacheId, refresh() {} }),
  usePathname: () => nav.path,
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));
// The server page's reads: a transaction answering core's J3 and the hire's page from the stand-in rows.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => ({
    value: await read({
      query: async (text: string, values?: unknown[]) => {
        if (text.includes("FROM chat_threads_open t WHERE t.id = $1")) return { rows: server.threads.filter((t) => t.id === values?.[0]) };
        if (text.includes("JOIN engagements e ON e.request_id = t.advert_id")) { server.asked.push("hire by its chat"); return { rows: server.hires.length ? [{ id: "e-1" }] : [] }; }
        if (text.includes("CROSS JOIN LATERAL")) { server.asked.push("hire's row"); return { rows: server.hires }; }
        return { rows: [] };
      },
    }),
  }),
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/chat", () => ({ myThreads: async () => [], myThread: async () => null }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { throw new Error("no Firebase on the API build"); } }));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
  Empty: function Empty() { return null; },
}));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("@/components/chat/ChatRoom", () => ({ ChatRoom: function ChatRoom() { return null; } }));

import { ChatRoomApi, sideOf } from "@/components/chat/ChatRoomApi";
import { sendCustomerRating } from "@/components/chat/RateInChat";
import type { RoomMessage } from "@/components/chat/chatRoomEngine";
import { RATE_CUSTOMER_ALREADY, RATE_CUSTOMER_TITLE } from "@/components/RateCustomerCard";
import { ALREADY_REVIEWED } from "@/components/reviewForm/apiReviewFormEngine";
import { apiMessage } from "@/lib/api/messages";
import {
  PROJECT_CANCELLED, RATE_SEND_FAILED, RATE_THANKS, RATE_TITLE, RoomRating, STEP_DONE_MS, mayBeTriedAgain, rateOnOf, rateStart, roomAboutOf,
  type RateDoors, type RateSent, type RateView, type RoomAbout,
} from "@/lib/models/chatAbout";
import { milestonesPage, type MessageAsk, type MilestonesPage } from "@/lib/models/projectMilestones";
import { personAvatar } from "@/lib/models/chatCard";
import { toasts } from "@/components/ui/toastStore";

const REPO = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(REPO, "mobile-app/lib", p), "utf8");
const ROOM = dart("ui/pages/chat_room_page.dart");
const CARDS = dart("ui/widgets/milestones/milestone_chat_cards.dart");
const REVIEWS = dart("ui/widgets/reviews/review_widgets.dart");

const T = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
const settle = async () => { for (let n = 0; n < 40; n++) await Promise.resolve(); };

/** J3's thread about a project, its hire as given; the visitor the customer unless `mine` is false. */
const wire = (hire: string | null, o: { gone?: boolean; mine?: boolean } = {}) => ({
  id: T, otherGone: o.gone ?? false, advertKind: "request", advertId: "req-1", projectSummary: "ترميم فيلا",
  about: {
    kind: "request", status: hire === "done" ? "completed" : "inProgress", title: "ترميم فيلا", mine: o.mine ?? true,
    quote: "approved", hire, agreedPrice: 120000, milestones: hire === null ? null : { current: null, allDone: false, waitsForMe: false },
  },
  closedAs: null, closedAt: null,
});
const aboutOf = (hire: string | null, o: { gone?: boolean; mine?: boolean } = {}): RoomAbout => roomAboutOf(wire(hire, o))!;
/** The hire's page as GET /chats/:id/milestones answers it. */
const page = (o: Partial<{ canReview: boolean; otherGone: boolean; role: string; hire: string }> = {}): MilestonesPage =>
  milestonesPage({ requestId: "req-1", role: o.role ?? "customer", hire: o.hire ?? "done", otherGone: o.otherGone ?? false,
    canReview: o.canReview ?? true, milestones: [] })!;
const ok = <T,>(data: T) => ({ ok: true as const, status: 200, data });

// ---------------------------------------------------------------------------------------------------------------------------------

describe("the app's words, word for word", () => {
  it("the card, the thanks, «already» in each side's words, a send that broke, the contractor's box", () => {
    expect(CARDS).toContain(`Text('${RATE_TITLE}',`);
    expect(ROOM).toContain(`const SnackBar(content: Text('${RATE_THANKS}'))`);
    // The customer's «already» is the contractor page's own (F1's already_reviewed); the contractor's is kRateCustomerAlready.
    expect(ROOM).toContain(`customer ? '${ALREADY_REVIEWED}' : kRateCustomerAlready`);
    expect(REVIEWS).toContain(`const String kRateCustomerAlready = '${RATE_CUSTOMER_ALREADY}';`);
    expect(REVIEWS).toContain(`const String kRateSendFailed = '${RATE_SEND_FAILED}';`);
    expect(REVIEWS).toContain(`const String kRateCustomerTitle = '${RATE_CUSTOMER_TITLE}';`);
  });

  it("the rules the site follows are the room's: the gate, the card's draw, an empty room, a send worth another try", () => {
    expect(ROOM).toContain("if (!_hireEnded || _otherGone || _ratedHere) {");
    expect(ROOM).toContain("final ProjectMilestones? offered = page.canReview && !page.otherGone && !_ratedHere ? page : null;");
    expect(ROOM).toContain("final int foot = _rateOn != null && !_otherGone ? 1 : 0;");
    expect(ROOM).toContain("if (state.messages.isEmpty && _rateOn == null) {");
    expect(ROOM).toContain("return project is ChatAboutRequest && (project.hire == 'done' || project.hire == 'cancelled');");
    // What a box's send came to, said once it is closed: «already» reads the page again; a refusal is said; nothing taken, nothing.
    expect(ROOM).toContain("await outcome.settled;");
    expect(ROOM).toMatch(/if \(outcome\.already\) \{[^}]*await _readRating\(\);\s*return;\s*\}/);
    expect(ROOM).toContain("if (!outcome.taken) return;");
    // The card waits while the box is up or its send is out: `_rating` is set as the box opens and let go only once the last send
    // is answered, however the box closed (RatingBoxOutcome's `settled`); nothing opens meanwhile.
    expect(ROOM).toContain("if (page == null || _rating) return;");
    expect(ROOM).toMatch(/await outcome\.settled;\s*if \(!mounted\) return;\s*setState\(\(\) => _rating = false\);/);
    expect(ROOM).toContain("ChatRateCard(otherName: _otherName, busy: _rating,");
    expect(REVIEWS).toContain("/// Done once the last send is answered: the box can be gone before it is.");
    // The customer's composer is opened on the chat's own project, so it asks nothing and offers no other job.
    expect(ROOM).toContain("final AskedService project = AskedService.fromJson(<String, dynamic>{'apiId': page.requestId});");
    expect(dart("data/api/api_client.dart")).toContain(
      "error is! ApiException || error.isNetwork || error.status >= 500 || error.code == 'rate_limited';");
    for (const [r, again] of [
      [{ status: 0, error: { code: "network" } }, true], [{ status: 503, error: { code: "internal" } }, true],
      [{ status: 429, error: { code: "rate_limited" } }, true], [{ status: 403, error: { code: "forbidden" } }, false],
      [{ status: 409, error: { code: "conflict" } }, false], [{ status: 422, error: { code: "invalid" } }, false],
    ] as const) expect(mayBeTriedAgain(r), JSON.stringify(r)).toBe(again);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------

/** RoomRating over stand-in doors whose answers the test gives, one by one. */
function rating(initial: { on?: RateView["on"]; about?: RoomAbout | null; gone?: boolean } = {}) {
  const calls: string[] = [];
  const pages: Array<(a: unknown) => void> = [];
  const sends: Array<(a: RateSent) => void> = [];
  const views: RateView[] = [];
  const doors: RateDoors = {
    page: () => { calls.push("page"); return new Promise((resolve) => pages.push(resolve as (a: unknown) => void)); },
    // The customer's scores ride after the words, only when some were chosen.
    rateCustomer: (id, stars, body, criteria) => {
      calls.push(`F4 ${id} ${stars} «${body}»${Object.keys(criteria).length > 0 ? ` ${JSON.stringify(criteria)}` : ""}`);
      return new Promise((resolve) => sends.push(resolve));
    },
  };
  const r = new RoomRating({ on: initial.on ?? null, about: initial.about ?? aboutOf("done"), gone: initial.gone ?? false }, doors, (v) => views.push(v));
  const page1 = async (a: unknown, n = 0) => { pages.splice(n, 1)[0](a); await settle(); };
  const send1 = async (a: RateSent) => { sends.shift()!(a); await settle(); };
  return { r, calls, page1, send1, v: () => r.view(), views };
}
const CUSTOMER = { requestId: "req-1", role: "customer" as const };
const CONTRACTOR = { requestId: "req-1", role: "contractor" as const };

describe("the gate: offered once the hire ended, while the hire's page says so", () => {
  it("nothing offered and NOTHING READ while the hire is under way, on a chat about no project, or about an account that is gone", async () => {
    const t = rating({ about: aboutOf("hired") });
    await t.r.thread(aboutOf("hired"), false);
    await t.r.thread(null, false);
    await t.r.thread(aboutOf("done"), true);
    await t.r.thread(aboutOf(null), false);
    expect(t.calls).toEqual([]);
    expect(t.v().on).toBeNull();
  });

  it("ended, done or cancelled: the page once; offered while it says canReview, from the visitor's side", async () => {
    for (const hire of ["done", "cancelled"]) {
      const t = rating();
      const out = t.r.thread(aboutOf(hire), false);
      expect(t.calls).toEqual(["page"]);
      await t.page1(ok(page({ role: "contractor" })));
      await out;
      expect(t.v().on, hire).toEqual(CONTRACTOR);
    }
    const none = rating();
    void none.r.thread(aboutOf("done"), false);
    await none.page1(ok(page({ canReview: false })));
    expect(none.v().on).toBeNull();
    const gone = rating();
    void gone.r.thread(aboutOf("done"), false);
    await gone.page1(ok(page({ otherGone: true })));
    expect(gone.v().on).toBeNull();
  });

  it("a word that ends the offer takes the card away at once: the hire's page is not asked", async () => {
    const t = rating({ on: CUSTOMER });
    await t.r.thread(aboutOf("done"), true);
    expect(t.v().on).toBeNull();
    expect(t.calls).toEqual([]);
  });

  it("a read that fails changes nothing; of two reads out the later is taken, whichever answers last", async () => {
    const t = rating({ on: CUSTOMER });
    void t.r.thread(aboutOf("done"), false);
    await t.page1({ ok: false, status: 0, error: { code: "network" } });
    expect(t.v().on).toEqual(CUSTOMER);
    void t.r.thread(aboutOf("done"), false);
    void t.r.thread(aboutOf("done"), false);
    // The later says no more; the earlier, answered last, still said yes.
    await t.page1(ok(page({ canReview: false })), 1);
    await t.page1(ok(page()));
    expect(t.v().on).toBeNull();
  });

  it("a read still out when a J3 says the hire is no longer one to rate, or the account gone, brings nothing back", async () => {
    for (const [about, gone] of [[aboutOf("done"), true], [aboutOf("hired"), false]] as const) {
      const t = rating({ on: CUSTOMER });
      void t.r.thread(aboutOf("done"), false);
      await t.r.thread(about, gone);
      expect(t.v().on).toBeNull();
      await t.page1(ok(page()));
      expect(t.v().on, `${about.request?.hire} ${gone}`).toBeNull();
    }
  });

  it("a read sent BEFORE a rating was taken here and answered after it does not offer the card again", async () => {
    const t = rating({ on: CONTRACTOR });
    void t.r.thread(aboutOf("done"), false);
    t.r.open();
    void t.r.rate(4, "");
    await t.send1({ taken: true });
    await t.page1(ok(page({ role: "contractor" })));
    expect(t.v()).toMatchObject({ on: null, thanked: true });
    // And no later J3 asks again.
    await t.r.thread(aboutOf("done"), false);
    expect(t.calls).toEqual(["page", "F4 req-1 4 «»"]);
  });

  it("the server page's first word: the side and the project while the page offers it; null otherwise", () => {
    expect(rateOnOf(aboutOf("done"), page({ role: "contractor" }), false)).toEqual(CONTRACTOR);
    expect(rateOnOf(aboutOf("hired"), page(), false)).toBeNull();
    expect(rateOnOf(aboutOf("done"), page(), true)).toBeNull();
    expect(rateOnOf(aboutOf("done"), page({ canReview: false }), false)).toBeNull();
    expect(rateOnOf(aboutOf("done"), null, false)).toBeNull();
    expect(rateStart(CUSTOMER)).toEqual({ on: CUSTOMER, box: null, sending: false, boxSaid: null, thanked: false, said: null });
  });
});

describe("the flow: «قيّم …», the box, and what is said once it closes", () => {
  it("THE CONTRACTOR'S, TAKEN: F4 by the project with the stars and the words; the card gives way to the thanks for good", async () => {
    const t = rating({ on: CONTRACTOR });
    t.r.open();
    expect(t.v().box).toEqual(CONTRACTOR);
    void t.r.rate(5, "عميل ملتزم");
    expect(t.v().sending).toBe(true);
    // One send at a time.
    void t.r.rate(5, "عميل ملتزم");
    expect(t.calls).toEqual(["F4 req-1 5 «عميل ملتزم»"]);
    await t.send1({ taken: true });
    expect(t.v()).toEqual({ on: null, box: null, sending: false, boxSaid: null, thanked: true, said: null });
    // Not offered again in this room, whatever is opened.
    t.r.open();
    expect(t.v().box).toBeNull();
  });

  it("THE CONTRACTOR'S SCORES of the customer ride with the stars and the words to F4; none chosen, none sent (an empty set)", async () => {
    const four = { paymentCommitment: 5, responsiveness: 3 };
    const t = rating({ on: CONTRACTOR });
    t.r.open();
    void t.r.rate(4, "عميل ملتزم", four);
    expect(t.calls).toEqual([`F4 req-1 4 «عميل ملتزم» ${JSON.stringify(four)}`]);
    await t.send1({ taken: true });
    const none = rating({ on: CONTRACTOR });
    none.r.open();
    void none.r.rate(4, "");
    expect(none.calls).toEqual(["F4 req-1 4 «»"]);
  });

  it("ALREADY: «سبق أن قيّمت هذا المشروع», the box closed, and the page read again so the card says what the store says", async () => {
    const t = rating({ on: CONTRACTOR });
    t.r.open();
    void t.r.rate(3, "");
    await t.send1({ taken: false, already: true, message: RATE_CUSTOMER_ALREADY, again: false });
    expect(t.v()).toMatchObject({ box: null, said: { text: RATE_CUSTOMER_ALREADY, n: 1 }, thanked: false });
    expect(t.calls).toEqual(["F4 req-1 3 «»", "page"]);
    await t.page1(ok(page({ role: "contractor", canReview: false })));
    expect(t.v().on).toBeNull();
  });

  it("REFUSED by name: said once the box closes, and the card left to ask again; the same sentence twice is said twice", async () => {
    const t = rating({ on: CONTRACTOR });
    for (const n of [1, 2]) {
      t.r.open();
      void t.r.rate(2, "");
      await t.send1({ taken: false, already: false, message: "لا يمكنك تقييم هذا المشروع", again: false });
      expect(t.v()).toMatchObject({ on: CONTRACTOR, box: null, said: { text: "لا يمكنك تقييم هذا المشروع", n } });
    }
    // Opening again takes the sentence away.
    t.r.open();
    expect(t.v().said).toBeNull();
  });

  it("WORTH ANOTHER TRY: said in the box, which stays open; a box closed while its send was out says nothing of it", async () => {
    const t = rating({ on: CONTRACTOR });
    t.r.open();
    void t.r.rate(4, "");
    await t.send1({ taken: false, already: false, message: RATE_SEND_FAILED, again: true });
    expect(t.v()).toMatchObject({ on: CONTRACTOR, box: CONTRACTOR, boxSaid: RATE_SEND_FAILED, said: null });
    void t.r.rate(4, "");
    expect(t.v().boxSaid).toBeNull();
    await t.r.closed();
    await t.send1({ taken: false, already: false, message: RATE_SEND_FAILED, again: true });
    expect(t.v()).toMatchObject({ on: CONTRACTOR, box: null, boxSaid: null, said: null, sending: false });
  });

  it("a box closed while its send is out still ends in its answer: taken, the thanks", async () => {
    const t = rating({ on: CONTRACTOR });
    t.r.open();
    void t.r.rate(5, "");
    await t.r.closed();
    expect(t.v()).toMatchObject({ box: null, sending: true });
    await t.send1({ taken: true });
    expect(t.v()).toMatchObject({ on: null, thanked: true, sending: false });
    // The contractor's box closing reads nothing: its send said what it came to.
    expect(t.calls).toEqual(["F4 req-1 5 «»"]);
  });

  it("THE CUSTOMER'S, FILED: the form files it and tells the room; the box closes, the card gives way to the thanks for good, nothing read", async () => {
    const t = rating({ on: CUSTOMER });
    t.r.open();
    expect(t.v().box).toEqual(CUSTOMER);
    // Only the contractor's box sends from here.
    await t.r.rate(5, "");
    expect(t.calls).toEqual([]);
    t.r.reviewed();
    expect(t.v()).toEqual({ on: null, box: null, sending: false, boxSaid: null, thanked: true, said: null });
    expect(t.calls).toEqual([]);
    // Not offered again in this room, whatever is opened.
    t.r.open();
    expect(t.v().box).toBeNull();
  });

  it("THE CUSTOMER'S, ALREADY: «سبق أن قيّمت هذا المقاول على هذا المشروع» said by the room, the box closed, the page read again", async () => {
    const t = rating({ on: CUSTOMER });
    t.r.open();
    void t.r.reviewRefused({ already: true, message: ALREADY_REVIEWED });
    expect(t.v()).toMatchObject({ box: null, said: { text: ALREADY_REVIEWED, n: 1 }, thanked: false });
    expect(t.calls).toEqual(["page"]);
    await t.page1(ok(page({ canReview: false })));
    expect(t.v()).toMatchObject({ on: null, thanked: false, said: { text: ALREADY_REVIEWED } });
  });

  it("THE CUSTOMER'S, REFUSED by name: said by the room once the box is closed, the card left to ask again, nothing read", () => {
    const t = rating({ on: CUSTOMER });
    for (const n of [1, 2]) {
      t.r.open();
      void t.r.reviewRefused({ already: false, message: "لا يمكنك تقييم هذا المقاول" });
      expect(t.v()).toMatchObject({ on: CUSTOMER, box: null, said: { text: "لا يمكنك تقييم هذا المقاول", n }, thanked: false });
    }
    expect(t.calls).toEqual([]);
  });

  it("the customer's box closed with nothing sent: the box goes, the card stays, nothing said and NOTHING READ", () => {
    const t = rating({ on: CUSTOMER });
    t.r.open();
    t.r.closed();
    expect(t.v()).toMatchObject({ on: CUSTOMER, box: null, thanked: false, said: null });
    expect(t.calls).toEqual([]);
    // A second close of a box already gone changes nothing.
    const before = t.views.length;
    t.r.closed();
    expect(t.views.length).toBe(before);
  });

  it("a box closed while the form's send is out still ends in its answer: filed, the thanks; refused by name, said", async () => {
    const filed = rating({ on: CUSTOMER });
    filed.r.open();
    filed.r.closed();
    filed.r.reviewed();
    expect(filed.v()).toMatchObject({ on: null, box: null, thanked: true });
    const refused = rating({ on: CUSTOMER });
    refused.r.open();
    refused.r.closed();
    await refused.r.reviewRefused({ already: false, message: "لا يمكنك تقييم هذا المقاول" });
    expect(refused.v()).toMatchObject({ on: CUSTOMER, said: { text: "لا يمكنك تقييم هذا المقاول", n: 1 } });
  });

  it("THE CUSTOMER'S SEND OUT: the card waits, and nothing opens, until it is answered, however the box closed meanwhile", async () => {
    const t = rating({ on: CUSTOMER });
    t.r.open();
    let answer = () => {};
    void t.r.reviewSending(new Promise<void>((resolve) => { answer = resolve; }));
    expect(t.v()).toMatchObject({ box: CUSTOMER, sending: true });
    // The box closed while the send is out: the card still waits, and «قيّم …» opens nothing.
    t.r.closed();
    expect(t.v()).toMatchObject({ box: null, sending: true });
    t.r.open();
    expect(t.v().box).toBeNull();
    await settle();
    expect(t.v().sending).toBe(true);
    // Answered with a failure worth another try (the form's own, gone with its box): the card lets go; nothing said, nothing read.
    answer();
    await settle();
    expect(t.v()).toMatchObject({ on: CUSTOMER, box: null, sending: false, said: null });
    t.r.open();
    expect(t.v().box).toEqual(CUSTOMER);
    expect(t.calls).toEqual([]);
  });

  it("…filed while its box is closed: the thanks, and the wait's end brings no card back", async () => {
    const t = rating({ on: CUSTOMER });
    t.r.open();
    let answer = () => {};
    void t.r.reviewSending(new Promise<void>((resolve) => { answer = resolve; }));
    t.r.closed();
    // The form's word comes before its wait ends (ReviewFormLive: onSent, then `settled`).
    t.r.reviewed();
    answer();
    await settle();
    expect(t.v()).toEqual({ on: null, box: null, sending: false, boxSaid: null, thanked: true, said: null });
  });

  it("of two sends told, only the last one's answer lets the card go; a wait that breaks lets it go too", async () => {
    const t = rating({ on: CUSTOMER });
    t.r.open();
    const answers: Array<() => void> = [];
    void t.r.reviewSending(new Promise<void>((resolve) => answers.push(resolve)));
    void t.r.reviewSending(new Promise<void>((resolve) => answers.push(resolve)));
    t.r.closed();
    answers[0]();
    await settle();
    expect(t.v().sending, "the first answered, the last still out").toBe(true);
    answers[1]();
    await settle();
    expect(t.v().sending).toBe(false);
    let broke: (e: Error) => void = () => {};
    void t.r.reviewSending(new Promise<void>((_resolve, reject) => { broke = reject; }));
    expect(t.v().sending).toBe(true);
    broke(new Error("gone"));
    await settle();
    expect(t.v().sending).toBe(false);
  });

  it("a refusal answered after a rating was taken here says nothing and reads nothing; a read sent before the thanks brings no card", async () => {
    const t = rating({ on: CUSTOMER });
    t.r.open();
    t.r.reviewed();
    await t.r.reviewRefused({ already: true, message: ALREADY_REVIEWED });
    expect(t.v()).toMatchObject({ on: null, thanked: true, said: null });
    expect(t.calls).toEqual([]);
    // A J3 still reading the hire's page when the review was filed, answered after it.
    const late = rating({ on: CUSTOMER });
    void late.r.thread(aboutOf("done"), false);
    late.r.open();
    late.r.reviewed();
    await late.page1(ok(page()));
    expect(late.v()).toMatchObject({ on: null, thanked: true });
  });

  it("nothing opens while nothing is offered", () => {
    const t = rating();
    t.r.open();
    expect(t.v().box).toBeNull();
  });
});

describe("the contractor's box over the wire: F4 by the project, and what its answer says", () => {
  const sent: Array<{ url: string; body: unknown }> = [];
  const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  beforeEach(() => { sent.length = 0; });
  afterEach(() => vi.unstubAllGlobals());

  it("taken: POST /requests/:id/reviews with the stars and the words, cut and trimmed", async () => {
    answer(201, { id: "rv-1" });
    expect(await sendCustomerRating("req-1", 4, "  عميل ملتزم  ")).toEqual({ taken: true });
    expect(sent).toEqual([{ url: "/api/v1/requests/req-1/reviews", body: { rate: 4, body: "عميل ملتزم" } }]);
  });

  it("the customer's scores go by name in the same POST, F4's `criteria`; a send with none carries no such key", async () => {
    answer(201, { id: "rv-1" });
    const four = { requirementsClarity: 4, paymentCommitment: 5, responsiveness: 3, agreementCommitment: 2 };
    expect(await sendCustomerRating("req-1", 5, "عميل ملتزم", four)).toEqual({ taken: true });
    expect(await sendCustomerRating("req-1", 5, "عميل ملتزم", {})).toEqual({ taken: true });
    expect(sent).toEqual([
      { url: "/api/v1/requests/req-1/reviews", body: { rate: 5, body: "عميل ملتزم", criteria: four } },
      { url: "/api/v1/requests/req-1/reviews", body: { rate: 5, body: "عميل ملتزم" } },
    ]);
  });

  it("already: its words, never tried again", async () => {
    answer(409, { error: { code: "already_reviewed" } });
    expect(await sendCustomerRating("req-1", 4, "")).toEqual({ taken: false, already: true, message: RATE_CUSTOMER_ALREADY, again: false });
  });

  it("a refusal by name is the API's sentence, never tried again; no answer, a 5xx, the meter: worth another try", async () => {
    answer(403, { error: { code: "forbidden" } });
    expect(await sendCustomerRating("req-1", 4, "")).toEqual({
      taken: false, already: false, message: apiMessage({ code: "forbidden" }), again: false,
    });
    answer(503, { error: { code: "internal" } });
    expect(await sendCustomerRating("req-1", 4, "")).toMatchObject({ taken: false, already: false, again: true });
    answer(429, { error: { code: "rate_limited" } });
    expect(await sendCustomerRating("req-1", 4, "")).toMatchObject({ again: true });
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
    expect(await sendCustomerRating("req-1", 4, "")).toMatchObject({ taken: false, already: false, again: true });
  });

  it("the gate's read over the wire: GET /chats/:id/milestones, its canReview", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(String(url));
      return new Response(JSON.stringify({ requestId: "req-1", role: "contractor", hire: "cancelled", otherGone: false, canReview: true, closing: null, milestones: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const { readMilestones } = await vi.importActual<typeof import("@/lib/api/milestones")>("@/lib/api/milestones");
    const views: RateView[] = [];
    const r = new RoomRating({ on: null, about: aboutOf("cancelled"), gone: false }, {
      page: () => readMilestones(T), rateCustomer: (id, s, b, c) => sendCustomerRating(id, s, b, c),
    }, (v) => views.push(v));
    await r.thread(aboutOf("cancelled"), false);
    expect(asked).toEqual([`/api/v1/chats/${T}/milestones`]);
    expect(r.view().on).toEqual(CONTRACTOR);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// The room

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
function textOf(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) return textOf((node as El).props.children);
  return "";
}
const named = (name: string) => (e: El) => typeof e.type === "function" && (e.type as { name?: string }).name === name;

const SAID: RoomMessage[] = [
  { id: "0199b001-0000-7000-8000-000000000001", mine: false, text: "تم تسليم المفتاح", imageUrl: null, sentAt: "2026-11-19T09:00:00.000Z" },
];
let props: Parameters<typeof ChatRoomApi>[0];
function draw(): unknown {
  hooks.i = 0; hooks.r = 0; hooks.e = 0;
  const tree = ChatRoomApi(props) as unknown;
  for (const run of hooks.queued.splice(0)) run();
  return tree;
}
function open(o: { hire?: string | null; rating?: RateView["on"]; gone?: boolean; initial?: RoomMessage[] } = {}) {
  const hire = o.hire === undefined ? "done" : o.hire;
  props = {
    chatId: T, otherId: "acc-b", otherName: "سلطان", initial: o.initial ?? SAID, initialUnread: 0, hasOlder: false,
    closure: { closedAs: "", project: true, gone: o.gone ?? false }, about: aboutOf(hire, { gone: o.gone }), rating: o.rating ?? null,
    today: "2026-11-19",
  };
  return draw();
}
function leave() {
  for (const held of hooks.effects.splice(0)) if (typeof held?.cleanup === "function") (held.cleanup as () => void)();
}
/** The room left, and another opened in its place. */
function fresh() {
  leave();
  hooks.states = []; hooks.refs = []; hooks.effects = [];
}
const foot = () => all(draw(), named("RateInChat"))[0];
const box = () => all(draw(), named("RateBox"))[0];
const invite = () => textOf(draw()).includes("ابدأ المحادثة برسالة");
function tabIs(visibility: "visible" | "hidden") {
  tab.visibility = visibility;
  for (const f of [...tab.listeners]) f();
}
async function j3(thread: unknown) {
  api.reads.shift()!({ ok: true, status: 200, data: { thread, messages: [] } });
  await settle();
}
async function pageIs(p: unknown) {
  api.pages.shift()!(p);
  await settle();
}

beforeEach(() => {
  hooks.states = []; hooks.refs = []; hooks.effects = []; hooks.queued = [];
  api.calls = []; api.reads = []; api.pages = []; api.answers = [];
  tab.visibility = "visible"; tab.listeners = [];
  server.threads = []; server.hires = []; server.asked = [];
  vi.stubGlobal("document", {
    get visibilityState() { return tab.visibility; },
    addEventListener: (event: string, f: () => void) => { if (event === "visibilitychange") tab.listeners.push(f); },
    removeEventListener: (_event: string, f: () => void) => { tab.listeners = tab.listeners.filter((g) => g !== f); },
  });
});
afterEach(() => {
  leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the room: R3 at the foot of the conversation", () => {
  it("the card at the foot, under the last message, while the page's read offers it; its «قيّم …» opens the box", () => {
    open({ rating: CUSTOMER });
    const f = foot();
    expect(f.props).toMatchObject({ offered: true, otherName: "سلطان" });
    expect((f.props.view as RateView).on).toEqual(CUSTOMER);
    (f.props.onOpen as () => void)();
    expect((box().props.view as RateView).box).toEqual(CUSTOMER);
    expect(box().props).toMatchObject({ otherId: "acc-b", otherName: "سلطان", projectTitle: "ترميم فيلا" });
    // Opening reads nothing: the page read the hire's page just now.
    expect(api.calls).toEqual([]);
  });

  it("THE CUSTOMER'S BOX tells the room what its send came to: refused by name, said; «already», said and the page read; filed, the thanks", async () => {
    open({ rating: CUSTOMER });
    const openBox = () => (foot().props.onOpen as () => void)();
    const refuse = (r: { already: boolean; message: string }) => (box().props.onReviewRefused as (x: typeof r) => void)(r);
    openBox();
    refuse({ already: false, message: "لا يمكنك تقييم هذا المقاول" });
    expect(foot().props.view).toMatchObject({ on: CUSTOMER, box: null, said: { text: "لا يمكنك تقييم هذا المقاول", n: 1 } });
    expect(api.calls).toEqual([]);
    openBox();
    refuse({ already: true, message: ALREADY_REVIEWED });
    expect(foot().props.view).toMatchObject({ box: null, said: { text: ALREADY_REVIEWED, n: 2 } });
    expect(api.calls).toEqual(["page"]);
    await pageIs(ok(page()));
    openBox();
    expect((box().props.view as RateView).box).toEqual(CUSTOMER);
    (box().props.onReviewed as () => void)();
    expect(foot().props.view).toMatchObject({ on: null, box: null, thanked: true, said: null });
    expect((box().props.view as RateView).box).toBeNull();
    // Filed reads nothing more; a box closed by hand reads nothing either.
    (box().props.onClose as () => void)();
    expect(api.calls).toEqual(["page"]);
  });

  it("THE CONTRACTOR'S BOX sends from the room with its scores: the room's `onRate` reaches F4 with the customer's four, and the thanks follow", async () => {
    const wireSent: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      wireSent.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(JSON.stringify({ id: "rv-1" }), { status: 201, headers: { "Content-Type": "application/json" } });
    });
    open({ rating: CONTRACTOR });
    (foot().props.onOpen as () => void)();
    expect((box().props.view as RateView).box).toEqual(CONTRACTOR);
    const four = { requirementsClarity: 4, paymentCommitment: 5, responsiveness: 3, agreementCommitment: 2 };
    (box().props.onRate as (s: number, b: string, c: typeof four) => void)(5, "عميل ملتزم", four);
    await vi.waitFor(() => expect(wireSent).toHaveLength(1));
    expect(wireSent).toEqual([{ url: "/api/v1/requests/req-1/reviews", body: { rate: 5, body: "عميل ملتزم", criteria: four } }]);
    await vi.waitFor(() => expect(foot().props.view).toMatchObject({ on: null, box: null, thanked: true }));
  });

  it("THE CUSTOMER'S SEND OUT when its box closes: the card waits for the form's answer, and opens nothing until it comes", async () => {
    open({ rating: CUSTOMER });
    (foot().props.onOpen as () => void)();
    let answer = () => {};
    (box().props.onReviewSending as (s: Promise<void>) => void)(new Promise<void>((resolve) => { answer = resolve; }));
    (box().props.onClose as () => void)();
    expect(foot().props.view).toMatchObject({ on: CUSTOMER, box: null, sending: true });
    (foot().props.onOpen as () => void)();
    expect((box().props.view as RateView).box).toBeNull();
    answer();
    await settle();
    expect(foot().props.view).toMatchObject({ on: CUSTOMER, box: null, sending: false });
    (foot().props.onOpen as () => void)();
    expect((box().props.view as RateView).box).toEqual(CUSTOMER);
    expect(api.calls).toEqual([]);
  });

  it("AN EMPTY ROOM draws the card in place of the invitation; with nothing offered, the invitation", () => {
    open({ rating: CUSTOMER, initial: [] });
    expect(foot()).toBeDefined();
    expect(invite()).toBe(false);
    fresh();
    open({ rating: null, initial: [] });
    expect(foot()).toBeUndefined();
    expect(invite()).toBe(true);
  });

  it("never to an account that is gone, nor while nothing is offered", () => {
    open({ rating: CUSTOMER, gone: true });
    expect(foot()).toBeUndefined();
    fresh();
    open({ rating: null });
    expect(foot()).toBeUndefined();
  });

  it("EACH J3 the room takes once the hire has ended asks the hire's page once; while it is under way, none", async () => {
    open({ hire: "hired", rating: null });
    tabIs("visible");
    await j3(wire("hired"));
    expect(api.calls).toEqual(["J3"]);
    // The hire ends while the visitor looks away: the next J3 brings it, and the page is asked.
    tabIs("visible");
    await j3(wire("done"));
    expect(api.calls).toEqual(["J3", "J3", "page"]);
    await pageIs(ok(page({ canReview: false })));
    // The page says none may be written: nothing offered, and nothing more asked.
    expect(foot()).toBeUndefined();
    expect(api.calls).toEqual(["J3", "J3", "page"]);
  });

  it("…and the card comes with the page that offers it, and goes with the one that no longer does", async () => {
    open({ hire: "hired", rating: null });
    tabIs("visible");
    await j3(wire("cancelled"));
    await pageIs(ok(page()));
    expect((foot().props.view as RateView).on).toEqual(CUSTOMER);
    tabIs("visible");
    await j3(wire("cancelled"));
    await pageIs(ok(page({ canReview: false })));
    expect(foot()).toBeUndefined();
  });
});

describe("the server page: the hire's page read in the same transaction, only once the hire has ended", () => {
  const ME = "0199a001-0000-7000-8000-000000000001";
  const OTHER = "0199a002-0000-7000-8000-000000000002";
  const about = (hire: string) => ({
    kind: "request", status: hire === "hired" ? "inProgress" : "completed", title: "ترميم فيلا", mine: true, quote: "approved", hire,
    agreed_price: 120000, milestones: null,
  });
  function row(hire: string, o: { gone?: boolean } = {}) {
    return {
      id: T, party_low: ME, party_high: OTHER, project_summary: "ترميم فيلا", request_id: "0199c001-0000-7000-8000-0000000000a1",
      last_message_text: "", last_message_at: null, last_message_sender: null, unread_low: 0, unread_high: 0,
      created_at: "2026-11-01 09:00:00+00", name_low: "أنا", name_high: "سلطان", image_low: "", image_high: "", me: ME,
      advert_kind: "request", advert_id: "0199c001-0000-7000-8000-0000000000a1", gone_low: false, gone_high: o.gone ?? false,
      closed_at: null, closed_as: null, about: about(hire), person: null,
    };
  }
  async function room() {
    const { default: ChatRoomPage } = await import("@/app/me/chats/[id]/page");
    const tree = await ChatRoomPage({ params: Promise.resolve({ id: T }) });
    return all(tree, named("ChatRoomApi"))[0].props;
  }
  const hire = (canReview: boolean) => ({
    request_id: "0199c001-0000-7000-8000-0000000000a1", contractor: false, hire: "done", other_live: true, can_review: canReview,
  });

  it("ended: the hire's page, and the room told the visitor's side while it says canReview", async () => {
    server.threads = [row("done")];
    server.hires = [hire(true)];
    expect((await room()).rating).toEqual({ requestId: "0199c001-0000-7000-8000-0000000000a1", role: "customer" });
    expect(server.asked).toEqual(["hire by its chat", "hire's row"]);
    server.asked = [];
    server.hires = [hire(false)];
    expect((await room()).rating).toBeUndefined();
  });

  it("UNDER WAY, or about an account that is gone: the hire's page is NOT read", async () => {
    server.threads = [row("hired")];
    server.hires = [hire(true)];
    expect((await room()).rating).toBeUndefined();
    server.threads = [row("done", { gone: true })];
    expect((await room()).rating).toBeUndefined();
    expect(server.asked).toEqual([]);
  });
});

describe("the room reads J3 again on a return INSIDE THE SITE (the router's back or forward), once", () => {
  /** The return piece mounted as React mounts it: its own hooks, its effect after the draw. Returns its unmount. */
  function mountPiece(tree: unknown): () => void {
    const [piece] = all(tree, named("ReadsAgainOnReturn"));
    const saved = { states: hooks.states, refs: hooks.refs, effects: hooks.effects, i: hooks.i, r: hooks.r, e: hooks.e };
    hooks.states = []; hooks.refs = []; hooks.effects = []; hooks.i = 0; hooks.r = 0; hooks.e = 0;
    (piece.type as (p: unknown) => unknown)(piece.props);
    for (const run of hooks.queued.splice(0)) run();
    const mine = hooks.effects;
    Object.assign(hooks, saved);
    return () => { for (const held of mine) if (typeof held?.cleanup === "function") (held.cleanup as () => void)(); };
  }

  it("a fresh visit reads nothing; back to it, J3 once; a fresh visit again (a new id), nothing", async () => {
    nav.path = `/me/chats/${T}`;
    nav.bfcacheId = "visit-1";
    const tree = open({ hire: "hired" });
    mountPiece(tree)();
    expect(api.calls).toEqual([]);
    // Back: the router restores the page with the id it had.
    mountPiece(tree)();
    expect(api.calls).toEqual(["J3"]);
    await j3(wire("hired"));
    nav.bfcacheId = "visit-2";
    mountPiece(tree)();
    expect(api.calls).toEqual(["J3"]);
  });

  it("one listener for the tab, the room's own: a return inside the site adds none, and a tab's return reads once", () => {
    nav.path = `/me/chats/${T}`;
    nav.bfcacheId = "visit-3";
    const tree = open({ hire: "hired" });
    const before = tab.listeners.length;
    mountPiece(tree)();
    mountPiece(tree)();
    expect(tab.listeners.length).toBe(before);
    api.calls = [];
    tabIs("visible");
    // The LiveRoom's listener reads no J3; RoomClosing's reads one.
    expect(api.calls).toEqual(["J3"]);
  });
});

describe("a message and a request's card sit on their sender's side, as the app's room lays them out (1052c855)", () => {
  it("one's own from the right of the Arabic page (the row's start), the other's at its left (its end)", () => {
    expect(ROOM).toContain("alignment: mine ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,");
    expect(sideOf(true)).toBe("justify-start");
    expect(sideOf(false)).toBe("justify-end");
    const ask: MessageAsk = {
      id: "k9", step: "asked", kind: "add", state: "open", mine: true, latest: true, milestoneId: "m1",
      values: { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000 }, was: null, reason: "", revision: 1,
    };
    const tree = open({ initial: [...SAID,
      { id: "0199b001-0000-7000-8000-000000000002", mine: true, text: "تم", imageUrl: null, sentAt: "2026-11-19T09:01:00.000Z" },
      { id: "0199b001-0000-7000-8000-000000000003", mine: true, text: "طلب مرحلة", imageUrl: null, sentAt: "2026-11-19T09:02:00.000Z", ask }] });
    const rows = all(tree, (e) => e.type === "li" && typeof e.props.className === "string" && (e.props.className as string).includes("mt-3 flex"));
    const side = (key: string) => (rows.find((r) => (r as unknown as { key: string }).key === key)?.props.className as string) ?? "";
    expect(side(SAID[0].id)).toContain("justify-end");
    expect(side("0199b001-0000-7000-8000-000000000002")).toContain("justify-start");
    expect(side("0199b001-0000-7000-8000-000000000003")).toContain("justify-start");
  });
});

describe("each sender's picture beside their message, at the page's edge, and the other's in the header (1052c855)", () => {
  const ask: MessageAsk = {
    id: "k9", step: "asked", kind: "add", state: "open", mine: true, latest: true, milestoneId: "m1",
    values: { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000 }, was: null, reason: "", revision: 1,
  };
  const MINE = "0199b001-0000-7000-8000-000000000002";
  const CARD = "0199b001-0000-7000-8000-000000000003";
  const END = "0199b001-0000-7000-8000-000000000004";
  const THEIRS = "https://firebasestorage.googleapis.com/v0/b/mk/o/their-face.webp";
  const OWN = "https://firebasestorage.googleapis.com/v0/b/mk/o/my-face.webp";
  function room(o: { gone?: boolean } = {}) {
    open({ hire: "hired", gone: o.gone, initial: [...SAID,
      { id: MINE, mine: true, text: "تم", imageUrl: null, sentAt: "2026-11-19T09:01:00.000Z" },
      { id: CARD, mine: true, text: "طلب مرحلة", imageUrl: null, sentAt: "2026-11-19T09:02:00.000Z", ask },
      { id: END, mine: false, text: "", imageUrl: null, sentAt: "2026-11-19T09:03:00.000Z", ask: { ...ask, step: "accepted", state: "accepted", mine: false } }] });
    props = { ...props, otherPicture: THEIRS, me: { name: "سلمان", picture: OWN } };
    return draw();
  }
  /** A row's own children in order, by what each is: a picture (whose), the bubble, a request's card. */
  function rowOf(tree: unknown, key: string): string[] {
    const li = all(tree, (e) => e.type === "li" && (e as unknown as { key: string }).key === key)[0];
    const kids = ([] as unknown[]).concat(li.props.children).filter((k) => k && typeof k === "object") as El[];
    return kids.map((k) => named("PersonAvatar")(k) ? `face:${k.props.who as string}` : named("MilestoneAskCard")(k) ? "card"
      : named("MilestoneEndLine")(k) ? "line" : "bubble");
  }

  it("the Dart's row: the picture at the edge, the bubble beside it, its clipped corner the one beside the picture", () => {
    expect(ROOM).toContain("children: mine ? <Widget>[avatar, gap, bubble] : <Widget>[bubble, gap, avatar],");
    expect(ROOM).toContain("bottomStart: Radius.circular(mine ? 2.r : 14.r),");
    expect(ROOM).toContain("bottomEnd: Radius.circular(mine ? 14.r : 2.r),");
    expect(ROOM).toContain("crossAxisAlignment: CrossAxisAlignment.end,");
  });

  it("one's own: the visitor's picture first, at the start edge; the other's: the bubble, then their picture at the end edge", () => {
    const tree = room();
    expect(rowOf(tree, MINE)).toEqual(["face:mine", "bubble"]);
    expect(rowOf(tree, SAID[0].id)).toEqual(["bubble", "face:other"]);
    // A request's card has its sender's picture too; an answer's line across the chat has none.
    expect(rowOf(tree, CARD)).toEqual(["face:mine", "card"]);
    expect(rowOf(tree, END)).toEqual(["line"]);
    // At the bubble's foot.
    const li = all(tree, (e) => e.type === "li" && (e as unknown as { key: string }).key === MINE)[0];
    expect(li.props.className).toContain("items-end");
  });

  it("the clipped corner is the one beside the picture: one's own bottom-start, the other's bottom-end", () => {
    const tree = room();
    const bubble = (key: string) => {
      const li = all(tree, (e) => e.type === "li" && (e as unknown as { key: string }).key === key)[0];
      return (all(li, (e) => e.type === "div" && typeof e.props.className === "string" && (e.props.className as string).includes("rounded-2xl"))[0]
        .props.className as string);
    };
    expect(bubble(MINE)).toContain("rounded-es-md");
    expect(bubble(MINE)).not.toContain("rounded-ee-md");
    expect(bubble(SAID[0].id)).toContain("rounded-ee-md");
    expect(bubble(SAID[0].id)).not.toContain("rounded-es-md");
  });

  it("whose picture: the visitor's own from their account, the other's from J3, at 30; the header's at 34, a way to their profile", () => {
    const tree = room();
    const faces = all(tree, named("PersonAvatar")).map((f) => f.props);
    expect(faces.filter((f) => f.who === "mine").every((f) => f.picture === OWN && f.name === "سلمان" && f.size === 30)).toBe(true);
    const others = faces.filter((f) => f.who === "other");
    expect(others.map((f) => f.size).sort()).toEqual([30, 34]);
    expect(others.every((f) => f.picture === THEIRS && f.name === "سلطان")).toBe(true);
    const header = all(tree, (e) => e.props["data-room-header"] === "")[0];
    expect(header.props.href).toBe(`/people/by-thread/${T}`);
    expect(all(header, named("PersonAvatar"))[0].props).toMatchObject({ size: 34, who: "other" });
    expect(textOf(header)).toBe("سلطان");
  });

  it("an account that is gone: no picture, the letter of «حساب غير موجود», as the app's room draws it", () => {
    const tree = room({ gone: true });
    const others = all(tree, named("PersonAvatar")).map((f) => f.props).filter((f) => f.who === "other");
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((f) => f.picture === "" && f.name === "حساب غير موجود")).toBe(true);
  });
});

describe("«تم إلغاء هذا المشروع» over a cancelled project's conversation, both sides (the app's ProjectCancelledBanner)", () => {
  const BANNER = dart("ui/widgets/project_cancelled_banner.dart");
  const cancelledWire = (o: { mine?: boolean; status?: string; kind?: string } = {}) => {
    const w = wire("cancelled", { mine: o.mine });
    return { ...w, advertKind: o.kind ?? "request", about: { ...w.about, kind: o.kind ?? "request", status: o.status ?? "cancelled" } };
  };
  const band = (tree: unknown) => all(tree, named("ProjectCancelledBand"))[0].props.on;

  it("the app's words, and where the room draws them: under the top card, above the messages", () => {
    expect(BANNER).toContain(`const String kProjectCancelledBanner = '${PROJECT_CANCELLED}';`);
    expect(ROOM).toContain("if (_projectCancelled) const ProjectCancelledBanner(),");
    // The app's `isCancelled`: closed with the cancel's stamp, which core names `cancelled` in J3's about.
    expect(dart("data/models/asked_service_model.dart")).toContain("bool get isCancelled => status == AskedServiceStatus.closed && cancelledAt.isNotEmpty;");
  });

  it("read from J3's about: a project cancelled, to its customer and to its contractor; closed or finished, or another kind, not", () => {
    expect(roomAboutOf(cancelledWire())!.cancelled).toBe(true);
    expect(roomAboutOf(cancelledWire({ mine: false }))!.cancelled).toBe(true);
    for (const status of ["closed", "completed", "inProgress", "open"]) expect(roomAboutOf(cancelledWire({ status }))!.cancelled).toBe(false);
    // One fact, two records: an about of another kind than the chat's says nothing.
    expect(roomAboutOf({ ...cancelledWire(), advertKind: "property" })!.cancelled).toBe(false);
    expect(roomAboutOf(cancelledWire({ kind: "property" }))!.cancelled).toBe(false);
  });

  it("the room draws the band while the project is cancelled, and a J3 that brings the cancel brings the band", async () => {
    open({ hire: "hired" });
    expect(band(draw())).toBe(false);
    props = { ...props, about: roomAboutOf(cancelledWire())! };
    fresh();
    expect(band(draw())).toBe(true);
    // Opened under way; the next read of the thread (the tab back) says it was cancelled meanwhile.
    fresh();
    open({ hire: "hired" });
    api.calls = [];
    tabIs("hidden");
    tabIs("visible");
    expect(api.calls).toContain("J3");
    await j3(cancelledWire());
    expect(band(draw())).toBe(true);
  });
});

describe("what a step says is the site's toast, gone by itself, as the app's SnackBar is: nothing stays on the page", () => {
  afterEach(() => { for (const t of toasts.snapshot()) toasts.dismiss(t.id); });

  it("the «+»'s read of the page fails: the failure as an error toast for four seconds, and no line left in the room", async () => {
    open({ hire: "hired" });
    const plus = all(draw(), named("MilestoneMenu"))[0];
    (plus.props.onPlus as () => void)();
    expect(api.calls).toContain("page");
    await pageIs({ ok: false, status: 0, error: { code: "network" } });
    const said = apiMessage({ code: "network" });
    expect(toasts.snapshot().map((t) => ({ message: t.message, tone: t.tone, duration: t.duration })))
      .toEqual([{ message: said, tone: "error", duration: 4000 }]);
    expect(textOf(draw())).not.toContain(said);
    // Drawn again, nothing new is said: once per step.
    draw();
    expect(toasts.snapshot()).toHaveLength(1);
  });

  it("whose close waits: news, not an error", async () => {
    open({ hire: "hired" });
    (all(draw(), named("MilestoneMenu"))[0].props.onPlus as () => void)();
    await pageIs(ok(milestonesPage({ requestId: "req-1", role: "customer", hire: "hired", otherGone: false, canReview: false, milestones: [],
      closing: { id: "c", kind: "close", mine: false, askedAt: "", revision: 1 } })!));
    const [t] = toasts.snapshot();
    expect(t).toMatchObject({ tone: "info", duration: 4000 });
    expect(t.message).toContain("إغلاق المشروع");
  });
});

describe("personAvatar: their picture, else their first letter, else a person (chat_room_page.dart `_PersonAvatar`)", () => {
  it("the Dart's rule", () => {
    expect(ROOM).toContain("return RegExp(r'[0-9+]').hasMatch(first) ? null : first;");
  });
  it("a picture the site loads; a letter with its marks; a person for none, a number, or a picture the site would not load", () => {
    expect(personAvatar("سلطان", "https://firebasestorage.googleapis.com/v0/b/mk/o/a.webp"))
      .toEqual({ kind: "photo", src: "https://firebasestorage.googleapis.com/v0/b/mk/o/a.webp" });
    expect(personAvatar("  سلطان", "")).toEqual({ kind: "letter", letter: "س" });
    expect(personAvatar("ضُحى", "")).toEqual({ kind: "letter", letter: "ضُ" });
    expect(personAvatar("", "")).toEqual({ kind: "person" });
    expect(personAvatar("+9665XXXXXXXX", "")).toEqual({ kind: "person" });
    expect(personAvatar("5 نجوم", "")).toEqual({ kind: "person" });
    expect(personAvatar("سلطان", "http://evil.example/x.png")).toEqual({ kind: "letter", letter: "س" });
  });
});

describe("a card's step shows its ✓ before its buttons give way", () => {
  const ask = (o: Partial<MessageAsk> = {}): MessageAsk => ({
    id: "k1", step: "asked", kind: "add", state: "open", mine: false, latest: true, milestoneId: "m1",
    values: { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000 }, was: null, reason: "", revision: 1,
    ...o,
  });
  const CARD: RoomMessage = { id: "0199b001-0000-7000-8000-000000000002", mine: false, text: "طلب مرحلة", imageUrl: null, sentAt: "2026-11-19T09:05:00.000Z", ask: ask() };
  const card = () => all(draw(), named("MilestoneAskCard"))[0].props;

  it("«قبول» landed: the card keeps its buttons STEP_DONE_MS, «قبول» on its ✓ and the others waiting; then they give way", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    open({ hire: "hired", initial: [...SAID, CARD] });
    expect(card()).toMatchObject({ actions: true, landed: null, waiting: false });
    (card().onAccept as () => void)();
    expect(card()).toMatchObject({ busy: "accept", waiting: true });
    api.answers.shift()!(ok(page({ hire: "hired", canReview: false })));
    await settle();
    expect(card()).toMatchObject({ state: "accepted", actions: true, landed: "accept", waiting: true, busy: null });
    await vi.advanceTimersByTimeAsync(STEP_DONE_MS - 1);
    expect(card()).toMatchObject({ actions: true, landed: "accept" });
    await vi.advanceTimersByTimeAsync(1);
    expect(card()).toMatchObject({ actions: false, landed: null, waiting: false });
  });

  it("an answer's own line arriving meanwhile does not take the ✓ from the card it landed on", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const line: RoomMessage = { id: "0199b001-0000-7000-8000-000000000003", mine: true, text: "", imageUrl: null, sentAt: "2026-11-19T09:06:00.000Z", ask: ask({ step: "accepted", state: "accepted" }) };
    open({ hire: "hired", initial: [...SAID, CARD] });
    (card().onAccept as () => void)();
    api.answers.shift()!(ok(page({ hire: "hired", canReview: false })));
    await settle();
    // The stream lays the answer's line in after the card.
    (hooks.refs[0].current as { take: (m: RoomMessage[]) => void }).take([line]);
    expect(card()).toMatchObject({ actions: true, landed: "accept" });
  });

  it("CONTROL: a step refused lands nothing; the button goes back to its words, the buttons stay for another answer", async () => {
    open({ hire: "hired", initial: [...SAID, CARD] });
    (card().onAccept as () => void)();
    api.answers.shift()!({ ok: false, status: 409, error: { code: "conflict", reason: "stale" } });
    await settle();
    expect(card()).toMatchObject({ actions: true, landed: null, busy: null, waiting: false });
  });
});
