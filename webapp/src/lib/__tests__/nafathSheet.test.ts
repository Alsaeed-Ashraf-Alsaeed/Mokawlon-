// منصة مقاولون — the Nafath sheet in the site's own modal (V's ui/Sheet and ui/Dialog), as the app's NafathVerifySheet is
// its own showModalBottomSheet (nafath_verify_sheet.dart): a bottom sheet on a phone and a dialog on a wide screen, titled
// by the phase it is on, closed by every way out except while the id is on its way, «إرسال الطلب إلى نفاذ» the site's
// MorphButton that says «جارٍ الإرسال…» while it is out; each opening afresh, on the introduction when the home asks for
// it, on a live number handed in, else on the id. NafathSheet runs as a function, its state held by stand-ins for React's
// hooks, so a press is the handler the browser calls; the modal is read off the tree by its props, as React would draw it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, dirty: false, effects: [] as (() => void | (() => void))[] }));
const media = vi.hoisted(() => ({ wide: true }));
const mfa = vi.hoisted(() => ({
  start: (async () => ({ ok: false, code: "error" })) as (id: string) => Promise<unknown>,
  poll: (async () => ({ ok: false, code: "error" })) as (id: string) => Promise<unknown>,
  sent: [] as string[],
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.slots)) hooks.slots[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.slots[k], (v: unknown) => {
      const next = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.slots[k]) : v;
      if (next !== hooks.slots[k]) { hooks.slots[k] = next; hooks.dirty = true; }
    }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.slots)) hooks.slots[k] = { current: initial };
    return hooks.slots[k];
  },
  useId: () => "nafath",
  useEffect: (fn: () => void | (() => void)) => { hooks.effects.push(fn); },
}));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
vi.mock("@/components/ui/useMedia", async (original) => ({ ...(await original<object>()), useMediaQuery: () => media.wide }));
vi.mock("@/lib/nafathMfa", async (original) => ({
  ...(await original<object>()),
  startAttempt: (id: string) => { mfa.sent.push(id); return mfa.start(id); },
  pollAttempt: (id: string) => mfa.poll(id),
}));

import { NafathSheet, type NafathSheetProps } from "@/components/me/nafath/NafathSheet";
import { Dialog } from "@/components/ui/Dialog";
import { MorphButton } from "@/components/ui/MorphButton";
import { Sheet } from "@/components/ui/Sheet";
import { NAFATH_FIRST_LINE, nafathCopy } from "@/lib/nafath";
import { NAFATH_SHEET_WORDS as W, nafathMfaMessage, openingPhase, type NafathAttempt } from "@/lib/nafathMfa";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SHEET = execFileSync("git", ["show", "21980554:mobile-app/lib/ui/widgets/nafath/nafath_verify_sheet.dart"], { cwd: ROOT, encoding: "utf8" });

type El = { type: unknown; key?: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };

const closes: boolean[] = [];
let verifiedCalls = 0;
let props: NafathSheetProps;
let round: unknown;
/** One render, as React makes it: drawn again at once after a state set during it; a new round is a new component. */
function draw(): El {
  for (let n = 0; n < 5; n++) {
    hooks.i = 0;
    hooks.dirty = false;
    const outer = NafathSheet(props) as unknown as El;
    if (hooks.dirty) continue;
    if (outer.key !== round) {
      hooks.slots.length = 2;
      round = outer.key;
    }
    hooks.effects = [];
    return (outer.type as (p: unknown) => El)(outer.props);
  }
  throw new Error("the render never settles");
}
const titleOf = (m: El) => m.props.title as El;
const buttons = (m: El) => all(m.props.children, (el) => el.type === "button" || el.type === MorphButton);
const press = (m: El, word: string) => {
  const b = buttons(m).find((el) => text(el) === word);
  expect(b, `«${word}» is drawn`).toBeDefined();
  (b!.props.onClick as () => void)();
};
const typeId = (m: El, value: string) => {
  const input = all(m.props.children, (el) => el.type === "input")[0];
  (input.props.onChange as (e: unknown) => void)({ target: { value } });
};
const submit = (m: El) => {
  const form = all(m.props.children, (el) => el.type === "form")[0];
  (form.props.onSubmit as (e: unknown) => void)({ preventDefault() {} });
};
const NOW = Date.now();
const at = (over: Partial<NafathAttempt> = {}): NafathAttempt => ({ id: "a1", random: "42", expiresAt: NOW + 120_000, status: "waiting", ...over });

