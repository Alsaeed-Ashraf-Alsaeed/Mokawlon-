// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Compiles the project catalogue from its single source of truth —
// mobile-app/lib/data/projects/project_schema.dart — into the site's mirror at
// webapp/src/lib/generated/projectSchema.ts.
//
// Run:  node backend/tools/generate_project_schema.mjs           (writes the mirror)
//       node backend/tools/generate_project_schema.mjs --check   (writes nothing; exits 1 if the mirror is stale)
//
// ## Why generated rather than written
//
// The same reason the property and marketplace catalogues are: a long list of
// project types with up to thirty-five questions each, two forms generated FROM them,
// and a hand-maintained second copy is a copy that will eventually disagree —
// which here means the phone and the browser asking a customer different
// questions about the same bathroom. Editing the catalogue means editing the
// Dart and re-running this; the vitest drift test
// (webapp/src/lib/__tests__/project.test.ts) fails the build of anyone who
// forgets.
//
// This is a structural parser for THIS file's shape, not a Dart compiler. The
// Dart-syntax half is shared with the other two generators — see
// backend/tools/lib/dart_catalogue.mjs. What stays here is what is specific to THIS
// catalogue: its enums, the shape of its type map, its `trades` lists, and the
// two-axis composition. If the Dart grows a construct this does not recognise
// it throws rather than emitting something quietly wrong — a silently dropped
// question is a form that stops asking something and nobody notices.

import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  balanced,
  splitArgs,
  parseArgs,
  str,
  strList,
  collectNamedStringLists,
  collectNamedFields,
  makeFieldListParser,
  collectNamedFieldLists,
  collectNamedEnumLists,
  getterSwitch,
  intConst,
  readDart,
  outPath,
  refuseUnknownArguments,
} from './lib/dart_catalogue.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// An argument this script does not know is refused (usage, exit 2) before anything is read or written: it writes the paused site's mirror when it is run, so a mistyped flag must not.
refuseUnknownArguments(process.argv, {
  script: 'backend/tools/generate_project_schema.mjs',
  mirror: 'webapp/src/lib/generated/projectSchema.ts',
  flags: [['--check', 'write nothing; exit 1 if the mirror is stale']],
});
const DART = join(ROOT, 'mobile-app/lib/data/projects/project_schema.dart');
// `--out <file>` writes somewhere else: the reference seed reads the catalogue from the Dart through this generator
// (backend/db/seeds/project-catalogue.mjs), so the server's catalogue never waits on the site's mirror.
const OUT = outPath(process.argv, join(ROOT, 'webapp/src/lib/generated/projectSchema.ts'));

const src = readDart(DART);

// ------------------------------------------------ resolved from the source

// The project catalogue carries each question's form copy — `hint`, and `whenTrue` for a follow-up — to the site.
const EXTRAS = {extras: true};
const namedStringLists = collectNamedStringLists(src);
const namedFields = collectNamedFields(src, namedStringLists, EXTRAS);
// One object, shared: the parser resolves a spread out of the same map the
// collector is filling, so a list may spread one declared above it.
const namedLists = {};
const parseFieldList =
    makeFieldListParser(namedFields, namedLists, namedStringLists, EXTRAS);
collectNamedFieldLists(src, parseFieldList, namedLists);
const namedScopeLists = collectNamedEnumLists(src, 'ProjectScope');

// -------------------------------------------------------------- the enums

/**
 * The text of one `extension` block, from its declaration to the next banner.
 *
 * The terminator is searched for AFTER the marker, not from the top of the
 * file — see the note in the marketplace generator, which learned this the
 * hard way.
 */
const section = (marker, until) => {
  const from = src.indexOf(marker);
  if (from < 0) throw new Error(`section not found: ${marker}`);
  const to = src.indexOf(until, from + marker.length);
  return src.slice(from, to < 0 ? src.length : to);
};

/** The enum's members, in declaration order. */
function enumMembers(name) {
  const i = src.indexOf(`enum ${name} {`);
  if (i < 0) throw new Error(`no enum ${name}`);
  return balanced(src, src.indexOf('{', i), '{', '}')
      .split(',')
      .map((m) => m.trim())
      .filter((m) => /^\w+$/.test(m));
}

