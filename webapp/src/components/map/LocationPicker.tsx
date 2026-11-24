// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Map as GLMap, Marker as GLMarker } from "mapbox-gl";
import { DEFAULT_CENTER, MAP_STYLE, loadMapboxGL } from "@/lib/mapbox/gl";
import { DEFAULT_CENTRE } from "@/lib/cities";
import { PICKER_CORNERS } from "@/components/map/mapLayout";
import {
  newSessionToken,
  retrievePlace,
  suggestPlaces,
  type PlaceSuggestion,
} from "@/lib/mapbox/searchBox";
import {
  centreFor,
  cityIn,
  farQuestion,
  fullScreenTitle,
  movedQuestion,
  nearOf,
  pinHint,
  queryFor,
  type PinQuestion,
} from "@/lib/mapbox/placeGeo";
import { MAP_LANGUAGE, insideKingdom, mapsConfigured } from "@/lib/maps";
import { LOCATION_PICKER_WORDS as WORDS } from "@/lib/models/locationPickerWords";
import { Spinner } from "@/components/Busy";
import { TAP_BAND } from "@/components/boards/tapBand";
import { Dialog } from "@/components/ui/Dialog";

/**
 * How much room the map gets, and how the two buttons step through it.
 *
 * A 288px map inside a scrolling form is a porthole: at the zoom that shows a
 * whole city you can see about eight blocks, so placing a pin meant panning
 * blind, and most authors gave up and published without one — which is the
 * single field whose absence is invisible on the finished listing. So the map
 * starts taller, grows to most of the viewport, and at the last step leaves the
 * form entirely and takes the screen.
 *
 * `full` is a real overlay rather than a very tall box: past about 80vh a map
 * inside a document is worse than a small one, because the controls at its top
 * and the confirm at its bottom are never on screen together.
 */
type MapSize = "regular" | "large" | "full";

const SIZES: MapSize[] = ["regular", "large", "full"];

const SIZE_CLASS: Record<MapSize, string> = {
  regular: "h-[22rem] sm:h-[26rem]",
  large: "h-[34rem] sm:h-[40rem]",
  full: "h-full",
};

/** What the picker reports: the pin, plus whatever Mapbox knew about the
 *  place so the form can prefill the city and district. */
export interface PickedLocation {
  lat: number;
  lng: number;
  place?: string;
  neighborhood?: string;
}

/**
 * The location step's map: search a place, or drop the pin by hand.
 *
 * Two ways in, one answer out. The search box is the Mapbox Search Box API —
 * type, pick a suggestion, and the pin lands there with the district filled
 * in from the same response. The map beneath it takes a tap or a drag, for
 * the author standing on a plot that has no address yet, which in this
 * market is most plots.
 *
 * Mapbox GL is loaded on first paint of THIS component and nowhere else; the
 * composer without it is the composer the site shipped with. With no token
 * the whole widget renders nothing, and the city and district fields around
 * it carry the step alone, as the app's step does with no map (the pin is the
 * location, and no form asks for a pasted maps link any more).
 *
 * `cooperativeGestures`: inside a long form a map that swallows the scroll
 * wheel is a trap; with it, one-finger and plain-wheel scrolling move the
 * page and the map asks for two fingers or ctrl.
 */
