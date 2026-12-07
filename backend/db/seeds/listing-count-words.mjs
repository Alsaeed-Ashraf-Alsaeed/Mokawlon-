// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The count words of every goods unit, as the reference seed writes them into `listing_units` (goods partial plan §4): read from
// the app's own table, `kListingCountWords` in mobile-app/lib/data/marketplace/listing_words.dart, and each unit's decimals from
// `kListingUnitWords` there, so `listing_count_words()` in SQL says what `listingCount` says in Dart.
//
// ## Why its own reader
//
// `backend/tools/generate_listing_schema.mjs`, which reads the rest of the goods catalogue, also writes the site's mirror
// (`webapp/src/lib/generated/listingSchema.ts`). The site is paused (owner, 24 Nov 2026), so a new export there would leave the
// site's committed copy stale with nobody allowed to regenerate it. These two tables are one row per unit in a fixed shape, so a
// strict reader is short. It refuses anything it cannot read whole: a row it skipped would seed a unit with no words, and that
// unit would read as digits and its key with no error anywhere.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DART = fileURLToPath(new URL('../../../mobile-app/lib/data/marketplace/listing_words.dart', import.meta.url));

/** The body of `const Map<String, T> name = <String, T>{ … };`, one entry per line. */
function block(src, name, type) {
  const open = `const Map<String, ${type}> ${name} = <String, ${type}>{\n`;
  const at = src.indexOf(open);
  if (at < 0 || src.indexOf(open, at + 1) >= 0) throw new Error(`${name}: not found once in listing_words.dart`);
  const end = src.indexOf('\n};', at);
  return src.slice(at + open.length, end).split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('//'));
}

const STR = "'([^'\\\\]*)'";
const COUNT_ROW = new RegExp(`^  ${STR}: ListingCountWords\\(single: ${STR}, one: ${STR}, oneAcc: ${STR}, twoObl: ${STR}, `
  + `twoNom: ${STR}, plural: ${STR}, acc: ${STR}\\),$`);
const UNIT_ROW = new RegExp(`^  ${STR}: ListingUnitWords\\(chip: ${STR}, pill: ${STR}, each: ${STR}, plural: ${STR}, decimals: ([0-3])\\),$`);

/** { key: { single, one, oneAcc, twoObl, twoNom, plural, acc, decimals } } for every key of kListingCountWords. */
export function loadListingCountWords(path = DART) {
  const src = readFileSync(path, 'utf8');
  const out = {};
  for (const line of block(src, 'kListingCountWords', 'ListingCountWords')) {
    const m = COUNT_ROW.exec(line);
    if (!m) throw new Error(`kListingCountWords: a row this reader cannot read whole: ${line}`);
    const [, key, single, one, oneAcc, twoObl, twoNom, plural, acc] = m;
    if (Object.hasOwn(out, key)) throw new Error(`kListingCountWords: ${key} twice`);
    out[key] = { single, one, oneAcc, twoObl, twoNom, plural, acc, decimals: 0 };
  }
  const units = new Set();
  for (const line of block(src, 'kListingUnitWords', 'ListingUnitWords')) {
    const m = UNIT_ROW.exec(line);
    if (!m) throw new Error(`kListingUnitWords: a row this reader cannot read whole: ${line}`);
    const [, key, , , , , decimals] = m;
    if (!Object.hasOwn(out, key)) throw new Error(`kListingUnitWords: ${key} has no count words`);
    out[key].decimals = Number(decimals);
    units.add(key);
  }
  // listingUnitDecimals: a key kListingUnitWords does not know (the two time words) takes 0.
  if (units.size === 0 || Object.keys(out).length === 0) throw new Error('listing_words.dart: no rows read');
  return out;
}
