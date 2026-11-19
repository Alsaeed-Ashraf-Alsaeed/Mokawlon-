// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The board's «تعديل» on the wire, as the cubit's editAskedSeriveDetails sends it on the app's API build: the project read
// whole as its owner (D10, GET /me/requests/:id), the description changed and nothing else, and the whole sent back through
// D4 (PATCH /requests/:id). A refusal is the app's words by its reason, else the box's own line; edit_hired is said so.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The new backend's photo pipeline, stood in (W-2d's, tested there): the engine imports it; this edit sends no photo.
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => ({ ok: false, code: "unsupported_type" }) }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async () => ({ ok: false, status: 0, error: { code: "network" } }) }));

import { editDetails } from "@/components/me/apiRequestEngine";
import { EDIT_DETAILS } from "@/lib/models/boardOwn";

const ROOT = join(__dirname, "..", "..", "..", "..");
const CUBIT = readFileSync(join(ROOT, "mobile-app/lib/logic/users_cubit/user_cubit.dart"), "utf8");
const P = "01890a5d-ac96-774b-bcce-b302099e0042";
const SENTENCE = /^ {2}'edit_hired': '([^']*)',$/m.exec(readFileSync(join(ROOT, "mobile-app/lib/data/api/api_messages.dart"), "utf8"))?.[1] ?? "";

/** D10's row (request-routes.ts MY_REQUEST_ONE), as the API answers it. */
const WHOLE = {
  id: P, slug: "villa", details: "الوصف القديم للمشروع", status: "open", reviewNote: "", cityId: 10, districtId: 4,
  projectTypeKey: "villa_renovation", contractScope: "supply_and_build", budgetMin: 20000, budgetMax: 40000, isUrgent: false,
  applicationsCount: 2, views: 9, tradeIds: [3], sitePhotos: [{ uploadId: "u1", url: "https://f/1.jpg" }],
  inspirationPhotos: [], locationUrl: "", lat: null, lng: null, specs: { floors: 2 }, postedAt: "2026-11-18T10:00:00.000Z",
  publishedAt: "2026-11-18T11:00:00.000Z", completedAt: null, cancelledAt: null, hireChatId: null,
};

type Answer = [number, unknown];
const sent: { method: string; url: string; body: unknown }[] = [];
function api(routes: Record<string, Answer>) {
  sent.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    sent.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const [status, body] = routes[`${method} ${url}`] ?? [500, null];
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }));
}
afterEach(() => vi.unstubAllGlobals());

describe("the board's «تعديل» on the wire", () => {
  it("the app's order: the whole project read first, then D4 (the cubit's editAskedSeriveDetails)", () => {
    const edit = CUBIT.slice(CUBIT.indexOf("Future<bool> editAskedSeriveDetails("), CUBIT.indexOf("/// Files one round of a negotiation"));
    expect(edit.indexOf("await _mine.fetchMineDetail(")).toBeGreaterThan(0);
    expect(edit.indexOf("whole.serviceDetails = newDeatils;")).toBeGreaterThan(edit.indexOf("await _mine.fetchMineDetail("));
    expect(edit.indexOf("await _requests.updateContent(whole);")).toBeGreaterThan(edit.indexOf("whole.serviceDetails = newDeatils;"));
  });

  it("D10, then D4 with every field as read and the new description trimmed", async () => {
    api({ [`GET /api/v1/me/requests/${P}`]: [200, WHOLE], [`PATCH /api/v1/requests/${P}`]: [200, { id: P, status: "open" }] });
    expect(await editDetails(P, "  الوصف الجديد للمشروع  ")).toEqual({ ok: true });
    expect(sent.map((s) => `${s.method} ${s.url}`)).toEqual([`GET /api/v1/me/requests/${P}`, `PATCH /api/v1/requests/${P}`]);
    expect(sent[1].body).toEqual({
      details: "الوصف الجديد للمشروع", cityId: 10, districtId: 4, lat: null, lng: null, locationUrl: "",
      projectTypeKey: "villa_renovation", contractScope: "supply_and_build", budgetMin: 20000, budgetMax: 40000,
      isUrgent: false, specs: { floors: 2 }, tradeIds: [3], sitePhotos: [{ uploadId: "u1" }], inspirationPhotos: [],
    });
  });

  it("edit_hired is said in the app's sentence and marked for the board to read itself again", async () => {
    api({ [`GET /api/v1/me/requests/${P}`]: [200, WHOLE], [`PATCH /api/v1/requests/${P}`]: [409, { error: { code: "conflict", reason: "edit_hired" } }] });
    expect(SENTENCE).not.toBe("");
    expect(await editDetails(P, "الوصف الجديد للمشروع")).toEqual({ ok: false, message: SENTENCE, hired: true });
  });

  it("a project that is not the visitor's sends nothing; a refusal the table does not name is the box's line", async () => {
    api({ [`GET /api/v1/me/requests/${P}`]: [404, { error: { code: "not_found" } }] });
    const gone = await editDetails(P, "الوصف الجديد للمشروع");
    expect(gone.ok).toBe(false);
    expect(sent.map((s) => s.method)).toEqual(["GET"]);
    api({ [`GET /api/v1/me/requests/${P}`]: [200, WHOLE], [`PATCH /api/v1/requests/${P}`]: [409, { error: { code: "conflict", reason: "a_reason_nobody_names" } }] });
    expect(await editDetails(P, "الوصف الجديد للمشروع")).toEqual({ ok: false, message: EDIT_DETAILS.failed, hired: false });
  });
});