beforeEach(() => {
  hooks.slots = [];
  hooks.effects = [];
  media.wide = true;
  mfa.sent = [];
  mfa.start = async () => ({ ok: false, code: "error" });
  mfa.poll = async () => ({ ok: false, code: "error" });
  closes.length = 0;
  verifiedCalls = 0;
  round = undefined;
  props = { open: true, onClose: (v) => void closes.push(v), onVerified: () => void verifiedCalls++ };
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("the site's own modal, as the app's is its own bottom sheet", () => {
  it("a dialog on a wide screen; on a phone a bottom sheet, the small one; the same way out for both", () => {
    const d = draw();
    expect(d.type).toBe(Dialog);
    expect(d.props.open).toBe(true);
    media.wide = false;
    const s = draw();
    expect([s.type, s.props.placement, s.props.size, s.props.open]).toEqual([Sheet, "bottom", "sm", true]);
    (s.props.onClose as () => void)();
    expect(closes).toEqual([false]);
  });

  it("titled by its phase, rising in with it: «التوثيق عبر النفاذ الوطني» on the national id, which takes the focus", () => {
    const m = draw();
    const t = titleOf(m);
    expect([t.key, t.props.className, text(t)]).toEqual(["id", "rise-in block", W.idTitle]);
    const input = all(m.props.children, (el) => el.type === "input")[0];
    expect(input.props["data-autofocus"]).toBe("");
    expect(text(m.props.children)).toContain(W.idBody);
  });
});

describe("from a door that publishes or contacts (requireNafath), why it opened", () => {
  it("said on the national id's step above its own line, as the app's `why` (nafathWhy); never on the introduction, never unasked", () => {
    const NOW_SHEET = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/nafath/nafath_verify_sheet.dart"), "utf8");
    const idStep = NOW_SHEET.slice(NOW_SHEET.indexOf("List<Widget> _idStep()"));
    expect(idStep.indexOf("Text(widget.why!, key: const ValueKey<String>('nafathWhy')")).toBeGreaterThan(-1);
    expect(idStep.indexOf("nafathWhy")).toBeLessThan(idStep.indexOf(`'${W.idBody}'`));
    const why = (m: El) => all(m.props.children, (el) => el.props["data-nafath"] === "why").map(text);
    expect(why(draw())).toEqual([]);
    hooks.slots = [];
    round = undefined;
    props = { ...props, why: NAFATH_FIRST_LINE };
    const m = draw();
    expect(why(m)).toEqual([NAFATH_FIRST_LINE]);
    const said = text(m.props.children);
    expect(said.indexOf(NAFATH_FIRST_LINE)).toBeLessThan(said.indexOf(W.idBody));
    hooks.slots = [];
    round = undefined;
    props = { ...props, intro: true };
    expect(text(draw().props.children)).not.toContain(NAFATH_FIRST_LINE);
  });

  it("its done line is the app's since every publish and contact asks: «ويمكنك الآن النشر والتواصل على المنصة»", () => {
    const NOW_SHEET = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/nafath/nafath_verify_sheet.dart"), "utf8");
    expect(NOW_SHEET).toContain(`Text('${W.doneBody}',`);
    expect(W.doneBody).toContain("النشر والتواصل على المنصة");
  });
});

describe("«إرسال الطلب إلى نفاذ»", () => {
  it("the site's MorphButton, a submit that says «جارٍ الإرسال…» while the id is out, and no ✓ of its own", async () => {
    let answer!: (v: unknown) => void;
    mfa.start = () => new Promise((r) => { answer = r; });
    let m = draw();
    const idle = buttons(m).find((el) => el.type === MorphButton)!;
    expect([idle.props.type, idle.props.state, idle.props.busyLabel, idle.props.showBusyLabel, idle.props.doneLabel, text(idle)])
      .toEqual(["submit", "idle", W.sending, true, W.send, W.send]);
    typeId(m, "1000000008");
    submit(draw());
    m = draw();
    expect(mfa.sent).toEqual(["1000000008"]);
    expect(buttons(m).find((el) => el.type === MorphButton)!.props.state).toBe("busy");
    // On its way: the ×, the scrim, Escape and a drag down (all the modal's onClose) close nothing; «إلغاء» is off.
    (m.props.onClose as () => void)();
    expect(closes).toEqual([]);
    expect(buttons(m).find((el) => text(el) === W.cancel)!.props.disabled).toBe(true);
    answer({ ok: true, value: at() });
    await settle();
    m = draw();
    expect(text(titleOf(m))).toBe(W.numberTitle);
    expect(text(m.props.children)).toContain("42");
    expect(buttons(m).find((el) => text(el) === W.openApp)!.props["data-autofocus"]).toBe("");
    (m.props.onClose as () => void)();
    expect(closes).toEqual([false]);
  });

  it("a mistyped id is said under the box and sends nothing", () => {
    typeId(draw(), "1000000007");
    submit(draw());
    expect(mfa.sent).toEqual([]);
    expect(text(draw().props.children)).toContain(nafathMfaMessage("invalid_national_id"));
  });

  it("verified at once: «تم توثيق هويتك عبر نفاذ», the account read again once, «تم» and the × close as verified", async () => {
    mfa.start = async () => ({ ok: true, value: at({ status: "verified" }) });
    typeId(draw(), "1000000008");
    submit(draw());
    await settle();
    const m = draw();
    expect(text(titleOf(m))).toBe(W.doneTitle);
    expect(verifiedCalls).toBe(1);
    (m.props.onClose as () => void)();
    press(m, W.finish);
    expect(closes).toEqual([true, true]);
  });

  it("an identity held by another account: the word alone, its title read out only, no «حاول مرة أخرى», «إغلاق» first", async () => {
    mfa.start = async () => ({ ok: true, value: at({ status: "identity_taken" }) });
    typeId(draw(), "1000000008");
    submit(draw());
    await settle();
    const m = draw();
    const t = titleOf(m);
    expect([t.props.className, text(t)]).toEqual(["sr-only", W.idTitle]);
    expect(text(m.props.children)).toContain(nafathMfaMessage("identity_taken"));
    expect(buttons(m).map(text)).toEqual([W.close]);
    expect(buttons(m)[0].props["data-autofocus"]).toBe("");
  });

  it("a refusal worth another try: «حاول مرة أخرى» takes the focus and goes back to the id", async () => {
    mfa.start = async () => ({ ok: true, value: at({ status: "rejected" }) });
    typeId(draw(), "1000000008");
    submit(draw());
    await settle();
    let m = draw();
    expect(buttons(m).map(text)).toEqual([W.retry, W.close]);
    expect(buttons(m)[0].props["data-autofocus"]).toBe("");
    press(m, W.retry);
    m = draw();
    expect(text(titleOf(m))).toBe(W.idTitle);
  });
});

describe("the introduction, the home's alone (ff096127, db4a9f2f)", () => {
  it("the app's words: nafathCopy(gate)'s title and lines, «توثيق الآن» then «لاحقًا»", () => {
    expect(SHEET).toContain("final NafathCopy copy = NafathCopy.of(widget.gate, soon: false);");
    expect(SHEET).toContain(`_primary('nafathCta', '${W.introCta}', () => setState(() => _phase = _Phase.id)),`);
    expect(SHEET).toContain(`_secondary('nafathLater', '${W.later}', _close),`);
    for (const gate of [{ requiredForPublishers: true }, { requiredForPublishers: false }]) {
      hooks.slots = [];
      round = undefined;
      props = { ...props, intro: true, gate };
      const m = draw();
      expect([titleOf(m).key, text(titleOf(m))]).toEqual(["intro", nafathCopy(gate).title]);
      expect(text(m.props.children)).toContain(nafathCopy(gate).body);
      expect(buttons(m).map(text)).toEqual([W.introCta, W.later]);
      expect(buttons(m)[0].props["data-autofocus"]).toBe("");
    }
  });

  it("«توثيق الآن» goes on to the national id; «لاحقًا» closes, unverified", () => {
    props = { ...props, intro: true };
    press(draw(), W.introCta);
    expect(text(titleOf(draw()))).toBe(W.idTitle);
    hooks.slots = [];
    round = undefined;
    press(draw(), W.later);
    expect(closes).toEqual([false]);
  });

  it("a live number handed in opens on it, introduction or not; one no longer open is no number", () => {
    expect(openingPhase(true, at())).toBe("number");
    expect(openingPhase(false, at({ status: "binding" }))).toBe("number");
    expect(openingPhase(true, at({ status: "expired" }))).toBe("intro");
    expect(openingPhase(false, at({ status: "verified" }))).toBe("id");
    expect(openingPhase(true, null)).toBe("intro");
    expect(openingPhase(false, undefined)).toBe("id");
    props = { ...props, intro: true, resume: at({ random: "17" }) };
    const m = draw();
    expect(text(titleOf(m))).toBe(W.numberTitle);
    expect(text(m.props.children)).toContain("17");
  });
});

describe("each opening starts afresh, as the app builds a new sheet each time", () => {
  it("closed and opened again: a new round, the id empty, the word gone, on the phase it opens on", () => {
    typeId(draw(), "1000000007");
    submit(draw());
    expect(text(draw().props.children)).toContain(nafathMfaMessage("invalid_national_id"));
    const first = round;
    props = { ...props, open: false };
    const shut = draw();
    expect(shut.props.open).toBe(false);
    // Closing keeps what it showed while it leaves.
    expect(round).toBe(first);
    expect(text(shut.props.children)).toContain(nafathMfaMessage("invalid_national_id"));
    props = { ...props, open: true };
    const again = draw();
    expect(round).not.toBe(first);
    expect(text(again.props.children)).not.toContain(nafathMfaMessage("invalid_national_id"));
    expect(all(again.props.children, (el) => el.type === "input")[0].props.value).toBe("");
  });
});

describe("the number's poll", () => {
  const stubBrowser = () => {
    const intervals: (() => void)[] = [];
    vi.stubGlobal("window", { setInterval: (f: () => void) => intervals.push(f), clearInterval: () => {}, setTimeout: () => 0 });
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} });
    return intervals;
  };
  const runEffects = () => { for (const fn of hooks.effects) fn(); };

  it("verified while it is shown: done, the account read again", async () => {
    const intervals = stubBrowser();
    mfa.poll = async () => ({ ok: true, value: at({ status: "verified" }) });
    props = { ...props, resume: at() };
    draw();
    runEffects();
    intervals[0]();
    await settle();
    expect(text(titleOf(draw()))).toBe(W.doneTitle);
    expect(verifiedCalls).toBe(1);
  });

  it("an answer that lands after the sheet closed is heard by nobody, as the app's closed sheet hears none", async () => {
    const intervals = stubBrowser();
    let answer!: (v: unknown) => void;
    mfa.poll = () => new Promise((r) => { answer = r; });
    props = { ...props, resume: at() };
    draw();
    runEffects();
    intervals[0]();
    props = { ...props, open: false };
    draw();
    runEffects();
    answer({ ok: true, value: at({ status: "verified" }) });
    await settle();
    expect(verifiedCalls).toBe(0);
    expect(text(titleOf(draw()))).toBe(W.numberTitle);
  });
});
