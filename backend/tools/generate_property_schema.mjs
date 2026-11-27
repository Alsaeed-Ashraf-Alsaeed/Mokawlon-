// Compiles the property catalogue from its single source of truth —
// mobile-app/lib/data/properties/property_schema.dart — into the site's
// mirror at webapp/src/lib/generated/propertySchema.ts.
//
// Run:  node backend/tools/generate_property_schema.mjs
//
// ## Why generated rather than written
//
// The same reason the privacy page is (see build_site.mjs): the catalogue is
// forty-plus types with a dozen questions each, the app's form and the site's
// form are both generated FROM it, and a hand-maintained second copy is a
// copy that will eventually disagree — which here means the two halves of one
// product asking different questions about the same villa. Editing the
// catalogue means editing the Dart file and re-running this; the vitest
// drift test (webapp/src/lib/__tests__/property.test.ts) fails the build of
// anyone who forgets.
//
// This is a structural parser for THIS file's shape, not a Dart compiler: it
// understands `const SpecField _x = SpecField(...)`, shared field lists,
// the kPropertyTypes map, and the offer-type switches. If the Dart file
// grows a construct it does not recognise it throws rather than emitting
// something quietly wrong.

import {writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

// The Dart-syntax half of this parser is shared with the marketplace
// catalogue's generator — see backend/tools/lib/dart_catalogue.mjs. What stays here is
// what is specific to THIS catalogue: the names of its enums, the shape of its
// type map, and the ceilings it declares.
import {
  balanced,
  splitArgs,
  parseArgs,
  str,
  num,
  strList,
  parseSpecField,
  collectNamedFields,
  makeFieldListParser,
  stripLineComments,
  collectNamedFieldLists,
  collectNamedEnumLists,
  switchPairs as switchPairsIn,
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
  script: 'backend/tools/generate_property_schema.mjs',
  mirror: 'webapp/src/lib/generated/propertySchema.ts',
  flags: [],
});
const DART = join(ROOT, 'mobile-app/lib/data/properties/property_schema.dart');
// `--out <path>` writes the same file somewhere else. `backend/db/seeds/property-catalogue.mjs` does that to build the
// reference seed's property catalogue straight from the Dart, so the server's catalogue never waits on the site's
// mirror (19 Nov 2026: the seed used to read the mirror, and only the site lane may write under webapp/).
const OUT = outPath(process.argv, join(ROOT, 'webapp/src/lib/generated/propertySchema.ts'));

const src = readDart(DART);

// ------------------------------------------------ resolved from the source

const namedFields = collectNamedFields(src);
// Filled as the lists are read, so a list may spread one declared before it (`..._landLengths`, `..._keyMoneyFields`;
// since 19 Nov 2026 each type lists its own questions and shares blocks this way), as the marketplace generator does.
const namedFieldLists = {};
const parseFieldList = makeFieldListParser(namedFields, namedFieldLists);
collectNamedFieldLists(src, parseFieldList, namedFieldLists);
const namedOfferLists = collectNamedEnumLists(src, 'PropertyOfferType');

// -------------------------------------------------------------- the enums

const groupLabels = switchPairsIn(src, 'enum PropertyGroup', 'PropertyGroup');

const offerSection = src.slice(
    src.indexOf('enum PropertyOfferType'),
    src.indexOf('PropertyOfferType propertyOfferTypeFrom'));
const offerLabel = getterSwitch(offerSection, 'label', 'PropertyOfferType');
const offerExtraLicence =
    getterSwitch(offerSection, 'extraLicenceLabel', 'PropertyOfferType');
const offerPriceUnit =
    fallThroughSwitch(offerSection, 'priceUnitLabel', 'PropertyOfferType');

