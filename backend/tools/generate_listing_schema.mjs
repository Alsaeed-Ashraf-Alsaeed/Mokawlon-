// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Compiles the marketplace catalogue from its single source of truth —
// mobile-app/lib/data/marketplace/listing_schema.dart — into the site's mirror
// at webapp/src/lib/generated/listingSchema.ts.
//
// Run:  node backend/tools/generate_listing_schema.mjs [--out <path>]
//
// `--out <path>` writes the same file somewhere else, as the property generator does. The reference seed
// (`backend/db/seeds/listing-catalogue.mjs`) builds its goods catalogue that way, straight from the Dart into a
// temporary file, so the server's catalogue never waits on the site's mirror (only the site lane writes under webapp/).
//
// The sibling of generate_property_schema.mjs, and the Dart-reading half is
// shared with it (backend/tools/lib/dart_catalogue.mjs). What differs is what this
// catalogue has that the property one does not: a FAMILY above the group, five
// conditional question blocks instead of two, and per-type sale units.
//
// Like its sibling, this is a structural parser for THIS file's shape, not a
// Dart compiler. It throws rather than emitting something quietly wrong — the
// output is committed, and a silently-dropped question is a form that stops
// asking something and nobody notices.

import {writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  balanced,
  splitArgs,
  parseArgs,
  str,
  strList,
  collectNamedFields,
  collectNamedStringLists,
  makeFieldListParser,
  collectNamedFieldLists,
  collectNamedEnumLists,
  getterSwitch,
  fallThroughSwitch,
  intConst,
  readDart,
  outPath,
  refuseUnknownArguments,
} from './lib/dart_catalogue.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// An argument this script does not know is refused (usage, exit 2) before anything is read or written: it writes the paused site's mirror when it is run, so a mistyped flag must not.
refuseUnknownArguments(process.argv, {
  script: 'backend/tools/generate_listing_schema.mjs',
  mirror: 'webapp/src/lib/generated/listingSchema.ts',
  flags: [],
});
const DART = join(ROOT, 'mobile-app/lib/data/marketplace/listing_schema.dart');
const OUT = outPath(process.argv, join(ROOT, 'webapp/src/lib/generated/listingSchema.ts'));

const src = readDart(DART);

// ------------------------------------------------ resolved from the source

// A question's form copy — `hint`, and `whenTrue` for a follow-up — is carried when the Dart declares one, as the
// project generator does. Every goods question now declares a hint (batch B5's two, then B8a to B8d: the types' own
// questions, the machine block, the five shared blocks and the «أخرى» types), so the mirror this generator writes carries
// them once the site lane regenerates it. A mode that words a hint for itself (a wish's «الحالة المقبولة», a hire's «التوفر»)
// does it in the form's plan, which this generator does not read. The reference
// seed (`seeds/listing-catalogue.mjs` runs this generator with `--out`) writes `spec_fields` rows with no hint, so a
// hint changes no row of it. This file is not touched either way.
const EXTRAS = {extras: true};
const namedStringLists = collectNamedStringLists(src);
const namedFields = collectNamedFields(src, namedStringLists, EXTRAS);
// One object, shared: the parser resolves `..._bagGoodsFields` out of the same
// map the collector is filling, so a list may spread one declared above it.
const namedLists = {};
const parseFieldList =
    makeFieldListParser(namedFields, namedLists, namedStringLists, EXTRAS);
collectNamedFieldLists(src, parseFieldList, namedLists);
const namedOfferLists = collectNamedEnumLists(src, 'ListingOfferType');

// -------------------------------------------------------------- the enums
//
// The getters live in `extension X on Enum { ... }` blocks rather than in the
// enum body, which is the modern Dart idiom and the one this catalogue uses.
// `getterSwitch` finds a getter by name inside whatever section it is handed,
// so the only thing that changes is where the section starts.

/**
 * The text of one `extension` block, from its declaration to the next banner.
 *
 * The terminator is searched for AFTER the marker, not from the top of the
 * file — the first draft did the latter and every section came back empty,
 * which surfaced as "no getter label" rather than as anything about slicing.
 */
