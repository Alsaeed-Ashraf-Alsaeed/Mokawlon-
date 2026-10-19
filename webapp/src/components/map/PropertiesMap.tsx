// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { GeoJSONSource, Map as GLMap, MapMouseEvent, Marker as GLMarker } from "mapbox-gl";
import type { Feature, Point } from "geojson";
import { AppLink as Link } from "@/components/nav/AppLink";
import { beginNav, endNav } from "@/lib/navProgress";
import { DEFAULT_CENTER, MAP_STYLE, PITCH_3D, SLOT, loadMapboxGL } from "@/lib/mapbox/gl";
import { insideKingdom } from "@/lib/maps";
import { BOARD_CORNERS, dragSlop, sheetAt, sheetRests, toggledRest, type Rest } from "@/components/map/mapLayout";
import type { PropertyPin } from "@/lib/data/propertyPins";

/**
 * The map board: every live listing as a card on the map, clustered.
 *
 * ## Why cards and not dots
 *
 * A dot tells you a listing exists and nothing else, so every dot costs a tap
 * to find out whether it was worth tapping. A card — photo, title, price —
 * answers that before the tap, which is what makes a property map worth
 * opening instead of the list. They are real DOM markers rather than a symbol
 * layer because a symbol layer cannot lay out a photo and two lines of Arabic;
 * the cost is bounded by clustering, which means only the handful of listings
 * separate enough to stand alone are ever markers at once.
 *
 * The sync loop is Mapbox's documented pattern for HTML markers over a
 * clustered source: on every render where the source is loaded, reconcile the
 * set of markers against the unclustered features currently in the tile.
 *
 * ## 3D
 *
 * Standard style, pitched. The buildings, landmarks and lighting are the
 * style's own, so nothing here maintains a `fill-extrusion` layer. The pitch
 * control flips between the plan view (0°) and 3D.
 *
 * ## Cost
 *
 * One fetch of `/api/properties/pins` (cached 300s server-side and at the
 * edge). Everything after that — clustering, the in-view list, the search —
 * is client-side, and no interaction reads Firestore.
 */

const SOURCE = "properties";

/** Below this zoom the map opens flat. A pitched camera shows the horizon, and
 *  at national zoom that is sky rather than country. */
const TILT_FROM_ZOOM = 9;

