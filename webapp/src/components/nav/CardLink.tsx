// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import type Link from "next/link";
import { Spinner } from "@/components/Busy";
import { AppLink } from "./AppLink";

/**
 * A card that admits it was tapped.
 *
 * The inline spinner `AppLink` draws is right for a nav item and wrong for a
 * card: on a photo tile it lands in a corner of somebody's kitchen. A card
 * instead dims under a wash with the spinner centred, which reads at a glance
 * on a phone and — the part that matters on a slow connection — makes it
 * obvious the tap registered, so nobody taps a second time and lands on a page
 * they did not mean to open.
 *
 * `pointer-events-none` on the overlay keeps the link itself clickable; the
 * card stays interactive because cancelling a navigation by tapping again is
 * legitimate. Everything is driven by `group-has-[[data-pending]]`, so the
 * overlay needs no state of its own — `AppLink` already paints the marker.
 */
export function CardLink({
  className = "",
  children,
  ...rest
}: React.ComponentProps<typeof Link>) {
  return (
    <AppLink
      {...rest}
      spinner={false}
      className={`relative isolate ${className}`}
    >
      {children}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-[inherit] bg-surface/60 opacity-0 backdrop-blur-[1px] transition-opacity duration-fast group-has-[[data-pending]]:opacity-100"
      >
        <Spinner className="size-6 text-accent" />
      </span>
    </AppLink>
  );
}
