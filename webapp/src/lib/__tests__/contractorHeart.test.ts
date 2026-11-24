// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HEART ON A CONTRACTOR (the app's SaveContractorButton, on the directory's card, the home's strip and the contractor's own
// page): its words held to the Dart, its rules (nothing on one's own card, nothing for a row with no account id, a guest's heart drawn as
// not saved that says «سجل الدخول لاستخدام حسابك» and saves nothing), the ONE read a page makes for every heart on it, and what a press does. The components run as functions, their
// state held by stand-ins for React's hooks, as saveToggle.test.ts does, so a press is the handler the browser calls.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, server: false }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // An effect is not run here: what the heart tells the page's gate (`onNoDoor`) is held with real React, in saveDoorGone.test.ts.
  useEffect: () => {},
  // The client's snapshot, or the server's (and a hydrating first render's) when `hooks.server` says this is a server render.
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown, server?: () => unknown) => (hooks.server && server ? server() : snapshot()),
}));
vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return { CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});

import {
  HEART_SAID,
  HEART_SAID_MS,
  HEART_TIP,
  dropped,
  heartState,
  pressHeart,
  sayHeart,
  sendContractor,
  signedInContractors,
  viewerAccountStore,
  type IdsStore,
  type Sent,
  type SignedInDeps,
  type ViewerStore,
} from "@/components/contractors/savedContractors";
import { contractorCardFromCore, cardFromUser, type ContractorCardView } from "@/lib/models/contractorCard";
import { userFromJson } from "@/lib/models/user";
import type { ContractorCard as CoreCard } from "../../../../backend/core/src/contractors.ts";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const heartDart = repo("mobile-app/lib/ui/widgets/request/save_contractor_button.dart");

const C1 = "01890a5d-ac96-774b-bcce-b302099d0001";
const C2 = "01890a5d-ac96-774b-bcce-b302099d0002";
const C3 = "01890a5d-ac96-774b-bcce-b302099d0003";
const ME = "01890a5d-ac96-774b-bcce-b302099d00aa";
const settle = () => new Promise((r) => setTimeout(r, 0));

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

beforeEach(() => { hooks.states = []; hooks.i = 0; hooks.server = false; });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("the heart says what the app's says", () => {
  it("its tooltips, word for word: «حفظ في المفضلة» and, once saved, «إزالة من المفضلة»", () => {
    expect(heartDart).toContain(`tooltip: saved ? '${HEART_TIP.on}' : '${HEART_TIP.off}',`);
    expect([HEART_TIP.on, HEART_TIP.off]).toEqual(["إزالة من المفضلة", "حفظ في المفضلة"]);
  });

  it("its confirmation, word for word, for the app's two seconds, as the site's toast", () => {
    expect(heartDart).toContain(`nowSaved ? '${HEART_SAID.on}' : '${HEART_SAID.off}',`);
    expect(heartDart).toContain("duration: const Duration(seconds: 2),");
    expect([HEART_SAID.on, HEART_SAID.off, HEART_SAID_MS]).toEqual(["تمت الإضافة إلى المفضلة", "تمت الإزالة من المفضلة", 2000]);
    const said: unknown[][] = [];
    sayHeart(true, (...a) => said.push(a));
    sayHeart(false, (...a) => said.push(a));
    expect(said).toEqual([
      ["تمت الإضافة إلى المفضلة", { tone: "success", duration: 2000 }],
      ["تمت الإزالة من المفضلة", { tone: "info", duration: 2000 }],
    ]);
  });

  it("a filled heart in the app's red once saved, an outline before; the site draws the same two states", () => {
    expect(heartDart).toContain("saved ? Icons.favorite : Icons.favorite_border,");
    expect(heartDart).toContain("? const Color(0xFFD1435B)");
    const src = site("components/contractors/ContractorHeart.tsx");
    expect(src).toContain('fill={saved ? "currentColor" : "none"}');
    expect(src).toContain("text-[#D1435B]");
  });
});

