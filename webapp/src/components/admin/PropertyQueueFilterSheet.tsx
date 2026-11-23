// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { FilterDrawer } from "@/components/boards/FilterDrawer";
import { PlacePicker, type PlaceValue } from "@/components/boards/PlacePicker";
import { Block, Pill, Pills } from "@/components/boards/DrawerParts";
import { AreaIcon, CategoryIcon, ChecklistIcon, ChevronDown, LayersIcon, PaymentsIcon, PlaceIcon, ScheduleIcon, TagIcon } from "@/components/boards/icons";
import { EASE, FAST, seconds } from "@/lib/motion";
import { OFFER_TYPES, PROPERTY_TYPES } from "@/lib/generated/propertySchema";
import { ADVERTISER_ROLE_LABEL } from "@/lib/models/property";
import {
  DEFAULT_QUEUE_FILTER, QUEUE_FILTER_COPY as COPY, applyDraft, draftOf, propertyQueuePlaceIds, type PropertyQueueFilter,
  type QueueDraft,
} from "@/lib/models/propertyQueueFilter";
import type { PlaceNames } from "@/lib/api/placeNames";

/**
 * «تصفية الإعلانات» (the app's `showPropertyQueueFilterSheet`, property_queue_filters.dart): the moderators' queue narrowed
 * by type, offer, the advertiser's role, place, licence, dispute, photographs, price, area and the days waited — the one
 * drawer the boards use, in the app's words. A draft, applied whole by «تطبيق» and changing nothing when closed any other
 * way: a number that is not one, or a range that cannot be asked, is said beside the buttons and the sheet stays open.
 * Mounted fresh on each opening (the bar renders it inside `<AnimatePresence>`), so the draft starts from what the queue
 * shows.
 */
export function PropertyQueueFilterSheet({
  current,
  names,
  onClose,
  onApply,
}: {
  /** The queue's question as it stands, the search box's text with it: what the sheet hands back keeps its search and order. */
  current: PropertyQueueFilter;
  names: PlaceNames;
  onClose: () => void;
  onApply: (next: PropertyQueueFilter) => void;
}) {
  const [draft, setDraft] = useState<QueueDraft>(() => draftOf(current));
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const change = (c: Partial<QueueDraft>) => setDraft((d) => ({ ...d, ...c }));

  /** The board's picker, mapped by `propertyQueuePlaceIds`; a place the catalogue does not hold is said, and the place left as it was. */
  function pick(place: PlaceValue) {
    setPicking(false);
    const ids = propertyQueuePlaceIds(names, place);
    if (ids === null) {
      setError(COPY.placeUnknown);
      return;
    }
    setError(null);
    change(ids);
  }

  function apply() {
    const out = applyDraft(current, draft);
    if (!out.ok) {
      setError(out.message);
      return;
    }
    onApply(out.filter);
  }

  return (
    <FilterDrawer
      onClose={onClose}
      canClear
      onClear={() => {
        setDraft(draftOf(DEFAULT_QUEUE_FILTER));
        setError(null);
      }}
      applyCount={0}
      showCount={false}
      applyDisabled={false}
      onApply={apply}
      words={{ title: COPY.sheetTitle, clearAll: COPY.reset, apply: COPY.apply }}
      onEscape={() => {
        if (!picking) return false;
        setPicking(false);
        return true;
      }}
      notice={
        error === null ? null : (
          <motion.p
            key="error"
            role="alert"
            data-queue-sheet-error=""
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: seconds(FAST), ease: EASE.enter }}
            className="mb-2.5 text-[12.5px] font-medium text-red-700"
          >
            {error}
          </motion.p>
        )
      }
      overlay={
        picking ? (
          <PlacePicker
            key="place"
            selected={{ city: placeCity(draft, names), district: names.districtName(draft.districtId) }}
            onBack={() => setPicking(false)}
            onPick={pick}
          />
        ) : null
      }
    >
      <PropertyQueueSheetBody draft={draft} names={names} onChange={change} onOpenPlace={() => setPicking(true)} />
    </FilterDrawer>
  );
}

