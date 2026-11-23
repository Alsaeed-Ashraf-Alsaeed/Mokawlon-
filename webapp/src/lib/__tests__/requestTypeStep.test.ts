// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PROJECT_FAMILIES,
  PROJECT_FAMILY_HINT,
  PROJECT_FAMILY_LABEL,
  PROJECT_TYPES,
  offeredTypesInFamily,
  sectionsFor,
} from "@/lib/generated/projectSchema";
import { askedServiceFromJson } from "@/lib/models/askedService";
import { TYPE_STEP, typeCardHint, typesShown } from "@/lib/models/requestTypeStep";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

/**
 * The project form's first step and its hints, as the app's request_form_page.dart draws them (572830dd): the words
 * held to the Dart, the services drawn under a family, and the form rendered — six tiles each with its hint, the
 * family's service cards each with what it covers, a hint under every generated step and every question, and a
 * follow-up drawn only after its «نعم».
 */
const DART = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/pages/request_form_page.dart"), "utf8")
  // Adjacent string literals are one string: `'… قابلين '\n'للمقارنة'` reads as the sentence it draws.
  .replace(/'\s*\n\s*'/g, "");

describe("the words are the app's", () => {
  it("every line of the type step, the scope's and the access label, as the Dart writes them", () => {
    expect(DART).toContain(`_label('${TYPE_STEP.question}',\n          '${TYPE_STEP.questionHint}')`.replace(/'\s*\n\s*'/g, ""));
    expect(DART).toContain(`hintText: '${TYPE_STEP.search}',`);
    expect(DART).toContain(`Text('${TYPE_STEP.searchEmpty}',`);
    expect(DART).toContain(`_label('${TYPE_STEP.service}', '${TYPE_STEP.serviceHint}')`);
    expect(DART).toContain(`'${TYPE_STEP.scope}',\n          '${TYPE_STEP.scopeHint}',`);
    expect(DART).toContain(`_label('${TYPE_STEP.access}',\n            '${TYPE_STEP.accessHint}')`);
    // A search result names its family before what it covers; a family's own card does not.
    expect(DART).toContain("Text(withFamily ? '${t.family.label} · ${t.hint}' : t.hint,");
    expect(typeCardHint(PROJECT_TYPES.plumbing, true)).toBe(`${PROJECT_FAMILY_LABEL[PROJECT_TYPES.plumbing.family]} · ${PROJECT_TYPES.plumbing.hint}`);
    expect(typeCardHint(PROJECT_TYPES.plumbing, false)).toBe(PROJECT_TYPES.plumbing.hint);
  });

  it("the services under a family are its offered ones, and an edit's own retired one (`_typesShown`)", () => {
    expect(DART).toContain("if (t.offered || t.key == _typeKey) t,");
    const old = PROJECT_TYPES.cleaningPest;
    expect(typesShown(old.family, "")).toEqual(offeredTypesInFamily(old.family));
    expect(typesShown(old.family, "plumbing")).toEqual(offeredTypesInFamily(old.family));
    expect(typesShown(old.family, old.key)).toContain(old);
    expect(typesShown(old.family, old.key).length).toBe(offeredTypesInFamily(old.family).length + 1);
  });
});

/** The form on an edit of [type], its answers [specs]: everything drawn without a click. */
async function drawn(type: string, specs: Record<string, unknown>): Promise<string> {
  const { RequestForm } = await import("@/components/me/RequestForm");
  const spec = PROJECT_TYPES[type];
  const existing = askedServiceFromJson(
    { projectType: type, contractScope: spec.scopes[0], specs, location: "الرياض", serviceDetails: "تفاصيل", services: spec.trades },
    { id: "2026-11-23 10:00:00", customerPhone: "+9665XXXXXXXX" },
  );
  return renderToStaticMarkup(createElement(RequestForm, { phone: "+9665XXXXXXXX", owner: null, existing }));
}

describe("the form, drawn", () => {
  it("six tiles each with its hint, the family's services each with what it covers, a hint under every step and question", async () => {
    const html = await drawn("plumbing", {});
    for (const f of PROJECT_FAMILIES) {
      expect(html, f).toContain(PROJECT_FAMILY_LABEL[f]);
      expect(html, f).toContain(PROJECT_FAMILY_HINT[f]);
    }
    expect(html).toContain(`aria-checked="true" data-family="${PROJECT_TYPES.plumbing.family}"`);
    for (const t of offeredTypesInFamily(PROJECT_TYPES.plumbing.family)) {
      expect(html, t.key).toContain(`data-choice="${t.key}"`);
      expect(html, t.key).toContain(t.hint);
    }
    expect(html).not.toContain('data-choice="cleaningPest"');
    for (const w of [TYPE_STEP.question, TYPE_STEP.questionHint, TYPE_STEP.service, TYPE_STEP.serviceHint, TYPE_STEP.scope,
      TYPE_STEP.scopeHint, TYPE_STEP.access, TYPE_STEP.accessHint]) expect(html).toContain(w);
    expect(html).toContain(`placeholder="${TYPE_STEP.search}"`);
    const sections = sectionsFor(PROJECT_TYPES.plumbing, PROJECT_TYPES.plumbing.scopes[0]);
    // The steps the catalogue draws whole say their hint (steps 2, 4, 5); the location step says its own label.
    for (const i of [0, 2, 3]) expect(html, sections[i].title).toContain(sections[i].hint);
    for (const s of sections) for (const f of s.fields) expect(html, f.key).toContain(f.hint!);
    // The select pair is gone from step 1 (the city's cascade further down is a select of its own).
    expect(html.slice(0, html.indexOf(sections[0].hint))).not.toContain("<select");
  });

  it("an edit of a project filed under a retired service keeps it among the cards", async () => {
    const html = await drawn("cleaningPest", {});
    expect(html).toContain('aria-checked="true" data-choice="cleaningPest"');
  });

  it("a follow-up is drawn only after its «نعم»", async () => {
    const hours = PROJECT_TYPES.solar.fields.find((f) => f.whenTrue)!;
    expect(await drawn("solar", { [hours.whenTrue!]: false, [hours.key]: 8 })).not.toContain(hours.label);
    expect(await drawn("solar", {})).not.toContain(hours.label);
    const yes = await drawn("solar", { [hours.whenTrue!]: true });
    expect(yes).toContain(hours.label);
    expect(yes).toContain(hours.hint!);
  });
});
