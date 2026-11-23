// منصة مقاولون — the public funnel (/request-quote) on the new backend (W-2l): the new backend's engine (the session as the page
// verified it, the code and a new number's account through the sign-in's own engine), Firebase's calls moved out of the form word
// for word, the choice between them, the form asking only its engine — a new number's wall with the texts' acceptance — and what a
// build for the new backend downloads with it. Since 0511 the funnel signs a visitor in and then draws the ONE project form, whose
// own engine sends ONE D3 with the full brief (SITE-FUNNEL-ENRICH): this engine writes no project, and there is no `enrich` link.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, ON_ACTION, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine, against stand-ins for every SDK and Cloud Function call it makes.
const fb = vi.hoisted(() => ({
  users: new Map<string, Record<string, unknown>>(),
  recent: [] as Array<{ id: string; data: Record<string, unknown> }>,
  writes: [] as Array<{ path: string; data: Record<string, unknown> }>,
  uploaded: [] as unknown[],
  otp: { sent: { success: true } as { success: boolean; message?: string }, verified: { success: true, token: "tok" } as { success: boolean; token?: string; message?: string } },
  signedIn: true,
  authUser: null as null | { uid: string },
  fail: null as null | Error,
}));
vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  doc: (a: unknown, ...rest: string[]) => ({ path: typeof a === "object" && a && "path" in (a as object) ? `${(a as { path: string }).path}/${rest.join("/")}` : rest.join("/") }),
  query: (ref: unknown) => ref,
  orderBy: () => null,
  limit: () => null,
  getDoc: async (ref: { path: string }) => {
    const data = fb.users.get(ref.path);
    return { exists: () => data !== undefined, data: () => data };
  },
  getDocs: async () => ({ docs: fb.recent.map((r) => ({ id: r.id, data: () => r.data })) }),
  setDoc: async (ref: { path: string }, data: Record<string, unknown>) => {
    if (fb.fail) throw fb.fail;
    fb.writes.push({ path: ref.path, data });
  },
}));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, cb: (u: unknown) => void) => { cb(fb.authUser); return () => {}; },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));
vi.mock("@/lib/auth/otp", () => ({
  requestOtp: async () => fb.otp.sent,
  verifyOtp: async () => fb.otp.verified,
}));
vi.mock("@/lib/auth/session", () => ({ signIn: async () => fb.signedIn }));
vi.mock("@/lib/uploadImage", () => ({
  uploadPublicImage: async (file: unknown) => (fb.uploaded.push(file), { url: `https://firebasestorage.googleapis.com/b/${fb.uploaded.length}.jpg`, path: "p" }),
}));
// The new backend's sign-in engine (W-1's, tested there), stood in: each call recorded.
const signin = vi.hoisted(() => ({ calls: [] as unknown[][], verify: { ok: true } as unknown, register: { ok: true } as unknown }));
vi.mock("@/components/auth/apiEngine", () => ({
  apiEngine: {
    send: async (...a: unknown[]) => (signin.calls.push(["send", ...a]), { ok: true }),
    verify: async (...a: unknown[]) => (signin.calls.push(["verify", ...a]), signin.verify),
    register: async (...a: unknown[]) => (signin.calls.push(["register", ...a]), signin.register),
  },
}));
// The photo pipeline (W-2d's), stood in.
const pipe = vi.hoisted(() => ({ ladder: { ok: true, contentType: "image/webp", full: "FULL" } as unknown, upload: null as unknown, n: 0 }));
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => pipe.ladder }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async () => (pipe.n += 1, pipe.upload ?? { ok: true, status: 200, data: { id: `u-${pipe.n}`, url: `https://files.mokawlon.com/public/images/q${pipe.n}.webp` } }) }));
// The page's server reads.
const server = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", account: null as unknown, asked: [] as string[] }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
// The page reads the account through currentMe (NOT-A-CUSTOMER: it needs the contractor profile, the server's own test).
vi.mock("@/lib/auth/account", () => ({ currentMe: async () => (server.asked.push("currentMe"), server.account) }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), "+966590008020") }));
vi.mock("@/components/QuoteRequestForm", () => ({ QuoteRequestForm: function QuoteRequestForm() { return null; } }));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/** The functions whose import()s run only when asked: the flow's fetch of its engine, the picker's of Firebase's upload. */
const ON_DEMAND: Record<string, string[]> = {
  "components/quote/quoteChoice.ts": ["loadQuoteEngine"],
  "components/me/requestChoice.ts": ["loadRequestEngine"],
  "components/ImagePicker.tsx": ["uploadToFirebase"],
};
const PLACES = { regions: [], cities: [{ id: 10, name: "الرياض", regionId: 1, isRegion: false }], districts: [] };
const TRADES = { items: [{ id: 3, label: "سباك" }, { id: 12, label: "بلاط" }] };

