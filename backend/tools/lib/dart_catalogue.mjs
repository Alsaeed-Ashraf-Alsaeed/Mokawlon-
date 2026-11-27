// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Reading a Dart catalogue file well enough to mirror it in TypeScript.
//
// The property catalogue is generated rather than hand-copied, for the reason
// `generate_property_schema.mjs` gives: forty-five types with a dozen
// questions each, two front ends generating their forms FROM it, and a
// hand-maintained second copy is a copy that will eventually disagree — which
// means the two halves of one product asking different questions about the
// same villa.
//
// The marketplace catalogue needs exactly the same treatment, which is why
// this module exists. What lives here is the part that is about *Dart's
// syntax* — brace matching, argument splitting, string literals, the
// `SpecField(...)` shape, walking a `switch` inside an enum getter. What stays
// in each generator is the part that is about *that catalogue* — the names of
// its enums, the shape of its type map, the ceilings it declares.
//
// Splitting it this way rather than forking the file: the brace matcher is
// forty lines of index arithmetic that is easy to get subtly wrong and hard to
// notice when you do, and a second copy is a second place for it to rot.
//
// These are structural parsers for a known file shape, NOT a Dart compiler.
// Every one of them throws on something it does not recognise rather than
// emitting something quietly wrong — a generator that guesses is worse than a
// generator that stops, because the output is committed and looks plausible.
import { readFileSync } from 'node:fs';

// The file being read, so a refusal can name it. Set by `readDart`; a generator reads one Dart file.
let reading = null;

/**
 * Reads a Dart source and remembers which file it was, so that a parser refusing something in it can say
 * `file:line` rather than only what it saw. Every generator reads its Dart through this.
 */
export function readDart(file) {
  const text = readFileSync(file, 'utf8');
  reading = { file, text };
  return text;
}

/**
 * Where `piece` (text a parser was handed) stands in the Dart being read: `file:line`, or the file alone when the
 * text cannot be found again — a list body is read AFTER its `//` comments are stripped, so the piece may differ from
 * the source by a comment between two of its parts, and the search allows for that. Never a guess: a miss says so.
 */
export function whereIs(piece) {
  if (reading === null) return 'unknown file (readDart was not used)';
  const literals = piece.match(/'(?:[^'\\]|\\.)*'/gs) ?? [];
  const escape = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const source = literals.length > 1
    ? literals.map(escape).join('(?:\\s|//[^\\n]*)*')
    : escape(piece);
  const hit = new RegExp(source, 's').exec(reading.text);
  if (hit === null) return `${reading.file} (line not found)`;
  return `${reading.file}:${reading.text.slice(0, hit.index).split('\n').length}`;
}

/**
 * The path after `--out` in `argv`, or `fallback` when the flag is absent.
 *
 * The flag present with nothing usable after it — last in the list, or followed by anything that starts with a dash (another
 * flag, or `-x`, which would be written as a file of that name) — THROWS. It used to fall back to `fallback`, which for every
 * generator is the site's mirror under `webapp/`, so a mistyped `--out` wrote the paused site's file: the opposite of what the
 * flag exists for. A path that really starts with a dash is written `./-x`.
 */
export function outPath(argv, fallback) {
  const at = argv.indexOf('--out');
  if (at < 0) return fallback;
  const given = argv[at + 1];
  if (given === undefined || given === '' || given.startsWith('-')) {
    throw new Error(`--out needs a path after it (got ${given === undefined ? 'nothing' : JSON.stringify(given)}); `
      + `refusing to fall back to ${fallback}`);
  }
  return given;
}

/**
 * Refuses every argument a generator does not know: the usage on stderr and exit code 2, BEFORE anything is read or written.
 *
 * A generator writes the paused site's mirror when it is run with no argument, so an argument it silently ignored was a way to write it: `--out=/tmp/x.ts` (the `=` form, which
 * `outPath` does not see), `--check` on a generator that has no check, a path with no flag. The shape is `backend/tools/copyright_headers.mjs`'s, which stamped 409 files for
 * `--help` (docs/LESSONS.md, 25 Nov 2026). Known: `--out <path>` (a bare `--out`, or one followed by a `--flag`, is `outPath`'s to refuse by name), and the generator's own [flags].
 * `--help` and `-h` print the usage and exit 0.
 *
 * TWO MORE FORMS OF `--out` ARE REFUSED HERE (the re-review's Q5): `--out` followed by a word that starts with ONE dash (`--out -x` wrote a file named `-x`, and exited 0), and a SECOND
 * `--out` (`--out a.ts --out b.ts` wrote `a.ts` and ignored `b.ts` without a word). Each answers with its own line before the usage, and exit code 2.
 *
 * @param {string[]} argv      `process.argv`.
 * @param {{ script: string, mirror: string, flags?: Array<[string, string]> }} about   The script's own path, the mirror it writes with no argument, and its other flags with what each does.
 */
