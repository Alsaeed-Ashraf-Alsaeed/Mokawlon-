// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { EASE, MEDIUM, RTL_SIGN, SLOW, seconds } from "@/lib/motion";
import { REGIONS, citiesOf, districtsOf, hasDistricts, isRegion, regionOf } from "@/lib/cities";
import { normalizeArabic } from "@/lib/moderation/contentFilter";
import { PLACE_WORDS } from "@/lib/models/boardWords";
import { BackArrow, CheckIcon, ChevronOnward, GlobeIcon, SearchIcon } from "./icons";

/**
 * A place, picked by narrowing — المنطقة ← المدينة ← الحي — inside the drawer: the app's place sheet
 * (`place_picker.dart`, `showPlacePicker(includeAll: true)`), every rung picked, nothing typed but the search that
 * jumps down the list in view.
 *
 * Stopping early is a finished answer: each stage's first row takes what has been chosen so far — «كل المناطق»,
 * «كل مدن …», «كل أحياء …». A city with no districts in the vocabulary simply has no third stage. الرياض names both
 * the province and its capital, so the city stage offers the seat by name «… (المدينة)».
 *
 * EACH STAGE OPENS AT ITS TOP (5b11bfac): a region picked after scrolling the regions opened its cities scrolled as
 * far down, with «كل مدن …» — the one row a filter needs — above the view, because the stages shared one list and its
 * scroll offset with it. Here each stage draws a list of its own, keyed by the stage, so a new stage is a new list at
 * its top; it slides in from the side it lies on (deeper from the reading end, back up from the start).
 */
export interface PlaceValue {
  city: string;
  district: string;
}

type Stage = "region" | "city" | "district";

const DEPTH: Record<Stage, number> = { region: 0, city: 1, district: 2 };

