// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  EXECUTION_FIELDS,
  MAX_PROJECT_SPEC_ENTRIES,
  PROFESSIONAL_FIELDS,
  PROJECT_COMMON_FIELDS,
  PROJECT_FAMILIES,
  PROJECT_FAMILY_LABEL,
  PROJECT_SCOPES,
  PROJECT_SCOPE_GROUP,
  PROJECT_SCOPE_HINT,
  PROJECT_SCOPE_LABEL,
  PROJECT_TYPES,
  SITE_FIELDS,
  SUPPLY_SCOPE_FIELDS,
  TIMELINE_FIELDS,
  type ProjectScope,
  type ProjectTypeSpec,
  fieldsFor,
  projectScopeFrom,
  projectTypeSpec,
  sectionsFor,
  typesInFamily,
} from "@/lib/generated/projectSchema";
import { TRADES } from "@/lib/generated/services";

/**
 * The web half of the project catalogue's guarantees.
 *
 * Two jobs. The **composition** half asserts the same invariants
 * `mobile-app/test/project_schema_test.dart` asserts, because a mirror that
 * holds different properties from its source is not a mirror. The **drift**
 * half re-reads the Dart off disk and compares the load-bearing surfaces, so a
 * catalogue edited without re-running the generator fails the build rather than
 * shipping a browser that asks different questions from the phone.
 * `node backend/tools/generate_project_schema.mjs` is the fix when it fails.
 */

const ALL = Object.values(PROJECT_TYPES);

/** Every (type, scope) form the catalogue can render. */
const forms = (): Array<[ProjectTypeSpec, ProjectScope]> =>
  ALL.flatMap((t) => t.scopes.map((s) => [t, s] as [ProjectTypeSpec, ProjectScope]));

