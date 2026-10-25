// منصة مقاولون — the page's one sentence for a sign-in the API ended in place (the W-2z review's F3): what the app's
// teardown says (session_teardown.dart, the code's own sentence from api_messages.dart), said once, under the header,
// on a page drawn holding the API's mark — and to nobody else; in a status that is in the page before it is said, so
// a screen reader hears a change. The component runs as a function, its hooks held by
// stand-ins whose effects run as React commits them: again when a dependency changed, the last run cleaned up first.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, effects: new Map<number, { run: () => unknown; deps?: unknown[] }>() }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = { current: initial };
    return hooks.states[k];
  },
  useEffect: (run: () => unknown, deps?: unknown[]) => { hooks.effects.set(hooks.i++, { run, deps }); },
}));
const nav = vi.hoisted(() => ({ path: "/requests/x" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
const cookie = vi.hoisted(() => ({ document: "" }));

const committed = new Map<number, { deps?: unknown[]; cleanup?: () => void }>();
function commit() {
  for (const [k, e] of hooks.effects) {
    const was = committed.get(k);
    if (was && e.deps && was.deps && e.deps.every((d, j) => d === was.deps?.[j])) continue;
    was?.cleanup?.();
    const c = e.run();
    committed.set(k, { deps: e.deps, cleanup: typeof c === "function" ? (c as () => void) : undefined });
  }
}
const text = (node: unknown): string =>
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" ? node
    : node && typeof node === "object" && "props" in node ? text((node as { props: { children?: unknown } }).props.children) : "";

/** What the page's status says: it is there, as a status, in every API build's page, and "" until told. */
const says = (tree: unknown): string => {
  expect((tree as { props?: { role?: string } } | null)?.props?.role).toBe("status");
  return text(tree);
};
/** The sentence's table arrives by import(): wait until the state holds it. */
const told = () => vi.waitFor(() => { if (!hooks.states.some((v) => typeof v === "string")) throw new Error("not yet"); });
/** For a sentence that must NOT come: the table loaded and a task after it, so an import() begun would have landed. */
const settle = async () => { await import("@/lib/api/messages"); await new Promise((r) => setTimeout(r, 0)); };
const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const appSentence = (code: string) => {
  const m = new RegExp(`'${code}': '([^']+)'`).exec(repo("mobile-app/lib/data/api/api_messages.dart"));
  if (!m) throw new Error(`no app sentence for ${code}`);
  return m[1];
};

beforeEach(() => {
  hooks.states = []; hooks.effects.clear(); committed.clear(); nav.path = "/requests/x"; cookie.document = "";
  vi.stubGlobal("document", { get cookie() { return cookie.document; } });
});
afterEach(() => { for (const c of committed.values()) c.cleanup?.(); committed.clear(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

async function mount(built: string) {
  vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
  vi.resetModules();
  const { SignInEnded } = await import("@/components/auth/SignInEnded");
  const { markMayHaveChanged } = await import("@/lib/auth/signedInMark");
  const draw = () => { hooks.i = 0; const tree = SignInEnded(); commit(); return tree as null | { props: Record<string, unknown> }; };
  return { draw, end: (code?: string) => markMayHaveChanged(code) };
}

describe("the page's sentence for an ended sign-in (SignInEnded)", () => {
  it("a page drawn holding the mark: the app's sentence for the refusal's code, once, as a status", async () => {
    cookie.document = "mk_in=1";
    const { draw, end } = await mount("api");
    expect(says(draw())).toBe("");
    cookie.document = ""; end("session_revoked");
    await told();
    const said = draw();
    expect([said?.props.role, text(said)]).toEqual(["status", appSentence("session_revoked")]);
    // Told once: a second refusal on the same page says nothing new.
    end("token_invalid"); await settle();
    expect(says(draw())).toBe(appSentence("session_revoked"));
  });

  it("a second tab, whose cookies another tab's refusal cleared: its own refusal is token_invalid, and it is told that", async () => {
    cookie.document = "mk_in=1";
    const { draw, end } = await mount("api");
    draw();
    cookie.document = "";   // another tab's refusal cleared the jar; this tab has heard nothing
    draw();
    end("token_invalid"); await told();
    expect(says(draw())).toBe(appSentence("token_invalid"));
  });

  it("a page drawn without the mark — a guest whose press cost a refused refresh — is told nothing", async () => {
    const { draw, end } = await mount("api");
    draw();
    end("token_invalid"); end("session_revoked"); await settle();
    expect(says(draw())).toBe("");
  });

  it("an end told with no code (the quiet refresh of a sign-out the person chose) says nothing", async () => {
    cookie.document = "mk_in=1";
    const { draw, end } = await mount("api");
    draw();
    cookie.document = ""; end(); await settle();
    expect(says(draw())).toBe("");
  });

  it("the next page drops it, and a page drawn after a new sign-in is told of that sign-in's end", async () => {
    cookie.document = "mk_in=1";
    const { draw, end } = await mount("api");
    draw();
    cookie.document = ""; end("session_revoked"); await told();
    expect(says(draw())).toBe(appSentence("session_revoked"));
    nav.path = "/login"; draw();
    expect(says(draw())).toBe("");
    cookie.document = "mk_in=1"; nav.path = "/requests/x";
    draw();
    cookie.document = ""; end("session_revoked"); await told();
    expect(says(draw())).toBe(appSentence("session_revoked"));
  });

  it("a sentence whose table arrives after the page changed is not said on the next page: it was the last page's end", async () => {
    cookie.document = "mk_in=1";
    const { draw, end } = await mount("api");
    draw();
    cookie.document = ""; end("session_revoked");   // the table is on its way
    nav.path = "/marketplace"; draw();              // the person has followed a link meanwhile
    await settle();
    expect(says(draw())).toBe("");
  });

  it("and not on the same page come back to: leaving and returning before the table lands is a new visit, drawn after the end", async () => {
    cookie.document = "mk_in=1";
    const { draw, end } = await mount("api");
    draw();
    cookie.document = ""; end("session_revoked");   // the table is on its way
    nav.path = "/marketplace"; draw();              // out by a link…
    nav.path = "/requests/x"; draw();               // …and back, before it lands
    await settle();
    expect(says(draw())).toBe("");
  });

  it("the status is in the page before anything is said, and draws nothing while empty: the sentence is a change to it", async () => {
    cookie.document = "mk_in=1";
    const { draw, end } = await mount("api");
    // The whole of it, empty and said, and its key: a prop that silences a live region (aria-hidden, aria-live="off",
    // hidden) or a key that makes the said region a NEW node (N4's defect come back) is a difference here (the N4/N5
    // review's R1).
    const before = draw() as { key: unknown; type: unknown; props: Record<string, unknown> };
    expect([before.key, before.type, before.props]).toEqual([null, "div", { role: "status", children: null }]);
    cookie.document = ""; end("token_invalid"); await told();
    const after = draw() as { key: unknown; type: unknown; props: Record<string, unknown> };
    expect([after.key, after.type, Object.keys(after.props).sort(), after.props.role]).toEqual([null, "div", ["children", "role"], "status"]);
    expect(says(after)).toBe(appSentence("token_invalid"));
  });

  it("in a Firebase build, nothing: its pages hold no mark and no refresh is the API's", async () => {
    cookie.document = "mk_in=1";
    const { draw, end } = await mount("");
    draw();
    cookie.document = ""; end("session_revoked"); await settle();
    expect(draw()).toBeNull();
  });

  it("the sentences load with the end, not with every page: the table by import() alone", () => {
    const own = readFileSync(join(__dirname, "..", "..", "components", "auth", "SignInEnded.tsx"), "utf8");
    expect(own).not.toMatch(/^import [^;]*["']@\/lib\/api\/messages["']/m);
    expect(own).toMatch(/import\("@\/lib\/api\/messages"\)/);
  });

  it("drawn under the header on every page: the root layout mounts it after SiteHeader, before the page", () => {
    const layout = readFileSync(join(__dirname, "..", "..", "app", "layout.tsx"), "utf8");
    const at = (s: string) => layout.indexOf(s);
    expect(at("<SignInEnded />")).toBeGreaterThan(at("<SiteHeader />"));
    expect(at("<SignInEnded />")).toBeLessThan(at('id="main"'));
    expect(at("<SiteHeader />")).toBeGreaterThan(-1);
  });
});
