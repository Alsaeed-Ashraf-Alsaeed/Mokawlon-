// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The map in «موقع المشروع»: the customer's pin on a Mapbox map, a picture to look at and press — the press opens the
 * real map (the app draws Mapbox's static picture and opens the maps link on a tap). Mapbox GL, through the site's one
 * loader (`loadMapboxGL`), and never on the first paint: the card is the page's last, so the map is asked only once it
 * scrolls into view and the browser is idle, and not at all for a visitor who asked to save data. Until then, and
 * wherever it is not drawn, a quiet map-coloured panel with the pin holds its place, so the page never jumps.
 * Not interactive: one pin to see, no panning to get lost in, and nothing to trap a scroll.
 */
import { useEffect, useRef, useState } from "react";
import type { Map as GLMap } from "mapbox-gl";
import { MAP_STYLE, loadMapboxGL } from "@/lib/mapbox/gl";
import { mapsConfigured } from "@/lib/maps";

/** Save-Data, as the browser reports it: a visitor paying per megabyte gets the panel and the link, not 230 kB of map. */
function savesData(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return c?.saveData === true;
}

export function SiteMap({ lat, lng, mapsUrl }: { lat: number; lng: number; mapsUrl: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = frame.current;
    if (!el || !mapsConfigured() || savesData()) return;
    let map: GLMap | null = null;
    let cancelled = false;
    let idle = 0;
    const build = () => {
      void loadMapboxGL().then((gl) => {
        if (cancelled || !canvas.current) return;
        map = new gl.Map({
          container: canvas.current,
          style: MAP_STYLE,
          center: [lng, lat],
          zoom: 15,
          pitch: 0,
          interactive: false,
          attributionControl: false,
          language: "ar",
        });
        map.addControl(new gl.AttributionControl({ compact: true }), "bottom-left");
        new gl.Marker({ color: "#306543" }).setLngLat([lng, lat]).addTo(map);
        map.once("load", () => {
          if (!cancelled) setReady(true);
        });
      });
    };
    const seen = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
        if (w.requestIdleCallback) idle = w.requestIdleCallback(build);
        else idle = window.setTimeout(build, 200);
      },
      { rootMargin: "200px 0px" },
    );
    seen.observe(el);
    return () => {
      cancelled = true;
      seen.disconnect();
      const w = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle);
      window.clearTimeout(idle);
      map?.remove();
    };
  }, [lat, lng]);

  const panel = (
    <div ref={frame} className="relative h-44 overflow-hidden rounded-2xl bg-[#E8EFE9] sm:h-56">
      {/* The placeholder: a faint street grid and the pin, so the card has its shape before the map, and without one. */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 transition-opacity duration-[var(--duration-slow)] ${ready ? "opacity-0" : "opacity-100"}`}
        style={{
          backgroundImage:
            "linear-gradient(rgba(48,101,67,.09) 1px, transparent 1px), linear-gradient(90deg, rgba(48,101,67,.09) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      >
        <svg viewBox="0 0 24 24" className="absolute left-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-full fill-accent drop-shadow-md">
          <path d="M12 22s7-6.4 7-12a7 7 0 0 0-14 0c0 5.6 7 12 7 12Z" />
          <circle cx="12" cy="10" r="2.6" fill="white" />
        </svg>
      </div>
      <div
        ref={canvas}
        className={`absolute inset-0 transition-opacity duration-[var(--duration-slow)] ${ready ? "opacity-100" : "opacity-0"}`}
      />
    </div>
  );

  if (!mapsUrl) return panel;
  return (
    <a
      href={mapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="افتح في الخرائط"
      className="lift block overflow-hidden rounded-2xl"
    >
      {panel}
    </a>
  );
}
