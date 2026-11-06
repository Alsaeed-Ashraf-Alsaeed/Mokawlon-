// منصة مقاولون — a contractor's verification request sent to the new backend (VERIFY-API,
// `components/me/apiVerificationEngine`): the app's order — the number, a photo, the photo re-encoded and uploaded,
// then P1 — each step's refusal in the app's words, the body P1 is sent, and what its answer leaves; the cubit's own
// sentences read from its Dart. And the page that draws it: one read on the new backend, a form for a contractor alone.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ApiResult } from "../api/client";
import { SIGN_IN_CONFLICTS, apiMessage } from "../api/messages";
import {
  NOT_A_CONTRACTOR, NO_PHOTO, SEND_BROKE, UPLOAD_BROKE, sendVerification, type VerificationSteps,
} from "../../components/me/apiVerificationEngine";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const UPLOAD = "0f6c2d6e-1b1a-4c55-9a51-3f7d7f5b9c10";
const PHOTO = new Blob(["x"], { type: "image/jpeg" });
const CR = "1010101010";

/** Steps that answer as told and record what each was handed. */
function steps(over: Partial<{ encode: Awaited<ReturnType<VerificationSteps["encode"]>> | "throws"; upload: ApiResult<{ id: string }> | "throws"; file: ApiResult<{ status?: unknown; note?: unknown }> | "throws" }> = {}) {
  const asked: string[] = [];
  const filed: unknown[] = [];
  const answer = <T,>(name: string, a: T | "throws"): T => {
    asked.push(name);
    if (a === "throws") throw new Error(name);
    return a;
  };
  const s: VerificationSteps = {
    encode: async () => answer("encode", over.encode ?? { ok: true, contentType: "image/webp", full: new Blob(["FULL"], { type: "image/webp" }) }),
    upload: async () => answer("upload", over.upload ?? { ok: true, status: 200, data: { id: UPLOAD } }),
    file: async (body) => {
      filed.push(body);
      return answer("file", over.file ?? { ok: true, status: 200, data: { status: "pending", note: "تم استلام طلبك وهو قيد المراجعة" } });
    },
  };
  return { s, asked, filed };
}