type Answer = [number, unknown] | "throws";
function api(routes: Record<string, Answer>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(typeof init?.body === "string" ? { call, body: JSON.parse(init.body) } : { call });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
const file = (n: string) => ({ name: n }) as unknown as File;
const QUOTE = { services: ["سباك"], city: "الرياض", details: "  تسريب في حمام شقة يحتاج إصلاحاً  ", isUrgent: true, budgetMin: 0, budgetMax: 0, photos: [file("a.jpg"), file("b.jpg")] };

beforeEach(async () => {
  fb.users.clear(); fb.recent = []; fb.writes.length = 0; fb.uploaded.length = 0; fb.fail = null; fb.authUser = null; fb.signedIn = true;
  fb.otp.sent = { success: true }; fb.otp.verified = { success: true, token: "tok" };
  signin.calls.length = 0; signin.verify = { ok: true }; signin.register = { ok: true };
  pipe.ladder = { ok: true, contentType: "image/webp", full: "FULL" }; pipe.upload = null; pipe.n = 0;
  server.asked.length = 0;
  (await import("@/lib/api/placeIds")).forgetPlaceIds();
  (await import("@/lib/api/catalogues")).forgetCatalogues();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("the new backend's engine", () => {
  it("the session is the cookie the page verified; a signed-in number's account needs no name, and is not asked for one", async () => {
    const { apiQuoteEngine } = await import("@/components/quote/apiQuoteEngine");
    const seen: Array<string | null> = [];
    apiQuoteEngine.watchSession("+966590008020", (p) => seen.push(p));
    expect(seen).toEqual(["+966590008020"]);
    expect(await apiQuoteEngine.account("+966590008020")).toEqual({ name: "", exists: true, needsName: false });
  });

  it("the code and a new number's account through the sign-in's own engine: a wall passed through, the account made as a customer", async () => {
    const { apiQuoteEngine } = await import("@/components/quote/apiQuoteEngine");
    expect(await apiQuoteEngine.send("+966590008020")).toEqual({ ok: true });
    expect(await apiQuoteEngine.verify("+966590008020", "123456")).toEqual({ ok: true, name: "", exists: true, needsName: false });
    signin.verify = { ok: "wall", ticket: "t-1" };
    expect(await apiQuoteEngine.verify("+966590008020", "123456")).toEqual({ ok: "wall", ticket: "t-1" });
    signin.verify = { ok: false, message: "الكود الذي أدخلته خاطئ" };
    expect(await apiQuoteEngine.verify("+966590008020", "000000")).toEqual({ ok: false, message: "الكود الذي أدخلته خاطئ" });
    expect(await apiQuoteEngine.register("t-1", "عميل تجربة")).toEqual({ ok: true });
    expect(signin.calls).toEqual([
      ["send", "+966590008020", undefined], ["verify", "+966590008020", "123456", undefined], ["verify", "+966590008020", "123456", undefined],
      ["verify", "+966590008020", "000000", undefined], ["register", "t-1", "عميل تجربة", "customer"],
    ]);
  });

  it("by text message (FIREBASE-SMS): the channel picked goes to the sign-in's engine with the code, both ways, and a wall still passes through", async () => {
    const { apiQuoteEngine } = await import("@/components/quote/apiQuoteEngine");
    expect(apiQuoteEngine.sms).toBe(true);
    expect(await apiQuoteEngine.send("+966590008020", "sms")).toEqual({ ok: true });
    signin.verify = { ok: "wall", ticket: "t-2" };
    expect(await apiQuoteEngine.verify("+966590008020", "123456", "sms")).toEqual({ ok: "wall", ticket: "t-2" });
    signin.verify = { ok: true };
    expect(await apiQuoteEngine.verify("+966590008020", "123456", "sms")).toEqual({ ok: true, name: "", exists: true, needsName: false });
    expect(signin.calls).toEqual([
      ["send", "+966590008020", "sms"], ["verify", "+966590008020", "123456", "sms"], ["verify", "+966590008020", "123456", "sms"],
    ]);
  });

  it("writes NO project (0511): the funnel draws the project form after the sign-in, and that form's engine sends ONE D3 with the full brief — no `publish`, no `similarOpen`, no photographs here", async () => {
    const calls = api({});
    const { apiQuoteEngine } = await import("@/components/quote/apiQuoteEngine");
    expect("publish" in apiQuoteEngine).toBe(false);
    expect("similarOpen" in apiQuoteEngine).toBe(false);
    // The account was made at the wall: the API files a project under it, so there is nothing to make or to write.
    expect(await apiQuoteEngine.makeAccount({ phone: "+966590008020", name: "عميل تجربة", hasAccount: true })).toEqual({ ok: true });
    expect(await apiQuoteEngine.makeAccount({ phone: "+966590008020", name: "", hasAccount: false })).toEqual({ ok: true });
    expect(calls).toEqual([]);
    expect(pipe.n).toBe(0);
    const source = read("components/quote/apiQuoteEngine.ts");
    for (const gone of ["postRequest", "requestBody", "enrich", "uploadFailureLine", "MAX_REQUEST_IMAGES"]) expect(source, gone).not.toContain(gone);
  });
});

describe("Firebase's engine is the form's calls, moved", () => {
  it("the session corrected by Firebase's own: the cookie's number when the client's uid agrees, nobody otherwise", async () => {
    const { firebaseQuoteEngine } = await import("@/components/quote/firebaseQuoteEngine");
    const seen: Array<string | null> = [];
    fb.authUser = { uid: "+966590008020" };
    firebaseQuoteEngine.watchSession("+966590008020", (p) => seen.push(p));
    fb.authUser = { uid: "+966590008019" };
    firebaseQuoteEngine.watchSession("+966590008020", (p) => seen.push(p));
    fb.authUser = null;
    firebaseQuoteEngine.watchSession("+966590008020", (p) => seen.push(p));
    expect(seen).toEqual(["+966590008020", null, null]);
  });

  it("the account from users/{phone}; the code by the Cloud Functions, its token for the session, in the functions' words", async () => {
    const { firebaseQuoteEngine } = await import("@/components/quote/firebaseQuoteEngine");
    expect(await firebaseQuoteEngine.account("+966590008020")).toEqual({ name: "", exists: false, needsName: true });
    fb.users.set("users/+966590008020", { name: " عميل تجربة " });
    expect(await firebaseQuoteEngine.account("+966590008020")).toEqual({ name: "عميل تجربة", exists: true, needsName: false });
    expect(await firebaseQuoteEngine.send("+966590008020")).toEqual({ ok: true });
    fb.otp.sent = { success: false, message: "برجاء الانتظار" };
    expect(await firebaseQuoteEngine.send("+966590008020")).toEqual({ ok: false, message: "برجاء الانتظار" });
    expect(await firebaseQuoteEngine.verify("+966590008020", "1234")).toEqual({ ok: true, name: "عميل تجربة", exists: true, needsName: false });
    fb.signedIn = false;
    expect(await firebaseQuoteEngine.verify("+966590008020", "1234")).toEqual({ ok: false, message: "تعذر إتمام تسجيل الدخول، برجاء المحاولة مرة أخرى" });
    fb.otp.verified = { success: false, message: "الكود خاطئ" };
    expect(await firebaseQuoteEngine.verify("+966590008020", "1234")).toEqual({ ok: false, message: "الكود خاطئ" });
    // Firebase's verify never answers a wall, and its account is written with the request: nothing to register.
    expect(await firebaseQuoteEngine.register("t-1", "عميل تجربة")).toEqual({ ok: false, message: "تعذر إتمام الطلب، برجاء المحاولة مرة أخرى" });
  });

  it("makes the account a project is filed under when there is none, and only then: `users/{phone}` with the name and no city yet; no project, no photograph", async () => {
    const { firebaseQuoteEngine } = await import("@/components/quote/firebaseQuoteEngine");
    expect("publish" in firebaseQuoteEngine).toBe(false);
    expect("similarOpen" in firebaseQuoteEngine).toBe(false);
    expect(await firebaseQuoteEngine.makeAccount({ phone: "+966590008020", name: "عميل تجربة", hasAccount: false })).toEqual({ ok: true });
    expect(fb.writes.map((w) => w.path)).toEqual(["users/+966590008020"]);
    expect(fb.writes[0].data).toMatchObject({ phone: "+966590008020", name: "عميل تجربة", location: "", wasCustomer: true, services: [] });
    // An account already there is not rewritten: a contractor who posts from here has a profile, and a merge would rewrite it.
    fb.writes.length = 0;
    expect(await firebaseQuoteEngine.makeAccount({ phone: "+966590008020", name: "عميل تجربة", hasAccount: true })).toEqual({ ok: true });
    expect(fb.writes).toEqual([]);
    expect(fb.uploaded).toEqual([]);
    // A refused write is a refusal in the form's words, never a success.
    fb.fail = new Error("permission-denied");
    expect(await firebaseQuoteEngine.makeAccount({ phone: "+966590008020", name: "x", hasAccount: false })).toEqual({ ok: false, message: "تعذر إتمام الطلب، برجاء المحاولة مرة أخرى" });
  });
});

describe("the form", () => {
  const form = read("components/QuoteRequestForm.tsx");

  it("asks only its engine for the sign-in — the session, the account, the code, a new number's account with the texts' acceptance — and the project form for the rest", () => {
    expect(form).not.toMatch(/firebase\/firestore|firebase\/auth|@\/lib\/firebase\/client|@\/lib\/auth\/otp|@\/lib\/auth\/session|uploadPublicImage|setDoc|getDocs?\(/);
    expect(form).toMatch(/if \(gone\) return;\s+off = engine\.watchSession\(sessionPhone, setAuthPhone\);\s+setSmsOffered\(engine\.sms === true\);/);
    expect(form).toContain(".then((engine) => engine.account(authPhone))");
    // The code by the channel picked, as /login sends it (FIREBASE-SMS).
    expect(form).toContain("const sent = await (await loadQuoteEngine()).send(phone, channel);");
    expect(form).toContain("const verified = await (await loadQuoteEngine()).verify(phone, code, channel);");
    expect(form).toMatch(/const refused = wallRefusal\(name, terms\);\s+if \(refused\) return setError\(refused\);/);
    expect(form).toContain("const made = await engine.register(ticket, name.trim());");
    expect(form).toContain("const made = await engine.makeAccount({ phone, name: name.trim(), hasAccount });");
    // The wall's box, in the sign-in page's words, shown only on the wall.
    expect(form).toMatch(/\{ticket && \(/);
    expect(form).toContain('<a href="/terms" target="_blank" className="text-accent">');
  });

  it("sends NOTHING of its own: no `publish`, no done screen, no `enrich` link, no thin request, no «الصور يمكن إضافتها لاحقاً» — the project form is the one send (SITE-FUNNEL-ENRICH)", () => {
    for (const gone of ["engine.publish", "similarOpen", "setPending", "enrich", "?enrich", "أضف تفاصيل مشروعك", "تم إرسال طلبك", "تم نشر طلبك", "requireNafath", "rejectionReason", "DETAILS_FLOOR", "detailsTooShort", "يمكن إضافتها لاحقاً"]) {
      expect(form, gone).not.toContain(gone);
    }
    // The project form is drawn after the sign-in, loaded when it is drawn, with the page's trade, city and budget, and the account's owner.
    expect(form).toContain('const RequestForm = dynamic(() => import("@/components/me/RequestForm").then((m) => m.RequestForm), {');
    expect(form).toContain("<RequestForm phone={phone} owner={owner} start={start} homeCity={opensOn} budget={budget} />");
    expect(form).not.toMatch(/import \{ RequestForm \} from/);
    // The page says nothing of an edit after the send either.
    expect(read("app/request-quote/page.tsx")).not.toContain("أضف تفاصيل");
  });

  it("reaches no Firebase package in a build for the new backend, with the page or by what a step fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/QuoteRequestForm.tsx"], ON_DEMAND, "api", ON_ACTION);
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: without the sign-in's SMS action declared, the walk reaches Firebase's auth SDK through it, and only
    // that: the silence above is the declaration's, and Firestore is reached by no road at all.
    const undeclared = staticReach(SRC, ["components/QuoteRequestForm.tsx"], ON_DEMAND, "api");
    expect([...undeclared.packages.keys()].filter(isFirebase).sort()).toEqual(["firebase/app", "firebase/auth"]);
    expect(undeclared.files).toContain("components/auth/smsEngine.ts");
    // CONTROL: the build follows the chooser's api side to the sign-in's engine, and the project form's chooser to the composer's.
    expect(files).toEqual(expect.arrayContaining(["components/quote/apiQuoteEngine.ts", "components/auth/apiEngine.ts", "components/me/apiRequestEngine.ts", "components/me/RequestForm.tsx"]));
    expect(files).not.toContain("components/quote/firebaseQuoteEngine.ts");
    expect([...staticReach(SRC, ["components/QuoteRequestForm.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    const fbReach = [...staticReach(SRC, ["components/quote/firebaseQuoteEngine.ts"]).packages.keys()];
    expect(fbReach).toEqual(expect.arrayContaining(["firebase/firestore", "firebase/auth"]));
  });
});

describe("the page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  async function run(mode: "api" | "firebase", account: unknown, search: Record<string, string> = {}) {
    server.mode = mode;
    server.account = account;
    const { default: RequestQuotePage } = await import("@/app/request-quote/page");
    return RequestQuotePage({ searchParams: Promise.resolve(search) });
  }

  it("hands the form the estimator's budget, and a pair the wrong way round as none (D3 would refuse it after the code)", async () => {
    const { QuoteRequestForm } = await import("@/components/QuoteRequestForm");
    const budget = async (search: Record<string, string>) => all(await run("api", null, search), QuoteRequestForm).map((e) => [e.props.budgetMin, e.props.budgetMax]);
    expect(await budget({ min: "5000", max: "15000" })).toEqual([[5000, 15000]]);
    expect(await budget({ min: "15000", max: "5000" })).toEqual([[0, 0]]);
    expect(await budget({ min: "5000" })).toEqual([[5000, 0]]);
    expect(await budget({ max: "5000" })).toEqual([[0, 5000]]);
    expect(await budget({ min: "7000", max: "7000" })).toEqual([[7000, 7000]]);
  });

  it("on the new backend the session's number is the signed-in account's, none for nobody; Firebase never asked", async () => {
    const { QuoteRequestForm } = await import("@/components/QuoteRequestForm");
    const page = await run("api", { me: { phone: "+966590008019", contractor: null } });
    expect(all(page, QuoteRequestForm).map((e) => e.props.sessionPhone)).toEqual(["+966590008019"]);
    const nobody = await run("api", null);
    expect(all(nobody, QuoteRequestForm).map((e) => e.props.sessionPhone)).toEqual([null]);
    expect(server.asked).toEqual(["currentMe", "currentMe"]);
  });

  it("NOT-A-CUSTOMER (owner, 6 Nov; 0369): a contractor's account is offered the board, not the form", async () => {
    const { QuoteRequestForm } = await import("@/components/QuoteRequestForm");
    const { NOT_A_CUSTOMER } = await import("@/lib/requestPoster");
    const text = (node: unknown): string => typeof node === "string" ? node : Array.isArray(node) ? node.map(text).join(" ")
      : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
    const contractor = await run("api", { me: { phone: "+966590008019", contractor: { isAvailable: true } } });
    expect(all(contractor, QuoteRequestForm)).toHaveLength(0);
    expect(text(contractor)).toContain(NOT_A_CUSTOMER);
    // CONTROL: the same account with no contractor profile gets the form.
    expect(all(await run("api", { me: { phone: "+966590008019", contractor: null } }), QuoteRequestForm)).toHaveLength(1);
  });

  it("the rail says when contractors see the request: after review on the new backend, at once on Firebase (the W-2l review's F1)", async () => {
    const words = (node: unknown, out: string[] = []): string[] => {
      if (typeof node === "string") out.push(node);
      else if (Array.isArray(node)) for (const n of node) words(n, out);
      else if (node && typeof node === "object" && "props" in node) words((node as El).props.children, out);
      return out;
    };
    const api = words(await run("api", null));
    expect(api).toContain("يراه المقاولون المطابقون لتخصصك ومدينتك بعد مراجعته، خلال 24 ساعة.");
    expect(api.join(" ")).not.toContain("فور نشره");
    const firebase = words(await run("firebase", null));
    expect(firebase).toContain("المطابقون لتخصصك ومدينتك يرونه فور نشره.");
    expect(firebase.join(" ")).not.toContain("بعد مراجعته");
  });

  it("a Firebase build reads Firebase's cookie and never the new backend", async () => {
    const { QuoteRequestForm } = await import("@/components/QuoteRequestForm");
    const page = await run("firebase", null);
    expect(all(page, QuoteRequestForm).map((e) => e.props.sessionPhone)).toEqual(["+966590008020"]);
    expect(server.asked).toEqual(["currentPhone"]);
  });
});
