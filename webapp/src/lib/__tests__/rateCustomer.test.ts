// منصة مقاولون — «قيّم العميل» on a project's own page (C2): the hired contractor rates the customer once the project is
// done or cancelled, as the app's card does (applications_section.dart's _partyReviewCard, agreed with the app's lane
// word for word). Asked in the browser, of the approved contractor alone: D10 and D12 as the schedule's door asks them,
// shared with it, then F5; filed through F4. A guest, the customer and anybody else are asked nothing new.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5c";
type R = { ok: true; status: number; data: Record<string, unknown> } | { ok: false; status: number; error: { code: string; reason?: string } };
const ok = (data: Record<string, unknown> = {}): R => ({ ok: true, status: 200, data });
const no = (status: number, code: string): R => ({ ok: false, status, error: { code } });
const REVIEW = { id: "01a16801-0000-7000-8000-000000000001", rate: 4, body: "تعامل راقٍ", reply: null, repliedAt: null, writtenAt: "2026-11-10T08:00:00.000Z", raterName: "مقاول", legacy: false, criteria: {} };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => { vi.unstubAllGlobals(); });

describe("the card's words", () => {
  it("the app's, each held to its Dart", async () => {
    const card = await import("@/components/RateCustomerCard");
    const plan = await import("@/components/me/PlanCompletionCard");
    const { SIGN_IN_MESSAGES } = await import("@/lib/api/messages");
    const widgets = repo("mobile-app/lib/ui/widgets/reviews/review_widgets.dart");
    expect(widgets).toContain(`const String kRateCustomerTitle = '${card.RATE_CUSTOMER_TITLE}';`);
    expect(widgets).toContain(`const String kRateCustomerCompletedBody = '${card.RATE_CUSTOMER_DONE}';`);
    expect(widgets).toContain(`const String kRateCustomerCancelledBody = '${card.RATE_CUSTOMER_CANCELLED}';`);
    expect(widgets).toContain(`const String kRateCustomerHint = '${plan.RATING_HINT_FOR_CONTRACTOR}';`);
    expect(widgets).toContain(`const String kRateCustomerNote = '${plan.RATING_FINAL}';`);
    expect(widgets).toContain(`const String kRateCustomerSend = '${plan.RATING_SEND}';`);
    expect(widgets).toContain(`const String kRateCustomerDone = '${plan.RATED_CUSTOMER}';`);
    expect(widgets).toContain(`const String kRateCustomerAlready = '${card.RATE_CUSTOMER_ALREADY}';`);
    // The button is the title's words (the app's label: Text(kRateCustomerTitle, …)).
    expect(card.RATE_CUSTOMER_OPEN).toBe(card.RATE_CUSTOMER_TITLE);
    const section = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(section).toContain("label: Text(kRateCustomerTitle,");
    expect(section).toContain(`const SnackBar(content: Text('${card.RATE_NOT_FILED}'))`);
    // F4's code in the API's table too, the app's kApiMessages' sentence (apiMessages.test.ts holds the table to it).
    expect(SIGN_IN_MESSAGES.already_reviewed).toBe(card.RATE_CUSTOMER_ALREADY);
  });

  it("the sentence for how the project ended", async () => {
    const { rateCustomerLine, RATE_CUSTOMER_DONE, RATE_CUSTOMER_CANCELLED } = await import("@/components/RateCustomerCard");
    expect(rateCustomerLine("completed")).toBe(RATE_CUSTOMER_DONE);
    expect(rateCustomerLine("closed")).toBe(RATE_CUSTOMER_CANCELLED);
    expect(repo("mobile-app/lib/ui/widgets/applications_section.dart"))
      .toContain("widget.askedService.isCompleted ? kRateCustomerCompletedBody : kRateCustomerCancelledBody,");
  });
});

