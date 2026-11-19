// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import type { PropertyPin } from "@/lib/data/propertyPins";
import { smallPhoto } from "./mapCards";

/**
 * One listing as the map's lists show it: the photo at its small size, the title, how it is offered, its type and its
 * place, and the price at the far end. A link to the listing — opened through [onOpen], which remembers where the map
 * was so coming back finds it there.
 */
export function PinRow({
  pin,
  onOpen,
  onHover,
}: {
  pin: PropertyPin;
  onOpen: () => void;
  onHover?: () => void;
}) {
  const photo = smallPhoto(pin.thumb);
  const place = pin.district ? `${pin.city} — ${pin.district}` : pin.city;
  return (
    <a
      href={`/properties/${encodeURIComponent(pin.id)}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onOpen();
      }}
      onMouseEnter={onHover}
      className="group flex items-center gap-3 rounded-2xl p-2 transition-[background-color,transform] duration-(--duration-fast) hover:bg-accent-soft active:scale-[0.99]"
    >
      <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-tint">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-cover transition-transform duration-(--duration-slow) group-hover:scale-110"
          />
        ) : (
          <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute inset-0 m-auto size-7 text-accent/55" fill="currentColor">
            <path d="M12 3.2 2.8 11h2.6v9h5.2v-6h2.8v6h5.2v-9h2.6z" />
          </svg>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-bold text-ink">{pin.title}</span>
        <span className="mt-0.5 block truncate text-[12px] text-ink-faint">
          {[pin.offer, pin.type, place].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="shrink-0 text-end">
        <span className="block text-[14px] font-extrabold text-accent">{pin.price}</span>
        {pin.amount !== null && pin.priceUnit && (
          <span className="block text-[10.5px] text-ink-faint">{pin.priceUnit}</span>
        )}
      </span>
    </a>
  );
}
