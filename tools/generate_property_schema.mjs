// Compiles the property catalogue from its single source of truth —
// mobile-app/lib/data/properties/property_schema.dart — into the site's
// mirror at webapp/src/lib/generated/propertySchema.ts.
//
// Run:  node tools/generate_property_schema.mjs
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

import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DART = join(ROOT, 'mobile-app/lib/data/properties/property_schema.dart');
const OUT = join(ROOT, 'webapp/src/lib/generated/propertySchema.ts');

const src = readFileSync(DART, 'utf8');

// ---------------------------------------------------------------- helpers

/** The balanced `(...)` argument body starting at `openIndex`. */
function balanced(text, openIndex, open = '(', close = ')') {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return text.slice(openIndex + 1, i);
    }
  }
  throw new Error(`unbalanced ${open} at ${openIndex}`);
}

/** Splits a Dart argument list on top-level commas. */
function splitArgs(body) {
  const parts = [];
  let depth = 0;
  let inString = false;
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && body[i - 1] !== '\\') inString = !inString;
    if (!inString) {
      if ('([<{'.includes(ch)) depth++;
      if (')]>}'.includes(ch)) depth--;
      if (ch === ',' && depth === 0) {
        parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseArgs(body) {
  const args = {};
  for (const part of splitArgs(body)) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    args[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
  }
  return args;
}

const str = (v) => {
  if (v === undefined) return undefined;
  const m = v.match(/^'(.*)'$/s);
  if (!m) throw new Error(`expected string literal, got: ${v}`);
  return m[1].replace(/\\'/g, "'");
};
const num = (v) => (v === undefined ? undefined : Number(v));
const strList = (v) => {
  if (v === undefined) return [];
  const inner = v.replace(/^<String>\[/s, '[').replace(/^\[/s, '').replace(/\]$/s, '');
  return splitArgs(inner).filter(Boolean).map(str);
};

/** One SpecField(...) argument body -> the JSON shape the site uses. */
function parseSpecField(body) {
  const a = parseArgs(body);
  const field = {
    key: str(a.key),
    label: str(a.label),
    kind: a.kind.replace('SpecKind.', ''),
  };
  const options = strList(a.options);
  if (options.length) field.options = options;
  if (a.unit !== undefined) field.unit = str(a.unit);
  if (a.min !== undefined) field.min = num(a.min);
  if (a.max !== undefined) field.max = num(a.max);
  if (a.required === 'true') field.required = true;
  return field;
}

// ------------------------------------------------- named SpecField consts

const namedFields = {};
{
  const re = /const SpecField (_\w+) = SpecField\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    namedFields[m[1]] = parseSpecField(balanced(src, re.lastIndex - 1));
  }
}

/** A `<SpecField>[...]` body -> resolved field objects. */
function parseFieldList(listBody) {
  const fields = [];
  for (const entry of splitArgs(listBody)) {
    if (!entry) continue;
    if (entry.startsWith('_')) {
      if (!namedFields[entry]) throw new Error(`unknown field const ${entry}`);
      fields.push(namedFields[entry]);
    } else if (entry.startsWith('SpecField(')) {
      fields.push(parseSpecField(entry.slice('SpecField('.length, -1)));
    } else {
      throw new Error(`unrecognised field entry: ${entry.slice(0, 60)}`);
    }
  }
  return fields;
}

// ------------------------------------------------- named field/offer lists

const namedFieldLists = {};
{
  const re = /const List<SpecField> (\w+) = <SpecField>\[/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    namedFieldLists[m[1]] =
        parseFieldList(balanced(src, re.lastIndex - 1, '[', ']'));
  }
}

const namedOfferLists = {};
{
  const re = /const List<PropertyOfferType> (\w+) = <PropertyOfferType>\[/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    namedOfferLists[m[1]] = splitArgs(balanced(src, re.lastIndex - 1, '[', ']'))
        .filter(Boolean)
        .map((e) => e.replace('PropertyOfferType.', ''));
  }
}

// -------------------------------------------------------------- the enums

/** `case X.y: return 'z';` pairs from one switch body. */
function switchPairs(afterMarker, enumName) {
  const start = src.indexOf(afterMarker);
  if (start < 0) throw new Error(`marker not found: ${afterMarker}`);
  const body = balanced(src, src.indexOf('{', start), '{', '}');
  const pairs = {};
  const re = new RegExp(
      `case ${enumName}\\.(\\w+):\\s*\\n?\\s*return '([^']*)';`, 'g');
  let m;
  while ((m = re.exec(body)) !== null) pairs[m[1]] = m[2];
  return pairs;
}

const groupLabels = switchPairs(
    'enum PropertyGroup', 'PropertyGroup');
const offerLabels = (() => {
  // The offer enum has several switches; take the one returning the labels.
  const start = src.indexOf('enum PropertyOfferType');
  const section = src.slice(start, src.indexOf('SpecKind'));
  const pairs = {};
  const re = /case PropertyOfferType\.(\w+):\s*\n?\s*return '([^']*)';/g;
  let m;
  while ((m = re.exec(section)) !== null) {
    if (!(m[1] in pairs)) continue; // keep FIRST switch? no — see below
  }
  return pairs;
})();

// The label switch is the second switch in the enum (group is first). Walk
// the getters by name instead of position:
function getterSwitch(enumSection, getterName, enumName) {
  const gi = enumSection.indexOf(`get ${getterName}`);
  if (gi < 0) throw new Error(`no getter ${getterName}`);
  const body = balanced(enumSection, enumSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  const re = new RegExp(`case ${enumName}\\.(\\w+):\\s*\\n?\\s*return ('[^']*'|null);`, 'g');
  let m;
  while ((m = re.exec(body)) !== null) {
    pairs[m[1]] = m[2] === 'null' ? null : m[2].slice(1, -1);
  }
  return pairs;
}

const offerSection = src.slice(
    src.indexOf('enum PropertyOfferType'),
    src.indexOf('PropertyOfferType propertyOfferTypeFrom'));
const offerLabel = getterSwitch(offerSection, 'label', 'PropertyOfferType');
const offerExtraLicence =
    getterSwitch(offerSection, 'extraLicenceLabel', 'PropertyOfferType');
const offerPriceUnit = (() => {
  const gi = offerSection.indexOf('get priceUnitLabel');
  const body = balanced(offerSection, offerSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  const re = /case PropertyOfferType\.(\w+):/g;
  // Cases share returns; easiest correct route: evaluate per the Dart source.
  const lines = body.split('\n');
  let pending = [];
  for (const line of lines) {
    const c = line.match(/case PropertyOfferType\.(\w+):/);
    if (c) { pending.push(c[1]); continue; }
    const d = line.match(/default:/);
    if (d) { pending.push('__default__'); continue; }
    const r = line.match(/return '([^']*)';/);
    if (r) { for (const name of pending) pairs[name] = r[1]; pending = []; }
  }
  return pairs;
})();

const offerGroupOf = (() => {
  const gi = offerSection.indexOf('get group');
  const body = balanced(offerSection, offerSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  const lines = body.split('\n');
  let pending = [];
  for (const line of lines) {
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
  const mapBody = balanced(src, src.indexOf('{', mapStart), '{', '}');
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

const rejectReasons = (() => {
  const i = src.indexOf('const List<String> kPropertyRejectReasons = <String>[');
  return splitArgs(balanced(src, src.indexOf('[', i), '[', ']'))
      .filter(Boolean).map(str);
})();

const ceilings = {};
for (const name of ['kMaxPropertyImages', 'kMinPropertyImages',
  'kPropertyDurationDays', 'kMaxSpecEntries']) {
  const m = src.match(new RegExp(`const int ${name} = (\\d+);`));
  if (!m) throw new Error(`missing ceiling ${name}`);
  ceilings[name] = Number(m[1]);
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
 *   node tools/generate_property_schema.mjs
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

/** Every question the form asks for a type under an offer, in order. */
export function fieldsFor(spec: PropertyTypeSpec, offerKey: string): SpecField[] {
  const offer = offerInfo(offerKey);
  return [
    ...spec.fields,
    ...COMMON_FIELDS,
    ...(offer?.group === "rent" ? RENT_FIELDS : []),
  ];
}
`;

writeFileSync(OUT, out);
console.log(`propertySchema.ts: ${types.length} types, ${offers.length} offers, ` +
    `${Object.keys(namedFields).length} shared fields -> ${OUT}`);
