// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRef, type ReactNode } from "react";
import { tiltFromPointer, type Box } from "./logic";
import { usePointerFine, usePrefersReducedMotion } from "./useMedia";

/**
 * A surface that leans toward a mouse and carries a soft light where it points
 * (`tiltFromPointer`, at most `max` degrees). For a mouse or a trackpad only —
 * a finger has no hover, and a phone's tap must not set a card swinging — and
 * never under reduced motion, where it is a plain surface.
 *
 * One transform and two custom properties written once per frame, straight
 * onto the element; nothing re-renders. The box is measured when the pointer
 * arrives, not on every move: a tilted card's own box is not the one to read.
 */
export function TiltCard({
  children,
  className = "",
  max = 5,
  spotlight = true,
}: {
  children: ReactNode;
  className?: string;
  max?: number;
  spotlight?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const box = useRef<Box | null>(null);
  const frame = useRef(0);
  const fine = usePointerFine();
  const reduced = usePrefersReducedMotion();
  const live = fine && !reduced;

  const settle = () => {
    cancelAnimationFrame(frame.current);
    const el = ref.current;
    if (!el) return;
    el.style.transform = "";
    delete el.dataset.pointer;
    box.current = null;
  };

  return (
    <div
      ref={ref}
      className={`${live ? "tilt" : ""} ${live && spotlight ? "spotlight" : ""} ${className}`}
      onPointerEnter={(e) => {
        if (!live || e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        box.current = { left: r.left, top: r.top, width: r.width, height: r.height };
      }}
      onPointerMove={(e) => {
        if (!live || e.pointerType !== "mouse" || !box.current) return;
        const { clientX, clientY } = e;
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
          const el = ref.current;
          if (!el || !box.current) return;
          const t = tiltFromPointer(clientX, clientY, box.current, max);
          el.style.transform = `perspective(1100px) rotateX(${t.rx}deg) rotateY(${t.ry}deg)`;
          el.style.setProperty("--spot-x", `${t.spotX}%`);
          el.style.setProperty("--spot-y", `${t.spotY}%`);
          el.dataset.pointer = "";
        });
      }}
      onPointerLeave={settle}
    >
      {children}
    </div>
  );
}
