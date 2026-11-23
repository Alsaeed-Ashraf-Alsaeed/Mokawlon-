// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Loads Mapbox GL on demand.
 *
 * `mapbox-gl` is ~230 kB of JavaScript plus a worker before the first tile
 * arrives. It belongs on exactly two screens — the map board and the
 * composer's location step — and on no listing, detail or landing page. A
 * dynamic import keeps it out of every other bundle, and this module is the
 * one place that does the import, sets the token and pulls the stylesheet, so
 * a third map cannot forget one of the three.
 */
import { MAPBOX_TOKEN } from "@/lib/maps";

/** The `mapboxgl` namespace object — the default export, which is what
 *  carries `accessToken`, `Map`, `Marker` and `Popup`. */
export type MapboxGL = typeof import("mapbox-gl").default;

let loading: Promise<MapboxGL> | null = null;

export function loadMapboxGL(): Promise<MapboxGL> {
  if (!loading) {
    loading = Promise.all([
      import("mapbox-gl"),
      // The stylesheet is imported for its side effect; without it the
      // controls and popups render as unstyled text at the corner of the map.
      import("mapbox-gl/dist/mapbox-gl.css"),
    ]).then(([mod]) => {
      const gl = mod.default;
      gl.accessToken = MAPBOX_TOKEN;
      // Without this plugin every Arabic label on the tiles is drawn as
      // disconnected, left-to-right glyphs. `lazy` defers the fetch until the
      // first RTL label is actually needed, which on a map of the Kingdom is
      // the first frame — but a Latin-only style would never pay for it.
      if (gl.getRTLTextPluginStatus() === "unavailable") {
        gl.setRTLTextPlugin(
          "https://api.mapbox.com/mapbox-gl-js/plugins/mapbox-gl-rtl-text/v0.3.0/mapbox-gl-rtl-text.js",
          null,
          true,
        );
      }
      return gl;
    }).catch((error: unknown) => {
      // A download that failed once is not kept: the next caller asks again, instead of being handed the same rejection for
      // ever. Whether that asks the NETWORK again is the bundler's: Turbopack's chunk loader hands a failed chunk's retry the
      // same rejected promise and makes no new request, so a caller that must not be left hanging (SavedLocationMap) treats one
      // failure as final for the page and does not rely on this.
      loading = null;
      throw error;
    });
  }
  return loading;
}

/**
 * The style every map on the site uses, so two maps never disagree.
 *
 * Mapbox Standard rather than Streets: it ships 3D buildings, landmarks and a
 * lighting model in the style itself, so a pitched camera shows a real city
 * rather than flat polygons — no `fill-extrusion` layer of our own to
 * maintain, and the buildings stay correct as Mapbox updates the data.
 * Custom layers on top of it go in a slot (see `SLOT`), which is how v3
 * styles let an app insert its own work without fighting the basemap's order.
 */
export const MAP_STYLE = "mapbox://styles/mapbox/standard";

/** Where our own layers sit in the Standard style: above everything the
 *  basemap draws, so a cluster is never hidden behind a building. */
export const SLOT = "top";

/** The pitch a map opens at. Enough to read the buildings as buildings;
 *  beyond ~60° the horizon eats the screen and panning gets disorienting. */
export const PITCH_3D = 55;

/** Riyadh, where a map opens before it has a pin. */
export const DEFAULT_CENTER: [number, number] = [46.6753, 24.7136];
