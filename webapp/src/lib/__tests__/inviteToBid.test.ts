// منصة مقاولون — the invite-to-bid sheet on the new backend (W-8l): the app's InviteToBidSheet, by the contractor's id,
// through POST /requests/:id/invitations (0345). What each answer says — one set of sentences with the app's API build,
// held by its hash — which projects it offers, which it marks invited, the gate, and no Firebase in its reach.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import {
  INVITE_COPY, inviteResult, invitedKey, markInvited, projectsLanded, wasInvited, type FlagStore, type InviteSheet,
} from "@/lib/models/inviteToBid";
import { inviteToBid, myOpenProjects } from "@/lib/api/invitations";
import type { ApiResult } from "@/lib/api/client";

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
// Each `dynamic()` is a marker naming the module it would load, so the gate's choice is readable from its element.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>) => {
    const C = () => null;
    (C as unknown as { loads: string }).loads = /InviteToBidApi/.test(String(loader)) ? "api" : "?";
    return C;
  },
}));
const mark = vi.hoisted(() => ({ held: false }));
vi.mock("@/lib/auth/signedInMark", () => ({ holdsSignIn: () => mark.held, subscribeToMark: () => () => {} }));
vi.stubGlobal("document", { cookie: "" });

const SRC = join(__dirname, "..", "..");
const APP = join(SRC, "..", "..", "mobile-app", "lib");
const ID = "01890a5d-ac96-774b-bcce-b302099d0001", REQ = "01890a5d-ac96-774b-bcce-b302099d0002";
const ok = (invited: boolean): ApiResult<{ invited: boolean }> => ({ ok: true, status: 200, data: { invited } });
const no = (status: number, error: { code: string; reason?: string; field?: string }): ApiResult<{ invited: boolean }> =>
  ({ ok: false, status, error });
afterEach(() => { delete process.env.MOKAWLON_BUILT_FOR_SIGN_IN; mark.held = false; });

describe("what each answer says", () => {
  it("the seven sentences are the set agreed with the app's API build, in its order (sha256 of the seven, \\n-joined)", () => {
    const seven = [ok(true), ok(false), no(404, { code: "not_found" }), no(404, { code: "not_found", field: "contractorId" }),
      no(409, { code: "conflict", reason: "self" }), no(429, { code: "invitation_limit" }), no(0, { code: "network" })]
      .map((r) => inviteResult(r).message);
    expect(createHash("sha256").update(seven.join("\n")).digest("hex"))
      .toBe("3fcd0de46a74d9f8cd7f36e6260d2484f29e1181f9c3a458d4a5d712f08ffc15");
  });

  it("each answer: sent and invited already mark the row and close; a project gone or closed drops its row; the rest close or stay", () => {
    expect(inviteResult(ok(true))).toEqual({ message: "تم إرسال الدعوة", mark: true, drop: false, close: true });
    expect(inviteResult(ok(false))).toEqual({ message: "سبق أن دعوت هذا المقاول لهذا المشروع", mark: true, drop: false, close: true });
    for (const r of [no(404, { code: "not_found" }), no(409, { code: "conflict", reason: "not_open" })]) {
      expect(inviteResult(r)).toEqual({ message: "هذا المشروع لم يعد مفتوحًا للعروض", mark: false, drop: true, close: false });
    }
    expect(inviteResult(no(404, { code: "not_found", field: "contractorId" })).close).toBe(true);
    expect(inviteResult(no(409, { code: "conflict", reason: "self" })).message).toBe("لا يمكنك دعوة نفسك");
    expect(inviteResult(no(429, { code: "invitation_limit" })))
      .toEqual({ message: "وصلت إلى الحد المسموح من الدعوات، حاول لاحقًا", mark: false, drop: false, close: false });
    expect(inviteResult(no(500, { code: "internal" })).message).toBe("تعذر إرسال الدعوة، حاول مرة أخرى");
  });

  it("by the CODE, as the app reads ApiException.code: another 429 or a 404 that is no envelope of the API's is a failure (n1)", () => {
    const failed = { message: "تعذر إرسال الدعوة، حاول مرة أخرى", mark: false, drop: false, close: false };
    expect(inviteResult(no(429, { code: "rate_limited" }))).toEqual(failed);
    expect(inviteResult(no(404, { code: "internal" }))).toEqual(failed);
    expect(inviteResult(no(409, { code: "internal" }))).toEqual(failed);
    // A reason is read only on a conflict: another code's reason says nothing of the project or the visitor.
    expect(inviteResult(no(409, { code: "invalid", reason: "self" }))).toEqual(failed);
    expect(inviteResult(no(409, { code: "invalid", reason: "not_open" }))).toEqual(failed);
    // CONTROL: the route's own codes still read as before.
    expect(inviteResult(no(429, { code: "invitation_limit" })).message).toBe("وصلت إلى الحد المسموح من الدعوات، حاول لاحقًا");
    expect(inviteResult(no(404, { code: "not_found" })).drop).toBe(true);
  });

  it("the sheet's own words are the app's, read from InviteToBidSheet and the contractor page's action", () => {
    // Adjacent Dart literals are one string: 'a' 'b' reads as 'ab'.
    const dart = (f: string) => readFileSync(join(APP, f), "utf8").replace(/'\s*\n\s*'/g, "");
    const sheet = dart("ui/widgets/request/invite_to_bid_sheet.dart");
    for (const s of [INVITE_COPY.subtitle, INVITE_COPY.empty, INVITE_COPY.invite, INVITE_COPY.invited,
      "تم إرسال الدعوة", "سبق أن دعوت هذا المقاول لهذا المشروع", "تعذر إرسال الدعوة، حاول مرة أخرى"]) {
      expect(sheet, s).toContain(`'${s}'`);
    }
    expect(sheet).toContain("'دعوة ${widget.contractorName} للتقديم'");
    expect(INVITE_COPY.title("مؤسسة البناء")).toBe("دعوة مؤسسة البناء للتقديم");
    expect(dart("ui/pages/each_worker_page.dart")).toContain(`'${INVITE_COPY.open}'`);
  });
});

