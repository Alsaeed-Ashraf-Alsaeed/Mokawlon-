// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROPERTY_TYPES, typeSpec } from "@/lib/generated/propertySchema";
import {
  areaProblem, areaQuestion, areaToSend, askedAnswers, askedFields, askedRule, hasAreaQuestion, questionsUnder,
  SPEC_ASKED, SPEC_ASKED_BY_TYPE, TYPE_AREA, WANTED_AREA, type AskedRule,
} from "@/lib/models/propertyAsked";
import { validatePropertySpecs } from "@/lib/models/propertySpecs";

// When the property form asks a question (the app's 1a511bdf): every row of propertyAsked.ts held to
// property_schema.dart, for every question of every type, and the Dart's fieldsFor / askedFields / validateSpecs
// rules on the site's functions. The mirror carries none of these (the generator emits no `offers`, `whenTrue`,
// `forWanted`, `retired` or `area`), so the Dart is read here, by a parser that refuses a shape it does not know.
const ROOT = join(__dirname, "..", "..", "..", "..");
const RAW = readFileSync(join(ROOT, "mobile-app/lib/data/properties/property_schema.dart"), "utf8");

/** Line comments out, quotes respected: a type's arguments may explain themselves, as the generator also strips. */
function stripComments(src: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      out += c;
      if (c === "\\") out += src[++i];
      else if (c === quote) quote = null;
    } else if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
    } else {
      if (c === "'" || c === '"') quote = c;
      out += c;
    }
  }
  return out;
}
const SCHEMA = stripComments(RAW);

