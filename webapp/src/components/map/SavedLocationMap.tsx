// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A saved location, shown (the app's `SavedLocationMap`, saved_location_map.dart; pathwalk F28, 23 Nov 2026: «no map on
 * the page»; the owner: «the whole map thing has to work perfectly»): a picture of the pin, and a press that opens the
 * map itself, read-only, in Arabic.
 *
 * ## Why a picture first
 *
 * A live map on a page that is mostly text is a script of 230 kB, a style download and a gesture fight with the scroll,
 * on the phones this ships to. So nothing of Mapbox GL is fetched until the reader asks: the page paints a Mapbox Static
 * Images picture of the pin (one lazy image, satellite, so it has no Latin place names to be wrong in an Arabic page:
 * `staticMapUrl`), and «عرض الخريطة» opens it in a sheet, where the map is built on the client and nowhere else. The
 * picture is also the maps link, so a visitor without scripts, or on a device that cannot draw the map (no WebGL), or who
 * opens it in a new tab, goes to the maps app, as the app's phone that cannot draw the map does.
 *
 * Draws nothing without a token or for a point outside the Kingdom.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import type { Map as GLMap } from "mapbox-gl";
import { MAP_STYLE, loadMapboxGL } from "@/lib/mapbox/gl";
import { BOARD_CORNERS } from "@/components/map/mapLayout";
import { MAP_LANGUAGE, STATIC_MAP_BOX, insideKingdom, mapsConfigured, staticMapSize, staticMapUrl } from "@/lib/maps";
import { SAVED_LOCATION as WORDS, mapOpensAt, opensTheMap, savedLocationTitle } from "@/lib/models/savedLocation";
import { Sheet } from "@/components/ui/Sheet";

let drawable: boolean | null = null;
/**
 * Whether this browser can draw a Mapbox GL map at all: a WebGL context, for real. Asked once, ONLY on a press (a page of
 * pinned adverts must not create a GPU context after hydration for the sake of a chip), and the probe's context is let go.
 */
function canDrawMaps(): boolean {
  if (drawable === null) {
    try {
      const probe = document.createElement("canvas");
      const gl = probe.getContext("webgl2") || probe.getContext("webgl");
      drawable = Boolean(gl);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      drawable = false;
    }
  }
  return drawable;
}
const noSubscription = () => () => {};
/**
 * Whether the chip is drawn: the browser has WebGL at all, with no context made. Optimistic until a press finds out, as the
 * app's is (`MapsConfig._gpuOk = true` until `detectGraphics`): the chip is part of the first paint, and goes if a press
 * finds the device cannot draw.
 */
const mayDrawMaps = (): boolean => typeof WebGLRenderingContext !== "undefined";
const useMayDrawMaps = (): boolean => useSyncExternalStore(noSubscription, mayDrawMaps, () => true);

