// منصة مقاولون — Nafath in the site as in the app (ff096127; the owner, 18 Nov 2026), from nafath_mfa.dart and the sheet
// as 21980554 leaves it (read from that commit, as the lead asked: «the sheet never tells an approval it expired»): the
// three calls and their refusals, the id's check digit, the words, the landing of each poll, and the form's Nafath card
// at its last step on the new backend, for a new ad only.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sets = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, (v: unknown) => { sets.calls.push(v); }],
  useMemo: (f: () => unknown) => f(),
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: () => {},
  useSyncExternalStore: (_s: unknown, _c: unknown, server?: () => unknown) => server?.(),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => { sets.calls.push("refresh"); } }) }));
vi.mock("next/image", () => ({ default: function Image() { return null; } }));
vi.mock("@/components/properties/propertyChoice", () => ({ loadPropertyEngine: async () => ({}) }));

import {
  attemptFrom, currentAttempt, landing, NAFATH_GRACE_MS, NAFATH_MFA_MESSAGES, NAFATH_POLL_MS, NAFATH_SHEET_WORDS,
  nafathIdLooksValid, nafathMfaMessage, pollAttempt, retryOffered, startAttempt, timeLeft, type NafathAttempt,
} from "@/lib/nafathMfa";

const ROOT = join(__dirname, "..", "..", "..", "..");
const MFA = readFileSync(join(ROOT, "mobile-app/lib/data/nafath/nafath_mfa.dart"), "utf8");
// The sheet at HEAD: 21980554's as c4013f8db left it (only its done line and the door's `why` changed; `git diff 21980554
// c4013f8db -- …nafath_verify_sheet.dart`), so the expiry rules 21980554 fixed are still read here, and the done line is the new one.
const SHEET = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/nafath/nafath_verify_sheet.dart"), "utf8");
const FORM = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");
const SITE_FORM = readFileSync(join(__dirname, "..", "..", "components/properties/PropertyForm.tsx"), "utf8");

const NOW = Date.parse("2026-11-19T09:00:00Z");
const at = (over: Partial<NafathAttempt> = {}): NafathAttempt => ({ id: "a1", random: "42", expiresAt: NOW + 120_000, status: "waiting", ...over });

