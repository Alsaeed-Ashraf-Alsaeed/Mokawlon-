// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// LATER-R3-2 (the Opus review of round 17): `decisionAnswered` had `approve = true`, so a caller with a line for each decision that forgot
// to say which would have worded a REFUSAL's failure as an approval's («تعذر اعتماد…» on a refusal). It has no default now: a caller with a
// pair of lines tells it which decision was taken, in the type (the second overload) and at run time (it throws, success or not).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "@/lib/api/client";
import { DECISION_FAILED, decisionAnswered } from "@/lib/models/adminDecision";

const FAIL: ApiResult<unknown> = { ok: false, status: 500, error: { code: "server_error" } };
const OK: ApiResult<unknown> = { ok: true, status: 200, data: {} };
const GONE: ApiResult<unknown> = { ok: false, status: 404, error: { code: "not_found" } };
const PAIR = { approve: "تعذر اعتماد", reject: "تعذر رفض" };
const COPY = { gone: "اختفى", failed: PAIR };

describe("decisionAnswered: a pair of failure lines needs the decision that was taken", () => {
  it("each decision gets its own line", () => {
    expect(decisionAnswered(FAIL, COPY, true)).toEqual({ kind: "failed", message: PAIR.approve });
    expect(decisionAnswered(FAIL, COPY, false)).toEqual({ kind: "failed", message: PAIR.reject });
  });

  it("a pair with no decision throws, on a failure, on a success and on a row that is gone: the slip is the call's, whatever the answer", () => {
    for (const answer of [FAIL, OK, GONE]) {
      // @ts-expect-error a pair of lines needs the decision (the second overload): this call does not compile, and `tsc` checks that.
      expect(() => decisionAnswered(answer, COPY)).toThrow(/must be told which decision/);
    }
  });

  it("a single line, or none, needs no decision, and says the same line for both", () => {
    expect(decisionAnswered(FAIL, { gone: "اختفى", failed: "فشل" })).toEqual({ kind: "failed", message: "فشل" });
    expect(decisionAnswered(FAIL, { gone: "اختفى" })).toEqual({ kind: "failed", message: DECISION_FAILED });
    expect(decisionAnswered(OK, { gone: "اختفى" })).toEqual({ kind: "decided" });
    expect(decisionAnswered(GONE, { gone: "اختفى" })).toEqual({ kind: "gone", message: "اختفى" });
    expect(decisionAnswered({ ok: false, status: 403, error: { code: "forbidden" } }, COPY, false)).toEqual({ kind: "stepUp" });
  });

  it("the source has no default for it", () => {
    const src = readFileSync(join(__dirname, "../models/adminDecision.ts"), "utf8");
    expect(src).not.toMatch(/approve\s*=\s*true/);
    expect(src).toContain("approve: boolean,");
  });
});