export function LocationPicker({
  lat,
  lng,
  city = "",
  district = "",
  subject = "العقار",
  disabled = false,
  required = false,
  onClear,
  fillsPlace = false,
  onChange,
}: {
  lat: number | null;
  lng: number | null;
  /** The place the author picked above. The camera follows it — see the effect
   *  that flies to it, and `centreFor` for how a centre is resolved — and a pin far from it is asked about
   *  (`placeGeo.ts`'s `verdict`). */
  city?: string;
  district?: string;
  /** What the pin marks, in the words of the form that owns the map: «العقار» on the property form, «المشروع» on the
   *  project's (location_picker.dart's `subject`; pathwalk F06: the project form's map said «لتحديد موقع العقار»). */
  subject?: string;
  disabled?: boolean;
  /** Marks the field and explains why an unset pin will block the submit. */
  required?: boolean;
  /** «إزالة» beside the placed line, as the app's pin row has it (location_picker.dart's `_pinRow`): the author can take
   *  the pin off again, not only move it, and it is what «إزالة الدبوس» does when the place picked changes under a pin
   *  that no longer fits. Both forms pass it; none, no button, and that question is not asked. */
  onClear?: () => void;
  /** The form fills its city (and district) from a chosen search result when none is picked, as the app's property form
   *  does (`showPlaceField`): a result's pin is then judged against the city it is about to fill, as `_pickSuggestion`
   *  does. The project form has no place field to fill, and passes none. */
  fillsPlace?: boolean;
  onChange: (picked: PickedLocation) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<GLMap | null>(null);
  const marker = useRef<GLMarker | null>(null);
  // The latest `onChange`, held in a ref so the map's own listeners — which are
  // registered once, when the map is built — always call the current one
  // without the map having to be torn down and rebuilt on every render.
  //
  // Updated in an effect, never during render. Writing a ref while rendering is
  // a React rules violation (`react-hooks/refs`) and not merely a lint
  // preference: a render can be thrown away before it commits, so the ref can
  // end up holding a callback from a render that never happened.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  // What the map's listeners and the questions read, held the same way and for the same reason: a question asked
  // seconds after the click must be about the place and the pin as they are THEN, not as they were when the map was
  // built. Declared before every other effect, so each of them sees this render's values.
  const now = useRef({ lat, lng, city, district, disabled, onClear, fillsPlace });
  useEffect(() => {
    now.current = { lat, lng, city, district, disabled, onClear, fillsPlace };
  });
  // The pin as it stood at the last update, for the place-changed question (below): see there.
  const pinSeen = useRef({ lat, lng });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [ready, setReady] = useState(false);
  /** How much room the map gets. See `SIZES` and the note on `grow`. */
  const [size, setSize] = useState<MapSize>("regular");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const session = useRef(newSessionToken());
  // The name of the row just picked. Setting the input to it re-runs the
  // search effect, which without this reopened the list over the map the
  // moment a place was chosen — the exact moment the author wants to see the
  // pin. Typing anything clears it and searching resumes.
  const chosen = useRef<string | null>(null);

  const configured = mapsConfigured();

  // ---- the two questions ---------------------------------------------------
  //
  // A pin far from the place picked above it is told and asked, never silently taken (placeGeo.ts says why the district
  // does not simply follow the pin). One dialog, two uses: its `no` is the safe answer and resolves false (a pin not
  // taken; a pin kept), its `yes` resolves true (a pin taken anyway; a pin removed). Escape answers `no`. A question
  // asked while another is open answers the first `no`, so no promise is left waiting on a dialog that was replaced.
  const [question, setQuestion] = useState<PinQuestion | null>(null);
  const [asking, setAsking] = useState(false);
  const pending = useRef<((yes: boolean) => void) | null>(null);
  const ask = useCallback((q: PinQuestion): Promise<boolean> => {
    pending.current?.(false);
    return new Promise<boolean>((resolve) => {
      pending.current = resolve;
      setQuestion(q);
      setAsking(true);
    });
  }, []);
  const answer = useCallback((yes: boolean) => {
    const resolve = pending.current;
    pending.current = null;
    setAsking(false);
    resolve?.(yes);
  }, []);
  useEffect(
    () => () => {
      pending.current?.(false);
      pending.current = null;
    },
    [],
  );

  /**
   * Whether a pin at `la`,`lo` is taken, asking the author first when it is far from the place picked above it
   * (location_picker.dart's `_acceptPin`; pathwalk F25, 23 Nov 2026: «a tap there pins the ad in the wrong district
   * with no warning»). Only the district's spot already looked up is used, so a tap never waits on the network.
   */
  async function acceptPin(la: number, lo: number, place?: { city: string; district: string }): Promise<boolean> {
    const q = farQuestion({
      city: place ? place.city : now.current.city,
      district: place ? place.district : now.current.district,
      lat: la,
      lng: lo,
      subject,
    });
    return q === null ? true : ask(q);
  }

  /** A pin the author refused is neither saved nor drawn: the marker goes back to the pin the form holds, or off the map. */
  function putMarkerBack() {
    const m = map.current;
    const mk = marker.current;
    if (!m || !mk) return;
    const { lat: la, lng: lo } = now.current;
    if (insideKingdom(la, lo)) mk.setLngLat([lo as number, la as number]).addTo(m);
    else mk.remove();
  }

  /** The one door a pin comes in by — a tap, a dragged marker, «موقعي الحالي», a chosen search result (which also
   *  carries what Mapbox knew of the place, for the form to prefill from, and `place`, the place the pin is judged against when
   *  that is not the one standing: the city the result is about to fill). */
  async function placePin(
    la: number,
    lo: number,
    named?: Pick<PickedLocation, "place" | "neighborhood">,
    place?: { city: string; district: string },
  ): Promise<boolean> {
    // Outside the Kingdom the API refuses the write, so refusing the pin here is the same rule said early enough to be useful.
    if (!insideKingdom(la, lo)) {
      putMarkerBack();
      return false;
    }
    const taken = await acceptPin(la, lo, place);
    if (!mounted.current) return false;
    if (!taken) {
      putMarkerBack();
      return false;
    }
    const m = map.current;
    const mk = marker.current;
    if (m && mk) mk.setLngLat([lo, la]).addTo(m);
    // A pin this picker took itself STANDS before whatever follows it: a chosen result that fills the district or the city
    // reaches the form as one update with the pin, and the app judges the standing pin against the place it has just
    // been given (`_pickSuggestion` fills, the parent rebuilds, `_recheckPin` asks). A restored draft never comes through here.
    pinSeen.current = { lat: la, lng: lo };
    onChangeRef.current({ lat: la, lng: lo, ...named });
    return true;
  }
  // The map's listeners are registered once; they call the current one.
  const placeRef = useRef(placePin);
  useEffect(() => {
    placeRef.current = placePin;
  });

  // ---- the map -----------------------------------------------------------
  useEffect(() => {
    if (!configured || !container.current || map.current) return;
    let cancelled = false;
    loadMapboxGL().then((gl) => {
      if (cancelled || !container.current) return;
      const hasPin = insideKingdom(lat, lng);
      const m = new gl.Map({
        container: container.current,
        style: MAP_STYLE,
        center: hasPin ? [lng as number, lat as number] : DEFAULT_CENTER,
        zoom: hasPin ? 15 : 5.2,
        language: MAP_LANGUAGE,
        cooperativeGestures: true,
        attributionControl: false,
        // Mapbox's furniture on the right, the page's own on the left. RTL puts
        // «موقعي الحالي» and the grow/shrink pair at the end corners — the left
        // — where the zoom control covered part of the one, and the attribution
        // most of the pair's «تكبير».
        logoPosition: PICKER_CORNERS.logo,
      });
      m.addControl(new gl.NavigationControl({ showCompass: false }), PICKER_CORNERS.zoom);
      m.addControl(new gl.AttributionControl({ compact: true }), PICKER_CORNERS.credit);

      const mk = new gl.Marker({ draggable: !disabled, color: "#306543" });
      if (hasPin) mk.setLngLat([lng as number, lat as number]).addTo(m);
      mk.on("dragend", () => {
        const p = mk.getLngLat();
        void placeRef.current(p.lat, p.lng);
      });
      m.on("click", (e) => {
        if (now.current.disabled) return;
        void placeRef.current(e.lngLat.lat, e.lngLat.lng);
      });

      map.current = m;
      marker.current = mk;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
    // Mount once. Later pin changes are pushed through the effect below rather
    // than by rebuilding the map, which would drop the tiles mid-form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured]);

  // Keep the marker in step with the form's value — a suggestion picked
  // above, or an edit that arrived with a pin already set.
  useEffect(() => {
    const m = map.current;
    const mk = marker.current;
    if (!m || !mk) return;
    // A pin taken off (onClear) leaves the map too.
    if (!insideKingdom(lat, lng)) {
      mk.remove();
      return;
    }
    mk.setLngLat([lng as number, lat as number]).addTo(m);
  }, [lat, lng]);

  // The pin the author has already placed wins over the city they picked: it
  // is the more precise of the two answers, and flying away from it because a
  // select above changed would throw away work. Held in a ref rather than read
  // from props so the fly-to effect does not re-run when the pin moves — the
  // effect is about the *city* changing, and re-running it on every drag would
  // yank the camera back to the city centre mid-drag.
  const hasPinRef = useRef(false);
  useEffect(() => {
    hasPinRef.current = insideKingdom(lat, lng);
  }, [lat, lng]);
  // Whether a pin stands at all, which the fly-to effect also runs on: a pin that goes (the question's «إزالة الدبوس», or
  // «إزالة») leaves the camera over where it stood, and the follow was refused while it was there (pin_map.dart's
  // `didUpdateWidget`, the app's 23 Nov pathwalk fix). A pin that only MOVES does not change it, so a drag still never
  // re-runs the effect.
  const pinStands = insideKingdom(lat, lng);

  // ---- follow the chosen place -------------------------------------------
  //
  // The whole reason the map is on this step is that most plots here have no
  // address. Opening on Riyadh for an author in جازان meant a thousand
  // kilometres of panning before the map was any use at all, so it goes where
  // they said they are as soon as they say it.
  //
  // To the DISTRICT's own spot when the geocoder names it (`centreFor`: one request per district, cached), else the
  // city's frame, never the city's centre at a district's zoom, which said «here is the district» over the middle of the
  // city (pathwalk F25: after «الرياض / حي الملقا» the map opened over Al-Wurud/Olaya). The lookup takes a moment, so
  // the answer is dropped when the author picked another place, placed a pin or left in the meantime.
  //
  // It runs again when the pin is taken away, and then follows the place as it is NOW: after «الرياض / العليا» with a pin in
  // العليا, the district changed to الملقا and «إزالة الدبوس» answered, the camera would otherwise stay over العليا (the
  // change itself flew nowhere, the pin standing, and nothing re-ran the follow when it went). The district's spot is the one
  // the question's own lookup cached; the city's frame when none is named.
  useEffect(() => {
    if (!ready || hasPinRef.current) return;
    let current = true;
    void centreFor(city, district).then((centre) => {
      if (!current || !centre || hasPinRef.current) return;
      map.current?.flyTo({
        center: [centre[1], centre[0]],
        zoom: centre[2],
        duration: 1200,
        essential: true,
      });
    });
    return () => {
      current = false;
    };
  }, [city, district, ready, pinStands]);

  // ---- the place changes under a pin ---------------------------------------
  //
  // The pin that fitted «الملقا» does not fit «الورود» (location_picker.dart's `_recheckPin`): when the place picked
  // above changes and the pin that stands is now far from the new one, the author is asked whether to keep it. The new
  // district's spot is waited for (one request, cached), and the question is dropped when the pin moved or the place
  // changed again in the meantime: the newer answer is the author's. Not asked where the form gave no way to remove it.
  //
  // Asked only of a pin that STOOD before the place changed: one the picker saw at the last update, or took itself (`placePin`
  // records it before it tells the form, so a chosen result that fills the district is judged against that district, as the
  // app's `_recheckPin` does). A pin that arrives with the place from elsewhere, in one update (a draft restored into a
  // picker that was already mounted behind the step), was judged when the author made it: the app's picker is built after its
  // draft is restored (the form is a PageView that disposes the pages it is not on), so it never asks there.
  const placeSeen = useRef(`${city}|${district}`);
  useEffect(() => {
    const key = `${city}|${district}`;
    if (key === placeSeen.current) return;
    placeSeen.current = key;
    const la = now.current.lat;
    const lo = now.current.lng;
    if (la !== pinSeen.current.lat || lo !== pinSeen.current.lng) return;
    if (!insideKingdom(la, lo) || !now.current.onClear) return;
    const same = () =>
      mounted.current &&
      now.current.city === city &&
      now.current.district === district &&
      now.current.lat === la &&
      now.current.lng === lo;
    void (async () => {
      const q = await movedQuestion({ city, district, lat: la as number, lng: lo as number, same });
      if (q === null) return;
      const remove = await ask(q);
      if (remove && same()) now.current.onClear?.();
    })();
  }, [city, district, ask]);
  // After the question's own effect, so that effect still sees the pin as it was before this render.
  useEffect(() => {
    pinSeen.current = { lat, lng };
  }, [lat, lng]);

  // ---- room to work ------------------------------------------------------
  //
  // Mapbox sizes its canvas from the container it was built in and does not
  // watch it, so every step has to tell it. Deferred a frame: the class change
  // has to be laid out before `resize` can measure anything but the old box.
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => map.current?.resize(), 60);
    return () => window.clearTimeout(t);
  }, [size, ready]);

  // Escape leaves the full-screen map. A map that has taken the whole screen
  // and cannot be dismissed by the key every other overlay answers to is a
  // trap, and the author is mid-form behind it.
  useEffect(() => {
    if (size !== "full") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSize("large");
    };
    window.addEventListener("keydown", onKey);
    // The page behind must not scroll under an overlay that covers it.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [size]);

  const step = useCallback((by: 1 | -1) => {
    setSize((current) => {
      const next = SIZES.indexOf(current) + by;
      return SIZES[Math.min(SIZES.length - 1, Math.max(0, next))];
    });
  }, []);

  // ---- search ------------------------------------------------------------
  useEffect(() => {
    if (!configured) return;
    const q = query.trim();
    if (q.length < 2 || q === chosen.current) {
      setRows([]);
      return;
    }
    const ctl = new AbortController();
    const t = window.setTimeout(async () => {
      setSearching(true);
      try {
        // It leans on the picked place and names the picked city (placeGeo.ts's `nearOf` and `queryFor`): «الملز» typed
        // by someone in جدة found the Riyadh one, and «النرجس» alone is a district of more than one city (pathwalk F25/c).
        // With no place picked it leans on Riyadh, as the app's does (`MapsConfig.defaultLat` and `defaultLng`).
        const { city: c, district: d } = now.current;
        const lean = nearOf(c, d) ?? DEFAULT_CENTRE;
        setRows(await suggestPlaces(queryFor(q, c), session.current, ctl.signal, [lean[1], lean[0]]));
      } catch {
        // An aborted or failed search is an empty list — the step works
        // without search at all.
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => {
      window.clearTimeout(t);
      ctl.abort();
    };
  }, [query, configured]);

  /**
   * A chosen search result is a pin like any other: far from the place picked above, it is asked about, and declined it
   * is not taken, the list staying so another result can be (location_picker.dart's `_pickSuggestion`).
   */
  async function pick(s: PlaceSuggestion) {
    const place = await retrievePlace(s, session.current);
    // One retrieve closes the billing session; the next search opens a new one.
    session.current = newSessionToken();
    if (!place || !mounted.current) return;
    // With no city picked, on the form that fills it, the pin is judged against the city it is about to fill (`_pickSuggestion`:
    // `city: fillsCity ? cityIn(suggestion.city) : v.city`, and no district: the district is filled after).
    const fills = now.current.fillsPlace && now.current.city.trim() === "";
    const judged = fills ? { city: cityIn(place.place), district: "" } : undefined;
    if (!(await placePin(place.lat, place.lng, { place: place.place, neighborhood: place.neighborhood }, judged))) return;
    setRows([]);
    chosen.current = s.name;
    setQuery(s.name);
    map.current?.flyTo({ center: [place.lng, place.lat], zoom: 15, duration: 900 });
  }

  function locateMe() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude: la, longitude: lo } = pos.coords;
        if (!insideKingdom(la, lo)) return;
        void placePin(la, lo).then((taken) => {
          if (taken) map.current?.flyTo({ center: [lo, la], zoom: 16, duration: 900 });
        });
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  if (!configured) return null;

  const hasPin = insideKingdom(lat, lng);
  const fullTitle = fullScreenTitle(subject, city, district);

  return (
    <div className="mt-4">
      <label className="block text-sm font-bold text-ink-muted" htmlFor="prop-place-search">
        {WORDS.searchLabel}
      </label>
      <p className="mb-2 mt-0.5 text-xs text-ink-faint">{WORDS.searchHint}</p>

      <div className="relative">
        <input
          id="prop-place-search"
          value={query}
          disabled={disabled}
          autoComplete="off"
          placeholder={WORDS.searchPlaceholder}
          onChange={(e) => {
            chosen.current = null;
            setQuery(e.target.value);
          }}
          className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 pe-10 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
        />
        <span className="pointer-events-none absolute inset-y-0 end-3.5 flex items-center text-ink-faint">
          {searching ? (
            <Spinner className="size-4 text-accent" />
          ) : (
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.6-3.6" />
            </svg>
          )}
        </span>

        {rows.length > 0 && (
          <ul
            role="listbox"
            className="panel absolute inset-x-0 top-full z-20 mt-1.5 max-h-72 overflow-y-auto p-1.5 shadow-float"
          >
            {rows.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => void pick(s)}
                  className="block w-full rounded-xl px-3.5 py-2.5 text-start transition-colors duration-fast hover:bg-accent-soft"
                >
                  <span className="block text-sm font-semibold">{s.name}</span>
                  {s.placeFormatted && (
                    <span className="mt-0.5 block text-xs text-ink-faint">{s.placeFormatted}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* The map's own label and the line under it, as the app has them (the requirement is said before the submit refuses, not
          after: the pin is the only field whose absence is invisible on the listing itself, the ad publishes and simply never
          appears on the map). */}
      <p className="mt-4 text-sm font-bold text-ink-muted">{required ? WORDS.mapLabelRequired : WORDS.mapLabel}</p>
      <p className="mb-2 mt-0.5 text-xs text-ink-faint">{required && !hasPin ? WORDS.mapRequired : WORDS.mapEmpty}</p>

      {/* The map, and the frame it lives in.

          At `full` the frame leaves the document flow and becomes an overlay,
          so the wrapper carries both arrangements and the map element itself is
          never unmounted between them — a remount would drop every tile, the
          camera and the marker, which is exactly what the author is in the
          middle of using. */}
      <div
        className={
          size === "full"
            ? "fixed inset-0 z-50 flex flex-col bg-ground p-3 sm:p-4"
            : undefined
        }
      >
        {size === "full" && (
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-bold">{fullTitle}</p>
            <button
              type="button"
              onClick={() => setSize("large")}
              className="btn btn-primary px-5 py-2 text-sm max-sm:min-h-11"
            >
              تم
            </button>
          </div>
        )}

        <div
          className={`lp-map relative overflow-hidden rounded-2xl border border-line ${
            size === "full" ? "min-h-0 flex-1" : ""
          }`}
        >
          {/* The size changes with the three steps, so it is on the box around the map; the element Mapbox is built into is `h-full w-full` and never
              changes, so a class React rewrites cannot wipe the ones Mapbox added to it (its map class, unlayered, which a layered utility cannot beat). */}
          <div className={`w-full bg-ground ${SIZE_CLASS[size]}`}>
            <div ref={container} className="h-full w-full" />
          </div>
          {!ready && (
            <div className="absolute inset-0 grid place-items-center bg-ground text-sm text-ink-faint">
              جارٍ تحميل الخريطة…
            </div>
          )}

          {/* The foot hint, over the map, on the inline map and the full-screen one alike (pin_map.dart's, drawn `if (!widget.readOnly)`
              in the one `map` both come from): where to press, with the form's subject, or that another press moves the pin. It
              stands 4.5rem (72px) up: above Mapbox's wordmark and «i», which stack up the bottom right to 63px and are required on screen
              and pressed, and above the size pair at the foot (at 3.75rem it met the «i» by 24x3px); a press goes through it (the app's
              `IgnorePointer`). */}
          <p
            data-pin-hint
            className="pointer-events-none absolute inset-x-2 bottom-[4.5rem] rounded-xl bg-surface/90 px-2.5 py-1.5 text-center text-[11.5px] leading-snug text-ink"
          >
            {pinHint(subject, hasPin)}
          </p>

          <button
            type="button"
            onClick={locateMe}
            disabled={disabled || locating || !ready}
            className={`absolute end-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3 py-1.5 text-xs font-semibold text-accent shadow-soft backdrop-blur-sm transition-colors duration-fast hover:border-accent/50 disabled:opacity-60 ${TAP_BAND}`}
          >
            {locating ? (
              <Spinner className="size-3.5" />
            ) : (
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                <circle cx="12" cy="12" r="8" />
              </svg>
            )}
            موقعي الحالي
          </button>

          {/* Grow / shrink. A pair rather than one toggle: three steps means
              «تكبير» has somewhere to go from the middle one, and a single
              button would have to guess which way the author wanted. */}
          <div className="absolute bottom-3 end-3 flex items-center gap-1.5 rounded-full border border-line bg-surface/95 p-1 shadow-soft backdrop-blur-sm">
            <SizeButton
              label="تصغير الخريطة"
              onClick={() => step(-1)}
              disabled={size === "regular"}
            >
              <path d="M9 3v6H3M15 21v-6h6" />
            </SizeButton>
            <span aria-hidden="true" className="h-4 w-px bg-line/70" />
            <SizeButton
              label={size === "large" ? "ملء الشاشة" : "تكبير الخريطة"}
              onClick={() => step(1)}
              disabled={size === "full"}
            >
              <path d="M3 9V3h6M21 15v6h-6" />
            </SizeButton>
          </div>
        </div>

        {/* The site's own keyboard hint, not the app's words: its sentence is the pill over the map. Only for a pointer that can
            press a key: a phone has no Escape, and «تم» above is its way out (the lead's decision, 24 Nov 2026). */}
        {size === "full" && (
          <p className="mt-2 hidden shrink-0 text-center text-xs text-ink-faint [@media(pointer:fine)]:block">Esc للخروج</p>
        )}
      </div>

      {/* The pin row (location_picker.dart's `_pinRow`): the pin is placed, and the way to take it off again, not only to move
          it. It is what «إزالة الدبوس» does when the place picked above changes under a pin that no longer fits. */}
      {size !== "full" && hasPin && (
        <div className="mt-2 flex items-center gap-2 rounded-2xl bg-tint/50 px-3 py-2.5">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="shrink-0 text-accent">
            <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.5 14.5-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7z" />
          </svg>
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-ink">{WORDS.placed}</p>
          {onClear && (
            <button type="button" disabled={disabled} onClick={onClear} className={`relative text-xs font-bold text-accent disabled:opacity-50 ${TAP_BAND}`}>
              {WORDS.remove}
            </button>
          )}
        </div>
      )}

      {/* The two questions about a pin far from the place picked (`ask`). Alert dialog: only an answer closes it, but Escape
          is the safe answer, as a tap outside is in the app. Mounted with the first question and kept after it, so its exit
          is animated; a picker that has asked nothing carries no dialog at all. */}
      {question && (
        <Dialog
          open={asking}
          onClose={() => answer(false)}
          role="alertdialog"
          title={question.title}
          description={question.body}
          actions={
            <>
              <button type="button" onClick={() => answer(false)} className="btn btn-primary px-5 py-2.5 text-sm max-sm:min-h-11">
                {question.no}
              </button>
              <button type="button" onClick={() => answer(true)} className="btn btn-quiet px-5 py-2.5 text-sm max-sm:min-h-11">
                {question.yes}
              </button>
            </>
          }
        />
      )}

      <style jsx global>{`
        /* An opened attribution is as wide as its links, and on a phone Mapbox's
           three ran under the grow/shrink pair, which ends 99px from the map's
           left: the pair was 67-69% pressable at 390 and below. The cap keeps
           that width clear. The corner is PICKER_CORNERS.credit's, and the test
           holds it to the table. */
        .lp-map .mapboxgl-ctrl-bottom-right { max-width: calc(100% - 7rem); }
      `}</style>
    </div>
  );
}

/** One of the two size controls: same box, same icon grammar, different arrows. */
function SizeButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`relative grid size-8 place-items-center rounded-full text-ink-muted transition-colors duration-fast hover:bg-accent-soft hover:text-accent disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-ink-muted ${TAP_BAND}`}
    >
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}