describe("the catalogue holds together", () => {
  it("every type is keyed by itself, labelled, and postable", () => {
    for (const [key, spec] of Object.entries(PROJECT_TYPES)) {
      expect(spec.key, "the map key must be the spec key").toBe(key);
      expect(spec.label.trim(), `${key} has no Arabic label`).not.toBe("");
      expect(PROJECT_FAMILIES, `${key} has an unknown family`).toContain(
        spec.family,
      );
      expect(spec.scopes.length, `${key} can never be posted`).toBeGreaterThan(0);
      expect(spec.fields.length, `${key} asks nothing of its own`).toBeGreaterThan(0);
      for (const s of spec.scopes) {
        expect(PROJECT_SCOPES, `${key} names an unknown scope`).toContain(s);
      }
    }
  });

  it("THE ONE THAT MATTERS: every seeded trade exists in the vocabulary", () => {
    // `onAskedServiceCreated` fans a request out by
    // `services array-contains <trade>`. A label misspelt here matches no
    // contractor and the request is published to an empty room — with no error
    // anywhere, because an empty query result is not a failure. This is a
    // cross-generator check: `services.ts` and `projectSchema.ts` are produced
    // by two different generators from two different Dart files.
    const vocabulary = new Set(TRADES.map((t) => t.label.trim()));
    for (const spec of ALL) {
      expect(spec.trades.length, `${spec.key} fans out to nobody`).toBeGreaterThan(0);
      for (const trade of spec.trades) {
        expect(trade, `${spec.key} stores "${trade}" untrimmed`).toBe(trade.trim());
        expect(vocabulary, `${spec.key} names "${trade}", not a known trade`)
          .toContain(trade);
      }
    }
  });

  it("no project asks more questions than the specs map may hold", () => {
    let worst = 0;
    for (const [spec, scope] of forms()) {
      const asked = fieldsFor(spec, scope).length;
      worst = Math.max(worst, asked);
      expect(asked, `${spec.key}/${scope} asks ${asked}`)
        .toBeLessThanOrEqual(MAX_PROJECT_SPEC_ENTRIES);
    }
    expect(worst, "has composition stopped composing?").toBeGreaterThan(20);
  });

  it("spec keys are unique within every rendered form", () => {
    for (const [spec, scope] of forms()) {
      const keys = fieldsFor(spec, scope).map((f) => f.key);
      expect(new Set(keys).size, `${spec.key}/${scope} repeats a question`)
        .toBe(keys.length);
    }
  });

  it("nothing in the catalogue duplicates a top-level document field", () => {
    const topLevel = new Set([
      "customerName", "customerImageUrl", "customerPhone", "serviceDetails",
      "date", "location", "isOpen", "status", "completedAt",
      "applicationsCount", "views", "services", "budgetMin", "budgetMax",
      "images", "inspirationImages", "isUrgent", "locationUrl",
      "projectType", "contractScope",
    ]);
    for (const [spec, scope] of forms()) {
      for (const f of fieldsFor(spec, scope)) {
        expect(topLevel, `${spec.key} asks "${f.key}", a document field`)
          .not.toContain(f.key);
      }
    }
  });

  it("a key never means two different kinds", () => {
    const seen = new Map<string, string>();
    for (const [spec, scope] of forms()) {
      for (const f of fieldsFor(spec, scope)) {
        const was = seen.get(f.key);
        if (was) expect(f.kind, `"${f.key}" is both ${was} and ${f.kind}`).toBe(was);
        seen.set(f.key, f.kind);
      }
    }
  });

  it("choice fields offer choices, and nothing else does", () => {
    for (const [spec, scope] of forms()) {
      for (const f of fieldsFor(spec, scope)) {
        const isChoice = f.kind === "choice" || f.kind === "multiChoice";
        expect((f.options ?? []).length > 0, `"${f.key}" is ${f.kind}`).toBe(isChoice);
        if (f.min != null && f.max != null) {
          expect(f.min, `"${f.key}" has an inverted range`).toBeLessThanOrEqual(f.max);
        }
      }
    }
  });

  it("sectionsFor partitions fieldsFor exactly — no loss, no duplication", () => {
    for (const [spec, scope] of forms()) {
      const flat = fieldsFor(spec, scope).map((f) => f.key);
      const grouped = sectionsFor(spec, scope).flatMap((s) => s.fields).map((f) => f.key);
      expect(grouped, `${spec.key}/${scope}`).toEqual(flat);
      for (const s of sectionsFor(spec, scope)) {
        expect(s.title.trim()).not.toBe("");
        expect(s.fields.length, "an empty step is a dead step").toBeGreaterThan(0);
      }
    }
  });

  it("the contract block follows the scope, not the type", () => {
    const keys = (t: string, s: ProjectScope) =>
      fieldsFor(PROJECT_TYPES[t], s).map((f) => f.key);

    // «توريد المواد» is the scope's own answer here (SCOPES_NAMING_THE_SUPPLIER, the app's kScopesNamingTheSupplier); the
    // rest of the block is asked (project_schema_test.dart, 22 Nov 2026).
    expect(keys("structure", "supplyAndInstall")).toEqual(
      expect.arrayContaining(["materialGrade", "permitStatus", "paymentPreference"]),
    );
    expect(keys("structure", "supplyAndInstall")).not.toContain("materialsBy");
    expect(keys("structure", "supplyAndInstall")).not.toContain("deliverables");
    expect(keys("designSupervision", "designOnly")).toContain("deliverables");
    expect(keys("designSupervision", "designOnly")).not.toContain("materialsBy");
    expect(keys("kitchenCloset", "supplyOnly")).toContain("quantitiesKnown");
    expect(keys("kitchenCloset", "supplyOnly")).not.toContain("materialsBy");
  });

  it("every project is asked when to start and how its site is reached; a construction project, the whole site block", () => {
    // The app's twin (project_schema_test.dart, 572830dd): since 20 Nov 2026 a service asks only the shared questions
    // that apply to it (`shared`), so a plumber is not asked whether a truck can reach the house, but every project
    // still says when, and how to get in. A type that asks every shared question (`shared: null`) still asks the road
    // and the kind of property.
    for (const [spec, scope] of forms()) {
      const keys = fieldsFor(spec, scope).map((f) => f.key);
      expect(keys, spec.key).toContain("startWindow");
      expect(keys, spec.key).toContain("accessNotes");
      if (spec.shared === null) {
        expect(keys, spec.key).toContain("accessRoad");
        expect(keys, spec.key).toContain("propertyKind");
      }
    }
    // Both arms are reached: a test whose `if` no type entered would pass on a catalogue that lost every road.
    expect(ALL.some((t) => t.shared === null)).toBe(true);
    expect(ALL.some((t) => t.shared !== null)).toBe(true);
  });

  it("every family has types, and typesInFamily partitions the catalogue", () => {
    let counted = 0;
    for (const family of PROJECT_FAMILIES) {
      const types = typesInFamily(family);
      expect(types.length, `${family} is an empty tile`).toBeGreaterThan(0);
      expect(PROJECT_FAMILY_LABEL[family].trim()).not.toBe("");
      counted += types.length;
    }
    expect(counted).toBe(ALL.length);
  });

  it("every scope has a group, a label and a hint, and all groups are used", () => {
    const groups = new Set<string>();
    for (const s of PROJECT_SCOPES) {
      expect(PROJECT_SCOPE_GROUP[s], `${s} has no group`).toBeTruthy();
      expect(PROJECT_SCOPE_LABEL[s].trim()).not.toBe("");
      expect(PROJECT_SCOPE_HINT[s].trim()).not.toBe("");
      groups.add(PROJECT_SCOPE_GROUP[s]);
    }
    expect(groups.size, "a contract block nothing reaches").toBe(3);
  });

  it("a scope or type this build does not know degrades rather than throwing", () => {
    expect(projectScopeFrom("labourOnly")).toBe("labourOnly");
    expect(projectScopeFrom(" supervision ")).toBe("supervision");
    // The default must be the scope whose questions are the superset, so an
    // unrecognised value never hides answers that were actually given.
    expect(projectScopeFrom("somethingNewer")).toBe("supplyAndInstall");
    expect(projectScopeFrom("")).toBe("supplyAndInstall");
    expect(projectScopeFrom(null)).toBe("supplyAndInstall");
    expect(projectScopeFrom(7)).toBe("supplyAndInstall");

    expect(projectTypeSpec("bathroom")?.key).toBe("bathroom");
    // Every request in production, written before this catalogue existed.
    expect(projectTypeSpec("")).toBeNull();
    expect(projectTypeSpec(null)).toBeNull();
    expect(projectTypeSpec("somethingNewer")).toBeNull();
  });
});

