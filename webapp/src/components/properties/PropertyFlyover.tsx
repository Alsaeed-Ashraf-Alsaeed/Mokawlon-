// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as GLMap } from "mapbox-gl";
import { MAP_STYLE, loadMapboxGL } from "@/lib/mapbox/gl";
import { mapsConfigured } from "@/lib/maps";
import { keepOutOfTabOrder } from "@/lib/mapbox/tabOrder";
import { FILM_CORNERS } from "@/components/map/mapLayout";

/**
 * The hero's film: the Kingdom, then a city, then a district, then *inside* a
 * property.
 *
 * The landing page said «اعرض عقارك، واعثر على عقارك القادم» over a search
 * field and nothing else. It read as a form, and a property portal's first
 * screen has to read as a place — the visitor should see what the platform
 * does before they read a word of it. So the page opens with the journey the
 * product actually is: a map of the country closes on a district, a pin lands,
 * and the pin opens into a floor plan whose walls rise around you.
 *
 * ## It is two animations, and only one of them is expensive
 *
 * The camera legs are Mapbox GL — a real tilted 3D city, the same Standard
 * style the board and the composer draw, so the film is the product rather than
 * a stock video of somebody else's. The interior is CSS 3D: a floor plan on a
 * `preserve-3d` plane with real walls standing up out of it. No model, no
 * canvas, no library — about 4 kB of transforms.
 *
 * ## What it costs the phone this ships to
 *
 * `mapbox-gl` is ~230 kB and this is the first screen on a Saudi mobile
 * network, so it is not on the critical path and never blocks paint:
 *
 *  * the poster — grid, horizon, glow — is plain CSS and is what renders on the
 *    server, so the panel is never an empty box;
 *  * the GL import is deferred to `requestIdleCallback` **and** gated on the
 *    panel being in view, so a visitor who scrolls straight past never pays for
 *    it;
 *  * `prefers-reduced-motion`, Save-Data and a device reporting fewer than 4
 *    cores or 4 GB skip the map entirely and get the composed still. The film
 *    is decoration; the search field above it is the page.
 *
 * With no Mapbox token the interior half still plays over the poster, which is
 * the same bargain every other map on the site strikes.
 */

/** Where the camera goes, in order. Riyadh, because it is where the listings
 *  are and because its skyline is legible at a tilt. */
const LEGS = [
  { center: [45.0, 24.0] as [number, number], zoom: 3.9, pitch: 0, bearing: 0, ms: 0 },
  { center: [46.6753, 24.7136] as [number, number], zoom: 10.4, pitch: 40, bearing: -18, ms: 3400 },
  { center: [46.6413, 24.7580] as [number, number], zoom: 15.9, pitch: 66, bearing: 24, ms: 3200 },
  { center: [46.6402, 24.7592] as [number, number], zoom: 17.4, pitch: 72, bearing: 48, ms: 2600 },
] as const;

type Stage = "map" | "pin" | "inside";

/** Total film, and where each act starts. Kept as one table so the CSS delays
 *  below and the JS stage changes cannot drift apart. */
const T = {
  pin: 6800,
  inside: 9800,
  restart: 20500,
};

