"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { AppLink } from "@/components/nav/AppLink";
import { useHydrated } from "@/lib/useHydrated";

const NAV = [
  { href: "/contractors", label: "المقاولون" },
  { href: "/properties", label: "العقارات" },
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

/** The wordmark. `priority` because it sits in the first viewport of every
 *  page, and a logo that fades in late is the most visible kind of jank. */
const Wordmark = () => (
  <>
    <Image
      src="/brand/icon_logo.png"
      alt=""
      width={28}
      height={28}
      priority
      className="size-7 rounded-lg object-contain"
    />
    <span>مقاولون</span>
  </>
);

/**
 * The sticky header.
 *
 * The Flutter app navigates through a bottom tab bar, which is a phone idiom —
 * on a desktop viewport the same control would sit hundreds of pixels from the
 * content it switches. This is the web's equivalent rather than a port of the
 * widget: a top bar on desktop, a drawer on mobile.
 *
 * The active-route underline animates between items with a shared `layoutId`,
 * so it slides rather than cutting — one element moving reads as one navigation,
 * where two fading underlines read as two unrelated things.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);

  // `document.body` does not exist during the server render, so the portal can
  // only be created once hydrated. The drawer is closed on a first paint
  // anyway, so nothing is missing from the HTML a crawler sees.
  const mounted = useHydrated();

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  // A drawer covers the page, so the page behind it must not scroll — on iOS
  // in particular, a fixed overlay over a scrollable body scrolls the body.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Escape closes it, and focus moves into the panel when it opens — a drawer
  // that traps the eye but not the keyboard is a drawer only some people can
  // use.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Any completed navigation closes it. Tapping a link already calls
  // `setOpen(false)`, but the browser's own back button does not.
  //
  // Adjusted during render rather than in an effect: React re-runs this
  // component before committing, so the drawer never paints open on the new
  // route. The effect version painted the old drawer over the new page for a
  // frame — and is the pattern `react-hooks/set-state-in-effect` exists to
  // catch.
  const [navKey, setNavKey] = useState(pathname);
  if (navKey !== pathname) {
    setNavKey(pathname);
    if (open) setOpen(false);
  }

  const header = (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-surface/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 font-bold" onClick={() => setOpen(false)}>
          <Wordmark />
        </Link>

        <nav className="ms-auto hidden items-center gap-1 text-sm md:flex" aria-label="التنقل">
          {NAV.map((item) => (
            <AppLink
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`relative inline-flex items-center rounded-lg px-3 py-2 transition-colors duration-fast group-has-[[data-pending]]:text-accent ${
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
            </AppLink>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 md:flex">
          <AccountSlot />
          <AppLink
            href={CTA.href}
            className="inline-flex items-center rounded-pill bg-accent px-4 py-2 text-sm font-semibold text-white transition-opacity duration-fast hover:opacity-90 group-has-[[data-pending]]:opacity-80"
          >
            {CTA.label}
          </AppLink>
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

    </header>
  );

  return (
    <>
      {header}
      {/* The drawer is portalled to <body>, and that is not tidiness — it is the
          only thing that makes it full height.

          The header sets `backdrop-blur`, and `backdrop-filter` makes an element
          a *containing block for fixed-position descendants*. Rendered inside
          the header, the panel's `inset-y-0` resolved against the header's own
          56px instead of the viewport, so the drawer opened as a 56px sliver
          with every nav link clipped out of it. `transform`, `filter`,
          `perspective`, `contain` and `will-change` all do the same thing; the
          portal is immune to all of them.

          It slides in from the right edge over a scrim, rather than pushing the
          page down from under the header. The sheet it replaces animated
          `height: auto`, which cannot be composited — it relayouts every frame
          on the low-end phones that can least afford it — and with six links
          plus the account row it shoved the content being read off the screen.

          `x: "100%"` is a physical transform, so it enters from the right in
          this RTL document too, which is the side the opening control sits
          on. */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {/* Two keyed siblings, never a fragment: AnimatePresence tracks
                exits per direct child, and a conditional fragment gives it one
                unkeyed child it cannot track — the exit animation never ran and
                the closed drawer stayed mounted. */}
            {open && (
                <motion.div
                  key="scrim"
                  onClick={() => setOpen(false)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: seconds(FAST) }}
                  className="fixed inset-0 z-[70] bg-black/40 md:hidden"
                  aria-hidden="true"
                />
            )}
            {open && (
                <motion.div
                  key="panel"
                  ref={panelRef}
                  id="mobile-nav"
                  role="dialog"
                  aria-modal="true"
                  aria-label="القائمة"
                  tabIndex={-1}
                  initial={reduced ? { opacity: 0 } : { x: "100%" }}
                  animate={reduced ? { opacity: 1 } : { x: 0 }}
                  exit={reduced ? { opacity: 0 } : { x: "100%" }}
                  transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
                  className="fixed inset-y-0 right-0 z-[71] flex w-[min(19rem,85vw)] flex-col border-s border-line/70 bg-surface shadow-2xl outline-none md:hidden"
                >
                  <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line/70 px-4 font-bold">
                    <Wordmark />
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="إغلاق القائمة"
                      className="ms-auto grid size-9 place-items-center rounded-lg text-ink-muted transition-colors duration-fast hover:bg-tint"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <line x1="6" y1="6" x2="18" y2="18" />
                        <line x1="18" y1="6" x2="6" y2="18" />
                      </svg>
                    </button>
                  </div>

                  <nav aria-label="التنقل" className="flex-1 overflow-y-auto overscroll-contain px-3 py-3">
                    <ul className="flex flex-col gap-0.5">
                      {NAV.map((item, i) => (
                        <li key={item.href}>
                          <AppLink
                            href={item.href}
                            onClick={() => setOpen(false)}
                            aria-current={isActive(item.href) ? "page" : undefined}
                            className={`flex items-center rounded-lg px-3 py-2.5 transition-colors group-has-[[data-pending]]:bg-tint group-has-[[data-pending]]:text-accent ${
                              isActive(item.href) ? "bg-tint text-accent" : "text-ink-muted"
                            }`}
                            style={
                              reduced
                                ? undefined
                                : { animation: `rise-in ${FAST}ms var(--ease-enter) ${i * 30}ms both` }
                            }
                          >
                            {item.label}
                          </AppLink>
                        </li>
                      ))}
                    </ul>
                  </nav>

                  <div className="shrink-0 border-t border-line/70 px-3 py-3">
                    <div className="px-3 pb-2">
                      <AccountSlot />
                    </div>
                    <AppLink
                      href={CTA.href}
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-center rounded-card bg-accent px-3 py-2.5 text-center font-semibold text-white group-has-[[data-pending]]:opacity-80"
                    >
                      {CTA.label}
                    </AppLink>
                  </div>
                </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
