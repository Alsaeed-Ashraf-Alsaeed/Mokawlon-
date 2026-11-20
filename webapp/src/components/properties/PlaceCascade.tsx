// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useId, useState } from "react";
import {
  atCityRung,
  citiesOf,
  isRegion,
  districtsOf,
  hasDistricts,
  isDistrictOf,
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
 * The city and حي selects carry real `name`s when `names` is passed, so the
 * hero's `<form method="get">` still submits with scripting off. The المنطقة
 * select deliberately carries none — it is a control over the other two, not a
 * value the board reads.
 *
 * That is exactly why the city rung offers **every** city, grouped by region in
 * `<optgroup>`s, until a region is chosen. Without JS the region select never
 * fires, so a city list that filled in only after it did would leave a reader
 * with no JavaScript unable to search by city at all — and this file's own
 * `PropertySearch` commits in writing to submitting correctly without it.
 * Grouped-and-complete degrades cleanly and is better than the flat list of 139
 * either way; picking a region collapses it to that region's cities, which is
 * the cascade doing its job rather than a precondition for it working.
 *
 * The حي rung is the one thing JS is genuinely required for: 612 districts
 * cannot all be offered at once, so without scripting it stays empty. A حي is
 * optional everywhere it appears, so that costs a no-JS reader precision rather
 * than the ability to search.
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
  // Whether the seat was picked as a CITY rather than as its whole province.
  //
  // The two are the same string, so nothing in `value` can say which was meant
  // — see `atCityRung`. A district under it is evidence; so is the reader
  // having just chosen it at the city rung, which is what this remembers. It is
  // deliberately local and not in the URL: it changes nothing about the query
  // (both readings send the same `city`), only which rung the control believes
  // it is on, and a URL parameter that alters no result has no business being
  // shareable.
  const [seatChosen, setSeatChosen] = useState(false);
  const cityPicked = atCityRung(value.city, value.district, {
    filtering,
    seatChosen,
  });

  const cityOptions = region ? citiesOf(region) : [];
  const districtOptions =
    districts && cityPicked ? districtsOf(value.city) : [];

  function pickRegion(next: string) {
    setSeatChosen(false);
    // Everything below resets. Keeping a district from الرياض under a newly
    // chosen جازان is how a filter comes to describe a place that does not
    // exist, and it is invisible — the two selects below simply stop matching
    // the one above.
    onChange({ city: next, district: "" });
  }

  function pickCity(next: string) {
    // "" is «كل مدن المنطقة», which means the province. Anything else came off
    // the CITY rung, so a seat named there was named as a city — including
    // when it was picked out of the grouped list before any region was chosen.
    setSeatChosen(Boolean(next) && isRegion(next));
    onChange({
      city: next || region,
      district: isDistrictOf(next, value.district) ? value.district : "",
    });
  }

  // The browser's own arrow stays: a select drawn without one reads as a text box, and these sit in bars beside
  // FilterSelect's and SinceSelect's, which keep theirs. Below sm every rung answers a 44px finger whatever look its
  // caller gives it (V15's measure at 390, 20 Nov 2026: 41-42px on sign-up, the ad form, the profile and the home
  // page); from sm up the look is the caller's.
  const sel = `${
    selectClassName ??
    "w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink transition-colors duration-fast hover:border-accent/50 focus:border-accent focus:outline-none disabled:opacity-60"
  } max-sm:min-h-11`;
  // In a filter bar the rung's name is for a screen reader only, as FilterSelect's and SinceSelect's are: each first
  // option already says what the select narrows («كل المناطق»), and a visible label lifts these three onto a second
  // baseline beside their neighbours. A form asks a question, so there the label shows.
  const lab = labelClassName ?? (filtering ? "sr-only" : "mb-1 block text-[11px] font-bold text-ink-faint");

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
            disabled={disabled}
            onChange={(e) => pickCity(e.target.value)}
          >
            <option value="">
              {!region
                ? filtering
                  ? "كل المدن"
                  : "اختر المدينة"
                : filtering
                  ? "كل مدن المنطقة"
                  : "اختر المدينة"}
            </option>
            {region ? (
              cityOptions.map((c) => (
                <option key={c} value={c}>
                  {/* The seat carries its own label. Two identical strings a
                      row apart — the province and its capital — is the one
                      place this control can be read as broken when it is not. */}
                  {c === region ? `${c} (المدينة)` : c}
                </option>
              ))
            ) : (
              /* No region chosen yet, so every city is offered — grouped under
                 its region rather than flat.

                 This is what keeps the hero's `<form method="get">` working
                 with scripting off, which that file commits to in writing: the
                 المنطقة select carries no `name` and never submits, so if this
                 one were empty until JS narrowed it, a reader without
                 JavaScript could not search by city at all. Grouped is also
                 simply better than the flat list of 139 this replaced — and the
                 moment a region is picked it collapses to that region's cities,
                 which is the cascade doing its job. */
              Object.entries(REGIONS).map(([r, cities]) => (
                <optgroup key={r} label={r}>
                  <option value={r}>{`${r} (المدينة)`}</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              ))
            )}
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