describe("the heart's rules, as the app's", () => {
  it("none for a row with no account id of its own, and none on the visitor's own card", () => {
    expect(heartDart).toContain("final String id = SavedContractors.idOf(contractor);\n    if (id.isEmpty) return const SizedBox.shrink();");
    expect(heartDart).toContain("if (viewerIsContractor(context, contractor)) return const SizedBox.shrink();");
    const src = site("components/contractors/ContractorHeart.tsx");
    expect(src).toContain('if (builtSignIn !== "api" || !id) return null;');
    const list = new Set([C1]);
    expect(heartState(list, null, C1)).toBe(true);
    expect(heartState(list, null, C2)).toBe(false);
    // Their own: the account arrives, and the heart leaves.
    expect(heartState(list, C1, C1)).toBeNull();
    expect(heartState(list, ME, C1)).toBe(true);
    // Nothing until the list is read.
    expect(heartState(null, null, C1)).toBeNull();
  });

  it("a guest sees the heart drawn as not saved, and a tap saves nothing and says why: the app's door asks `signedInOrToast` first", () => {
    expect(heartDart).toContain("// A guest saves nothing: the heart stays, drawn as not saved, and the tap says why (the owner, 24 Nov 2026).");
    expect(heartDart).toContain("final String? owner = signedInOrToast(context);\n            if (owner == null) return;");
    expect(heartDart).toContain("final bool nowSaved = await SavedContractors.instance.toggle(\n              id,\n              ownerPhone: owner,");
    expect(heartDart).not.toContain("isGuestUser");
    const src = site("components/contractors/ContractorHeart.tsx");
    expect(src).toContain("return hydrated ? <GuestHeart look={look} /> : null;");
    expect(src).toContain("return <HeartButton saved={false} look={look} onPress={() => say()} />;");
    expect(src).toContain("useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false)");
    // And no guest list is left on the site: no store, no key, no storage.
    const store = site("components/contractors/savedContractors.ts");
    for (const gone of ["guestContractors", "GUEST_CONTRACTORS_KEY", "readGuestSaved", "writeGuestSaved", "handGuest", "browserStorage"]) {
      expect(store, gone).not.toContain(gone);
      expect(src, gone).not.toContain(gone);
    }
  });

  it("is on the directory's card and the home's strip in the app, and on every site card (the one ContractorCard) that names an account", () => {
    expect(repo("mobile-app/lib/ui/widgets/contractor_card.dart")).toContain("SaveContractorButton(contractor: worker, size: 18.r),");
    expect(repo("mobile-app/lib/ui/widgets/home/rated_workers_carousel.dart")).toContain("child: SaveContractorButton(");
    expect(site("components/ContractorCard.tsx")).toContain("{worker.saveId && <ContractorHeart id={worker.saveId} />}");
  });
});

describe("the contractor's own page", () => {
  it("the app draws the heart in the profile's bar, never on one's own profile; the site's rail draws it by the account id, hidden from its owner, in the profile's look", () => {
    expect(repo("mobile-app/lib/ui/pages/each_worker_page.dart")).toContain("if (!isViewingSelf)\n            SaveContractorButton(contractor: eachWorker!),");
    const page = site("app/contractor/[address]/page.tsx");
    expect(page).toMatch(/<HiddenFromOwner owned=\{signIn === "api" && worker\.saveKey \? \{ accountId: worker\.saveKey \} : null\}>\s+\{actions\.save && saveId && <SaveToggle kind="saved" itemId=\{saveId\} \/>\}\s+<\/HiddenFromOwner>/);
    const gate = site("components/SaveToggle.tsx");
    expect(gate).toContain('if (builtSignIn === "api" && props.kind === "saved") return props.itemId ? <>{room}<Heart id={props.itemId} look="page" onNoDoor={setNoDoor} /></> : null;');
    expect(gate).toContain('() => import("./contractors/ContractorHeart").then((m) => m.ContractorHeart),');
  });
});

