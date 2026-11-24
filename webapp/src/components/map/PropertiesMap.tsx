// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { GeoJSONSource, Map as GLMap, MapMouseEvent, Marker as GLMarker } from "mapbox-gl";
import type { FeatureCollection, Point } from "geojson";
import { AnimatePresence } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { beginNav, endNav } from "@/lib/navProgress";
import { MAP_STYLE, SLOT, loadMapboxGL, type MapboxGL } from "@/lib/mapbox/gl";
import { mapsConfigured } from "@/lib/maps";
import { BOARD_CORNERS, dragSlop, sheetAt, sheetRests, toggledRest, type Rest } from "@/components/map/mapLayout";
import type { PropertyPin } from "@/lib/data/propertyPins";
import {
  activeCount, boardHref, boardTags, clearedBoard, inBoardOrder, narrows, pinsKey, type BoardFilters,
} from "@/lib/models/boardFilters";
import { MAP_WORDS, PROPERTY_BOARD } from "@/lib/models/boardWords";
import { normalizeArabic } from "@/lib/moderation/contentFilter";
import { AppliedPills, FiltersButton } from "@/components/boards/AppliedPills";
import { PropertyFiltersSheet } from "@/components/properties/PropertyFiltersSheet";
import { AddHomeIcon, CloseIcon, FilterOffIcon, FitIcon, ListIcon, SearchIcon } from "@/components/boards/icons";
import { TAP_BAND } from "@/components/boards/tapBand";
import {
  KINGDOM_BOUNDS, MIN_TILT_ZOOM, cardFace, densestGroup, pinText, pitchFor, placeCards, smallPhoto,
  type CardCandidate,
} from "./mapCards";
import { MapCardStyles } from "./MapCardStyles";
import { MapListSheet } from "./MapListSheet";
import { PinRow } from "./PinRow";

/**
 * The property map: every live listing the board's filters keep, clustered, on a map that is the whole screen
 * (3eb0ef22; owner, 17 Nov 2026: «remove the properties title on top, the map should cover the whole page … the search
 * bar and the 3d are good keep them, below them a small filter button that does the exact same as the listings
 * properties»).
 *
 * ## The board's own filters
 *
 * The page's query string is the board's (`boardFilters.ts`): «الفلاتر» opens the list's drawer on it, the pills are
 * the list's, and an apply is one navigation — the pins asked again for the new filters (G3, the list's question
 * without its order) and the camera brought onto what is left. «القائمة» goes to the list with the same filters, never
 * home. The offer is the drawer's «نوع العرض», as on the list: the map's own «الكل / للبيع / للإيجار» is gone.
 *
 * ## The cards (3b6cfda0, 0c026ef2, a9de71a1, b8e7e4b4)
 *
 * Each loose dot the camera settles on is offered a card — photo, bold price, title, how it is offered — placed BY THE
 * MAP on its point (a marker the map moves in the same frame as its streets, so it stays stuck through a pan, a zoom, a
 * tilt or a turn), the card last opened first and bordered, then the newest; a card that would cover a better one is
 * left out and its dot still says something is there (`mapCards.ts`). A card opens its listing; a dot without one opens
 * a sheet of it; a cluster a sheet of what it holds, with «تكبير».
 *
 * ## The list beside it
 *
 * The sheet lists what is inside the camera, in the drawer's order (newest as sent, oldest reversed, price both ways
 * with the unpriced last), narrowed by the search box; it says what it is out of («من أول N» when the cap was reached),
 * and why it is empty — the filters (with «مسح الفلاتر», the order kept), nothing published yet, or nothing here.
 *
 * ## Cost
 *
 * One pins read per filter set (held five minutes on the server, cached at the edge); an apply is that read and, on the
 * list's side, nothing until the list is opened. No gesture reads anything. Coming back to the tab reads the pins again,
 * quietly, the map kept as it was (the owner, 12 Nov 2026).
 */

const SOURCE = "properties";
const CLUSTERS = "clusters";
const POINTS = "property-points";

/** A pin and its place in the server's order (newest first): the rank its card is placed by. */
type Pin = PropertyPin & { rank: number };

