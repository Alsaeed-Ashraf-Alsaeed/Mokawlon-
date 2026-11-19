// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { MeNavIcon } from "@/components/me/MeNavIcon";
import {
  ME_GROUP_LABEL,
  ME_GROUP_ORDER,
  railSections,
} from "@/components/me/sections";
import { EASE, SLOW, seconds } from "@/lib/motion";

/** Where the rail's marker stood on the page before this one: the rail is drawn again with every page under /me, and
 *  the marker glides from there to the page now open (a module's state outlives the page, not the tab). */
let lastMarker: { top: number; height: number } | null = null;

/**
 * The account rail.
 *
 * A client component only because it needs `usePathname` to mark the current
 * page — everything else it renders is static. That single fact is what turns
 * `/me/*` from thirteen unconnected screens into one area of a website.
 *
 * Role-exact, as the app's «حسابي» (`railSections`): a contractor's rail holds «عروضي», a customer's «مشاريعي»;
 * `wasCustomer` is MeShell's, null where the build cannot say. The current page's marker glides to it from the page
 * before (transform only; it is simply there under reduced motion, and before the rail is measured the link carries its
 * own tint, so nothing flashes).
 *
 * On a phone it becomes a horizontal scroller pinned under the header: the
 * same links, in the shape a narrow viewport can actually hold, the current one scrolled into view.
 */
export function MeNav({ wasCustomer = null }: { wasCustomer?: boolean | null }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
  const reduced = useReducedMotion();
  const rail = useRef<HTMLElement>(null);
  const strip = useRef<HTMLElement>(null);
  const [marker, setMarker] = useState<{ from: { top: number; height: number } | null; top: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const at = rail.current?.querySelector<HTMLElement>('[aria-current="page"]');
    // Not drawn (a phone's width hides the rail), or no place of the rail open: the link keeps its own tint.
    if (!at || at.offsetHeight === 0) setMarker(null);
    else {
      const now = { top: at.offsetTop, height: at.offsetHeight };
      setMarker({ from: lastMarker, ...now });
      lastMarker = now;
    }
    // The phone's strip: the page now open brought into view, wherever it sits along the row.
    strip.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [pathname, wasCustomer, reduced]);

  const tint = (active: boolean, strong: string, quiet: string) =>
    active ? (marker ? strong : `bg-accent-soft ${strong}`) : quiet;

  return (
    <>
      {/* Desktop rail */}
      <nav
        ref={rail}
        aria-label="أقسام الحساب"
        className="relative hidden lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:block lg:self-start"
      >
        {marker && (
          <motion.span
            aria-hidden="true"
            data-rail-marker=""
            className="pointer-events-none absolute inset-x-0 top-0 rounded-2xl bg-accent-soft"
            style={{ height: marker.height }}
            initial={reduced || !marker.from ? { y: marker.top } : { y: marker.from.top }}
            animate={{ y: marker.top }}
            transition={{ duration: seconds(SLOW), ease: EASE.emphasized }}
          />
        )}
        <Link
          href="/me"
          spinner={false}
          aria-current={pathname === "/me" ? "page" : undefined}
          className={`relative flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-bold transition-colors duration-fast ${
            tint(pathname === "/me", "text-accent", "text-ink hover:bg-ground")
          }`}
        >
          <MeNavIcon icon="user" />
          لوحة الحساب
        </Link>

        {ME_GROUP_ORDER.map((group) => (
          <div key={group} className="mt-7">
            <h2 className="px-3.5 text-[11px] font-bold uppercase tracking-wider text-ink-faint">
              {ME_GROUP_LABEL[group]}
            </h2>
            <ul className="mt-2.5 space-y-0.5">
              {railSections(group, wasCustomer).map((s) => (
                <li key={s.href}>
                  <Link
                    href={s.href}
                    spinner={false}
                    aria-current={isActive(s.href) ? "page" : undefined}
                    className={`relative flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm transition-colors duration-fast ${
                      tint(isActive(s.href), "font-bold text-accent", "text-ink-muted hover:bg-ground hover:text-ink")
                    }`}
                  >
                    <MeNavIcon icon={s.icon} />
                    {s.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Phone strip */}
      <nav
        ref={strip}
        aria-label="أقسام الحساب"
        className="-mx-5 mb-7 overflow-x-auto border-b border-line/70 px-5 lg:hidden"
      >
        <ul className="flex w-max gap-1.5 pb-3">
          {[{ href: "/me", title: "اللوحة", icon: "user" }, ...ME_GROUP_ORDER.flatMap((g) => railSections(g, wasCustomer))].map((s) => {
            const active = s.href === "/me" ? pathname === "/me" : isActive(s.href);
            return (
              <li key={s.href}>
                <Link
                  href={s.href}
                  spinner={false}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-semibold max-sm:min-h-11 transition-[background-color,color,transform,scale] duration-fast active:scale-95 ${
                    active
                      ? "bg-accent text-white"
                      : "bg-ground text-ink-muted hover:text-accent"
                  }`}
                >
                  <MeNavIcon icon={s.icon} size={15} />
                  {s.title}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
