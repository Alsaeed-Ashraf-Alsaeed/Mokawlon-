// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fieldsFor, OFFER_TYPES, PROPERTY_TYPES } from "@/lib/generated/propertySchema";
import {
  extraLicenceHint, FORM_HINTS, OFFER_HINTS, offerLine, priceHint, SPEC_HINTS, SPEC_HINTS_BY_TYPE, specHint,
  TYPE_DESCRIPTIONS, typeDescription,
} from "@/lib/models/propertyHints";
import { REGA_WORDS } from "@/lib/rega";
import { TYPE_AREA } from "@/lib/models/propertyAsked";
import { ChosenLine, FieldHeading, SpecQuestion } from "@/components/properties/FieldHints";

// The property form's hints (the app's aedc0800), held word for word to the Dart they port: every question's
// `SpecField.hint` for every type under every offer, every type's `description`, every offer's `hint` / `priceHint` /
// `extraLicenceHint`, and the form's own `_label(text, hint)` lines. The mirror carries none of them
// (backend/tools/generate_property_schema.mjs emits no hint), so the Dart is read here, by a parser that refuses a
// shape it does not know rather than guessing.
const ROOT = join(__dirname, "..", "..", "..", "..");
const SCHEMA = readFileSync(join(ROOT, "mobile-app/lib/data/properties/property_schema.dart"), "utf8");
const FORM = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");

