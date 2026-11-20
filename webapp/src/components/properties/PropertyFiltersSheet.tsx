// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import {
  AREA_DIGITS, MAX_AREA, MAX_PRICE, OFFER_GROUPS, OFFER_GROUP_LABEL, POSTED_SINCE, PRICE_DIGITS,
  SORT_TITLE, activeCount, boardAreaLabel, boardCountSteps, boardSearch, boardTypeGroup, boardWith, clearedBoard,
  groupDigits, isPriceSort, placeLabel, propertyTypesIn, wholeNumber, withPlace, type BoardChanges, type BoardFilters,
  type BoardSort,
} from "@/lib/models/boardFilters";
import {
  specNumber, specOptions, typeFilterOfferedUnder, typeFiltersFor, withSpec, type SpecValue, type TypeFilter,
  type TypeSpecs,
} from "@/lib/models/typeFilters";
import { BOARD_DRAWER } from "@/lib/models/boardWords";
import { PROPERTY_GROUPS, typeSpec } from "@/lib/generated/propertySchema";
import { FilterDrawer } from "@/components/boards/FilterDrawer";
import { PlacePicker } from "@/components/boards/PlacePicker";
import {
  Block, CountSteps, MoreSection, PlaceField, Pill, Pills, SectionTitle, SortRow, Span, SubLabel, ToggleChip,
} from "@/components/boards/DrawerParts";
import {
  AreaIcon, BathIcon, BedIcon, CategoryIcon, ChecklistIcon, DownIcon, FilterIcon, LayersIcon, NewestIcon, OldestIcon,
  PaymentsIcon, PlaceIcon, ScheduleIcon, SortIcon, TagIcon, TimeIcon, UpIcon,
} from "@/components/boards/icons";

/**
 * The property board's one drawer of filters and orders (owner, 17 Nov 2026), the app's `BoardFiltersSheet`:
 * «الفلترة» — نوع العرض, الموقع, نوع العقار, then, once ONE type is picked, «مواصفات {النوع}» (the app's 9008b09c4),
 * تاريخ النشر — then «الترتيب» — حسب الوقت (الأحدث أولًا, الأقدم أولًا), حسب السعر (both ways, the price from–to) — and
 * «المزيد من الفلاتر» for the area, rooms, bathrooms and floors, each in the type's own words and steps.
 *
 * Everything in it is a draft: nothing reaches the board until «عرض النتائج», which applies the whole set at once (one
 * board read). Closed any other way it changes nothing. Mounted fresh on each opening (the bar renders it inside
 * `<AnimatePresence>` while open), so the draft always starts from what the board shows. Every change to the draft is
 * built through the board's one rule (`boardWith`), so the drawer never holds a set the board cannot ask: the type
 * chips are only those the tab can hold, and a type's filters only those it is asked under the tab.
 */
const SORT_ICON: Record<BoardSort, React.ReactNode> = {
  newest: <NewestIcon size={19} />,
  oldest: <OldestIcon size={19} />,
  priceAsc: <UpIcon size={19} />,
  priceDesc: <DownIcon size={19} />,
};

const grouped = (n: number | null): string => (n === null ? "" : groupDigits(n));

