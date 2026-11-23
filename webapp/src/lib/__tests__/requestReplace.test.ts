// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عدّل وأعد الإرسال» on the wire (0511, B0 of the offers lane; APP-FAIL-TIMEOUT, LOW-10): the save that got no answer is READ before the
// site speaks (the old address's `replacedBy`: replaced is a success the page opens by the new id and says «تم الإرسال»; not replaced is the
// error's own sentence), every 409 of the save says the page must read the project again and a 429 says nothing of the kind, and the owner's
// old link for a replaced project answers its replacement. Held to the app's cubit (user_cubit.dart `updateAskedServiceFromCubit`,
// `_replacementAfterNoAnswer`), requests_owner.dart (`fetchMineDetail`) and api_messages.dart, which this file read at the app's head.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { RequestFields, RequestKept } from "@/components/me/requestEngine";

// The new backend's photo pipeline, stood in (W-2d's, tested there).
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => ({ ok: false, code: "unsupported_type" }) }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async () => ({ ok: false, status: 0, error: { code: "network" } }) }));

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");

const OLD = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const NEW = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
const PATCH = `PATCH /api/v1/requests/${OLD}`;
const READ_OLD = `GET /api/v1/me/requests/${OLD}`;

type Answer = [number, unknown] | "throws";
/** The global fetch, answering by method and path, recording each call. */
function api(routes: Record<string, Answer>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(call);
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(answer[1] === null ? null : JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
const CATALOGUES: Record<string, Answer> = {
  "GET /api/v1/places": [200, { regions: [{ id: 1, name: "منطقة الرياض" }], cities: [{ id: 10, name: "الرياض", regionId: 1, isRegion: false }], districts: [] }],
  "GET /api/v1/trades": [200, { items: [{ id: 3, label: "سباك" }] }],
};
const FIELDS: RequestFields = {
  typeKey: "", scope: "", specs: {}, city: "الرياض", locationUrl: "", lat: null, lng: null, budgetMin: "", budgetMax: "",
  services: ["سباك"], isUrgent: false, details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة كاملة", photos: [],
};
const KEPT: RequestKept = { districtId: null, lat: null, lng: null, inspiration: [] };
const SAVE_NETWORK = "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت";

beforeEach(async () => {
  (await import("@/lib/api/placeIds")).forgetPlaceIds();
  (await import("@/lib/api/catalogues")).forgetCatalogues();
});
afterEach(() => vi.unstubAllGlobals());

async function save() {
  const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
  const { askedServiceFromJson } = await import("@/lib/models/askedService");
  return apiRequestEngine.save(askedServiceFromJson({}, { id: OLD }), FIELDS, null, KEPT);
}
const reads = (calls: string[]) => calls.filter((c) => c.startsWith("GET /api/v1/me/requests"));

describe("a save that got no answer is READ before the site speaks (APP-FAIL-TIMEOUT)", () => {
  it("a timeout or a server fault, and the old address answers 404 naming its replacement: the save is a success the page opens by the NEW id, `recovered`, after ONE read of the OLD id", async () => {
    for (const patch of ["throws", [500, { error: { code: "internal" } }], [502, null], [503, { error: { code: "unavailable" } }]] as Answer[]) {
      const calls = api({ ...CATALOGUES, [PATCH]: patch, [READ_OLD]: [404, { error: { code: "not_found", replacedBy: NEW } }] });
      expect(await save(), JSON.stringify(patch)).toEqual({ ok: true, id: NEW, recovered: true });
      expect(reads(calls), JSON.stringify(patch)).toEqual([READ_OLD]);
      // The write was sent once and not again: the site never repeats a save of its own.
      expect(calls.filter((c) => c.startsWith("PATCH"))).toEqual([PATCH]);
    }
  });

  it("not replaced, the error's own sentence — the old address answers as itself, answers a plain 404, fails, or names itself — nothing claimed, ONE read each", async () => {
    for (const read of [
      [200, { id: OLD, status: "rejected" }], [404, { error: { code: "not_found" } }], "throws", [500, null],
      [404, { error: { code: "not_found", replacedBy: OLD } }], [404, { error: { code: "not_found", replacedBy: "" } }], [404, { error: { code: "not_found", replacedBy: 7 } }],
    ] as Answer[]) {
      const calls = api({ ...CATALOGUES, [PATCH]: "throws", [READ_OLD]: read });
      const done = await save();
      expect(done, JSON.stringify(read)).toEqual({ ok: false, message: SAVE_NETWORK, refusal: { status: 0, error: { code: "network" } } });
      expect(reads(calls), JSON.stringify(read)).toEqual([READ_OLD]);
    }
    // A 5xx that is not replaced says the error too, with the server fault's own words.
    api({ ...CATALOGUES, [PATCH]: [503, { error: { code: "unavailable" } }], [READ_OLD]: [200, { id: OLD }] });
    const fault = await save();
    expect(fault.ok).toBe(false);
    expect(fault).not.toHaveProperty("recovered");
  });

  it("read only when there was NO answer: an answered refusal of any other status never reads before it speaks", async () => {
    for (const [status, body] of [[404, { error: { code: "not_found" } }], [422, { error: { code: "invalid", field: "details" } }], [403, { error: { code: "forbidden" } }], [429, { error: { code: "replace_limit" } }]] as const) {
      const calls = api({ ...CATALOGUES, [PATCH]: [status, body], [READ_OLD]: [404, { error: { code: "not_found", replacedBy: NEW } }] });
      const done = await save();
      expect(done.ok, String(status)).toBe(false);
      expect(reads(calls), String(status)).toEqual([]);
    }
  });

  it("the app does the same, on the same two kinds of no-answer, and says «تم الإرسال» for it", () => {
    const cubit = repo("mobile-app/lib/logic/users_cubit/user_cubit.dart");
    expect(cubit).toContain("if (e.isNetwork || e.status >= 500) {");
    expect(cubit).toContain("final AskedService? replaced = await _replacementAfterNoAnswer(edited);");
    expect(cubit).toContain("return now != null && now.apiId != edited.apiId ? now : null;");
    expect(cubit).toContain("lastReplacementRecovered = true;");
    expect(repo("mobile-app/lib/ui/pages/full_asked_service_page.dart")).toContain("const String kReplaceSentLine = 'تم الإرسال';");
  });
});

describe("EVERY 409 reads again, NEVER A 429 (the site's page reads; the engine says which)", () => {
  it("each 409 of the save carries `reread`: the project is not what the page held, so the page reads it again", async () => {
    for (const reason of ["edit_locked", "edit_hired", "photo_gone", "photo_has_upload", "duplicate_request"]) {
      const body = { error: { code: "conflict", reason } };
      const calls = api({ ...CATALOGUES, [PATCH]: [409, body] });
      const done = await save();
      expect(done, reason).toMatchObject({ ok: false, reread: true, refusal: { status: 409, error: body.error } });
      // The engine does not read itself: the page's server read is the reading (`router.refresh()`), once.
      expect(reads(calls), reason).toEqual([]);
    }
    const cubit = repo("mobile-app/lib/logic/users_cubit/user_cubit.dart");
    expect(cubit).toContain("} else if (e.status == 409) {");
    expect(cubit).toContain("await refreshMyProjectState(edited);");
  });

  it("a 429 (`replace_limit`) says its own sentence and reads NOTHING again, as every other refusal that changed nothing", async () => {
    const calls = api({ ...CATALOGUES, [PATCH]: [429, { error: { code: "replace_limit" } }] });
    const done = await save();
    expect(done).toEqual({
      ok: false, message: "أعدت إرسال المشروع مرات كثيرة. حاول مرة أخرى بعد قليل",
      refusal: { status: 429, error: { code: "replace_limit" } },
    });
    expect(done).not.toHaveProperty("reread");
    expect(reads(calls)).toEqual([]);
    for (const [status, body] of [[404, { error: { code: "not_found" } }], [422, { error: { code: "invalid" } }], [403, { error: { code: "forbidden" } }]] as const) {
      api({ ...CATALOGUES, [PATCH]: [status, body] });
      expect(await save(), String(status)).not.toHaveProperty("reread");
    }
  });

  it("the form reads the page again on `reread`, after it has drawn the refusal and before it returns — and the page's own read is what the project is now", () => {
    const form = repo("webapp/src/components/me/RequestForm.tsx");
    expect(form).toMatch(/setError\(named\.length > 0 \? "" : done\.message\);(?:\s*\/\/[^\n]*)*\s+if \(done\.reread\) router\.refresh\(\);\s+if \(named\.length > 0\)/);
    expect(form.match(/router\.refresh\(\)/g)).toHaveLength(2);
  });
});

describe("the owner's old link for a replaced project answers its replacement (D10's 404 `error.replacedBy`)", () => {
  it("replacementOfOwn: the id the 404 names, by ONE read of the old address, encoded; anything else is none", async () => {
    const { replacementOfOwn } = await import("@/lib/api/requests");
    let calls = api({ [READ_OLD]: [404, { error: { code: "not_found", replacedBy: NEW } }] });
    expect(await replacementOfOwn(OLD)).toBe(NEW);
    expect(calls).toEqual([READ_OLD]);
    calls = api({ [`GET /api/v1/me/requests/${encodeURIComponent("a b/c")}`]: [404, { error: { code: "not_found", replacedBy: NEW } }] });
    expect(await replacementOfOwn("a b/c")).toBe(NEW);
    // A stranger's and a contractor's link is a plain 404; the project itself answers 200; a refusal or a lost answer is none.
    for (const read of [[404, { error: { code: "not_found" } }], [200, { id: OLD }], [401, { error: { code: "unauthenticated" } }], [500, null], "throws"] as Answer[]) {
      api({ [READ_OLD]: read });
      expect(await replacementOfOwn(OLD), JSON.stringify(read)).toBeNull();
    }
    // It names itself, or nothing usable: no hop to follow (the app's `to != id` guard).
    for (const replacedBy of [OLD, "", 7, null]) {
      api({ [READ_OLD]: [404, { error: { code: "not_found", replacedBy } }] });
      expect(await replacementOfOwn(OLD), String(replacedBy)).toBeNull();
    }
    // The app follows the same field once.
    const owner = repo("mobile-app/lib/data/api/requests_owner.dart");
    expect(owner).toContain("final Object? to = e.extra['replacedBy'];");
    expect(owner).toContain("if (to is String && to.isNotEmpty && to != id) return fetchMineDetail(phone: phone, id: to);");
  });

  it("replacementOfOwn reads past the browser's HTTP cache (the review's L6): a kept copy could say a project is still there that was replaced a moment ago", async () => {
    const { replacementOfOwn } = await import("@/lib/api/requests");
    const seen: Array<RequestCache | undefined> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      seen.push(init?.cache);
      return new Response(JSON.stringify({ error: { code: "not_found", replacedBy: NEW } }), { status: 404, headers: { "Content-Type": "application/json" } });
    }));
    expect(await replacementOfOwn(OLD)).toBe(NEW);
    expect(seen).toEqual(["no-store"]);
    // An explicit fetcher is the caller's own (the chat's already reads no-store).
    const own = vi.fn(async () => new Response(JSON.stringify({ id: OLD }), { status: 200 }));
    expect(await replacementOfOwn(OLD, own as unknown as typeof fetch)).toBeNull();
    expect(own).toHaveBeenCalledTimes(1);
  });

  it("the page's own old link: the project page and the edit page open the replacement, the others keep their read (requestEdit.test.ts draws it)", () => {
    expect(repo("webapp/src/app/me/requests/[date]/page.tsx")).toContain("const to = await replacedProjectOf(serviceDate);");
    expect(repo("webapp/src/app/me/requests/[date]/edit/page.tsx")).toContain("if (\"replacedBy\" in found) redirect(`/me/requests/${encodeURIComponent(found.replacedBy)}`);");
  });
});