export function SavedLocationMap({
  lat,
  lng,
  mapsUrl = "",
  subject = WORDS.subject,
  title,
  zoom = 16,
  alt,
  className = "",
}: {
  lat: number | null | undefined;
  lng: number | null | undefined;
  /** The link the maps app opens (the pasted one, else one built from the pin; already checked); "" for none. */
  mapsUrl?: string;
  /** What the pin marks: «العقار» or «المشروع». */
  subject?: string;
  /** Words laid on the picture and heading the map it opens, where «موقع <subject>» is not what the pin says. None: no
   *  label on the picture (the card around it has a heading) and «موقع <subject>» on the map. */
  title?: string | null;
  /** How close the picture is: 16, a street, for something that stands somewhere; 13, a district, for a wanted advert. */
  zoom?: number;
  alt?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // The device cannot draw the map (a press found no WebGL, or the map failed to draw): the picture is the maps link, with
  // no chip, as the app's phone that cannot render maps (`canRenderMaps` false) opens the maps app.
  const [cannotDraw, setCannotDraw] = useState(false);
  const live = useMayDrawMaps() && !cannotDraw;
  if (!mapsConfigured() || !insideKingdom(lat, lng)) return null;
  const la = lat as number;
  const lo = lng as number;
  const heading = savedLocationTitle(subject, title);

  function press(e: MouseEvent<HTMLElement>) {
    // The one place WebGL is probed. A new tab, a window, a download: the browser's own, to the link. A press where the map
    // cannot be drawn is the link's too, and takes the chip off.
    const can = canDrawMaps();
    if (!can) setCannotDraw(true);
    if (!opensTheMap(e, can)) return;
    e.preventDefault();
    setOpen(true);
  }

  const face = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={staticMapUrl({ lat: la, lng: lo, zoom, ...staticMapSize(STATIC_MAP_BOX) })}
        alt={alt ?? `${heading} على الخريطة`}
        width={STATIC_MAP_BOX.width}
        height={STATIC_MAP_BOX.height}
        loading="lazy"
        decoding="async"
        className="aspect-[400/170] w-full bg-tint object-cover"
      />
      {title && (
        <span
          data-saved-location-title
          className="pointer-events-none absolute start-3 top-3 rounded-full bg-surface/95 px-3 py-1 text-xs font-bold text-ink shadow-soft"
        >
          {title}
        </span>
      )}
      {/* At the TOP, the title's row (the app's `PositionedDirectional(top: 8.h, end: 8.w)`): the picture carries Mapbox's own wordmark
          at its bottom-left and its attribution at its bottom-right, INSIDE the image, and nothing of ours is laid over its foot. */}
      {live && (
        <span className="pointer-events-none absolute end-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-3 py-1 text-xs font-bold text-accent shadow-soft">
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 9V3h6M21 15v6h-6M21 9V3h-6M3 15v6h6" />
          </svg>
          {WORDS.open}
        </span>
      )}
    </>
  );
  // 12px, the app's `ClipRRect(borderRadius: BorderRadius.circular(12.r))`, and not the panel's 24: Mapbox's wordmark (bottom-left) and
  // attribution (bottom-right) are drawn INSIDE the picture, a few pixels from its corners, and a larger rounded edge clips them.
  const frame = `lift relative block overflow-hidden rounded-xl border border-card-edge shadow-soft ${className}`;

  return (
    <>
      {mapsUrl ? (
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-saved-location
          onClick={press}
          className={frame}
        >
          {face}
        </a>
      ) : (
        <button type="button" data-saved-location onClick={press} disabled={!live} className={`${frame} w-full text-start`}>
          {face}
        </button>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={heading}
        size="lg"
        footer={
          mapsUrl ? (
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline w-full py-3 text-sm sm:w-auto">
              {WORDS.external}
            </a>
          ) : undefined
        }
      >
        <ReadOnlyPinMap
          lat={la}
          lng={lo}
          zoom={mapOpensAt(zoom)}
          onFailed={() => {
            // Nothing in the app says «failed» for a map: it is drawn or the device is one that cannot. So a map that will not
            // come ends here for the page: the sheet closes, the chip goes and the picture is the maps link, as on a phone that
            // cannot render maps. That holds for a download that failed as much as for a constructor that threw (no WebGL after
            // all): the site builds with Turbopack, whose chunk loader never fetches a failed chunk again (the retry is handed
            // the same rejected promise and no new script is made), so a «try again on the next press» would only open and shut
            // the sheet for ever with the maps link out of reach.
            drawable = false;
            setCannotDraw(true);
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}

/**
 * The map the sheet holds: Mapbox GL on the pin, in Arabic, that pans and zooms and places nothing (pin_map.dart's
 * `readOnly`: no rotation, no tilt, no hint to place a pin). Built here, on the client, when the sheet has opened and not
 * before; the module's one way to Mapbox GL is `loadMapboxGL`, a dynamic import.
 */
function ReadOnlyPinMap({
  lat,
  lng,
  zoom,
  onFailed,
}: {
  lat: number;
  lng: number;
  zoom: number;
  /** The map would not come: it could not be fetched, or would not construct. */
  onFailed: () => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // The latest `onFailed`, so the effect (which builds the map once per pin) never restarts for a new closure.
  const failed = useRef(onFailed);
  useEffect(() => {
    failed.current = onFailed;
  });

  useEffect(() => {
    let map: GLMap | null = null;
    let cancelled = false;
    let watch: ResizeObserver | null = null;
    void loadMapboxGL()
      .then((gl) => {
        if (cancelled || !frame.current) return;
        try {
          map = new gl.Map({
            container: frame.current,
            style: MAP_STYLE,
            center: [lng, lat],
            zoom,
            // Flat and north-up, as the app's: this map is for looking at one point.
            pitch: 0,
            maxPitch: 0,
            dragRotate: false,
            language: MAP_LANGUAGE,
            attributionControl: false,
            logoPosition: BOARD_CORNERS.logo,
          });
        } catch {
          failed.current();
          return;
        }
        map.touchZoomRotate.disableRotation();
        map.addControl(new gl.NavigationControl({ showCompass: false }), BOARD_CORNERS.zoom);
        map.addControl(new gl.AttributionControl({ compact: true }), BOARD_CORNERS.credit);
        new gl.Marker({ color: "#306543" }).setLngLat([lng, lat]).addTo(map);
        map.once("load", () => {
          if (!cancelled) setReady(true);
        });
        // The sheet slides in while the map is made: its box is not its final one until it has stopped.
        if (typeof ResizeObserver !== "undefined") {
          const built = map;
          watch = new ResizeObserver(() => built.resize());
          watch.observe(frame.current);
        }
      })
      .catch(() => {
        if (!cancelled) failed.current();
      });
    return () => {
      cancelled = true;
      watch?.disconnect();
      map?.remove();
    };
  }, [lat, lng, zoom]);

  return (
    // No words while it loads: the app's native map draws its own background and says nothing (pin_map.dart), so the box is
    // the map's own colour until the tiles are in.
    <div className="relative h-[min(60dvh,32rem)] overflow-hidden rounded-2xl bg-[#E8EFE9]" aria-busy={!ready}>
      {/* The box that fills the holder, and inside it the element Mapbox is built into: `h-full w-full` and nothing else, never rewritten. Mapbox puts
          its map class on its element, whose stylesheet is imported unlayered (lib/mapbox/gl.ts) and says `position: relative`, which beats any layered
          utility (`.absolute`): sized by `absolute inset-0` the element went to height 0 and the sheet showed an empty pale box. The size is on this wrapper. */}
      <div className="absolute inset-0">
        <div ref={frame} className="h-full w-full" />
      </div>
      {!ready && <div aria-hidden="true" className="absolute inset-0 bg-[#E8EFE9]" />}
    </div>
  );
}