const section = (marker, until) => {
  const from = src.indexOf(marker);
  if (from < 0) throw new Error(`section not found: ${marker}`);
  const to = src.indexOf(until, from + marker.length);
  return src.slice(from, to < 0 ? src.length : to);
};

const familyLabels = getterSwitch(
    section('extension ListingFamilyLabel', '// ------'),
    'label', 'ListingFamily');

const groupSection = section('extension ListingGroupInfo', '// ------');
const groupLabels = getterSwitch(groupSection, 'label', 'ListingGroup');
// `family` returns an enum member, and its cases fall through in blocks — the
// five equipment groups share one `return`. A `default:` carries the rest.
const groupFamily = (() => {
  const gi = groupSection.indexOf('get family');
  const body = balanced(groupSection, groupSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  let pending = [];
  for (const line of body.split('\n')) {
    const c = line.match(/case ListingGroup\.(\w+):/);
    if (c) { pending.push(c[1]); continue; }
    if (/^\s*default:/.test(line)) { pending.push('__default__'); continue; }
    const r = line.match(/return ListingFamily\.(\w+);/);
    if (r) { for (const k of pending) pairs[k] = r[1]; pending = []; }
  }
  return pairs;
})();

const offerGroupLabels = getterSwitch(
    section('extension ListingOfferGroupLabel', '// ------'),
    'label', 'ListingOfferGroup');

const offerSection = section('extension ListingOfferTypeInfo', '// ------');
const offerLabel = getterSwitch(offerSection, 'label', 'ListingOfferType');
const offerPriceUnit =
    fallThroughSwitch(offerSection, 'priceUnitLabel', 'ListingOfferType');
const offerGroupOf = (() => {
  const gi = offerSection.indexOf('get group');
  const body = balanced(offerSection, offerSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  let pending = [];
  for (const line of body.split('\n')) {
    const c = line.match(/case ListingOfferType\.(\w+):/);
    if (c) { pending.push(c[1]); continue; }
    const r = line.match(/return ListingOfferGroup\.(\w+);/);
    if (r) { for (const k of pending) pairs[k] = r[1]; pending = []; }
  }
  return pairs;
})();

/** The enum's members, in declaration order. */
function enumMembers(name) {
  const i = src.indexOf(`enum ${name} {`);
  if (i < 0) throw new Error(`no enum ${name}`);
  return balanced(src, src.indexOf('{', i), '{', '}')
      .split(',')
      .map((m) => m.trim())
      .filter((m) => /^\w+$/.test(m));
}

// ----------------------------------------------------------- kListingTypes

const defaultUnits = namedStringLists.kListingUnits ??
    (() => { throw new Error('kListingUnits not found'); })();

const allOffers = enumMembers('ListingOfferType');

const types = [];
{
  const mapStart = src.indexOf(
      'const Map<String, ListingTypeSpec> kListingTypes');
  if (mapStart < 0) throw new Error('kListingTypes not found');
  const mapBody = balanced(src, src.indexOf('{', mapStart), '{', '}');
  const re = /'(\w+)': ListingTypeSpec\(/g;
  let m;
  while ((m = re.exec(mapBody)) !== null) {
    const a = parseArgs(balanced(mapBody, re.lastIndex - 1));

    const fields = a.fields.startsWith('<SpecField>[')
        ? parseFieldList(a.fields.slice('<SpecField>['.length, -1))
        : namedLists[a.fields] ??
            (() => { throw new Error(`unknown field list ${a.fields}`); })();

    // A type that names no offers is offered the four a rentable type has (`_rentableOffers`, goods plan §2.2), not every member of
    // the enum: the old keys are never offered, and the seed holds no pair that nobody decided.
    const offerTypes = a.offerTypes === undefined
        ? (namedOfferLists._rentableOffers ??
            (() => { throw new Error('_rentableOffers not found'); })())
        : (a.offerTypes.startsWith('<ListingOfferType>[')
            ? splitArgs(a.offerTypes.slice('<ListingOfferType>['.length, -1))
                .filter(Boolean)
                .map((e) => e.replace('ListingOfferType.', ''))
            : namedOfferLists[a.offerTypes] ??
                (() => {
                  throw new Error(`unknown offer list ${a.offerTypes}`);
                })());

    // `units` narrows what the form offers — cement in أكياس, rebar in أطنان.
    // Absent means the type has not been narrowed and takes the full list.
    // A named list (`_otherMaterialUnits`) is resolved the way a question's options are.
    const units = a.units === undefined
        ? defaultUnits
        : (a.units.startsWith('<String>')
            ? strList(a.units.replace(/^<String>/, ''))
            : namedStringLists[a.units] ??
                (() => { throw new Error(`unknown unit list ${a.units}`); })());

    types.push({
      key: m[1],
      label: str(a.label),
      group: a.group.replace('ListingGroup.', ''),
      fields,
      units,
      offerTypes,
    });
  }
  if (!types.length) throw new Error('no types parsed');
}

const blockOf = (name) => namedLists[name] ??
    parseFieldList(balanced(
        src, src.indexOf('[', src.indexOf(`const List<SpecField> ${name}`)),
        '[', ']'));

const commonFields = blockOf('kCommonFields');
const unitFields = blockOf('kUnitFields');
const machineFields = blockOf('kMachineFields');
const supplyFields = blockOf('kSupplyFields');
const rentFields = blockOf('kRentFields');
const wantedFields = blockOf('kWantedFields');

const rejectReasons = strList(balanced(
    src, src.indexOf('[', src.indexOf(
        'const List<String> kListingRejectReasons')), '[', ']')
    .replace(/^/, '[').replace(/$/, ']'));

const ceilings = {};
for (const name of ['kMaxListingImages', 'kMinListingImages',
  'kListingDurationDays', 'kMaxSpecEntries']) {
  ceilings[name] = intConst(src, name);
}

const groups = enumMembers('ListingGroup').map((name) => ({
  key: name,
  label: groupLabels[name],
  family: groupFamily[name] ?? groupFamily.__default__,
}));

const offers = allOffers.map((name) => ({
  key: name,
  label: offerLabel[name],
  group: offerGroupOf[name],
  priceUnitLabel: offerPriceUnit[name] ?? offerPriceUnit.__default__,
}));

// ------------------------------------------------------------- emit the TS

const json = (v) => JSON.stringify(v, null, 2);

// The interface names `hint` and `whenTrue` only when some question carries them, so a catalogue that declares none
// emits exactly the file it always did, and one that does stays valid TypeScript (an object literal with a key its
// type does not name is an error).
const everyField = [
  ...commonFields, ...unitFields, ...machineFields, ...supplyFields,
  ...rentFields, ...wantedFields, ...types.flatMap((t) => t.fields),
];
const copyLines = ['hint', 'whenTrue']
    .filter((k) => everyField.some((f) => f[k] !== undefined))
    .map((k) => `  ${k}?: string;\n`).join('');

const out = `// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GENERATED — do not edit.
//
// Source:    mobile-app/lib/data/marketplace/listing_schema.dart
// Generator: backend/tools/generate_listing_schema.mjs
// Pinned by: src/lib/__tests__/listing.test.ts
//
// Edit the Dart catalogue and re-run the generator in the same session. The
// drift test re-reads the Dart off disk and fails if these two disagree.

export type SpecKind =
  | "integer"
  | "decimal"
  | "boolean"
  | "choice"
  | "multiChoice"
  | "text";

export interface SpecField {
  key: string;
  label: string;
  kind: SpecKind;
  options?: string[];
  unit?: string;
  min?: number;
  max?: number;
  required?: boolean;
${copyLines}}

/** materials | equipment | tools | spareParts — decides the question block. */
export type ListingFamily = ${
    Object.keys(familyLabels).map((k) => `"${k}"`).join(' | ')};

export type ListingOfferGroupKey = ${
    Object.keys(offerGroupLabels).map((k) => `"${k}"`).join(' | ')};

export interface ListingGroupInfo {
  key: string;
  label: string;
  family: ListingFamily;
}

export interface ListingOfferInfo {
  key: string;
  label: string;
  group: ListingOfferGroupKey;
  priceUnitLabel: string;
}

export interface ListingTypeSpec {
  key: string;
  label: string;
  group: string;
  fields: SpecField[];
  /** The units this type is actually sold in. */
  units: string[];
  offerTypes: string[];
}

export const MAX_LISTING_IMAGES = ${ceilings.kMaxListingImages};
export const MIN_LISTING_IMAGES = ${ceilings.kMinListingImages};
export const LISTING_DURATION_DAYS = ${ceilings.kListingDurationDays};
export const MAX_SPEC_ENTRIES = ${ceilings.kMaxSpecEntries};

export const LISTING_FAMILY_LABEL: Record<string, string> =
  ${json(familyLabels)};

export const OFFER_GROUP_LABEL: Record<string, string> =
  ${json(offerGroupLabels)};

export const LISTING_GROUPS: ListingGroupInfo[] =
  ${json(groups)};

export const LISTING_OFFERS: ListingOfferInfo[] =
  ${json(offers)};

export const LISTING_UNITS: string[] =
  ${json(defaultUnits)};

/** Asked of every listing, whatever it is and however it is offered. */
export const COMMON_FIELDS: SpecField[] =
  ${json(commonFields)};

/** Things counted in units — every family except equipment. */
export const UNIT_FIELDS: SpecField[] =
  ${json(unitFields)};

/** Things described as machines — the equipment family only. */
export const MACHINE_FIELDS: SpecField[] =
  ${json(machineFields)};

/** Asked when the listing offers something — never of a مطلوب post. */
export const SUPPLY_FIELDS: SpecField[] =
  ${json(supplyFields)};

export const RENT_FIELDS: SpecField[] =
  ${json(rentFields)};

export const WANTED_FIELDS: SpecField[] =
  ${json(wantedFields)};

export const LISTING_TYPES: ListingTypeSpec[] =
  ${json(types)};

export const LISTING_REJECT_REASONS: string[] =
  ${json(rejectReasons)};

// ------------------------------------------------------------------ lookup

export function typeSpec(key: string | undefined | null):
    ListingTypeSpec | undefined {
  if (!key) return undefined;
  return LISTING_TYPES.find((t) => t.key === key);
}

export function offerInfo(key: string | undefined | null):
    ListingOfferInfo | undefined {
  if (!key) return undefined;
  return LISTING_OFFERS.find((o) => o.key === key);
}

export function groupInfo(key: string | undefined | null):
    ListingGroupInfo | undefined {
  if (!key) return undefined;
  return LISTING_GROUPS.find((g) => g.key === key);
}

export function typesInGroup(group: string): ListingTypeSpec[] {
  return LISTING_TYPES.filter((t) => t.group === group);
}

export function groupsInFamily(family: ListingFamily): ListingGroupInfo[] {
  return LISTING_GROUPS.filter((g) => g.family === family);
}

/**
 * Every question this type, under this offer, must answer.
 *
 * Mirrors \`fieldsFor\` in the Dart catalogue exactly, and composes on two axes
 * rather than one: the family decides whether the thing is counted in units or
 * described as a machine, and the offer group decides whether it is being
 * supplied, hired, or asked for.
 */
export function fieldsFor(
  spec: ListingTypeSpec,
  offerKey: string,
): SpecField[] {
  const family = groupInfo(spec.group)?.family ?? "materials";
  const group = offerInfo(offerKey)?.group ?? "sale";
  return [
    ...spec.fields,
    ...COMMON_FIELDS,
    ...(family === "equipment" ? MACHINE_FIELDS : UNIT_FIELDS),
    ...(group !== "wanted" ? SUPPLY_FIELDS : []),
    ...(group === "rent" ? RENT_FIELDS : []),
    ...(group === "wanted" ? WANTED_FIELDS : []),
  ];
}
`;

writeFileSync(OUT, out);
console.log(
    `listingSchema.ts: ${types.length} types, ${groups.length} groups, ` +
    `${offers.length} offers, ${Object.keys(namedFields).length} shared ` +
    `fields -> ${OUT}`);
