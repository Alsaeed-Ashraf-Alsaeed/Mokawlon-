// منصة مقاولون — a project's milestones, the browser's client (backend/api/src/milestone-routes.ts; the app's
// mobile-app/lib/data/api/milestones_api.dart): the seven calls as the routes take them — each path, verb and body, every one
// answering the page — and every refusal in its own sentence, by CODE and, for a conflict, by REASON: `ask_settled` is the
// milestones' own, never D13's `not_open`. Every sentence expected is written out here; projectMilestones.test.ts holds the table
// to the Dart.
import { describe, expect, it } from "vitest";
import {
  answerProjectAsk, askMilestoneDone, askMilestoneRemove, askProjectClose, changeMilestone, proposeMilestone, readMilestones,
  withdrawProjectAsk, type MilestonesAnswer,
} from "@/lib/api/milestones";
import {
  MILESTONE_NOT_FOUND, MILESTONE_RATE_LIMITED, milestoneFailureText, milestoneFieldOf,
} from "@/lib/api/milestoneMessages";
import { apiMessage } from "@/lib/api/messages";
import type { ApiError } from "@/lib/api/client";
import type { MilestoneValues } from "@/lib/models/projectMilestones";
import type { ProjectMilestones as CorePage } from "../../../../backend/core/src/milestones.ts";

const CHAT = "01a0c1d2-0000-7000-8000-00000000c481";
const M1 = "01a0c1d2-0000-7000-8000-00000000b001";
const ASK = "01a0c1d2-0000-7000-8000-00000000d001";

const PAGE: CorePage = {
  requestId: "01a0c1d2-0000-7000-8000-00000000a481", role: "customer", hire: "hired", otherGone: false, closing: null,
  canReview: false,
  milestones: [{
    id: M1, title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000, state: "active", mine: false,
    fromOffer: true, createdAt: "2026-11-18T09:00:00.000Z", ask: null, offeredEndsOn: null,
  }],
  hiredOn: "2026-11-18",
};
const VALUES: MilestoneValues = { title: "السباكة", details: "تمديدات المطبخ", startsOn: "2027-01-03", endsOn: "2027-01-09", amount: 4500.5 };

interface Sent { url: string; method: string; body: unknown; credentials?: RequestCredentials }

