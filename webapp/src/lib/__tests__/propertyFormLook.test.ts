// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The property form on a phone, as it is pressed (worker C14's look pass, 20 Nov 2026). Measured at 390 through the harness,
// step by step: the form's own chips (the group, the type, the offer, the advertiser's role) answered a finger at 38px, the
// two ticks («السعر قابل للتفاوض», the disputes) at 36, «تحقق الآن» at 40 and the FAL's «إعادة المحاولة» at 36. Each now
// holds a 44px floor below 640px, and the chips and the retry sink on a press, the move named in their transition (v4's
// `scale`). The steps' buttons kept their press but had traded `.btn`'s own transitions for `transition-transform`, so a
// hover snapped «السابق»'s colour and border and the primary's shadow: each now names what it moves and what it colours.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LAST_STEP, StepNav } from "@/components/properties/PropertySteps";
import { RegaCheckRow } from "@/components/properties/RegaCheckRow";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const FORM = read("components/properties/PropertyForm.tsx");
const split = (c: string | undefined) => (c ?? "").split(/\s+/).filter(Boolean);
const transitionOf = (cls: string[]) => cls.flatMap((c) => c.match(/^transition-\[([^\]]+)\]$/)?.[1].split(",") ?? (c.startsWith("transition") ? [c] : []));
const buttons = (html: string) => [...html.matchAll(/<button [^>]*class="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => ({ cls: split(m[1]), text: m[2].replace(/<[^>]+>/g, "").trim() }));

describe("the property form on a phone: its own controls answer a 44px finger", () => {
  it("every chip the form draws (the group, the type, the offer, the role): a 44px floor, and a press its transition names", () => {
    const chip = split(FORM.match(/const chip = \(active: boolean\) =>\s+`([^$`]*)\$\{/)?.[1]);
    expect(chip).toEqual(expect.arrayContaining(["rounded-full", "max-sm:min-h-11", "active:scale-[0.97]"]));
    expect(transitionOf(chip)).toEqual(expect.arrayContaining(["color", "background-color", "border-color", "scale"]));
    // Each of the four rows draws through it.
    expect(FORM.match(/className=\{chip\(/g)).toHaveLength(4);
  });

  it("the two ticks — the negotiable price and the disputes: their whole line is the target, 44px below 640px", () => {
    const ticks = [...FORM.matchAll(/<label className="([^"]*)">\s*<input\s+type="checkbox"/g)].map((m) => split(m[1]));
    expect(ticks).toHaveLength(2);
    for (const t of ticks) expect(t).toContain("max-sm:min-h-11");
  });

  it("«تحقق الآن»: 44px below 640px, and its settled ✓ disc a 44px circle there", () => {
    const at = (ok: boolean) => buttons(renderToStaticMarkup(createElement(RegaCheckRow, {
      name: "adLicence", ok, okText: "سليم", busy: false, answer: null, disabled: false, onCheck: () => {},
    })))[0].cls;
    expect(at(false)).toEqual(expect.arrayContaining(["h-10", "max-sm:h-11"]));
    expect(at(true)).toEqual(expect.arrayContaining(["h-10", "max-sm:h-11", "w-10", "max-sm:w-11"]));
  });

  it("the FAL's retry: 44px below 640px, and a press its transition names", () => {
    const retry = split(read("components/properties/FalCheckCard.tsx").match(/onClick=\{\(\) => \{ setReading\(true\); void read\(false\); \}\}\s+className="([^"]*)"/)?.[1]);
    expect(retry).toEqual(expect.arrayContaining(["max-sm:min-h-11", "active:scale-[0.97]"]));
    expect(transitionOf(retry)).toContain("scale");
  });

  it("the steps' buttons keep `.btn`'s hover transitions: «السابق» its colour and border, the primary its shadow", () => {
    const mid = buttons(renderToStaticMarkup(createElement(StepNav, { step: 1, busy: false, sendLabel: "إرسال", onBack: () => {}, onNext: () => {} })));
    const last = buttons(renderToStaticMarkup(createElement(StepNav, { step: LAST_STEP, busy: false, sendLabel: "إرسال", onBack: () => {}, onNext: () => {} })));
    const back = mid.find((b) => b.text === "السابق")!.cls;
    expect(transitionOf(back)).toEqual(["transform", "scale", "color", "border-color"]);
    const next = mid.find((b) => b.text.startsWith("التالي"))!.cls;
    const send = last.find((b) => b.text === "إرسال")!.cls;
    for (const primary of [next, send]) expect(transitionOf(primary)).toEqual(["transform", "scale", "box-shadow"]);
    // `.btn`'s own list is what a bare keyword would throw away.
    expect(read("app/globals.css")).toMatch(/\.btn \{[^}]*transition:\s+transform [^;]*box-shadow [^;]*color [^;]*border-color/);
  });
});