describe("a signed-in visitor's list: ONE read for the page, however many hearts ask", () => {
  const ok = (ids: string[]) => ({ ok: true as const, status: 200, data: { ids } });
  function world(first: string[] = [C1, C3]) {
    const log = { order: [] as string[], reads: 0, watches: 0, stops: 0 };
    const w = { list: first, answer: null as null | (() => ReturnType<SignedInDeps["read"]>), again: null as null | (() => void), log };
    const deps: SignedInDeps = {
      read: () => { log.order.push("read"); log.reads += 1; return w.answer ? w.answer() : Promise.resolve(ok(w.list)); },
      watch: (again) => { log.watches += 1; w.again = again; return () => { log.stops += 1; w.again = null; }; },
    };
    return { w, deps };
  }

  it("one L1 read serves twelve hearts, and nothing is asked first (no guest list joins the account); one later asks nothing", async () => {
    const { w, deps } = world();
    const store = signedInContractors(deps);
    expect(store.snapshot()).toBeNull();
    const offs = Array.from({ length: 12 }, () => store.subscribe(() => {}));
    await vi.waitFor(() => expect(store.snapshot()).not.toBeNull());
    expect(w.log.order).toEqual(["read"]);
    expect([...(store.snapshot() ?? [])]).toEqual([C1, C3]);
    store.subscribe(() => {});
    expect(w.log.reads).toBe(1);
    // One watch for the page, however many hearts.
    expect(w.log.watches).toBe(1);
    offs.forEach((off) => off());
  });

  it("read again when the page is shown again, keeping the copy until the answer", async () => {
    const { w, deps } = world();
    const store = signedInContractors(deps);
    store.subscribe(() => {});
    await vi.waitFor(() => expect(store.snapshot()).not.toBeNull());
    w.list = [C2];
    w.again?.();
    expect([...(store.snapshot() ?? [])]).toEqual([C1, C3]);
    await vi.waitFor(() => expect([...(store.snapshot() ?? [])]).toEqual([C2]));
    expect(w.log.reads).toBe(2);
  });

  it("the page's last heart gone, the copy is forgotten: the next page, or another account, reads its own list afresh", async () => {
    const { w, deps } = world([C1]);
    const store = signedInContractors(deps);
    const off = store.subscribe(() => {});
    await vi.waitFor(() => expect(store.snapshot()).not.toBeNull());
    off();
    expect(store.snapshot()).toBeNull();
    expect(w.log.stops).toBe(1);
    w.list = [C2];
    store.subscribe(() => {});
    await vi.waitFor(() => expect([...(store.snapshot() ?? [])]).toEqual([C2]));
    expect(w.log.reads).toBe(2);
  });

  it("an answer to a read begun before the copy was forgotten is dropped, not drawn for the next page", async () => {
    const { w, deps } = world();
    let release: (v: ReturnType<typeof ok>) => void = () => {};
    w.answer = () => new Promise((r) => { release = r; });
    const store = signedInContractors(deps);
    const off = store.subscribe(() => {});
    await settle();
    off();
    release(ok([C1]));
    await settle();
    expect(store.snapshot()).toBeNull();
  });

  it("nobody signed in (L1's 401) takes the copy away; any other failure keeps what the page had", async () => {
    const { w, deps } = world();
    const store = signedInContractors(deps);
    store.subscribe(() => {});
    await vi.waitFor(() => expect(store.snapshot()).not.toBeNull());
    w.answer = async () => ({ ok: false, status: 503, error: { code: "unavailable" } });
    w.again?.();
    await vi.waitFor(() => expect(w.log.reads).toBe(2));
    await settle();
    expect([...(store.snapshot() ?? [])]).toEqual([C1, C3]);
    w.answer = async () => ({ ok: false, status: 401, error: { code: "unauthenticated" } });
    w.again?.();
    await vi.waitFor(() => expect(store.snapshot()).toBeNull());
  });

  it("the visitor's own press is kept in the copy at once, so every heart of the contractor agrees, and tells the page's hearts", async () => {
    const { w, deps } = world();
    const store = signedInContractors(deps);
    let heard = 0;
    store.subscribe(() => { heard += 1; });
    await vi.waitFor(() => expect(store.snapshot()).not.toBeNull());
    const before = heard;
    store.set(C2, true);
    expect(store.snapshot()?.has(C2)).toBe(true);
    store.set(C1, false);
    expect(store.snapshot()?.has(C1)).toBe(false);
    expect(heard).toBe(before + 2);
    expect(w.log.reads).toBe(1);
  });
});

describe("a guest's heart saves nothing", () => {
  it("is drawn as not saved, and its tap says the app's sentence and does nothing else", async () => {
    const { GuestHeart, HeartButton } = await import("@/components/contractors/ContractorHeart");
    const said: string[] = [];
    const tree = GuestHeart({ look: "card", say: () => said.push("said") }) as unknown as El;
    expect(tree.type).toBe(HeartButton);
    expect(tree.props.saved).toBe(false);
    expect(tree.props.look).toBe("card");
    // As a browser presses it: with the click event, which the door must not hand on to the sayer (the review's B1).
    (tree.props.onPress as (e?: unknown) => void)({ type: "click" });
    (tree.props.onPress as (e?: unknown) => void)({ type: "click" });
    expect(said).toEqual(["said", "said"]);
    // Pressed again it is still not saved: nothing kept it.
    expect(GuestHeart({ look: "page" }).props.saved).toBe(false);
  });

  it("touches no storage and sends no request: a tap on the live one says the sentence once per tap, as the app's alert toast", async () => {
    const { SIGN_IN_TO_USE_ACCOUNT } = await import("@/components/save/signInToUse");
    const { toasts } = await import("@/components/ui/toastStore");
    const fetcher = vi.fn();
    const touched: string[] = [];
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        touched.push("storage");
        throw new Error("a guest has no list");
      },
    });
    const { GuestHeart } = await import("@/components/contractors/ContractorHeart");
    const before = toasts.snapshot().length;
    (GuestHeart({ look: "page" }).props.onPress as (e?: unknown) => void)({ type: "click" });
    const now = toasts.snapshot();
    expect(now.length).toBe(before + 1);
    expect(now[now.length - 1]).toMatchObject({ message: SIGN_IN_TO_USE_ACCOUNT, tone: "error", duration: 4000 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(touched).toEqual([]);
  });
});

