// منصة مقاولون — the demo seed's spec values: one plausible value for every field a property, a project or a listing
// can carry, then THE PRODUCT'S OWN FILTER decides what is kept (core's filterSpecs / filterRequestSpecs /
// filterListingSpecs), so a seeded row holds exactly what a row written through the app could hold, and a field the
// catalogue gains or drops is followed without an edit here.
import { arabicDigits } from './words.mjs';

/** Sane ranges for the keys the catalogue bounds loosely (rooms 0..500): [lo, hi, step]. A key not here uses its own min. */
const RANGES = {
  rooms: [3, 7, 1], bathrooms: [2, 6, 1], livingRooms: [1, 3, 1], kitchens: [1, 2, 1], majlis: [1, 2, 1], floors: [1, 3, 1],
  floorNumber: [0, 6, 1], buildingFloors: [2, 8, 1], parkingCount: [1, 4, 1], streetsCount: [1, 3, 1], annexesCount: [0, 1, 1],
  allowedFloors: [2, 4, 1], roomsCount: [2, 6, 1], bathroomCount: [1, 4, 1], slabsCount: [1, 3, 1], visitsPerMonth: [2, 4, 1],
  floorLevel: [0, 4, 1], ageYears: [0, 15, 1], unitsCount: [4, 16, 1], shopsCount: [1, 6, 1], officesCount: [2, 12, 1],
  landArea: [300, 900, 25], builtArea: [150, 650, 10], streetWidth: [12, 36, 4], northLength: [15, 40, 1], southLength: [15, 40, 1],
  eastLength: [15, 40, 1], westLength: [15, 40, 1], buildRatio: [50, 60, 5], frontageWidth: [4, 12, 1], ceilingHeight: [3, 6, 0.5],
  area: [100, 600, 10], depth: [10, 40, 1], width: [10, 40, 1], height: [3, 8, 1], capacity: [1, 30, 1], power: [20, 400, 10],
  hours: [200, 6000, 100], year: [2014, 2025, 1], manufactureYear: [2014, 2025, 1], modelYear: [2014, 2025, 1],
};

/** Short texts for the keys that are free text; a text key not here is left out (all of them are optional but these). */
const TEXTS = {
  planNumber: (r) => arabicDigits(r.int(2000, 8999)),
  parcelNumber: (r) => arabicDigits(r.int(100, 899)),
  permittedActivity: () => 'نشاط تجاري عام',
  projectTypeOther: () => 'أعمال متنوعة حسب المعاينة',
  accessNotes: () => 'المدخل من الشارع الجانبي',
};

function value(r, key, f) {
  switch (f.kind) {
    case 'boolean': return r.chance(0.55);
    case 'choice': return f.options.length ? r.pick(f.options) : undefined;
    case 'multiChoice': {
      const opts = f.options.filter((o) => !/^لا (يوجد|شيء)$/.test(o));
      return opts.length ? r.some(opts, r.int(1, Math.min(3, opts.length))) : undefined;
    }
    case 'integer': case 'decimal': {
      const [lo0, hi0, step] = RANGES[key] ?? [f.min ?? 0, (f.min ?? 0) + 5, 1];
      const lo = Math.max(lo0, f.min ?? -Infinity), hi = Math.min(hi0, f.max ?? Infinity);
      if (!(hi >= lo)) return f.min ?? undefined;
      const n = Math.round((lo + Math.floor(r.next() * ((hi - lo) / step + 1)) * step) * 100) / 100;
      return f.kind === 'integer' ? Math.round(n) : n;
    }
    case 'text': return TEXTS[key] ? TEXTS[key](r) : undefined;
    default: return undefined;
  }
}

/**
 * Every field the catalogue declares for `type` and for every pseudo-group (COMMON, BUILT, RENT, SITE, …), each with a
 * value: required ones always, optional ones about two times in three. The caller hands the result to the product's
 * filter, which keeps only what this row's type and offer allow, in the kinds they declare.
 */
export function candidateSpecs(r, cat, type) {
  const out = {};
  const owners = [type, ...[...cat.byOwner.keys()].filter((o) => !cat.groupOf.has(o))];
  for (const owner of owners) {
    for (const [key, f] of cat.byOwner.get(owner) ?? []) {
      if (key in out) continue;
      const required = cat.required?.get(`${owner}:${key}`) === true;
      if (!required && !r.chance(0.65)) continue;
      const v = value(r, key, f);
      if (v !== undefined) out[key] = v;
    }
  }
  return out;
}
