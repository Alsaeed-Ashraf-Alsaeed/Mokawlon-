// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_TYPES, sectionsFor, type SpecField } from "@/lib/generated/projectSchema";
import { hiddenFollowUp, validateProjectSpecs, validateProjectSpecsSection, type SpecAnswers } from "@/lib/models/projectBrief";
import { requestProblems, requestSpecsToSend } from "@/lib/models/requestDraftRules";

/**
 * A follow-up (`SpecField.whenTrue`) is drawn, checked and sent only after its yes/no parent is «نعم» (the app's
 * 572830dd). Copied from mobile-app/test/project_services_test.dart («a follow-up is sent only while…», «a follow-up
 * nobody is shown is not checked…»), and the rule's own lines pinned in the Dart.
 */
const repo = (p: string) => readFileSync(join(__dirname, "../../../..", p), "utf8");

const sample = (f: SpecField): unknown =>
  f.kind === "boolean" ? true
    : f.kind === "integer" || f.kind === "decimal" ? 1
      : f.kind === "multiChoice" ? [f.options![0]]
        : (f.options?.length ? f.options[0] : "نص");

const followUps = Object.values(PROJECT_TYPES).flatMap((t) =>
  t.fields.filter((f) => f.whenTrue).map((f) => ({ t, f })));

describe("a follow-up asked only after «نعم»", () => {
  it("the Dart's rule, where the app keeps it: ONE predicate, `followUpHidden`, that the form draws by, the send filters by and both checks skip by (0a4ffe8de)", () => {
    const schema = repo("mobile-app/lib/data/projects/project_schema.dart");
    expect(schema).toContain("bool followUpHidden(SpecField field, Map<String, dynamic> specs) =>\n    field.whenTrue != null && specs[field.whenTrue] != true;");
    // The two validators the catalogue owns skip a hidden follow-up by it.
    expect(schema.split("if (followUpHidden(field, specs)) continue;").length - 1).toBe(2);
    const rules = repo("mobile-app/lib/data/projects/request_draft_rules.dart");
    // What is sent …
    expect(rules).toContain("if (!followUpHidden(f, specs)) f.key,");
    // … and what holds a step: `requestProblems` skips it too, since 23 Nov (a «لا» never holds a step the customer cannot see).
    expect(rules).toContain("if (followUpHidden(field, specs)) continue;");
    expect(repo("mobile-app/lib/ui/pages/request_form_page.dart")).toContain("if (!followUpHidden(field, _specs)) ...<Widget>[");
  });

  it("the catalogue has one, and it follows a yes/no question of the same type", () => {
    expect(followUps.map(({ t, f }) => `${t.key}.${f.key}<-${f.whenTrue}`)).toEqual(["solar.solarBackupHours<-solarBatteries"]);
    for (const { t, f } of followUps) {
      const parent = t.fields.find((p) => p.key === f.whenTrue);
      expect(parent?.kind, `${t.key}.${f.key}`).toBe("boolean");
      expect(t.fields.indexOf(parent!), "the parent is asked first").toBeLessThan(t.fields.indexOf(f));
    }
  });

  it("is sent only while the question it follows is answered yes", () => {
    for (const { t, f } of followUps) {
      const scope = t.scopes[0];
      const no = { [f.whenTrue!]: false, [f.key]: sample(f) };
      const yes = { [f.whenTrue!]: true, [f.key]: sample(f) };
      const none = { [f.key]: sample(f) };
      expect(Object.hasOwn(requestSpecsToSend(t, scope, no), f.key), `${t.key}.${f.key}`).toBe(false);
      expect(Object.hasOwn(requestSpecsToSend(t, scope, none), f.key), `${t.key}.${f.key}`).toBe(false);
      expect(Object.hasOwn(requestSpecsToSend(t, scope, yes), f.key), `${t.key}.${f.key}`).toBe(true);
    }
    // Only a true is a yes: a string «نعم» is not how the form stores it.
    const q = { key: "q", label: "س", kind: "integer" as const };
    expect(hiddenFollowUp({ ...q, whenTrue: "p" }, { p: "نعم" })).toBe(true);
    expect(hiddenFollowUp({ ...q, whenTrue: "p" }, { p: true })).toBe(false);
    expect(hiddenFollowUp(q, {})).toBe(false);
  });

  it("nobody is shown it, so it is not checked: a stale answer behind a «لا» never stops the form", () => {
    const solar = PROJECT_TYPES.solar;
    const scope = solar.scopes[0];
    const hours = solar.fields.find((f) => f.whenTrue)!;
    const sections = sectionsFor(solar, scope);
    const section = sections.findIndex((s) => s.fields.includes(hours));
    const base: SpecAnswers = Object.fromEntries(
      sections[section].fields.filter((f) => f.required).map((f) => [f.key,
        f.kind === "multiChoice" ? [f.options![0]] : f.kind === "choice" ? f.options![0]
          : f.kind === "integer" || f.kind === "decimal" ? (f.min ?? 1) : f.kind === "boolean" ? true : "نص"]),
    );
    const tooMany = (hours.max ?? 72) + 1;
    const said = `${hours.label}: أعلى قيمة ${hours.max}`;
    const hidden = { ...base, [hours.whenTrue!]: false, [hours.key]: tooMany };
    const shown = { ...base, [hours.whenTrue!]: true, [hours.key]: tooMany };
    expect(validateProjectSpecsSection(solar, scope, hidden, section, sections)).toBeNull();
    expect(validateProjectSpecsSection(solar, scope, shown, section, sections)).toBe(said);
    expect(validateProjectSpecs(solar, scope, shown)).toBe(said);
    // The site's form lists every problem at once (requestProblems): the hidden one is not among them.
    const draft = (specs: SpecAnswers) => requestProblems({
      spec: solar, scope, specs, cityChosen: true, lat: null, lng: null, budgetMin: "", budgetMax: "", trades: solar.trades,
      details: "", sitePhotos: [], inspiration: [], creating: true, rejects: () => null,
    }).filter((p) => p.specKey === hours.key).map((p) => p.message);
    expect(draft(hidden)).toEqual([]);
    expect(draft(shown)).toEqual([said]);
  });
});
