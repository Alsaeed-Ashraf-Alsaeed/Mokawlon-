// منصة مقاولون — «إنجاز المشروع» on the customer's project page (A-a; the owner, 19 Nov 2026, first-hand: «A-a», then «1-yes 2 a»;
// the app's 231f6dbcf, applications_section.dart): «تم إنجاز المشروع» asks the contractor to close instead of finishing the
// project alone, and the card follows where the close stands — nothing asked, mine waiting, theirs waiting, a contractor who can no
// longer answer. Every word held to the Dart; the state rule; each step's calls in the app's order; the card drawn in each state.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MilestonesPage, OpenAsk, ProjectMilestone } from "@/lib/models/projectMilestones";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/me/requests/x" }));

const LIB = join(__dirname, "..", "..", "..", "..", "mobile-app/lib");
const dart = (p: string) => readFileSync(join(LIB, p), "utf8");
const SECTION = dart("ui/widgets/applications_section.dart");

/** The Dart string written right after `marker`: its adjacent literals joined, as Dart joins them. */
function literalAfter(src: string, marker: string): string {
  const at = src.indexOf(marker);
  expect(at, marker).toBeGreaterThan(-1);
  const rest = src.slice(at + marker.length);
  const run = rest.match(/^\s*((?:'[^'\n]*'\s*)+)/);
  expect(run, marker).not.toBeNull();
  return [...run![1].matchAll(/'([^'\n]*)'/g)].map((m) => m[1]).join("");
}

const NAME = "مؤسسة السباكة";
/** The Dart's words for the card's line, with the contractor named and no review line (the store was not asked, or says none). */
const said = (marker: string) => literalAfter(SECTION, marker).replaceAll("$name", NAME).replace("$review", "");

const ask = (over: Partial<OpenAsk> = {}): OpenAsk =>
  ({ id: "ask-1", kind: "close", mine: false, askedAt: "2026-11-19T08:00:00.000Z", change: null, revision: 3, ...over });
const milestone = (title: string, state: ProjectMilestone["state"]): ProjectMilestone => ({
  id: `m-${title}`, values: { title, details: "", startsOn: "2026-11-01", endsOn: "2026-11-09", amount: 1000 }, state, mine: false,
  fromOffer: true, createdAt: "2026-11-01T08:00:00.000Z", ask: null,
});
const page = (over: Partial<MilestonesPage> = {}): MilestonesPage => ({
  requestId: "p-1", role: "customer", hire: "hired", otherGone: false, closing: null, canReview: false, milestones: [], ...over,
});

describe("the card's words, the app's word for word", () => {
  it("each state's line, the title, the buttons and the lines at the top", async () => {
    const m = await import("@/lib/models/hireClose");
    const { closeWaitsLine } = await import("@/lib/models/chatAbout");
    expect(m.hireCloseLine({ stands: "none" }, NAME)).toBe(said("HireCloseStands.none =>"));
    expect(m.hireCloseLine({ stands: "theirs", closing: ask() }, NAME)).toBe(said("HireCloseStands.theirs =>"));
    expect(m.hireCloseLine({ stands: "gone" }, NAME)).toBe(said("HireCloseStands.gone =>"));
    // State 2 is the chat's own line for the close that waits.
    expect(SECTION).toContain("HireCloseStands.mine => closeWaitsLine(closing!, otherName: name),");
    expect(m.hireCloseLine({ stands: "mine", closing: ask({ mine: true }) }, NAME)).toBe(closeWaitsLine(ask({ mine: true }), NAME));
    expect(m.hireCloseLine({ stands: "mine", closing: ask({ mine: true }) }, NAME)).toBe(`طلبت إغلاق المشروع، وهو بانتظار رد ${NAME}`);
    // The review line the app appends after states 1 and 4 (`$review`), and only there.
    expect(SECTION).toMatch(/HireCloseStands\.none => '[^']*'\s*\n\s*'[^']*\$review',/);
    expect(SECTION).toMatch(/HireCloseStands\.gone => '[^']*\$review',/);
    const may = { written: false, mayWrite: true };
    const written = { written: true, mayWrite: false };
    const review = (r: { written: boolean; mayWrite: boolean } | null) => (r?.written ? " شكرًا، تم تسجيل تقييمك له." : r?.mayWrite ? " ويمكنك تقييمه الآن." : "");
    expect(SECTION).toContain(`(_review?.written ?? false) ? '${review(written)}' : _mayReview(approved) ? '${review(may)}' : '';`);
    for (const r of [null, may, written, { written: false, mayWrite: false }]) {
      expect(m.hireCloseLine({ stands: "none" }, NAME, r)).toBe(said("HireCloseStands.none =>") + review(r));
      expect(m.hireCloseLine({ stands: "gone" }, NAME, r)).toBe(said("HireCloseStands.gone =>") + review(r));
      expect(m.hireCloseLine({ stands: "theirs", closing: ask() }, NAME, r)).toBe(said("HireCloseStands.theirs =>"));
      expect(m.hireCloseLine({ stands: "mine", closing: ask({ mine: true }) }, NAME, r)).toBe(closeWaitsLine(ask({ mine: true }), NAME));
    }
    expect(m.HIRE_CLOSE_TITLE).toBe(literalAfter(SECTION, ": cancelled\n                          ? kCancelProjectDone\n                          :"));
    expect(m.HIRE_CLOSE_LABELS.done).toBe(literalAfter(SECTION, "_hireButton('hireCloseAsk',"));
    expect(m.HIRE_CLOSE_LABELS.done).toBe(literalAfter(SECTION, "_hireButton('hireFinishAlone',"));
    expect(m.HIRE_CLOSE_LABELS.withdraw).toBe(literalAfter(SECTION, "_hireButton('hireCloseWithdraw',"));
    expect(m.HIRE_CLOSE_LABELS.accept).toBe(literalAfter(SECTION, "_hireButton('hireCloseAccept',"));
    expect(m.HIRE_CLOSE_LABELS.chat).toBe(literalAfter(SECTION, "_hireButton('hireCloseChat',"));
    expect(m.CLOSE_WITHDRAWN).toBe(literalAfter(SECTION.slice(SECTION.indexOf("Future<void> _withdrawCloseFromCard(")), "showDoneToast("));
    expect(SECTION).toContain(`showDoneToast('${m.CLOSE_WITHDRAWN}', context);`);
    expect(m.closeSentLine(NAME)).toBe(literalAfter(SECTION, "String closeSentLine(String contractorName) =>").replace("$contractorName", NAME));
    expect(SECTION).toContain("showDoneToast(closeSentLine(approved.contractorName), context);");
  });

  it("state 4's question: «إنجاز المشروع», the app's warning, «ليس بعد» and «نعم، اكتمل»", async () => {
    const { FINISH_ALONE_WARNING, FINISH_ALONE_WORDS } = await import("@/lib/models/hireClose");
    expect(FINISH_ALONE_WARNING).toBe(literalAfter(SECTION, "const String kFinishAloneWarning ="));
    const dialog = SECTION.slice(SECTION.indexOf("Future<void> _finishAlone(ServiceApplication approved)"));
    expect(dialog).toContain("kFinishAloneWarning,");
    expect(FINISH_ALONE_WORDS).toEqual({
      title: literalAfter(dialog, "title: Text("),
      body: FINISH_ALONE_WARNING,
      no: literalAfter(dialog, "pop(false),\n                child: const Text("),
      yes: literalAfter(dialog, "pop(true),\n                child: const Text("),
    });
  });
});

describe("where the hire's close stands (the app's _closeStands)", () => {
  it("the contractor gone first, then a close waiting and whose; nothing with no page or a hire not under way", async () => {
    const { hireCloseOf } = await import("@/lib/models/hireClose");
    const stands = (p: MilestonesPage | null) => hireCloseOf(p).stands;
    expect(stands(null)).toBe("none");
    expect(stands(page())).toBe("none");
    expect(stands(page({ closing: ask({ mine: true }) }))).toBe("mine");
    expect(stands(page({ closing: ask({ mine: false }) }))).toBe("theirs");
    expect(hireCloseOf(page({ closing: ask({ id: "k" }) }))).toEqual({ stands: "theirs", closing: ask({ id: "k" }) });
    // Gone outranks a close waiting, theirs or mine: nothing can be asked of them.
    expect(stands(page({ otherGone: true }))).toBe("gone");
    expect(stands(page({ otherGone: true, closing: ask({ mine: false }) }))).toBe("gone");
    expect(stands(page({ otherGone: true, closing: ask({ mine: true }) }))).toBe("gone");
    // A hire over (closed, cancelled, or a word this build does not know) is none, whatever else the page says.
    for (const hire of ["done", "cancelled", null] as const) {
      expect(stands(page({ hire, otherGone: true, closing: ask() })), String(hire)).toBe("none");
    }
    const rule = SECTION.slice(SECTION.indexOf("HireCloseStands get _closeStands {"));
    expect(rule).toMatch(/if \(page == null \|\| page\.hire != ProjectHire\.hired\) return HireCloseStands\.none;\n\s+if \(page\.otherGone\) return HireCloseStands\.gone;/);
    expect(rule).toContain("return closing.mine ? HireCloseStands.mine : HireCloseStands.theirs;");
  });
});

/** Stand-in doors and hands that record every call, in order. */
function stage(answers: {
  page?: unknown[]; askClose?: unknown; withdraw?: unknown; accept?: unknown; openChat?: unknown; confirm?: boolean;
} = {}) {
  const calls: string[] = [];
  const said: Array<[string, string]> = [];
  const shown: MilestonesPage[] = [];
  const asked: string[] = [];
  const pages = [...(answers.page ?? [])];
  const ok = (data: unknown) => ({ ok: true as const, status: 200, data });
  const doors = {
    page: async (id: string) => (calls.push(`page ${id}`), (pages.shift() ?? ok(page())) as never),
    askClose: async (id: string) => (calls.push(`askClose ${id}`), (answers.askClose ?? ok(page({ closing: ask({ mine: true }) }))) as never),
    withdraw: async (id: string) => (calls.push(`withdraw ${id}`), (answers.withdraw ?? ok(page())) as never),
    accept: async (id: string, revision: number | null) => (calls.push(`accept ${id} r${revision}`), (answers.accept ?? ok(page({ hire: "done" }))) as never),
    openChat: async (to: unknown) => (calls.push(`openChat ${JSON.stringify(to)}`), (answers.openChat ?? ok({ id: "chat-new", created: true, otherId: "01a1aaaa-c0c0-7000-8000-000000000001" })) as never),
  };
  const hands = {
    confirm: async (w: { title: string; body: string }) => (calls.push("confirm"), asked.push(`${w.title} | ${w.body}`), answers.confirm ?? true),
    say: (text: string, tone: string) => { said.push([tone, text]); },
    show: (p: MilestonesPage) => { shown.push(p); },
    refresh: () => { calls.push("refresh"); },
    opened: (id: string) => { calls.push(`opened ${id}`); },
  };
  return { doors, hands, calls, said, shown, asked, ok };
}
const refused = (status: number, error: Record<string, unknown>) => ({ ok: false as const, status, error });
const TO = { otherUserId: "01a1aaaa-c0c0-7000-8000-000000000001", requestId: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b" };

describe("state 1's «تم إنجاز المشروع» (the app's _askCloseSteps)", () => {
  it("the page first, C1's warning naming a milestone not done, then the close asked and said at the top — never D6", async () => {
    const { askCloseSteps } = await import("@/components/me/hireCloseSteps");
    const { closeAskWords } = await import("@/lib/models/chatAbout");
    const read = page({ milestones: [milestone("التشطيب", "active")] });
    const s = stage({ page: [s0(read)] });
    expect(await askCloseSteps("chat-1", NAME, TO, s.doors, s.hands)).toBe("asked");
    expect(s.calls).toEqual(["page chat-1", "confirm", "askClose chat-1"]);
    const words = closeAskWords(read, NAME);
    expect(s.asked).toEqual([`${words.title} | ${words.body}`]);
    expect(s.asked[0]).toContain("«التشطيب»");
    expect(s.said).toEqual([["success", `تم إرسال طلب الإغلاق إلى ${NAME}`]]);
    expect(s.shown.at(-1)?.closing?.mine).toBe(true);
    // «تراجع»: nothing is sent.
    const back = stage({ confirm: false });
    expect(await askCloseSteps("chat-1", NAME, TO, back.doors, back.hands)).toBe("stopped");
    expect(back.calls).toEqual(["page chat-1", "confirm"]);
    expect(SECTION).toContain("if (!await confirmCloseAsk(context, page: page, otherName: approved.contractorName) || !mounted) return false;");
  });

  it("no chat yet: J2 by the contractor's account and the project opens it, the card keeps it, then the page and the ask", async () => {
    const { askCloseSteps } = await import("@/components/me/hireCloseSteps");
    const s = stage();
    expect(await askCloseSteps(null, NAME, TO, s.doors, s.hands)).toBe("asked");
    expect(s.calls).toEqual([`openChat ${JSON.stringify(TO)}`, "opened chat-new", "page chat-new", "confirm", "askClose chat-new"]);
    // J2's 404 naming no field: the contractor's account is gone — state 4, finished alone instead; no page read.
    const left = stage({ openChat: refused(404, { code: "not_found" }) });
    expect(await askCloseSteps(null, NAME, TO, left.doors, left.hands)).toBe("alone");
    expect(left.calls).toEqual([`openChat ${JSON.stringify(TO)}`]);
    // A project J2 does not hold (its 404 names `requestId`) is not taken for that: said, and nothing more.
    const project = stage({ openChat: refused(404, { code: "not_found", field: "requestId" }) });
    expect(await askCloseSteps(null, NAME, TO, project.doors, project.hands)).toBe("stopped");
    expect(project.calls).toHaveLength(1);
    expect(project.said.map(([tone]) => tone)).toEqual(["error"]);
    // A pair a block has closed (J2 names nobody): said as the block it is.
    const blocked = stage({ openChat: { ok: true, status: 200, data: { id: "c", created: false, otherId: null } } });
    expect(await askCloseSteps(null, NAME, TO, blocked.doors, blocked.hands)).toBe("stopped");
    expect(blocked.said).toEqual([["error", "لا يمكن التواصل مع هذا الحساب"]]);
    // Nobody to open it with: the app's line for a chat that could not be opened.
    const nobody = stage();
    expect(await askCloseSteps(null, NAME, null, nobody.doors, nobody.hands)).toBe("stopped");
    expect(nobody.said).toEqual([["error", "تعذر فتح المحادثة، حاول مرة أخرى"]]);
    expect(SECTION).toContain("error is ApiException && error.status == 404 && error.code == 'not_found' && error.extra['field'] == null;");
  });

  it("the page read first says what stands: a block, a hire over, the contractor gone, a close already waiting", async () => {
    const { askCloseSteps } = await import("@/components/me/hireCloseSteps");
    const { closeWaitsLine } = await import("@/lib/models/chatAbout");
    // The hire's chat answers 404 only once a block closed it: said as a block, which names neither side.
    const gone404 = stage({ page: [refused(404, { code: "not_found" })] });
    expect(await askCloseSteps("chat-1", NAME, TO, gone404.doors, gone404.hands)).toBe("stopped");
    expect(gone404.said).toEqual([["error", "لا يمكن التواصل مع هذا الحساب"]]);
    const network = stage({ page: [refused(0, { code: "network" })] });
    await askCloseSteps("chat-1", NAME, TO, network.doors, network.hands);
    expect(network.said[0][1]).not.toBe("لا يمكن التواصل مع هذا الحساب");
    // The hire ended elsewhere: the project read again, nothing asked.
    const over = stage({ page: [s0(page({ hire: "done" }))] });
    expect(await askCloseSteps("chat-1", NAME, TO, over.doors, over.hands)).toBe("stopped");
    expect(over.calls).toEqual(["page chat-1", "refresh"]);
    // The contractor left meanwhile: finished alone instead, with no question of C1's.
    const left = stage({ page: [s0(page({ otherGone: true }))] });
    expect(await askCloseSteps("chat-1", NAME, TO, left.doors, left.hands)).toBe("alone");
    expect(left.calls).toEqual(["page chat-1"]);
    // A close waits already: the card shows it, and says whose; nothing asked.
    const theirs = ask({ mine: false });
    const waits = stage({ page: [s0(page({ closing: theirs }))] });
    expect(await askCloseSteps("chat-1", NAME, TO, waits.doors, waits.hands)).toBe("stopped");
    expect(waits.calls).toEqual(["page chat-1"]);
    expect(waits.said).toEqual([["info", closeWaitsLine(theirs, NAME)]]);
    expect(waits.shown.map((p) => p.closing?.id)).toEqual(["ask-1"]);
  });

  it("a refused ask says its own sentence and reads the page again; not_live reads the project too", async () => {
    const { askCloseSteps } = await import("@/components/me/hireCloseSteps");
    const { MILESTONE_REASON_MESSAGES } = await import("@/lib/api/milestoneMessages");
    const s = stage({ askClose: refused(409, { code: "conflict", reason: "not_live" }), page: [s0(page()), s0(page({ hire: "done" }))] });
    expect(await askCloseSteps("chat-1", NAME, TO, s.doors, s.hands)).toBe("stopped");
    expect(s.calls).toEqual(["page chat-1", "confirm", "askClose chat-1", "refresh", "page chat-1"]);
    expect(s.said).toEqual([["error", MILESTONE_REASON_MESSAGES.not_live]]);
    expect(s.shown.at(-1)?.hire).toBe("done");
    const other = stage({ askClose: refused(409, { code: "conflict", reason: "other_gone" }) });
    await askCloseSteps("chat-1", NAME, TO, other.doors, other.hands);
    expect(other.calls).toEqual(["page chat-1", "confirm", "askClose chat-1", "page chat-1"]);
    expect(other.said).toEqual([["error", MILESTONE_REASON_MESSAGES.other_gone]]);
  });
});

describe("state 2's «سحب الطلب» and state 3's «تأكيد الإغلاق»", () => {
  it("my close taken back, «تم سحب طلب الإغلاق» at the top; a refusal says why and reads the page again", async () => {
    const { withdrawCloseSteps } = await import("@/components/me/hireCloseSteps");
    const s = stage();
    expect(await withdrawCloseSteps(ask({ id: "k9", mine: true }), "chat-1", s.doors, s.hands)).toBe(true);
    expect(s.calls).toEqual(["withdraw k9"]);
    expect(s.said).toEqual([["success", "تم سحب طلب الإغلاق"]]);
    const no = stage({ withdraw: refused(409, { code: "conflict", reason: "ask_settled" }) });
    expect(await withdrawCloseSteps(ask({ id: "k9", mine: true }), "chat-1", no.doors, no.hands)).toBe(false);
    expect(no.calls).toEqual(["withdraw k9", "page chat-1"]);
    expect(no.said).toEqual([["error", "سبق الرد على هذا الطلب، أو سُحب"]]);
  });

  it("their close: the page read first, C-a's warning from it, the answer naming the revision it read, the project read again", async () => {
    const { acceptCloseSteps } = await import("@/components/me/hireCloseSteps");
    const { confirmCloseWords } = await import("@/lib/models/projectMilestones");
    // The card drew revision 3; the contractor has revised it since: the answer names the one read now.
    const read = page({ closing: ask({ id: "k7", revision: 5 }), milestones: [milestone("السباكة", "active")] });
    const s = stage({ page: [s0(read)] });
    expect(await acceptCloseSteps("chat-1", s.doors, s.hands)).toBe(true);
    expect(s.calls).toEqual(["page chat-1", "confirm", "accept k7 r5", "refresh"]);
    const words = confirmCloseWords(read);
    expect(s.asked).toEqual([`${words.title} | ${words.body}`]);
    expect(s.asked[0]).toContain("«السباكة»");
    expect(SECTION).toContain("await _plans.answer(closing.id, accept: true, revision: closing.revision);");
    // «تراجع»: nothing answered.
    const back = stage({ page: [s0(read)], confirm: false });
    expect(await acceptCloseSteps("chat-1", back.doors, back.hands)).toBe(false);
    expect(back.calls).toEqual(["page chat-1", "confirm"]);
    // Taken back, mine after all, or the contractor gone since the card was drawn: the card shows what stands, nothing asked.
    for (const now of [page(), page({ closing: ask({ mine: true }) }), page({ otherGone: true, closing: ask() })]) {
      const moved = stage({ page: [s0(now)] });
      expect(await acceptCloseSteps("chat-1", moved.doors, moved.hands)).toBe(false);
      expect(moved.calls).toEqual(["page chat-1"]);
      expect(moved.shown).toEqual([now]);
    }
    // A revision the answer did not see is refused (`stale`): said, and the page read again.
    const stale = stage({ page: [s0(read), s0(page({ closing: ask({ id: "k7", revision: 6 }) }))], accept: refused(409, { code: "conflict", reason: "stale" }) });
    expect(await acceptCloseSteps("chat-1", stale.doors, stale.hands)).toBe(false);
    expect(stale.calls).toEqual(["page chat-1", "confirm", "accept k7 r5", "page chat-1"]);
    expect(stale.said).toEqual([["error", "تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ"]]);
    // The hire's chat closed by a block: said as one.
    const blocked = stage({ page: [refused(404, { code: "not_found" })] });
    expect(await acceptCloseSteps("chat-1", blocked.doors, blocked.hands)).toBe(false);
    expect(blocked.said).toEqual([["error", "لا يمكن التواصل مع هذا الحساب"]]);
  });
});

/** A page read that landed. */
function s0(p: MilestonesPage) {
  return { ok: true as const, status: 200, data: p };
}

describe("the card, drawn in each state", () => {
  const hire = (p: MilestonesPage | null, chatId: string | null = "chat-1") => ({
    contractorName: NAME, contractorId: null, chatId, page: p, projectSummary: "ترميم",
  });
  const draw = async (h: ReturnType<typeof hire> | null, children?: unknown) => {
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    return renderToStaticMarkup(createElement(CompleteProject, {
      customerPhone: "", customerName: "", serviceDate: "p-1", serviceDetails: "ترميم", contractorPhone: "", hire: h,
    }, children as never));
  };

  it("its title and line, and each state's buttons alone", async () => {
    const { hireCloseLine, HIRE_CLOSE_TITLE } = await import("@/lib/models/hireClose");
    const none = await draw(hire(null, null));
    expect(none).toContain('data-hire-close="none"');
    expect(none).toContain(HIRE_CLOSE_TITLE);
    expect(none).toContain(hireCloseLine({ stands: "none" }, NAME));
    const steps = (html: string) => [...html.matchAll(/data-hire-step="([a-z]+)"/g)].map((m) => m[1]);
    expect(steps(none)).toEqual(["ask"]);
    expect(steps(await draw(hire(page({ closing: ask({ mine: true }) }))))).toEqual(["withdraw"]);
    const theirs = await draw(hire(page({ closing: ask() })));
    expect(steps(theirs)).toEqual(["accept", "chat"]);
    expect(theirs).toContain('href="/me/chats/chat-1"');
    expect(theirs).toContain("تأكيد الإغلاق");
    expect(theirs).toContain("فتح المحادثة");
    const gone = await draw(hire(page({ otherGone: true, closing: ask() })));
    expect(steps(gone)).toEqual(["alone"]);
    expect(gone).toContain(hireCloseLine({ stands: "gone" }, NAME));
    // A hire the page says is over draws state 1's line, never a close's.
    expect(await draw(hire(page({ hire: "done", closing: ask() })))).toContain('data-hire-close="none"');
  });

  it("«إلغاء المشروع» inside the card, under its buttons; Firebase keeps its own card", async () => {
    const html = await draw(hire(null, null), createElement("button", { type: "button", "data-cancel": "" }, "إلغاء المشروع"));
    expect(html).toMatch(/<fieldset[^>]*><button type="button" data-cancel="">إلغاء المشروع<\/button><\/fieldset>/);
    expect(html.indexOf('data-hire-step="ask"')).toBeLessThan(html.indexOf("data-cancel"));
    const firebase = await draw(null);
    expect(firebase).toContain("تأكيد إنجاز المشروع");
    expect(firebase).not.toContain("data-hire-close");
  });
});

describe("state 4's «تم إنجاز المشروع», refused because the contractor can answer again (the app's _finishAlone, bd4a8a6f6)", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  /** D6 as the server answers it, through the site's own engine: every call recorded. */
  const d6 = (status: number, body: unknown) => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    }));
    return calls;
  };
  const finish = async () => (await import("@/components/offers/apiOffersEngine")).apiOffersEngine.complete(
    { customerPhone: "", id: "p-1", customerName: "" }, "ترميم", "",
  );
  const draw = async (p: MilestonesPage) => {
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    return renderToStaticMarkup(createElement(CompleteProject, {
      customerPhone: "", customerName: "", serviceDate: "p-1", serviceDetails: "ترميم", contractorPhone: "",
      hire: { contractorName: NAME, contractorId: null, chatId: "chat-1", page: p, projectSummary: "ترميم" },
    }));
  };
  const steps = (html: string) => [...html.matchAll(/data-hire-step="([a-z]+)"/g)].map((m) => m[1]);

  it("0491's close_by_both: the app's sentence, nothing completed, and the project read again with the hire's page", async () => {
    const { finishAloneSteps } = await import("@/components/me/hireCloseSteps");
    const sentence = literalAfter(dart("data/api/api_messages.dart"), "'close_by_both':");
    expect(sentence).toBe("يُغلق المشروع بموافقة المقاول: أرسل له طلب الإغلاق أولًا");
    const sent = d6(409, { error: { code: "conflict", reason: "close_by_both" } });
    const s = stage();
    expect(await finishAloneSteps(finish, s.hands)).toBe(false);
    expect(sent).toEqual(["POST /api/v1/requests/p-1/complete"]);
    expect(s.said).toEqual([["error", sentence]]);
    expect(s.calls).toEqual(["refresh"]);
    // The app reads the project, then the hire's page; the site's read again of the project reads that page in the same transaction
    // (offersFlow.test.ts: «the chat's page, read by that chat, in the project's one transaction»).
    const alone = SECTION.slice(SECTION.indexOf("Future<void> _finishAlone(ServiceApplication approved)"));
    expect(alone).toMatch(/writeFailureText\(_usersCubit\.lastRequestFailure, otherwise: 'تعذر تأكيد الإنجاز، حاول مرة أخرى'\)[^]*?await _refreshProject\(\);\n\s+if \(mounted\) await _readHirePage\(\);\n\s+return;/);
    // The card's «نعم، اكتمل» runs these steps over the build's engine, and a read again (left.refresh) is router.refresh().
    const card = readFileSync(join(__dirname, "..", "..", "components/me/CompleteProject.tsx"), "utf8");
    expect(card).toContain('await run("alone", (h) => finishAloneSteps(async () => (await loadOffersEngine()).complete(project, details, contractorPhone), h));');
    expect(card).toContain("if (left.refresh) router.refresh();");
  });

  it("the card drawn from the page read again is state 1 again: «تم إنجاز المشروع» sends the close request, never D6", async () => {
    const { hireCloseLine } = await import("@/lib/models/hireClose");
    // As the card was drawn: the contractor could not answer (a suspension), so «تم إنجاز المشروع» finished alone.
    const before = await draw(page({ otherGone: true }));
    expect(before).toContain('data-hire-close="gone"');
    expect(steps(before)).toEqual(["alone"]);
    // As the server says it now, the suspension lifted: state 1, its line, and its one step the close request.
    const after = await draw(page({ otherGone: false }));
    expect(after).toContain('data-hire-close="none"');
    expect(after).toContain(hireCloseLine({ stands: "none" }, NAME));
    expect(steps(after)).toEqual(["ask"]);
    // And that step asks the close of the contractor: the page first, then the ask, and D6 never called.
    const sent = d6(500, null);
    const s = stage();
    const { askCloseSteps } = await import("@/components/me/hireCloseSteps");
    expect(await askCloseSteps("chat-1", NAME, TO, s.doors, s.hands)).toBe("asked");
    expect(s.calls).toEqual(["page chat-1", "confirm", "askClose chat-1"]);
    expect(sent).toEqual([]);
  });

  it("landed: the project read again, nothing said; refused otherwise: its own sentence; the engine missing: the app's line, no read", async () => {
    const { finishAloneSteps } = await import("@/components/me/hireCloseSteps");
    const { COMPLETE_FAILED } = await import("@/components/offers/apiOffersEngine");
    d6(200, { status: "completed" });
    const landed = stage();
    expect(await finishAloneSteps(finish, landed.hands)).toBe(true);
    expect(landed.calls).toEqual(["refresh"]);
    expect(landed.said).toEqual([]);
    d6(409, { error: { code: "conflict", reason: "plan_unpaid" } });
    const unpaid = stage();
    expect(await finishAloneSteps(finish, unpaid.hands)).toBe(false);
    expect(unpaid.said).toEqual([["error", literalAfter(dart("data/api/api_messages.dart"), "'plan_unpaid':")]]);
    expect(unpaid.calls).toEqual(["refresh"]);
    const missing = stage();
    expect(await finishAloneSteps(async () => { throw new Error("chunk"); }, missing.hands)).toBe(false);
    expect(missing.said).toEqual([["error", COMPLETE_FAILED]]);
    expect(missing.calls).toEqual([]);
  });
});