describe("drift against the Dart catalogue", () => {
  const dart = readFileSync(
    join(process.cwd(), "../mobile-app/lib/data/projects/project_schema.dart"),
    "utf8",
  );

  it("type keys match, exactly and in order", () => {
    const dartKeys = [...dart.matchAll(/'(\w+)': ProjectTypeSpec\(/g)].map((m) => m[1]);
    expect(dartKeys.length).toBeGreaterThan(0);
    expect(ALL.map((t) => t.key)).toEqual(dartKeys);
  });

  it("every SpecField key in the mirror exists in the Dart", () => {
    const dartKeys = new Set([...dart.matchAll(/key: '(\w+)'/g)].map((m) => m[1]));
    const tsKeys = new Set<string>();
    for (const t of ALL) for (const f of t.fields) tsKeys.add(f.key);
    for (const block of [PROJECT_COMMON_FIELDS, SITE_FIELDS, TIMELINE_FIELDS,
      EXECUTION_FIELDS, SUPPLY_SCOPE_FIELDS, PROFESSIONAL_FIELDS]) {
      for (const f of block) tsKeys.add(f.key);
    }
    for (const k of tsKeys) {
      expect(dartKeys, `the mirror invented '${k}'`).toContain(k);
    }
  });

  it("the enums match, in order", () => {
    const members = (name: string) => {
      const i = dart.indexOf(`enum ${name} {`);
      const body = dart.slice(dart.indexOf("{", i) + 1, dart.indexOf("}", i));
      return body.split(",").map((m) => m.trim()).filter((m) => /^\w+$/.test(m));
    };
    expect(PROJECT_FAMILIES).toEqual(members("ProjectFamily"));
    expect(PROJECT_SCOPES).toEqual(members("ProjectScope"));
  });

  it("the ceiling matches", () => {
    const intOf = (name: string) =>
      Number(dart.match(new RegExp(`const int ${name} = (\\d+);`))![1]);
    expect(MAX_PROJECT_SPEC_ENTRIES).toBe(intOf("kMaxProjectSpecEntries"));
  });

  it("every type's seeded trades survived the round trip", () => {
    // The one field this generator reads that its siblings do not. A `trades`
    // list that failed to parse would arrive empty or short, and an empty one
    // is a request that fans out to nobody.
    for (const spec of ALL) {
      const decl = dart.slice(dart.indexOf(`'${spec.key}': ProjectTypeSpec(`));
      const block = decl.slice(0, decl.indexOf("\n  ),"));
      const dartTrades = [...block.matchAll(/'([^']+)'/g)]
        .map((m) => m[1])
        .filter((t) => spec.trades.includes(t));
      expect(new Set(dartTrades), `${spec.key}`).toEqual(new Set(spec.trades));
    }
  });

  it("shared blocks were expanded, not left as names", () => {
    // A spread that failed to resolve would leave a form short of its block
    // rather than erroring, so check one composed entirely of shared singletons.
    expect(PROJECT_TYPES.structure.fields.map((f) => f.key)).toContain("landArea");
    expect(PROJECT_TYPES.turnkey.fields.map((f) => f.key)).toContain("finishLevel");
    expect(SITE_FIELDS.length).toBeGreaterThan(5);
    expect(EXECUTION_FIELDS.map((f) => f.key)).toContain("materialsBy");
  });

  it("every scope's group survived the fall-through switch", () => {
    // Three scopes share one `return` in the Dart. A reader that missed the
    // fall-through would leave them undefined, and an undefined group composes
    // no contract block at all — a form that silently stops asking.
    for (const s of PROJECT_SCOPES) {
      expect(["execution", "supply", "professional"], s)
        .toContain(PROJECT_SCOPE_GROUP[s]);
    }
    expect(PROJECT_SCOPE_GROUP.supplyAndInstall).toBe("execution");
    expect(PROJECT_SCOPE_GROUP.maintenanceContract).toBe("execution");
    expect(PROJECT_SCOPE_GROUP.supplyOnly).toBe("supply");
    expect(PROJECT_SCOPE_GROUP.supervision).toBe("professional");
  });

  it("the mirror is exactly what the generator emits from the Dart", () => {
    // The comparisons above read type keys, field keys, the enums, the ceiling, the trades and the section titles.
    // A label, an option, a scope list or an order edited in the Dart and not regenerated passed every one of them
    // (a mutation round on the service types showed it), and the database suite cannot see it either: its seed is
    // generated from this mirror, so a stale mirror gives a stale seed that matches itself. The generator can say
    // whether the committed file is what it would write now. It matters: the server drops, without an error, a choice
    // answer that is not among the options it was seeded with, so a stale seed loses answers quietly.
    const run = spawnSync(
      process.execPath,
      [join(process.cwd(), "../backend/tools/generate_project_schema.mjs"), "--check"],
      { encoding: "utf8" },
    );
    expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);
  });

  it("the section titles came from the Dart, not from the generator", () => {
    const spec = PROJECT_TYPES.bathroom;
    const titles = sectionsFor(spec, "supplyAndInstall").map((s) => s.title);
    const dartTitles = [...dart.matchAll(/title: '([^']*)'/g)].map((m) => m[1]);
    expect(titles).toEqual(dartTitles);
  });
});
