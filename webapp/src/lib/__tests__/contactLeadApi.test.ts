// منصة مقاولون — the contractor page's lead counter on the new backend (W-8k): a click on the call or WhatsApp link tells
// the contractor through C9, once per visit, with nothing of the visitor read or sent from the page; the gate reads the
// API's sign-in mark; a Firebase build and a signed-out visitor are as before; and the API half pulls in no Firebase.
// The components run as functions, React's hooks stood in, so a click is the handler the browser calls.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { staticReach } from "./codeScan";

const hooks = vi.hoisted(() => ({ refs: [] as { current: unknown }[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useRef: (initial: unknown) => { const k = hooks.i++; hooks.refs[k] ??= { current: initial }; return hooks.refs[k]; },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
// Each `dynamic()` is a marker naming the module it would load, so the gate's choice is readable from its element.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>) => {
    const src = String(loader);
    const C = () => null;
    (C as unknown as { loads: string }).loads = /ContactLeadApi/.test(src) ? "api" : /ContactLeadLive/.test(src) ? "firebase" : "?";
    return C;
  },
}));
const mark = vi.hoisted(() => ({ held: false, uid: "" }));
vi.mock("@/lib/auth/signedInMark", () => ({ holdsSignIn: () => mark.held, subscribeToMark: () => () => {} }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => mark.uid }));
const sent = vi.hoisted(() => ({ calls: [] as string[], fail: false }));
vi.mock("@/lib/api/contacts", () => ({
  contractorContacted: async (id: string) => { sent.calls.push(id); if (sent.fail) throw new Error("offline"); return { ok: true }; },
}));
vi.stubGlobal("document", { cookie: "" });

const SRC = join(__dirname, "..", "..");
const ID = "01890a5d-ac96-774b-bcce-b302099d0001";
type El = { type: unknown; props: Record<string, unknown> };
async function gate(build: "api" | "firebase") {
  vi.resetModules();
  process.env.MOKAWLON_BUILT_FOR_SIGN_IN = build;
  return (await import("@/components/ContactLead")).ContactLead;
}
const loads = (el: El) => (el.type as { loads?: string }).loads ?? (el.type === "div" ? "div" : "?");
afterEach(() => { delete process.env.MOKAWLON_BUILT_FOR_SIGN_IN; mark.held = false; mark.uid = ""; sent.calls = []; sent.fail = false; hooks.refs = []; hooks.i = 0; });

describe("the gate", () => {
  it("a build for the new backend, signed in by the API's mark: the API half, with the contractor's id", async () => {
    const ContactLead = await gate("api");
    mark.held = true;
    const el = ContactLead({ target: { kind: "contractor", accountId: ID }, children: "links" }) as unknown as El;
    expect(loads(el)).toBe("api");
    expect(el.props.target).toEqual({ kind: "contractor", accountId: ID });
  });

  it("signed out there, or a Firebase build handed an API id: the links alone, nobody told", async () => {
    let ContactLead = await gate("api");
    expect(loads(ContactLead({ target: { kind: "contractor", accountId: ID }, children: "links" }) as unknown as El)).toBe("div");
    ContactLead = await gate("firebase");
    mark.held = true; mark.uid = "+966590008011";
    expect(loads(ContactLead({ target: { kind: "contractor", accountId: ID }, children: "links" }) as unknown as El)).toBe("div");
  });

  it("THE CONTROL: a Firebase build's worker target is Firebase's half, as before, and nobody for one's own profile", async () => {
    const ContactLead = await gate("firebase");
    mark.uid = "+966590008011";
    expect(loads(ContactLead({ target: { kind: "worker", ownerPhone: "+966590008012" }, children: "links" }) as unknown as El)).toBe("firebase");
    expect(loads(ContactLead({ target: { kind: "worker", ownerPhone: "+966590008011" }, children: "links" }) as unknown as El)).toBe("div");
  });
});

describe("the API half", () => {
  it("a click tells C9 the contractor's id, once per visit — call and then WhatsApp is one lead — and a failure is swallowed", async () => {
    vi.resetModules();
    const { ContactLeadApi } = await import("@/components/ContactLeadApi");
    sent.fail = true;
    const render = () => { hooks.i = 0; return ContactLeadApi({ target: { kind: "contractor", accountId: ID }, children: "links" }) as unknown as El; };
    const el = render();
    expect(el.type).toBe("div");
    const click = el.props.onClickCapture as () => void;
    click(); click();
    // A re-render in the same visit keeps the ref: a click after it is still the same lead.
    (render().props.onClickCapture as () => void)();
    await new Promise((r) => setTimeout(r, 0));
    expect(sent.calls).toEqual([ID]);
  });

  it("C9 is POST /api/v1/contractors/:id/contacted, the id escaped, and nothing of the visitor in it", async () => {
    vi.doUnmock("@/lib/api/contacts");
    vi.resetModules();
    const { contractorContacted } = await import("@/lib/api/contacts");
    const seen: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    await contractorContacted(ID, fetcher);
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe(`/api/v1/contractors/${ID}/contacted`);
    expect(seen[0].init.method).toBe("POST");
    expect(String(seen[0].init.body ?? "")).toBe("{}");
  });

  it("pulls in no Firebase; Firebase's half does (the CONTROL)", () => {
    expect(readFileSync(join(SRC, "components/ContactLeadApi.tsx"), "utf8")).not.toMatch(/firebase\/|@\/lib\/firebase/);
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/ContactLeadApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
    expect([...staticReach(SRC, ["components/ContactLeadLive.tsx"]).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});

describe("the contractor page", () => {
  it("counts no lead since W-P: it draws no call or WhatsApp link to count, «مراسلة» alone, as the app's profile", () => {
    // Contact is through the app only (the owner, 10 Nov 2026): the profile's call and WhatsApp links went, and with them
    // the counter that told the contractor one was opened; a message sent through «مراسلة» tells them itself.
    const page = readFileSync(join(SRC, "app/contractor/[address]/page.tsx"), "utf8");
    expect(page).not.toContain("ContactLead");
    expect(page).not.toContain("actions.leadCounter");
    // Nor does the app's profile tell one: no page of the app calls the cubit's tellContacted any more.
    const app = readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");
    expect(app).not.toContain("tellContacted");
    expect(app).toContain("'مراسلة',");
  });
});
