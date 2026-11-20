// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import {
  MARKET_CONDITIONS, MARKET_FAMILIES, MARKET_OFFER_GROUPS, MAX_BRAND, MAX_MARKET_PRICE, MAX_QTY, QTY_DIGITS,
  clearedMarket, marketCategoryFamily, marketCategoryGroup, marketSearch, typedBrand, type MarketFilters,
  type MarketSort,
} from "@/lib/models/marketFilters";
import {
  POSTED_SINCE, PRICE_DIGITS, SORT_TITLE, groupDigits, placeLabel, wholeNumber,
} from "@/lib/models/boardFilters";
import { BOARD_DRAWER, MARKET_DRAWER } from "@/lib/models/boardWords";
import { CONDITION_LABEL } from "@/lib/models/listing";
import {
  LISTING_FAMILY_LABEL, OFFER_GROUP_LABEL, groupInfo, groupsInFamily, typesInGroup, type ListingFamily,
} from "@/lib/generated/listingSchema";
import { FilterDrawer } from "@/components/boards/FilterDrawer";
import { PlacePicker } from "@/components/boards/PlacePicker";
import {
  Block, MoreSection, NumberField, PlaceField, Pill, Pills, SectionTitle, SortRow, Span, SubLabel, Toggle,
} from "@/components/boards/DrawerParts";
import {
  BoxIcon, BrandIcon, CategoryIcon, CloseIcon, ConditionIcon, DownIcon, FilterIcon, NewestIcon, OldestIcon,
  PaymentsIcon, PlaceIcon, ScheduleIcon, SortIcon, TagIcon, TimeIcon, TruckIcon, UpIcon,
} from "@/components/boards/icons";
import { TAP_BAND } from "@/components/boards/tapBand";

/**
 * The goods board's one drawer of filters and orders (owner, 17 Nov 2026: «do the same for the goods», as the
 * property board's), the app's `MarketFiltersSheet`: «الفلترة» — نوع العرض, الموقع, الصنف, الحالة, تاريخ النشر — then
 * «الترتيب» — by time, by price, and the price from–to — and «المزيد من الفلاتر» for the quantity, the brand and
 * delivery. A draft until «عرض النتائج» (one board read); closed any other way it changes nothing.
 *
 * «الصنف» in three rungs: the family → its groups → the group's types. A family navigates only («اختر فئة لتضييق
 * النتائج»): مواد بناء holds 74 types and H1 takes ten keys at once, so the family is the drawer's, never the filter's.
 */
const SORT_ICON: Record<MarketSort, React.ReactNode> = {
  newest: <NewestIcon size={19} />,
  oldest: <OldestIcon size={19} />,
  priceAsc: <UpIcon size={19} />,
  priceDesc: <DownIcon size={19} />,
};

const grouped = (n: number | null): string => (n === null ? "" : groupDigits(n));

