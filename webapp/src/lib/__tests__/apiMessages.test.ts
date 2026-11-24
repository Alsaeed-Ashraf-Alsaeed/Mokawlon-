// منصة مقاولون — the site's refusals are the app's, word for word and code for code: every table held to the Dart's
// both ways (every code the app has, and none it lacks), and every code the sign-in routes and the offers' doors
// (D13–D17) answer has a sentence, read from the API's route files — so a sentence changed on either side, a code added
// to the app's table, or one added to the routes, turns this red.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere, names } from "./codeScan";
import {
  FIREBASE_DOOR_MESSAGES, GENERIC_MESSAGE, SIGN_IN_CONFLICTS, SIGN_IN_FIELDS, SIGN_IN_MESSAGES, apiMessage, attemptsLeft, doorMessage,
  photoMessage, secondsLeft, smsMessage, writeFailureText,
} from "../api/messages";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const dart = repo("mobile-app/lib/data/api/api_messages.dart");

/** One of the Dart file's `const Map<String, String> name = <String, String>{ 'code': 'sentence', ... };` tables. */
function dartTable(name: string): Record<string, string> {
  const start = dart.indexOf(`const Map<String, String> ${name} = <String, String>{`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const body = dart.slice(start, dart.indexOf("\n};", start));
  return Object.fromEntries([...body.matchAll(/^\s*'([A-Za-z_]+)':\s*'([^']*)',/gm)].map((m) => [m[1], m[2]]));
}

/** The string literals a function's `return` statements give, in order, with `$n` and `${n}` read alike. */
function returns(src: string, fn: RegExp): string[] {
  const start = src.search(fn);
  expect(start, String(fn)).toBeGreaterThanOrEqual(0);
  const body = src.slice(start, src.indexOf("\n}", start));
  return [...body.matchAll(/return\s+(['"`])(.*?)\1;/g)].map((m) => m[2].replace(/\$\{n\}/g, "$n"));
}

describe("the sentences are the app's", () => {
  it("every sentence is kApiMessages' for the same code, and every code of kApiMessages is here", () => {
    const app = dartTable("kApiMessages");
    for (const [code, sentence] of Object.entries(SIGN_IN_MESSAGES)) expect({ code, sentence }).toEqual({ code, sentence: app[code] });
    for (const [code, sentence] of Object.entries(app)) expect({ code, sentence }).toEqual({ code, sentence: SIGN_IN_MESSAGES[code] });
    // CONTROL: the reading found the table, not an empty one, and a camel-cased key would have been read.
    expect(Object.keys(app).length).toBeGreaterThan(80);
    expect(Object.keys(dartTable("kApiFieldMessages"))).toContain("cityId");
  });

  it("the conflicts' reasons, the field and the generic line are the app's too", () => {
    const conflicts = dartTable("kApiConflictMessages");
    for (const [reason, sentence] of Object.entries(SIGN_IN_CONFLICTS)) expect({ reason, sentence }).toEqual({ reason, sentence: conflicts[reason] });
    for (const [reason, sentence] of Object.entries(conflicts)) expect({ reason, sentence }).toEqual({ reason, sentence: SIGN_IN_CONFLICTS[reason] });
    // CONTROL: both of A3's (a number registered meanwhile; a text no longer the published one, T-1), U2's two (a
    // photo the store does not hold, or not the one signed for; W-2i), the customer's offers' eleven (D16's four, D15's
    // four with 0356's turn and its decline, D17's three; W-2o), a contractor's own quote's four (D13's three, D14's one; W-2s), and one's own account, as
    // a report and a block refuse it (O1, M2; W-10a), BG's account with no number (W-11a), D3's contractor (NOT-A-CUSTOMER), the renewal door's (I12,
    // R22-W13-2), a verification request's three (P1; VERIFY-API, and FR23's already_verified), B4's three (PORTFOLIO-site), H4i's two
    // keep refusals (B6, GALLERY-EDIT; the listing edits answer them too), and J5's into a chat closed with its advert (0448; W2 of
    // the closed-chats plan), were compared.
    expect(Object.keys(SIGN_IN_CONFLICTS).sort()).toEqual(expect.arrayContaining([
      "advert_closed", "already_approved", "already_hired", "already_registered", "already_used", "already_verified", "blocked", "duplicate_document", "legal_changed", "no_number",
      "not_a_contractor", "not_a_customer", "not_cancellable", "not_open", "not_pending", "not_renewable", "not_undecided", "not_what_was_signed", "not_your_turn",
      "nothing_proposed", "nothing_to_accept", "nothing_to_decline", "nothing_uploaded", "own_project", "own_proposal", "photo_gone",
      "photo_has_upload", "quote_not_live", "request_cancelled", "request_hired", "rounds_full", "self", "too_many_documents", "unknown_city", "unknown_photo",
      // 0485's closed offer, and 0489's price talk (the app's 7ae3a4f6), and 0510's two closed offers: refused, withdrawn.
      "not_picked", "same_price", "already_agreed", "stages_mismatch", "quote_refused", "quote_withdrawn",
      // 0511's refusals of an edit nobody may make, and of a moderator's restore of a project its customer replaced.
      "edit_locked", "restore_replaced",
      // 0512's (offrw B1): D15's refusals for a page that read an older offer than the server holds, and a suspended contractor.
      "stages_changed", "lines_changed", "talk_moved", "contractor_away",
    ]));
    for (const [code, sentence] of Object.entries(dartTable("kApiFieldMessages"))) expect({ code, sentence }).toEqual({ code, sentence: SIGN_IN_FIELDS[code] });
    expect(Object.keys(SIGN_IN_FIELDS).sort()).toEqual(Object.keys(dartTable("kApiFieldMessages")).sort());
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
    // J5's refusal into a chat closed with its advert (0448), in its own words, as the app's apiMessage says it.
    expect(apiMessage({ code: "conflict", reason: "advert_closed" })).toBe("أُغلقت هذه المحادثة، ولا يمكن إرسال رسائل فيها");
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

  it("a refused field the app names is named; another field reads as invalid", () => {
    expect(apiMessage({ code: "invalid", field: "name" })).toBe(SIGN_IN_FIELDS.name);
    expect(apiMessage({ code: "invalid", field: "cityId" })).toBe("المدينة غير معروفة، اختر مدينة من القائمة");
    expect(apiMessage({ code: "invalid", field: "aboutMe" })).toBe("النبذة أطول من المسموح");
    expect(apiMessage({ code: "invalid", field: "description" })).toBe(SIGN_IN_MESSAGES.invalid);
    expect(apiMessage({ code: "invalid", field: "constructor" })).toBe(SIGN_IN_MESSAGES.invalid);
  });

  it("a bare code is read as a code, then as a conflict's reason; the twelve both tables hold say one sentence", () => {
    expect(apiMessage("note_required")).toBe("اكتب رسالة مع السعر");
    expect(apiMessage("not_picked")).toBe("اختار العميل عرضًا آخر، ولا يمكن تعديل هذا العرض");
    // 0510: the API's 409 `quote_refused` / `quote_withdrawn` (a closed offer is neither edited nor sent again), the app's sentences.
    expect(apiMessage("quote_refused")).toBe("رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع");
    expect(apiMessage({ code: "conflict", reason: "quote_withdrawn" })).toBe("سحبت عرضك على هذا المشروع، ولا يمكنك التقديم عليه مرة أخرى");
    expect(apiMessage("same_price")).toBe("هذا هو السعر الحالي، اكتب سعرًا مختلفًا");
    for (const code of ["teapot", "constructor", "__proto__", ""]) expect(apiMessage(code), code).toBe(GENERIC_MESSAGE);
    const both = Object.keys(SIGN_IN_MESSAGES).filter((k) => Object.hasOwn(SIGN_IN_CONFLICTS, k));
    expect(both.length).toBeGreaterThanOrEqual(12);
    for (const k of both) expect({ k, s: SIGN_IN_MESSAGES[k] }).toEqual({ k, s: SIGN_IN_CONFLICTS[k] });
  });

  it("writeFailureText: the token's own sentence in kApiMessages, else the page's words, as the app's", () => {
    expect(writeFailureText("withdraw_limit", "تعذر")).toBe(SIGN_IN_MESSAGES.withdraw_limit);
    expect(writeFailureText("not_picked", "تعذر")).toBe("تعذر"); // a conflict-only reason: kApiMessages has none, as in the app
    for (const t of [null, undefined, "", "toString", "teapot"]) expect(writeFailureText(t, "تعذر"), String(t)).toBe("تعذر");
    const dartFn = /String writeFailureText\(String\? error, \{required String otherwise\}\) =>\s*kApiMessages\[error\] \?\? otherwise;/;
    expect(dart).toMatch(dartFn);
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
  const NOT_ON_THESE_SCREENS = new Set(["cross_site", "not_enrolled", "elevation_unavailable", "already_elevated"]);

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
      expect(code in SIGN_IN_MESSAGES || code in FIREBASE_DOOR_MESSAGES || NOT_ON_THESE_SCREENS.has(code), code).toBe(true);
    }
    for (const reason of reasons) expect(reason in SIGN_IN_CONFLICTS || NOT_ON_THESE_SCREENS.has(reason), reason).toBe(true);
  });

  it("the SMS door's refusals: its token check's codes, read from firebase-token.ts, and its own, each in words (FIREBASE-SMS)", () => {
    const check = repo("backend/api/src/firebase-token.ts");
    const codes = new Set([...check.matchAll(/code: '([a-z_]+)'/g)].map((m) => m[1]));
    // CONTROL: the scan read the token check's refusals, the network's among them.
    expect([...codes].sort()).toEqual(["invalid_token", "keys_unavailable", "stale_token"]);
    // The network's never reaches a person under its own name: the route answers it as `unavailable`, and passes the
    // others on by name.
    expect(routes).toMatch(/if \(checked\.code === 'keys_unavailable'\) \{[\s\S]*?return fail\(reply, 503, 'unavailable'\);\s+\}\s+return fail\(reply, 400, checked\.code\);/);
    for (const code of codes) if (code !== "keys_unavailable") expect(code in FIREBASE_DOOR_MESSAGES, code).toBe(true);
    expect(Object.keys(FIREBASE_DOOR_MESSAGES).sort()).toEqual(["invalid_token", "stale_token", "token_used"]);
    // The words, as agreed with the app: an old sign-in is an expired code; the other two the generic line.
    expect(doorMessage({ code: "stale_token" })).toBe(SIGN_IN_MESSAGES.expired);
    expect(doorMessage({ code: "invalid_token" })).toBe(GENERIC_MESSAGE);
    expect(doorMessage({ code: "token_used" })).toBe(GENERIC_MESSAGE);
    // Every other code is A2's, the door's daily limit and a suspended account among them.
    for (const code of ["daily_limit", "account_unavailable", "channel_unavailable", "rate_limited", "unavailable"]) {
      expect(doorMessage({ code }), code).toBe(apiMessage({ code }));
      expect(SIGN_IN_MESSAGES[code], code).toBeTruthy();
    }
  });

  it("Firebase's own refusals read as the API's sentences for the same refusal, as the app reads them (FIREBASE-SMS)", () => {
    expect(smsMessage("auth/invalid-verification-code")).toBe(SIGN_IN_MESSAGES.wrong_code);
    for (const c of ["auth/code-expired", "auth/missing-verification-code"]) expect(smsMessage(c), c).toBe(SIGN_IN_MESSAGES.expired);
    expect(smsMessage("auth/too-many-requests")).toBe(SIGN_IN_MESSAGES.rate_limited);
    for (const c of ["auth/invalid-phone-number", "auth/missing-phone-number"]) expect(smsMessage(c), c).toBe(SIGN_IN_MESSAGES.invalid_phone);
    expect(smsMessage("auth/network-request-failed")).toBe(SIGN_IN_MESSAGES.unavailable);
    for (const c of ["auth/quota-exceeded", "auth/operation-not-allowed", "auth/app-not-authorized", "auth/missing-client-identifier",
      "auth/invalid-app-credential", "auth/missing-app-credential", "auth/invalid-api-key", "auth/captcha-check-failed", "sms/not-configured"]) {
      expect(smsMessage(c), c).toBe(SIGN_IN_MESSAGES.channel_unavailable);
    }
    for (const c of ["auth/internal-error", "auth/user-disabled", undefined]) expect(smsMessage(c), String(c)).toBe(GENERIC_MESSAGE);
    // CONTROL: the sentences differ, so each line above chose.
    expect(new Set([SIGN_IN_MESSAGES.wrong_code, SIGN_IN_MESSAGES.expired, SIGN_IN_MESSAGES.rate_limited, SIGN_IN_MESSAGES.invalid_phone,
      SIGN_IN_MESSAGES.unavailable, SIGN_IN_MESSAGES.channel_unavailable, GENERIC_MESSAGE]).size).toBe(7);
  });

  it("and the outcomes A2 passes through by name (its default branch), and the session's refusals", () => {
    expect(routes).toContain("default: return fail(reply, 400, out.outcome);");
    for (const code of ["expired", "invalid_code", "no_pending_code", "token_expired", "token_invalid", "session_revoked", "network", "internal"]) {
      expect(SIGN_IN_MESSAGES[code], code).toBeTruthy();
    }
  });
});

describe("every refusal the offers' doors answer has a sentence (D13–D17)", () => {
  it("each literal code and conflict reason from quoteRefusal to the visit's door, and the visit's own reasons", () => {
    const routes = repo("backend/api/src/request-routes.ts");
    const start = routes.indexOf("const quoteRefusal = ");
    const end = routes.indexOf("app.post('/api/v1/requests/:id/status'", start);
    expect(start, "quoteRefusal").toBeGreaterThan(0);
    expect(end, "the status door, after the visit's").toBeGreaterThan(start);
    const body = routes.slice(start, end);
    const found = [...body.matchAll(/fail\(reply, \d+, '([a-z_]+)'(?:, \{ reason: '([a-z_]+)')?/g)].map((m) => ({ code: m[1], reason: m[2] }))
      // The one conflict whose reason is not a literal, the visit's `out.outcome`, is read by name below.
      .filter((f) => f.code !== "conflict" || f.reason !== undefined);
    // CONTROL: D13's, D14's, D16's and D15's refusals were read, 0489's among them.
    expect(found.length).toBeGreaterThan(30);
    expect(found.map((f) => f.reason ?? f.code)).toEqual(expect.arrayContaining(["not_picked", "same_price", "already_agreed", "note_required", "withdraw_limit", "quote_refused", "quote_withdrawn"]));
    // The visit's door (D17) answers its outcome as the reason (`reason: out.outcome`): core's three, by name.
    expect(body).toContain("default: return fail(reply, 409, 'conflict', { reason: out.outcome });");
    for (const reason of ["quote_not_live", "nothing_proposed", "own_proposal"]) found.push({ code: "conflict", reason });
    for (const f of found) {
      const table = f.code === "conflict" ? SIGN_IN_CONFLICTS : SIGN_IN_MESSAGES;
      const key = f.code === "conflict" ? f.reason! : f.code;
      expect({ ...f, said: Object.hasOwn(table, key) }).toEqual({ ...f, said: true });
      expect(apiMessage({ code: f.code, reason: f.reason }), key).not.toBe(GENERIC_MESSAGE);
    }
  });
});

describe("D15's refusals since 0512 (offrw B1)", () => {
  // Written out in full, not read from the table under test: the plan's §6.10 words for the two lists, the draft for a stale talk,
  // and the card's own line for a suspended contractor (the app's api_messages_test.dart says the same four).
  const NEW_REASONS: Readonly<Record<string, string>> = {
    stages_changed: "تغيّرت مراحل العرض، أعد فتح الصفحة ثم حاول مرة أخرى",
    lines_changed: "تغيّرت بنود السعر، أعد فتح الصفحة ثم حاول مرة أخرى",
    talk_moved: "تغيّر التفاوض على هذا العرض قبل أن ترسل. راجع آخر ما وصل ثم حاول مرة أخرى",
    contractor_away: "المقاول غير متاح حاليًا",
  };
  const CLOSED_STATES = ["quote_refused", "quote_withdrawn", "not_picked", "already_approved"];

  it("each new 409 reason says what it means, in the words of the Dart's line, as a conflict reason and nothing else", () => {
    for (const [reason, said] of Object.entries(NEW_REASONS)) {
      expect(apiMessage({ code: "conflict", reason }), reason).toBe(said);
      // The route answers two of them with the field the amounts were written for: a field changes nothing of a conflict's line.
      expect(apiMessage({ code: "conflict", reason, field: reason === "stages_changed" ? "stageAmounts" : "lineAmounts" }), reason).toBe(said);
      expect(dart, reason).toContain(`  '${reason}': '${said}',`);
      expect(Object.hasOwn(SIGN_IN_MESSAGES, reason), `${reason} is a 409 reason only: no code of that name in the main table`).toBe(false);
    }
    // CONTROL: four refusals, four sentences, none the generic line, so each line above chose.
    expect(new Set(Object.values(NEW_REASONS)).size).toBe(4);
    expect(Object.values(NEW_REASONS)).not.toContain(GENERIC_MESSAGE);
    expect(apiMessage({ code: "conflict", reason: "talk_moved" })).not.toBe(apiMessage({ code: "conflict", reason: "stages_changed" }));
  });

  // What this holds is the TABLE the contractor is answered from: four sentences of their own, none of them the generic line. It does not say who is answered by
  // them: the server's own tests hold that (API-RD-CLOSED-CODES), and a CUSTOMER whose rival's offer has closed is answered the generic `not_pending` line (the
  // review of round 17's B1, R2-L4), so a pin here must not claim the customer too.
  it("a quote that is closed answers its CONTRACTOR by its state, with four sentences of their own and not the generic «لم يعد هذا العرض قيد المراجعة»", () => {
    const generic = apiMessage({ code: "conflict", reason: "not_pending" });
    for (const reason of CLOSED_STATES) {
      expect(apiMessage({ code: "conflict", reason }), reason).not.toBe(GENERIC_MESSAGE);
      expect(apiMessage({ code: "conflict", reason }), reason).not.toBe(generic);
    }
    expect(new Set(CLOSED_STATES.map((reason) => apiMessage({ code: "conflict", reason }))).size).toBe(4);
  });

  it("every name the round's door passes through as its reason or its code (`out.outcome`) has a sentence, read from the route: the closed states, the lines' terms, the milestones'", () => {
    const routes = repo("backend/api/src/request-routes.ts");
    const start = routes.indexOf("app.post('/api/v1/requests/:id/applications/:appId/rounds'");
    const end = routes.indexOf("// D17 — a site visit", start);
    expect(start, "D15's route").toBeGreaterThan(0);
    expect(end, "D17, after it").toBeGreaterThan(start);
    const body = routes.slice(start, end);
    // `case 'a': case 'b': return fail(reply, 409, 'conflict', { reason: out.outcome })` and `return fail(reply, 422, out.outcome, …)`:
    // the names are not literals in a fail() call, so the literal reading above never meets them.
    const groups = [...body.matchAll(/((?:case '[a-z_]+':\s*)+)return fail\(reply, (\d+), ('conflict', \{ reason: )?out\.outcome\b/g)]
      .map((m) => ({ status: Number(m[2]), conflict: m[3] !== undefined, names: [...m[1].matchAll(/case '([a-z_]+)'/g)].map((c) => c[1]) }));
    // CONTROL: the three groups were read, whole.
    expect(groups.find((g) => g.conflict)?.names.sort()).toEqual([...CLOSED_STATES].sort());
    expect(groups.filter((g) => !g.conflict).flatMap((g) => g.names)).toEqual(expect.arrayContaining([
      "lines_mismatch", "lines_required", "total_required", "stages_undated", "period_required", "stage_unpriced", "stage_outside_period", "stage_same_end",
    ]));
    for (const g of groups) {
      for (const name of g.names) {
        const table = g.conflict ? SIGN_IN_CONFLICTS : SIGN_IN_MESSAGES;
        expect({ status: g.status, name, said: Object.hasOwn(table, name) }).toEqual({ status: g.status, name, said: true });
        expect(apiMessage({ code: g.conflict ? "conflict" : name, reason: g.conflict ? name : undefined }), name).not.toBe(GENERIC_MESSAGE);
      }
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
