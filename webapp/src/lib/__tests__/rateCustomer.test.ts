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
    const box = await import("@/lib/models/reviewCompose");
    const { SIGN_IN_MESSAGES } = await import("@/lib/api/messages");
    const widgets = repo("mobile-app/lib/ui/widgets/reviews/review_widgets.dart");
    expect(widgets).toContain(`const String kRateCustomerTitle = '${card.RATE_CUSTOMER_TITLE}';`);
    expect(widgets).toContain(`const String kRateCustomerCompletedBody = '${card.RATE_CUSTOMER_DONE}';`);
    expect(widgets).toContain(`const String kRateCustomerCancelledBody = '${card.RATE_CUSTOMER_CANCELLED}';`);
    expect(widgets).toContain(`const String kRateCustomerHint = '${box.RATING_HINT_FOR_CONTRACTOR}';`);
    expect(widgets).toContain(`const String kRateCustomerNote = '${box.RATING_FINAL}';`);
    expect(widgets).toContain(`const String kRateCustomerSend = '${box.REVIEW_COPY.send}';`);
    expect(widgets).toContain(`const String kRateCustomerDone = '${plan.RATED_CUSTOMER}';`);
    expect(widgets).toContain(`const String kRateCustomerAlready = '${card.RATE_CUSTOMER_ALREADY}';`);
    // The button is the title's words (the app's label: Text(kRateCustomerTitle, …)).
    expect(card.RATE_CUSTOMER_OPEN).toBe(card.RATE_CUSTOMER_TITLE);
    const section = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(section).toContain("label: Text(kRateCustomerTitle,");
    // A failed send is said in the box now, not by a snack under it (the ratings audit, 16 Nov 2026: c681900d).
    expect(widgets).toContain(`const String kRateSendFailed = '${card.RATE_NOT_FILED}';`);
    expect(section).toContain("onSend: (RateModel r) => outcome.send(() => _usersCubit.reviewParty(widget.askedService, r)),");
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
    expect(await sendRating(P, 4, "", rate(no(409, "already_reviewed")))).toEqual({ ok: false, already: true, again: false, message: RATE_CUSTOMER_ALREADY });
    // Refused by name: no other try can land.
    for (const [status, code] of [[400, "not_hired"], [400, "validation_failed"], [401, "unauthenticated"], [404, "not_found"], [403, "forbidden"]] as const) {
      expect(await sendRating(P, 4, "", rate(no(status, code))), code).toEqual({ ok: false, already: false, again: false, message: apiMessage({ code }) });
    }
    // Worth another try (api_client.dart's sendMayBeTriedAgain): no answer, the server's own fault, a send too soon.
    for (const [status, code] of [[0, "network"], [500, "internal"], [503, "unavailable"], [429, "rate_limited"]] as const) {
      expect(await sendRating(P, 4, "", rate(no(status, code))), code).toEqual({ ok: false, already: false, again: true, message: apiMessage({ code }) });
    }
    expect(await sendRating(P, 4, "", rate(new Error("broken")))).toEqual({ ok: false, already: false, again: true, message: RATE_NOT_FILED });
    expect(repo("mobile-app/lib/data/api/api_client.dart")).toContain(
      "error is! ApiException || error.isNetwork || error.status >= 500 || error.code == 'rate_limited';");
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
    // The customer's scores ride with it by the names the server's enum gives them (0505), none when none is scored; the words
    // past 400 code points are cut, an emoji counting one.
    const rate = undefined;
    expect(await sendRating(P, 4, "", rate, { paymentCommitment: 5, responsiveness: 3 })).toEqual({ ok: true });
    expect(await sendRating(P, 4, "م".repeat(399) + "😀" + "زائد", rate, {})).toEqual({ ok: true });
    expect(calls).toEqual([
      { url: `/api/v1/requests/${P}/reviews`, method: "POST", body: { rate: 5, body: "ممتاز" } },
      { url: `/api/v1/requests/${P}/reviews`, method: "POST", body: { rate: 3 } },
      { url: `/api/v1/requests/${P}/reviews`, method: "POST", body: { rate: 4, criteria: { paymentCommitment: 5, responsiveness: 3 } } },
      { url: `/api/v1/requests/${P}/reviews`, method: "POST", body: { rate: 4, body: "م".repeat(399) + "😀" } },
    ]);
    // The app's body for it (partyReviewToApi): the stars, the words when there are any, each criterion by its name.
    expect(repo("mobile-app/lib/data/api/reviews_api.dart")).toContain(
      "      if (review.criteria.isNotEmpty)\n        'criteria': <String, dynamic>{\n          for (final MapEntry<ReviewCriterion, double> e in review.criteria.entries) e.key.name: e.value,");
  });

  it("after it: filed thanks; worth another try, said in the box; a refusal by name closes the box; already on record closes it and draws what F5 now says", async () => {
    const { afterSend, RATE_CUSTOMER_ALREADY } = await import("@/components/RateCustomerCard");
    const reasked: string[] = [];
    const reask = (r: R) => async (p: string) => { reasked.push(p); return r as never; };
    expect(await afterSend(P, { ok: true }, reask(ok({ review: null, canReview: true })))).toEqual({ standing: "rated" });
    expect(await afterSend(P, { ok: false, already: false, again: true, message: "x" }, reask(ok({ review: null, canReview: true })))).toEqual({ error: "x" });
    expect(await afterSend(P, { ok: false, already: false, again: false, message: "y" }, reask(ok({ review: null, canReview: true })))).toEqual({ notice: "y", closed: true });
    expect(reasked).toEqual([]);
    const already = { ok: false as const, already: true, again: false, message: RATE_CUSTOMER_ALREADY };
    expect(await afterSend(P, already, reask(ok({ review: REVIEW, canReview: false })))).toEqual({ notice: RATE_CUSTOMER_ALREADY, closed: true, standing: "rated" });
    expect(await afterSend(P, already, reask(no(0, "network")))).toEqual({ notice: RATE_CUSTOMER_ALREADY, closed: true, standing: null });
    expect(reasked).toEqual([P, P]);
    // The app's: a refusal by name is said once the box is closed; a failure worth another try is the box's to say.
    const widgets = repo("mobile-app/lib/ui/widgets/reviews/review_widgets.dart");
    expect(widgets).toContain("if (sendMayBeTriedAgain(e)) return apiMessage(e);\n      refused = apiMessage(e);\n      return null;");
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
    const box = await import("@/lib/models/reviewCompose");
    const done = await view({});
    expect(done).toContain(`<h2 class="font-bold">${card.RATE_CUSTOMER_TITLE}</h2>`);
    expect(done).toContain(card.RATE_CUSTOMER_DONE);
    expect(done).toContain(`>${card.RATE_CUSTOMER_OPEN}</button>`);
    expect(done).not.toContain(box.REVIEW_COPY.send);
    expect(done).not.toContain("<textarea");
    expect(await view({ status: "closed" })).toContain(card.RATE_CUSTOMER_CANCELLED);
    const open = await view({ open: true });
    expect(open).toContain(`placeholder="${box.RATING_HINT_FOR_CONTRACTOR}"`);
    expect(open).toContain(box.RATING_FINAL);
    // «أرسل التقييم» is not grey for want of a star (the app's is not, 00a3833af): it says what is missing, in the box.
    expect(open).toMatch(new RegExp(`<button type="submit" [^>]*><span data-send-face="idle"[^>]*>${box.REVIEW_COPY.send}</span></button>`));
    expect(open).not.toMatch(/<button type="submit" disabled/);
    // Five stars, and the customer's four criteria of five each (customerRatingBox.test.ts drives them).
    expect(open.match(/aria-pressed="false"/g)).toHaveLength(5 + 5 * 4);
    expect(open).not.toContain(`>${card.RATE_CUSTOMER_OPEN}</button>`);
    // A failure inside the box, above its button; «جارٍ الإرسال…» while the send is out, the button off.
    const failed = await view({ open: true, error: "رفض" });
    expect(failed).toMatch(/<p role="alert" class="[^"]*"[^>]*>رفض<\/p><button type="submit"/);
    const out = await view({ open: true, busy: true });
    expect(out).toMatch(/<button type="submit" disabled="" aria-busy="true"[^>]*><span data-send-face="sending"[^>]*><svg[\s\S]*?<\/svg>جارٍ الإرسال…<\/span><\/button>/);
    expect(out).toContain('readOnly=""');
  });

  it("rated: the one line, no title, no stars, nothing read back", async () => {
    const card = await import("@/components/RateCustomerCard");
    const plan = await import("@/components/me/PlanCompletionCard");
    const rated = await view({ standing: "rated" });
    // The thanks, behind the ✓ a taken send leaves.
    expect(rated).toMatch(new RegExp(`<p role="status" class="[^"]*"><span aria-hidden="true"[^>]*><svg[\\s\\S]*?</svg></span>${plan.RATED_CUSTOMER}</p>`));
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
    expect(src).toContain("return marked ? <Asked key={requestId} requestId={requestId} status={status} customerName={customerName} projectSummary={projectSummary} /> : null;");
  });

  it("not on the project's page any more: design F draws the contractor's own quote, and its «قيّم العميل», on «عرضي على هذا المشروع»", () => {
    const page = read("app/requests/[slug]/page.tsx");
    expect(page).not.toContain("RateCustomerCard");
    // The app's project page hands the section `drawsMyQuote: false`: the card under the contractor's quote is not drawn there.
    // The page builds the section ONCE (f6239dfca: `final Widget section = ApplicationsSection(…)`), and places it at the top for
    // the customer and where it always was for everyone else, so the one argument holds for both.
    const projectPage = repo("mobile-app/lib/ui/pages/full_asked_service_page.dart");
    expect(projectPage).toContain("    final Widget section = ApplicationsSection(\n");
    expect(projectPage).toContain("      drawsMyQuote: false,\n      readsAgain: _sectionReads,");
    expect(projectPage.match(/ApplicationsSection\(/g)).toHaveLength(1);
    // The app asks on the same rule: an approved quote, on a project done, or closed under it (_visitsOver).
    const section = repo("mobile-app/lib/ui/widgets/applications_section.dart");
    expect(section).toContain("bool get _partyReviewDue => _mine != null && _mine!.isApproved && _visitsOver(_mine!);");
    expect(section).toContain("return p.isCompleted || (offer.isApproved && p.status == AskedServiceStatus.closed);");
  });
});