describe("the requests it sends", () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(url.includes("invitations") ? { invited: true } : { items: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;

  it("POST /requests/:id/invitations with the contractor's id and nothing else; D9 for the open projects only", async () => {
    expect(await inviteToBid(REQ, ID, fetcher)).toEqual({ ok: true, status: 200, data: { invited: true } });
    expect(seen[0].url).toBe(`/api/v1/requests/${REQ}/invitations`);
    expect(seen[0].init.method).toBe("POST");
    expect(JSON.parse(String(seen[0].init.body))).toEqual({ contractorId: ID });
    await myOpenProjects(fetcher);
    expect(seen[1].url).toBe("/api/v1/me/requests?status=open&limit=50");
    expect(seen[1].init.method).toBe("GET");
  });
});

describe("the browser's flags, the app's `invited|…`", () => {
  const memory = (): FlagStore & { map: Map<string, string> } => {
    const map = new Map<string, string>();
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); } };
  };

  it("a project invited from this browser reads invited, for this contractor and project only", () => {
    const s = memory();
    expect(wasInvited(s, ID, REQ)).toBe(false);
    markInvited(s, ID, REQ);
    expect([...s.map.keys()]).toEqual([invitedKey(ID, REQ)]);
    expect(wasInvited(s, ID, REQ)).toBe(true);
    expect(wasInvited(s, ID, "01890a5d-ac96-774b-bcce-b302099d0003")).toBe(false);
  });

  it("storage that is missing or refuses is 'not invited', and a refused write throws nothing", () => {
    const refusing: FlagStore = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(wasInvited(refusing, ID, REQ)).toBe(false);
    expect(() => markInvited(refusing, ID, REQ)).not.toThrow();
    expect(wasInvited(null, ID, REQ)).toBe(false);
  });
});

