// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Nafath before every publish and every contact (the app's requireNafath, nafath_guard.dart, c4013f8db; the owner, 20 Nov
// 2026: «no one can publish a project or a good or contacting anyone without nafath verficatIon»): the site's gate asks the
// account, then the switch, each past the browser's cache and only when the one before leaves the question open; the sheet
// opens only for a signed-in account not verified while the switch is on, says why on its first step, and the door goes on
// only once it says verified.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { forgetNafathAsk, nafathGateAnswer, requireNafath } from "@/components/me/nafath/requireNafath";
import { NAFATH_FIRST_LINE, type NafathGate } from "@/lib/nafath";

const ROOT = join(__dirname, "..", "..", "..", "..");
const GUARD = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/nafath/nafath_guard.dart"), "utf8");

/** The page's cookies: the sign-in's mark, read by the client's signed-only door. */
const page = { cookie: "mk_in=1; other=x" };
type Answer = { status: number; body?: unknown } | "throw";
let answers: Record<string, Answer>;
let asked: { url: string; cache?: RequestCache }[];
const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  asked.push({ url, cache: init?.cache });
  const a = answers[url] ?? { status: 404, body: { error: { code: "not_found" } } };
  if (a === "throw") throw new TypeError("offline");
  return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const marks: boolean[] = [];
const mark = (v: boolean) => void marks.push(v);
const ON: NafathGate = { requiredForPublishers: true };

beforeEach(() => {
  page.cookie = "mk_in=1; other=x";
  vi.stubGlobal("document", page);
  answers = {};
  asked = [];
  marks.length = 0;
  forgetNafathAsk();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("the words are the app's", () => {
  it("why the sheet opened over a door: kNafathFirstLine, word for word", () => {
    expect(GUARD).toContain(`const String kNafathFirstLine =\n    '${NAFATH_FIRST_LINE}';`);
  });
});

describe("whether the door goes on (the account, then the switch)", () => {
  it("a Firebase build and a guest go on, asking nothing: Firebase has no gate, a guest's door asks for the sign-in first", async () => {
    answers["/api/v1/me"] = { status: 200, body: { nafathVerified: false } };
    answers["/api/v1/config/nafath"] = { status: 200, body: { requiredForPublishers: true } };
    expect(await nafathGateAnswer({ signIn: "firebase", fetcher, mark })).toEqual({ kind: "go" });
    for (const jar of ["mk_in=0; other=x", ""]) {
      page.cookie = jar;
      expect(await nafathGateAnswer({ signIn: "api", fetcher, mark }), jar).toEqual({ kind: "go" });
    }
    expect(asked).toEqual([]);
  });

  it("verified goes on after one read, the switch unread, and the header's dot is told", async () => {
    answers["/api/v1/me"] = { status: 200, body: { nafathVerified: true } };
    answers["/api/v1/config/nafath"] = { status: 200, body: { requiredForPublishers: true } };
    expect(await nafathGateAnswer({ signIn: "api", fetcher, mark })).toEqual({ kind: "go" });
    expect(asked.map((a) => a.url)).toEqual(["/api/v1/me"]);
    expect(marks).toEqual([true]);
  });

  it("not verified with the switch on: the sheet, worded by the switch; with it off, or unreadable: on, as the app's off", async () => {
    answers["/api/v1/me"] = { status: 200, body: { nafathVerified: false } };
    answers["/api/v1/config/nafath"] = { status: 200, body: { requiredForPublishers: true } };
    expect(await nafathGateAnswer({ signIn: "api", fetcher, mark })).toEqual({ kind: "ask", gate: ON });
    expect(asked.map((a) => a.url)).toEqual(["/api/v1/me", "/api/v1/config/nafath"]);
    for (const off of [
      { status: 200, body: { requiredForPublishers: false } },
      { status: 200, body: { requiredForPublishers: "true" } },
      { status: 503, body: { error: { code: "not_configured" } } },
      "throw" as const,
    ]) {
      answers["/api/v1/config/nafath"] = off;
      expect(await nafathGateAnswer({ signIn: "api", fetcher, mark }), JSON.stringify(off)).toEqual({ kind: "go" });
    }
    // A /me without the flag is not verified.
    answers["/api/v1/me"] = { status: 200, body: {} };
    answers["/api/v1/config/nafath"] = { status: 200, body: { requiredForPublishers: true } };
    expect(await nafathGateAnswer({ signIn: "api", fetcher, mark })).toEqual({ kind: "ask", gate: ON });
    expect(marks).toEqual([]);
  });

  it("an account that cannot be read goes on, the switch unread: the server's refusal is then said in words", async () => {
    answers["/api/v1/config/nafath"] = { status: 200, body: { requiredForPublishers: true } };
    for (const me of ["throw" as const, { status: 500, body: { error: { code: "internal" } } }]) {
      asked = [];
      answers["/api/v1/me"] = me;
      expect(await nafathGateAnswer({ signIn: "api", fetcher, mark }), JSON.stringify(me)).toEqual({ kind: "go" });
      expect(asked.map((a) => a.url)).not.toContain("/api/v1/config/nafath");
    }
  });

  it("each read past the browser's cache (the switch's route allows five minutes): met at the door, not at the refusal", async () => {
    vi.stubGlobal("fetch", fetcher);
    answers["/api/v1/me"] = { status: 200, body: { nafathVerified: false } };
    answers["/api/v1/config/nafath"] = { status: 200, body: { requiredForPublishers: true } };
    expect(await nafathGateAnswer({ signIn: "api", mark })).toEqual({ kind: "ask", gate: ON });
    expect(asked).toEqual([{ url: "/api/v1/me", cache: "no-store" }, { url: "/api/v1/config/nafath", cache: "no-store" }]);
  });
});

describe("requireNafath: the door goes on only once it says so", () => {
  const owed = { signIn: "api" as const, fetcher, mark };
  beforeEach(() => {
    answers["/api/v1/me"] = { status: 200, body: { nafathVerified: false } };
    answers["/api/v1/config/nafath"] = { status: 200, body: { requiredForPublishers: true } };
  });

  it("nothing owed: on, no sheet", async () => {
    const shown: NafathGate[] = [];
    answers["/api/v1/config/nafath"] = { status: 200, body: { requiredForPublishers: false } };
    expect(await requireNafath(owed, async (g) => { shown.push(g); return false; })).toBe(true);
    expect(shown).toEqual([]);
  });

  it("owed: the sheet over the page, worded by the switch; verified there goes on, closed unverified does nothing", async () => {
    const shown: NafathGate[] = [];
    expect(await requireNafath(owed, async (g) => { shown.push(g); return true; })).toBe(true);
    expect(await requireNafath(owed, async (g) => { shown.push(g); return false; })).toBe(false);
    expect(shown).toEqual([ON, ON]);
  });

  it("a second press while an ask is out answers no at once, so the door does not write twice; the next ask is asked again", async () => {
    let close!: (v: boolean) => void;
    const first = requireNafath(owed, () => new Promise<boolean>((r) => { close = r; }));
    let seconds = 0;
    expect(await requireNafath(owed, async () => { seconds++; return true; })).toBe(false);
    expect(seconds).toBe(0);
    await vi.waitFor(() => expect(close).toBeTypeOf("function"));
    close(true);
    expect(await first).toBe(true);
    expect(await requireNafath(owed, async () => true)).toBe(true);
    // A sheet that failed to load leaves no ask under way.
    await expect(requireNafath(owed, async () => { throw new Error("chunk"); })).rejects.toThrow("chunk");
    expect(await requireNafath(owed, async () => true)).toBe(true);
  });
});