describe("the visitor's own account: ONE read for the page", () => {
  it("asked once however many hearts ask, answered to each; read again when the page is shown again; forgotten with the last heart", async () => {
    let asks = 0;
    let answer: string | null = ME;
    const hold = { again: null as null | (() => void) };
    const store = viewerAccountStore({ ask: async () => (asks += 1, answer), watch: (a) => { hold.again = a; return () => { hold.again = null; }; } });
    expect(store.snapshot()).toBeNull();
    const offs = Array.from({ length: 12 }, () => store.subscribe(() => {}));
    await vi.waitFor(() => expect(store.snapshot()).toBe(ME));
    expect(asks).toBe(1);
    answer = C1;
    hold.again?.();
    await vi.waitFor(() => expect(store.snapshot()).toBe(C1));
    expect(asks).toBe(2);
    offs.forEach((off) => off());
    expect(store.snapshot()).toBeNull();
    expect(hold.again).toBeNull();
  });

  it("an answer that says nothing (a refusal, no network) is «not theirs»; a refusal as one's own profile teaches it", async () => {
    const store = viewerAccountStore({ ask: async () => null, watch: () => () => {} });
    store.subscribe(() => {});
    await settle();
    expect(store.snapshot()).toBeNull();
    store.learn(C2);
    expect(store.snapshot()).toBe(C2);
  });

  it("an answer begun before the last heart left is dropped", async () => {
    let release: (v: string | null) => void = () => {};
    const store = viewerAccountStore({ ask: () => new Promise((r) => { release = r; }), watch: () => () => {} });
    const off = store.subscribe(() => {});
    off();
    release(ME);
    await settle();
    expect(store.snapshot()).toBeNull();
  });

  it("is the profile's own read: GET /me, by the path askIfMine shares, answering the account's id alone", async () => {
    const { askMyAccountId } = await import("@/lib/api/ownAdvert");
    const sent: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      sent.push(url);
      return new Response(JSON.stringify({ id: ME, role: "contractor" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    const [a, b] = await Promise.all([askMyAccountId(fetcher), askMyAccountId(fetcher)]);
    expect([a, b]).toEqual([ME, ME]);
    expect(sent).toEqual(["/api/v1/me"]);
    vi.stubGlobal("document", { cookie: "" });
    expect(await askMyAccountId(fetcher)).toBeNull();
  });
});

describe("what a press does", () => {
  function parts(sendAnswer: Sent, start: string[] = [C1]) {
    const log: string[] = [];
    let ids: Set<string> = new Set(start);
    const store: IdsStore = {
      subscribe: () => () => {},
      snapshot: () => ids,
      set: (id, on) => { log.push(`${on ? "save" : "unsave"} ${id}`); const n = new Set(ids); if (on) n.add(id); else n.delete(id); ids = n; },
      reset: () => {},
    };
    const learned: string[] = [];
    const viewer: ViewerStore = { subscribe: () => () => {}, snapshot: () => null, learn: (id) => learned.push(id), reset: () => {} };
    const sent: Array<[string, boolean]> = [];
    const send = async (id: string, on: boolean) => (log.push("send"), sent.push([id, on]), sendAnswer);
    const said: boolean[] = [];
    return { store, viewer, send, log, learned, sent, said, ids: () => ids, run: (id: string, on: boolean) => pressHeart(id, on, { store, send, viewer, say: (o) => said.push(o) }) };
  }

  it("the heart changes at once, then the press is sent, and the word is said for a press the list took", async () => {
    const p = parts("taken");
    expect(await p.run(C2, true)).toBe("taken");
    expect(p.log).toEqual([`save ${C2}`, "send"]);
    expect(p.sent).toEqual([[C2, true]]);
    expect(p.said).toEqual([true]);
    expect(p.ids().has(C2)).toBe(true);
    await p.run(C1, false);
    expect(p.said).toEqual([true, false]);
    expect(p.ids().has(C1)).toBe(false);
  });

  it("a refusal keeps the heart as pressed and the word is said, as the app's SnackBar always is; only a refusal as one's own profile takes the heart away, teaches the page whose it is, and says nothing (H-L2: kept-press.test.ts holds the rest)", async () => {
    const refused = parts("refused");
    expect(await refused.run(C2, true)).toBe("refused");
    expect(refused.ids().has(C2)).toBe(true);
    expect(refused.said).toEqual([true]);
    expect(refused.learned).toEqual([]);
    const unsave = parts("refused", [C1]);
    await unsave.run(C1, false);
    expect(unsave.ids().has(C1)).toBe(false);
    expect(unsave.said).toEqual([false]);
    const own = parts("self");
    expect(await own.run(C2, true)).toBe("self");
    expect(own.ids().has(C2)).toBe(false);
    expect(own.said).toEqual([]);
    expect(own.learned).toEqual([C2]);
  });

  it("L2 saves by the account's id and L3 unsaves it; 409 `self` is the visitor's own profile; 404 and any other 409 are taken as done, as the app takes them; anything else is refused (and kept)", async () => {
    const calls: string[] = [];
    const answer = (r: unknown) => async (kind: string, id: string) => (calls.push(`${kind} ${id}`), r as never);
    const send = (save: unknown, unsave: unknown) => ({ save: answer(save) as never, unsave: answer(unsave) as never });
    const kept: Array<[string, string, boolean]> = [];
    const pending = { keep: (async (l: string, id: string, on: boolean) => { kept.push([l, id, on]); }) as never, clear: (async () => {}) as never };
    expect(await sendContractor(C1, true, send({ ok: true, status: 204, data: null }, null), pending)).toBe("taken");
    expect(await sendContractor(C1, false, send(null, { ok: true, status: 204, data: null }), pending)).toBe("taken");
    expect(calls).toEqual([`contractor ${C1}`, `contractor ${C1}`]);
    const self = { ok: false, status: 409, error: { code: "conflict", reason: "self" } };
    expect(await sendContractor(C1, true, send(self, null), pending)).toBe("self");
    expect(await sendContractor(C1, true, send({ ok: false, status: 409, error: { code: "conflict", reason: "other" } }, null), pending)).toBe("taken");
    expect(await sendContractor(C1, true, send({ ok: false, status: 404, error: { code: "not_found" } }, null), pending)).toBe("taken");
    expect(kept, "nothing taken, and nothing taken as done, is kept").toEqual([]);
    expect(await sendContractor(C1, false, send(null, { ok: false, status: 500, error: { code: "internal" } }), pending)).toBe("refused");
    expect(await sendContractor(C2, true, send({ ok: false, status: 0, error: { code: "network" } }, null), pending)).toBe("refused");
    expect(kept).toEqual([["savedContractors.api", C1, false], ["savedContractors.api", C2, true]]);
  });

  it("the live press goes to PUT and DELETE /me/saved/contractor/:id, by the API's own id", async () => {
    const sent: string[] = [];
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      sent.push(`${init?.method ?? "GET"} ${url}`);
      return new Response(null, { status: 204 });
    }));
    expect(await sendContractor(C1, true)).toBe("taken");
    expect(await sendContractor(C1, false)).toBe("taken");
    expect(sent).toEqual([`PUT /api/v1/me/saved/contractor/${C1}`, `DELETE /api/v1/me/saved/contractor/${C1}`]);
  });
});