/** The text between the bracket at `at` and its partner, quotes respected. */
function inside(src: string, at: number, open = "(", close = ")"): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') quote = c;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return src.slice(at + 1, i);
  }
  throw new Error(`unbalanced ${open} at ${at}`);
}
/** Top-level comma-separated parts. */
function parts(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let cur = "";
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    cur += c;
    if (quote) {
      if (c === "\\") cur += body[++i];
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') quote = c;
    else if ("([{<".includes(c)) depth++;
    else if (")]}>".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      out.push(cur.slice(0, -1).trim());
      cur = "";
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}
/** A Dart string expression: adjacent literals joined; an interpolation is a shape this parser refuses. */
function dartString(expr: string): string {
  if (expr.includes("$")) throw new Error(`an interpolated string: ${expr.slice(0, 60)}`);
  const lits = [...expr.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]);
  if (!lits.length) throw new Error(`not a string: ${expr.slice(0, 60)}`);
  return lits.join("");
}
function named(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of parts(body)) {
    const m = p.match(/^(\w+):\s*([\s\S]*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

interface DartField { key: string; label: string; hint: string | null }
const dartField = (body: string): DartField => {
  const a = named(body);
  return { key: dartString(a.key), label: dartString(a.label), hint: a.hint === undefined ? null : dartString(a.hint) };
};
const NAMED: Record<string, DartField> = {};
for (const m of SCHEMA.matchAll(/const SpecField (_\w+) = SpecField\(/g)) {
  NAMED[m[1]] = dartField(inside(SCHEMA, m.index! + m[0].length - 1));
}
const LISTS: Record<string, DartField[]> = {};
function fieldList(body: string): DartField[] {
  return parts(body).flatMap((e): DartField[] => {
    if (e.startsWith("...")) {
      const list = LISTS[e.slice(3)];
      if (!list) throw new Error(`a list spread before it is declared: ${e}`);
      return list;
    }
    if (e.startsWith("SpecField(")) return [dartField(inside(e, e.indexOf("(")))];
    const f = NAMED[e];
    if (!f) throw new Error(`a question this parser cannot resolve: ${e.slice(0, 60)}`);
    return [f];
  });
}
for (const m of SCHEMA.matchAll(/const List<SpecField> (\w+) = <SpecField>\[/g)) {
  LISTS[m[1]] = fieldList(inside(SCHEMA, m.index! + m[0].length - 1, "[", "]"));
}
const MAP = SCHEMA.indexOf("const Map<String, PropertyTypeSpec> kPropertyTypes");
const MAP_BODY = inside(SCHEMA, SCHEMA.indexOf("{", MAP), "{", "}");
const DART_TYPES = [...MAP_BODY.matchAll(/'(\w+)': PropertyTypeSpec\(/g)].map((m) => {
  const a = named(inside(MAP_BODY, m.index! + m[0].length - 1));
  const own = a.fields.startsWith("<SpecField>[")
    ? fieldList(a.fields.slice("<SpecField>[".length, -1))
    : LISTS[a.fields] ?? (() => { throw new Error(`unknown field list ${a.fields}`); })();
  return { key: m[1], description: a.description === undefined ? "" : dartString(a.description), own };
});
/** The Dart's own definition of `key` as `type` asks it: its own questions first, then the shared blocks fieldsFor adds. */
function dartQuestion(type: string, key: string): DartField | undefined {
  const t = DART_TYPES.find((x) => x.key === type);
  const shared = ["kBuiltFields", "kCommonFields", "kRentFields"].flatMap((n) => LISTS[n] ?? []);
  return [...(t?.own ?? []), ...shared].find((f) => f.key === key);
}
/** A `String get <name>` switch over PropertyOfferType: each case's line, `null` for `return null`. */
function offerGetter(name: string): Record<string, string | null> {
  const section = SCHEMA.slice(SCHEMA.indexOf("enum PropertyOfferType"), SCHEMA.indexOf("PropertyOfferType propertyOfferTypeFrom"));
  const at = section.search(new RegExp(`String\\?? get ${name} \\{`));
  if (at < 0) throw new Error(`PropertyOfferType.${name} not found — the Dart moved`);
  const out: Record<string, string | null> = {};
  let pending: string[] = [];
  for (const line of inside(section, section.indexOf("{", at), "{", "}").split("\n")) {
    const c = line.match(/case PropertyOfferType\.(\w+):/);
    if (c) { pending.push(c[1]); continue; }
    if (/default:/.test(line)) { pending.push("*"); continue; }
    const r = line.match(/return\s+(.*);/);
    if (r) {
      for (const o of pending) out[o] = r[1].trim() === "null" ? null : dartString(r[1]);
      pending = [];
    }
  }
  return out;
}
/** The form's `_label('<text>', '<hint>')`, by its text. */
function formLabel(text: string): string {
  const at = FORM.search(new RegExp(`_label\\(\\s*'${text}',`));
  if (at < 0) throw new Error(`_label('${text}', …) not found — the Dart moved`);
  const [, hint] = parts(inside(FORM, at + "_label".length));
  return dartString(hint);
}

describe("every question's line is the app's (SpecField.hint), for every type under every offer", () => {
  it("the parser read the whole catalogue", () => {
    expect(DART_TYPES.map((t) => t.key)).toEqual(PROPERTY_TYPES.map((t) => t.key));
    expect(Object.keys(NAMED).length).toBeGreaterThan(30);
  });

  it("each question the site draws has the line the Dart gives that question in that type, and the same label", () => {
    let asked = 0;
    for (const t of PROPERTY_TYPES) {
      for (const offer of t.offerTypes) {
        for (const f of fieldsFor(t, offer)) {
          const dart = dartQuestion(t.key, f.key);
          const at = `${t.key}/${offer}/${f.key}`;
          expect(dart, at).toBeDefined();
          // The mirror's label is the question's (b2e86f45 regenerated it): the line belongs to the question drawn.
          expect(f.label, at).toBe(dart!.label);
          expect(dart!.hint, `${at}: the Dart has no hint`).toBeTruthy();
          expect(specHint(t.key, f.key), at).toBe(dart!.hint);
          asked++;
        }
      }
    }
    expect(asked).toBeGreaterThan(1000);
  });

  it("no row is dead: every line by key and every line by type is one a question draws", () => {
    const drawn = new Set<string>();
    const byType = new Set<string>();
    for (const t of PROPERTY_TYPES) {
      for (const offer of t.offerTypes) {
        for (const f of fieldsFor(t, offer)) {
          if (SPEC_HINTS_BY_TYPE[t.key]?.[f.key] !== undefined) byType.add(`${t.key}.${f.key}`);
          else drawn.add(f.key);
        }
      }
    }
    expect(Object.keys(SPEC_HINTS).filter((k) => !drawn.has(k))).toEqual([]);
    const typed = Object.entries(SPEC_HINTS_BY_TYPE).flatMap(([t, m]) => Object.keys(m).map((k) => `${t}.${k}`));
    expect(typed.filter((k) => !byType.has(k))).toEqual([]);
    // And a line by type is one the key's own line does not already say.
    for (const [t, m] of Object.entries(SPEC_HINTS_BY_TYPE)) {
      for (const [k, h] of Object.entries(m)) expect(h, `${t}.${k}`).not.toBe(SPEC_HINTS[k]);
    }
  });

  it("a key the catalogue does not hold has no line, whatever Object.prototype holds", () => {
    expect(specHint("villa", "constructor")).toBeUndefined();
    expect(specHint("constructor", "rooms")).toBe(SPEC_HINTS.rooms);
    expect(typeDescription("toString")).toBe("");
    expect(priceHint("villa", "valueOf")).toBe("السعر المطلوب — اتركه فارغًا ليظهر «على السوم»");
  });

  it("an office counts its rooms, a home its bedrooms: one key, two questions, two lines", () => {
    expect(specHint("apartment", "rooms")).toBe("غرف النوم فقط — لا تحسب الصالات والمجالس ودورات المياه والمطبخ");
    expect(specHint("office", "rooms")).toBe("الغرف المغلقة داخل الوحدة، دون دورات المياه والممرات");
  });
});

describe("every type and offer says what it is (description, hint, priceHint, extraLicenceHint)", () => {
  it("each type's line under the type chips is its Dart description, and every type has one", () => {
    expect(Object.keys(TYPE_DESCRIPTIONS)).toEqual(DART_TYPES.map((t) => t.key));
    for (const t of DART_TYPES) {
      expect(t.description, t.key).toBeTruthy();
      expect(typeDescription(t.key), t.key).toBe(t.description);
    }
  });

  it("each offer's three lines are its Dart getters'; the extra licence's exactly where the offer asks one", () => {
    const hint = offerGetter("hint");
    const price = offerGetter("priceHint");
    const extra = offerGetter("extraLicenceHint");
    expect(Object.keys(OFFER_HINTS)).toEqual(OFFER_TYPES.map((o) => o.key));
    for (const o of OFFER_TYPES) {
      expect(OFFER_HINTS[o.key].hint, o.key).toBe(hint[o.key]);
      expect(OFFER_HINTS[o.key].priceHint, o.key).toBe(price[o.key]);
      expect(extraLicenceHint(o.key), o.key).toBe((extra[o.key] ?? extra["*"]) ?? undefined);
      expect(Boolean(extraLicenceHint(o.key)), o.key).toBe(Boolean(o.extraLicenceLabel));
    }
  });

  it("the offer's line is not drawn on «مطلوب»; an offer not yet picked draws none", () => {
    expect(FORM).toContain("if (_offer != null && !_isWanted) ...<Widget>[");
    expect(offerLine("sale", false)).toBe(OFFER_HINTS.sale.hint);
    expect(offerLine("wantedBuy", true)).toBeNull();
    expect(offerLine("", false)).toBeNull();
  });

  it("the price's line: a bed's own price for a bed space, else the offer's, else «السعر المطلوب»; then «على السوم»", () => {
    const body = FORM.slice(FORM.indexOf("String get _priceHint {"), FORM.indexOf("}", FORM.indexOf("String get _priceHint {")));
    expect(body).toContain("_typeKey == 'bedSpace' ? 'سعر السرير الواحد' : (_offer?.priceHint ?? 'السعر المطلوب');");
    expect(body).toContain("return '$what — اتركه فارغًا ليظهر «على السوم»';");
    expect(priceHint("bedSpace", "monthlyRent")).toBe("سعر السرير الواحد — اتركه فارغًا ليظهر «على السوم»");
    expect(priceHint("apartment", "monthlyRent")).toBe("قيمة الإيجار للشهر الواحد — اتركه فارغًا ليظهر «على السوم»");
    expect(priceHint("apartment", "")).toBe("السعر المطلوب — اتركه فارغًا ليظهر «على السوم»");
  });
});

describe("the form's own fields say the app's lines (`_label(text, hint)`)", () => {
  it("each line is its label's in property_form_page.dart", () => {
    expect(FORM_HINTS.group).toBe(formLabel("التصنيف"));
    expect(FORM_HINTS.type).toBe(formLabel("نوع العقار"));
    expect(FORM_HINTS.offer).toBe(formLabel("نوع العرض"));
    // The area is no longer one «المساحة» on «السعر والصور»: «المواصفات» opens with the type's own AreaQuestion, its line
    // with it (propertyAsked.ts, held to the Dart by propertyAsked.test.ts).
    expect(FORM).not.toContain("_label('المساحة'");
    expect(Object.keys(FORM_HINTS)).not.toContain("area");
    expect(FORM_HINTS.title).toBe(formLabel("عنوان الإعلان"));
    expect(FORM_HINTS.description).toBe(formLabel("وصف العقار"));
    expect(FORM_HINTS.role).toBe(formLabel("صفة المعلن"));
    expect(FORM_HINTS.fal).toBe(formLabel("رقم رخصة فال للوساطة العقارية"));
    expect(FORM_HINTS.disputes).toBe(formLabel("يوجد نزاع أو حقوق على العقار"));
    expect(REGA_WORDS.adLabelHint).toBe(formLabel("رقم ترخيص الإعلان العقاري"));
    expect(FORM).toContain("_label(_offer!.extraLicenceLabel!, _offer!.extraLicenceHint)");
    // «السعر قابل للتفاوض» draws its line in its own column beside the switch, not through _label.
    const negotiable = FORM.slice(FORM.indexOf("'السعر قابل للتفاوض'"), FORM.indexOf("Switch(", FORM.indexOf("'السعر قابل للتفاوض'")));
    expect(negotiable).toContain(`'${FORM_HINTS.negotiable}'`);
  });
});

describe("drawn where the app draws them", () => {
  it("a heading: the label, then its line under it, the line naming the control's description", () => {
    const html = renderToStaticMarkup(
      createElement(FieldHeading, { htmlFor: "prop-area", hintId: "prop-area-hint", hint: TYPE_AREA.apartment!.hint, children: "المساحة" }),
    );
    expect(html.indexOf('<label class="block text-sm font-bold text-ink-muted" for="prop-area">المساحة</label>')).toBe(
      html.indexOf("<label"),
    );
    expect(html.indexOf(`id="prop-area-hint"`)).toBeGreaterThan(html.indexOf("</label>"));
    expect(html).toContain(`>${TYPE_AREA.apartment!.hint}</p>`);
    // No line, no empty paragraph.
    expect(renderToStaticMarkup(createElement(FieldHeading, { hint: null, children: "التصنيف" }))).not.toContain("data-hint");
  });

  it("the chosen line rises in, tinted, and is said to a screen reader", () => {
    const html = renderToStaticMarkup(createElement(ChosenLine, { name: "type", children: TYPE_DESCRIPTIONS.room }));
    expect(html).toContain('data-chosen="type"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toMatch(/class="rise-in [^"]*bg-tint\/35/);
    expect(html).toContain(`>${TYPE_DESCRIPTIONS.room}</p>`);
  });

  it("a question: SpecInput's label and control, its «أخرى», then its line; a choice spans both columns", () => {
    const furnished = fieldsFor(PROPERTY_TYPES.find((t) => t.key === "apartment")!, "sale").find((f) => f.key === "furnished")!;
    const html = renderToStaticMarkup(
      createElement(SpecQuestion, {
        field: furnished, hint: specHint("apartment", "furnished"), value: undefined, disabled: false, onChange: () => {},
      }),
    );
    expect(html.startsWith('<div data-question="furnished" class="sm:col-span-2">')).toBe(true);
    expect(html).toContain(">أخرى</span></button>");
    expect(html.indexOf(`>${specHint("apartment", "furnished")}</p>`)).toBeGreaterThan(html.indexOf(furnished.label));
    const rooms = fieldsFor(PROPERTY_TYPES.find((t) => t.key === "apartment")!, "sale").find((f) => f.key === "rooms")!;
    const one = renderToStaticMarkup(
      createElement(SpecQuestion, { field: rooms, hint: undefined, value: 3, disabled: false, onChange: () => {} }),
    );
    expect(one.startsWith('<div data-question="rooms">')).toBe(true);
    expect(one).not.toContain("data-hint");
  });
});
