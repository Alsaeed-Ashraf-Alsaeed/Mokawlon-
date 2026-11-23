// منصة مقاولون — the door's one refresh (W-2z): a request the API refused for its access token is asked once more after
// one refresh, as the app's ApiClient asks, so a page's signed-in widgets outlive the token's fifteen minutes (the
// W-2x review's F1 and F2). Against a fetch that answers the refresh and the request each from its own script.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it, expect, vi } from "vitest";
import { filesWhere } from "./codeScan";
import { apiGet, apiPost, apiRequest } from "../api/client";
import { REFRESH_FIRST, SESSION_OVER, logout, refresh, verifyCode } from "../api/auth";
import { onSignInEnded, subscribeToMark } from "../auth/signedInMark";

type Answer = [number, unknown] | "throws";
/** A fetch whose refreshes take `refreshes` in turn and every other request `requests`, recording each URL asked. */
function scripted(requests: Answer[], refreshes: Answer[] = []) {
  const asked: string[] = [];
  const bodies: (string | undefined)[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    asked.push(url);
    bodies.push(init.body as string | undefined);
    const next = url === "/api/v1/auth/refresh" ? refreshes.shift() : requests.shift();
    if (next === undefined) throw new Error(`nothing scripted for ${url}`);
    if (next === "throws") throw new TypeError("Failed to fetch");
    const [status, body] = next;
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { asked, bodies, fetcher };
}
const refused = (code: string, status = 401): Answer => [status, { error: { code } }];
const RENEWED: Answer = [200, { accountId: "a-1" }];
const SAVED = "/api/v1/me/saved/contractors";

describe("a request refused for its access token", () => {
  for (const code of REFRESH_FIRST) {
    it(`${code}: one refresh, then the same request once more, and its answer`, async () => {
      const f = scripted([refused(code), [200, { ids: ["c-1"] }]], [RENEWED]);
      expect(await apiGet("/me/saved/contractors", f.fetcher)).toEqual({ ok: true, status: 200, data: { ids: ["c-1"] } });
      expect(f.asked).toEqual([SAVED, "/api/v1/auth/refresh", SAVED]);
    });
  }

  it("is asked again with what it first sent: the method and the body", async () => {
    const f = scripted([refused("unauthenticated"), [200, { counted: true }]], [RENEWED]);
    expect(await apiPost("/requests/r-1/views", {}, f.fetcher)).toEqual({ ok: true, status: 200, data: { counted: true } });
    expect(f.asked).toEqual(["/api/v1/requests/r-1/views", "/api/v1/auth/refresh", "/api/v1/requests/r-1/views"]);
    expect([f.bodies[0], f.bodies[2]]).toEqual(["{}", "{}"]);
  });

  it("is asked again only once: refused again after a refresh that renewed it, that refusal stands", async () => {
    const f = scripted([refused("token_expired"), refused("token_expired")], [RENEWED]);
    expect(await apiGet("/me/saved/contractors", f.fetcher)).toEqual({ ok: false, status: 401, error: { code: "token_expired" } });
    expect(f.asked).toEqual([SAVED, "/api/v1/auth/refresh", SAVED]);
  });

  it("after a refresh the API refused, is asked once more as a guest, as the app asks an optional sign-in, and that answer stands", async () => {
    const guest = scripted([refused("unauthenticated"), [200, { counted: false }]], [refused("token_invalid")]);
    expect(await apiPost("/properties/p-1/views", {}, guest.fetcher)).toEqual({ ok: true, status: 200, data: { counted: false } });
    expect(guest.asked).toEqual(["/api/v1/properties/p-1/views", "/api/v1/auth/refresh", "/api/v1/properties/p-1/views"]);
    const needs = scripted([refused("unauthenticated"), refused("unauthenticated")], [refused("session_revoked")]);
    expect(await apiGet("/me/saved/contractors", needs.fetcher)).toEqual({ ok: false, status: 401, error: { code: "unauthenticated" } });
    expect(needs.asked).toHaveLength(3);
  });

  it("a sign-in ended elsewhere while the token lives (session_revoked): one refresh, refused, the mark's readers told, and the request once more as a guest (the W-2z review's F1)", async () => {
    expect([...SESSION_OVER]).toEqual(["session_revoked"]);
    let told = 0;
    const off = subscribeToMark(() => { told++; });
    try {
      const guest = scripted([refused("session_revoked"), [200, { counted: false }]], [refused("session_revoked")]);
      expect(await apiPost("/requests/r-1/views", {}, guest.fetcher)).toEqual({ ok: true, status: 200, data: { counted: false } });
      expect(guest.asked).toEqual(["/api/v1/requests/r-1/views", "/api/v1/auth/refresh", "/api/v1/requests/r-1/views"]);
      expect(told).toBe(1);
      // A route that needs a sign-in refuses the guest again, and that refusal stands: asked once more, never twice.
      const needs = scripted([refused("session_revoked"), refused("unauthenticated")], [refused("session_revoked")]);
      expect(await apiGet("/me/saved/contractors", needs.fetcher)).toEqual({ ok: false, status: 401, error: { code: "unauthenticated" } });
      expect(needs.asked).toEqual([SAVED, "/api/v1/auth/refresh", SAVED]);
    } finally { off(); }
  });

  it("a refresh with no answer, or a failing one, is this request's failure, and it is not asked again", async () => {
    const silent = scripted([refused("token_expired")], ["throws"]);
    expect(await apiGet("/me/saved/contractors", silent.fetcher)).toEqual({ ok: false, status: 0, error: { code: "network" } });
    expect(silent.asked).toEqual([SAVED, "/api/v1/auth/refresh"]);
    const broken = scripted([refused("token_expired")], [[503, { error: { code: "unavailable" } }]]);
    expect(await apiGet("/me/saved/contractors", broken.fetcher)).toEqual({ ok: false, status: 503, error: { code: "unavailable" } });
    expect(broken.asked).toHaveLength(2);
  });

  it("requests refused together share one refresh", async () => {
    const f = scripted([refused("unauthenticated"), refused("unauthenticated"), [200, { ids: [] }], [200, { counted: true }]], [RENEWED]);
    const [saved, counted] = await Promise.all([apiGet("/me/saved/contractors", f.fetcher), apiPost("/requests/r-1/views", {}, f.fetcher)]);
    expect([saved.ok, counted.ok]).toEqual([true, true]);
    expect(f.asked.filter((u) => u === "/api/v1/auth/refresh")).toHaveLength(1);
  });
});

describe("what a request carries", () => {
  it("a DELETE its body when it has one (B6's code, W-11a), and asked again with it; with none, no body and no type", async () => {
    const f = scripted([refused("token_expired"), [200, { done: true }]], [RENEWED]);
    const typed: (string | null)[] = [];
    const seen = (async (url: string, init: RequestInit) => {
      typed.push(new Headers(init.headers).get("Content-Type"));
      return f.fetcher(url, init);
    }) as unknown as typeof fetch;
    expect(await apiRequest("DELETE", "/me", { code: "123456" }, seen)).toEqual({ ok: true, status: 200, data: { done: true } });
    expect([f.bodies[0], f.bodies[2]]).toEqual(['{"code":"123456"}', '{"code":"123456"}']);
    expect([typed[0], typed[2]]).toEqual(["application/json", "application/json"]);
    const none = scripted([[204, null]]);
    const noneTyped: (string | null)[] = [];
    await apiRequest("DELETE", "/me/photo", undefined, (async (url: string, init: RequestInit) => {
      noneTyped.push(new Headers(init.headers).get("Content-Type"));
      return none.fetcher(url, init);
    }) as unknown as typeof fetch);
    expect([none.bodies[0], noneTyped[0]]).toEqual([undefined, null]);
    // CONTROL: a GET sends no body even when handed one.
    const get = scripted([[200, {}]]);
    await apiRequest("GET", "/me", { code: "123456" }, get.fetcher);
    expect(get.bodies[0]).toBeUndefined();
  });
});

describe("what the door does not refresh", () => {
  it("any other refusal, or an answer, goes back as it came, with no refresh", async () => {
    // session_revoked is not among them since the W-2z review's F1: it ends the sign-in (above).
    for (const answer of [refused("forbidden"), refused("forbidden", 403), refused("not_found", 404), [200, { ok: 1 }] as Answer, [401, "<html/>"] as Answer]) {
      const f = scripted([answer]);
      await apiRequest("GET", "/me", undefined, f.fetcher);
      expect(f.asked).toEqual(["/api/v1/me"]);
    }
  });

  it("sign-in's own requests never go through it: they are the refresh, and the lock's", async () => {
    const f = scripted([refused("token_expired")]);
    expect(await verifyCode("+966500000001", "123456", f.fetcher)).toEqual({ ok: false, status: 401, error: { code: "token_expired" } });
    expect(f.asked).toEqual(["/api/v1/auth/otp/verify"]);
    // A5 keeps its own refresh, and asks it once (the W-1 review's rule), not once more through the door.
    const out = scripted([refused("token_expired"), [204, null]], [RENEWED]);
    expect(await logout(out.fetcher)).toEqual({ ok: true });
    expect(out.asked).toEqual(["/api/v1/auth/logout", "/api/v1/auth/refresh", "/api/v1/auth/logout"]);
  });
});

describe("a request sent signed or not at all (signedOnly; the W-10a review's H1)", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const REPORTS = "/api/v1/reports";

  it("after a refresh the API refused, the refusal stands: never asked again as a guest", async () => {
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    for (const code of [...REFRESH_FIRST, ...SESSION_OVER]) {
      const f = scripted([refused(code), [200, { id: "r-1" }]], [refused("session_revoked")]);
      expect(await apiRequest("POST", "/reports", {}, f.fetcher, { signedOnly: true }), code)
        .toEqual({ ok: false, status: 401, error: { code: "session_revoked" } });
      expect(f.asked).toEqual([REPORTS, "/api/v1/auth/refresh"]);
    }
  });

  it("after a refresh that renewed the token, asked once more, signed — as any request", async () => {
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    const f = scripted([refused("unauthenticated"), [200, { id: "r-1" }]], [RENEWED]);
    expect(await apiRequest("POST", "/reports", {}, f.fetcher, { signedOnly: true })).toEqual({ ok: true, status: 200, data: { id: "r-1" } });
    expect(f.asked).toEqual([REPORTS, "/api/v1/auth/refresh", REPORTS]);
  });

  it("with no mark in the browser, nothing is sent: a route that needs a sign-in's answer, and the gates told", async () => {
    let told = 0;
    const stop = subscribeToMark(() => { told += 1; });
    try {
      for (const cookie of ["", "mk_in=0", "other=1"]) {
        vi.stubGlobal("document", { cookie });
        const f = scripted([[200, { id: "r-1" }]]);
        expect(await apiRequest("POST", "/reports", {}, f.fetcher, { signedOnly: true }), cookie)
          .toEqual({ ok: false, status: 401, error: { code: "unauthenticated" } });
        expect(f.asked).toEqual([]);
      }
      expect(told).toBe(3);
      // And none in a renewed refresh's wake either: a mark gone by the second send is not sent unsigned.
      vi.stubGlobal("document", { cookie: "mk_in=1" });
      const f = scripted([refused("unauthenticated"), [200, { id: "r-1" }]], [RENEWED]);
      const sent = apiRequest("POST", "/reports", {}, f.fetcher, { signedOnly: true });
      await Promise.resolve();
      vi.stubGlobal("document", { cookie: "" });
      expect(await sent).toEqual({ ok: false, status: 401, error: { code: "unauthenticated" } });
      expect(f.asked).toEqual([REPORTS, "/api/v1/auth/refresh"]);
    } finally { stop(); }
  });

  it("left out, the door is as it was: a guest's road after a refused refresh, and no read of the mark", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const f = scripted([refused("session_revoked"), [200, { id: "r-1" }]], [refused("session_revoked")]);
    expect((await apiRequest("POST", "/reports", {}, f.fetcher)).ok).toBe(true);
    expect(f.asked).toEqual([REPORTS, "/api/v1/auth/refresh", REPORTS]);
  });
});

