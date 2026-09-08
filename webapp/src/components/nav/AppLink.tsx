// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import Link from "next/link";
import { useLinkStatus } from "next/link";
import { useEffect } from "react";
import { beginNav, endNav } from "@/lib/navProgress";
import { Spinner } from "@/components/Busy";

/**
 * Reports the pending state of the link it sits inside.
 *
 * `useLinkStatus` only works from a descendant of the `<Link>` whose status it
 * describes, so this renders as a child rather than being called in `AppLink`
 * itself. It paints a `data-pending` marker the parent can style through
 * `group-has-*`, which is what makes the tapped item look selected the instant
 * it is tapped instead of when the server answers.
 */
function PendingBeacon({ spinner }: { spinner: boolean }) {
  const { pending } = useLinkStatus();

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  if (!pending) return null;
  return (
    <span data-pending="" className="contents">
      {spinner && (
        <Spinner className="ms-1.5 size-3 align-[-1px] opacity-70" />
      )}
      <span className="sr-only">جارٍ التحميل…</span>
    </span>
  );
}

/**
 * A `Link` that admits it was tapped.
 *
 * On a phone over a slow connection, a server-rendered route can take a second
 * or more to answer, and until it does a plain `<Link>` gives no sign anything
 * happened — so the user taps again, and again. This adds the two things that
 * were missing: the item styles itself as selected immediately (via
 * `group-has-[[data-pending]]` on the caller's own classes), and a spinner
 * appears next to the label.
 *
 * `group` is added here so callers do not have to remember it.
 */
export function AppLink({
  className = "",
  spinner = true,
  children,
  ...rest
}: React.ComponentProps<typeof Link> & { spinner?: boolean }) {
  return (
    <Link {...rest} className={`group ${className}`}>
      {children}
      <PendingBeacon spinner={spinner} />
    </Link>
  );
}

