// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRef, type ReactNode } from "react";
import { magneticOffset } from "./logic";
import { usePointerFine, usePrefersReducedMotion } from "./useMedia";

/**
 * Wraps a call to action so it leans toward a mouse that comes near it
 * (`magneticOffset`: a share of the distance, capped at `cap` pixels) and
 * springs home when it leaves (`--ease-spring`). A mouse or a trackpad only,
 * never under reduced motion; elsewhere it is an inline wrapper and nothing
 * else. One transform per frame on the wrapper; the control inside keeps its
 * own hover and press.
 */
export function Magnetic({
  children,
  strength = 0.28,
  cap = 10,
  className = "",
}: {
  children: ReactNode;
  strength?: number;
  cap?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const frame = useRef(0);
  const fine = usePointerFine();
  const reduced = usePrefersReducedMotion();
  const live = fine && !reduced;

  return (
    <span
      ref={ref}
      className={`${live ? "magnetic" : ""} inline-flex ${className}`}
      onPointerMove={(e) => {
        if (!live || e.pointerType !== "mouse") return;
        const { clientX, clientY } = e;
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
          const el = ref.current;
          if (!el) return;
          // The wrapper's box without its own lean: the transform is undone by
          // reading the layout box, which a transform does not move.
          const box = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
          const parent = el.offsetParent?.getBoundingClientRect();
          const o = magneticOffset(clientX - (parent?.left ?? 0), clientY - (parent?.top ?? 0), box, strength, cap);
          el.style.transform = `translate3d(${o.x}px, ${o.y}px, 0)`;
          el.dataset.pointer = "";
        });
      }}
      onPointerLeave={() => {
        cancelAnimationFrame(frame.current);
        const el = ref.current;
        if (!el) return;
        el.style.transform = "";
        delete el.dataset.pointer;
      }}
    >
      {children}
    </span>
  );
}