export function PropertyFlyover() {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const map = useRef<GLMap | null>(null);
  const [stage, setStage] = useState<Stage>("map");
  const [mapReady, setMapReady] = useState(false);
  /** The film only runs once it has been seen, and never for someone who has
   *  asked the platform for less motion. */
  const [playing, setPlaying] = useState(false);
  /** Bumped on every restart; it re-keys the interior so its CSS animations
   *  replay rather than sitting at their end state. */
  const [take, setTake] = useState(0);

  // ---- should this play at all -------------------------------------------
  useEffect(() => {
    const motionOk = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // `saveData` and the two capability hints are non-standard but widely
    // shipped on exactly the hardware this has to be polite to.
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean };
      deviceMemory?: number;
    };
    const cheap =
      nav.connection?.saveData === true ||
      (nav.deviceMemory !== undefined && nav.deviceMemory < 4) ||
      (navigator.hardwareConcurrency ?? 8) < 4;
    if (!motionOk || cheap || !frame.current) return;

    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setPlaying(true);
      },
      { rootMargin: "120px" },
    );
    io.observe(frame.current);
    return () => io.disconnect();
  }, []);

  // ---- the map, built when the browser has nothing better to do -----------
  useEffect(() => {
    if (!playing || !mapsConfigured() || map.current) return;
    let cancelled = false;
    let untab: (() => void) | undefined;
    /** The map this effect built, from the moment it exists: `map.current` is set only on «load», so a visitor who leaves the page before that would
     *  leave a live GL map behind, still fetching its style and tiles on mobile data. The cleanup removes this one, loaded or not. */
    let built: GLMap | undefined;

    const build = () => {
      if (cancelled || !canvas.current || map.current) return;
      loadMapboxGL().then((gl) => {
        if (cancelled || !canvas.current || map.current) return;
        const m = new gl.Map({
          container: canvas.current,
          style: MAP_STYLE,
          center: LEGS[0].center,
          zoom: LEGS[0].zoom,
          pitch: LEGS[0].pitch,
          bearing: LEGS[0].bearing,
          language: "ar",
          // Nobody drives this map. Taking the wheel and the scroll away is
          // what keeps it a film rather than a control the visitor can get
          // lost inside on the first screen of the site.
          interactive: false,
          attributionControl: false,
          // Mapbox's wordmark and credit at the top left, the one corner nothing of ours is in (FILM_CORNERS): at the bottom left they
          // were drawn across the listing card.
          logoPosition: FILM_CORNERS.logo,
        });
        built = m;
        m.addControl(new gl.AttributionControl({ compact: true }), FILM_CORNERS.credit);
        // The frame is aria-hidden, and Mapbox's wordmark (a link) and credit (a button, then links) are reachable by Tab inside it: out of the tab order,
        // and still drawn, uncovered and pressable (tabOrder.ts says why it is not `inert`). Mapbox rewrites the credit's links later; the observer follows.
        untab = keepOutOfTabOrder(canvas.current);
        m.on("load", () => {
          if (cancelled) return;
          map.current = m;
          // The map is built from an idle callback, which lands while the hero
          // above it is still settling — so GL measures a panel that is not yet
          // its final height and leaves a canvas short of the bottom edge, with
          // the poster showing through as a black band. GL's own `trackResize`
          // misses it: the growth happens between construction and the observer
          // being wired up. Measure once here, then keep measuring, so the map
          // fills the panel whatever the layout does afterwards.
          m.resize();
          setMapReady(true);
        });
      });
    };

    // Safari only shipped `requestIdleCallback` in 17, and the phones this has
    // to be cheap for are exactly the ones that predate it — so the fallback
    // is not decoration.
    const idle = typeof window.requestIdleCallback === "function";
    const handle = idle
      ? window.requestIdleCallback(build, { timeout: 1800 })
      : window.setTimeout(build, 600);
    // The panel is `aspect-[2/1]`, so its height moves with the viewport as
    // well as with the page settling — one observer covers both.
    const ro = new ResizeObserver(() => map.current?.resize());
    if (canvas.current) ro.observe(canvas.current);

    return () => {
      cancelled = true;
      untab?.();
      ro.disconnect();
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      built?.remove();
      built = undefined;
      map.current = null;
    };
  }, [playing]);

  // ---- the film ----------------------------------------------------------
  useEffect(() => {
    if (!playing) return;
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

    const run = () => {
      const m = map.current;
      if (m) {
        m.jumpTo({
          center: [...LEGS[0].center],
          zoom: LEGS[0].zoom,
          pitch: LEGS[0].pitch,
          bearing: LEGS[0].bearing,
        });
        let when = 500;
        for (const leg of LEGS.slice(1)) {
          const { center, zoom, pitch, bearing, ms } = leg;
          at(when, () =>
            map.current?.flyTo({
              center: [...center],
              zoom,
              pitch,
              bearing,
              duration: ms,
              curve: 1.35,
              essential: true,
            }),
          );
          when += ms;
        }
      }
      at(T.pin, () => setStage("pin"));
      at(T.inside, () => setStage("inside"));
      at(T.restart, () => {
        setStage("map");
        setTake((n) => n + 1);
        run();
      });
    };

    run();
    return () => timers.forEach(window.clearTimeout);
    // `mapReady` is in the deps on purpose: the film starts as soon as the
    // panel is seen, and re-arms from the top once the map has a frame to fly.
  }, [playing, mapReady]);

  const inside = stage === "inside";

  return (
    <div
      ref={frame}
      className="pf relative isolate aspect-[2/1] w-full overflow-hidden rounded-panel border border-card-edge bg-[#0d1b14] shadow-float"
      // Decorative. Everything it says is said in words by the hero above it,
      // and narrating a twenty-second camera move to a screen reader is worse
      // than silence.
      aria-hidden="true"
    >
      {/* The poster. Server-rendered, always present, and what the whole panel
          is when the map is skipped — never an empty box waiting on 230 kB. */}
      <div className="pf-poster absolute inset-0" />

      {/* The map, fading in over the poster once it has actually drawn a
          frame. Without the gate it flashes the style's grey background. */}
      <div
        className={`absolute inset-0 transition-opacity duration-[1200ms] ${
          mapReady ? "opacity-100" : "opacity-0"
        }`}
      >
        {/* The element Mapbox is built into carries `h-full w-full` and nothing else, and its class never changes: Mapbox adds its map class to it (an
            unlayered `position: relative` that beats any layered utility such as `.absolute`), and a class React rewrites would wipe what Mapbox added.
            The size, the position and the fade are on the box around it. */}
        <div ref={canvas} className="h-full w-full" />
      </div>

      {/* A vignette, so type over the corner stays readable whatever the
          camera is looking at. */}
      <div className="pf-vignette pointer-events-none absolute inset-0" />

      {/* ---- the pin ---------------------------------------------------- */}
      <div
        key={`pin-${take}`}
        className={`pointer-events-none absolute inset-0 grid place-items-center transition-opacity duration-700 ${
          stage === "pin" ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="pf-pin relative -mt-[6%]">
          <span className="pf-ping absolute left-1/2 top-full h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/50" />
          <svg width="46" height="46" viewBox="0 0 24 24" className="relative drop-shadow-[0_10px_18px_rgba(0,0,0,.45)]">
            <path
              d="M12 22s7.5-6.1 7.5-12A7.5 7.5 0 1 0 4.5 10c0 5.9 7.5 12 7.5 12z"
              fill="#306543"
              stroke="#fff"
              strokeWidth="1.4"
            />
            <circle cx="12" cy="10" r="2.7" fill="#fff" />
          </svg>
        </div>
      </div>

      {/* ---- inside ------------------------------------------------------ */}
      <div
        key={`inside-${take}`}
        className={`pointer-events-none absolute inset-0 transition-opacity duration-[900ms] ${
          inside ? "opacity-100" : "opacity-0"
        }`}
      >
        {/* The map is still there underneath, dimmed rather than removed: the
            floor plan reads as a building standing on the district it was just
            found in, which is the whole point of the cut. */}
        <div className="absolute inset-0 bg-[#0b1710]/72 backdrop-blur-[2px]" />

        <div className="pf-scene absolute inset-0 grid place-items-center">
          <div className={`pf-world ${inside ? "pf-run" : ""}`}>
            {/* The slab the rooms sit on. */}
            <div className="pf-slab" />

            {/* Rooms, in plan. Each fades up from the slab in turn, so the
                floor assembles rather than appearing. */}
            <Room className="pf-r1" label="مجلس" />
            <Room className="pf-r2" label="غرفة نوم" />
            <Room className="pf-r3" label="مطبخ" />
            <Room className="pf-r4" label="صالة" />

            {/* Walls. Two outer, two internal, all standing up out of the
                plane — `rotateZ(90deg) rotateX(90deg)` puts a div's width along
                the plan's Y axis and lifts its height into Z. The near two
                walls are deliberately absent: a cutaway is the only way a
                camera above a floor plan can see the floor. */}
            <div className="pf-wall pf-w-back" />
            <div className="pf-wall pf-w-left" />
            <div className="pf-wall pf-w-mid" />
            <div className="pf-wall pf-w-cross" />
          </div>
        </div>

        {/* The listing card the whole flight was looking for. On a phone it stands at the bottom RIGHT (`start`, this page being RTL) with its width capped
            7.5rem short of the frame's, so its left edge is never nearer than 108px to the left, where Mapbox's wordmark and «i» stack down to 63px
            (FILM_CORNERS): clear of them at every phone width whatever its height. At the bottom left it met the «i» by 22x14px in a 158px frame. */}
        <div className="pf-card absolute bottom-3 start-3 max-w-[min(15rem,calc(100%-7.5rem))] rounded-2xl border border-white/15 bg-white/95 p-3 text-start shadow-float backdrop-blur sm:bottom-6 sm:start-auto sm:end-6 sm:max-w-[15rem] sm:p-3.5">
          <p className="text-[13px] font-extrabold text-ink">فيلا · حي النرجس</p>
          <p className="mt-0.5 text-[11px] text-ink-muted">الرياض · 420 م² · 5 غرف</p>
          <p className="mt-2 text-base font-extrabold tabular-nums text-accent">
            2,450,000 <span className="text-[11px] font-bold">ريال</span>
          </p>
        </div>
      </div>

      {/* The caption, which is the one thing here that is not decoration: it
          says what the film is showing while it shows it. On a phone it rides
          the top edge: the bottom row is too narrow for it and the card both
          (they overlapped at 390). It is NOT drawn below 360px: there the frame
          is 261px wide at 320 and 130px tall, the card (96px) leaves 23px above
          it, and the caption (28px at the top edge, 162px wide in the last
          stage) lies over the card's title for any width, and under Mapbox's
          wordmark. Shortening it cannot clear the card, so it goes; the film
          still plays without it, and the hero above it says the same in words. */}
      <p className="absolute start-3 top-3 rounded-full bg-black/45 px-3.5 py-1.5 text-[11px] font-semibold text-white/90 backdrop-blur-sm max-[360px]:hidden sm:bottom-6 sm:start-6 sm:top-auto sm:text-xs">
        {stage === "map"
          ? "من خريطة المملكة…"
          : stage === "pin"
            ? "…إلى الحي، ثم إلى العقار"
            : "…وحتى داخل العقار نفسه"}
      </p>

      <style>{CSS}</style>
    </div>
  );
}

function Room({ className, label }: { className: string; label: string }) {
  return (
    <div className={`pf-room ${className}`}>
      {/* Counter-rotated by the world's own angles, so the name lies flat on
          the floor and still faces the reader. The drift keyframes below move
          this in lockstep with the world's. */}
      <span className="pf-label">{label}</span>
    </div>
  );
}

/**
 * The CSS 3D set.
 *
 * Inline rather than in `globals.css` because none of it means anything
 * anywhere else — it is the geometry of one shot, and a global stylesheet is
 * where single-use geometry goes to be inherited by accident.
 */
const CSS = `
.pf-poster{
  background:
    radial-gradient(120% 90% at 50% 0%, rgba(48,101,67,.55) 0%, rgba(13,27,20,0) 60%),
    radial-gradient(80% 60% at 80% 100%, rgba(48,101,67,.35) 0%, rgba(13,27,20,0) 70%),
    repeating-linear-gradient(0deg, rgba(255,255,255,.05) 0 1px, transparent 1px 46px),
    repeating-linear-gradient(90deg, rgba(255,255,255,.05) 0 1px, transparent 1px 46px),
    linear-gradient(180deg,#12241a 0%,#0b1710 100%);
}
.pf-vignette{
  background: radial-gradient(120% 100% at 50% 40%, transparent 45%, rgba(6,14,10,.72) 100%);
}

/* ---- the pin ---------------------------------------------------------- */
.pf-pin{ animation: pf-drop .75s cubic-bezier(.2,1.5,.4,1) both; }
@keyframes pf-drop{
  from{ transform: translateY(-46px) scale(.7); opacity:0 }
  to  { transform: translateY(0) scale(1); opacity:1 }
}
.pf-ping{ animation: pf-ping 1.9s ease-out .5s infinite; }
@keyframes pf-ping{
  0%  { transform: translate(-50%,-50%) scale(.35); opacity:.85 }
  100%{ transform: translate(-50%,-50%) scale(3.4); opacity:0 }
}

/* ---- the room ---------------------------------------------------------
   One 3D space, tipped back and drifting a few degrees so the walls read as
   walls rather than as a diagram. Every child lives in the slab's coordinate
   space: x to the right, y down the plan, z up out of the floor.            */
.pf-scene{ perspective: 1000px; perspective-origin: 50% 42%; }
.pf-world{
  position:relative;
  width:340px; height:250px;
  transform-style: preserve-3d;
  transform: rotateX(60deg) rotateZ(-30deg) scale(.5);
}
.pf-run{ animation: pf-settle 1.5s cubic-bezier(.22,.9,.24,1) both, pf-drift 11s ease-in-out 1.5s infinite alternate; }
@keyframes pf-settle{
  from{ transform: rotateX(78deg) rotateZ(-46deg) scale(.28); opacity:0 }
  to  { transform: rotateX(60deg) rotateZ(-30deg) scale(.5); opacity:1 }
}
@keyframes pf-drift{
  from{ transform: rotateX(60deg) rotateZ(-30deg) scale(.5) }
  to  { transform: rotateX(54deg) rotateZ(-20deg) scale(.53) }
}
@media (min-width: 640px){
  .pf-world{ transform: rotateX(60deg) rotateZ(-30deg) scale(.95) }
  @keyframes pf-settle{
    from{ transform: rotateX(78deg) rotateZ(-46deg) scale(.5); opacity:0 }
    to  { transform: rotateX(60deg) rotateZ(-30deg) scale(.95); opacity:1 }
  }
  @keyframes pf-drift{
    from{ transform: rotateX(60deg) rotateZ(-30deg) scale(.95) }
    to  { transform: rotateX(54deg) rotateZ(-20deg) scale(1) }
  }
}

.pf-slab{
  position:absolute; inset:0;
  border-radius:10px;
  background: linear-gradient(135deg,#f6f4ee 0%,#e7e3d8 100%);
  box-shadow: 0 26px 60px rgba(0,0,0,.55);
  animation: pf-fade .6s ease-out both;
}
@keyframes pf-fade{ from{opacity:0} to{opacity:1} }

.pf-room{
  position:absolute;
  border-radius:6px;
  display:grid; place-items:center;
  background: rgba(48,101,67,.14);
  border: 1px dashed rgba(48,101,67,.45);
  opacity:0;
  animation: pf-room-in .5s ease-out both;
}
@keyframes pf-room-in{ from{opacity:0; transform:translateZ(-14px)} to{opacity:1; transform:translateZ(1px)} }
.pf-r1{ left:8px;   top:8px;    width:150px; height:130px; animation-delay:.75s }
.pf-r2{ left:166px; top:8px;    width:166px; height:96px;  animation-delay:.9s }
.pf-r3{ left:166px; top:112px;  width:166px; height:130px; animation-delay:1.05s }
.pf-r4{ left:8px;   top:146px;  width:150px; height:96px;  animation-delay:1.2s }

.pf-label{
  font-size:12px; font-weight:800; color:#2c5a3d; white-space:nowrap;
  transform: rotateZ(30deg) rotateX(-60deg);
  animation: pf-label-drift 11s ease-in-out 1.5s infinite alternate;
}
@keyframes pf-label-drift{
  from{ transform: rotateZ(30deg) rotateX(-60deg) }
  to  { transform: rotateZ(20deg) rotateX(-54deg) }
}

/* Walls stand up out of the plane. rotateX(90deg) about a div's top edge
   lifts its height into +z; rotateZ(90deg) first puts its width along the
   plan's y axis, which is what makes a wall run down the side instead of
   across the back.                                                          */
.pf-wall{
  position:absolute;
  background: linear-gradient(180deg,#ffffff 0%,#d9d4c7 100%);
  border-radius:2px;
  box-shadow: 0 0 0 1px rgba(0,0,0,.06) inset;
  transform-origin: 0 0;
  height:0;
  animation: pf-rise .7s cubic-bezier(.2,.85,.3,1) both;
}
@keyframes pf-rise{ from{ height:0; opacity:.2 } to{ height:var(--h); opacity:1 } }

.pf-w-back { left:0;     top:0;    width:340px; --h:62px; transform: rotateX(90deg); animation-delay:.35s }
.pf-w-left { left:0;     top:0;    width:250px; --h:62px; transform: rotateZ(90deg) rotateX(90deg); animation-delay:.5s }
.pf-w-mid  { left:162px; top:0;    width:242px; --h:44px; transform: rotateZ(90deg) rotateX(90deg); animation-delay:1.35s }
.pf-w-cross{ left:162px; top:108px; width:174px; --h:44px; transform: rotateX(90deg); animation-delay:1.5s }

.pf-card{ animation: pf-card-in .7s cubic-bezier(.2,1.2,.35,1) 2.4s both; }
@keyframes pf-card-in{ from{ opacity:0; transform: translateY(14px) scale(.94) } to{ opacity:1; transform:none } }

@media (prefers-reduced-motion: reduce){
  .pf-pin,.pf-ping,.pf-run,.pf-room,.pf-wall,.pf-card,.pf-label,.pf-slab{ animation:none !important }
  .pf-wall{ height: var(--h) }
  .pf-room{ opacity:1 }
}
`;