export function PlacePicker({
  selected,
  districts = true,
  onPick,
  onBack,
}: {
  selected: PlaceValue;
  /** Whether to offer the third rung at all (`districts`). */
  districts?: boolean;
  /** The place chosen; `{ city: "", district: "" }` is every place. */
  onPick: (place: PlaceValue) => void;
  /** Closed without a choice. */
  onBack: () => void;
}) {
  const [region, setRegion] = useState(() => regionOf(selected.city));
  // The seat and its province are one string: a حي under it is the evidence it was picked as a city.
  const [city, setCity] = useState(() =>
    isRegion(selected.city) && selected.district.trim() === "" ? "" : selected.city,
  );
  const opensDistricts = (c: string) => districts && hasDistricts(c);
  const [stage, setStage] = useState<Stage>(() => {
    const c = isRegion(selected.city) && selected.district.trim() === "" ? "" : selected.city;
    if (districts && c && hasDistricts(c)) return "district";
    return regionOf(selected.city) ? "city" : "region";
  });
  const [query, setQuery] = useState("");
  const [direction, setDirection] = useState(1);

  function go(next: Stage) {
    setDirection(DEPTH[next] >= DEPTH[stage] ? 1 : -1);
    setStage(next);
    setQuery("");
  }

  const all =
    stage === "region" ? Object.keys(REGIONS) : stage === "city" ? citiesOf(region) : districtsOf(city);
  const needle = normalizeArabic(query.trim());
  const rows = needle ? all.filter((v) => normalizeArabic(v).includes(needle)) : all;

  function pickRow(value: string) {
    if (stage === "region") {
      setRegion(value);
      // Everything below resets: a حي from الرياض under a newly chosen جازان names a place that does not exist.
      setCity("");
      go("city");
    } else if (stage === "city") {
      setCity(value);
      if (opensDistricts(value)) go("district");
      else onPick({ city: value, district: "" });
    } else {
      onPick({ city, district: value });
    }
  }

  function acceptHere() {
    if (stage === "region") onPick({ city: "", district: "" });
    else if (stage === "city") onPick({ city: region, district: "" });
    else onPick({ city, district: "" });
  }

  const acceptLabel =
    stage === "region"
      ? PLACE_WORDS.everyRegion
      : stage === "city"
        ? PLACE_WORDS.everyCity(region)
        : PLACE_WORDS.everyDistrict(city);
  const title =
    stage === "region" ? PLACE_WORDS.pickRegion : stage === "city" ? PLACE_WORDS.pickCity : PLACE_WORDS.pickDistrict;
  const hint =
    stage === "region" ? PLACE_WORDS.findRegion : stage === "city" ? PLACE_WORDS.findCity : PLACE_WORDS.findDistrict;
  const up: Stage | null = stage === "region" ? null : stage === "city" ? "region" : "city";

  const isSelected = (v: string) =>
    stage === "region" ? v === region : stage === "city" ? v === city : v === selected.district;

  return (
    <motion.div
      key="place-picker"
      role="group"
      aria-label={title}
      initial={{ x: `${-100 * RTL_SIGN}%`, opacity: 0.6 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: `${-100 * RTL_SIGN}%`, opacity: 0.6, transition: { duration: seconds(MEDIUM), ease: EASE.exit } }}
      transition={{ type: "spring", visualDuration: seconds(SLOW), bounce: 0.12 }}
      className="absolute inset-0 z-10 flex flex-col bg-surface"
    >
      <div className="shrink-0 px-4 pb-3 pt-3 sm:px-6">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (up ? go(up) : onBack())}
            title={PLACE_WORDS.back}
            aria-label={PLACE_WORDS.back}
            data-autofocus=""
            className="grid size-10 shrink-0 place-items-center rounded-full text-ink-muted transition-[background-color,transform] duration-(--duration-fast) hover:bg-ground active:scale-90"
          >
            <BackArrow size={20} />
          </button>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.h3
              key={title}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
              className="flex-1 text-center text-[16px] font-extrabold"
            >
              {title}
            </motion.h3>
          </AnimatePresence>
          <span className="size-10 shrink-0" />
        </div>

        {stage !== "region" && (
          <div className="mt-1 flex items-center justify-center gap-1 text-[13px] font-semibold">
            <button type="button" onClick={() => go("region")} className="rounded-md px-1.5 py-0.5 text-accent hover:bg-accent-soft">
              {region}
            </button>
            {stage === "district" && (
              <>
                <span aria-hidden="true" className="text-ink-faint">‹</span>
                <button type="button" onClick={() => go("city")} className="rounded-md px-1.5 py-0.5 text-accent hover:bg-accent-soft">
                  {city}
                </button>
              </>
            )}
          </div>
        )}

        <label className="mt-3 flex h-12 items-center gap-2 rounded-2xl bg-ground px-3.5 ring-accent/20 transition-shadow duration-(--duration-fast) focus-within:ring-4">
          <span className="text-ink-faint">
            <SearchIcon size={19} />
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={hint}
            aria-label={hint}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-faint"
          />
        </label>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden border-t border-line/70">
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          {/* Keyed by the stage: a list of each stage's own, so each opens at its top. */}
          <motion.div
            key={stage}
            data-stage={stage}
            custom={direction}
            initial={{ x: `${-30 * direction * RTL_SIGN}%`, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: `${30 * direction * RTL_SIGN}%`, opacity: 0 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
            className="absolute inset-0 overflow-y-auto overscroll-contain"
          >
            <ul className="divide-y divide-line/70 pb-6">
              <li>
                <button
                  type="button"
                  onClick={acceptHere}
                  className="flex w-full items-center gap-2.5 px-5 py-3.5 text-start text-[15px] font-bold text-accent transition-colors duration-(--duration-fast) hover:bg-accent-soft"
                >
                  <GlobeIcon size={18} />
                  {acceptLabel}
                </button>
              </li>
              {rows.map((value) => {
                const seat = stage === "city" && value === region;
                const onward = stage === "region" || (stage === "city" && opensDistricts(value));
                const on = isSelected(value);
                return (
                  <li key={value}>
                    <button
                      type="button"
                      onClick={() => pickRow(value)}
                      aria-current={on || undefined}
                      className={`flex w-full items-center gap-2.5 px-5 py-3.5 text-start text-[15px] transition-colors duration-(--duration-fast) hover:bg-ground ${
                        on ? "font-bold text-accent" : "text-ink"
                      }`}
                    >
                      {on && <CheckIcon size={18} />}
                      <span className="flex-1">{seat ? PLACE_WORDS.seat(value) : value}</span>
                      {onward && (
                        <span className="text-ink-faint">
                          <ChevronOnward size={18} />
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
              {/* No «لا توجد نتائج» here: a filter's sheet always has its first row, as the app's
                  (`showAccept` with includeAll), so a search that matches nothing still leaves a way out. */}
            </ul>
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
