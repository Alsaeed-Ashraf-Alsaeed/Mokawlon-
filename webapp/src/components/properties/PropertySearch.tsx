// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, useEffect } from "react";
import { beginNav, endNav } from "@/lib/navProgress";
import { Spinner } from "@/components/Busy";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { TAP_BAND } from "@/components/boards/tapBand";
import {
  OFFER_GROUP_LABEL,
  PROPERTY_GROUPS,
  PROPERTY_TYPES,
} from "@/lib/generated/propertySchema";

/**
 * The search bar in the hero.
 *
 * It is the single most website-shaped thing that was missing. The property
 * board's filters lived exclusively *on* the board — two selects and a row of
 * chips, reachable only after you had already navigated there — which is the
 * phone's arrangement, where a screen holds one job and the filter belongs to
 * the screen. On the web the landing page's job is to take the visitor
 * somewhere, and a real-estate landing page with no search field is the one
 * thing every visitor arrives expecting to find.
 *
 * ## Progressive enhancement, deliberately
 *
 * The markup is a genuine `<form method="get" action="/properties">`. With no
 * JavaScript at all it submits and lands on the board with the right query —
 * which matters because this sits above the fold on the slowest connections the
 * product serves, and because a crawler can see what it does.
 *
 * The `onSubmit` handler only improves on that: it drops the empty params the
 * browser would otherwise serialise (`?offer=sale&city=&type=`) and routes
 * client-side, so the result is a clean URL and a soft navigation.
 */
const OFFERS = ["sale", "rent", "wanted"] as const;

export function PropertySearch() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [offer, setOffer] = useState<string>("sale");
  const [place, setPlace] = useState({ city: "", district: "" });
  const [type, setType] = useState("");

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  const typeOptions = [
    ...PROPERTY_GROUPS.map((g) => g.label),
    ...PROPERTY_TYPES.map((t) => t.label),
  ];

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const p = new URLSearchParams();
    // `sale` is the board's own default, so it never needs to be in the URL.
    if (offer && offer !== "sale") p.set("offer", offer);
    if (place.city) p.set("city", place.city);
    // Only alongside a city — a district on its own narrows nothing.
    if (place.city && place.district) p.set("district", place.district);
    if (type) p.set("type", type);
    const qs = p.toString();
    startTransition(() => router.push(qs ? `/properties?${qs}` : "/properties"));
  }

  return (
    <form
      action="/properties"
      method="get"
      onSubmit={submit}
      className="panel w-full max-w-4xl p-2.5 text-start shadow-float"
      role="search"
      aria-label="البحث في العقارات"
    >
      {/* The offer segment. Radios rather than buttons: it is one choice out of
          three, a keyboard arrow-keys through it for free, and it survives a
          no-JS submit as a real form value. */}
      <div
        className="flex gap-1 rounded-full bg-ground p-1"
        role="radiogroup"
        aria-label="نوع العرض"
      >
        {OFFERS.map((key) => (
          // The pill keeps its 36px look; the band under it answers a 44px finger (V14's audit, 20 Nov 2026).
          <label key={key} className={`relative flex-1 cursor-pointer ${TAP_BAND}`}>
            <input
              type="radio"
              name="offer"
              value={key}
              checked={offer === key}
              onChange={() => setOffer(key)}
              className="peer sr-only"
            />
            <span className="block rounded-full px-3 py-2 text-center text-sm font-semibold text-ink-muted transition-colors duration-fast peer-checked:bg-accent peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
              {OFFER_GROUP_LABEL[key]}
            </span>
          </label>
        ))}
      </div>

      {/* المنطقة ← المدينة ← الحي, on its own row above the type and the
          button. Three selects will not share a line with a fourth control and
          a submit on any phone, and the hero is the widest thing on the page
          precisely so this fits. */}
      <div className="mt-2.5 px-1.5">
        <PlaceCascade
          mode="filter"
          value={place}
          onChange={setPlace}
          names={{ city: "city", district: "district" }}
          selectClassName="w-full rounded-xl border border-line bg-ground px-3 py-2.5 max-sm:min-h-11 text-[15px] font-medium text-ink outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent disabled:opacity-60"
          labelClassName="mb-1 block text-[11px] font-bold text-ink-faint"
        />
      </div>

      {/* The type and «ابحث» share one row at every width: on a phone the type takes what the button leaves. */}
      <div className="mt-2.5 grid grid-cols-[1fr_auto] gap-2.5 sm:flex sm:flex-row sm:items-stretch">
        <Field label="نوع العقار">
          <select
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="h-full w-full appearance-none bg-transparent pb-2 pe-10 ps-4 pt-6 text-[15px] font-medium text-ink outline-none"
          >
            <option value="">كل الأنواع</option>
            {typeOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>

        <button
          type="submit"
          disabled={pending}
          className="btn btn-primary shrink-0 px-7 disabled:opacity-70"
        >
          {pending ? (
            <Spinner className="size-4" />
          ) : (
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.6-3.6" />
            </svg>
          )}
          ابحث
        </button>
      </div>
    </form>
  );
}

/** A select that reads as a labelled field rather than as a browser control:
 *  the label sits above the value, and the chevron is ours so it lands on the
 *  trailing edge in an RTL document instead of wherever the platform puts it.
 *  The select itself fills the field, the label drawn over its top, so a tap
 *  anywhere on the field opens it: a tap on a label only focuses a select. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="relative flex min-w-0 flex-1 flex-col justify-center rounded-2xl transition-colors duration-fast focus-within:bg-accent-soft hover:bg-ground">
      <span className="pointer-events-none absolute start-4 top-2 text-[11px] font-bold text-ink-faint">{label}</span>
      {children}
      <svg
        aria-hidden="true"
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute bottom-3 end-4 text-ink-faint"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </label>
  );
}