export function PropertyFiltersSheet({
  initial,
  onClose,
  onApply,
}: {
  initial: BoardFilters;
  onClose: () => void;
  onApply: (next: BoardFilters) => void;
}) {
  /** The offer, place, type, time and order. The ranges live in the fields and steps and join it in [result]. */
  const [draft, setDraft] = useState(initial);
  const [priceMin, setPriceMin] = useState(grouped(initial.ranges.priceMin));
  const [priceMax, setPriceMax] = useState(grouped(initial.ranges.priceMax));
  const [areaMin, setAreaMin] = useState(grouped(initial.ranges.areaMin));
  const [areaMax, setAreaMax] = useState(grouped(initial.ranges.areaMax));
  const [rooms, setRooms] = useState(initial.ranges.rooms);
  const [baths, setBaths] = useState(initial.ranges.baths);
  // Opens by itself when something in it is applied: a closed section must never hide a filter narrowing the board.
  const [moreOpen, setMoreOpen] = useState(
    initial.ranges.areaMin !== null || initial.ranges.areaMax !== null || initial.ranges.rooms !== null
    || initial.ranges.baths !== null || "floors" in initial.specs,
  );
  const [picking, setPicking] = useState(false);

  /** A change to the draft, through the board's one rule. */
  const change = (c: BoardChanges) => setDraft(boardWith(draft, c));
  const setSpec = (key: string, value: SpecValue | null) => change({ specs: withSpec(draft.specs, key, value) });

  // «المزيد من الفلاتر» under the type and the tab picked: the area in the type's words or none, the count steps the
  // type's own or none, and its floors where it has them.
  const areaLabel = boardAreaLabel(draft.type, draft.offerGroup);
  const roomSteps = boardCountSteps(draft.type, draft.offerGroup, "rooms");
  const bathSteps = boardCountSteps(draft.type, draft.offerGroup, "baths");
  const ownFilters = typeFiltersFor(draft.type, draft.offerGroup);
  const countFilter = (param: "rooms" | "baths" | "floors") => ownFilters.find((f) => f.countParam === param) ?? null;
  const floors = countFilter("floors");

  // What the fields and steps hold. An area, rooms or bathrooms under a type that has none would match nothing: the
  // rule drops them from [result], as a tab on the board does.
  const typed = {
    priceMin: wholeNumber(priceMin, MAX_PRICE),
    priceMax: wholeNumber(priceMax, MAX_PRICE),
    areaMin: wholeNumber(areaMin, MAX_AREA),
    areaMax: wholeNumber(areaMax, MAX_AREA),
    rooms,
    baths,
  };
  const result = boardWith(draft, { ranges: typed });
  const spanError = (min: number | null, max: number | null, what: "للسعر" | "للمساحة") =>
    min !== null && max !== null && min > max ? BOARD_DRAWER.spanError(what) : null;
  const priceError = spanError(typed.priceMin, typed.priceMax, "للسعر");
  // Only while the area is shown: an error in a hidden block would hold «عرض النتائج» shut with nothing to fix.
  const areaError = areaLabel === null ? null : spanError(typed.areaMin, typed.areaMax, "للمساحة");
  const valid = priceError === null && areaError === null;
  const canClear = boardSearch(result).toString() !== boardSearch(clearedBoard(result)).toString();
  const count = activeCount(result);
  const moreApplied = [
    areaLabel !== null && (typed.areaMin !== null || typed.areaMax !== null),
    roomSteps.length > 0 && rooms !== null,
    bathSteps.length > 0 && baths !== null,
    floors !== null && "floors" in draft.specs,
  ].filter(Boolean).length;

  function clearAll() {
    setDraft(clearedBoard(draft));
    setPriceMin(""); setPriceMax(""); setAreaMin(""); setAreaMax("");
    setRooms(null); setBaths(null);
  }

  const group = boardTypeGroup(draft.type);
  const groupLabel = PROPERTY_GROUPS.find((g) => g.key === group)?.label ?? "";

  return (
    <FilterDrawer
      onClose={onClose}
      canClear={canClear}
      onClear={clearAll}
      applyCount={count}
      applyDisabled={!valid}
      onApply={() => valid && onApply(result)}
      onEscape={() => {
        if (!picking) return false;
        setPicking(false);
        return true;
      }}
      overlay={
        picking ? (
          <PlacePicker
            key="place"
            selected={{ city: draft.city, district: draft.district }}
            onBack={() => setPicking(false)}
            onPick={(place) => {
              setDraft(withPlace(draft, place.city, place.district));
              setPicking(false);
            }}
          />
        ) : null
      }
    >
      <SectionTitle icon={<FilterIcon size={17} />}>{BOARD_DRAWER.filtering}</SectionTitle>

      {/* 1. the offer: the board's primary tab, so always exactly one. */}
      <Block icon={<TagIcon size={16} />} title={BOARD_DRAWER.offer}>
        <Pills className="flex-nowrap!">
          {OFFER_GROUPS.map((g) => (
            <Pill key={g} grow selected={draft.offerGroup === g} onClick={() => change({ offerGroup: g })}>
              {OFFER_GROUP_LABEL[g]}
            </Pill>
          ))}
        </Pills>
      </Block>

      {/* 2. the place: المنطقة ← المدينة ← الحي, through the picker. */}
      <Block icon={<PlaceIcon size={16} />} title={BOARD_DRAWER.place}>
        <PlaceField
          label={placeLabel(draft)}
          set={draft.city !== ""}
          onOpen={() => setPicking(true)}
          onClear={() => setDraft(withPlace(draft, ""))}
        />
      </Block>

      {/* 3. the type: a group, then — inside the group chosen — one of its types. Only what the tab can hold: a bed
          space is never for sale, an off-plan project never for rent, and a group with no type under the tab is not
          shown. */}
      <Block icon={<CategoryIcon size={16} />} title={BOARD_DRAWER.type}>
        <Pills>
          <Pill selected={group === null} onClick={() => change({ type: "" })}>
            {BOARD_DRAWER.all}
          </Pill>
          {PROPERTY_GROUPS.filter((g) => typeFilterOfferedUnder(g.key, draft.offerGroup)).map((g) => (
            <Pill key={g.key} selected={group === g.key} onClick={() => change({ type: g.key })}>
              {g.label}
            </Pill>
          ))}
        </Pills>
        {group !== null && (
          <div key={group} className="rise-in mt-3 rounded-2xl bg-tint/25 p-3.5">
            <SubLabel>{BOARD_DRAWER.typesOf(groupLabel)}</SubLabel>
            <Pills>
              <Pill selected={draft.type === group} onClick={() => change({ type: group })}>
                {BOARD_DRAWER.all}
              </Pill>
              {propertyTypesIn(group).filter((t) => typeFilterOfferedUnder(t.key, draft.offerGroup)).map((t) => (
                <Pill key={t.key} selected={draft.type === t.key} onClick={() => change({ type: t.key })}>
                  {t.label}
                </Pill>
              ))}
            </Pills>
          </div>
        )}
      </Block>

      {/* 3b. «مواصفات {النوع}»: the ONE type's own questions, under the type picked. */}
      <TypeSpecsBlock type={draft.type} filters={ownFilters} specs={draft.specs} onSet={setSpec} />

      {/* 4. the time: posted within. */}
      <Block icon={<ScheduleIcon size={16} />} title={BOARD_DRAWER.since}>
        <Pills>
          {POSTED_SINCE.map((o) => (
            <Pill key={o.days} selected={draft.since === o.days} onClick={() => change({ since: o.days })}>
              {o.label}
            </Pill>
          ))}
        </Pills>
      </Block>

      <div className="h-2" />
      <SectionTitle icon={<SortIcon size={17} />}>{BOARD_DRAWER.ordering}</SectionTitle>

      <Block icon={<TimeIcon size={16} />} title={BOARD_DRAWER.byTime}>
        <div className="flex flex-col gap-2">
          {(["newest", "oldest"] as const).map((s) => (
            <SortRow key={s} selected={draft.sort === s} icon={SORT_ICON[s]} title={SORT_TITLE[s]}
              onClick={() => change({ sort: s })} />
          ))}
        </div>
      </Block>

      <Block icon={<PaymentsIcon size={16} />} title={BOARD_DRAWER.byPrice}>
        <div className="flex flex-col gap-2">
          {(["priceAsc", "priceDesc"] as const).map((s) => (
            <SortRow key={s} selected={draft.sort === s} icon={SORT_ICON[s]} title={SORT_TITLE[s]}
              onClick={() => change({ sort: s })} />
          ))}
        </div>
        {isPriceSort(draft.sort) && (
          <p key="unpriced" className="rise-in mt-2 text-[12px] text-ink-faint">{BOARD_DRAWER.unpricedLast}</p>
        )}
        <div className="mt-4">
          <SubLabel>{BOARD_DRAWER.priceRange}</SubLabel>
          <Span
            min={priceMin}
            max={priceMax}
            onMin={setPriceMin}
            onMax={setPriceMax}
            unit={BOARD_DRAWER.riyal}
            maxDigits={PRICE_DIGITS}
            error={priceError}
            labels={[`${BOARD_DRAWER.priceRange} ${BOARD_DRAWER.from}`, `${BOARD_DRAWER.priceRange} ${BOARD_DRAWER.to}`]}
          />
        </div>
      </Block>

      <MoreSection title={BOARD_DRAWER.more} applied={moreApplied} open={moreOpen} onToggle={() => setMoreOpen(!moreOpen)}>
        {areaLabel !== null && (
          <Block icon={<AreaIcon size={16} />} title={areaLabel}>
            <Span
              min={areaMin}
              max={areaMax}
              onMin={setAreaMin}
              onMax={setAreaMax}
              unit={BOARD_DRAWER.sqm}
              maxDigits={AREA_DIGITS}
              error={areaError}
              labels={[`${areaLabel} ${BOARD_DRAWER.from}`, `${areaLabel} ${BOARD_DRAWER.to}`]}
            />
          </Block>
        )}
        {roomSteps.length > 0 && (
          <Block icon={<BedIcon size={16} />} title={countFilter("rooms")?.field.label ?? BOARD_DRAWER.rooms}>
            <CountSteps value={rooms} onChange={setRooms} steps={roomSteps} />
          </Block>
        )}
        {bathSteps.length > 0 && (
          <Block icon={<BathIcon size={16} />} title={countFilter("baths")?.field.label ?? BOARD_DRAWER.baths}>
            <CountSteps value={baths} onChange={setBaths} steps={bathSteps} />
          </Block>
        )}
        {floors !== null && (
          <Block icon={<LayersIcon size={16} />} title={floors.field.label}>
            <CountSteps
              value={specNumber(draft.specs, "floors")}
              onChange={(n) => setSpec("floors", n === null ? null : { min: n })}
              steps={floors.steps}
            />
          </Block>
        )}
      </MoreSection>
    </FilterDrawer>
  );
}