describe("a refused refresh ends the sign-in in place", () => {
  it("the gates are told when the API refuses a refresh, and only then", async () => {
    let told = 0;
    const stop = subscribeToMark(() => { told += 1; });
    try {
      await refresh(scripted([], [RENEWED]).fetcher);
      await refresh(scripted([], ["throws"]).fetcher);
      await refresh(scripted([], [[503, { error: { code: "unavailable" } }]]).fetcher);
      expect(told).toBe(0);
      await refresh(scripted([], [refused("session_revoked")]).fetcher);
      expect(told).toBe(1);
      await apiGet("/me/saved/contractors", scripted([refused("unauthenticated"), refused("unauthenticated")], [refused("token_invalid")]).fetcher);
      expect(told).toBe(2);
    } finally { stop(); }
    await refresh(scripted([], [refused("session_revoked")]).fetcher);
    expect(told, "a gate that left still heard").toBe(2);
  });

  it("every refused refresh is told as an end, with its code, unless asked quietly — «خروج»'s own (the W-2z review's F3)", async () => {
    const ended: string[] = [];
    const stop = onSignInEnded((code) => { ended.push(code); });
    try {
      await refresh(scripted([], [RENEWED]).fetcher);
      await refresh(scripted([], [[503, { error: { code: "unavailable" } }]]).fetcher);
      await refresh(scripted([], ["throws"]).fetcher);
      expect(ended).toEqual([]);
      await refresh(scripted([], [refused("session_revoked")]).fetcher);
      await refresh(scripted([], [refused("token_invalid")]).fetcher);
      expect(ended).toEqual(["session_revoked", "token_invalid"]);
      // Through the door: a press refused session_revoked, the refresh refused the same, the press asked again as nobody.
      await apiRequest("PUT", "/requests/x/applications/me", { price: 1 }, scripted([refused("session_revoked"), refused("unauthenticated")], [refused("session_revoked")]).fetcher);
      expect(ended).toEqual(["session_revoked", "token_invalid", "session_revoked"]);
      // «خروج»: A5 refused for its token, its refresh refused — the person's own sign-out, told to the gates as no end.
      let told = 0;
      const stopMark = subscribeToMark(() => { told += 1; });
      try {
        expect(await logout(scripted([refused("token_expired")], [refused("session_revoked")]).fetcher)).toEqual({ ok: true });
      } finally { stopMark(); }
      expect([ended.length, told]).toEqual([3, 1]);
    } finally { stop(); }
    await refresh(scripted([], [refused("session_revoked")]).fetcher);
    expect(ended, "a listener that left still heard").toHaveLength(3);
  });
});

