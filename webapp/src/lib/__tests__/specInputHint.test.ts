// منصة مقاولون — a catalogue question's line under its label: the app's aedc0800 (SpecField.hint), which
// spec_field_input.dart's `_heading()` draws in every shape of SpecFieldInput — the label, then the line, then the
// control. SpecInput takes the line as `hint`; the property form hands its own (C's table), the project and goods
// catalogues have none yet.
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SEARCHABLE_CHOICES, SPEC_CHOICE_COPY, SpecInput, specHintShown, type SpecValue } from "@/components/catalogue/SpecInput";
import type { SpecField } from "@/lib/generated/propertySchema";

const ROOT = join(__dirname, "..", "..", "..", "..");
const INPUT = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/spec_field_input.dart"), "utf8");

const HINT = "غرف النوم فقط — لا تحسب الصالات والمجالس ودورات المياه والمطبخ";
const field = (over: Partial<SpecField>): SpecField => ({ key: "q", label: "السؤال", kind: "text", ...over });
const draw = (f: SpecField, hint?: string, value?: SpecValue) =>
  renderToStaticMarkup(createElement(SpecInput, { field: f, value, disabled: false, onChange: () => {}, allowOther: true, hint }));

/** The line's own element, and what it says; a render with none fails here. */
const LINE = /<span id="([^"]+)" data-hint="" class="([^"]+)">([^<]*)<\/span>/;
function lineOf(html: string): { line: string; id: string; cls: string; words: string } {
  const m = LINE.exec(html);
  if (!m) throw new Error("no line drawn");
  return { line: m[0], id: m[1] ?? "", cls: m[2] ?? "", words: m[3] ?? "" };
}

describe("the app draws the line under the label, in every shape (spec_field_input.dart, aedc0800)", () => {
  it("`_heading()`: the label, 2 under it the line in the form's faint small type; none for a blank line", () => {
    expect(INPUT).toContain("if (hint == null || hint.trim().isEmpty) return _label();");
    expect(INPUT).toMatch(/_label\(\),\n\s*SizedBox\(height: 2\.h\),\n\s*Text\(\n\s*hint,/);
    expect(INPUT).toContain("style: TextStyle(fontSize: 11.r, height: 1.5, color: AppTheme.textFaint),");
    // Each shape starts with the heading: the switch row's start edge, then the chips' and the box's column.
    expect(INPUT).toContain("Expanded(child: _heading()),");
    expect(INPUT).toMatch(/_heading\(\),\n\s*SizedBox\(height: 8\.h\),\n\s*if \(searchable\)/);
    expect(INPUT).toMatch(/_heading\(\),\n\s*SizedBox\(height: 8\.h\),\n\s*TextField\(/);
  });
});

describe("SpecInput draws the same, as the site draws a form's hints", () => {
  it("a number or text question: the label, the line, then the box the line describes", () => {
    for (const kind of ["integer", "decimal", "text"] as const) {
      const html = draw(field({ kind, label: "عدد الغرف" }), HINT);
      const { line, id, cls, words } = lineOf(html);
      expect(words, kind).toBe(HINT);
      expect(cls).toBe("mb-2 mt-0.5 block text-xs leading-relaxed text-ink-faint");
      expect(html.indexOf("عدد الغرف")).toBeLessThan(html.indexOf(line));
      expect(html.indexOf(line)).toBeLessThan(html.indexOf("<input"));
      expect(html).toContain(`aria-describedby="${id}"`);
      // The gap to the box moved from the label to the line.
      expect(html).toContain('<span class="block text-sm font-bold text-ink-muted">عدد الغرف</span>');
    }
  });

  it("a choice question: the label, the line, then the search (fifteen or more), then the chips the line describes", () => {
    const options = Array.from({ length: SEARCHABLE_CHOICES }, (_, i) => `خيار ${i}`);
    for (const kind of ["choice", "multiChoice"] as const) {
      const html = draw(field({ kind, label: "نوع النظام", options }), HINT);
      const { line, id, words } = lineOf(html);
      expect(words, kind).toBe(HINT);
      expect(html.indexOf("نوع النظام")).toBeLessThan(html.indexOf(line));
      expect(html.indexOf(line)).toBeLessThan(html.indexOf(`placeholder="${SPEC_CHOICE_COPY.search}"`));
      expect(html.indexOf(`placeholder="${SPEC_CHOICE_COPY.search}"`)).toBeLessThan(html.indexOf('role="group"'));
      expect(html).toMatch(new RegExp(`role="group" aria-label="نوع النظام" aria-describedby="${id}"`));
    }
  });

  it("a yes-or-no question: the line under the label at the row's start, the box named by the label and described by the line", () => {
    const html = draw(field({ kind: "boolean", label: "مفروشة" }), HINT);
    const { line, id } = lineOf(html);
    const labelled = /<span id="([^"]+)" class="block font-semibold text-ink-muted">مفروشة<\/span>/.exec(html);
    expect(labelled).not.toBeNull();
    expect(html.indexOf(labelled![0])).toBeLessThan(html.indexOf(line));
    expect(html.indexOf(line)).toBeLessThan(html.indexOf('type="checkbox"'));
    expect(html).toContain(`aria-labelledby="${labelled![1]}" aria-describedby="${id}"`);
    // The row answers a 44px finger below sm (formTargets.test.ts), the line's column at its start.
    expect(html).toMatch(/^<label class="flex items-center justify-between gap-3 text-sm max-sm:min-h-11"><span class="min-w-0">/);
  });

  it("no line, or a blank one: nothing drawn and nothing described — each shape as it was", () => {
    for (const kind of ["integer", "text", "choice", "multiChoice", "boolean"] as const) {
      const f = field({ kind, options: ["أ", "ب"] });
      for (const hint of [undefined, "", "   "]) {
        const html = draw(f, hint);
        expect(html, `${kind} ${JSON.stringify(hint)}`).not.toContain("data-hint");
        expect(html).not.toContain("aria-describedby");
        expect(html).not.toContain("aria-labelledby");
        expect(html).toBe(draw(f));
      }
    }
    expect(draw(field({ kind: "integer", label: "عدد الغرف" }))).toContain(
      '<span class="mb-2 block text-sm font-bold text-ink-muted">عدد الغرف</span>',
    );
    expect(draw(field({ kind: "boolean", label: "مفروشة" }))).toContain('<span class="font-semibold text-ink-muted">مفروشة</span>');
    expect([specHintShown(undefined), specHintShown(null), specHintShown(" \n "), specHintShown(HINT)]).toEqual([null, null, null, HINT]);
  });
});