/** The question's words, and its unit where it has one: «عرض الشارع (م)» (`_specTitle`). */
const specTitle = (f: TypeFilter): string =>
  f.field.unit === undefined ? f.field.label : BOARD_DRAWER.withUnit(f.field.label, f.field.unit);

/**
 * 3b. «مواصفات {النوع}» (`_typeSpecsBlock`): the ONE type's own questions as filters, under the type picked (owner, 19
 * Nov 2026: «the filters should show the filters that are linked to that type only»). The yes/no questions are one row
 * of toggles under «المزايا», a choice offers its options (any of those picked matches), a number its steps; the counts
 * sit with the area under «المزيد من الفلاتر». Only what the type is asked under the tab (`typeFiltersFor`); nothing at
 * all for a group, every type, or a type with no list of its own.
 */
function TypeSpecsBlock({
  type,
  filters,
  specs,
  onSet,
}: {
  type: string;
  filters: readonly TypeFilter[];
  specs: TypeSpecs;
  onSet: (key: string, value: SpecValue | null) => void;
}) {
  const spec = typeSpec(type);
  const own = filters.filter((f) => f.countParam === null);
  if (!spec || own.length === 0) return null;
  const yesNo = own.filter((f) => f.mode === "has");
  return (
    <Block icon={<ChecklistIcon size={16} />} title={BOARD_DRAWER.specsOf(spec.label)}>
      {/* Keyed by the type: a new type's questions rise in as one. */}
      <div key={type} data-type-specs={type} className="rise-in flex flex-col gap-4 rounded-2xl bg-tint/25 p-3.5">
        {yesNo.length > 0 && (
          <div>
            <SubLabel>{BOARD_DRAWER.features}</SubLabel>
            <div className="flex flex-wrap gap-2">
              {yesNo.map((f) => (
                <ToggleChip key={f.key} on={specs[f.key] === true} onClick={() => onSet(f.key, specs[f.key] === true ? null : true)}>
                  {f.field.label}
                </ToggleChip>
              ))}
            </div>
          </div>
        )}
        {own.filter((f) => f.mode !== "has").map((f) => (
          <div key={f.key}>
            <SubLabel>{specTitle(f)}</SubLabel>
            <SpecChoice f={f} specs={specs} onSet={onSet} />
          </div>
        ))}
      </div>
    </Block>
  );
}