describe("sendVerification, in the app's order", () => {
  it("files the document, the digits alone and the upload's id, and answers the request pending", async () => {
    const { s, asked, filed } = steps();
    expect(await sendVerification({ document: "commercialRegistration", number: " 1010-101-010 ", photo: PHOTO }, s))
      .toEqual({ ok: true, status: "pending", note: "تم استلام طلبك وهو قيد المراجعة" });
    expect(asked).toEqual(["encode", "upload", "file"]);
    expect(filed).toEqual([{ document: "commercialRegistration", documentNumber: CR, uploadId: UPLOAD }]);
  });

  it("checks the number before the photo, and the photo before anything is sent", async () => {
    let t = steps();
    expect(await sendVerification({ document: "commercialRegistration", number: "123", photo: null }, t.s))
      .toEqual({ ok: false, message: "رقم السجل التجاري يتكون من 10 أرقام" });
    t = steps();
    expect(await sendVerification({ document: "freelanceCertificate", number: "123456", photo: null }, t.s)).toEqual({ ok: false, message: NO_PHOTO });
    expect(t.asked).toEqual([]);
  });

  it("a photo refused or an upload refused says why in the app's words, and nothing is filed", async () => {
    let t = steps({ encode: { ok: false, code: "unsupported_type" } });
    expect(await sendVerification({ document: "commercialRegistration", number: CR, photo: PHOTO }, t.s))
      .toEqual({ ok: false, message: apiMessage({ code: "unsupported_type" }) });
    expect(t.asked).toEqual(["encode"]);
    t = steps({ upload: { ok: false, status: 429, error: { code: "upload_daily_limit" } } });
    expect(await sendVerification({ document: "commercialRegistration", number: CR, photo: PHOTO }, t.s))
      .toEqual({ ok: false, message: apiMessage({ code: "upload_daily_limit" }) });
    expect(t.asked).toEqual(["encode", "upload"]);
    t = steps({ upload: "throws" });
    expect(await sendVerification({ document: "commercialRegistration", number: CR, photo: PHOTO }, t.s)).toEqual({ ok: false, message: UPLOAD_BROKE });
    expect(t.filed).toEqual([]);
  });

  it("P1's refusals: an account with no contractor profile in the cubit's own words, a conflict by its reason, a failure that is no answer", async () => {
    const send = (file: NonNullable<Parameters<typeof steps>[0]>["file"]) => sendVerification({ document: "commercialRegistration", number: CR, photo: PHOTO }, steps({ file }).s);
    expect(await send({ ok: false, status: 403, error: { code: "forbidden", reason: "not_a_contractor" } })).toEqual({ ok: false, message: NOT_A_CONTRACTOR });
    expect(await send({ ok: false, status: 409, error: { code: "conflict", reason: "duplicate_document" } }))
      .toEqual({ ok: false, message: "سبق إرسال هذه الصورة، أرفقها من جديد ثم أرسل الطلب" });
    expect(await send({ ok: false, status: 0, error: { code: "network" } })).toEqual({ ok: false, message: apiMessage({ code: "network" }) });
    // A form loaded while refused, the account verified since (FR23 F-1): the card takes verified, in the table's words.
    expect(await send({ ok: false, status: 409, error: { code: "conflict", reason: "already_verified" } }))
      .toEqual({ ok: true, status: "verified", note: "", notice: SIGN_IN_CONFLICTS.already_verified });
    expect(SIGN_IN_CONFLICTS.already_verified).toBeTruthy();
    expect(await send("throws")).toEqual({ ok: false, message: SEND_BROKE });
  });

  it("a request the server's own number check refused comes back rejected, with its note", async () => {
    const note = "رقم السجل التجاري يتكون من 10 أرقام";
    const { s } = steps({ file: { ok: true, status: 200, data: { status: "rejected", note } } });
    expect(await sendVerification({ document: "commercialRegistration", number: CR, photo: PHOTO }, s)).toEqual({ ok: true, status: "rejected", note });
  });

  it("the cubit's own sentences are its Dart's", () => {
    const cubit = repo("mobile-app/lib/logic/users_cubit/user_cubit.dart");
    for (const sentence of [NOT_A_CONTRACTOR, NO_PHOTO, UPLOAD_BROKE, SEND_BROKE]) expect(cubit).toContain(`'${sentence}'`);
  });
});

describe("the page on the new backend", () => {
  const page = readFileSync(join(__dirname, "..", "..", "app", "me", "verification", "page.tsx"), "utf8");
  const form = readFileSync(join(__dirname, "..", "..", "components", "me", "ApiVerificationForm.tsx"), "utf8");
  it("an answer that the account is verified already turns the card and says so, in place of the sent line (FR23 F-1)", () => {
    expect(form).toContain("setStatus(r.status);");
    expect(form).toContain("setTold(r.notice ?? COPY.sent);");
    expect(form).toMatch(/\{told && \(\s*<p role="status"[^>]*>\s*\{told\}/);
  });
  it("reads B1 and P2 in one read as the visitor, and draws the form for a contractor alone, in the cubit's words otherwise", () => {
    expect(page).toContain('if (signInFrom(process.env) === "api") return ApiVerificationPage();');
    expect(page).toContain("currentMe((tx) => myVerification(tx))");
    expect(page).toMatch(/found\.me\.role === "contractor" \? \(\s*<ApiVerificationForm /);
    expect(page).toContain(`>${NOT_A_CONTRACTOR}<`);
    // The note is read only for a refused request, as the app reads P2 only then.
    expect(page).toContain('note={status === "rejected" ? found.also?.note ?? "" : ""}');
  });
});