export function refuseUnknownArguments(argv, { script, mirror, flags = [] }) {
  const known = new Set(flags.map(([flag]) => flag));
  const usage = [
    `usage: node ${script} [${['--out <path>', ...flags.map(([flag]) => flag)].join(' | ')}]`,
    `  (no argument)  write the site's mirror, ${mirror}`,
    '  --out <path>   write there instead, and nowhere else',
    ...flags.map(([flag, what]) => `  ${flag.padEnd(14)} ${what}`),
    '  --help, -h     this text; writes nothing',
    'Any other argument is refused with exit code 2, and nothing is read or written.',
  ].join('\n');
  const rest = argv.slice(2);
  if (rest.includes('--help') || rest.includes('-h')) {
    console.log(usage);
    process.exit(0);
  }
  const unknown = [];
  const refused = [];
  let outs = 0;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--out') {
      const value = rest[i + 1];
      // Its value is the next word unless that is a `--flag`: an `--out` with none is `outPath`'s to refuse by name («--out needs a path after it»). It still COUNTS, unless the flag after
      // it is `--out` itself (`--out --out` stays `outPath`'s): otherwise a second `--out` followed by a flag the generator knows (`--out a.ts --out --check`) passed as one `--out`.
      if (value !== undefined && value.startsWith('--')) {
        if (value !== '--out' && ++outs === 2) refused.push('--out was given twice; give it once');
        continue;
      }
      outs++;
      if (value !== undefined) {
        // One that starts with a single dash is refused here, by name.
        if (value.startsWith('-')) refused.push(`--out needs a path, and ${JSON.stringify(value)} starts with a dash (a path that does is written ./${value})`);
        i++;
      }
      if (outs === 2) refused.push('--out was given twice; give it once');
    } else if (!known.has(rest[i])) {
      unknown.push(rest[i]);
    }
  }
  if (unknown.length > 0 || refused.length > 0) {
    console.error(`${[...(unknown.length > 0 ? [`unknown argument: ${unknown.join(' ')}`] : []), ...refused].join('\n')}\n${usage}`);
    process.exit(2);
  }
}

/**
 * The balanced `(...)` body starting at `openIndex`.
 *
 * `openIndex` must point AT the opening bracket. Returns the text between the
 * brackets, exclusive.
 */
export function balanced(text, openIndex, open = '(', close = ')') {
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

/**
 * Splits a Dart argument list on top-level commas.
 *
 * Depth-aware over `([<{` so a nested `<String>['a', 'b']` stays one argument,
 * and string-aware so a comma inside `'…'` — which Arabic labels contain — is
 * not a separator.
 */
export function splitArgs(body) {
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

/**
 * Removes `//` line comments, leaving string literals alone.
 *
 * Needed because the marketplace catalogue explains itself *inside* its field
 * lists — why a key is named `quantity` and not `availableQuantity`, why a
 * block is asked of one family and not another — and those comments are the
 * reason the file is reviewable. The property catalogue happens to keep its
 * comments above each list, so its generator never met one.
 *
 * String-aware for a sharper reason than tidiness: an apostrophe inside a
 * comment would otherwise flip `splitArgs`'s in-string state and swallow every
 * comma to the end of the list. Stripping first removes the hazard entirely.
 */
export function stripLineComments(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" && text[i - 1] !== '\\') inString = !inString;
    if (!inString && ch === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i);
      if (nl < 0) break;
      i = nl - 1;
      continue;
    }
    out += ch;
  }
  return out;
}

/** A Dart named-argument body -> `{name: rawValueText}`. */
export function parseArgs(body) {
  const args = {};
  for (const part of splitArgs(body)) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    args[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
  }
  return args;
}

/**
 * A single-quoted Dart string literal -> its value.
 *
 * EXACTLY ONE LITERAL, OR IT THROWS. Dart joins two literals that sit side by side, `'a' 'b'` being `'ab'`, and the
 * pattern this replaced matched from the first quote to the last, so it returned `a' 'b`: a wrong string that looked
 * like a value and went into a committed catalogue. Anything after the first literal's closing quote is refused, with
 * the file and line when `readDart` said which file this is.
 */