const familySection = section('extension ProjectFamilyLabel', '// ------');
const familyLabels = getterSwitch(familySection, 'label', 'ProjectFamily');
const familyHints = getterSwitch(familySection, 'hint', 'ProjectFamily');

const scopeSection = section('extension ProjectScopeInfo', '/// Reads a stored');
const scopeLabels = getterSwitch(scopeSection, 'label', 'ProjectScope');
const scopeHints = getterSwitch(scopeSection, 'hint', 'ProjectScope');

// `group` returns an enum member rather than a string, and its cases fall
// through in blocks — the three execution scopes share one `return`. The
// shared `fallThroughSwitch` only reads string returns, so this reads members.
const scopeGroupOf = (() => {
  const gi = scopeSection.indexOf('get group');
  if (gi < 0) throw new Error('no getter group on ProjectScopeInfo');
  const body = balanced(scopeSection, scopeSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  let pending = [];
  for (const line of body.split('\n')) {
    const c = line.match(/case ProjectScope\.(\w+):/);
    if (c) { pending.push(c[1]); continue; }
    const r = line.match(/return ProjectScopeGroup\.(\w+);/);
    if (r) { for (const k of pending) pairs[k] = r[1]; pending = []; }
  }
  return pairs;
})();

const allScopes = enumMembers('ProjectScope');
const allFamilies = enumMembers('ProjectFamily');
const allScopeGroups = enumMembers('ProjectScopeGroup');

// Every scope must have landed in exactly one group. A scope the switch missed
// would reach the site with `undefined` as its group and compose no contract
// block at all — a form that silently stops asking about materials.
for (const s of allScopes) {
  if (!scopeGroupOf[s]) throw new Error(`scope ${s} has no group`);
  if (!scopeLabels[s]) throw new Error(`scope ${s} has no label`);
  if (!scopeHints[s]) throw new Error(`scope ${s} has no hint`);
}
for (const f of allFamilies) {
  if (!familyLabels[f]) throw new Error(`family ${f} has no label`);
  if (!familyHints[f]) throw new Error(`family ${f} has no hint`);
}

/** A `List<String>` argument: an inline `<String>[…]`, or the name of a `const List<String>` declared in the file. */
const stringListArg = (raw, what) => {
  if (raw.startsWith('<String>[') || raw.startsWith('[')) return strList(raw.replace(/^<String>/, ''));
  return namedStringLists[raw] ?? (() => { throw new Error(`unknown string list ${raw} (${what})`); })();
};

// ----------------------------------------------------------- kProjectTypes

const types = [];
{
  const mapStart =
      src.indexOf('const Map<String, ProjectTypeSpec> kProjectTypes');
  if (mapStart < 0) throw new Error('kProjectTypes not found');
  const mapBody = balanced(src, src.indexOf('{', mapStart), '{', '}');
  const re = /'(\w+)': ProjectTypeSpec\(/g;
  let m;
  while ((m = re.exec(mapBody)) !== null) {
    const a = parseArgs(balanced(mapBody, re.lastIndex - 1));

    const fields = a.fields.startsWith('<SpecField>[')
        ? parseFieldList(a.fields.slice('<SpecField>['.length, -1))
        : namedLists[a.fields] ??
            (() => { throw new Error(`unknown field list ${a.fields}`); })();

    // Absent means every scope. Unlike the marketplace's `units`, an absent
    // `trades` is an ERROR rather than a default: a type that fans out to
    // nobody is a request published into an empty room, and `parseArgs` would
    // hand back `undefined` for it in silence.
    if (a.trades === undefined) {
      throw new Error(`${m[1]} declares no trades`);
    }
    const trades = strList(a.trades.replace(/^<String>/, ''));
    if (!trades.length) throw new Error(`${m[1]} declares no trades`);

    const scopes = a.scopes === undefined
        ? allScopes
        : (a.scopes.startsWith('<ProjectScope>[')
            ? splitArgs(a.scopes.slice('<ProjectScope>['.length, -1))
                .filter(Boolean)
                .map((e) => e.replace('ProjectScope.', ''))
            : namedScopeLists[a.scopes] ??
                (() => {
                  throw new Error(`unknown scope list ${a.scopes}`);
                })());

    // The form copy and the composition of a type (20 Nov 2026). `hint` is required in the Dart, so its absence here
    // is a parse that went wrong, not a type without one.
    if (a.hint === undefined) throw new Error(`${m[1]} declares no hint`);
    const offered = a.offered === undefined ? true
        : (a.offered === 'true' || a.offered === 'false')
            ? a.offered === 'true'
            : (() => { throw new Error(`${m[1]}: offered is not a literal bool`); })();

    types.push({
      key: m[1],
      label: str(a.label),
      family: a.family.replace('ProjectFamily.', ''),
      hint: str(a.hint),
      fields,
      trades,
      scopes,
      shared: a.shared === undefined ? null : stringListArg(a.shared, `${m[1]}.shared`),
      offered,
      keywords: a.keywords === undefined ? [] : stringListArg(a.keywords, `${m[1]}.keywords`),
    });
  }
  if (!types.length) throw new Error('no types parsed');
}

// --------------------------------------------------------- shared blocks

const blockOf = (name) => namedLists[name] ??
    (() => { throw new Error(`missing block ${name}`); })();

const commonFields = blockOf('kProjectCommonFields');
const siteFields = blockOf('kSiteFields');
const timelineFields = blockOf('kTimelineFields');
const executionFields = blockOf('kExecutionFields');
const supplyScopeFields = blockOf('kSupplyScopeFields');
const professionalFields = blockOf('kProfessionalFields');

const maxSpecEntries = intConst(src, 'kMaxProjectSpecEntries');

// The contracts whose own words say who supplies the materials, so the contract step does not ask «توريد المواد» under
// them (`kScopesNamingTheSupplier` and `_answeredByTheScope` in the Dart; pathwalk F05, 22 Nov 2026). Read, not retyped,
// and checked: a scope that is not one, or a block that lost the question, would leave the two forms asking different
// things.
const scopesNamingTheSupplier = namedScopeLists.kScopesNamingTheSupplier ??
    (() => { throw new Error('kScopesNamingTheSupplier not found'); })();
for (const s of scopesNamingTheSupplier) {
  if (!allScopes.includes(s)) throw new Error(`kScopesNamingTheSupplier names ${s}, which is no scope`);
}
if (!executionFields.some((f) => f.key === 'materialsBy')) {
  throw new Error('kExecutionFields no longer asks materialsBy, which kScopesNamingTheSupplier leaves out');
}

// A type's `shared` names questions of the shared blocks. A key that is in none of them would silently ask nothing —
// a typo that drops a question from every form of that type — so it stops the build instead.
{
  const sharedKeys = new Set([commonFields, siteFields, timelineFields, executionFields, supplyScopeFields,
                              professionalFields].flat().map((f) => f.key));
  for (const t of types) {
    for (const k of t.shared ?? []) {
      if (!sharedKeys.has(k)) throw new Error(`${t.key}.shared names ${k}, which no shared block asks`);
    }
  }
}

// The section titles and hints, read from the Dart rather than retyped, so a reworded heading moves on both sides at
// once.
const {sectionTitles, sectionHints} = (() => {
  const i = src.indexOf('List<SpecSection> sectionsFor(');
  if (i < 0) throw new Error('sectionsFor not found');
  const body = balanced(src, src.indexOf('{', i), '{', '}');
  const titles = [...body.matchAll(/title: '([^']*)'/g)].map((t) => t[1]);
  const hints = [...body.matchAll(/hint: '([^']*)'/g)].map((t) => t[1]);
  if (titles.length !== 4) {
    throw new Error(`expected 4 section titles, read ${titles.length}`);
  }
  if (hints.length !== 4) {
    throw new Error(`expected 4 section hints, read ${hints.length}`);
  }
  return {sectionTitles: titles, sectionHints: hints};
})();

// ------------------------------------------------------------- emit the TS

const json = (v) => JSON.stringify(v, null, 2);

const out = `// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * GENERATED — do not edit by hand.
 *
 * Source: \`mobile-app/lib/data/projects/project_schema.dart\`
 * Regenerate: \`node backend/tools/generate_project_schema.mjs\`
 *
 * Edit the Dart catalogue and re-run the generator in the same session. The
 * drift test (\`src/lib/__tests__/project.test.ts\`) re-reads the Dart off disk
 * and fails if these two disagree — because a phone and a browser asking a
 * customer different questions about the same bathroom is the failure this
 * whole arrangement exists to prevent.
 */
import type { SpecField as BaseSpecField } from "@/lib/generated/propertySchema";

/** A question, with its form copy: the line drawn under it, and the yes/no question it follows, if any. */
export interface SpecField extends BaseSpecField {
  hint?: string;
  whenTrue?: string;
}

export type ProjectFamily = ${allFamilies.map((f) => `"${f}"`).join(' | ')};
export type ProjectScope = ${allScopes.map((s) => `"${s}"`).join(' | ')};
export type ProjectScopeGroup = ${allScopeGroups.map((g) => `"${g}"`).join(' | ')};

export interface ProjectTypeSpec {
  key: string;
  label: string;
  family: ProjectFamily;
  /** The line under the choice: what this service covers. */
  hint: string;
  fields: SpecField[];
  /** Seeds the trade picker; the key \`onAskedServiceCreated\` fans out on. */
  trades: string[];
  scopes: ProjectScope[];
  /** The shared questions this type asks, by key; null asks every one. Mirrors \`ProjectTypeSpec.shared\`. */
  shared: string[] | null;
  /** False for a type the form no longer offers; its projects still read. */
  offered: boolean;
  /** Other words a customer might search for this service by. */
  keywords: string[];
}

export interface SpecSection {
  title: string;
  /** The line under the heading. */
  hint: string;
  fields: SpecField[];
}

/** KEEP IN SYNC with \`firestore.rules\` — it can size this map, never read it. */
export const MAX_PROJECT_SPEC_ENTRIES = ${maxSpecEntries};

export const PROJECT_FAMILIES: ProjectFamily[] = ${json(allFamilies)};

export const PROJECT_FAMILY_LABEL: Record<ProjectFamily, string> = ${
  json(Object.fromEntries(allFamilies.map((f) => [f, familyLabels[f]])))};

export const PROJECT_FAMILY_HINT: Record<ProjectFamily, string> = ${
  json(Object.fromEntries(allFamilies.map((f) => [f, familyHints[f]])))};

export const PROJECT_SCOPES: ProjectScope[] = ${json(allScopes)};

export const PROJECT_SCOPE_LABEL: Record<ProjectScope, string> = ${
  json(Object.fromEntries(allScopes.map((s) => [s, scopeLabels[s]])))};

export const PROJECT_SCOPE_HINT: Record<ProjectScope, string> = ${
  json(Object.fromEntries(allScopes.map((s) => [s, scopeHints[s]])))};

export const PROJECT_SCOPE_GROUP: Record<ProjectScope, ProjectScopeGroup> = ${
  json(Object.fromEntries(allScopes.map((s) => [s, scopeGroupOf[s]])))};

/** The contracts whose own words say who supplies the materials: «توريد المواد» is not asked under them. Mirrors \`kScopesNamingTheSupplier\`. */
export const SCOPES_NAMING_THE_SUPPLIER: ProjectScope[] = ${json(scopesNamingTheSupplier)};

export const PROJECT_COMMON_FIELDS: SpecField[] = ${json(commonFields)};

export const SITE_FIELDS: SpecField[] = ${json(siteFields)};

export const TIMELINE_FIELDS: SpecField[] = ${json(timelineFields)};

export const EXECUTION_FIELDS: SpecField[] = ${json(executionFields)};

export const SUPPLY_SCOPE_FIELDS: SpecField[] = ${json(supplyScopeFields)};

export const PROFESSIONAL_FIELDS: SpecField[] = ${json(professionalFields)};

export const PROJECT_TYPES: Record<string, ProjectTypeSpec> = ${
  json(Object.fromEntries(types.map((t) => [t.key, t])))};

/**
 * Reads a stored scope, degrading to the one whose questions are the superset —
 * so an unrecognised value never hides answers that were actually given.
 */
export function projectScopeFrom(value: unknown): ProjectScope {
  const raw = typeof value === "string" ? value.trim() : "";
  return (PROJECT_SCOPES as string[]).includes(raw)
    ? (raw as ProjectScope)
    : "supplyAndInstall";
}

/** One type by its stored key, or null for a legacy request or a newer build. */
export function projectTypeSpec(key: unknown): ProjectTypeSpec | null {
  return typeof key === "string" ? PROJECT_TYPES[key] ?? null : null;
}

/** The types filed under one family, in catalogue order. */
export function typesInFamily(family: ProjectFamily): ProjectTypeSpec[] {
  return Object.values(PROJECT_TYPES).filter((t) => t.family === family);
}

/** The types the form offers in one family: \`typesInFamily\` without the retired ones. Mirrors \`offeredTypesInFamily\`. */
export function offeredTypesInFamily(family: ProjectFamily): ProjectTypeSpec[] {
  return typesInFamily(family).filter((t) => t.offered);
}

/** \`block\` cut to the questions \`spec\` asks of it, in the block's own order. Mirrors \`sharedFieldsOf\`. */
export function sharedFieldsOf(spec: ProjectTypeSpec, block: SpecField[]): SpecField[] {
  const keys = spec.shared;
  return keys === null ? block : block.filter((f) => keys.includes(f.key));
}

/** Which contract block applies. Mirrors \`_contractFieldsFor\` in the Dart. */
function contractFieldsFor(scope: ProjectScope): SpecField[] {
  switch (PROJECT_SCOPE_GROUP[scope]) {
    case "execution":
      return EXECUTION_FIELDS;
    case "supply":
      return SUPPLY_SCOPE_FIELDS;
    case "professional":
      return PROFESSIONAL_FIELDS;
  }
}

/** Every question this project must answer, grouped. Mirrors \`sectionsFor\`. */
export function sectionsFor(
  spec: ProjectTypeSpec,
  scope: ProjectScope,
): SpecSection[] {
  return [
    { title: ${JSON.stringify(sectionTitles[0])}, hint: ${JSON.stringify(sectionHints[0])},
      fields: [...spec.fields, ...sharedFieldsOf(spec, PROJECT_COMMON_FIELDS)] },
    { title: ${JSON.stringify(sectionTitles[1])}, hint: ${JSON.stringify(sectionHints[1])},
      fields: sharedFieldsOf(spec, SITE_FIELDS) },
    { title: ${JSON.stringify(sectionTitles[2])}, hint: ${JSON.stringify(sectionHints[2])},
      fields: sharedFieldsOf(spec, TIMELINE_FIELDS) },
    { title: ${JSON.stringify(sectionTitles[3])}, hint: ${JSON.stringify(sectionHints[3])},
      fields: sharedFieldsOf(spec, contractFieldsFor(scope)).filter((f) => !answeredByTheScope(f, scope)) },
  ];
}

/** Whether \`scope\` already answers \`field\`. Mirrors \`_answeredByTheScope\`. */
function answeredByTheScope(field: SpecField, scope: ProjectScope): boolean {
  return field.key === "materialsBy" && SCOPES_NAMING_THE_SUPPLIER.includes(scope);
}

/**
 * Every question, flat — \`sectionsFor\` flattened, exactly as the Dart defines
 * it, so the two can never disagree about what a form asks.
 */
export function fieldsFor(
  spec: ProjectTypeSpec,
  scope: ProjectScope,
): SpecField[] {
  return sectionsFor(spec, scope).flatMap((s) => s.fields);
}
`;

// `--check` compares instead of writing, and exits 1 when the committed mirror is not what this run would write. The
// vitest drift test (webapp/src/lib/__tests__/project.test.ts) runs it, so a label, an option, a scope list or an
// order edited in the Dart and not regenerated fails the build; the key-by-key comparisons there cannot see those.
if (process.argv.includes('--check')) {
  if (readFileSync(OUT, 'utf8') !== out) {
    console.error('projectSchema.ts is stale: run `node backend/tools/generate_project_schema.mjs` and commit the result');
    process.exit(1);
  }
  console.log('projectSchema.ts is current');
} else {
  writeFileSync(OUT, out);
  console.log(
      `projectSchema.ts: ${types.length} types, ` +
      `${Object.keys(namedFields).length} named fields, ` +
      `max ${maxSpecEntries} spec entries`);
}
