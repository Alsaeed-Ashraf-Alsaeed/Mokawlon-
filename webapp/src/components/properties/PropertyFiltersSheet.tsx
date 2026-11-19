// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import {
  AREA_DIGITS, MAX_AREA, MAX_PRICE, OFFER_GROUPS, OFFER_GROUP_LABEL, POSTED_SINCE, PRICE_DIGITS,
  SORT_TITLE, boardSearch, boardTypeGroup, boardTypeHasRooms, clearedBoard, groupDigits, isPriceSort, placeLabel,
  propertyTypesIn, wholeNumber, withPlace, type BoardFilters, type BoardSort,
} from "@/lib/models/boardFilters";
import { BOARD_DRAWER } from "@/lib/models/boardWords";
import { PROPERTY_GROUPS } from "@/lib/generated/propertySchema";
import { FilterDrawer } from "@/components/boards/FilterDrawer";
import { PlacePicker } from "@/components/boards/PlacePicker";
import {
  Block, CountSteps, MoreSection, PlaceField, Pill, Pills, SectionTitle, SortRow, Span, SubLabel,
} from "@/components/boards/DrawerParts";
import {
  AreaIcon, BathIcon, BedIcon, CategoryIcon, DownIcon, FilterIcon, NewestIcon, OldestIcon, PaymentsIcon, PlaceIcon,
  ScheduleIcon, SortIcon, TagIcon, TimeIcon, UpIcon,
} from "@/components/boards/icons";

/**
 * The property board's one drawer of filters and orders (owner, 17 Nov 2026), the app's `BoardFiltersSheet`:
 * «الفلترة» — نوع العرض, الموقع, نوع العقار, تاريخ النشر — then «الترتيب» — حسب الوقت (الأحدث أولًا, الأقدم أولًا),
 * حسب السعر (both ways, the price from–to) — and «المزيد من الفلاتر» for the area, rooms and bathrooms.
 *
 * Everything in it is a draft: nothing reaches the board until «عرض النتائج», which applies the whole set at once (one
 * board read). Closed any other way it changes nothing. Mounted fresh on each opening (the bar renders it inside
 * `<AnimatePresence>` while open), so the draft always starts from what the board shows.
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
    || initial.ranges.baths !== null,
  );
  const [picking, setPicking] = useState(false);

  const hasRooms = boardTypeHasRooms(draft.type);
  const result: BoardFilters = {
    ...draft,
    ranges: {
      priceMin: wholeNumber(priceMin, MAX_PRICE),
      priceMax: wholeNumber(priceMax, MAX_PRICE),
      areaMin: wholeNumber(areaMin, MAX_AREA),
      areaMax: wholeNumber(areaMax, MAX_AREA),
      // Rooms under a land filter would match nothing: a type that has none drops them.
      rooms: hasRooms ? rooms : null,
      baths: hasRooms ? baths : null,
    },
  };
  const spanError = (min: number | null, max: number | null, what: "للسعر" | "للمساحة") =>
    min !== null && max !== null && min > max ? BOARD_DRAWER.spanError(what) : null;
  const priceError = spanError(result.ranges.priceMin, result.ranges.priceMax, "للسعر");
  const areaError = spanError(result.ranges.areaMin, result.ranges.areaMax, "للمساحة");
  const valid = priceError === null && areaError === null;
  const canClear = boardSearch(result).toString() !== boardSearch(clearedBoard(result)).toString();
  const count = [
    result.city !== "", result.type !== "", result.since !== 0, result.sort !== "newest",
    result.ranges.priceMin !== null || result.ranges.priceMax !== null,
    result.ranges.areaMin !== null || result.ranges.areaMax !== null,
    result.ranges.rooms !== null, result.ranges.baths !== null,
  ].filter(Boolean).length;
  const moreApplied = [
    result.ranges.areaMin !== null || result.ranges.areaMax !== null,
    result.ranges.rooms !== null,
    result.ranges.baths !== null,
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
        <Pills className="!flex-nowrap">
          {OFFER_GROUPS.map((g) => (
            <Pill key={g} grow selected={draft.offerGroup === g} onClick={() => setDraft({ ...draft, offerGroup: g })}>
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

      {/* 3. the type: a group, then — inside the group chosen — one of its types. */}
      <Block icon={<CategoryIcon size={16} />} title={BOARD_DRAWER.type}>
        <Pills>
          <Pill selected={group === null} onClick={() => setDraft({ ...draft, type: "" })}>
            {BOARD_DRAWER.all}
          </Pill>
          {PROPERTY_GROUPS.map((g) => (
            <Pill key={g.key} selected={group === g.key} onClick={() => setDraft({ ...draft, type: g.key })}>
              {g.label}
            </Pill>
          ))}
        </Pills>
        {group !== null && (
          <div key={group} className="rise-in mt-3 rounded-2xl bg-tint/25 p-3.5">
            <SubLabel>{BOARD_DRAWER.typesOf(groupLabel)}</SubLabel>
            <Pills>
              <Pill selected={draft.type === group} onClick={() => setDraft({ ...draft, type: group })}>
                {BOARD_DRAWER.all}
              </Pill>
              {propertyTypesIn(group).map((t) => (
                <Pill key={t.key} selected={draft.type === t.key} onClick={() => setDraft({ ...draft, type: t.key })}>
                  {t.label}
                </Pill>
              ))}
            </Pills>
          </div>
        )}
      </Block>

      {/* 4. the time: posted within. */}
      <Block icon={<ScheduleIcon size={16} />} title={BOARD_DRAWER.since}>
        <Pills>
          {POSTED_SINCE.map((o) => (
            <Pill key={o.days} selected={draft.since === o.days} onClick={() => setDraft({ ...draft, since: o.days })}>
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
              onClick={() => setDraft({ ...draft, sort: s })} />
          ))}
        </div>
      </Block>

      <Block icon={<PaymentsIcon size={16} />} title={BOARD_DRAWER.byPrice}>
        <div className="flex flex-col gap-2">
          {(["priceAsc", "priceDesc"] as const).map((s) => (
            <SortRow key={s} selected={draft.sort === s} icon={SORT_ICON[s]} title={SORT_TITLE[s]}
              onClick={() => setDraft({ ...draft, sort: s })} />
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
        <Block icon={<AreaIcon size={16} />} title={BOARD_DRAWER.area}>
          <Span
            min={areaMin}
            max={areaMax}
            onMin={setAreaMin}
            onMax={setAreaMax}
            unit={BOARD_DRAWER.sqm}
            maxDigits={AREA_DIGITS}
            error={areaError}
            labels={[`${BOARD_DRAWER.area} ${BOARD_DRAWER.from}`, `${BOARD_DRAWER.area} ${BOARD_DRAWER.to}`]}
          />
        </Block>
        {hasRooms && (
          <>
            <Block icon={<BedIcon size={16} />} title={BOARD_DRAWER.rooms}>
              <CountSteps value={rooms} onChange={setRooms} />
            </Block>
            <Block icon={<BathIcon size={16} />} title={BOARD_DRAWER.baths}>
              <CountSteps value={baths} onChange={setBaths} />
            </Block>
          </>
        )}
      </MoreSection>
    </FilterDrawer>
  );
}