describe("the gates that draw by the mark", () => {
  it("each listens for a refused refresh (subscribeToMark), so none keeps drawing a sign-in the API ended", () => {
    const SRC = join(__dirname, "..", "..");
    const count = (path: string, re: RegExp) => [...readFileSync(join(SRC, path), "utf8").matchAll(re)].length;
    // Every file that names the mark's reader, whatever wraps its call. A scan that matched only a gate subscribed by a
    // name could not see one subscribed by an inline function, nor a read outside any gate.
    const readers = filesWhere(SRC, (abs) => /\bholdsSignIn\b/.test(readFileSync(abs, "utf8"))).filter((p) => p !== "lib/auth/signedInMark.ts");
    // Written out, never derived: a reader added or lost changes this list, and whoever changes it reads the new one.
    expect(readers, "every reader of the mark").toEqual([
      "components/AdOwnerLine.tsx", "components/BumpAdvertViews.tsx", "components/BumpPropertyViews.tsx", "components/BumpRequestViews.tsx", "components/ContractorsOnly.tsx", "components/HiddenFromOwner.tsx",
      "components/InviteToBid.tsx", "components/ModeratorTakedown.tsx", "components/OfferForm.tsx", "components/PlanEntry.tsx", "components/RateCustomerCard.tsx", "components/ReportOrBlock.tsx", "components/ReviewForm.tsx",
      "components/SaveToIdeabook.tsx", "components/SaveToggle.tsx", "components/auth/AccountMenu.tsx",
      "components/auth/SignInEnded.tsx", "components/chat/StartChatApi.tsx", "components/contractors/ContractorHeart.tsx", "components/deals/DealTasksBanner.tsx", "components/home/SeesProjectsBoard.tsx",
      "components/me/nafath/NafathPrompt.tsx", "components/me/notifications/NotificationsBell.tsx", "components/properties/PropertyLive.tsx", "components/ratings/OwnRatingsLink.tsx", "components/requests/BoardOwnDoors.tsx", "components/requests/CardSaveButton.tsx",
      "components/requests/NoBoardForCustomers.tsx", "lib/api/client.ts",
    ]);
    // The header reads it once, at render, by design (its comment), the page's sentence of an ended sign-in once,
    // when a page is drawn, to know whether there was a sign-in to end (F3), and the door once, at each send of a
    // request asked signed-only (W-10a's H1): the three readers that are not gates.
    expect(count("components/auth/AccountMenu.tsx", /\bholdsSignIn\(/g), "the header's one read").toBe(1);
    expect(count("components/auth/SignInEnded.tsx", /\bholdsSignIn\(/g), "the sentence's one read").toBe(1);
    expect(count("lib/api/client.ts", /\bholdsSignIn\(/g), "the door's one read").toBe(1);
    const NOT_GATES = ["components/auth/AccountMenu.tsx", "components/auth/SignInEnded.tsx", "lib/api/client.ts"];
    const LISTENED = /useSyncExternalStore\(\s*subscribeToMark,\s*\(\)\s*=>\s*holdsSignIn\(document\.cookie\)/g;
    // HiddenFromOwner's one gate also hears the tab coming back into view (PRE-2d, rev11's P-b): its `subscribeHere` is
    // subscribeToMark and that signal, held here to call subscribeToMark first, and by hiddenFromOwnerTab.test.ts to
    // hear markMayHaveChanged. Admitted in that file alone.
    const HIDDEN = "components/HiddenFromOwner.tsx";
    const LISTENED_HERE = /useSyncExternalStore\(\s*subscribeHere,\s*\(\)\s*=>\s*holdsSignIn\(document\.cookie\)/g;
    expect(readFileSync(join(SRC, HIDDEN), "utf8")).toMatch(/export function subscribeHere\(listener: \(\) => void, [^)]*\)[^{]*\{\s*const off = subscribeToMark\(listener\);/);
    const listened = (path: string) => count(path, LISTENED) + (path === HIDDEN ? count(path, LISTENED_HERE) : 0);
    for (const path of readers.filter((p) => !NOT_GATES.includes(p))) {
      expect(count(path, /\bholdsSignIn\(/g), `${path}: every read of the mark is a gate that listens`).toBe(listened(path));
    }
  });
});
