// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId } from "react";
import {
  citiesOf,
  districtsOf,
  hasDistricts,
  isDistrictOf,
  isRegion,
  REGIONS,
  regionOf,
} from "@/lib/cities";

/**
 * Where a place is chosen: المنطقة ← المدينة ← الحي, one rung at a time.
 *
 * ## What it replaces, and why
 *
 * One `<select>` holding all 139 places, flat. It read the way the data is
 * stored rather than the way anybody thinks about where they are: الدرعية and
 * الرياض sat as peers a hundred rows apart, so finding your own city meant
 * scrolling a list whose order you had to already know. And it stopped at the
 * city, which for الرياض is seven million people — the district under it was a
 * free-text box, which is the same defect the city field was fixed for one
 * level down. «النرجس», «حي النرجس» and «النرجس » are three districts to an
 * equality filter and one district to the person typing them.
 *
 * So: three selects, each one narrowing the next, and every rung **picked**.
 * Nothing here is typed.
 *
 * ## Stopping early is a finished answer
 *
 * Every rung below the first is optional, and that is the point rather than a
 * concession. Someone searching a whole province picks المنطقة and stops;
 * `placeTags` answers a region tag and a city tag through the same
 * `array-contains`, so the region filter costs exactly what the city filter
 * costs. A city the vocabulary lists no districts for simply has no third
 * rung — which is what every city had before this existed.
 *
 * ## One string carries two rungs
 *
 * الرياض names both the province and the city inside it, and the vocabulary
 * has one entry for the pair because that is what the stored documents hold —
 * the 13 regions were the entire list at launch. So the city rung offers the
 * region's own name first, as its seat. Picking it in `filter` mode means "the
 * whole province" and in `form` mode means "the city proper"; the ambiguity is
 * in the data, not in this control, and `AllCities.cities` is append-only.
 *
 * ## No JavaScript
 *
 * The three selects carry real `name`s when `names` is passed, so the hero's
 * `<form method="get">` still submits a city and a district with scripting
 * off. Only the *narrowing* needs JS, and without it every option is still
 * reachable — the city select just lists nothing until a region is chosen,
 * which is the honest degradation.
 */
export interface PlaceValue {
  /** An `AllCities.cities` entry — a region or a city. `""` for none. */
  city: string;
  /** A `DISTRICTS[city]` entry. `""` for none, and always `""` when `city` is
   *  blank or lists no districts. */
  district: string;
}

export function PlaceCascade({
  value,
  onChange,
  disabled = false,
  mode = "filter",
  districts = true,
  names,
  className = "",
  selectClassName,
  labelClassName,
}: {
  value: PlaceValue;
  onChange: (next: PlaceValue) => void;
  disabled?: boolean;
  /** `filter` offers "everything" at each rung; `form` asks for a choice. */
  mode?: "filter" | "form";
  /**
   * Whether to offer the third rung at all.
   *
   * Off for anything the database stores a city for and no حي: a contractor's
   * account, a project, a goods listing. Offering a district there would let
   * somebody narrow a search to a field the documents do not carry, which
   * returns nothing and reads as a broken filter rather than as an empty one.
   */
  districts?: boolean;
  /** Field names, for a form that must survive with scripting off. */
  names?: { city: string; district: string };
  className?: string;
  selectClassName?: string;
  labelClassName?: string;
}) {
  const id = useId();
  const filtering = mode === "filter";

  // The region is *derived*, never stored: it is `regionOf(city)`, and a third
  // piece of state that has to agree with the other two is a third piece of
  // state that can disagree with them.
  const region = regionOf(value.city);
  // A city picked at the city rung, as opposed to a region standing in for
  // "the whole province". They are the same string, so the distinction is
  // which rung the user stopped at — and in `form` mode there is no such
  // thing as stopping at the region, so the seat always shows as the city.
  const cityPicked = value.city && (!filtering || !isRegion(value.city));

  const cityOptions = region ? citiesOf(region) : [];
  const districtOptions =
    districts && cityPicked ? districtsOf(value.city) : [];

  function pickRegion(next: string) {
    // Everything below resets. Keeping a district from الرياض under a newly
    // chosen جازان is how a filter comes to describe a place that does not
    // exist, and it is invisible — the two selects below simply stop matching
    // the one above.
    onChange({ city: next, district: "" });
  }

  function pickCity(next: string) {
    onChange({
      city: next || region,
      district: isDistrictOf(next, value.district) ? value.district : "",
    });
  }

  const sel =
    selectClassName ??
    "w-full appearance-none rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink transition-colors duration-fast hover:border-accent/50 focus:border-accent focus:outline-none disabled:opacity-60";
  const lab = labelClassName ?? "mb-1 block text-[11px] font-bold text-ink-faint";

  return (
    <div className={className}>
      <div
        className={`grid grid-cols-1 gap-3 ${
          districts ? "sm:grid-cols-3" : "sm:grid-cols-2"
        }`}
      >
        <label className="min-w-0">
          <span className={lab}>المنطقة</span>
          <select
            id={`${id}-region`}
            className={sel}
            value={region}
            disabled={disabled}
            onChange={(e) => pickRegion(e.target.value)}
          >
            <option value="">{filtering ? "كل المناطق" : "اختر المنطقة"}</option>
            {Object.keys(REGIONS).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        <label className="min-w-0">
          <span className={lab}>المدينة</span>
          <select
            id={`${id}-city`}
            name={names?.city}
            className={sel}
            value={cityPicked ? value.city : ""}
            disabled={disabled || !region}
            onChange={(e) => pickCity(e.target.value)}
          >
            <option value="">
              {!region
                ? "اختر المنطقة أولاً"
                : filtering
                  ? "كل مدن المنطقة"
                  : "اختر المدينة"}
            </option>
            {cityOptions.map((c) => (
              <option key={c} value={c}>
                {/* The seat carries its own label. Two identical strings a row
                    apart — the province and its capital — is the one place
                    this control can be read as broken when it is not. */}
                {c === region ? `${c} (المدينة)` : c}
              </option>
            ))}
          </select>
        </label>

        {districts && (
        <label className="min-w-0">
          <span className={lab}>الحي</span>
          <select
            id={`${id}-district`}
            name={names?.district}
            className={sel}
            value={value.district}
            disabled={disabled || districtOptions.length === 0}
            onChange={(e) => onChange({ ...value, district: e.target.value })}
          >
            <option value="">
              {!cityPicked
                ? "اختر المدينة أولاً"
                : districtOptions.length === 0
                  ? "لا توجد أحياء مسجّلة"
                  : filtering
                    ? "كل الأحياء"
                    : "اختر الحي"}
            </option>
            {districtOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        )}
      </div>

      {/* Said once, under the row, rather than as three hint lines. The rungs
          below the first are genuinely optional and a form that does not say so
          reads as three required fields. */}
      {filtering && region && (
        <p className="mt-2 text-xs text-ink-faint">
          {cityPicked
            ? value.district
              ? `البحث في حي ${value.district} — ${value.city}`
              : `البحث في ${value.city}${
                  districts && hasDistricts(value.city)
                    ? " — اختر حياً لتضييق النتائج"
                    : ""
                }`
            : `البحث في منطقة ${region} وكل مدنها`}
        </p>
      )}
    </div>
  );
}