export const str = (v) => {
  if (v === undefined) return undefined;
  if (v[0] !== "'") throw new Error(`expected string literal, got: ${v} (${whereIs(v)})`);
  let close = 1;
  for (; close < v.length; close++) {
    if (v[close] === '\\') { close++; continue; }
    if (v[close] === "'") break;
  }
  if (close >= v.length) throw new Error(`expected string literal, got: ${v} (${whereIs(v)})`);
  const rest = v.slice(close + 1).trim();
  if (rest !== '') {
    throw new Error(rest.startsWith("'")
      ? `two adjacent Dart string pieces (${v}) at ${whereIs(v)}: Dart joins them, this parser would not — write one literal`
      : `expected one string literal, got: ${v} (${whereIs(v)})`);
  }
  return v.slice(1, close).replace(/\\'/g, "'");
};

export const num = (v) => (v === undefined ? undefined : Number(v));

/** A `<String>[...]` literal -> an array of values. */
export const strList = (v) => {
  if (v === undefined) return [];
  const inner = v
      .replace(/^<String>\[/s, '[')
      .replace(/^\[/s, '')
      .replace(/\]$/s, '');
  return splitArgs(inner).filter(Boolean).map(str);
};

/**
 * Every `const List<String> name = <String>[...]`, by name.
 *
 * So a `SpecField` may say `options: kListingUnits` rather than repeating
 * seventeen units — which matters here because that list is append-only and
 * duplicating it would guarantee the copies diverge.
 */
export function collectNamedStringLists(src) {
  const lists = {};
  const re = /const List<String> (\w+) = <String>\[/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    lists[m[1]] = strList(`[${balanced(src, re.lastIndex - 1, '[', ']')}]`);
  }
  return lists;
}

/**
 * One `SpecField(...)` argument body -> the JSON shape both sites use.
 *
 * Optional keys are omitted rather than emitted as `undefined`, because the
 * result is `JSON.stringify`d into the generated file and an explicit
 * `"unit": undefined` is both noise and invalid.
 */
// `opts.extras` adds the form-copy half of a question — `hint` and `whenTrue` — to what is emitted. Off by default, so
// a generator that does not ask for them writes exactly what it always wrote: today that is the property generator
// alone; the project and goods generators both ask (`generate_project_schema.mjs`, `generate_listing_schema.mjs`).
export function parseSpecField(body, namedStringLists = {}, opts = {}) {
  const a = parseArgs(body);
  const field = {
    key: str(a.key),
    label: str(a.label),
    kind: a.kind.replace('SpecKind.', ''),
  };
  // `options:` is either a literal or the name of a shared list.
  const options = a.options !== undefined && /^[A-Za-z_]\w*$/.test(a.options)
      ? (namedStringLists[a.options] ??
          (() => { throw new Error(`unknown option list ${a.options}`); })())
      : strList(a.options);
  if (options.length) field.options = options;
  if (a.unit !== undefined) field.unit = str(a.unit);
  if (a.min !== undefined) field.min = num(a.min);
  if (a.max !== undefined) field.max = num(a.max);
  if (a.required === 'true') field.required = true;
  if (opts.extras) {
    if (a.hint !== undefined) field.hint = str(a.hint);
    if (a.whenTrue !== undefined) field.whenTrue = str(a.whenTrue);
  }
  return field;
}

/**
 * Every `const SpecField _name = SpecField(...)` in the file, by name.
 *
 * These exist so two types can never ask the same thing with different keys;
 * resolving them here is what lets a type list say `_rooms` instead of
 * repeating the definition.
 */
export function collectNamedFields(src, namedStringLists = {}, opts = {}) {
  const named = {};
  const re = /const SpecField (_\w+) = SpecField\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    named[m[1]] =
        parseSpecField(balanced(src, re.lastIndex - 1), namedStringLists, opts);
  }
  return named;
}

/**
 * A `<SpecField>[...]` body -> resolved field objects.
 *
 * Entries are either a reference to a named const or an inline `SpecField(…)`.
 * Anything else throws: a catalogue that grew a construct this does not
 * understand must stop the build, not silently drop a question.
 */
export function makeFieldListParser(
    namedFields, namedLists = {}, namedStringLists = {}, opts = {}) {
  return function parseFieldList(listBody) {
    const fields = [];
    for (const entry of splitArgs(stripLineComments(listBody))) {
      if (!entry) continue;

      // `..._bagGoodsFields` — a shared block spliced into a type's own
      // questions. The property catalogue never does this: a type there either
      // names one whole list or writes every field inline. The marketplace
      // catalogue leans on it heavily, because a type there is usually "these
      // four questions, plus the block every bagged product answers", and
      // writing that out per type is the duplication the file exists to avoid.
      //
      // `namedLists` is filled progressively by `collectNamedFieldLists`, and
      // Dart requires a const to be declared before it is referenced, so by
      // the time a spread is resolved its target is already in there.
      if (entry.startsWith('...')) {
        const name = entry.slice(3).trim();
        if (!namedLists[name]) throw new Error(`unknown field list ${name}`);
        fields.push(...namedLists[name]);
      } else if (entry.startsWith('_')) {
        if (!namedFields[entry]) throw new Error(`unknown field const ${entry}`);
        fields.push(namedFields[entry]);
      } else if (entry.startsWith('SpecField(')) {
        fields.push(parseSpecField(
            entry.slice('SpecField('.length, -1), namedStringLists, opts));
      } else {
        throw new Error(`unrecognised field entry: ${entry.slice(0, 60)}`);
      }
    }
    return fields;
  };
}

/**
 * Every `const List<SpecField> name = <SpecField>[...]`, resolved.
 *
 * The shared family lists — `_villaFields`, `_landFields` — that several types
 * point at.
 */
export function collectNamedFieldLists(src, parseFieldList, into = {}) {
  const re = /const List<SpecField> (\w+) = <SpecField>\[/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    // Assigned into `into` as we go, not at the end, so a list declared later
    // may spread one declared earlier — which is what `_masonryFields` inside
    // a type's inline list relies on.
    into[m[1]] = parseFieldList(balanced(src, re.lastIndex - 1, '[', ']'));
  }
  return into;
}

/**
 * Every `const List<EnumName> name = <EnumName>[...]`, as bare member names.
 *
 * The shared offer lists, so a type can say `_residentialOffers`.
 */
export function collectNamedEnumLists(src, enumName) {
  const lists = {};
  const re = new RegExp(
      `const List<${enumName}> (\\w+) = <${enumName}>\\[`, 'g');
  let m;
  while ((m = re.exec(src)) !== null) {
    lists[m[1]] = splitArgs(balanced(src, re.lastIndex - 1, '[', ']'))
        .filter(Boolean)
        .map((e) => e.replace(`${enumName}.`, ''));
  }
  return lists;
}

/** `case X.y: return 'z';` pairs from the first switch after a marker. */
export function switchPairs(src, afterMarker, enumName) {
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

/**
 * The `case` pairs of ONE named getter inside an enum.
 *
 * By name rather than by position: an enum with several getters — `label`,
 * `group`, `priceUnitLabel` — would otherwise be read by counting switches,
 * and adding a getter above another would silently swap two of them.
 * `null` returns come back as `null`, which `extraLicenceLabel` needs.
 */
export function getterSwitch(enumSection, getterName, enumName) {
  const gi = enumSection.indexOf(`get ${getterName}`);
  if (gi < 0) throw new Error(`no getter ${getterName}`);
  const body = balanced(enumSection, enumSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  const re = new RegExp(
      `case ${enumName}\\.(\\w+):\\s*\\n?\\s*return ('[^']*'|null);`, 'g');
  let m;
  while ((m = re.exec(body)) !== null) {
    pairs[m[1]] = m[2] === 'null' ? null : m[2].slice(1, -1);
  }
  return pairs;
}

/**
 * A getter whose `case`s fall through in groups sharing one `return`.
 *
 * `priceUnitLabel` is written that way — several offer types share
 * «ريال / شهريًا» — so the pair walker above sees the last case of a group and
 * misses the rest. This walks lines instead, collecting cases until a return.
 * A bare `default:` is recorded under `defaultKey` for the caller to spread.
 */
export function fallThroughSwitch(
    enumSection, getterName, enumName, defaultKey = '__default__') {
  const gi = enumSection.indexOf(`get ${getterName}`);
  if (gi < 0) throw new Error(`no getter ${getterName}`);
  const body = balanced(enumSection, enumSection.indexOf('{', gi), '{', '}');
  const pairs = {};
  let pending = [];
  for (const line of body.split('\n')) {
    const c = line.match(new RegExp(`case ${enumName}\\.(\\w+):`));
    if (c) { pending.push(c[1]); continue; }
    if (/^\s*default:/.test(line)) { pending.push(defaultKey); continue; }
    const r = line.match(/return '([^']*)';/);
    if (r) {
      for (const k of pending) pairs[k] = r[1];
      pending = [];
    }
  }
  return pairs;
}

/**
 * A `const int kName = 42;` ceiling.
 *
 * Throws when absent: the ceilings are duplicated into the generated file and
 * into `firestore.rules`, and a missing one means the mirror would ship a
 * different limit from the app.
 */
export function intConst(src, name) {
  const m = src.match(new RegExp(`const int ${name} = (\\d+);`));
  if (!m) throw new Error(`missing ${name}`);
  return Number(m[1]);
}
