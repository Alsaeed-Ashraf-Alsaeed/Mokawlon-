// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// V14's audit at 390: the board's tabs (31px) and trade chips (34px), and the project forms' trade chips (36px) each
// answer a 44px finger through one band (TAP_BAND), their look unchanged; and where they wrap, the rows stand far enough
// apart that one row's band never covers the next row's chips.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TAP_BAND } from "@/components/tapBand";

const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
/** px of a spacing token's number (Tailwind's 0.25rem step). */
const px = (token: string) => Number(token.slice(token.lastIndexOf("-") + 1)) * 4;

describe("the band", () => {
  it("is as wide as its control and 44px tall, centred on it, and makes the control its positioning context", () => {
    const k = TAP_BAND.split(/\s+/);
    expect(k).toEqual(expect.arrayContaining(["relative", "before:absolute", "before:inset-x-0", "before:content-['']"]));
    const y = k.find((t) => t.startsWith("before:inset-y-"))!;
    const half = Number(/calc\(50%-([\d.]+)rem\)/.exec(y)?.[1]) * 16;
    expect(2 * half).toBe(44);
  });
});

describe("each audited control carries it", () => {
  it("the board's Chip, which draws its tabs and its trade chips", () => {
    const board = site("app/requests/(board)/page.tsx");
    const chip = board.slice(board.indexOf("function Chip("));
    expect(chip).toContain("className={`${TAP_BAND} rounded-full px-3.5 py-1.5 text-[13px] font-semibold");
    // The trade chips wrap: on a phone the rows stand at least 44 - 34 = 10px apart, so the bands never overlap.
    const strip = /<nav\s+className="([^"]*)"\s+aria-label="تصفية سريعة حسب التخصص"/.exec(board)?.[1].split(/\s+/) ?? [];
    const gapY = strip.find((t) => t.startsWith("max-sm:gap-y-"));
    expect(gapY).toBeDefined();
    expect(px(gapY!)).toBeGreaterThanOrEqual(44 - 34);
  });

  it("the trade chips of «اطلب عروض أسعار» (both lists) and of the project form, whose rows stand 44 - 36 = 8px apart", () => {
    const CHIP = "className={`${TAP_BAND} rounded-full px-4 py-2 text-sm font-medium transition-colors duration-fast ${";
    for (const [file, n] of [["components/QuoteRequestForm.tsx", 2], ["components/me/RequestForm.tsx", 1]] as const) {
      const src = site(file);
      expect(src.split(CHIP).length - 1, file).toBe(n);
      // No chip of that shape left without it.
      expect(src.split("className={`rounded-full px-4 py-2 text-sm font-medium").length - 1, file).toBe(0);
      expect(src).toContain('<ul className="flex flex-wrap gap-2">');
      expect(px("gap-2")).toBeGreaterThanOrEqual(44 - 36);
    }
  });
});