describe("the gate", () => {
  async function gate(build: "api" | "firebase") {
    vi.resetModules();
    process.env.MOKAWLON_BUILT_FOR_SIGN_IN = build;
    return (await import("@/components/InviteToBid")).InviteToBid;
  }
  type El = { type: { loads?: string }; props: Record<string, unknown> } | null;

  it("a build for the new backend, signed in by the API's mark: the API half, with the contractor's id and name", async () => {
    const InviteToBid = await gate("api");
    mark.held = true;
    const el = InviteToBid({ contractorId: ID, contractorName: "مؤسسة البناء" }) as unknown as El;
    // Inside the customer check (PARITY-INVITE), which is asked for this contractor's id.
    expect((el?.type as unknown as { name?: string }).name).toBe("ForCustomers");
    expect(el?.props).toMatchObject({ contractorId: ID });
    const api = el?.props.children as El;
    expect(api?.type.loads).toBe("api");
    expect(api?.props).toMatchObject({ contractorId: ID, contractorName: "مؤسسة البناء" });
  });

  it("signed out, or a Firebase build even signed in: nothing at all", async () => {
    expect((await gate("api"))({ contractorId: ID, contractorName: "x" })).toBeNull();
    mark.held = true;
    expect((await gate("firebase"))({ contractorId: ID, contractorName: "x" })).toBeNull();
  });

  it("the API half pulls in no Firebase", () => {
    expect(readFileSync(join(SRC, "components/InviteToBidApi.tsx"), "utf8")).not.toMatch(/firebase\/|@\/lib\/firebase/);
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/InviteToBidApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("the contractor page mounts it by the contractor's account id, when its actions grant it", () => {
    const page = readFileSync(join(SRC, "app/contractor/[address]/page.tsx"), "utf8");
    expect(page).toContain("{actions.invite && worker.saveKey && (");
    expect(page).toContain('<InviteToBid contractorId={worker.saveKey} contractorName={worker.name || "مقاول"} />');
  });
});

describe("the sheet D9's answer lands on (the W-8i review's G1)", () => {
  const items = [{ id: REQ, details: "ترميم", budgetMin: 0, budgetMax: 0 }];
  const answer: ApiResult<{ items: typeof items }> = { ok: true, status: 200, data: { items } };
  const refused: ApiResult<{ items: typeof items }> = { ok: false, status: 0, error: { code: "network" } };

  it("only a sheet still waiting takes it: one closed meanwhile stays closed, one drawn is not drawn again", () => {
    expect(projectsLanded(null, answer), "closed before D9 answered").toBeNull();
    expect(projectsLanded(null, refused)).toBeNull();
    const drawn: InviteSheet = { state: "ready", projects: [] };
    expect(projectsLanded(drawn, answer)).toBe(drawn);
    // CONTROL: a sheet still waiting is drawn with the answer, or as refused.
    expect(projectsLanded({ state: "loading" }, answer)).toEqual({ state: "ready", projects: items });
    expect(projectsLanded({ state: "loading" }, refused)).toEqual({ state: "failed" });
  });

  it("the view lands it through that rule and no other, and closes through one door that gives focus back", () => {
    const view = readFileSync(join(SRC, "components", "InviteToBidApi.tsx"), "utf8");
    expect(view).toContain("setSheet((now) => projectsLanded(now, r));");
    expect(view.match(/setSheet\(/g), "the four: closed, waiting, landed, a row dropped").toHaveLength(4);
    expect(view).not.toMatch(/setSheet\(r\.ok/);
    // Escape, «إغلاق» and an answer that closes all go through close(), which focuses the opener (n3).
    expect(view).toMatch(/function close\(\) \{\s*isOpen\.current = false;\s*setSheet\(null\);\s*opener\.current\?\.focus\(\);\s*\}/);
    expect(view).toContain('if (e.key === "Escape") close(); else keepTabInside(e);');
    expect(view).toContain("onClick={close}");
    // An answer closes only a sheet still open: one the visitor closed while the invitation was out is not closed
    // again, and the focus is not taken from where they moved it (G3).
    expect(view).toContain("if (out.close && isOpen.current) close();");
    expect(view).toMatch(/async function open\(\) \{\s*isOpen\.current = true;/);
    expect(view.match(/isOpen\.current = /g), "set in open() and close() alone").toHaveLength(2);
    expect(view).toContain("<button ref={opener}");
  });
});