/** A fetch that records what it was asked and answers `status` with `body`. */
function wire(status = 200, body: unknown = PAGE) {
  const sent: Sent[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    sent.push({
      url, method: init?.method ?? "GET", credentials: init?.credentials,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { sent, fetcher };
}
const refusal = (code: string, extra: Record<string, unknown> = {}) => ({ error: { code, ...extra } });
const failed = (r: MilestonesAnswer): ApiError => {
  expect(r.ok).toBe(false);
  return (r as Extract<MilestonesAnswer, { ok: false }>).error;
};

describe("the seven calls, as the routes take them", () => {
  it("each path, verb and body, with the visitor's cookies; every one answers the page, read as sent", async () => {
    const calls: Array<[string, (f: typeof fetch) => Promise<MilestonesAnswer>, Omit<Sent, "credentials">]> = [
      ["the page", (f) => readMilestones(CHAT, f), { url: `/api/v1/chats/${CHAT}/milestones`, method: "GET", body: undefined }],
      ["a proposal", (f) => proposeMilestone(CHAT, VALUES, f), {
        url: `/api/v1/chats/${CHAT}/milestones`, method: "POST",
        body: { title: "السباكة", details: "تمديدات المطبخ", startsOn: "2027-01-03", endsOn: "2027-01-09", amount: 4500.5 },
      }],
      ["an edit", (f) => changeMilestone(M1, VALUES, f), {
        url: `/api/v1/milestones/${M1}`, method: "PATCH",
        body: { title: "السباكة", details: "تمديدات المطبخ", startsOn: "2027-01-03", endsOn: "2027-01-09", amount: 4500.5 },
      }],
      ["«تم الإنجاز»", (f) => askMilestoneDone(M1, f), { url: `/api/v1/milestones/${M1}/asks`, method: "POST", body: { kind: "done" } }],
      ["«حذف المرحلة»", (f) => askMilestoneRemove(M1, f), { url: `/api/v1/milestones/${M1}/asks`, method: "POST", body: { kind: "remove" } }],
      ["the close", (f) => askProjectClose(CHAT, f), { url: `/api/v1/chats/${CHAT}/close`, method: "POST", body: {} }],
      ["a yes", (f) => answerProjectAsk(ASK, { accept: true, reason: "يُتجاهل", revision: 2 }, f), {
        url: `/api/v1/project-asks/${ASK}/answer`, method: "POST", body: { accept: true, revision: 2 },
      }],
      ["a no", (f) => answerProjectAsk(ASK, { accept: false, reason: "  السعر مرتفع  ", revision: 3 }, f), {
        url: `/api/v1/project-asks/${ASK}/answer`, method: "POST", body: { accept: false, reason: "السعر مرتفع", revision: 3 },
      }],
      ["a withdrawal", (f) => withdrawProjectAsk(ASK, f), { url: `/api/v1/project-asks/${ASK}/withdraw`, method: "POST", body: {} }],
    ];
    for (const [what, call, expected] of calls) {
      const { sent, fetcher } = wire();
      const r = await call(fetcher);
      expect(sent, what).toEqual([{ ...expected, credentials: "same-origin" }]);
      expect(r.ok, what).toBe(true);
      if (r.ok) expect(r.data.milestones.map((m) => [m.id, m.fromOffer]), what).toEqual([[M1, true]]);
    }
  });

  it("an answer names the version of the request it was given (0487), and none when there is none", async () => {
    for (const revision of [null, undefined]) {
      const { sent, fetcher } = wire();
      await answerProjectAsk(ASK, { accept: true, revision }, fetcher);
      expect(sent[0].body).toEqual({ accept: true });
    }
    const { sent, fetcher } = wire();
    await answerProjectAsk(ASK, { accept: false, reason: "لا" }, fetcher);
    expect(sent[0].body).toEqual({ accept: false, reason: "لا" });
  });

  it("an id is one path segment", async () => {
    const { sent, fetcher } = wire();
    await withdrawProjectAsk("a/b?c", fetcher);
    expect(sent[0].url).toBe("/api/v1/project-asks/a%2Fb%3Fc/withdraw");
  });

  it("a 200 that is not a page is not an answer: answered as the network failing, so the screen reads again", async () => {
    for (const body of [{}, { requestId: "x", role: "moderator" }, null, []]) {
      const { fetcher } = wire(200, body);
      expect(failed(await readMilestones(CHAT, fetcher)), JSON.stringify(body)).toEqual({ code: "network" });
    }
  });

  it("a refusal comes back as the API sent it, its reason and field kept", async () => {
    const { fetcher } = wire(400, refusal("validation_failed", { reason: "dates_reversed", field: "endsOn" }));
    expect(failed(await proposeMilestone(CHAT, VALUES, fetcher))).toEqual({ code: "validation_failed", reason: "dates_reversed", field: "endsOn" });
  });
});

describe("every refusal in its own sentence", () => {
  const conflict = (reason: string): ApiError => ({ code: "conflict", reason });

  it("a conflict by its reason, the door's own names; `ask_settled` is never D13's `not_open`", () => {
    expect(milestoneFailureText(conflict("not_live"))).toBe("انتهى العمل على هذا المشروع، فلا تُرسل عليه طلبات ولا ردود");
    expect(milestoneFailureText(conflict("other_gone"))).toBe("حساب الطرف الآخر لم يعد متاحًا، فلا يمكن إرسال طلبات إليه");
    expect(milestoneFailureText(conflict("closing"))).toBe("طُلب إغلاق المشروع، فلا تُضاف مراحل ولا تُعدّل حتى يُرد على الطلب");
    expect(milestoneFailureText(conflict("too_many"))).toBe("بلغ المشروع الحد الأقصى من المراحل");
    expect(milestoneFailureText(conflict("not_yours"))).toBe("هذه المرحلة اقترحها الطرف الآخر، فردّ على اقتراحه بدل تعديله");
    expect(milestoneFailureText(conflict("open_ask"))).toBe("على هذه المرحلة طلب لم يُرد عليه بعد، ردّ عليه أو انتظر الرد أولًا");
    expect(milestoneFailureText(conflict("not_active"))).toBe("لا يمكن ذلك: هذه المرحلة لم يُتفق عليها بعد، أو اكتملت");
    expect(milestoneFailureText(conflict("unchanged"))).toBe("لم تغيّر شيئًا في المرحلة");
    expect(milestoneFailureText(conflict("yours"))).toBe("لا يمكنك الرد على طلب أرسلته بنفسك");
    expect(milestoneFailureText(conflict("ask_settled"))).toBe("سبق الرد على هذا الطلب، أو سُحب");
    expect(milestoneFailureText(conflict("stale"))).toBe("تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ");
    // A conflict the milestones do not name is the API's own sentence, D13's `not_open` among them.
    expect(milestoneFailureText(conflict("not_open"))).toBe(apiMessage(conflict("not_open")));
    // A reason of a field is not a conflict's.
    expect(milestoneFailureText(conflict("bad_title"))).toBe(apiMessage(conflict("bad_title")));
  });

  it("a refused field by the door's reason, and which input it is about", () => {
    const field = (reason: string, f?: string): ApiError => ({ code: "validation_failed", reason, ...(f ? { field: f } : {}) });
    expect(milestoneFailureText(field("bad_title", "title"))).toBe("اكتب عنوانًا للمرحلة، 120 حرفًا على الأكثر");
    expect(milestoneFailureText(field("bad_details", "details"))).toBe("التفاصيل أطول من المسموح (500 حرف)");
    expect(milestoneFailureText(field("bad_dates", "dates"))).toBe("اختر تاريخ البداية وتاريخ النهاية، في حدود عشر سنوات من اليوم");
    expect(milestoneFailureText(field("dates_reversed", "endsOn"))).toBe("تاريخ النهاية قبل تاريخ البداية");
    expect(milestoneFailureText(field("bad_amount", "amount"))).toBe("اكتب مبلغًا من 0 إلى 100,000,000 ريال");
    expect(milestoneFailureText(field("reason_required", "reason"))).toBe("اكتب سبب الرفض");
    expect(milestoneFailureText(field("reason_too_long", "reason"))).toBe("السبب أطول من المسموح (280 حرفًا)");
    expect(milestoneFieldOf(field("dates_reversed", "endsOn"))).toBe("endsOn");
    expect(milestoneFieldOf(field("bad_amount", "amount"))).toBe("amount");
    // Only a field's own reason names an input; a field with no reason of the table, or no field, names none.
    expect(milestoneFieldOf(field("too_long", "title"))).toBeNull();
    expect(milestoneFieldOf(field("bad_title"))).toBeNull();
    expect(milestoneFieldOf({ code: "conflict", reason: "bad_title", field: "title" })).toBeNull();
    // A validation failure the doors do not name is the API's own sentence.
    expect(milestoneFailureText(field("too_long"))).toBe(apiMessage(field("too_long")));
  });

  it("not there, the meter, and the rest by the API's own table", () => {
    expect(milestoneFailureText({ code: "not_found" })).toBe(MILESTONE_NOT_FOUND);
    expect(MILESTONE_NOT_FOUND).toBe("تعذّر إتمام هذا الإجراء، أعد فتح المحادثة وحاول مرة أخرى");
    expect(milestoneFailureText({ code: "rate_limited" })).toBe(MILESTONE_RATE_LIMITED);
    expect(MILESTONE_RATE_LIMITED).toBe("أرسلت طلبات كثيرة خلال وقت قصير، حاول لاحقًا");
    for (const code of ["blocked", "network", "unauthenticated", "internal", "something_new"]) {
      expect(milestoneFailureText({ code }), code).toBe(apiMessage({ code }));
    }
    expect(milestoneFailureText({ code: "network" })).toBe("تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت");
  });
});