/** The city the picker opens on: a province's own row's name when a province is the filter (`_pickPlace`'s `selected`). */
const placeCity = (d: QueueDraft, names: PlaceNames): string => names.cityName(d.regionId !== null ? d.regionId : d.cityId);

/** What the place button shows (`_placeLabel`): the province by name, else the district first, the rung the reader is checking. */
export function placeLabelOf(d: Pick<QueueDraft, "regionId" | "cityId" | "districtId">, names: PlaceNames): string {
  if (d.regionId !== null) return names.cityName(d.regionId);
  if (d.cityId === null) return COPY.placeAny;
  const city = names.cityName(d.cityId);
  const district = names.districtName(d.districtId);
  if (city.trim() === "") return "";
  return district.trim() === "" ? city : `${district} — ${city}`;
}

/** The sheet's fields, in the app's order, drawn from the draft alone (so the markup can be read without the drawer's portal). */
export function PropertyQueueSheetBody({
  draft,
  names,
  onChange,
  onOpenPlace,
}: {
  draft: QueueDraft;
  names: PlaceNames;
  onChange: (c: Partial<QueueDraft>) => void;
  onOpenPlace: () => void;
}) {
  const roles = Object.entries(ADVERTISER_ROLE_LABEL);
  return (
    <div data-queue-sheet="">
      <Block icon={<CategoryIcon size={17} />} title={COPY.type}>
        <Select
          label={COPY.type}
          value={draft.propertyType}
          options={PROPERTY_TYPES.map((t) => [t.key, t.label])}
          onChange={(propertyType) => onChange({ propertyType })}
        />
      </Block>
      <Block icon={<TagIcon size={17} />} title={COPY.offer}>
        <Select
          label={COPY.offer}
          value={draft.offerType}
          options={OFFER_TYPES.map((o) => [o.key, o.label])}
          onChange={(offerType) => onChange({ offerType })}
        />
      </Block>
      <Block icon={<LayersIcon size={17} />} title={COPY.role}>
        <Choice<string>
          value={draft.advertiserRole}
          options={[[null, COPY.all], ...roles.map(([k, l]): [string, string] => [k, l])]}
          onPick={(advertiserRole) => onChange({ advertiserRole })}
        />
      </Block>
      <Block icon={<PlaceIcon size={17} />} title={COPY.place}>
        <button
          type="button"
          data-queue-place=""
          onClick={onOpenPlace}
          className="flex min-h-12 w-full items-center gap-2 rounded-2xl border border-line bg-surface ps-3.5 pe-3 text-start text-[14px] transition-[border-color,background-color,transform,scale] duration-(--duration-fast) hover:border-accent/40 active:scale-[0.99]"
        >
          <span className="text-accent">
            <PlaceIcon size={19} />
          </span>
          <span className="min-w-0 flex-1 truncate py-2.5">{placeLabelOf(draft, names)}</span>
          <span aria-hidden="true" className="text-ink-faint">
            <ChevronDown size={18} />
          </span>
        </button>
      </Block>
      <Block icon={<ChecklistIcon size={17} />} title={COPY.licence}>
        <Choice<"valid" | "lapsed">
          value={draft.licence}
          options={[[null, COPY.all], ["valid", COPY.licenceValid], ["lapsed", COPY.licenceLapsed]]}
          onPick={(licence) => onChange({ licence })}
        />
      </Block>
      <Block icon={<ChecklistIcon size={17} />} title={COPY.disputes}>
        <Choice<boolean>
          value={draft.hasDisputes}
          options={[[null, COPY.all], [true, COPY.disputesYes], [false, COPY.disputesNo]]}
          onPick={(hasDisputes) => onChange({ hasDisputes })}
        />
      </Block>
      <Block icon={<LayersIcon size={17} />} title={COPY.photos}>
        <Choice<boolean>
          value={draft.hasPhotos}
          options={[[null, COPY.all], [true, COPY.photosYes], [false, COPY.photosNo]]}
          onPick={(hasPhotos) => onChange({ hasPhotos })}
        />
      </Block>
      <Block icon={<PaymentsIcon size={17} />} title={COPY.price}>
        <Range
          heading={COPY.price}
          from={draft.priceMin}
          to={draft.priceMax}
          fromLabel={COPY.from}
          toLabel={COPY.to}
          onFrom={(priceMin) => onChange({ priceMin })}
          onTo={(priceMax) => onChange({ priceMax })}
        />
      </Block>
      <Block icon={<AreaIcon size={17} />} title={COPY.area}>
        <Range
          heading={COPY.area}
          from={draft.areaMin}
          to={draft.areaMax}
          fromLabel={COPY.from}
          toLabel={COPY.to}
          onFrom={(areaMin) => onChange({ areaMin })}
          onTo={(areaMax) => onChange({ areaMax })}
        />
      </Block>
      <Block icon={<ScheduleIcon size={17} />} title={COPY.waiting}>
        <Range
          whole
          heading={COPY.waiting}
          from={draft.waitOver}
          to={draft.waitUnder}
          fromLabel={COPY.waitingAtLeast}
          toLabel={COPY.waitingUnder}
          onFrom={(waitOver) => onChange({ waitOver })}
          onTo={(waitUnder) => onChange({ waitUnder })}
        />
      </Block>
    </div>
  );
}