/** The text between the bracket at `at` and its partner, quotes respected. */
function inside(src: string, at: number, open = "(", close = ")"): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === "'" || c === '"') quote = c;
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
    } else if (c === "'" || c === '"') quote = c;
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
function dartString(expr: string): string {
  if (/^_\w+$/.test(expr)) {
    const m = SCHEMA.match(new RegExp(`const String ${expr} = ('(?:[^'\\\\]|\\\\.)*');`));
    if (!m) throw new Error(`unknown string const ${expr}`);
    return dartString(m[1]);
  }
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
/** `<String>['a', 'b']`, or the name of a `const List<String>`. */
function stringList(expr: string): string[] {
  if (/^_\w+$/.test(expr)) {
    const at = SCHEMA.indexOf(`const List<String> ${expr} = <String>[`);
    if (at < 0) throw new Error(`unknown string list ${expr}`);
    return parts(inside(SCHEMA, SCHEMA.indexOf("[", at), "[", "]")).map(dartString);
  }
  if (!expr.startsWith("<String>[")) throw new Error(`not a string list: ${expr.slice(0, 60)}`);
  return parts(expr.slice("<String>[".length, -1)).map(dartString);
}

interface DartQuestion { key: string; rule: AskedRule }
const question = (body: string): DartQuestion => {
  const a = named(body);
  const rule: { -readonly [K in keyof AskedRule]: AskedRule[K] } = {};
  if (a.offers !== undefined) rule.offers = stringList(a.offers);
  if (a.whenTrue !== undefined) rule.whenTrue = dartString(a.whenTrue);
  if (a.forWanted !== undefined) {
    if (a.forWanted !== "false") throw new Error(`forWanted: ${a.forWanted}`);
    rule.forWanted = false;
  }
  if (a.retired !== undefined) rule.retired = stringList(a.retired);
  return { key: dartString(a.key), rule };
};
const NAMED: Record<string, DartQuestion> = {};
for (const m of SCHEMA.matchAll(/const SpecField (_\w+) = SpecField\(/g)) {
  NAMED[m[1]] = question(inside(SCHEMA, m.index! + m[0].length - 1));
}
const LISTS: Record<string, DartQuestion[]> = {};
const questionList = (body: string): DartQuestion[] =>
  parts(body).flatMap((e): DartQuestion[] => {
    if (e.startsWith("...")) return LISTS[e.slice(3)] ?? (() => { throw new Error(`unknown list ${e}`); })();
    if (e.startsWith("SpecField(")) return [question(inside(e, e.indexOf("(")))];
    return [NAMED[e] ?? (() => { throw new Error(`a question this parser cannot resolve: ${e.slice(0, 60)}`); })()];
  });
for (const m of SCHEMA.matchAll(/const List<SpecField> (\w+) = <SpecField>\[/g)) {
  LISTS[m[1]] = questionList(inside(SCHEMA, m.index! + m[0].length - 1, "[", "]"));
}
const MAP_BODY = inside(SCHEMA, SCHEMA.indexOf("{", SCHEMA.indexOf("const Map<String, PropertyTypeSpec> kPropertyTypes")), "{", "}");
const DART_TYPES = [...MAP_BODY.matchAll(/'(\w+)': PropertyTypeSpec\(/g)].map((m) => {
  const a = named(inside(MAP_BODY, m.index! + m[0].length - 1));
  const own = a.fields.startsWith("<SpecField>[")
    ? questionList(a.fields.slice("<SpecField>[".length, -1))
    : LISTS[a.fields] ?? (() => { throw new Error(`unknown field list ${a.fields}`); })();
  if (a.area === undefined) throw new Error(`${m[1]} states no area`);
  let area: { label: string; hint: string; required?: true } | null = null;
  if (a.area !== "null") {
    if (!a.area.startsWith("AreaQuestion(")) throw new Error(`${m[1]}: an area this parser cannot read`);
    const [label, hint, ...rest] = parts(inside(a.area, a.area.indexOf("(")));
    area = { label: dartString(label), hint: dartString(hint) };
    if (rest.some((r) => /^required:\s*true$/.test(r))) area.required = true;
  }
  return { key: m[1], own, area };
});
const SHARED = ["kBuiltFields", "kCommonFields", "kRentFields"].flatMap((n) => LISTS[n] ?? []);

describe("propertyAsked.ts is the Dart's, row for row", () => {
  it("every question of every type is asked under the Dart's rule: its offers, its parent, «مطلوب» or not, its retired options", () => {
    expect(DART_TYPES.map((t) => t.key)).toEqual(PROPERTY_TYPES.map((t) => t.key));
    let checked = 0;
    for (const t of DART_TYPES) {
      for (const q of [...t.own, ...SHARED]) {
        expect(askedRule(t.key, q.key), `${t.key}.${q.key}`).toEqual(q.rule);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(400);
  });

  it("no row names a question or a type the Dart does not have", () => {
    const keys = new Set([...DART_TYPES.flatMap((t) => t.own), ...SHARED].map((q) => q.key));
    for (const key of Object.keys(SPEC_ASKED)) expect(keys.has(key), key).toBe(true);
    for (const [type, rows] of Object.entries(SPEC_ASKED_BY_TYPE)) {
      const t = DART_TYPES.find((x) => x.key === type);
      expect(t, type).toBeDefined();
      for (const key of Object.keys(rows)) expect([...t!.own, ...SHARED].some((q) => q.key === key), `${type}.${key}`).toBe(true);
    }
  });

  it("every type's area question is the Dart's, and a «مطلوب» ad is asked kWantedArea", () => {
    expect(Object.keys(TYPE_AREA)).toEqual(DART_TYPES.map((t) => t.key));
    for (const t of DART_TYPES) expect(TYPE_AREA[t.key], t.key).toEqual(t.area);
    const wanted = SCHEMA.match(/const AreaQuestion kWantedArea = AreaQuestion\(([^;]*)\);/);
    expect(wanted).not.toBeNull();
    const [label, hint] = parts(wanted![1]);
    expect(WANTED_AREA).toEqual({ label: dartString(label), hint: dartString(hint) });
  });

  it("the Dart's rules, as the site's functions follow them", () => {
    const body = (from: string, to: string) => SCHEMA.slice(SCHEMA.indexOf(from), SCHEMA.indexOf(to, SCHEMA.indexOf(from)));
    expect(body("List<SpecField> fieldsFor(", "List<SpecField> askedFields(")).toContain(
      "if ((f.offers == null || f.offers!.contains(offer.name)) && (!wanted || f.forWanted)) f,",
    );
    expect(body("List<SpecField> askedFields(", "Map<String, dynamic> askedAnswers(")).toContain(
      "if (parent != null && !(asked.contains(parent) && answers[parent] == true)) continue;",
    );
    const validate = body("String? validateSpecs(", "const List<String> kPropertyRejectReasons");
    expect(validate).toContain("for (final SpecField field in askedFields(spec, offer, specs)) {");
    expect(validate).toContain("if (wanted && specAnswerMissing(specs[field.key])) continue;");
    const form = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_form_page.dart"), "utf8");
    expect(form).toContain("if (spec == null || _offer == null || spec.area == null) return null;\n    return _isWanted ? kWantedArea : spec.area;");
    expect(form).toContain("if (q.required && (area == null || area <= 0)) return 'أدخل ${q.label} بالمتر المربع';");
    expect(form).toContain("return existing != null && existing.propertyType == _typeKey ? existing.area : 0;");
  });
});

const villa = typeSpec("villa")!;
const chalet = typeSpec("chalet")!;
const keys = (fields: { key: string }[]) => fields.map((f) => f.key);

describe("which questions the form asks", () => {
  it("a question is asked only under its offers: a night's weekend price is a daily rental's", () => {
    expect(keys(questionsUnder(chalet, "dailyRent"))).toContain("weekendPrice");
    expect(keys(questionsUnder(chalet, "sale"))).not.toContain("weekendPrice");
    expect(keys(questionsUnder(villa, "yearlyRent"))).toContain("paymentSchedule");
    expect(keys(questionsUnder(villa, "monthlyRent"))).not.toContain("paymentSchedule");
  });

  it("a «مطلوب» ad is not asked what a seeker cannot know", () => {
    const sale = keys(questionsUnder(villa, "sale"));
    const wanted = keys(questionsUnder(villa, "wantedBuy"));
    expect(sale).toContain("buildingPermit");
    expect(wanted).not.toContain("buildingPermit");
    expect(wanted).toContain("rooms");
  });

  it("a follow-up is asked only after its parent's «نعم», and a hidden answer is not sent", () => {
    expect(keys(askedFields(villa, "sale", {}))).not.toContain("heatedPool");
    expect(keys(askedFields(villa, "sale", { pool: false }))).not.toContain("heatedPool");
    const open = keys(askedFields(villa, "sale", { pool: true }));
    expect(open.indexOf("heatedPool")).toBe(open.indexOf("pool") + 1);
    expect(askedAnswers(villa, "sale", { pool: false, heatedPool: true, rooms: 4, weekendPrice: 900 })).toEqual({ pool: false, rooms: 4 });
    expect(askedAnswers(villa, "sale", { pool: true, heatedPool: true })).toEqual({ pool: true, heatedPool: true });
    // The parent must itself be asked: a «نعم» kept from a list that asked it opens nothing where it is not.
    const noPool = { ...villa, fields: villa.fields.filter((f) => f.key !== "pool") };
    expect(keys(askedFields(noPool, "sale", { pool: true }))).not.toContain("heatedPool");
  });

  it("validateSpecs checks only what was asked, and a «مطلوب» ad requires nothing but is still checked", () => {
    // A hidden follow-up's answer is not checked: it is not sent.
    const whole = Object.fromEntries(
      questionsUnder(villa, "sale").filter((f) => f.required).map((f) => [f.key, f.kind === "choice" ? f.options![0] : f.kind === "boolean" ? true : f.min ?? 1]),
    );
    expect(validatePropertySpecs(villa, "sale", { ...whole, pool: false, heatedPool: "x" })).toBeNull();
    expect(validatePropertySpecs(villa, "sale", { ...whole, pool: true, heatedPool: "x" })).not.toBeNull();
    const first = questionsUnder(villa, "sale").find((f) => f.required)!;
    expect(validatePropertySpecs(villa, "sale", {})).toBe(`أدخل ${first.label}`);
    expect(validatePropertySpecs(villa, "wantedBuy", {})).toBeNull();
    const n = questionsUnder(villa, "wantedBuy").find((f) => f.kind === "integer" && f.max !== undefined)!;
    expect(validatePropertySpecs(villa, "wantedBuy", { [n.key]: n.max! + 1 })).toBe(`${n.label}: أعلى قيمة ${n.max}`);
  });
});

describe("the area question «المواصفات» opens with", () => {
  it("in the type's words; none for a bed; the seeker's for a «مطلوب» ad; land must give it", () => {
    expect(areaQuestion(typeSpec("apartment")!, "sale")?.label).toBe("مساحة الشقة");
    expect(areaQuestion(typeSpec("bedSpace")!, "monthlyRent")).toBeNull();
    expect(areaQuestion(typeSpec("bedSpace")!, "wantedRent")).toBeNull();
    expect(areaQuestion(typeSpec("residentialLand")!, "wantedBuy")).toBe(WANTED_AREA);
    expect(areaQuestion(typeSpec("residentialLand")!, "sale")?.required).toBe(true);
    expect(hasAreaQuestion("parking")).toBe(false);
    expect(hasAreaQuestion("villa")).toBe(true);
    // A type this build does not know draws what it holds.
    expect(hasAreaQuestion("someNewType")).toBe(true);
    expect(hasAreaQuestion("constructor")).toBe(true);
  });

  it("checked as _areaProblem checks it", () => {
    const land = areaQuestion(typeSpec("residentialLand")!, "sale");
    const flat = areaQuestion(typeSpec("apartment")!, "sale");
    expect(areaProblem(land, "")).toBe("أدخل مساحة الأرض بالمتر المربع");
    expect(areaProblem(land, "0")).toBe("أدخل مساحة الأرض بالمتر المربع");
    expect(areaProblem(land, "600")).toBeNull();
    expect(areaProblem(flat, "")).toBeNull();
    expect(areaProblem(flat, "10000001")).toBe("أدخل مساحة صحيحة بالمتر المربع");
    expect(areaProblem(WANTED_AREA, "")).toBeNull();
    expect(areaProblem(null, "abc")).toBeNull();
  });

  it("sent as _areaToSend sends it: an edit of a type with no area keeps the one it holds, unseen", () => {
    expect(areaToSend(WANTED_AREA, "180", "villa", null)).toBe(180);
    expect(areaToSend(WANTED_AREA, "", "villa", null)).toBe(0);
    expect(areaToSend(null, "", "bedSpace", { propertyType: "bedSpace", area: 12 })).toBe(12);
    expect(areaToSend(null, "", "bedSpace", { propertyType: "room", area: 12 })).toBe(0);
    expect(areaToSend(null, "", "bedSpace", null)).toBe(0);
  });
});