export function MarketFiltersSheet({
  initial,
  onClose,
  onApply,
}: {
  initial: MarketFilters;
  onClose: () => void;
  onApply: (next: MarketFilters) => void;
}) {
  const [draft, setDraft] = useState(initial);
  /** The family open in «الصنف»: navigation only, starting on the family of what is applied. */
  const [family, setFamily] = useState<ListingFamily | null>(() => marketCategoryFamily(initial.category));
  const [priceMin, setPriceMin] = useState(grouped(initial.ranges.priceMin));
  const [priceMax, setPriceMax] = useState(grouped(initial.ranges.priceMax));
  const [qty, setQty] = useState(grouped(initial.ranges.qtyMin));
  const [brand, setBrand] = useState(initial.ranges.brand);
  const [deliveryOnly, setDeliveryOnly] = useState(initial.ranges.deliveryOnly);
  // Opens by itself when something in it is applied: a closed section must never hide a filter narrowing the board.
  const [moreOpen, setMoreOpen] = useState(
    initial.ranges.qtyMin !== null || initial.ranges.brand !== "" || initial.ranges.deliveryOnly,
  );
  const [picking, setPicking] = useState(false);

  /** Read at the press: a field typed into and «عرض النتائج» pressed at once applies what was typed. */
  const result: MarketFilters = {
    ...draft,
    ranges: {
      priceMin: wholeNumber(priceMin, MAX_MARKET_PRICE),
      priceMax: wholeNumber(priceMax, MAX_MARKET_PRICE),
      qtyMin: wholeNumber(qty, MAX_QTY),
      brand: typedBrand(brand),
      deliveryOnly,
    },
  };
  const r = result.ranges;
  const priceError =
    r.priceMin !== null && r.priceMax !== null && r.priceMin > r.priceMax ? MARKET_DRAWER.priceError : null;
  const valid = priceError === null;
  const canClear = marketSearch(result).toString() !== marketSearch(clearedMarket(result)).toString();
  const count = [
    result.city !== "", result.category !== "", result.condition !== null, result.since !== 0,
    result.sort !== "newest", r.priceMin !== null || r.priceMax !== null, r.qtyMin !== null, r.brand !== "",
    r.deliveryOnly,
  ].filter(Boolean).length;
  const moreApplied = [r.qtyMin !== null, r.brand !== "", r.deliveryOnly].filter(Boolean).length;

  function clearAll() {
    setDraft(clearedMarket(draft));
    setFamily(null);
    setPriceMin(""); setPriceMax(""); setQty(""); setBrand("");
    setDeliveryOnly(false);
  }

  const group = marketCategoryGroup(draft.category);
  const groupLabel = group ? (groupInfo(group)?.label ?? "") : "";
  const place = { city: draft.city, district: draft.district };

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
            selected={place}
            onBack={() => setPicking(false)}
            onPick={(p) => {
              // The picker names the حي with its city, or none: a new city never keeps the old one's.
              setDraft({ ...draft, city: p.city, district: p.city ? p.district : "" });
              setPicking(false);
            }}
          />
        ) : null
      }
    >
      <SectionTitle icon={<FilterIcon size={17} />}>{BOARD_DRAWER.filtering}</SectionTitle>

      <Block icon={<TagIcon size={16} />} title={BOARD_DRAWER.offer}>
        <Pills className="flex-nowrap!">
          {MARKET_OFFER_GROUPS.map((g) => (
            <Pill key={g} grow selected={draft.offerGroup === g} onClick={() => setDraft({ ...draft, offerGroup: g })}>
              {OFFER_GROUP_LABEL[g]}
            </Pill>
          ))}
        </Pills>
      </Block>

      <Block icon={<PlaceIcon size={16} />} title={BOARD_DRAWER.place}>
        <PlaceField
          label={placeLabel(place)}
          set={draft.city !== ""}
          onOpen={() => setPicking(true)}
          onClear={() => setDraft({ ...draft, city: "", district: "" })}
        />
      </Block>

      {/* The category: the family (navigation), then its groups, then — inside the group chosen — its types. */}
      <Block icon={<CategoryIcon size={16} />} title={MARKET_DRAWER.category}>
        <Pills>
          <Pill
            selected={family === null}
            onClick={() => {
              setFamily(null);
              setDraft({ ...draft, category: "" });
            }}
          >
            {BOARD_DRAWER.all}
          </Pill>
          {MARKET_FAMILIES.map((f) => (
            <Pill
              key={f}
              selected={family === f}
              onClick={() => {
                if (family === f) return;
                setFamily(f);
                // A group of another family is not a narrowing of this one.
                setDraft({ ...draft, category: "" });
              }}
            >
              {LISTING_FAMILY_LABEL[f]}
            </Pill>
          ))}
        </Pills>
        <AnimatePresence initial={false} mode="popLayout">
          {family !== null && (
            <motion.div
              key={family}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: seconds(FAST) } }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
              className="mt-3 rounded-2xl bg-tint/25 p-3.5"
            >
              <SubLabel>{MARKET_DRAWER.groupsOf(LISTING_FAMILY_LABEL[family])}</SubLabel>
              {group === null && <p className="mb-2 text-[12px] text-ink-faint">{MARKET_DRAWER.familyHint}</p>}
              <Pills>
                {groupsInFamily(family).map((g) => (
                  <Pill key={g.key} selected={group === g.key} onClick={() => setDraft({ ...draft, category: g.key })}>
                    {g.label}
                  </Pill>
                ))}
              </Pills>
            </motion.div>
          )}
        </AnimatePresence>
        {group !== null && family !== null && groupInfo(group)?.family === family && (
          <div key={group} className="rise-in mt-3 rounded-2xl bg-tint/25 p-3.5">
            <SubLabel>{BOARD_DRAWER.typesOf(groupLabel)}</SubLabel>
            <Pills>
              <Pill selected={draft.category === group} onClick={() => setDraft({ ...draft, category: group })}>
                {BOARD_DRAWER.all}
              </Pill>
              {typesInGroup(group).map((t) => (
                <Pill key={t.key} selected={draft.category === t.key} onClick={() => setDraft({ ...draft, category: t.key })}>
                  {t.label}
                </Pill>
              ))}
            </Pills>
          </div>
        )}
      </Block>

      {/* The condition: what a buyer asks first. «لم تُذكر» is not offered: nobody shops for it. */}
      <Block icon={<ConditionIcon size={16} />} title={MARKET_DRAWER.condition}>
        <Pills>
          <Pill selected={draft.condition === null} onClick={() => setDraft({ ...draft, condition: null })}>
            {BOARD_DRAWER.all}
          </Pill>
          {MARKET_CONDITIONS.map((c) => (
            <Pill key={c} selected={draft.condition === c} onClick={() => setDraft({ ...draft, condition: c })}>
              {CONDITION_LABEL[c]}
            </Pill>
          ))}
        </Pills>
      </Block>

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
        {(draft.sort === "priceAsc" || draft.sort === "priceDesc") && (
          <p key="unpriced" className="rise-in mt-2 text-[12px] text-ink-faint">{MARKET_DRAWER.unpricedLast}</p>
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
        <Block icon={<BoxIcon size={16} />} title={MARKET_DRAWER.qty}>
          <div className="flex">
            <NumberField value={qty} onChange={setQty} placeholder={MARKET_DRAWER.qtyHint} maxDigits={QTY_DIGITS}
              label={MARKET_DRAWER.qty} />
          </div>
        </Block>
        <Block icon={<BrandIcon size={16} />} title={MARKET_DRAWER.brand}>
          <div className="relative">
            <input
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              maxLength={MAX_BRAND}
              placeholder={MARKET_DRAWER.brandHint}
              aria-label={MARKET_DRAWER.brand}
              className="h-12 w-full rounded-xl border border-line bg-surface pe-11 ps-3.5 text-[15px] text-ink outline-none transition-[border-color,box-shadow] duration-(--duration-fast) placeholder:text-ink-faint hover:border-accent/40 focus:border-accent focus:ring-4 focus:ring-accent/10"
            />
            {brand !== "" && (
              <button
                type="button"
                onClick={() => setBrand("")}
                title={MARKET_DRAWER.clearBrand}
                aria-label={MARKET_DRAWER.clearBrand}
                className={`absolute inset-y-0 end-1.5 my-auto grid size-9 place-items-center rounded-full text-ink-muted transition-[background-color,transform,scale] duration-(--duration-fast) hover:bg-ground active:scale-90 ${TAP_BAND}`}
              >
                <CloseIcon size={16} />
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[12px] text-ink-faint">{MARKET_DRAWER.brandNote}</p>
        </Block>
        <Toggle on={deliveryOnly} onChange={setDeliveryOnly} icon={<TruckIcon size={18} />} label={MARKET_DRAWER.deliveryOnly} />
      </MoreSection>
    </FilterDrawer>
  );
}