/** A dropdown of «الكل» and the options (the app's `_dropdown`): a native select, so a phone's own list opens under a finger. */
function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: [string, string][];
  onChange: (next: string | null) => void;
}) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        className="h-12 w-full appearance-none rounded-2xl border border-line bg-surface ps-3.5 pe-10 text-[14px] text-ink outline-none transition-[border-color,box-shadow] duration-(--duration-fast) hover:border-accent/40 focus:border-accent focus:ring-4 focus:ring-accent/10"
      >
        <option value="">{COPY.all}</option>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 end-3.5 flex items-center text-ink-faint">
        <ChevronDown size={18} />
      </span>
    </div>
  );
}

/** One of a few choices, «الكل» first (the app's `_choices`): the pills share a highlight that slides to the one chosen. */
function Choice<T extends string | boolean>({
  value,
  options,
  onPick,
}: {
  value: T | null;
  options: [T | null, string][];
  onPick: (next: T | null) => void;
}) {
  return (
    <Pills>
      {options.map(([v, text]) => (
        <Pill key={text} selected={value === v} onClick={() => onPick(v)}>
          {text}
        </Pill>
      ))}
    </Pills>
  );
}

/**
 * Two number fields (the app's `_range`): «من» and «إلى», each its words, read when «تطبيق» is pressed — Arabic-Indic digits,
 * the Arabic decimal mark and thousands marks understood (`queueNumber`). A price and an area take a decimal; the days
 * waited are whole.
 */
function Range({
  heading,
  from,
  to,
  fromLabel,
  toLabel,
  onFrom,
  onTo,
  whole = false,
}: {
  heading: string;
  from: string;
  to: string;
  fromLabel: string;
  toLabel: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  whole?: boolean;
}) {
  const field = (value: string, label: string, onChange: (v: string) => void) => (
    <label className="block min-w-0 flex-1">
      <span className="mb-1 block text-[11.5px] font-semibold text-ink-muted">{label}</span>
      <input
        type="text"
        dir="ltr"
        inputMode={whole ? "numeric" : "decimal"}
        autoComplete="off"
        aria-label={`${heading} ${label}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-left text-[15px] tabular-nums text-ink outline-none transition-[border-color,box-shadow] duration-(--duration-fast) placeholder:text-ink-faint hover:border-accent/40 focus:border-accent focus:ring-4 focus:ring-accent/10"
      />
    </label>
  );
  return (
    <div className="flex items-end gap-2.5" dir="rtl">
      {field(from, fromLabel, onFrom)}
      <span aria-hidden="true" className="mb-6 h-px w-3 shrink-0 bg-line" />
      {field(to, toLabel, onTo)}
    </div>
  );
}
