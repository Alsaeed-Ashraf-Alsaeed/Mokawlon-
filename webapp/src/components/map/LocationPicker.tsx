// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as GLMap, Marker as GLMarker } from "mapbox-gl";
import { DEFAULT_CENTER, MAP_STYLE, loadMapboxGL } from "@/lib/mapbox/gl";
import {
  newSessionToken,
  retrievePlace,
  suggestPlaces,
  type PlaceSuggestion,
} from "@/lib/mapbox/searchBox";
import { insideKingdom, mapsConfigured } from "@/lib/maps";
import { Spinner } from "@/components/Busy";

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
  disabled = false,
  required = false,
  onChange,
}: {
  lat: number | null;
  lng: number | null;
  disabled?: boolean;
  /** Marks the field and explains why an unset pin will block the submit. */
  required?: boolean;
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
      });
      m.addControl(new gl.NavigationControl({ showCompass: false }), "top-left");
      m.addControl(new gl.AttributionControl({ compact: true }), "bottom-left");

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
    if (!m || !mk || !insideKingdom(lat, lng)) return;
    mk.setLngLat([lng as number, lat as number]).addTo(m);
  }, [lat, lng]);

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

      <div className="relative mt-3 overflow-hidden rounded-2xl border border-line">
        <div ref={container} className="h-72 w-full bg-ground sm:h-80" />
        {!ready && (
          <div className="absolute inset-0 grid place-items-center bg-ground text-sm text-ink-faint">
            جارٍ تحميل الخريطة…
          </div>
        )}
        <button
          type="button"
          onClick={locateMe}
          disabled={disabled || locating || !ready}
          className="absolute end-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3 py-1.5 text-xs font-semibold text-accent shadow-soft backdrop-blur-sm transition-colors duration-fast hover:border-accent/50 disabled:opacity-60"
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
      </div>

      <p className="mt-2 text-xs leading-relaxed text-ink-faint">
        {hasPin
          ? "تم تحديد الموقع — اسحب الدبوس لتعديله بدقة."
          : "اضغط على الخريطة لوضع الدبوس، أو ابحث بالاسم. الموقع الدقيق يزيد ظهور إعلانك في خريطة العقارات."}
      </p>
    </div>
  );
}
