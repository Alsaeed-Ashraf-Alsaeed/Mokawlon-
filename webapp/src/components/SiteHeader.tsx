"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { AccountMenu } from "@/components/auth/AccountMenu";

const NAV = [
  { href: "/contractors", label: "المقاولون" },
  { href: "/requests", label: "طلبات المشاريع" },
  { href: "/marketplace", label: "سوق المواد" },
  { href: "/ideas", label: "أفكار" },
  { href: "/trades", label: "التخصصات" },
  { href: "/cost-estimator", label: "حاسبة التكلفة" },
];

/**
 * The one action on this site that starts something, rather than browsing
 * something. It is a button rather than a sixth nav link because it is the
 * conversion the whole directory exists to produce — and because five links
 * plus a sixth in the same weight is a list nobody reads.
 */
const CTA = { href: "/request-quote", label: "اطلب عروض أسعار" };

/**
 * `AccountMenu` reads the query string, and a client component that calls
 * `useSearchParams` without a boundary opts its whole page out of static
 * prerendering. The fallback is the same width the menu reserves before it has
 * read its cookie, so the header does not move when it resolves.
 */
const AccountSlot = () => (
  <Suspense fallback={<span className="w-16" aria-hidden="true" />}>
    <AccountMenu />
  </Suspense>
);

/**
 * The sticky header.
 *
 * The Flutter app navigates through a bottom tab bar, which is a phone idiom —
 * on a desktop viewport the same control would sit hundreds of pixels from the
 * content it switches. This is the web's equivalent rather than a port of the
 * widget: a top bar on desktop, a sheet on mobile.
 *
 * The active-route underline animates between items with a shared `layoutId`,
 * so it slides rather than cutting — one element moving reads as one navigation,
 * where two fading underlines read as two unrelated things.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-surface/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 font-bold" onClick={() => setOpen(false)}>
          <span
            aria-hidden="true"
            className="grid size-7 place-items-center rounded-lg bg-accent text-sm text-white"
          >
            م
          </span>
          <span>مقاولون</span>
        </Link>

        <nav className="ms-auto hidden items-center gap-1 text-sm md:flex" aria-label="التنقل">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`relative rounded-lg px-3 py-2 transition-colors duration-fast ${
                isActive(item.href) ? "text-accent" : "text-ink-muted hover:text-ink"
              }`}
            >
              {item.label}
              {isActive(item.href) &&
                (reduced ? (
                  <span className="absolute inset-x-3 bottom-1 h-0.5 rounded bg-accent" />
                ) : (
                  <motion.span
                    layoutId="nav-underline"
                    className="absolute inset-x-3 bottom-1 h-0.5 rounded bg-accent"
                    transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
                  />
                ))}
            </Link>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 md:flex">
          <AccountSlot />
          <Link
            href={CTA.href}
            className="rounded-pill bg-accent px-4 py-2 text-sm font-semibold text-white transition-opacity duration-fast hover:opacity-90"
          >
            {CTA.label}
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
          className="ms-auto grid size-9 place-items-center rounded-lg text-ink-muted transition-colors duration-fast hover:bg-tint md:hidden"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? (
              <>
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </>
            ) : (
              <>
                <line x1="3" y1="7" x2="21" y2="7" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="17" x2="21" y2="17" />
              </>
            )}
          </svg>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.nav
            id="mobile-nav"
            aria-label="التنقل"
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={reduced ? undefined : { height: "auto", opacity: 1 }}
            exit={reduced ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
            className="overflow-hidden border-t border-line/70 md:hidden"
          >
            <ul className="mx-auto max-w-5xl px-4 py-2">
              {NAV.map((item, i) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={`block rounded-lg px-3 py-2.5 transition-colors ${
                      isActive(item.href) ? "bg-tint text-accent" : "text-ink-muted"
                    }`}
                    style={
                      reduced
                        ? undefined
                        : { animation: `rise-in ${FAST}ms var(--ease-enter) ${i * 30}ms both` }
                    }
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              <li className="px-3 py-1">
                <AccountSlot />
              </li>
              <li className="mt-1.5 px-3 pb-1">
                <Link
                  href={CTA.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-card bg-accent px-3 py-2.5 text-center font-semibold text-white"
                >
                  {CTA.label}
                </Link>
              </li>
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
