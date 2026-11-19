// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «قريبًا»: while Nafath is not open (the app's kNafathComingSoon), the account's card says so — the word beside its title,
// the owner's line under it — and offers no button into a start the server cannot run (nafath_notice.dart's NafathBanner
// and NafathSoonPill, nafath_gate.dart's NafathCopy.of). The switch is off since the app opened Nafath (ff096127a), and
// changes with the app's; the cards are drawn here with it stood in at both values.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const flag = vi.hoisted(() => ({ soon: false }));
vi.mock("@/lib/nafath", async (original) => {
  const real = await original<typeof import("@/lib/nafath")>();
  return { ...real, get NAFATH_COMING_SOON() { return flag.soon; } };
});
vi.mock("@/components/nav/AppLink", () => ({
  AppLink: ({ href, className, children }: { href: string; className?: string; children?: ReactNode }) =>
    createElement("a", { href, className }, children),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("motion/react", async (original) => ({ ...(await original<object>()), useReducedMotion: () => false }));
vi.mock("@/components/me/nafath/NafathSheet", () => ({
  NafathSheet: ({ open }: { open: boolean }) => createElement("i", { "data-sheet-open": String(open) }),
}));

import { GATE_OFF, NAFATH_SOON_LINE, NAFATH_SOON_WORD, nafathCopy, type NafathGate } from "@/lib/nafath";
import { NafathBanner } from "@/components/me/NafathNotice";
import { NafathAccount } from "@/components/me/nafath/NafathAccount";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");
const GATE_ON: NafathGate = { requiredForPublishers: true };

describe("the app's words and its switch", () => {
  it("«قريبًا», the owner's line and the switch are nafath_gate.dart's; the soon words ride on the gate-off ones", async () => {
    const gate = dart("data/nafath/nafath_gate.dart");
    const real = await vi.importActual<typeof import("@/lib/nafath")>("@/lib/nafath");
    expect(gate).toContain(`const bool kNafathComingSoon = ${real.NAFATH_COMING_SOON};`);
    expect(gate).toContain(`const String kNafathSoonWord = '${NAFATH_SOON_WORD}';`);
    expect(gate).toContain(`const String kNafathSoonLine = '${NAFATH_SOON_LINE}';`);
    const soon = nafathCopy(GATE_OFF, true);
    expect(gate).toContain([
      "      : soon",
      "          ? const NafathCopy._(",
      `              title: '${soon.title}',`,
      "              body: kNafathSoonLine,",
      `              cta: '${soon.cta}',`,
      "              blocked: '',",
      "              soon: true,",
    ].join("\n"));
  });

  it("the card draws the pill while soon and the button only while not; the pill is the word", () => {
    const notice = dart("ui/widgets/nafath/nafath_notice.dart");
    expect(notice).toContain("if (copy.soon) const NafathSoonPill(),");
    expect(notice).toContain("if (!copy.soon) ...<Widget>[");
    expect(notice).toContain("child: Text(kNafathSoonWord,");
  });
});

describe("the rule", () => {
  it("soon replaces the gate-off words only: the owner's line, no refusal; a gate that is on keeps its own", () => {
    expect(nafathCopy(GATE_OFF, true)).toEqual({
      title: "وثّق هويتك عبر النفاذ الوطني", body: NAFATH_SOON_LINE, cta: "وثّق هويتك عبر النفاذ", blocked: "", soon: true,
    });
    expect(nafathCopy(GATE_ON, true)).toEqual({ ...nafathCopy(GATE_ON, false), soon: false });
    expect(nafathCopy(GATE_OFF, false).soon).toBe(false);
    expect(nafathCopy(GATE_OFF, false).body).not.toBe(NAFATH_SOON_LINE);
  });

  it("off today, as the app's: the default words are the open ones", async () => {
    const real = await vi.importActual<typeof import("@/lib/nafath")>("@/lib/nafath");
    expect(real.NAFATH_COMING_SOON).toBe(false);
    expect(real.nafathCopy(GATE_OFF)).toEqual(real.nafathCopy(GATE_OFF, false));
  });
});

const html = (node: ReactNode) => renderToStaticMarkup(createElement("div", null, node));
const pill = (markup: string) => [...markup.matchAll(/<span data-nafath-soon="[^"]*" class="([^"]*)">([^<]*)<\/span>/g)].map((m) => m[2]);

describe("the banner (/me, /me/profile, the property form on Firebase)", () => {
  const banner = (soon: boolean, gate: NafathGate, verified = false) => {
    flag.soon = soon;
    try { return html(createElement(NafathBanner, { verified, gate })); } finally { flag.soon = false; }
  };

  it("while soon: «قريبًا» beside the title, the owner's line, and no way into a start", () => {
    const soon = banner(true, GATE_OFF);
    expect(pill(soon)).toEqual([NAFATH_SOON_WORD]);
    expect(soon).toContain(NAFATH_SOON_LINE);
    // No link and no button: the call to action's words are the title's first words, so the absence is of the element.
    expect(soon).not.toMatch(/<a |<button|btn/);
  });

  it("open: no pill, the open words and «وثّق هويتك عبر النفاذ» to /me/nafath; a gate that is on is never «قريبًا»", () => {
    for (const [soon, gate] of [[false, GATE_OFF], [true, GATE_ON], [false, GATE_ON]] as const) {
      const open = banner(soon, gate);
      expect(pill(open), `${soon} ${gate.requiredForPublishers}`).toEqual([]);
      expect(open).toContain(nafathCopy(gate, false).body);
      expect(open).toMatch(/<a href="\/me\/nafath" class="btn btn-primary shrink-0">وثّق هويتك عبر النفاذ<\/a>/);
    }
  });

  it("nothing once the account is verified", () => {
    expect(banner(true, GATE_OFF, true)).toBe("<div></div>");
    expect(banner(false, GATE_OFF, true)).toBe("<div></div>");
  });
});

describe("the account's card on /me/nafath (NafathAccount)", () => {
  const account = (soon: boolean) => {
    flag.soon = soon;
    try { return html(createElement(NafathAccount, { verified: false, gate: GATE_OFF })); } finally { flag.soon = false; }
  };

  it("while soon: the pill and the owner's line, no button, and the sheet not raised on arrival", () => {
    const soon = account(true);
    expect(pill(soon)).toEqual([NAFATH_SOON_WORD]);
    expect(soon).toContain(NAFATH_SOON_LINE);
    expect(soon).not.toContain("<button");
    expect(soon).toContain('data-sheet-open="false"');
  });

  it("open: the button, and the sheet up on arrival, as before", () => {
    const open = account(false);
    expect(pill(open)).toEqual([]);
    expect(open).toMatch(/<button type="button" class="btn btn-primary[^"]*">وثّق هويتك عبر النفاذ<\/button>/);
    expect(open).toContain('data-sheet-open="true"');
  });
});
