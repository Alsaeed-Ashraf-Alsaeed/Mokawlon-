// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The forms' small controls on a phone (C14's look pass of the property form, 390): a catalogue yes/no row (20px), the
// «حذف صورة n» dot on each photo (24x24) and the picker's add label (38px) each answer a 44px finger. The rows and the
// label from 640px down only; the dot keeps its 24px look everywhere, its hit area wider than the dot but never reaching
// the photo beside or above it, which it would cover and delete in that photo's place.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ImagePicker } from "@/components/ImagePicker";
import { SpecInput } from "@/components/catalogue/SpecInput";
import type { SpecField } from "@/lib/generated/propertySchema";

/** A class attribute as written in the source: the server escapes its quotes (`content-[&#x27;&#x27;]`). */
const tokens = (cls: string) => cls.replace(/&#x27;/g, "'").split(/\s+/).filter(Boolean);
/** px of a spacing token's number (Tailwind's 0.25rem step: `2.5` = 10px), from the last `-` on. */
const px = (token: string) => Number(token.slice(token.lastIndexOf("-") + 1)) * 4;

describe("a catalogue yes/no row (SpecInput, kind boolean)", () => {
  const field: SpecField = { key: "elevator", label: "مصعد", kind: "boolean" };
  const html = (hint?: string) =>
    renderToStaticMarkup(createElement(SpecInput, { field, value: undefined, disabled: false, onChange: () => {}, allowOther: false, hint }));

  it("answers a 44px finger below sm, its words and box in the middle of the row, with or without its line", () => {
    for (const drawn of [html(), html("داخل المبنى")]) {
      const row = drawn.match(/^<label class="([^"]*)"/)?.[1];
      expect(row, drawn.slice(0, 120)).toBeDefined();
      expect(tokens(row!)).toEqual(expect.arrayContaining(["flex", "items-center", "max-sm:min-h-11"]));
      expect(tokens(row!).filter((k) => /^(?:[a-z-]+:)*min-h-/.test(k))).toEqual(["max-sm:min-h-11"]);
    }
  });
});

describe("the photo picker (ImagePicker)", () => {
  const html = renderToStaticMarkup(
    createElement(ImagePicker, { value: ["https://x/a.jpg", "https://x/b.jpg"], onChange: () => {}, max: 6, label: "إضافة صور العقار", upload: async () => ({ url: "" }) }),
  );

  it("each «حذف صورة n» dot keeps its 24px look and answers a 44px finger, never over the photo beside or above it", () => {
    const dots = [...html.matchAll(/<button type="button" aria-label="حذف صورة \d+" class="([^"]*)"/g)].map((m) => tokens(m[1]));
    expect(dots).toHaveLength(2);
    const list = html.match(/<ul class="([^"]*)">(?=<li)/)?.[1];
    const gap = px(tokens(list ?? "").find((k) => /^gap-\d/.test(k)) ?? "gap-0");
    // CONTROL: the tiles' gap the dot's reach is measured against.
    expect(gap).toBe(8);
    for (const dot of dots) {
      expect(dot).toEqual(expect.arrayContaining(["absolute", "size-6", "before:absolute", "before:content-['']"]));
      const at = (side: string) => px(dot.find((k) => k.startsWith(`-${side}-`)) ?? `-${side}-0`);
      const reach = (side: string) => px(dot.find((k) => k.startsWith(`before:-${side}-`)) ?? `before:-${side}-0`);
      // 24px and the hit area past each edge: 44 or more each way.
      expect(24 + reach("left") + reach("right")).toBeGreaterThanOrEqual(44);
      expect(24 + reach("top") + reach("bottom")).toBeGreaterThanOrEqual(44);
      // The dot sits 6px out of its photo's top-left corner: out there, the hit area ends inside the gap.
      expect(at("top") + reach("top")).toBeLessThanOrEqual(gap);
      expect(at("left") + reach("left")).toBeLessThanOrEqual(gap);
      // No inset on every side at once (`before:-inset-*`): it would reach the photos beside and above.
      expect(dot.filter((k) => k.startsWith("before:-inset"))).toEqual([]);
      // The dot's look: still the 24px circle, its press still named in its transition.
      expect(dot).toContain("transition-[opacity,transform,scale]");
    }
  });

  it("the add label answers a 44px finger below sm, its words in the middle, its press named in its transition", () => {
    const add = html.match(/<label class="([^"]*)"/)?.[1];
    expect(add).toBeDefined();
    expect(tokens(add!)).toEqual(expect.arrayContaining(["inline-flex", "items-center", "max-sm:min-h-11"]));
    expect(tokens(add!).filter((k) => /^(?:[a-z-]+:)*min-h-/.test(k))).toEqual(["max-sm:min-h-11"]);
    expect(tokens(add!).find((k) => k.startsWith("transition-["))).toMatch(/\bscale\b/);
    expect(html).toContain("إضافة صور العقار");
  });
});