describe("the heart over its stores (HeartLive), and the choice between a guest's and a signed-in visitor's", () => {
  async function load(cookie: string) {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "api");
    vi.stubGlobal("document", { cookie });
    vi.resetModules();
    const heart = await import("@/components/contractors/ContractorHeart");
    const stores = await import("@/components/contractors/savedContractors");
    return { ...heart, ...stores };
  }
  const fakeStore = (ids: string[]) => {
    let set = new Set(ids);
    const calls: Array<[string, boolean]> = [];
    const store: IdsStore = {
      subscribe: () => () => {},
      snapshot: () => set,
      set: (id, on) => { calls.push([id, on]); const n = new Set(set); if (on) n.add(id); else n.delete(id); set = n; },
      reset: () => {},
    };
    return { store, calls, now: () => set };
  };
  const nobody: ViewerStore = { subscribe: () => () => {}, snapshot: () => null, learn: () => {}, reset: () => {} };

  it("a guest gets the heart that only says why; a signed-in visitor gets the account's list, sent to L2/L3", async () => {
    const guest = await load("");
    const g = guest.ContractorHeart({ id: C1, look: "card" }) as unknown as El;
    expect([g.type === guest.GuestHeart, g.props]).toEqual([true, { look: "card" }]);
    const member = await load("mk_in=1");
    const m = member.ContractorHeart({ id: C1 }) as unknown as El;
    expect([m.props.store === member.savedContractors, m.props.send === member.sendContractor, m.props.viewer === member.viewerAccount]).toEqual([true, true, true]);
    expect(member.ContractorHeart({ id: "" })).toBeNull();
    expect((await load("")).ContractorHeart({ id: "" })).toBeNull();
  });

  it("a guest's heart is not in the server's HTML, nor drawn before hydration says who is looking; a signed-in visitor's browser never draws it first", async () => {
    const guest = await load("");
    hooks.server = true;
    expect(guest.ContractorHeart({ id: C1 })).toBeNull();
    const member = await load("mk_in=1");
    expect(member.ContractorHeart({ id: C1 })).toBeNull();
    hooks.server = false;
    expect((member.ContractorHeart({ id: C1 }) as unknown as El).type).toBe(member.HeartLive);
  });

  it("draws nothing on a Firebase build, where a card is addressed by a phone that names nothing the API serves", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "");
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    vi.resetModules();
    const { ContractorHeart } = await import("@/components/contractors/ContractorHeart");
    expect(ContractorHeart({ id: C1 })).toBeNull();
  });

  it("draws the saved heart for a saved contractor, the outline for another, and nothing on the visitor's own card or before the list is read", async () => {
    const { HeartLive, HeartButton } = await load("mk_in=1");
    const draw = (ids: string[] | null, id: string, viewer: ViewerStore = nobody) => {
      hooks.i = 0;
      const f = fakeStore(ids ?? []);
      const store = ids === null ? { ...f.store, snapshot: () => null } : f.store;
      const tree = HeartLive({ id, look: "card", store, send: async () => "taken", viewer });
      return all(tree, (e) => e.type === HeartButton)[0]?.props ?? null;
    };
    expect(draw([C1], C1)?.saved).toBe(true);
    expect(draw([C1], C2)?.saved).toBe(false);
    expect(draw(null, C1)).toBeNull();
    expect(draw([C1], C1, { ...nobody, snapshot: () => C1 })).toBeNull();
    expect(draw([C1], C1, { ...nobody, snapshot: () => ME })?.saved).toBe(true);
  });

  it("a press toggles through pressHeart: the heart fills at once, sends, and a second press unfills it", async () => {
    const { HeartLive, HeartButton } = await load("mk_in=1");
    const f = fakeStore([]);
    const sent: Array<[string, boolean]> = [];
    const send = async (id: string, on: boolean): Promise<Sent> => (sent.push([id, on]), "taken");
    const draw = () => {
      hooks.i = 0;
      return all(HeartLive({ id: C1, look: "card", store: f.store, send, viewer: nobody }), (e) => e.type === HeartButton)[0].props;
    };
    expect([draw().saved, draw().busy]).toEqual([false, false]);
    await (draw().onPress as () => Promise<void>)();
    expect(f.now().has(C1)).toBe(true);
    expect(sent).toEqual([[C1, true]]);
    expect([draw().saved, draw().busy]).toEqual([true, false]);
    await (draw().onPress as () => Promise<void>)();
    expect(sent).toEqual([[C1, true], [C1, false]]);
    expect(draw().saved).toBe(false);
  });

  it("a press while the last is under way is not taken twice", async () => {
    const { HeartLive, HeartButton } = await load("mk_in=1");
    const f = fakeStore([]);
    let release: (v: Sent) => void = () => {};
    const sent: boolean[] = [];
    const send = (_id: string, on: boolean) => new Promise<Sent>((r) => { sent.push(on); release = r; });
    const draw = () => {
      hooks.i = 0;
      return all(HeartLive({ id: C1, look: "card", store: f.store, send, viewer: nobody }), (e) => e.type === HeartButton)[0].props;
    };
    const first = (draw().onPress as () => Promise<void>)();
    expect(draw().busy).toBe(true);
    await (draw().onPress as () => Promise<void>)();
    expect(sent).toEqual([true]);
    release("taken");
    await first;
    expect(draw().busy).toBe(false);
  });
});