describe("once the hire has ended, and the review of the contractor (the app's _completionCard, _mayReview, _openReviewComposer)", () => {
  const may = { written: false, mayWrite: true };
  const written = { written: true, mayWrite: false };
  const takenDown = { written: false, mayWrite: false };

  it("the titles, the lines and the button, the app's word for word", async () => {
    const m = await import("@/lib/models/hireClose");
    const { RATE_THANKS } = await import("@/lib/models/chatAbout");
    const { CANCEL_PROJECT_DONE } = await import("@/components/me/CancelProject");
    expect(m.HIRE_ENDED_TITLE.completed).toBe(literalAfter(SECTION, "completed\n                      ?"));
    expect(SECTION).toContain("const String kCancelProjectDone = 'تم إلغاء المشروع';");
    expect(m.HIRE_ENDED_TITLE.cancelled).toBe(literalAfter(SECTION, "const String kCancelProjectDone ="));
    expect(m.HIRE_ENDED_TITLE.cancelled).toBe(CANCEL_PROJECT_DONE);
    const ended = SECTION.slice(SECTION.indexOf("            ended\n                ? (_review?.written ?? false)"));
    const line = (marker: string) => literalAfter(ended, marker).replaceAll("$name", NAME);
    expect(m.hireEndedLine("completed", NAME, written)).toBe(line("? (_review?.written ?? false)\n                    ?"));
    expect(m.hireEndedLine("cancelled", NAME, written)).toBe(line("? (_review?.written ?? false)\n                    ?"));
    expect(m.hireEndedLine("completed", NAME, may)).toBe(line(": _mayReview(approved)\n                        ?"));
    expect(m.hireEndedLine("cancelled", NAME, may)).toBe(`كيف كان أداء ${NAME}؟ تقييمك يساعد غيرك على الاختيار.`);
    for (const r of [null, takenDown]) {
      expect(m.hireEndedLine("completed", NAME, r)).toBe(line(": completed\n                            ?"));
      expect(m.hireEndedLine("cancelled", NAME, r)).toBe(line(": completed\n                            ? 'تم تسجيل إنجاز المشروع مع $name.'\n                            :"));
    }
    expect(m.RATE_CONTRACTOR).toBe(literalAfter(SECTION, "icon: Icon(Icons.rate_review_outlined, size: 17.r),\n                label: Text("));
    expect(SECTION).toContain(`content: Text('${RATE_THANKS}')`);
  });

  it("the rules: the composer offered only while nothing is written and the store says one may be; ended only done, or closed with a cancel; the account handed on only while offered", async () => {
    const m = await import("@/lib/models/hireClose");
    expect([null, may, written, takenDown, { written: true, mayWrite: true }].map(m.mayReview)).toEqual([false, true, false, false, false]);
    expect(SECTION).toContain("_canReview(approved) && !(_review?.written ?? false) && (_review?.mayWrite ?? false);");
    expect([
      { status: "completed" }, { status: "closed", cancelled: true }, { status: "closed", cancelled: false }, { status: "closed" },
      { status: "inProgress", cancelled: true }, { status: "open" },
    ].map(m.projectEndedOf)).toEqual(["completed", "cancelled", null, null, null, null]);
    expect(dart("data/models/asked_service_model.dart")).toContain("bool get isCancelled => status == AskedServiceStatus.closed && cancelledAt.isNotEmpty;");
    expect(m.reviewOnCard(may, "acc-1")).toEqual({ ...may, account: "acc-1" });
    expect(m.reviewOnCard(may, "")).toEqual({ ...may, account: null });
    expect([written, takenDown].map((r) => m.reviewOnCard(r, "acc-1"))).toEqual([{ ...written, account: null }, { ...takenDown, account: null }]);
    expect([m.reviewOnCard(null, "acc-1"), m.reviewOnCard(undefined, "acc-1")]).toEqual([null, null]);
  });

  it("the door: opens only while offered and no send is out; filed, written for good; refused, closed with the standing kept", async () => {
    const { reviewDoorAfter: after } = await import("@/lib/models/hireClose");
    const door = (standing: { written: boolean; mayWrite: boolean } | null, open = false, sending = false) => ({ standing, open, sending });
    expect(after(door(may), "open")).toEqual(door(may, true));
    expect([after(door(written), "open"), after(door(null), "open"), after(door(may, false, true), "open")])
      .toEqual([door(written), door(null), door(may, false, true)]);
    expect(after(door(may, true), "close")).toEqual(door(may));
    expect(after(door(may, true), "sending")).toEqual(door(may, true, true));
    expect(after(door(may, false, true), "settled")).toEqual(door(may));
    expect(after(door(may, true, true), "reviewed")).toEqual(door(written, false, true));
    expect(after(door(may, true), "refused")).toEqual(door(may));
  });

  it("the box opens by itself once a step of the card finished the project: the app's _openReviewComposer after _finishAlone and _acceptCloseFromCard", async () => {
    const { reviewDoorFirst: first, reviewOpensAfter } = await import("@/lib/models/hireClose");
    /** A method of the section's state, up to its closing brace. */
    const method = (name: string) => {
      const at = SECTION.indexOf(`Future<void> ${name}(`);
      expect(at, name).toBeGreaterThan(-1);
      return SECTION.slice(at, SECTION.indexOf("\n  }\n", at));
    };
    const opens = (name: string) => method(name).includes("await _openReviewComposer(approved);");
    expect(["_finishAlone", "_acceptCloseFromCard", "_askCloseFromCard", "_withdrawCloseFromCard", "_confirmCancel"].map(opens))
      .toEqual([true, true, false, false, false]);
    expect((["alone", "accept", "ask", "withdraw"] as const).map(reviewOpensAfter)).toEqual([true, true, false, false]);
    // Open from the first draw only when asked AND the composer is offered: one may be written, and the account is named.
    const offered = { ...may, account: "acc-1" };
    const shut = (standing: unknown) => ({ standing, open: false, sending: false });
    expect(first(offered, true)).toEqual({ standing: offered, open: true, sending: false });
    expect(first(offered, false)).toEqual(shut(offered));
    expect(first({ ...may, account: null }, true)).toEqual(shut({ ...may, account: null }));
    expect(first({ ...written, account: "acc-1" }, true)).toEqual(shut({ ...written, account: "acc-1" }));
    expect(first(null, true)).toEqual(shut(null));
    // The card asks for it when such a step lands, and the ended card it turns into after the read again opens with it.
    const card = readFileSync(join(__dirname, "..", "..", "components/me/CompleteProject.tsx"), "utf8");
    expect(card).toMatch(/if \(!done\) return settle\(\);\n\s+if \(reviewOpensAfter\(step\)\) onFinished\?\.\(\);/);
    expect(card).toContain("onFinished={() => setRateNext(true)}");
    expect(card).toContain("<HireEndedCard ended={hire.ended} projectId={serviceDate} hire={hire} rateFirst={rateNext} />");
    expect(card).toContain("const [door, act] = useReviewDoor(hire.review ?? null, rateFirst);");
    expect(card).toContain("useState<ReviewDoor>(() => reviewDoorFirst(review, asked))");
  });

  it("the card once ended: its title and line, «قيّم المقاول» only while offered, and no step and no cancel", async () => {
    const { CompleteProject } = await import("@/components/me/CompleteProject");
    const m = await import("@/lib/models/hireClose");
    const draw = (ended: "completed" | "cancelled" | null, review: unknown, children?: unknown) => renderToStaticMarkup(createElement(CompleteProject, {
      customerPhone: "", customerName: "", serviceDate: "p-1", serviceDetails: "ترميم", contractorPhone: "",
      hire: { contractorName: NAME, contractorId: null, chatId: null, page: null, projectSummary: "ترميم", ended, review: review as never },
    }, children as never));
    const steps = (html: string) => [...html.matchAll(/data-hire-step="([a-z]+)"/g)].map((x) => x[1]);
    for (const ended of ["completed", "cancelled"] as const) {
      const offered = draw(ended, { ...may, account: "acc-1" }, createElement("button", { "data-cancel": "" }, "إلغاء المشروع"));
      expect(offered).toContain(`data-hire-ended="${ended}"`);
      expect(offered).toContain(m.HIRE_ENDED_TITLE[ended]);
      expect(offered).toContain(m.hireEndedLine(ended, NAME, may));
      expect(steps(offered)).toEqual(["review"]);
      expect(offered).toContain(m.RATE_CONTRACTOR);
      expect(offered).not.toContain("data-cancel");
      // The account still held but the standing written (a review filed here, before the page is read again): no button.
      for (const r of [{ ...written, account: null }, { ...takenDown, account: null }, null, { ...written, account: "acc-1" }]) {
        const html = draw(ended, r);
        expect(steps(html), JSON.stringify(r)).toEqual([]);
        expect(html).toContain(m.hireEndedLine(ended, NAME, r));
      }
    }
    // While the work is under way: state 1's line carries the invitation, and «قيّم المقاول» follows the cancel.
    const under = draw(null, { ...may, account: "acc-1" }, createElement("button", { "data-cancel": "" }, "إلغاء المشروع"));
    expect(under).toContain(m.hireCloseLine({ stands: "none" }, NAME, may));
    expect(steps(under)).toEqual(["ask", "review"]);
    expect(under.indexOf("data-cancel")).toBeLessThan(under.indexOf('data-hire-step="review"'));
    expect(SECTION.indexOf("kCancelProjectButton,")).toBeLessThan(SECTION.indexOf("onPressed: () => _openReviewComposer(approved),"));
  });
});