function cardElement(p: PropertyPin, onOpen: () => void): HTMLElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "pm-card";
  el.dir = "rtl";
  el.innerHTML = `
    ${p.thumb ? `<img class="pm-card__thumb" src="${p.thumb}" alt="" loading="lazy" />` : `<span class="pm-card__thumb pm-card__thumb--empty"></span>`}
    <span class="pm-card__text">
      <span class="pm-card__title">${escapeHtml(p.title)}</span>
      <span class="pm-card__meta">${p.offer ? `${escapeHtml(p.offer)} · ` : ""}<b>${escapeHtml(p.price)}</b>${p.priceUnit ? ` ${escapeHtml(p.priceUnit)}` : ""}</span>
    </span>`;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpen();
  });
  return el;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function PropertiesMap({
  offerGroup,
  tabs,
}: {
  offerGroup?: string;
  /** The offer tabs and the link back to the list, rendered on the map's own
   *  control bar rather than in a masthead above it. */
  tabs?: React.ReactNode;
}) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();

  /**
   * Opening a listing from a pin.
   *
   * Held in a ref because the markers are built inside the map effect and their
   * click listeners are registered once — reading `router` directly there would
   * put it in the effect's dependencies and rebuild the whole map, pins and
   * camera included, on any render that changed its identity.
   *
   * `router.push` rather than `window.location.href`: assigning to `location`
   * throws away the running app and re-downloads the document, so tapping a pin
   * cost a full page load — and the map, its tiles and every pin were rebuilt
   * from scratch on the way back. The transition also gives the tap a pending
   * state, which is what feeds the progress bar below.
   */
  const openRef = useRef<(id: string) => void>(() => {});
  // Assigned in an effect, never during render — a render can be discarded
  // before it commits, and a ref written from one that never happened is the
  // `react-hooks/refs` error. Same shape as `LocationPicker`'s `onChangeRef`.
  useEffect(() => {
    openRef.current = (id: string) => {
      startNavigation(() => router.push(`/properties/${encodeURIComponent(id)}`));
    };
  });

  // The same wire `AppLink`'s PendingBeacon uses, so a pin tap paints the
  // site's own progress bar instead of the browser's — which a client-side
  // transition does not show.
  useEffect(() => {
    if (!navigating) return;
    beginNav();
    return endNav;
  }, [navigating]);

  const container = useRef<HTMLDivElement>(null);
  const map = useRef<GLMap | null>(null);
  const markers = useRef<Record<string, GLMarker>>({});
  const onScreen = useRef<Record<string, GLMarker>>({});

  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [inView, setInView] = useState<PropertyPin[]>([]);
  const [total, setTotal] = useState(0);
  /**
   * The bottom sheet's position, in pixels pushed DOWN from fully open.
   *
   * It was a boolean — open, or peeking with only its header showing — which on
   * a phone meant the list either covered the map or told you nothing. A sheet
   * over a map wants the in-between: enough list to read, enough map to see
   * where the listings are. So it is a drag with three rests, the shape every
   * native map app uses.
   */
  const sheet = useRef<HTMLDivElement>(null);
  const [sheetY, setSheetY] = useState(0);
  const [dragging, setDragging] = useState(false);
  /** [full, half, peek] in px from the top of the sheet's travel. Measured
   *  after mount, because they depend on the sheet's rendered height. */
  const [snaps, setSnaps] = useState<[number, number, number]>([0, 0, 0]);
  const [sheetH, setSheetH] = useState(0);
  /**
   * The rest the sheet is on, or null between rests while a press holds it.
   *
   * It opens at the middle: the map is the point of this page, and a sheet that
   * starts covering it buries what the reader came for. A rest the reader picked
   * is kept as a rest and not as a coordinate, and every measure puts the sheet
   * where that rest now stands (sheetAt). Kept as a coordinate and only clamped,
   * it was left between rests when an opened credit closed again, and the toggle
   * then nudged it up instead of lowering it; and read from `y === 0` for "not
   * placed yet", a resize dropped a fully open sheet to the middle wherever the
   * highest rest is 0.
   */
  const rest = useRef<Rest | null>(1);

  /**
   * Where Mapbox's own controls sit (BOARD_CORNERS): the zoom control on the
   * right below the top bar, and the wordmark and the attribution on the left,
   * riding on the sheet's top edge.
   *
   * Mapbox pins them to the map's corners, and this page covered both corners
   * on the left. RTL puts the bar's buttons at its left end, so the zoom control
   * sat over «موقعي الحالي» and left a quarter of it pressable; the sheet sat
   * over the wordmark and the attribution at every rest, and Mapbox's terms
   * require both on screen. On opposite sides the two meet only when the
   * attribution is opened wide on a phone, which the cap in the style block
   * stops. The bar wraps to three or four rows on a phone, so its height is
   * measured rather than assumed.
   */
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [barBottom, setBarBottom] = useState(0);
  /** Counts the maps that have drawn their controls, so the rests are measured
   *  again with each one's in place: the offer tabs build a new map on the same
   *  board, and its corners are new elements. */
  const [controls, setControls] = useState(0);

  useEffect(() => {
    const box = root.current;
    const el = sheet.current;
    const top = bar.current;
    if (!box || !el || !top) return;
    // Mapbox's two stacks, once this map has drawn them (`controls`).
    const zoom = box.querySelector<HTMLElement>(`.mapboxgl-ctrl-${BOARD_CORNERS.zoom}`);
    const credit = box.querySelector<HTMLElement>(`.mapboxgl-ctrl-${BOARD_CORNERS.credit}`);
    const measure = () => {
      const h = el.offsetHeight;
      const below = top.offsetTop + top.offsetHeight;
      // The header stays reachable at every rest, so the deepest position
      // leaves exactly its height on screen.
      const header = el.querySelector("[data-sheet-grip]") as HTMLElement | null;
      // Where the three rests fall, and why the highest stops short of the top,
      // is sheetRests'.
      const [full, half, peek] = sheetRests({
        sheet: h,
        grip: header?.offsetHeight ?? 56,
        board: box.clientHeight,
        barBottom: below,
        zoom: zoom?.offsetHeight ?? 0,
        corner: credit?.offsetHeight ?? 0,
      });
      setBarBottom(below);
      setSheetH(h);
      setSnaps([full, half, peek]);
      const on = rest.current;
      setSheetY((y) => sheetAt([full, half, peek], on, y));
    };
    measure();
    const ro = new ResizeObserver(measure);
    // The credit's corner as well: opened, the attribution wraps under its cap
    // and the corner can grow past the zoom stack, which moves the highest rest.
    for (const n of [box, el, top, credit]) if (n) ro.observe(n);
    return () => ro.disconnect();
  }, [controls]);

  const drag = useRef<{ startY: number; startSheet: number } | null>(null);
  /** Whether the last press was a drag that ends in a click: a mouse's does,
   *  and that click is not a request to toggle. A finger's ends in none, and
   *  sets no flag (dragSlop). */
  const dragged = useRef(false);

  const settle = useCallback(
    (y: number) => {
      // Nearest rest wins; a flick past the midpoint therefore changes rest
      // without needing a velocity model.
      let best: Rest = 0;
      for (const i of [1, 2] as const) if (Math.abs(snaps[i] - y) < Math.abs(snaps[best] - y)) best = i;
      rest.current = best;
      setSheetY(snaps[best]);
    },
    [snaps],
  );

  // Set from the camera once the listings have been fitted — see the fit.
  const [is3d, setIs3d] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [query, setQuery] = useState("");

  /** Every listing the source holds, kept so the sheet can answer from the
   *  data rather than from what happens to be drawn. */
  const allPins = useRef<PropertyPin[]>([]);

  /**
   * The listings the card markers stand for: the UNCLUSTERED features in the
   * rendered tiles. Anything inside a cluster has no card, by definition.
   */
  const unclusteredPins = useCallback((m: GLMap): PropertyPin[] => {
    const seen = new Map<string, PropertyPin>();
    for (const f of m.querySourceFeatures(SOURCE)) {
      if (f.properties?.cluster) continue;
      const p = f.properties as unknown as PropertyPin;
      if (p?.id && !seen.has(p.id)) seen.set(p.id, p);
    }
    return [...seen.values()];
  }, []);

  /**
   * What the sheet lists: every listing inside the camera, clustered or not.
   *
   * Reading this off `querySourceFeatures` was wrong in the one case that
   * matters — zoomed out, where the whole country is three clusters and not a
   * single feature is unclustered. The sheet then said "0 عقارات في نطاق
   * الخريطة" over a map showing fifteen. A cluster is a listing you can see;
   * the count has to include it.
   */
  const pinsInView = useCallback((m: GLMap): PropertyPin[] => {
    const b = m.getBounds();
    if (!b) return allPins.current;
    return allPins.current.filter((p) => b.contains([p.lng, p.lat]));
  }, []);

  useEffect(() => {
    if (!container.current || map.current) return;
    let cancelled = false;

    Promise.all([
      loadMapboxGL(),
      fetch("/api/properties/pins").then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
    ])
      .then(([gl, geojson]) => {
        if (cancelled || !container.current) return;
        const features = (geojson.features as Feature<Point, PropertyPin>[]).filter(
          (f) => !offerGroup || f.properties.offerGroup === offerGroup,
        );
        allPins.current = features.map((f) => f.properties);
        setTotal(features.length);

        const m = new gl.Map({
          container: container.current,
          style: MAP_STYLE,
          center: DEFAULT_CENTER,
          zoom: 5.4,
          // Flat until the fit below knows how close it landed — see there.
          pitch: 0,
          // The floor that makes "the whole Earth" unreachable. 4 frames the
          // Kingdom end to end, which is as far out as a Saudi-only board has
          // any reason to go, and it also bounds what the cluster layer has to
          // aggregate.
          minZoom: 4,
          language: "ar",
          attributionControl: false,
          logoPosition: BOARD_CORNERS.logo,
        });
        m.addControl(new gl.NavigationControl({ visualizePitch: true }), BOARD_CORNERS.zoom);
        m.addControl(new gl.AttributionControl({ compact: true }), BOARD_CORNERS.credit);
        setControls((n) => n + 1);
        map.current = m;
        // Test hook: a headless browser cannot pinch, and driving the camera
        // is the only way to prove clusters split at the zoom they claim to.
        (window as unknown as { __map?: GLMap }).__map = m;

        const syncMarkers = () => {
          const next: Record<string, GLMarker> = {};
          for (const p of unclusteredPins(m)) {
            let marker = markers.current[p.id];
            if (!marker) {
              marker = markers.current[p.id] = new gl.Marker({
                element: cardElement(p, () => openRef.current(p.id)),
                anchor: "bottom",
                offset: [0, -10],
              }).setLngLat([p.lng, p.lat]);
            }
            next[p.id] = marker;
            if (!onScreen.current[p.id]) marker.addTo(m);
          }
          for (const id of Object.keys(onScreen.current)) {
            if (!next[id]) onScreen.current[id].remove();
          }
          onScreen.current = next;
        };

        m.on("load", () => {
          m.addSource(SOURCE, {
            type: "geojson",
            data: { ...geojson, features },
            cluster: true,
            clusterMaxZoom: 14,
            clusterRadius: 60,
          });
          m.addLayer({
            id: "clusters",
            type: "circle",
            source: SOURCE,
            slot: SLOT,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": "#306543",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 3,
              "circle-radius": ["step", ["get", "point_count"], 22, 10, 28, 50, 36],
            },
          });
          m.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: SOURCE,
            slot: SLOT,
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-size": 15,
              "text-font": ["DIN Pro Bold", "Arial Unicode MS Bold"],
            },
            paint: { "text-color": "#ffffff" },
          });
          // No circle layer for lone listings: they are the DOM cards above.

          if (features.length > 0) {
            const b = new gl.LngLatBounds();
            for (const f of features) b.extend([f.properties.lng, f.properties.lat]);
            // Fitted FLAT, then tilted back — never fitted while pitched.
            //
            // A pitched camera sees all the way to the horizon, so asking
            // Mapbox to fit a bounds into one makes it solve for a viewport
            // that is effectively unbounded upward: it answers by zooming out,
            // and on a phone — where the sheet already covers half the screen
            // and 90px of padding eats most of what is left — it zoomed out to
            // the globe. The board opened on the Earth from space with fifteen
            // listings in الرياض somewhere on it.
            //
            // Padding scales with the viewport for the same reason: 90px is a
            // reasonable inset on a desktop map and most of a phone's.
            const pad = Math.max(24, Math.min(90, Math.round(
              Math.min(m.getCanvas().clientWidth, m.getCanvas().clientHeight) * 0.12,
            )));
            m.setPitch(0);
            m.fitBounds(b, { padding: pad, maxZoom: 14, duration: 0 });

            // Tilt only when the camera is close enough for it to mean
            // something. A 55° pitch puts the horizon — and then outer space —
            // on screen, so at country zoom it spent the top half of a phone
            // on sky and Ukraine while the Kingdom sat in a strip at the
            // bottom. 3D is for a district; a national view wants the frame.
            const tilted = m.getZoom() >= TILT_FROM_ZOOM;
            m.setPitch(tilted ? PITCH_3D : 0);
            // Kept honest: the 3D button reports what the camera is doing.
            setIs3d(tilted);
          }

          const src = m.getSource(SOURCE) as GeoJSONSource;

          m.on("click", "clusters", (e: MapMouseEvent) => {
            const f = m.queryRenderedFeatures(e.point, { layers: ["clusters"] })[0] as
              | Feature<Point>
              | undefined;
            if (!f) return;
            const clusterId = f.properties?.cluster_id as number;
            src.getClusterExpansionZoom(clusterId, (err, zoom) => {
              if (err || zoom == null) return;
              m.easeTo({ center: f.geometry.coordinates as [number, number], zoom });
            });
          });
          m.on("mouseenter", "clusters", () => (m.getCanvas().style.cursor = "pointer"));
          m.on("mouseleave", "clusters", () => (m.getCanvas().style.cursor = ""));

          const refresh = () => {
            if (!m.isSourceLoaded(SOURCE)) return;
            syncMarkers();
            setInView(pinsInView(m));
          };
          m.on("render", refresh);
          m.on("moveend", refresh);
          refresh();
          setStatus(features.length ? "ready" : "empty");
        });
      })
      .catch(() => !cancelled && setStatus("error"));

    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      markers.current = {};
      onScreen.current = {};
    };
  }, [offerGroup, unclusteredPins, pinsInView]);

  function togglePitch() {
    const m = map.current;
    if (!m) return;
    const next = !is3d;
    setIs3d(next);
    m.easeTo({ pitch: next ? PITCH_3D : 0, duration: 600 });
  }

  function toggleSatellite() {
    const m = map.current;
    if (!m) return;
    const next = !satellite;
    setSatellite(next);
    // Standard's own preset — no style reload, so the source, the clusters and
    // every card marker survive the switch.
    m.setConfigProperty("basemap", "theme", next ? "monochrome" : "default");
    m.setConfigProperty("basemap", "showPointOfInterestLabels", !next);
  }

  function locateMe() {
    if (!navigator.geolocation || !map.current) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const { latitude, longitude } = pos.coords;
      if (!insideKingdom(latitude, longitude)) return;
      map.current?.flyTo({ center: [longitude, latitude], zoom: 13, duration: 1200 });
    });
  }

  const shown = query.trim()
    ? inView.filter((p) =>
        `${p.title} ${p.city} ${p.district} ${p.type}`.includes(query.trim()),
      )
    : inView;

  return (
    <div
      ref={root}
      data-dragging={dragging || undefined}
      className="pm-board relative h-[calc(100dvh-var(--header-h)-1.5rem)] min-h-[32rem] overflow-hidden rounded-panel border border-line bg-ground"
    >
      {/* The two offsets are written on the map's own element and not on the
          board: a custom property is inherited by everything below the element
          it is written on, and written on the board on every frame of a drag it
          re-styled every row of the list (Chromium, three drags, 400 listings:
          32 ms of style recalculation before the offsets existed, 1,216 with
          them on the board). The list is out of it here, and the style block
          resets them at Mapbox's canvas container, so its DOM markers, the
          listing cards, are not re-styled either (300 cards, dev server: 813 ms
          without the reset, 70 with it). */}
      <div
        ref={container}
        style={{ "--pm-top": `${barBottom}px`, "--pm-lift": `${Math.max(0, sheetH - sheetY)}px` } as React.CSSProperties}
        className="h-full w-full"
      />

      {/* Top bar: search, then the three map toggles. */}
      <div ref={bar} className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start gap-2">
        {tabs && <div className="pointer-events-auto flex flex-wrap gap-1.5">{tabs}</div>}
        {/* A floor on the width, so on a phone the search takes a row of its
            own instead of the sliver the tabs leave — at 360px that was 58px,
            part of it off the map's edge. */}
        <label className="pointer-events-auto relative min-w-40 flex-1 sm:max-w-xs">
          <span className="sr-only">ابحث في المعروض على الخريطة</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في المعروض على الخريطة…"
            className="w-full rounded-full border border-line bg-surface/95 px-4 py-2.5 pe-10 text-sm shadow-lift backdrop-blur-sm outline-none transition-colors duration-fast focus:border-accent"
          />
          <span className="pointer-events-none absolute inset-y-0 end-3.5 flex items-center text-ink-faint">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.6-3.6" />
            </svg>
          </span>
        </label>

        <div className="pointer-events-auto ms-auto flex gap-1.5">
          <MapButton onClick={togglePitch} active={is3d} label={is3d ? "عرض مسطح" : "عرض ثلاثي الأبعاد"}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3 3 8l9 5 9-5z" /><path d="m3 13 9 5 9-5" />
            </svg>
            3D
          </MapButton>
          <MapButton onClick={toggleSatellite} active={satellite} label="تبديل مظهر الخريطة">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 7.5 12 3l9 4.5-9 4.5z" /><path d="m3 12 9 4.5L21 12" /><path d="m3 16.5 9 4.5 9-4.5" />
            </svg>
          </MapButton>
          <MapButton onClick={locateMe} label="موقعي الحالي">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="8" />
              <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
            </svg>
          </MapButton>
        </div>
      </div>

      {/* The in-view list, as a draggable sheet over the map. */}
      <div
        ref={sheet}
        style={{
          transform: `translateY(${sheetY}px)`,
          // Follow the finger exactly while dragging; ease only when settling,
          // with the pair the corners below take as well.
          transition: dragging ? "none" : "transform var(--pm-ms) var(--pm-ease)",
        }}
        className="absolute inset-x-0 bottom-0 z-10 flex h-[72svh] flex-col rounded-t-panel border-t border-line bg-surface/97 shadow-float backdrop-blur-md"
      >
        {/* The grip. `touch-none` is what stops the browser claiming the
            gesture as a page scroll before the handler ever sees it, and it is
            on the grip alone so the list below still scrolls normally. */}
        <div
          data-sheet-grip=""
          className="shrink-0 cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { startY: e.clientY, startSheet: sheetY };
            dragged.current = false;
            rest.current = null;
            setDragging(true);
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const slop = dragSlop(e.pointerType);
            if (slop !== null && Math.abs(e.clientY - drag.current.startY) >= slop) dragged.current = true;
            const raw = drag.current.startSheet + (e.clientY - drag.current.startY);
            // Clamped to the travel, so the sheet cannot be thrown off screen
            // or dragged up past its own top.
            setSheetY(Math.max(snaps[0], Math.min(snaps[2], raw)));
          }}
          onPointerUp={(e) => {
            e.currentTarget.releasePointerCapture(e.pointerId);
            if (!drag.current) return;
            drag.current = null;
            setDragging(false);
            settle(sheetY);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setDragging(false);
            settle(sheetY);
          }}
          // The toggle's click is handled here, on the grip, and not on the
          // button: the capture taken on the press re-targets a mouse click to
          // the grip, so on the button a mouse click never toggled at all. A
          // click from the keyboard has no press and `detail` 0, and toggles.
          // The click a drag ends in is not a request to toggle, and it is the
          // only click that drag sends, so it clears the flag: a click that
          // comes later with no press before it (some assistive technology
          // sends one) is not taken for the drag's.
          onClick={(e) => {
            if (e.detail > 0 && dragged.current) {
              dragged.current = false;
              return;
            }
            const to = toggledRest(snaps, rest.current);
            rest.current = to;
            setSheetY(snaps[to]);
          }}
        >
          <div className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-line" />
        <button
          type="button"
          className="flex w-full items-center gap-3 px-5 py-3 text-start"
          aria-expanded={sheetY < snaps[2]}
          aria-label="قائمة العقارات في نطاق الخريطة"
        >
          <span className="text-sm font-bold">
            عقارات في نطاق الخريطة
            <span className="ms-2 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent tabular-nums">
              {shown.length}
            </span>
          </span>
          {total > 0 && (
            <span className="text-xs text-ink-faint">من {total} إعلاناً</span>
          )}
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`ms-auto text-ink-faint transition-transform duration-medium ${sheetY < snaps[2] ? "" : "rotate-180"}`}
          >
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
        </div>

        <ul className="flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
          {shown.length === 0 && (
            <li className="px-2 py-8 text-center text-sm text-ink-faint">
              {total === 0 ? "لا توجد إعلانات منشورة بعد" : "لا توجد إعلانات في هذا النطاق — حرّك الخريطة"}
            </li>
          )}
          {shown.map((p) => (
            <li key={p.id}>
              <Link
                href={`/properties/${encodeURIComponent(p.id)}`}
                spinner={false}
                className="flex items-center gap-3 rounded-2xl p-2 transition-colors duration-fast hover:bg-accent-soft"
                onMouseEnter={() => map.current?.easeTo({ center: [p.lng, p.lat], duration: 400 })}
              >
                {p.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.thumb} alt="" loading="lazy" className="size-14 shrink-0 rounded-xl bg-tint object-cover" />
                ) : (
                  <span className="size-14 shrink-0 rounded-xl bg-tint" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{p.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-ink-faint">
                    {[p.offer, p.type, p.district ? `${p.city} — ${p.district}` : p.city].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-extrabold text-accent">{p.price}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {status === "loading" && (
        <div className="absolute inset-0 grid place-items-center text-sm text-ink-faint">جارٍ تحميل الخريطة…</div>
      )}
      {status === "error" && (
        <div className="absolute inset-0 grid place-items-center text-sm text-ink-muted">تعذر تحميل الخريطة — تحقق من الاتصال</div>
      )}

      <style jsx global>{`
        .pm-card {
          display: flex; align-items: center; gap: 8px;
          padding: 5px 10px 5px 5px;
          background: #fff; border: 1px solid rgba(0,0,0,.07);
          border-radius: 999px; box-shadow: 0 6px 18px rgba(16,40,27,.18);
          cursor: pointer; font: inherit; color: inherit; max-width: 230px;
          transition: transform .14s cubic-bezier(.2,0,0,1), box-shadow .14s;
        }
        .pm-card:hover { transform: translateY(-2px); box-shadow: 0 10px 26px rgba(16,40,27,.24); }
        .pm-card::after {
          content: ""; position: absolute; bottom: -6px; inset-inline-start: 50%;
          width: 12px; height: 12px; background: #fff; transform: translateX(50%) rotate(45deg);
          border-right: 1px solid rgba(0,0,0,.07); border-bottom: 1px solid rgba(0,0,0,.07);
        }
        .pm-card__thumb { width: 34px; height: 34px; border-radius: 999px; object-fit: cover; background: #bbdec0; flex: none; }
        .pm-card__thumb--empty { display: block; }
        .pm-card__text { min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
        .pm-card__title { font-size: 12px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 150px; }
        .pm-card__meta { font-size: 10.5px; color: rgba(0,0,0,.54); }
        .pm-card__meta b { color: #306543; }

        /* The sheet's motion, once: the sheet and Mapbox's bottom corners take
           their duration and easing from this pair, so the corner stays on the
           sheet's edge as it moves. (Tailwind 4 builds no duration-medium
           utility from the theme's --duration-medium, so the sheet had been
           running at Tailwind's default 150 ms while the corner took the
           theme's 260, and the credit sank under the sheet on every rise.) */
        .pm-board { --pm-ms: 150ms; --pm-ease: cubic-bezier(0.4, 0, 0.2, 1); }

        /* Mapbox's corners, moved out from under the bar and the sheet — see
           the note on root. The bottom ones ride the sheet with its motion, and
           follow the finger with none while it is dragged. The corner names are
           BOARD_CORNERS', and the test holds them to it. */
        .pm-board .mapboxgl-ctrl-top-right { top: var(--pm-top, 0px); }
        /* Only the controls read the two offsets. Reset at the canvas container,
           they stop there and the cards below it are not re-styled with them. */
        .pm-board .mapboxgl-canvas-container { --pm-top: initial; --pm-lift: initial; }
        .pm-board .mapboxgl-ctrl-bottom-left,
        .pm-board .mapboxgl-ctrl-bottom-right {
          transform: translateY(calc(-1 * var(--pm-lift, 0px)));
          transition: transform var(--pm-ms) var(--pm-ease);
        }
        .pm-board[data-dragging] .mapboxgl-ctrl-bottom-left,
        .pm-board[data-dragging] .mapboxgl-ctrl-bottom-right { transition: none; }
        /* An opened attribution is as wide as its links: Mapbox's three are 299px,
           which on a 360px map ran under the zoom control. The cap keeps the
           zoom stack's width clear on the other side. */
        .pm-board .mapboxgl-ctrl-bottom-left { max-width: calc(100% - 4.5rem); }
      `}</style>
    </div>
  );
}

function MapButton({
  onClick,
  active = false,
  label,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2.5 text-xs font-bold shadow-lift backdrop-blur-sm transition-colors duration-fast ${
        active
          ? "border-accent bg-accent text-white"
          : "border-line bg-surface/95 text-ink-muted hover:text-accent"
      }`}
    >
      {children}
    </button>
  );
}