describe("whom it asks, and what F5 says to draw", () => {
  it("F5's answer: a review on record thanks; none that may be written asks; anything else draws nothing", async () => {
    const { standingFrom } = await import("@/components/RateCustomerCard");
    expect(standingFrom(ok({ review: REVIEW, canReview: false }) as never)).toBe("rated");
    expect(standingFrom(ok({ review: null, canReview: true }) as never)).toBe("owed");
    expect(standingFrom(ok({ review: null, canReview: false }) as never)).toBeNull();
    for (const r of [no(404, "not_found"), no(401, "unauthenticated"), no(0, "network"), no(500, "internal")]) {
      expect(standingFrom(r as never), r.ok ? "" : r.error.code).toBeNull();
    }
  });

  it("F5 for the approved contractor alone: the customer, and a visitor with no approved quote, are asked nothing more", async () => {
    const { customerStanding } = await import("@/components/RateCustomerCard");
    const asked: string[] = [];
    const mine = (r: R) => async (p: string) => { asked.push(`F5 ${p}`); return r as never; };
    expect(await customerStanding(P, async () => ({ side: "customer", quotedTotal: 0 }), mine(ok({ review: null, canReview: true })))).toBeNull();
    expect(await customerStanding(P, async () => null, mine(ok({ review: null, canReview: true })))).toBeNull();
    expect(asked).toEqual([]);
    const contractor = async () => ({ side: "contractor" as const, quotedTotal: 15000 });
    expect(await customerStanding(P, contractor, mine(ok({ review: null, canReview: true })))).toBe("owed");
    expect(await customerStanding(P, contractor, mine(ok({ review: REVIEW, canReview: false })))).toBe("rated");
    expect(await customerStanding(P, contractor, mine(no(404, "not_found")))).toBeNull();
    expect(asked).toEqual([`F5 ${P}`, `F5 ${P}`, `F5 ${P}`]);
  });

  it("the reads it sends, signed and past the browser's cache: D10, D12, then F5; the door's ask shares the first two", async () => {
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}${init?.cache ? ` (${init.cache})` : ""}`);
      if (url === `/api/v1/requests/${P}/applications/me`) return json(200, { status: "approved", price: 15000 });
      if (url === `/api/v1/requests/${P}/reviews/mine`) return json(200, { review: null, canReview: true });
      return json(404, { error: { code: "not_found" } });
    }));
    vi.resetModules();
    const { customerStanding } = await import("@/components/RateCustomerCard");
    const { planSideShared } = await import("@/components/PlanEntry");
    const [door, standing] = await Promise.all([planSideShared(P), customerStanding(P)]);
    expect(door).toEqual({ side: "contractor", quotedTotal: 15000 });
    expect(standing).toBe("owed");
    expect(calls).toEqual([
      `GET /api/v1/me/requests/${P} (no-store)`,
      `GET /api/v1/requests/${P}/applications/me`,
      `GET /api/v1/requests/${P}/reviews/mine (no-store)`,
    ]);
    // Asked again once the first answered: afresh, nothing kept.
    calls.length = 0;
    expect(await customerStanding(P)).toBe("owed");
    expect(calls).toHaveLength(3);
  });

  it("F5 is sent signed or not at all: with the mark gone, nothing goes", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const fetcher = vi.fn(async () => json(200, { review: null, canReview: true }));
    vi.stubGlobal("fetch", fetcher);
    vi.resetModules();
    const { myCounterpartyReview } = await import("@/lib/api/reviews");
    const r = await myCounterpartyReview(P);
    expect(r).toEqual({ ok: false, status: 401, error: { code: "unauthenticated" } });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("the send", () => {
  it("F4 with the stars and the words, and what each answer says", async () => {
    const { sendRating, RATE_CUSTOMER_ALREADY, RATE_NOT_FILED } = await import("@/components/RateCustomerCard");
    const { apiMessage } = await import("@/lib/api/messages");
    const sent: unknown[] = [];
    const rate = (r: R | Error) => async (p: string, stars: number, body?: string) => {
      sent.push([p, stars, body]);
      if (r instanceof Error) throw r;
      return r as never;
    };
    expect(await sendRating(P, 4, "تعامل راقٍ", rate(ok({ id: REVIEW.id })))).toEqual({ ok: true });
    expect(sent).toEqual([[P, 4, "تعامل راقٍ"]]);
    expect(await sendRating(P, 4, "", rate(no(409, "already_reviewed")))).toEqual({ ok: false, already: true, message: RATE_CUSTOMER_ALREADY });
    for (const code of ["not_hired", "validation_failed", "unauthenticated", "network", "rate_limited"]) {
      expect(await sendRating(P, 4, "", rate(no(400, code))), code).toEqual({ ok: false, already: false, message: apiMessage({ code }) });
    }
    expect(await sendRating(P, 4, "", rate(new Error("broken")))).toEqual({ ok: false, already: false, message: RATE_NOT_FILED });
  });

  it("what F4 receives from the browser: the project, the rate, and the words only when there are any", async () => {
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    const calls: { url: string; method?: string; body?: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return json(201, { id: REVIEW.id });
    }));
    vi.resetModules();
    const { sendRating } = await import("@/components/RateCustomerCard");
    expect(await sendRating(P, 5, "  ممتاز  ")).toEqual({ ok: true });
    expect(await sendRating(P, 3, "   ")).toEqual({ ok: true });
    expect(calls).toEqual([
      { url: `/api/v1/requests/${P}/reviews`, method: "POST", body: { rate: 5, body: "ممتاز" } },
      { url: `/api/v1/requests/${P}/reviews`, method: "POST", body: { rate: 3 } },
    ]);
  });

  it("after it: filed thanks; already on record says so and draws what F5 now says; any other refusal keeps the ask", async () => {
    const { afterSend, RATE_CUSTOMER_ALREADY } = await import("@/components/RateCustomerCard");
    const reasked: string[] = [];
    const reask = (r: R) => async (p: string) => { reasked.push(p); return r as never; };
    expect(await afterSend(P, { ok: true }, reask(ok({ review: null, canReview: true })))).toEqual({ standing: "rated" });
    expect(await afterSend(P, { ok: false, already: false, message: "x" }, reask(ok({ review: null, canReview: true })))).toEqual({ error: "x" });
    expect(reasked).toEqual([]);
    const already = { ok: false as const, already: true, message: RATE_CUSTOMER_ALREADY };
    expect(await afterSend(P, already, reask(ok({ review: REVIEW, canReview: false })))).toEqual({ notice: RATE_CUSTOMER_ALREADY, standing: "rated" });
    expect(await afterSend(P, already, reask(no(0, "network")))).toEqual({ notice: RATE_CUSTOMER_ALREADY, standing: null });
    expect(reasked).toEqual([P, P]);
  });
});

describe("what it draws", () => {
  const view = async (over: Record<string, unknown>) => {
    const { RateCustomerView } = await import("@/components/RateCustomerCard");
    return renderToStaticMarkup(createElement(RateCustomerView, {
      status: "completed", standing: "owed", open: false, busy: false, notice: null, error: null, onOpen: () => {}, onRate: () => {}, ...over,
    } as never));
  };

  it("owed: the title, the sentence for how it ended, and the button; the stars only once it is pressed", async () => {
    const card = await import("@/components/RateCustomerCard");
    const plan = await import("@/components/me/PlanCompletionCard");
    const done = await view({});
    expect(done).toContain(`<h2 class="font-bold">${card.RATE_CUSTOMER_TITLE}</h2>`);
    expect(done).toContain(card.RATE_CUSTOMER_DONE);
    expect(done).toContain(`>${card.RATE_CUSTOMER_OPEN}</button>`);
    expect(done).not.toContain(plan.RATING_SEND);
    expect(done).not.toContain("<textarea");
    expect(await view({ status: "closed" })).toContain(card.RATE_CUSTOMER_CANCELLED);
    const open = await view({ open: true });
    expect(open).toContain(`placeholder="${plan.RATING_HINT_FOR_CONTRACTOR}"`);
    expect(open).toContain(plan.RATING_FINAL);
    expect(open).toMatch(new RegExp(`<button type="submit" disabled="" [^>]*>${plan.RATING_SEND}</button>`));
    expect(open.match(/aria-pressed="false"/g)).toHaveLength(5);
    expect(open).not.toContain(`>${card.RATE_CUSTOMER_OPEN}</button>`);
    expect(await view({ open: true, error: "رفض" })).toContain('<p role="alert" class="text-sm text-red-600">رفض</p>');
  });

  it("rated: the one line, no title, no stars, nothing read back", async () => {
    const card = await import("@/components/RateCustomerCard");
    const plan = await import("@/components/me/PlanCompletionCard");
    const rated = await view({ standing: "rated" });
    expect(rated).toContain(`<p role="status" class="text-sm leading-relaxed">${plan.RATED_CUSTOMER}</p>`);
    expect(rated).not.toContain(card.RATE_CUSTOMER_TITLE);
    expect(rated).not.toContain("<button");
    expect(rated).not.toContain(REVIEW.body);
    const already = await view({ standing: "rated", notice: card.RATE_CUSTOMER_ALREADY });
    expect(already).toContain(card.RATE_CUSTOMER_ALREADY);
    expect(already).toContain(plan.RATED_CUSTOMER);
  });

  it("nothing for no standing; a notice left alone when F5 could not say", async () => {
    const card = await import("@/components/RateCustomerCard");
    expect(await view({ standing: null })).toBe("");
    const left = await view({ standing: null, notice: card.RATE_CUSTOMER_ALREADY });
    expect(left).toContain(card.RATE_CUSTOMER_ALREADY);
    expect(left).not.toContain(card.RATE_CUSTOMER_TITLE);
  });

  it("the cached page carries no card: a guest's render, and the server's, draw nothing", async () => {
    const { RateCustomerCard } = await import("@/components/RateCustomerCard");
    expect(renderToStaticMarkup(createElement(RateCustomerCard, { requestId: P, status: "completed" }))).toBe("");
    const src = read("components/RateCustomerCard.tsx");
    expect(src.split("\n")[3]).toBe('"use client";');
    expect(src).toContain("useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false)");
    expect(src).toContain("return marked ? <Asked key={requestId} requestId={requestId} status={status} /> : null;");
  });

  it("on the project's page, on the new backend, done or closed, under the schedule's door, once", () => {
    const page = read("app/requests/[slug]/page.tsx");
    const door = page.indexOf("<PlanEntry requestId={request.quoteKey} />");
    const guard = page.indexOf(`{signIn === "api" && request.quoteKey && (request.status === "completed" || request.status === "closed") && (
            <RateCustomerCard requestId={request.quoteKey} status={request.status} />
          )}`);
    expect(door).toBeGreaterThan(0);
    expect(guard).toBeGreaterThan(door);
    expect(page.match(/<RateCustomerCard /g)).toHaveLength(1);
    // The app asks on the same rule: an approved quote, on a project done, or closed under it (_visitsOver).
    const section = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(section).toContain("bool get _partyReviewDue => _mine != null && _mine!.isApproved && _visitsOver(_mine!);");
    expect(section).toContain("return p.isCompleted || (offer.isApproved && p.status == AskedServiceStatus.closed);");
  });
});
