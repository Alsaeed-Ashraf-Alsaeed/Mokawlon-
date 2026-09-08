// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Build-cost estimation, ported from `mobile-app/lib/data/build_cost.dart`.
 *
 * The rates are INDICATIVE, not quotes. They reflect commonly cited Saudi market
 * ranges for residential construction and are deliberately expressed as bands
 * rather than single figures, because real costs move with specification, site
 * and season. That framing is load-bearing: the page must never present the
 * output as a price.
 *
 * Every coefficient below is copied from the Dart. If one is corrected there, it
 * must be corrected here in the same change, or the app and the website will
 * quote a customer two different numbers for the same building.
 */

export type BuildStage =
  | "structuralWithMaterials"
  | "structuralLabourOnly"
  | "standardFinishing"
  | "luxuryFinishing"
  | "turnkey";

export type CostRegion =
  | "riyadh"
  | "jeddah"
  | "dammam"
  | "makkah"
  | "madinah"
  | "other";

/** SAR per m², low and high. */
export interface RateBand {
  low: number;
  high: number;
}

export const STAGE_ORDER: BuildStage[] = [
  "structuralWithMaterials",
  "structuralLabourOnly",
  "standardFinishing",
  "luxuryFinishing",
  "turnkey",
];

export const STAGE_LABEL: Record<BuildStage, string> = {
  structuralWithMaterials: "عظم بالمواد",
  structuralLabourOnly: "عظم بدون مواد",
  standardFinishing: "تشطيب عادي",
  luxuryFinishing: "تشطيب فاخر",
  turnkey: "تسليم مفتاح",
};

export const STAGE_DESCRIPTION: Record<BuildStage, string> = {
  structuralWithMaterials: "الهيكل الخرساني والبناء مع توريد المواد",
  structuralLabourOnly: "الهيكل الخرساني والبناء، المواد على المالك",
  standardFinishing: "الدهانات والأرضيات والأبواب والكهرباء والسباكة بمستوى عادي",
  luxuryFinishing: "تشطيب بمواد ومستوى عالٍ من الجودة",
  turnkey: "من العظم حتى التسليم جاهزاً للسكن",
};

export const STAGE_RATE: Record<BuildStage, RateBand> = {
  structuralWithMaterials: { low: 480, high: 700 },
  structuralLabourOnly: { low: 120, high: 230 },
  standardFinishing: { low: 700, high: 1300 },
  luxuryFinishing: { low: 1400, high: 2500 },
  turnkey: { low: 1162, high: 2266 },
};

export const REGION_ORDER: CostRegion[] = [
  "riyadh",
  "jeddah",
  "dammam",
  "makkah",
  "madinah",
  "other",
];

export const REGION_LABEL: Record<CostRegion, string> = {
  riyadh: "الرياض",
  jeddah: "جدة",
  dammam: "الدمام والخبر",
  makkah: "مكة المكرمة",
  madinah: "المدينة المنورة",
  other: "مدينة أخرى",
};

/** Rough regional multiplier: the big metros run above the national average on
 *  labour and haulage; smaller governorates run below it. */
export const REGION_MULTIPLIER: Record<CostRegion, number> = {
  riyadh: 1.0,
  jeddah: 1.06,
  dammam: 0.98,
  makkah: 1.15,
  madinah: 1.04,
  other: 0.92,
};

/** Guard rails so a stray keystroke cannot produce a nonsense headline. */
export const MIN_AREA = 20;
export const MAX_AREA = 5000;
export const MAX_FLOORS = 10;

export interface BuildCostEstimate {
  /** Built-up area across all floors. */
  totalArea: number;
  low: number;
  high: number;
  perSquareMetreLow: number;
  perSquareMetreHigh: number;
  mid: number;
}

/**
 * Estimates a build, or returns null when the inputs are out of range.
 *
 * A basement counts as a floor here even though it is usually dearer per m² —
 * deliberately not modelled, because pretending to that precision would
 * overstate what a per-m² estimate can honestly tell you.
 *
 * The finiteness check comes first for the reason the Dart spells out: NaN fails
 * *every* comparison, so `NaN < MIN_AREA` and `NaN > MAX_AREA` are both false
 * and a NaN area would sail through the range check, produce an all-NaN
 * estimate, and blow up in the formatter. `Number("NaN")` really does return
 * NaN, so this is one paste away in any caller that does not filter its input.
 */
export function estimate(params: {
  areaPerFloor: number;
  floors: number;
  stage: BuildStage;
  region: CostRegion;
}): BuildCostEstimate | null {
  const { areaPerFloor, floors, stage, region } = params;

  if (!Number.isFinite(areaPerFloor)) return null;
  if (areaPerFloor < MIN_AREA || areaPerFloor > MAX_AREA) return null;
  if (floors < 1 || floors > MAX_FLOORS) return null;

  const totalArea = areaPerFloor * floors;
  const band = STAGE_RATE[stage];
  const multiplier = REGION_MULTIPLIER[region];

  const perSquareMetreLow = band.low * multiplier;
  const perSquareMetreHigh = band.high * multiplier;
  const low = perSquareMetreLow * totalArea;
  const high = perSquareMetreHigh * totalArea;

  return {
    totalArea,
    low,
    high,
    perSquareMetreLow,
    perSquareMetreHigh,
    mid: (low + high) / 2,
  };
}

/**
 * `1234567` → `1,234,567`.
 *
 * Western digits with thousands separators: the Saudi commercial convention,
 * and consistent with the numerals used elsewhere in the app. Explicitly
 * `en-US` rather than the browser's locale — under `ar` the platform formatter
 * would emit Arabic-Indic digits and the site would disagree with the app.
 */
export const formatSar = (value: number): string => {
  // The Dart guards this explicitly, and the reason is worth keeping: this is a
  // public formatter, so it must not be the thing that takes a screen down when
  // a caller hands it a value the calculator would have rejected. Dart's
  // `round()` throws on NaN and both infinities; JS would quietly render the
  // string "NaN" instead, which is worse — it looks like a number.
  if (!Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("en-US");
};