describe("`restore_replaced`: a moderator's restore of a report's takedown of a project its customer replaced (409), in the conflicts' table alone", () => {
  it("is the app's sentence word for word, said for a 409 by its reason and for a bare reason, and is not a code of the main table", async () => {
    const { SIGN_IN_CONFLICTS, SIGN_IN_MESSAGES, apiMessage, writeFailureText } = await import("@/lib/api/messages");
    const SENTENCE = "لا يمكن إعادة هذا المشروع: أعاد صاحبه إرساله كمشروع جديد";
    expect(SIGN_IN_CONFLICTS.restore_replaced).toBe(SENTENCE);
    expect(apiMessage({ code: "conflict", reason: "restore_replaced" })).toBe(SENTENCE);
    expect(apiMessage("restore_replaced")).toBe(SENTENCE);
    // The token-keyed helper reads the main table alone, as the app's (`kApiMessages[error] ?? otherwise`): a conflict-only reason is said by
    // apiMessage, which every client that gets the restore door uses.
    expect(writeFailureText("restore_replaced", "تعذر")).toBe("تعذر");
    expect(repo("mobile-app/lib/data/api/api_messages.dart")).toContain("kApiMessages[error] ?? otherwise;");
    expect(Object.hasOwn(SIGN_IN_MESSAGES, "restore_replaced")).toBe(false);
    // The Dart: once, in kApiConflictMessages, and not in kApiMessages (which ends before it).
    const dart = repo("mobile-app/lib/data/api/api_messages.dart");
    expect(dart.split(`'restore_replaced': '${SENTENCE}',`)).toHaveLength(2);
    const at = dart.indexOf(`'restore_replaced': '${SENTENCE}',`);
    expect(at).toBeGreaterThan(dart.indexOf("const Map<String, String> kApiConflictMessages = <String, String>{"));
  });
});