/** What a page of this session remembers: where the map was, and the card last opened, so coming back finds both. */
const CAMERA = "mk.map.camera";
const SELECTED = "mk.map.selected";

interface SavedCamera {
  key: string;
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
  tilted: boolean;
}

function readSaved<T>(name: string): T | null {
  try {
    const raw = sessionStorage.getItem(name);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function save(name: string, value: unknown): void {
  try {
    sessionStorage.setItem(name, JSON.stringify(value));
  } catch {
    // A private window or blocked storage: the map still works, it just does not remember.
  }
}

/** The pins as the source holds them: the id names the card, the rank orders it. */
function geojsonOf(pins: readonly Pin[]): FeatureCollection<Point, { id: string; rank: number }> {
  return {
    type: "FeatureCollection",
    features: pins.map((p) => ({
      type: "Feature",
      id: p.rank,
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      properties: { id: p.id, rank: p.rank },
    })),
  };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The house mark, where a listing has no photo (the app's `Icons.home_rounded`). */
function houseMark(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "24");
  svg.setAttribute("height", "24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M12 3.2 2.8 11h2.6v9h5.2v-6h2.8v6h5.2v-9h2.6z");
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  return svg;
}

/** One card, as the map places it: the outer element is the marker the map moves; the card inside is what shows. */
function cardElement(p: Pin, on: boolean, open: () => void): HTMLElement {
  const face = cardFace(p);
  const outer = el("div", "pm-pin");
  const card = el("button", on ? "pm-card pm-card--on" : "pm-card");
  card.type = "button";
  card.dir = "rtl";
  card.setAttribute("aria-label", `${face.title} — ${face.price}${face.unit ? ` ${face.unit}` : ""}`);
  const photo = el("span", "pm-card__photo");
  const src = smallPhoto(p.thumb);
  if (src) {
    const img = el("img", "");
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("error", () => img.replaceWith(houseMark()), { once: true });
    img.src = src;
    photo.append(img);
  } else {
    photo.append(houseMark());
  }
  const text = el("span", "pm-card__text");
  const price = el("span", "pm-card__price");
  price.append(el("b", "", face.price));
  if (face.unit) price.append(el("small", "", face.unit));
  text.append(
    price,
    el("span", "pm-card__title", face.title),
    el("span", face.wanted ? "pm-card__offer pm-card__offer--wanted" : "pm-card__offer", face.offer),
  );
  card.append(photo, text);
  card.addEventListener("click", (e) => {
    e.stopPropagation();
    open();
  });
  outer.append(card);
  return outer;
}

export function PropertiesMap({ filters }: { filters: BoardFilters }) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  // The same wire `AppLink`'s PendingBeacon uses: an apply or a card's tap paints the site's progress bar.
  useEffect(() => {
    if (!navigating) return;
    beginNav();
    return endNav;
  }, [navigating]);

  const key = pinsKey(filters);
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  });

  const container = useRef<HTMLDivElement>(null);
  const map = useRef<GLMap | null>(null);
  const glib = useRef<MapboxGL | null>(null);
  const markers = useRef(new Map<string, GLMarker>());
  const [noDevice, setNoDevice] = useState(false);

  const [pins, setPins] = useState<Pin[]>([]);
  const pinsRef = useRef<Pin[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  /** The key of the pins on the map: an answer for another set of filters is a new set, the camera brought onto it. */
  const shownKey = useRef<string | null>(null);
  const [inView, setInView] = useState<Pin[] | null>(null);
  const [query, setQuery] = useState("");
  const [tilted, setTilted] = useState(false);
  const tiltedRef = useRef(false);
  const selected = useRef<string | null>(null);
  const kingdomZoom = useRef<number | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [tapped, setTapped] = useState<{ pins: Pin[]; cluster: boolean } | null>(null);

  /** Opening a listing: remember the card and the camera, then go — the site's transition, not a full page load. */
  const openRef = useRef<(p: Pin) => void>(() => {});
  useEffect(() => {
    openRef.current = (p: Pin) => {
      selected.current = p.id;
      save(SELECTED, p.id);
      startNavigation(() => router.push(`/properties/${encodeURIComponent(p.id)}`));
    };
  });

  /** A new set of filters: one navigation, the URL the board's, on the map. */
  const apply = (next: BoardFilters) =>
    startNavigation(() => router.push(boardHref("/properties/map", next), { scroll: false }));

  /**
   * The bottom sheet's position, in pixels pushed DOWN from fully open: a drag with three rests, the shape every
   * native map app uses (`mapLayout.ts`).
   */
  const sheet = useRef<HTMLDivElement>(null);
  const [sheetY, setSheetY] = useState(0);
  const [dragging, setDragging] = useState(false);
  /** [full, half, peek] in px from the top of the sheet's travel, measured after mount. */
  const [snaps, setSnaps] = useState<[number, number, number]>([0, 0, 0]);
  const [sheetH, setSheetH] = useState(0);
  /** The rest the sheet is on, or null between rests while a press holds it. It opens at the middle. */
  const rest = useRef<Rest | null>(1);

  /**
   * Where Mapbox's own controls sit (BOARD_CORNERS): the zoom control on the right below the top bar, the wordmark and
   * the attribution on the left riding the sheet's top edge — Mapbox's terms want both on screen. The bar wraps on a
   * phone, so its height is measured rather than assumed.
   */
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [barBottom, setBarBottom] = useState(0);
  /** Counts the maps that have drawn their controls, so the rests are measured again with each one's in place. */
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
      // The header stays reachable at every rest, so the deepest position leaves exactly its height on screen.
      const header = el.querySelector("[data-sheet-grip]") as HTMLElement | null;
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
    // The credit's corner as well: opened, the attribution wraps under its cap and can outgrow the zoom stack.
    for (const n of [box, el, top, credit]) if (n) ro.observe(n);
    return () => ro.disconnect();
  }, [controls]);

  const drag = useRef<{ startY: number; startSheet: number } | null>(null);
  /** Whether the last press was a drag that ends in a click (a mouse's does), which is not a request to toggle. */
  const dragged = useRef(false);

  const settle = useCallback(
    (y: number) => {
      // Nearest rest wins; a flick past the midpoint therefore changes rest without a velocity model.
      let best: Rest = 0;
      for (const i of [1, 2] as const) if (Math.abs(snaps[i] - y) < Math.abs(snaps[best] - y)) best = i;
      rest.current = best;
      setSheetY(snaps[best]);
    },
    [snaps],
  );

  // ---------------------------------------------------------------------------------------------------- cards

  /** The cards of the loose dots on screen, placed best first; the ones no longer placed let go. */
  const syncCards = useCallback(() => {
    const m = map.current;
    const lib = glib.current;
    if (!m || !lib || !m.getSource(SOURCE) || !m.isSourceLoaded(SOURCE)) return;
    const canvas = m.getCanvas();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const byId = new Map(pinsRef.current.map((p) => [p.id, p]));
    const seen = new Set<string>();
    const candidates: CardCandidate[] = [];
    for (const f of m.querySourceFeatures(SOURCE)) {
      if (f.properties?.cluster) continue;
      const id = f.properties?.id as string | undefined;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const p = byId.get(id);
      if (!p) continue;
      const at = m.project([p.lng, p.lat]);
      if (at.x < 0 || at.y < 0 || at.x > w || at.y > h) continue;
      candidates.push({ id, x: at.x, y: at.y, rank: p.rank });
    }
    const placed = new Set(placeCards(candidates, selected.current));
    for (const [id, marker] of markers.current) {
      if (placed.has(id)) continue;
      marker.remove();
      markers.current.delete(id);
    }
    for (const id of placed) {
      if (markers.current.has(id)) continue;
      const p = byId.get(id);
      if (!p) continue;
      const node = cardElement(p, id === selected.current, () => openRef.current(p));
      if (id === selected.current) node.style.zIndex = "3";
      markers.current.set(id, new lib.Marker({ element: node, anchor: "bottom" }).setLngLat([p.lng, p.lat]).addTo(m));
    }
  }, []);

  const clearCards = () => {
    for (const marker of markers.current.values()) marker.remove();
    markers.current.clear();
  };

  /** What the sheet counts: the pins inside the camera once it has settled. */
  const measureView = useCallback(() => {
    const m = map.current;
    const b = m?.getBounds();
    setInView(b ? pinsRef.current.filter((p) => b.contains([p.lng, p.lat])) : null);
  }, []);

  // ---------------------------------------------------------------------------------------------------- camera

  /** Room for the bar above and the sheet below, read off the page as it stands now (refs, never a stale render). */
  const padding = () => {
    const h = container.current?.clientHeight ?? 700;
    const top = bar.current ? bar.current.offsetTop + bar.current.offsetHeight + 24 : 140;
    return { top: Math.min(top, Math.round(h * 0.35)), bottom: Math.round(h * 0.3), left: 32, right: 32 };
  };

  /** Brings the camera onto [items]: one is flown to, several fitted flat then tilted, capped both ways (`_fitTo`). */
  const fitTo = (items: readonly Pin[], maxZoom: number, minZoom?: number) => {
    const m = map.current;
    const lib = glib.current;
    if (!m || !lib || items.length === 0) return;
    if (items.length === 1) {
      m.flyTo({ center: [items[0].lng, items[0].lat], zoom: maxZoom, pitch: pitchFor(maxZoom, tiltedRef.current), duration: 700 });
      return;
    }
    const bounds = new lib.LngLatBounds();
    for (const p of items) bounds.extend([p.lng, p.lat]);
    // Fitted FLAT, then tilted: a pitched camera fitting bounds pulls back to the horizon.
    const cam = m.cameraForBounds(bounds, { padding: padding(), pitch: 0 });
    let z = cam?.zoom ?? maxZoom;
    if (z > maxZoom) z = maxZoom;
    const floor = minZoom ?? kingdomZoom.current;
    if (floor !== null && floor !== undefined && z < floor) z = floor;
    m.flyTo({ center: cam?.center ?? bounds.getCenter(), zoom: z, pitch: pitchFor(z, tiltedRef.current), duration: 700 });
  };

  const fitAll = () => fitTo(pinsRef.current, 13);

  /** 3D on and off. Turned on from a country-wide view it also moves in, to the largest knot of listings. */
  function toggleTilt() {
    const m = map.current;
    if (!m) return;
    const next = !tiltedRef.current;
    tiltedRef.current = next;
    setTilted(next);
    if (next && m.getZoom() < MIN_TILT_ZOOM) {
      const here = densestGroup(pinsRef.current);
      if (here.length > 0) {
        fitTo(here, 16, MIN_TILT_ZOOM);
        return;
      }
    }
    m.easeTo({ pitch: pitchFor(m.getZoom(), next), duration: 700 });
  }

  // ------------------------------------------------------------------------------------------------------- map

  useEffect(() => {
    if (!container.current || map.current || !mapsConfigured()) return;
    let cancelled = false;
    const live = markers.current;

    loadMapboxGL()
      .then((gl) => {
        if (cancelled || !container.current) return;
        let m: GLMap;
        try {
          m = new gl.Map({
            container: container.current,
            style: MAP_STYLE,
            // The Kingdom, corner to corner: every pin is inside it, so it is the opening view.
            bounds: KINGDOM_BOUNDS,
            fitBoundsOptions: { padding: 24 },
            pitch: 0,
            // The floor that makes "the whole Earth" unreachable: the Kingdom end to end.
            minZoom: 4,
            language: "ar",
            attributionControl: false,
            logoPosition: BOARD_CORNERS.logo,
          });
        } catch {
          setNoDevice(true);
          return;
        }
        m.addControl(new gl.NavigationControl({ visualizePitch: true }), BOARD_CORNERS.zoom);
        m.addControl(new gl.AttributionControl({ compact: true }), BOARD_CORNERS.credit);
        setControls((n) => n + 1);
        map.current = m;
        glib.current = gl;
        // Test hook: a headless browser cannot pinch, and driving the camera is how clusters are proved to split.
        (window as unknown as { __map?: GLMap }).__map = m;

        m.on("load", () => {
          m.addSource(SOURCE, {
            type: "geojson",
            data: geojsonOf(pinsRef.current),
            cluster: true,
            // The app's numbers since its card is the site's (`properties_map_page.dart`).
            clusterMaxZoom: 15,
            clusterRadius: 56,
          });
          m.addLayer({
            id: CLUSTERS,
            type: "circle",
            source: SOURCE,
            slot: SLOT,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": "#306543",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 3,
              // Grows with the count, so a big cluster reads as big before the number is legible.
              "circle-radius": ["step", ["get", "point_count"], 18, 10, 22, 25, 27],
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
              "text-size": 13,
              "text-font": ["DIN Pro Bold", "Arial Unicode MS Bold"],
              "text-allow-overlap": true,
              "text-ignore-placement": true,
            },
            paint: { "text-color": "#ffffff" },
          });
          // The loose dot: where a listing is, always drawn — a card that collides with a better one is not.
          m.addLayer({
            id: POINTS,
            type: "circle",
            source: SOURCE,
            slot: SLOT,
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": "#306543",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 2,
              "circle-radius": 6,
            },
          });

          kingdomZoom.current = m.getZoom();
          const saved = readSaved<SavedCamera>(CAMERA);
          selected.current = readSaved<string>(SELECTED);
          if (saved && saved.key === keyRef.current) {
            tiltedRef.current = saved.tilted;
            setTilted(saved.tilted);
            m.jumpTo({ center: saved.center, zoom: saved.zoom, pitch: saved.pitch, bearing: saved.bearing });
          }

          const src = m.getSource(SOURCE) as GeoJSONSource;
          const byId = (id: unknown) => pinsRef.current.find((p) => p.id === id);
          m.on("click", CLUSTERS, (e: MapMouseEvent) => {
            const f = m.queryRenderedFeatures(e.point, { layers: [CLUSTERS] })[0];
            const clusterId = f?.properties?.cluster_id as number | undefined;
            if (clusterId === undefined) return;
            // Bounded: a sheet is a readable list, not a data dump.
            src.getClusterLeaves(clusterId, 200, 0, (err, leaves) => {
              if (err || !leaves) return;
              const items = leaves.map((l) => byId(l.properties?.id)).filter((p): p is Pin => p !== undefined);
              if (items.length > 0) setTapped({ pins: items, cluster: true });
            });
          });
          m.on("click", POINTS, (e: MapMouseEvent) => {
            const p = byId(e.features?.[0]?.properties?.id);
            if (p) setTapped({ pins: [p], cluster: false });
          });
          for (const layer of [CLUSTERS, POINTS]) {
            m.on("mouseenter", layer, () => (m.getCanvas().style.cursor = "pointer"));
            m.on("mouseleave", layer, () => (m.getCanvas().style.cursor = ""));
          }
          // The camera settled: the sheet's viewport, the cards of the dots on screen, and where to come back to.
          m.on("moveend", () => {
            measureView();
            syncCards();
            const c = m.getCenter();
            save(CAMERA, {
              key: keyRef.current, center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(),
              bearing: m.getBearing(), tilted: tiltedRef.current,
            } satisfies SavedCamera);
          });
          m.on("idle", syncCards);
          measureView();
        });
      })
      .catch(() => !cancelled && setNoDevice(true));

    return () => {
      cancelled = true;
      for (const marker of live.values()) marker.remove();
      live.clear();
      map.current?.remove();
      map.current = null;
    };
  }, [measureView, syncCards]);

  // ------------------------------------------------------------------------------------------------------ pins

  /** The pins on the map and in the lists, for these filters. */
  const show = useCallback(
    (next: Pin[], cut: boolean, forKey: string) => {
      const moved = shownKey.current !== null && shownKey.current !== forKey;
      shownKey.current = forKey;
      pinsRef.current = next;
      setPins(next);
      setTruncated(cut);
      clearCards();
      const src = map.current?.getSource(SOURCE) as GeoJSONSource | undefined;
      src?.setData(geojsonOf(next));
      measureView();
      if (moved) fitTo(next, 13);
    },
    // fitTo reads refs and the bar's measure only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [measureView],
  );

  const read = useCallback(
    async (forKey: string, quiet: boolean): Promise<void> => {
      const r = await fetch(`/api/properties/pins${forKey ? `?${forKey}` : ""}`, quiet ? { cache: "no-cache" } : undefined);
      if (!r.ok) throw new Error(String(r.status));
      const body = (await r.json()) as { features: { properties: PropertyPin }[]; truncated?: boolean };
      if (forKey !== keyRef.current) return;
      show(body.features.map((f, rank) => ({ ...f.properties, rank })), body.truncated === true, forKey);
    },
    [show],
  );

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    read(key, false)
      .then(() => !cancelled && setStatus("ready"))
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
    };
  }, [key, attempt, read]);

  // Shown again (the owner, 12 Nov 2026: «update any page you navigate to it»; properties_map_page.dart's readAgain): the
  // pins read again, quietly — the map, the cards and the sheet stay drawn while it runs, and a failure keeps them and
  // says nothing. Through D's one helper: the tab back in view, a back-forward restore, a return inside the site.
  useReadsAgainWhenShown(() => {
    read(keyRef.current, true).catch(() => {});
  });

  // ------------------------------------------------------------------------------------------------------ view

  const needle = normalizeArabic(query.trim());
  const shownInView = (inView ?? pins).filter((p) => !needle || normalizeArabic(pinText(p)).includes(needle));
  const rows = inBoardOrder(shownInView, filters.sort, (p) => p.amount);
  const tags = boardTags(filters);
  const filtered = pins.length === 0 && narrows(filters);

  if (!mapsConfigured() || noDevice) {
    return (
      <div className="grid h-[calc(100dvh-var(--header-h))] place-items-center bg-ground px-8 text-center text-[15px] text-ink-muted">
        {mapsConfigured() ? MAP_WORDS.noDevice : MAP_WORDS.noMaps}
      </div>
    );
  }

  return (
    <div
      ref={root}
      data-dragging={dragging || undefined}
      className="pm-board relative h-[calc(100dvh-var(--header-h))] min-h-[30rem] overflow-hidden bg-ground"
    >
      <MapCardStyles />
      {/* The two offsets are written on the map's own element and not on the board: a custom property is inherited by
          everything below where it is written, and on the board every frame of a drag re-styled every row of the list.
          The style block resets them at Mapbox's canvas container, so the cards are not re-styled either. */}
      <div
        ref={container}
        style={{ "--pm-top": `${barBottom}px`, "--pm-lift": `${Math.max(0, sheetH - sheetY)}px` } as React.CSSProperties}
        className="h-full w-full"
      />

      {/* The bar: «القائمة», the search, all listings and 3D on one row; the small «الفلاتر» and the applied pills
          under them; «أضف عقارك» at the row's end. Glass over the streets. */}
      <div ref={bar} className="pointer-events-none absolute inset-x-3 top-3 z-[5] flex flex-col gap-2 sm:inset-x-5">
        <div className="flex items-center gap-2">
          <Link
            href={boardHref("/properties", filters)}
            spinner={false}
            title={MAP_WORDS.listTip}
            className="pointer-events-auto inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-line bg-white/90 px-4 text-[13px] font-bold text-accent shadow-lift backdrop-blur-md transition-transform duration-(--duration-fast) hover:-translate-y-0.5 active:scale-95"
          >
            <ListIcon size={17} />
            {MAP_WORDS.list}
          </Link>
          <label className="pointer-events-auto relative flex h-11 min-w-0 flex-1 items-center rounded-full border border-line bg-white/90 ps-10 pe-2 shadow-lift backdrop-blur-md transition-[border-color,box-shadow] duration-(--duration-fast) focus-within:border-accent sm:max-w-sm">
            <span className="pointer-events-none absolute start-3.5 text-ink-faint">
              <SearchIcon size={17} />
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={MAP_WORDS.search}
              aria-label={MAP_WORDS.search}
              className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-faint"
            />
            {query !== "" && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="مسح"
                className={`relative grid size-8 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-ground ${TAP_BAND}`}
              >
                <CloseIcon size={14} />
              </button>
            )}
          </label>
          <MapButton onClick={fitAll} label={MAP_WORDS.fitAll}>
            <FitIcon size={19} />
          </MapButton>
          <MapButton onClick={toggleTilt} active={tilted} label={tilted ? MAP_WORDS.tipFlat : MAP_WORDS.tip3d}>
            <span className="text-[12.5px] font-extrabold">{tilted ? MAP_WORDS.to2d : MAP_WORDS.to3d}</span>
          </MapButton>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <div className="pointer-events-auto shrink-0">
            <FiltersButton active={activeCount(filters)} open={drawer} onClick={() => setDrawer(true)} onMap compact />
          </div>
          <div className="pointer-events-auto min-w-0 flex-1">
            <AppliedPills
              tags={tags}
              onMap
              onOpen={() => setDrawer(true)}
              onRemove={(id) => {
                const tag = tags.find((t) => t.id === id);
                if (tag) apply(tag.without);
              }}
              onClearAll={() => apply(clearedBoard(filters))}
            />
          </div>
          <Link
            href="/me/properties/new"
            className={`pointer-events-auto relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[13px] font-bold text-white shadow-lift transition-transform duration-(--duration-fast) hover:-translate-y-0.5 active:scale-95 ${TAP_BAND}`}
          >
            <AddHomeIcon size={16} />
            <span className="hidden sm:inline">{PROPERTY_BOARD.addProperty}</span>
          </Link>
        </div>
      </div>

      {/* The in-view list, as a draggable sheet over the map. */}
      <div
        ref={sheet}
        style={{
          transform: `translateY(${sheetY}px)`,
          // Follow the finger exactly while dragging; ease only when settling, with the pair the corners take as well.
          transition: dragging ? "none" : "transform var(--pm-ms) var(--pm-ease)",
        }}
        className="absolute inset-x-0 bottom-0 z-10 mx-auto flex h-[72svh] max-w-3xl flex-col rounded-t-panel border-t border-line bg-surface/95 shadow-float backdrop-blur-xl"
      >
        {/* The grip: `touch-none` stops the browser claiming the gesture as a page scroll, on the grip alone. */}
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
            // Clamped to the travel, so the sheet cannot be thrown off screen or dragged up past its own top.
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
          // The toggle's click is handled here, on the grip: the capture re-targets a mouse click to the grip. A click
          // from the keyboard has no press and `detail` 0, and toggles; the click a drag ends in does not.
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
            className="flex w-full items-center gap-2.5 px-5 py-3 text-start"
            aria-expanded={sheetY < snaps[2]}
            aria-label={MAP_WORDS.inView}
          >
            <span className="text-[14.5px] font-extrabold">{MAP_WORDS.inView}</span>
            <span className="rounded-full bg-tint/70 px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-accent">
              {rows.length}
            </span>
            {pins.length > 0 && <span className="text-xs text-ink-faint">{MAP_WORDS.ofAll(pins.length, truncated)}</span>}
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
              className={`ms-auto text-ink-faint transition-transform duration-(--duration-medium) ${sheetY < snaps[2] ? "" : "rotate-180"}`}
            >
              <path d="M6 15l6-6 6 6" />
            </svg>
          </button>
        </div>

        <ul className="flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
          {status === "ready" && rows.length === 0 && (
            <li className={`px-3 py-8 ${filtered ? "text-start" : "text-center"}`}>
              <p className="text-[13.5px] text-ink-faint">
                {filtered ? MAP_WORDS.noMatch : pins.length === 0 ? MAP_WORDS.nonePublished : MAP_WORDS.noneHere}
              </p>
              {filtered && (
                <button
                  type="button"
                  onClick={() => apply({ ...clearedBoard(filters), sort: filters.sort })}
                  className="btn btn-outline mt-4"
                >
                  <FilterOffIcon size={17} />
                  {MAP_WORDS.clearFilters}
                </button>
              )}
            </li>
          )}
          {status === "ready" &&
            rows.map((p, i) => (
              <li key={p.id} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
                <PinRow
                  pin={p}
                  onOpen={() => openRef.current(p)}
                  onHover={() => map.current?.easeTo({ center: [p.lng, p.lat], duration: 400 })}
                />
              </li>
            ))}
        </ul>
      </div>

      {status === "loading" && (
        <div className="pointer-events-none absolute inset-0 z-[6] grid place-items-center">
          <span className="grid size-14 place-items-center rounded-full bg-white/90 shadow-lift backdrop-blur-md">
            <span className="size-6 animate-spin rounded-full border-[3px] border-accent border-t-transparent" />
          </span>
        </div>
      )}
      {/* Only the card takes a tap, as the app's centred card does: the bar above and the sheet stay usable meanwhile. */}
      {status === "error" && (
        <div className="pointer-events-none absolute inset-0 z-[6] grid place-items-center px-6">
          <div className="rise-in pointer-events-auto flex flex-col items-center rounded-3xl bg-white/95 px-6 py-5 text-center shadow-float backdrop-blur-md">
            <p className="text-[14px] text-ink">{MAP_WORDS.failed}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="btn btn-outline mt-3">
              {MAP_WORDS.retry}
            </button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {drawer && (
          <PropertyFiltersSheet
            key="filters"
            initial={filters}
            onClose={() => setDrawer(false)}
            onApply={(next) => {
              setDrawer(false);
              apply(next);
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {tapped && (
          <MapListSheet
            key="tapped"
            pins={tapped.pins}
            cluster={tapped.cluster}
            onClose={() => setTapped(null)}
            onZoom={() => {
              const items = tapped.pins;
              setTapped(null);
              fitTo(items, 16);
            }}
            onOpen={(p) => {
              setTapped(null);
              openRef.current(p as Pin);
            }}
          />
        )}
      </AnimatePresence>

      <style jsx global>{`
        /* The sheet's motion, once: the sheet and Mapbox's bottom corners take their duration and easing from this
           pair, so the corner stays on the sheet's edge as it moves. */
        .pm-board { --pm-ms: 150ms; --pm-ease: cubic-bezier(0.4, 0, 0.2, 1); }

        /* Mapbox's corners, moved out from under the bar and the sheet — see the note on root. The bottom ones ride
           the sheet with its motion, and follow the finger with none while it is dragged. The corner names are
           BOARD_CORNERS', and the test holds them to it. */
        .pm-board .mapboxgl-ctrl-top-right { top: var(--pm-top, 0px); }
        /* Only the controls read the two offsets. Reset at the canvas container, they stop there and the cards below
           it are not re-styled with them. The container is also a stacking context of its own: the cards in it carry
           z-indexes (the one last opened 3, the one under a pointer 4, MapCardStyles) which rank them against each other
           only, so none rises over Mapbox's wordmark and credit (corner z-index 2) wherever the camera puts it. */
        .pm-board .mapboxgl-canvas-container { --pm-top: initial; --pm-lift: initial; isolation: isolate; }
        .pm-board .mapboxgl-ctrl-bottom-left,
        .pm-board .mapboxgl-ctrl-bottom-right {
          transform: translateY(calc(-1 * var(--pm-lift, 0px)));
          transition: transform var(--pm-ms) var(--pm-ease);
        }
        .pm-board[data-dragging] .mapboxgl-ctrl-bottom-left,
        .pm-board[data-dragging] .mapboxgl-ctrl-bottom-right { transition: none; }
        /* An opened attribution is as wide as its links: the cap keeps the zoom stack's width clear on the other side. */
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
      className={`pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full border shadow-lift backdrop-blur-md transition-[background-color,color,transform,translate,scale] duration-(--duration-fast) hover:-translate-y-0.5 active:scale-90 ${
        active ? "border-accent bg-accent text-white" : "border-line bg-white/90 text-accent"
      }`}
    >
      {children}
    </button>
  );
}
