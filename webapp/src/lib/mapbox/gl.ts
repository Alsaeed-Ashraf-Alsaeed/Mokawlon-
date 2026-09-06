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
    });
  }
  return loading;
}

/** The style every map on the site uses, so two maps never disagree. */
export const MAP_STYLE = "mapbox://styles/mapbox/streets-v12";

/** Riyadh, where a map opens before it has a pin. */
export const DEFAULT_CENTER: [number, number] = [46.6753, 24.7136];