describe("the words are the app's", () => {
  it("every message of kNafathMfaMessages, word for word, and no other", () => {
    const map = MFA.slice(MFA.indexOf("const Map<String, String> kNafathMfaMessages"), MFA.indexOf("};", MFA.indexOf("kNafathMfaMessages")));
    const dart = Object.fromEntries([...map.matchAll(/'([a-z_]+)': '([^']+)'/g)].map((m) => [m[1], m[2]]));
    expect(Object.keys(dart)).toHaveLength(14);
    expect(NAFATH_MFA_MESSAGES).toEqual(dart);
    expect(nafathMfaMessage("no_such_word")).toBe(dart.error);
  });

  it("the sheet's words (21980554, its done line c4013f8db's), the form's card and its refusal, word for word", () => {
    const W = NAFATH_SHEET_WORDS;
    for (const w of [W.introCta, W.later, W.idTitle, W.idBody, W.idLabel, W.sending, W.send, W.cancel, W.numberTitle, W.binding, W.openApp,
      W.openAppHint, W.close, W.doneTitle, W.doneBody, W.finish, W.retry]) {
      expect(SHEET, w).toContain(`'${w}'`);
    }
    expect(SHEET).toContain("'ينتهي الطلب خلال ${_left()}'");
    expect(W.endsIn("1:05")).toBe("ينتهي الطلب خلال 1:05");
    for (const w of [W.cardTitle, W.cardBody, W.cardCta, W.verifiedLine, W.sendRefused]) expect(FORM, w).toContain(`'${w}'`);
  });

  it("every 3 s, and a waiting attempt 90 s past its time is said as expired", () => {
    expect(SHEET).toContain("this.pollEvery = const Duration(seconds: 3)");
    expect(NAFATH_POLL_MS).toBe(3000);
    expect(SHEET).toContain("next.expiresAt.add(const Duration(seconds: 90))");
    expect(NAFATH_GRACE_MS).toBe(90_000);
  });
});

describe("the id", () => {
  it("Elm's pattern, with the check digit on a national id (1…) and an iqama (2…)", () => {
    expect(MFA).toContain("RegExp(r'^[1234569]\\d{9}$')");
    expect(nafathIdLooksValid("1000000008")).toBe(true);
    expect(nafathIdLooksValid("1000000007")).toBe(false);
    expect(nafathIdLooksValid("2000000006")).toBe(true);
    expect(nafathIdLooksValid("2000000005")).toBe(false);
    // No check digit on the other leading digits; none at all on 0, 7, 8, and ten digits exactly.
    expect(nafathIdLooksValid("4000000001")).toBe(true);
    expect(nafathIdLooksValid("3000000000")).toBe(true);
    for (const bad of ["0000000000", "7000000000", "8000000000", "100000000", "10000000080", "١٠٠٠٠٠٠٠٠٨", ""]) expect(nafathIdLooksValid(bad), bad).toBe(false);
  });
});

describe("an attempt and where each poll lands", () => {
  it("fromJson: an unknown word reads as error; a missing field or date is none", () => {
    expect(attemptFrom({ id: "a1", random: "42", expiresAt: "2026-11-19T09:02:00Z", status: "waiting" }))
      .toEqual({ id: "a1", random: "42", expiresAt: Date.parse("2026-11-19T09:02:00Z"), status: "waiting" });
    expect(attemptFrom({ id: "a1", random: "42", expiresAt: "2026-11-19T09:02:00Z", status: "pondering" })?.status).toBe("error");
    expect(attemptFrom({ id: "", random: "42", expiresAt: "2026-11-19T09:02:00Z", status: "waiting" })).toBeNull();
    expect(attemptFrom({ id: "a1", random: "42", expiresAt: "soon", status: "waiting" })).toBeNull();
    expect(attemptFrom(null)).toBeNull();
  });

  it("verified is done; open stays on the number; a refusal ends on its own word", () => {
    expect(landing(at({ status: "verified" }), NOW)).toEqual({ phase: "done" });
    expect(landing(at(), NOW)).toEqual({ phase: "number", attempt: at() });
    expect(landing(at({ status: "rejected" }), NOW)).toEqual({ phase: "failed", failure: "rejected" });
    expect(landing(at({ status: "identity_taken" }), NOW)).toEqual({ phase: "failed", failure: "identity_taken" });
  });

  it("21980554: a WAITING attempt well past its time is expired; an approval (binding) never is", () => {
    const late = NOW + 120_000 + NAFATH_GRACE_MS + 1;
    expect(landing(at(), late)).toEqual({ phase: "failed", failure: "expired" });
    expect(landing(at(), NOW + 120_000 + NAFATH_GRACE_MS)).toMatchObject({ phase: "number" });
    expect(landing(at({ status: "binding" }), late)).toEqual({ phase: "number", attempt: at({ status: "binding" }) });
    expect(landing(at({ status: "binding" }), late + 3_600_000)).toMatchObject({ phase: "number" });
  });

  it("m:ss left, 0:00 past it; «حاول مرة أخرى» except for an identity that is another's or not this one's", () => {
    expect(timeLeft(NOW + 65_000, NOW)).toBe("1:05");
    expect(timeLeft(NOW + 59_999, NOW)).toBe("0:59");
    expect(timeLeft(NOW - 1, NOW)).toBe("0:00");
    expect(retryOffered("identity_taken")).toBe(false);
    expect(retryOffered("identity_mismatch")).toBe(false);
    for (const f of ["rejected", "expired", "error"]) expect(retryOffered(f), f).toBe(true);
  });
});

describe("the three calls", () => {
  const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" },
  }));
  const wire = { id: "a1", random: "42", expiresAt: "2026-11-19T09:02:00Z", status: "waiting" };

  it("start sends the id once; poll asks by the attempt's id; current answers none or the live one", async () => {
    const f = answer(200, wire);
    expect(await startAttempt("1000000008", f as unknown as typeof fetch)).toMatchObject({ ok: true, value: { id: "a1", random: "42" } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/v1/nafath/mfa/start");
    expect(JSON.parse(String(init.body))).toEqual({ nationalId: "1000000008" });
    const p = answer(200, { ...wire, status: "binding" });
    expect(await pollAttempt("a/1", p as unknown as typeof fetch)).toMatchObject({ ok: true, value: { status: "binding" } });
    expect((p.mock.calls[0] as unknown as [string])[0]).toContain("/api/v1/nafath/mfa/a%2F1");
    expect(await currentAttempt(answer(200, { attempt: null }) as unknown as typeof fetch)).toEqual({ ok: true, value: null });
    expect(await currentAttempt(answer(200, { attempt: wire }) as unknown as typeof fetch)).toMatchObject({ ok: true, value: { id: "a1" } });
  });

  it("a 503 that is not Elm's own is Nafath switched off; Elm's own stays; no connection is unavailable; a refusal by its code", async () => {
    expect(await currentAttempt(answer(503, { error: { code: "service_unavailable" } }) as unknown as typeof fetch)).toEqual({ ok: false, code: "not_configured" });
    expect(await startAttempt("1000000008", answer(503, { error: { code: "provider_unavailable" } }) as unknown as typeof fetch)).toEqual({ ok: false, code: "provider_unavailable" });
    expect(await startAttempt("1000000008", answer(409, { error: { code: "request_pending" } }) as unknown as typeof fetch)).toEqual({ ok: false, code: "request_pending" });
    const down = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    expect(await pollAttempt("a1", down as unknown as typeof fetch)).toEqual({ ok: false, code: "unavailable" });
    expect(await startAttempt("1000000008", answer(200, { nonsense: true }) as unknown as typeof fetch)).toEqual({ ok: false, code: "error" });
  });
});

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const name = (t: unknown) => (typeof t === "function" ? t.name : String(t));