/** One question's control (`_specChoice`): its options, each on or off, kept in the question's own order; or «الكل»
 *  and its steps — «15+» at least, «حتى 3» at most, «الأرضي» for a ground floor. */
function SpecChoice({
  f,
  specs,
  onSet,
}: {
  f: TypeFilter;
  specs: TypeSpecs;
  onSet: (key: string, value: SpecValue | null) => void;
}) {
  if (f.mode === "anyOf") {
    const chosen = specOptions(specs, f.key);
    return (
      <div className="flex flex-wrap gap-2">
        {f.options.map((o) => (
          <ToggleChip
            key={o}
            on={chosen.includes(o)}
            onClick={() => {
              const next = chosen.includes(o) ? chosen.filter((x) => x !== o) : [...chosen, o];
              onSet(f.key, f.options.filter((x) => next.includes(x)));
            }}
          >
            {o}
          </ToggleChip>
        ))}
      </div>
    );
  }
  const least = f.mode === "atLeast";
  return (
    <CountSteps
      value={specNumber(specs, f.key)}
      onChange={(n) => onSet(f.key, n === null ? null : least ? { min: n } : { max: n })}
      steps={f.steps}
      label={least ? (n) => `${n}+` : (n) => (f.key === "floorNumber" && n === 0 ? BOARD_DRAWER.ground : BOARD_DRAWER.upTo(n))}
      ltr={least}
    />
  );
}