describe("the two new sentences of 0511 are the engine's, in the app's words", () => {
  it("`edit_locked` (a 409 reason, in both tables) and `replace_limit` (a 429 code) come out of a save as the app's tables say them", async () => {
    const { SIGN_IN_CONFLICTS, SIGN_IN_MESSAGES } = await import("@/lib/api/messages");
    const LOCKED = "لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره";
    const LIMIT = "أعدت إرسال المشروع مرات كثيرة. حاول مرة أخرى بعد قليل";
    expect([SIGN_IN_MESSAGES.edit_locked, SIGN_IN_CONFLICTS.edit_locked, SIGN_IN_MESSAGES.replace_limit]).toEqual([LOCKED, LOCKED, LIMIT]);
    expect(Object.hasOwn(SIGN_IN_CONFLICTS, "replace_limit")).toBe(false);
    const dart = repo("mobile-app/lib/data/api/api_messages.dart");
    expect(dart.split(`'edit_locked': '${LOCKED}',`)).toHaveLength(3);
    expect(dart.split(`'replace_limit': '${LIMIT}',`)).toHaveLength(2);
    api({ ...CATALOGUES, [PATCH]: [409, { error: { code: "conflict", reason: "edit_locked" } }] });
    expect(await save()).toMatchObject({ ok: false, message: LOCKED });
    api({ ...CATALOGUES, [PATCH]: [429, { error: { code: "replace_limit" } }] });
    expect(await save()).toMatchObject({ ok: false, message: LIMIT });
  });
});
