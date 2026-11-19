// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The answer to a rating, given from «تقييماتي» (/me/ratings): the one place a rating is answered since the app's 15 Nov header,
// which took the reply off the contractor's page (each_worker_page.dart, c681900d). The widget that answered there, its gate, its
// two engines and the review list it sat in are gone from the site with it; allReviews.test.ts holds the page to that.
import { afterEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); vi.restoreAllMocks(); });

function api(answer: (method: string, url: string) => { status: number; body?: unknown } | "no answer") {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    sent.push(`${method} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    const a = answer(method, url);
    if (a === "no answer") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status, headers: { "Content-Type": "application/json" } });
  }));
  return sent;
}

// «تقييماتي» answers every kind of rating (S-R; ratings_page.dart's answerRating): the route by the rating's kind, the words trimmed,
// counted as the server counts them; a send worth another try stays in the box with the words, a refusal closes it and is said by the
// page, which reads the ratings again when the rating moved under it.
describe("the answer from «تقييماتي», as my_ratings_api.dart sends it and ratings_cubit.dart reads what came back", () => {
  const dart = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");

  it("held to the Dart", () => {
    const api = dart("data/api/my_ratings_api.dart");
    for (const path of ["'/reviews/$id/reply'", "'/property-reviews/$id/reply'", "'/good-reviews/$id/reply'"]) expect(api).toContain(`path = ${path};`);
    expect(api).toContain("final String id = Uri.encodeComponent(item.id);");
    expect(api).toContain("<String, dynamic>{'reply': text.trim()}");
    expect(dart("data/api/api_client.dart")).toContain(
      "error is! ApiException || error.isNetwork || error.status >= 500 || error.code == 'rate_limited';");
    const cubit = dart("logic/ratings_cubit/ratings_cubit.dart");
    expect(cubit).toContain("final bool moved = e is ApiException && (e.code == 'conflict' || e.code == 'not_found');");
    expect(cubit).toContain("if (max == null || clean.isEmpty || codePointCount(clean) > max) return (done: false, retry: null);");
  });

  it("the route by the kind, the id escaped, the words trimmed", async () => {
    const sent = api(() => ({ status: 200, body: { repliedAt: "2026-11-19T10:00:00.000Z" } }));
    const { replyToRating } = await import("@/lib/api/reviewReplies");
    for (const kind of ["project", "property", "good"] as const) expect((await replyToRating(kind, "a/b c", "  شكرا  ")).ok).toBe(true);
    expect(sent).toEqual([
      `POST /api/v1/reviews/a%2Fb%20c/reply ${JSON.stringify({ reply: "شكرا" })}`,
      `POST /api/v1/property-reviews/a%2Fb%20c/reply ${JSON.stringify({ reply: "شكرا" })}`,
      `POST /api/v1/good-reviews/a%2Fb%20c/reply ${JSON.stringify({ reply: "شكرا" })}`,
    ]);
  });

  it("what is sent: blank nothing, the kind's most in code points (a mark and an emoji are one each), and the field stops there", async () => {
    const { replyToSend, cutTo, codePoints } = await import("@/components/ratings/replyBox");
    expect(replyToSend("project", "   ")).toBeNull();
    expect(replyToSend("project", " نعم ")).toBe("نعم");
    const at300 = "م".repeat(298) + "😀" + "ً";
    expect(codePoints(at300)).toBe(300);
    expect(replyToSend("project", at300)).toBe(at300);
    expect(replyToSend("project", `${at300}ز`)).toBeNull();
    expect(replyToSend("property", `${at300}${"ز".repeat(100)}`)).not.toBeNull();
    expect(replyToSend("good", `${at300}${"ز".repeat(101)}`)).toBeNull();
    expect(cutTo(`${"م".repeat(299)}😀😀`, 300)).toBe(`${"م".repeat(299)}😀`);
  });

  it("what came back: taken; no answer, the server's fault or too many tries said in the box; a refusal said by the page", async () => {
    const { replyOutcome } = await import("@/components/ratings/replyBox");
    const failed = (status: number, code: string, reason?: string) => ({ ok: false as const, status, error: { code, ...(reason ? { reason } : {}) } });
    expect(replyOutcome("شكرا", { ok: true, status: 200, data: { repliedAt: "2026-11-19T10:00:00.000Z" } }))
      .toEqual({ kind: "done", text: "شكرا", at: "2026-11-19T10:00:00.000Z" });
    expect(replyOutcome("x", failed(0, "network"))).toEqual({ kind: "retry", say: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    expect(replyOutcome("x", failed(503, "internal"))).toEqual({ kind: "retry", say: "تعذر نشر الرد، حاول مرة أخرى" });
    expect(replyOutcome("x", failed(429, "rate_limited"))).toEqual({ kind: "retry", say: "تعذر نشر الرد، حاول مرة أخرى" });
    expect(replyOutcome("x", failed(409, "conflict", "already_replied"))).toEqual({ kind: "refused", say: "سبق أن رددت على هذا التقييم", moved: true });
    expect(replyOutcome("x", failed(404, "not_found"))).toEqual({ kind: "refused", say: "لم يعد هذا التقييم متاحًا", moved: true });
    expect(replyOutcome("x", failed(403, "forbidden", "not_the_subject"))).toEqual({ kind: "refused", say: "تعذر نشر الرد، حاول مرة أخرى", moved: false });
    expect(replyOutcome("x", failed(422, "invalid"))).toEqual({ kind: "refused", say: "تعذر نشر الرد، حاول مرة أخرى", moved: false });
  });
});
