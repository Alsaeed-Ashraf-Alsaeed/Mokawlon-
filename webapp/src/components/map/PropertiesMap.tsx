"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as GLMap, MapMouseEvent } from "mapbox-gl";
import type { Feature, Point } from "geojson";
import { DEFAULT_CENTER, MAP_STYLE, loadMapboxGL } from "@/lib/mapbox/gl";
import type { PropertyPin } from "@/lib/data/propertyPins";

/**
 * The map board: every live listing as a pin, clustered.
 *
 * ## The two popups
 *
 * A cluster is not a dead end here. Tapping one opens a card listing the
 * listings it holds — thumbnail and title, nothing more — so a district with
 * twelve villas can be read without zooming twelve times. Mapbox's
 * `getClusterLeaves` returns exactly those features; the card is capped at
 * eight with a "and N more" line, and its "تكبير" zooms to the cluster's
 * expansion level. A lone pin opens the same card for one listing.
 *
 * ## Cost
 *
 * One fetch of `/api/properties/pins` (cached 300s server-side and at the
 * edge), then everything is client-side: Mapbox clusters in its worker from
 * the GeoJSON it was given, and no interaction reads Firestore. The library is
 * loaded on demand by this component and by nothing on the listing pages.
 */

const SOURCE = "properties";

function card(pins: PropertyPin[], total: number): string {
  const rows = pins
    .map(
      (p) => `
      <a class="pm-row" href="/properties/${encodeURIComponent(p.id)}">
        ${p.thumb ? `<img class="pm-thumb" src="${p.thumb}" alt="" loading="lazy" />` : `<span class="pm-thumb pm-thumb--empty"></span>`}
        <span class="pm-text">
          <span class="pm-title">${escapeHtml(p.title)}</span>
          <span class="pm-meta">${escapeHtml(p.offer)} · ${escapeHtml(p.type)}${p.price ? ` · <b>${escapeHtml(p.price)}</b> ${escapeHtml(p.priceUnit)}` : ""}</span>
        </span>
      </a>`,
    )
    .join("");
  const more = total > pins.length ? `<p class="pm-more">و ${total - pins.length} إعلاناً آخر في هذه المنطقة</p>` : "";
  return `<div class="pm-card" dir="rtl">${rows}${more}</div>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export function PropertiesMap({ offerGroup }: { offerGroup?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<GLMap | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!container.current || map.current) return;
    let cancelled = false;

    Promise.all([
      loadMapboxGL(),
      fetch("/api/properties/pins").then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
    ])
      .then(([gl, geojson]) => {
        if (cancelled || !container.current) return;
        const features = (geojson.features as { properties: PropertyPin }[]).filter(
          (f) => !offerGroup || f.properties.offerGroup === offerGroup,
        );
        setCount(features.length);

        const m = new gl.Map({
          container: container.current,
          style: MAP_STYLE,
          center: DEFAULT_CENTER,
          zoom: 5,
          language: "ar",
          attributionControl: false,
        });
        m.addControl(new gl.NavigationControl({ showCompass: false }), "top-left");
        m.addControl(new gl.AttributionControl({ compact: true }), "bottom-left");
        m.addControl(new gl.FullscreenControl(), "top-left");
        map.current = m;

        m.on("load", () => {
          m.addSource(SOURCE, {
            type: "geojson",
            data: { ...geojson, features },
            cluster: true,
            clusterMaxZoom: 15,
            clusterRadius: 56,
          });
          m.addLayer({
            id: "clusters",
            type: "circle",
            source: SOURCE,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": "#306543",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 3,
              "circle-radius": ["step", ["get", "point_count"], 20, 10, 26, 50, 34],
            },
          });
          m.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: SOURCE,
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-size": 14,
              "text-font": ["DIN Pro Bold", "Arial Unicode MS Bold"],
            },
            paint: { "text-color": "#ffffff" },
          });
          m.addLayer({
            id: "pins",
            type: "circle",
            source: SOURCE,
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": "#306543",
              "circle-radius": 9,
              "circle-stroke-width": 3,
              "circle-stroke-color": "#ffffff",
            },
          });

          if (features.length > 0) {
            const b = new gl.LngLatBounds();
            for (const f of features) b.extend([f.properties.lng, f.properties.lat]);
            m.fitBounds(b, { padding: 64, maxZoom: 13, duration: 0 });
          }

          const src = m.getSource(SOURCE) as GeoJSONSource;

          m.on("click", "clusters", (e: MapMouseEvent) => {
            const f = m.queryRenderedFeatures(e.point, { layers: ["clusters"] })[0] as
              | Feature<Point>
              | undefined;
            if (!f) return;
            const clusterId = f.properties?.cluster_id as number;
            const total = f.properties?.point_count as number;
            const coords = f.geometry.coordinates as [number, number];
            src.getClusterLeaves(clusterId, 8, 0, (err, leaves) => {
              if (err || !leaves) return;
              const pins = leaves.map((l) => l.properties as PropertyPin);
              const popup = new gl.Popup({ maxWidth: "320px", offset: 18, className: "pm-popup" })
                .setLngLat(coords)
                .setHTML(
                  card(pins, total) +
                    `<button type="button" class="pm-zoom">تكبير على هذه المنطقة</button>`,
                )
                .addTo(m);
              popup.getElement()?.querySelector(".pm-zoom")?.addEventListener("click", () => {
                src.getClusterExpansionZoom(clusterId, (err2, zoom) => {
                  if (err2 || zoom == null) return;
                  popup.remove();
                  m.easeTo({ center: coords, zoom });
                });
              });
            });
          });

          m.on("click", "pins", (e: MapMouseEvent) => {
            const f = m.queryRenderedFeatures(e.point, { layers: ["pins"] })[0] as
              | Feature<Point>
              | undefined;
            if (!f) return;
            const coords = f.geometry.coordinates as [number, number];
            new gl.Popup({ maxWidth: "320px", offset: 14, className: "pm-popup" })
              .setLngLat(coords)
              .setHTML(card([f.properties as PropertyPin], 1))
              .addTo(m);
          });

          for (const layer of ["clusters", "pins"]) {
            m.on("mouseenter", layer, () => (m.getCanvas().style.cursor = "pointer"));
            m.on("mouseleave", layer, () => (m.getCanvas().style.cursor = ""));
          }
          setStatus(features.length ? "ready" : "empty");
        });
      })
      .catch(() => !cancelled && setStatus("error"));

    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [offerGroup]);

  return (
    <div className="relative h-[calc(100dvh-var(--header-h)-9rem)] min-h-[28rem] overflow-hidden rounded-panel border border-line bg-ground">
      <div ref={container} className="h-full w-full" />
      {status === "loading" && (
        <div className="absolute inset-0 grid place-items-center text-sm text-ink-faint">جارٍ تحميل الخريطة…</div>
      )}
      {status === "empty" && (
        <div className="pointer-events-none absolute inset-x-0 top-4 mx-auto w-max rounded-full bg-surface/95 px-4 py-2 text-sm text-ink-muted shadow-soft backdrop-blur-sm">
          لا توجد إعلانات منشورة على الخريطة بعد
        </div>
      )}
      {status === "error" && (
        <div className="absolute inset-0 grid place-items-center text-sm text-ink-muted">تعذر تحميل الخريطة — تحقق من الاتصال</div>
      )}
      {status === "ready" && (
        <div className="pointer-events-none absolute end-3 top-3 rounded-full bg-surface/95 px-3.5 py-1.5 text-xs font-bold text-accent shadow-soft backdrop-blur-sm">
          {count} إعلان على الخريطة
        </div>
      )}
      <style jsx global>{`
        .pm-popup .mapboxgl-popup-content { padding: 10px; border-radius: 16px; box-shadow: 0 12px 32px rgba(16,40,27,.16); }
        .pm-card { display: flex; flex-direction: column; gap: 6px; max-height: 320px; overflow-y: auto; }
        .pm-row { display: flex; gap: 10px; align-items: center; padding: 6px; border-radius: 12px; color: inherit; text-decoration: none; }
        .pm-row:hover { background: #eaf3ec; }
        .pm-thumb { width: 56px; height: 44px; border-radius: 10px; object-fit: cover; background: #bbdec0; flex: none; }
        .pm-thumb--empty { display: block; }
        .pm-text { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .pm-title { font-weight: 700; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .pm-meta { font-size: 11px; color: rgba(0,0,0,.54); }
        .pm-meta b { color: #306543; }
        .pm-more { margin: 4px 6px 0; font-size: 11px; color: rgba(0,0,0,.45); }
        .pm-zoom { margin-top: 8px; width: 100%; border: 1px solid #e0e0e0; background: #fff; border-radius: 999px; padding: 8px; font-size: 12px; font-weight: 700; color: #306543; cursor: pointer; }
        .pm-zoom:hover { background: #eaf3ec; }
        .mapboxgl-popup-close-button { font-size: 18px; padding: 2px 8px; }
      `}</style>
    </div>
  );
}