async function form(as: string, props: Record<string, unknown> = {}) {
  vi.resetModules();
  vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", as);
  const { PropertyForm } = await import("@/components/properties/PropertyForm");
  return PropertyForm({ phone: "", owner: null, ...props } as never);
}
const nafath = (tree: unknown) => all(tree, (e) => typeof e.props["data-nafath"] === "string").map((e) => e.props["data-nafath"]);

describe("the form's last step asks for Nafath (ff096127)", () => {
  afterEach(() => { vi.unstubAllEnvs(); sets.calls = []; });

  it("on the new backend, a new ad, the gate asking, not verified: the card, and the sheet beside the form", async () => {
    const tree = await form("api", { nafathVerified: false, nafathGate: { requiredForPublishers: true } });
    expect(nafath(tree)).toEqual(["card"]);
    expect(all(tree, (e) => name(e.type) === "NafathSheet")).toHaveLength(1);
  });

  it("verified: the line «موثّق عبر نفاذ», no card", async () => {
    expect(nafath(await form("api", { nafathVerified: true, nafathGate: { requiredForPublishers: true } }))).toEqual(["verified"]);
  });

  it("an edit asks too while the gate asks (c4013f8db, 0498: `_nafathBlocks`), and only then; verified, it says nothing; a Firebase build neither", async () => {
    expect(FORM).toContain("(_nafathGate.requiredForPublishers || (!_isEditing && _nafathOffered));");
    expect(FORM).toContain("if (_isEditing && !_nafathBlocks) return const SizedBox.shrink();");
    const edit = { id: "p1", propertyType: "villa", offerType: "sale", city: "", district: "", specs: {}, images: [], advertiserRole: "owner",
      adLicenseNumber: "", adLicenseExpiry: "", title: "", description: "", price: 0, area: 0 };
    const edited = await form("api", { existing: edit, nafathVerified: false, nafathGate: { requiredForPublishers: true } });
    expect(nafath(edited)).toEqual(["card"]);
    expect(all(edited, (e) => name(e.type) === "NafathSheet")).toHaveLength(1);
    // The gate off: an edit is not asked, whatever Nafath in the app offers (a new ad's last step is).
    expect(nafath(await form("api", { existing: edit, nafathVerified: false, nafathGate: { requiredForPublishers: false } }))).toEqual([]);
    // Verified: no card, and no «موثّق عبر نفاذ» on an edit (the app's card draws nothing there).
    expect(nafath(await form("api", { existing: edit, nafathVerified: true, nafathGate: { requiredForPublishers: true } }))).toEqual([]);
    expect(nafath(await form("firebase", { nafathVerified: false, nafathGate: { requiredForPublishers: true } }))).toEqual([]);
  });

  it("shown again while Nafath asks: the account read again and the offer asked again; an edit's account read again alone (c4013f8db's readAgain); verified, nothing", async () => {
    const shownAgain = (tree: unknown) => all(tree, (e) => name(e.type) === "ShownAgain");
    const asking = shownAgain(await form("api", { nafathVerified: false, nafathGate: { requiredForPublishers: true } }));
    expect(asking).toHaveLength(1);
    sets.calls = [];
    (asking[0].props.read as () => void)();
    expect(sets.calls).toEqual(["refresh"]);
    const edit = { id: "p1", propertyType: "villa", offerType: "sale", city: "", district: "", specs: {}, images: [], advertiserRole: "owner",
      adLicenseNumber: "", adLicenseExpiry: "", title: "", description: "", price: 0, area: 0 };
    for (const props of [{ nafathVerified: true }, { existing: edit, nafathVerified: true }]) {
      const quiet = shownAgain(await form("api", { ...props, nafathGate: { requiredForPublishers: true } }));
      sets.calls = [];
      (quiet[0].props.read as () => void)();
      expect(sets.calls, JSON.stringify(Object.keys(props))).toEqual([]);
    }
    const edited = shownAgain(await form("api", { existing: edit, nafathVerified: false, nafathGate: { requiredForPublishers: true } }));
    sets.calls = [];
    (edited[0].props.read as () => void)();
    for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0));
    // The account read again; Nafath in the app not asked (it words a new ad's step alone).
    expect(sets.calls).toEqual(["refresh"]);
  });

  it("asked twice before the first answer: only the latest answer says whether Nafath is on", async () => {
    const [again] = all(await form("api", { nafathVerified: false, nafathGate: { requiredForPublishers: true } }), (e) => name(e.type) === "ShownAgain");
    sets.calls = [];
    (again.props.read as () => void)();
    (again.props.read as () => void)();
    for (let n = 0; n < 10; n++) await new Promise((r) => setTimeout(r, 0));
    // Two refreshes, and one answer of the two: the earlier one, landing after the later ask, is nobody's.
    expect(sets.calls.filter((c) => c === "refresh")).toHaveLength(2);
    expect(sets.calls.filter((c) => typeof c === "boolean")).toHaveLength(1);
  });

  it("the send opens the sheet first, says why when it closes unverified, and asks the cap again after it", () => {
    expect(SITE_FORM).toMatch(/if \(nafathBlocks && !\(await verifyNafath\(\)\)\) \{\s+setError\(NAFATH_SHEET_WORDS\.sendRefused\);\s+return;\s+\}/);
    // A new ad's cap alone, as the app's `!_isEditing && cubit.myPendingCount >= …` after the sheet.
    expect(FORM).toContain("if (!_isEditing && cubit.myPendingCount >= PropertiesCubit.maxPendingPerUser) {");
    expect(SITE_FORM).toMatch(/if \(nafathBlocks && !existing && pendingNow\.current >= MAX_PENDING_PROPERTIES\) \{\s+setError\(TOO_MANY_PENDING_PROPERTIES\);/);
    // Only `not_configured` says Nafath in the app is off.
    expect(SITE_FORM).toContain('setNafathOffered(r.ok || r.code !== "not_configured")');
  });
});