describe("the button as drawn", () => {
  async function html(props: Record<string, unknown>) {
    const { HeartButton } = await import("@/components/contractors/ContractorHeart");
    return renderToStaticMarkup(createElement(HeartButton, props as never));
  }

  it("says its tooltip in its label and title, and whether it is pressed", async () => {
    const off = await html({ saved: false, look: "card" });
    expect(off).toContain('aria-pressed="false"');
    expect(off).toContain(`aria-label="${HEART_TIP.off}"`);
    expect(off).toContain(`title="${HEART_TIP.off}"`);
    expect(off).toContain('fill="none"');
    const on = await html({ saved: true, look: "card" });
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain(`aria-label="${HEART_TIP.on}"`);
    expect(on).toContain('fill="currentColor"');
  });

  it("on a card it is a corner button the card's name row makes room for (`data-save`); on the page it is a labelled button with no corner", async () => {
    const card = await html({ saved: false, look: "card" });
    expect(card).toContain('data-save=""');
    expect(card).toContain("absolute end-2.5 top-2.5 z-30 transition-transform");
    expect(card).not.toContain("حفظ<");
    // It rises with its card: the card's own lift is four pixels (`.lift:hover`), and `-translate-y-1` is four pixels too, held
    // while the card's link is hovered or focused, and still under reduced motion.
    expect(site("app/globals.css")).toMatch(/\.lift:hover,\s+\.lift:focus-within \{\s+transform: translateY\(-4px\);/);
    expect(card).toContain("group-has-[a:hover]/ctr:-translate-y-1 group-has-[a:focus]/ctr:-translate-y-1");
    expect(card).toContain("motion-reduce:group-has-[a:hover]/ctr:translate-y-0");
    const page = await html({ saved: false, look: "page" });
    expect(page).not.toContain('data-save=""');
    // A page's door marks itself as the door its room makes way for (`SaveDoorRoom`): `globals.css` takes the room away beside it.
    expect(page).toContain('data-save-door=""');
    expect(page).toContain("حفظ");
    expect(await html({ saved: true, look: "page" })).toContain("محفوظ");
  });

  it("is the app's red (0xFFD1435B) once saved on a card and on the page, and not before", async () => {
    expect(heartDart).toContain("? const Color(0xFFD1435B)");
    const tokens = async (saved: boolean, look: string) => (/<button[^>]* class="([^"]*)"/.exec(await html({ saved, look }))?.[1] ?? "").split(" ");
    for (const look of ["card", "page"]) {
      expect(await tokens(true, look), `${look} saved`).toContain("text-[#D1435B]");
      expect(await tokens(false, look), `${look} unsaved`).not.toContain("text-[#D1435B]");
    }
  });

  it("a press while one is under way is refused by the button itself", async () => {
    expect(await html({ saved: false, busy: true, look: "card" })).toContain("disabled");
    expect(await html({ saved: false, busy: false, look: "card" })).not.toContain("disabled");
  });
});

