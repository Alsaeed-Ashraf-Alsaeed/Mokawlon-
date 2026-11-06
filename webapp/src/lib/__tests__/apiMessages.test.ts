// منصة مقاولون — the sign-in's sentences are the app's, word for word, and every code the sign-in routes answer
// has one: held to the Dart table and to the API's route file by reading both, so a sentence changed on either
// side, or a code added to the routes, turns this red.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere, names } from "./codeScan";
import {
  GENERIC_MESSAGE, SIGN_IN_CONFLICTS, SIGN_IN_FIELDS, SIGN_IN_MESSAGES, apiMessage, attemptsLeft, photoMessage, secondsLeft,
} from "../api/messages";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const dart = repo("mobile-app/lib/data/api/api_messages.dart");

/** One of the Dart file's `const Map<String, String> name = <String, String>{ 'code': 'sentence', ... };` tables. */
function dartTable(name: string): Record<string, string> {
  const start = dart.indexOf(`const Map<String, String> ${name} = <String, String>{`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const body = dart.slice(start, dart.indexOf("\n};", start));
  return Object.fromEntries([...body.matchAll(/^\s*'([a-z_]+)':\s*'([^']*)',/gm)].map((m) => [m[1], m[2]]));
}

/** The string literals a function's `return` statements give, in order, with `$n` and `${n}` read alike. */
function returns(src: string, fn: RegExp): string[] {
  const start = src.search(fn);
  expect(start, String(fn)).toBeGreaterThanOrEqual(0);
  const body = src.slice(start, src.indexOf("\n}", start));
  return [...body.matchAll(/return\s+(['"`])(.*?)\1;/g)].map((m) => m[2].replace(/\$\{n\}/g, "$n"));
}

describe("the sentences are the app's", () => {
  it("every sign-in sentence is kApiMessages' for the same code", () => {
    const app = dartTable("kApiMessages");
    for (const [code, sentence] of Object.entries(SIGN_IN_MESSAGES)) expect({ code, sentence }).toEqual({ code, sentence: app[code] });
    // CONTROL: the reading found the table, not an empty one.
    expect(Object.keys(app).length).toBeGreaterThan(50);
  });

  it("the conflicts' reasons, the field and the generic line are the app's too", () => {
    const conflicts = dartTable("kApiConflictMessages");
    for (const [reason, sentence] of Object.entries(SIGN_IN_CONFLICTS)) expect({ reason, sentence }).toEqual({ reason, sentence: conflicts[reason] });
    // CONTROL: both of A3's (a number registered meanwhile; a text no longer the published one, T-1), U2's two (a
    // photo the store does not hold, or not the one signed for; W-2i), the customer's offers' eleven (D16's four, D15's
    // four with 0356's turn and its decline, D17's three; W-2o), a contractor's own quote's four (D13's three, D14's one; W-2s), and one's own account, as
    // a report and a block refuse it (O1, M2; W-10a), BG's account with no number (W-11a), D3's contractor (NOT-A-CUSTOMER), the renewal door's (I12,
    // R22-W13-2), a verification request's three (P1; VERIFY-API, and FR23's already_verified), B4's three (PORTFOLIO-site), and H4i's two
    // keep refusals (B6, GALLERY-EDIT; the listing edits answer them too), were compared.
    expect(Object.keys(SIGN_IN_CONFLICTS).sort()).toEqual([
      "already_approved", "already_hired", "already_registered", "already_used", "already_verified", "blocked", "duplicate_document", "legal_changed", "no_number",
      "not_a_contractor", "not_a_customer", "not_open", "not_pending", "not_renewable", "not_undecided", "not_what_was_signed", "not_your_turn",
      "nothing_proposed", "nothing_to_accept", "nothing_to_decline", "nothing_uploaded", "own_project", "own_proposal", "photo_gone", "photo_has_upload", "quote_not_live",
      "rounds_full", "self", "too_many_documents", "unknown_city", "unknown_photo",
    ]);
    expect(SIGN_IN_FIELDS.name).toBe(dartTable("kApiFieldMessages").name);
    expect(GENERIC_MESSAGE).toBe(/const String kApiGenericMessage = '([^']*)';/.exec(dart)?.[1]);
  });

  it("the count forms are the app's, branch for branch", () => {
    const ts = readFileSync(join(__dirname, "..", "api", "messages.ts"), "utf8");
    expect(returns(ts, /export function secondsLeft\(/)).toEqual(returns(dart, /String _secondsLeft\(/));
    expect(returns(ts, /export function attemptsLeft\(/)).toEqual(returns(dart, /String _attemptsLeft\(/));
    expect(returns(dart, /String _secondsLeft\(/)).toHaveLength(4);
    expect(returns(dart, /String _attemptsLeft\(/)).toHaveLength(5);
  });

  it("each count form, at each of its boundaries", () => {
    expect([1, 2, 3, 10, 11, 0].map(secondsLeft)).toEqual(["ثانية واحدة", "ثانيتين", "3 ثوانٍ", "10 ثوانٍ", "11 ثانية", "ثانية واحدة"]);
    expect([0, 1, 2, 3, 10, 11].map(attemptsLeft)).toEqual([
      "ولم تتبقَّ لك محاولات، اطلب كودًا جديدًا", "تبقّت لك محاولة واحدة", "تبقّت لك محاولتان",
      "تبقّت لك 3 محاولات", "تبقّت لك 10 محاولات", "تبقّت لك 11 محاولة",
    ]);
  });
});

describe("apiMessage chooses as the app's does", () => {
  it("a conflict by its reason; a reason it does not know reads as the generic line", () => {
    expect(apiMessage({ code: "conflict", reason: "already_registered" })).toBe("هذا الرقم مستخدم مسبقاً");
    expect(apiMessage({ code: "conflict", reason: "already_elevated" })).toBe(GENERIC_MESSAGE);
    expect(apiMessage({ code: "conflict" })).toBe(GENERIC_MESSAGE);
  });

  it("a cooldown says how long, and without the seconds says it plainly", () => {
    expect(apiMessage({ code: "cooldown", retryAfterSeconds: 42 })).toBe("برجاء الانتظار 42 ثانية قبل طلب كود جديد");
    expect(apiMessage({ code: "cooldown" })).toBe(SIGN_IN_MESSAGES.cooldown);
  });

  it("a wrong code says how many tries are left", () => {
    expect(apiMessage({ code: "wrong_code", attemptsRemaining: 2 })).toBe("الكود الذي أدخلته خاطئ، تبقّت لك محاولتان");
    expect(apiMessage({ code: "wrong_code" })).toBe(SIGN_IN_MESSAGES.wrong_code);
  });

  it("a refused name is named; another field reads as invalid", () => {
    expect(apiMessage({ code: "invalid", field: "name" })).toBe(SIGN_IN_FIELDS.name);
    expect(apiMessage({ code: "invalid", field: "cityId" })).toBe(SIGN_IN_MESSAGES.invalid);
  });

  it("by code, never by status; an unknown code, or one that is a property of every object, is the generic line", () => {
    expect(apiMessage({ code: "network" })).toBe(SIGN_IN_MESSAGES.network);
    for (const code of ["cross_site", "teapot", "constructor", "__proto__", "toString"]) expect(apiMessage({ code })).toBe(GENERIC_MESSAGE);
  });
});

describe("every code the sign-in routes answer has a sentence", () => {
  const routes = repo("backend/api/src/auth-routes.ts");
  // The moderator's step-up (A7, `/api/v1/auth/elevate`) and the guard of the moderator's routes answer these,
  // and their screens are later batches; a page on the same origin never meets `cross_site`. Each reads as the
  // generic line until its screen exists.
  const NOT_ON_THESE_SCREENS = new Set(["cross_site", "forbidden", "not_enrolled", "elevation_unavailable", "already_elevated"]);

  it("each literal code and conflict reason in the route file is in the table, or named as not on these screens", () => {
    const codes = new Set([
      ...[...routes.matchAll(/fail\(reply, \d+, '([a-z_]+)'/g)].map((m) => m[1]),
      ...[...routes.matchAll(/code: '([a-z_]+)'/g)].map((m) => m[1]),
    ]);
    // A CONFLICT is read by its reason; a reason on another code (channel_unavailable's `sms`) rides with that code's sentence.
    const reasons = new Set([...routes.matchAll(/(?:fail\(reply, \d+, 'conflict', \{ reason: '([a-z_]+)'|code: 'conflict', reason: '([a-z_]+)')/g)]
      .map((m) => m[1] ?? m[2]));
    expect(reasons).toEqual(new Set(["already_registered", "already_elevated", "legal_changed"])); // CONTROL: both forms were read
    expect(codes.size).toBeGreaterThan(15); // CONTROL: the scan read the file
    for (const code of codes) {
      if (code === "conflict") continue; // read by its reason, below
      expect(code in SIGN_IN_MESSAGES || NOT_ON_THESE_SCREENS.has(code), code).toBe(true);
    }
    for (const reason of reasons) expect(reason in SIGN_IN_CONFLICTS || NOT_ON_THESE_SCREENS.has(reason), reason).toBe(true);
  });

  it("and the outcomes A2 passes through by name (its default branch), and the session's refusals", () => {
    expect(routes).toContain("default: return fail(reply, 400, out.outcome);");
    for (const code of ["expired", "invalid_code", "no_pending_code", "token_expired", "token_invalid", "session_revoked", "network", "internal"]) {
      expect(SIGN_IN_MESSAGES[code], code).toBeTruthy();
    }
  });
});

describe("a refused photo's sentence (W-2i)", () => {
  /** The refusals U1 (POST /uploads/sign) and U2 (POST /uploads/:id/complete) answer: their fail() calls in the routes. */
  function uploadRefusals(): Array<{ code: string; reason?: string }> {
    const routes = repo("backend/api/src/me-routes.ts");
    const start = routes.indexOf("app.post('/api/v1/uploads/sign'");
    expect(start, "U1's route").toBeGreaterThan(0);
    const body = routes.slice(start);
    return [...body.matchAll(/fail\(reply, \d+, '([a-z_]+)'(?:, \{ reason: '([a-z_]+)' \})?/g)].map((m) => ({ code: m[1], reason: m[2] }));
  }

  it("every refusal U1 and U2 answer has its sentence, read from the routes rather than from the table they are held to", () => {
    const found = uploadRefusals();
    // CONTROL: the reading found both doors' refusals, the two conflicts among them.
    expect(found.length).toBeGreaterThanOrEqual(10);
    expect(found.filter((f) => f.code === "conflict").map((f) => f.reason)).toEqual(expect.arrayContaining(["nothing_uploaded", "not_what_was_signed"]));
    for (const f of found) {
      // `daily_limit` reaches the photo path relabelled `upload_daily_limit` (lib/api/uploads.ts): the table's
      // `daily_limit` is the sign-in code's.
      const key = f.code === "conflict" ? f.reason! : f.code === "daily_limit" ? "upload_daily_limit" : f.code;
      const table = f.code === "conflict" ? SIGN_IN_CONFLICTS : SIGN_IN_MESSAGES;
      expect({ ...f, key, sentence: Object.hasOwn(table, key) }).toEqual({ ...f, key, sentence: true });
    }
  });

  it("every path that sends a photo words its refusals through photoMessage, the re-encoding's and the upload's", () => {
    const SRC = join(__dirname, "..", "..");
    const senders = filesWhere(SRC, (path) => names(path).includes("uploadPhoto")).filter((f) => f !== "lib/api/uploads.ts").sort();
    // Written out, not derived: a new photo path joins this list on purpose.
    expect(senders).toEqual(["components/me/PortfolioEditor.tsx", "components/me/ProjectPhotosEditor.tsx", "components/me/apiAdFormEngine.ts", "components/me/apiListingEngine.ts", "components/me/apiProfileEngine.ts", "components/me/apiRequestEngine.ts", "components/properties/apiPropertyEngine.ts"]);
    for (const file of senders) {
      const src = readFileSync(join(SRC, file), "utf8");
      expect(src, file).toContain("photoMessage({ code: laddered.code })");
      expect(src, file).toContain("photoMessage(up.error)");
    }
  });

  it("a conflict by its reason, else the code; a refusal the table does not know is the photo's own line, not the generic one", () => {
    expect(photoMessage({ code: "conflict", reason: "nothing_uploaded" })).toBe("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
    // The reason is read from the conflicts' table, as apiMessage reads it: U2's two share the photo's line word for
    // word, so a conflict whose sentence differs is what shows which table answered.
    expect(photoMessage({ code: "conflict", reason: "already_registered" })).toBe("هذا الرقم مستخدم مسبقاً");
    expect(photoMessage({ code: "upload_daily_limit" })).toBe("وصلت إلى الحد اليومي لرفع الصور، حاول غدًا");
    expect(photoMessage({ code: "unsupported_type" })).toBe("نوع الملف غير مدعوم، اختر صورة");
    expect(photoMessage({ code: "network" })).toBe("تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت");
    expect(photoMessage({ code: "internal" })).toBe(GENERIC_MESSAGE);
    expect(photoMessage({ code: "conflict", reason: "a_reason_nobody_named" })).toBe(SIGN_IN_MESSAGES.upload_failed);
    expect(photoMessage({ code: "teapot" })).toBe(SIGN_IN_MESSAGES.upload_failed);
    expect(SIGN_IN_MESSAGES.upload_failed).toBe("تعذر رفع الصورة، برجاء المحاولة مرة أخرى");
  });
});