// `group` returns an enum member rather than a string, so it needs its own
// pattern rather than the shared string walker.
const offerGroupOf = (() => {
  const gi = offerSection.indexOf('get group');
  const body = balanced(offerSection, offerSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  let pending = [];
  for (const line of body.split('\n')) {
    const c = line.match(/case PropertyOfferType\.(\w+):/);
    if (c) { pending.push(c[1]); continue; }
    const r = line.match(/return PropertyOfferGroup\.(\w+);/);
    if (r) { for (const name of pending) pairs[name] = r[1]; pending = []; }
  }
  return pairs;
})();

const offerGroupLabels = (() => {
  const section = src.slice(
      src.indexOf('enum PropertyOfferGroup'),
      src.indexOf('PropertyOfferGroup propertyOfferGroupFrom'));
  return getterSwitch(section, 'label', 'PropertyOfferGroup');
})();

// ---------------------------------------------------------- kPropertyTypes

const types = [];
{
  const mapStart = src.indexOf(
      'const Map<String, PropertyTypeSpec> kPropertyTypes');
  // Comments stripped first, as the field lists' parser does: a type's arguments may explain themselves («No area: a
  // bed has none»), and an apostrophe in a comment would otherwise flip `splitArgs` into a string.
  const mapBody = stripLineComments(balanced(src, src.indexOf('{', mapStart), '{', '}'));
  const re = /'(\w+)': PropertyTypeSpec\(/g;
  let m;
  while ((m = re.exec(mapBody)) !== null) {
    const a = parseArgs(balanced(mapBody, re.lastIndex - 1));
    const fields = a.fields.startsWith('<SpecField>[')
        ? parseFieldList(
            a.fields.slice('<SpecField>['.length, -1))
        : namedFieldLists[a.fields] ??
            (() => { throw new Error(`unknown field list ${a.fields}`); })();
    const offers = a.offerTypes === undefined
        ? Object.keys(offerLabel)
        : (a.offerTypes.startsWith('<PropertyOfferType>[')
            ? splitArgs(a.offerTypes.slice('<PropertyOfferType>['.length, -1))
                .filter(Boolean).map((e) => e.replace('PropertyOfferType.', ''))
            : namedOfferLists[a.offerTypes] ??
                (() => { throw new Error(`unknown offer list ${a.offerTypes}`); })());
    types.push({
      key: m[1],
      label: str(a.label),
      group: a.group.replace('PropertyGroup.', ''),
      fields,
      offerTypes: offers,
    });
  }
  if (!types.length) throw new Error('no types parsed');
}

const commonFields = namedFieldLists.kCommonFields ?? (() => {
  const i = src.indexOf('const List<SpecField> kCommonFields = <SpecField>[');
  return parseFieldList(
      balanced(src, src.indexOf('[', i), '[', ']'));
})();
const rentFields = (() => {
  const i = src.indexOf('const List<SpecField> kRentFields = <SpecField>[');
  return parseFieldList(balanced(src, src.indexOf('[', i), '[', ']'));
})();
// Owner decision Q's PREDICATE, derived from the Dart rather than restated
// here. It was hand-written, which made one rule into two independent
// statements: add a group to the Dart, regenerate, and the mirror would keep
// asking the new group for a condition while the app stopped — with nothing
// reding, because each side's tests assert against their own copy of the list
// (`mokawlon-2f`). Same shape as a drift guard whose oracle is a copy of the
// thing it guards.
//
// The polarity check is not decoration. This parse takes the group NAMES out of
// the body, so a rewrite from `!=` conjunctions to an `==` list would extract
// the same names and silently invert the rule. Refusing the shape it does not
// understand is the difference between a parser and a guess.
const unbuiltGroups = (() => {
  const i = src.indexOf('bool isBuilt(PropertyGroup group) =>');
  if (i < 0) throw new Error('isBuilt not found — the Dart moved');
  const body = src.slice(i, src.indexOf(';', i));
  if (body.includes('==')) {
    throw new Error('isBuilt reads as a positive list; this parser assumes `!=` exclusions');
  }
  const names = [...body.matchAll(/PropertyGroup\.(\w+)/g)].map((m) => m[1]);
  if (!names.length) throw new Error('isBuilt names no groups — the Dart moved');
  return names;
})();

// Owner decision Q: asked only of built types, so it is its own block rather
// than a member of the common one.
const builtFields = (() => {
  const i = src.indexOf('const List<SpecField> kBuiltFields = <SpecField>[');
  if (i < 0) throw new Error('kBuiltFields not found — the Dart moved');
  return parseFieldList(balanced(src, src.indexOf('[', i), '[', ']'));
})();

const rejectReasons = (() => {
  const i = src.indexOf('const List<String> kPropertyRejectReasons = <String>[');
  return splitArgs(balanced(src, src.indexOf('[', i), '[', ']'))
      .filter(Boolean).map(str);
})();

const ceilings = {};
for (const name of ['kMaxPropertyImages', 'kMinPropertyImages',
  'kPropertyDurationDays', 'kMaxSpecEntries']) {
  ceilings[name] = intConst(src, name);
}

// ------------------------------------------------------------------- emit

const offers = Object.keys(offerLabel).map((name) => ({
  key: name,
  label: offerLabel[name],
  group: offerGroupOf[name],
  priceUnitLabel: offerPriceUnit[name] ?? offerPriceUnit.__default__,
  ...(offerExtraLicence[name] ? {extraLicenceLabel: offerExtraLicence[name]} : {}),
}));

const groups = Object.keys(groupLabels).map((name) => ({
  key: name,
  label: groupLabels[name],
}));

const out = `/**
 * The property catalogue, GENERATED from the Flutter source.
 *
 *   node backend/tools/generate_property_schema.mjs
 *
 * Source of truth: mobile-app/lib/data/properties/property_schema.dart.
 * Do not hand-edit — the drift test in src/lib/__tests__/property.test.ts
 * compares this file against the Dart and fails when the two disagree.
 * Keys and option strings are append-only: documents store them verbatim.
 */

export type SpecKind =
  | "integer" | "decimal" | "boolean" | "choice" | "multiChoice" | "text";

export interface SpecField {
  key: string;
  label: string;
  kind: SpecKind;
  options?: string[];
  unit?: string;
  min?: number;
  max?: number;
  required?: boolean;
}

export interface PropertyTypeSpec {
  key: string;
  label: string;
  group: string;
  fields: SpecField[];
  offerTypes: string[];
}

export interface OfferTypeInfo {
  key: string;
  label: string;
  group: "sale" | "rent" | "wanted" | "other";
  priceUnitLabel: string;
  extraLicenceLabel?: string;
}

export const MAX_PROPERTY_IMAGES = ${ceilings.kMaxPropertyImages};
export const MIN_PROPERTY_IMAGES = ${ceilings.kMinPropertyImages};
export const PROPERTY_DURATION_DAYS = ${ceilings.kPropertyDurationDays};
export const MAX_SPEC_ENTRIES = ${ceilings.kMaxSpecEntries};

export const PROPERTY_GROUPS: { key: string; label: string }[] =
  ${JSON.stringify(groups, null, 2)};

export const OFFER_GROUP_LABEL: Record<string, string> =
  ${JSON.stringify(offerGroupLabels, null, 2)};

export const OFFER_TYPES: OfferTypeInfo[] =
  ${JSON.stringify(offers, null, 2)};

export const COMMON_FIELDS: SpecField[] =
  ${JSON.stringify(commonFields, null, 2)};

export const RENT_FIELDS: SpecField[] =
  ${JSON.stringify(rentFields, null, 2)};

export const BUILT_FIELDS: SpecField[] =
  ${JSON.stringify(builtFields, null, 2)};

export const PROPERTY_TYPES: PropertyTypeSpec[] =
  ${JSON.stringify(types, null, 2)};

export const PROPERTY_REJECT_REASONS: string[] =
  ${JSON.stringify(rejectReasons, null, 2)};

export function typeSpec(key: string): PropertyTypeSpec | undefined {
  return PROPERTY_TYPES.find((t) => t.key === key);
}

export function offerInfo(key: string): OfferTypeInfo | undefined {
  return OFFER_TYPES.find((o) => o.key === key);
}

/** Whether a group's types are built structures, and so have a condition. */
export function isBuilt(group: string): boolean {
  return !${JSON.stringify(unbuiltGroups)}.includes(group);
}

/** Every question the form asks for a type under an offer, in order. */
export function fieldsFor(spec: PropertyTypeSpec, offerKey: string): SpecField[] {
  const offer = offerInfo(offerKey);
  return [
    ...spec.fields,
    ...(isBuilt(spec.group) ? BUILT_FIELDS : []),
    ...COMMON_FIELDS,
    ...(offer?.group === "rent" ? RENT_FIELDS : []),
  ];
}
`;

writeFileSync(OUT, out);
console.log(`propertySchema.ts: ${types.length} types, ${offers.length} offers, ` +
    `${Object.keys(namedFields).length} shared fields -> ${OUT}`);