describe("the card", () => {
  const core = (over: Partial<CoreCard> = {}): CoreCard => ({
    id: C1, slug: "moassasat-albinaa-7h3k", name: "مؤسسة البناء", imageUrl: "", aboutMe: "", cityId: 1, regionId: 1, verified: true,
    isAvailable: true, ratingCount: 0, ratingAvg: null, overall: { count: 0, avg: null }, trades: [], portfolioCount: 0,
    responseMinutes: null, joinedAt: "2025-01-02", ...over,
  });
  const names = { trades: [] as string[], city: null };
  const draw = async (worker: ContractorCardView, dropWhenUnsaved = false) => {
    const { ContractorCard } = await import("@/components/ContractorCard");
    return (ContractorCard as unknown as (p: unknown) => unknown)({ worker, dropWhenUnsaved });
  };

  it("a Postgres card names the contractor's account for the heart; a Firestore card, addressed by a phone, names none", () => {
    expect(contractorCardFromCore(core(), names).saveId).toBe(C1);
    const fs = cardFromUser(userFromJson({ name: "مؤسسة البناء" }, "+9665XXXXXXXX"));
    expect(fs.saveId).toBeNull();
  });

  it("the heart is a SIBLING of the card's link, in the card's own wrapper, handed the account's id — never inside the link", async () => {
    const { ContractorHeart } = await import("@/components/contractors/ContractorHeart");
    const { CardLink } = await import("@/components/nav/CardLink");
    const tree = await draw(contractorCardFromCore(core(), names));
    const hearts = all(tree, (e) => e.type === ContractorHeart);
    expect(hearts.map((h) => h.props.id)).toEqual([C1]);
    const links = all(tree, (e) => e.type === CardLink);
    expect(links).toHaveLength(1);
    expect(all(links[0].props.children, (e) => e.type === ContractorHeart)).toEqual([]);
    const wrapper = all(tree, (e) => e.type === "div" && String(e.props.className).includes("group/ctr"))[0];
    expect(String(wrapper.props.className)).toContain("relative");
    expect(all(wrapper.props.children, (e) => e.type === ContractorHeart || e.type === CardLink)).toHaveLength(2);
  });

  it("a card with no account id draws no heart and reserves no room for one", async () => {
    const { ContractorHeart } = await import("@/components/contractors/ContractorHeart");
    const tree = await draw(cardFromUser(userFromJson({ name: "مؤسسة البناء" }, "+9665XXXXXXXX")));
    expect(all(tree, (e) => e.type === ContractorHeart)).toEqual([]);
    const row = all(tree, (e) => e.type === "div" && String(e.props.className).includes("items-start"))[0];
    expect(String(row.props.className)).not.toContain("pe-8");
  });

  it("the name's row keeps the heart's room from the FIRST frame whenever the card names its account, so the name does not re-wrap when the heart arrives (H-L5)", async () => {
    const tree = await draw(contractorCardFromCore(core(), names));
    const row = all(tree, (e) => e.type === "div" && String(e.props.className).includes("items-start"))[0];
    expect(String(row.props.className), "reserved, not made once the heart is drawn").toContain("pe-8");
    expect(site("components/ContractorCard.tsx")).not.toContain("group-has-[[data-save]]/ctr:pe-8");
    // And in the server's HTML, where no heart is: the room is already there.
    vi.stubGlobal("document", { cookie: "" });
    const { ContractorCard } = await import("@/components/ContractorCard");
    const html = renderToStaticMarkup(createElement("ul", null, createElement(ContractorCard, { worker: contractorCardFromCore(core(), names) })));
    expect(html).toContain('<div class="flex items-start gap-1.5 pe-8">');
    expect(html).not.toContain('data-save=""');
  });

  it("the room the name's row keeps is exactly the heart's own width, and a guest's card draws the heart in it (the round 17 review's L3: decided in round 18)", async () => {
    // The review asked whether a guest's card reserves 32 px for nothing once the removal batch took the heart away from guests. It did not: a
    // guest sees the heart, drawn as not saved (the owner, 24 Nov 2026), so the room is used by a guest, a signed-in stranger and a moderator
    // alike. Only the visitor's OWN card, which loses its heart when the account arrives (`viewerIsContractor`), keeps a room it does not use: the
    // account is known only after a read, and the name must not re-wrap for everybody else when it comes (H-L5), so that card keeps the room.
    const { GuestHeart, HeartButton } = await import("@/components/contractors/ContractorHeart");
    const drawn = [
      renderToStaticMarkup(createElement(GuestHeart, { look: "card" })),
      renderToStaticMarkup(createElement(HeartButton, { saved: true, look: "card", onPress: () => {} })),
    ];
    for (const html of drawn) expect(html).toContain('class="relative grid size-8 place-items-center rounded-full ');
    // `pe-8` is 2rem and `size-8` is 2rem: the room is the heart's width, no more.
    const tree = await draw(contractorCardFromCore(core(), names));
    const row = all(tree, (e) => e.type === "div" && String(e.props.className).includes("items-start"))[0];
    expect(String(row.props.className)).toContain("pe-8");
    expect(site("components/ContractorCard.tsx")).toContain('<div className={`flex items-start gap-1.5${worker.saveId ? " pe-8" : ""}`}>');
  });

  it("the saved list's card leaves with its heart (`dropWhenUnsaved`); every other list's stays", async () => {
    const { DropWhenUnsaved } = await import("@/components/contractors/DropWhenUnsaved");
    const view = contractorCardFromCore(core(), names);
    const saved = await draw(view, true) as El;
    expect(saved.type).toBe(DropWhenUnsaved);
    expect(saved.props.id).toBe(C1);
    expect((await draw(view, false) as El).type).toBe("li");
    expect((await draw(cardFromUser(userFromJson({ name: "x" }, "+9665XXXXXXXX")), true) as El).type).toBe("li");
    expect(dropped(new Set([C2]), C1)).toBe(true);
    expect(dropped(new Set([C1]), C1)).toBe(false);
    expect(dropped(null, C1)).toBe(false);
  });

  it("the card's markup around the link is its wrapper alone: no heart is in the server's HTML (it draws on the client, once the list is read)", async () => {
    vi.stubGlobal("document", { cookie: "" });
    hooks.server = true;
    const { ContractorCard } = await import("@/components/ContractorCard");
    const html = renderToStaticMarkup(createElement("ul", null, createElement(ContractorCard, { worker: contractorCardFromCore(core(), names) })));
    expect(html).not.toContain('data-save=""');
    expect(html).toContain('<ul><li class="rise-in" style="--i:0"><div class="group/ctr relative h-full"><a href="/contractor/moassasat-albinaa-7h3k"');
  });
});
