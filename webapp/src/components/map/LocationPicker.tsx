// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Map as GLMap, Marker as GLMarker } from "mapbox-gl";
import { DEFAULT_CENTER, MAP_STYLE, loadMapboxGL } from "@/lib/mapbox/gl";
import { PICKER_CORNERS } from "@/components/map/mapLayout";
import {
  newSessionToken,
  retrievePlace,
  suggestPlaces,
  type PlaceSuggestion,
} from "@/lib/mapbox/searchBox";
import { insideKingdom, mapsConfigured } from "@/lib/maps";
import { placeCentreFor } from "@/lib/cities";
import { Spinner } from "@/components/Busy";
import { TAP_BAND } from "@/components/boards/tapBand";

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
 * the whole widget renders nothing, and the city / district / maps-link
 * fields around it carry the step exactly as before.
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
  disabled = false,
  required = false,
  hint,
  onClear,
  onChange,
}: {
  lat: number | null;
  lng: number | null;
  /** The place the author picked above. The camera follows it — see the effect
   *  that flies to it, and `placeCentreFor` for how a centre is resolved. */
  city?: string;
  district?: string;
  disabled?: boolean;
  /** Marks the field and explains why an unset pin will block the submit. */
  required?: boolean;
  /** The line under the map, placed and not: the property form's own when none is given. The project form passes the
   *  app's (location_picker.dart's), which say nothing of the properties' map. */
  hint?: { placed: string; empty: string };
  /** «إزالة» beside the placed line, as the app's pin row has it (location_picker.dart's `_pinRow`): where the pin is
   *  optional the author can take it off again, not only move it. The project form passes it; none, no button. */
  onClear?: () => void;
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
        language: "ar",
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
        onChangeRef.current({ lat: p.lat, lng: p.lng });
      });
      m.on("click", (e) => {
        if (disabled) return;
        mk.setLngLat(e.lngLat).addTo(m);
        onChangeRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng });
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

  // ---- follow the chosen place -------------------------------------------
  //
  // The whole reason the map is on this step is that most plots here have no
  // address. Opening on Riyadh for an author in جازان meant a thousand
  // kilometres of panning before the map was any use at all, so it goes where
  // they said they are as soon as they say it.
  useEffect(() => {
    if (!ready || hasPinRef.current) return;
    const centre = placeCentreFor(city, district);
    if (!centre) return;
    map.current?.flyTo({
      center: [centre[1], centre[0]],
      zoom: centre[2],
      duration: 1200,
      essential: true,
    });
  }, [city, district, ready]);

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
        setRows(await suggestPlaces(q, session.current, ctl.signal));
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

  async function pick(s: PlaceSuggestion) {
    setRows([]);
    chosen.current = s.name;
    setQuery(s.name);
    const place = await retrievePlace(s, session.current);
    // One retrieve closes the billing session; the next search opens a new one.
    session.current = newSessionToken();
    if (!place) return;
    onChangeRef.current({
      lat: place.lat,
      lng: place.lng,
      place: place.place,
      neighborhood: place.neighborhood,
    });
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
        onChangeRef.current({ lat: la, lng: lo });
        map.current?.flyTo({ center: [lo, la], zoom: 16, duration: 900 });
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  if (!configured) return null;

  const hasPin = insideKingdom(lat, lng);

  return (
    <div className="mt-4">
      <label className="mb-2 block text-sm font-bold text-ink-muted" htmlFor="prop-place-search">
        ابحث عن الموقع أو حدّده على الخريطة
        {required && <span className="ms-1 text-red-600">*</span>}
      </label>

      {/* Said before the submit refuses, not after. The pin is the only field
          whose absence is invisible on the listing itself — the ad publishes
          and simply never appears on the map. */}
      {required && !hasPin && (
        <p className="mb-2 text-[13px] text-ink-muted">
          موقع العقار على الخريطة مطلوب — بدونه لن يظهر إعلانك للباحثين على
          الخريطة.
        </p>
      )}

      <div className="relative">
        <input
          id="prop-place-search"
          value={query}
          disabled={disabled}
          autoComplete="off"
          placeholder="اكتب اسم الحي أو الشارع أو معلماً قريباً…"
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
            : "mt-3"
        }
      >
        {size === "full" && (
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-bold">
              حدّد موقع العقار{city ? ` في ${city}` : ""}
            </p>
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
          <div
            ref={container}
            className={`w-full bg-ground ${SIZE_CLASS[size]}`}
          />
          {!ready && (
            <div className="absolute inset-0 grid place-items-center bg-ground text-sm text-ink-faint">
              جارٍ تحميل الخريطة…
            </div>
          )}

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

        {size === "full" && (
          <p className="mt-2 shrink-0 text-center text-xs text-ink-faint">
            اضغط على الخريطة لوضع الدبوس · Esc للخروج
          </p>
        )}
      </div>

      {size !== "full" && (
        <p className="mt-2 text-xs leading-relaxed text-ink-faint">
          {hasPin
            ? (hint?.placed ?? "تم تحديد الموقع — اسحب الدبوس لتعديله بدقة، أو كبّر الخريطة لضبطه.")
            : (hint?.empty ?? "اضغط على الخريطة لوضع الدبوس، أو ابحث بالاسم. الموقع الدقيق يزيد ظهور إعلانك في خريطة العقارات.")}
          {hasPin && onClear && (
            <>
              {" "}
              <button type="button" disabled={disabled} onClick={onClear} className={`relative text-xs font-bold text-accent disabled:opacity-50 ${TAP_BAND}`}>
                إزالة
              </button>
            </>
          )}
        </p>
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
