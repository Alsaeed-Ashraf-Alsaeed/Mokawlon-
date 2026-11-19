// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { AccountMenu, SignInLink, useSignedIn } from "@/components/auth/AccountMenu";
import { SIGN_IN, headerCta, type HeaderCta } from "@/lib/headerCta";
import { AppLink, AppLink as Link } from "@/components/nav/AppLink";
import { useHydrated } from "@/lib/useHydrated";

/**
 * The nav, grouped.
 *
 * It used to be seven flat links — المقاولون, العقارات, طلبات المشاريع, سوق
 * المواد, أفكار, التخصصات, حاسبة التكلفة — in one row at one weight. Seven
 * equal items is a list nobody reads: it says the site has seven things and
 * declines to say which one matters. A website's nav says what the site is
 * about in three or four words and puts the rest one level down.
 *
 * Properties lead, because the property board is the product's centre of
 * gravity now. Contractors keep a group of their own — the directory, the
 * trades index and the ideas gallery are three views of the same thing and had
 * no reason to occupy three separate slots.
 */
type NavChild = { href: string; label: string; hint?: string };
type NavItem = { href: string; label: string; children?: NavChild[] };

const NAV: NavItem[] = [
  {
    href: "/properties",
    label: "العقارات",
    children: [
      { href: "/properties", label: "كل العقارات", hint: "بيع وإيجار ومطلوب" },
      { href: "/properties/map", label: "خريطة العقارات", hint: "كل الإعلانات على خريطة واحدة" },
      { href: "/properties?offer=sale", label: "عقارات للبيع", hint: "شقق، فلل، أراضٍ" },
      { href: "/properties?offer=rent", label: "عقارات للإيجار", hint: "سكني وتجاري" },
      { href: "/properties?offer=wanted", label: "مطلوب عقار", hint: "طلبات الباحثين" },
      { href: "/me/properties/new", label: "أضف عقارك", hint: "إعلان مرخّص، يُراجع قبل النشر" },
    ],
  },
  {
    href: "/contractors",
    label: "المقاولون",
    children: [
      { href: "/contractors", label: "دليل المقاولين", hint: "بحسب المدينة والتخصص" },
      { href: "/trades", label: "التخصصات", hint: "كل التخصصات المسجّلة" },
      { href: "/ideas", label: "أفكار وأعمال سابقة", hint: "صور مشاريع منفّذة" },
    ],
  },
  { href: "/requests", label: "طلبات المشاريع" },
  { href: "/marketplace", label: "سوق المواد" },
];

/**
 * The one action that starts something rather than browsing something: the app's centre destination (`headerCta`) —
 * «دخول» for a guest, and none for a signed-in account, whose «أعلن» is the hub's section and whose «أضف مشروع» is
 * «مشاريعي»'s own button (the app, 16 Nov 2026). It was the property composer, which stays in «العقارات».
 */
const CTA_SECOND = { href: "/request-quote", label: "اطلب عروض أسعار" };

/**
 * The call to action, in each of the header's three places. A guest's is the sign-in door, sent back to where they
 * were (`SignInLink`, in a Suspense boundary as the account area is). Kept invisible until the browser's mark has been
 * read, holding the guest's room: the server cannot know who is reading; a signed-in account's then closes, as the
 * account area beside it says «حسابي».
 */
export function CtaLink({
  cta,
  ready,
  className,
  onClick,
}: {
  cta: HeaderCta | null;
  ready: boolean;
  className: string;
  onClick?: () => void;
}) {
  // A signed-in account has no call to action; until the mark is read, the guest's room is held.
  if (ready && !cta) return null;
  const shown = cta ?? SIGN_IN;
  const held = (
    <AppLink
      href={shown.href}
      spinner={false}
      onClick={onClick}
      aria-hidden={ready ? undefined : true}
      tabIndex={ready ? undefined : -1}
      className={ready ? className : `${className} invisible`}
    >
      {shown.label}
    </AppLink>
  );
  if (!ready || shown !== SIGN_IN) return held;
  return (
    <Suspense fallback={held}>
      <SignInLink className={className} onClick={onClick}>
        {shown.label}
      </SignInLink>
    </Suspense>
  );
}

const AccountSlot = () => (
  <Suspense fallback={<span className="w-16" aria-hidden="true" />}>
    <AccountMenu />
  </Suspense>
);

const Wordmark = ({ size = 32 }: { size?: number }) => (
  <>
    <Image
      src="/brand/icon_logo.png"
      alt=""
      width={size}
      height={size}
      priority
      className="rounded-xl object-contain"
      style={{ width: size, height: size }}
    />
    <span className="text-[17px] font-extrabold tracking-tight">مقاولون</span>
  </>
);

const Chevron = ({ open }: { open: boolean }) => (
  <svg
    aria-hidden="true"
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`transition-transform duration-fast ${open ? "rotate-180" : ""}`}
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

/**
 * The sticky header.
 *
 * Two changes from the bar this replaces, both of them the difference between
 * chrome and a header:
 *
 * 1. **Height.** It was `h-14` — 56px, which is Material's `AppBar` height and
 *    the exact measurement a phone uses because a phone cannot spare more. A
 *    web header is 68–72px, and the extra 16px is most of what makes the top of
 *    the page stop looking like a running app.
 * 2. **It reacts to the scroll.** At rest it is nearly transparent, so the hero
 *    band runs up under it and the page starts at the top of the viewport
 *    rather than 56px down. Once the page moves it takes on its ground, its
 *    hairline and a shadow. Both states are one class swap on a `data-`
 *    attribute, driven by a passive scroll listener that only ever writes when
 *    the boolean actually flips.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const reduced = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const closeTimer = useRef<number | null>(null);

  const mounted = useHydrated();
  const CTA = headerCta(useSignedIn());

  const isActive = (href: string) => {
    const base = href.split("?")[0];
    return pathname === base || (base !== "/" && pathname.startsWith(`${base}/`));
  };

  // Passive, and it writes state only on the transition. A `setScrolled(y > 8)`
  // on every frame of a scroll re-renders the whole header sixty times a second
  // for a value that changes twice.
  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 8;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // A drawer covers the page, so the page behind it must not scroll.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // The desktop dropdown closes on Escape and on any click that lands outside
  // the nav — a menu that can only be dismissed by re-clicking its own trigger
  // is a menu people leave open by accident.
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    const onDown = (e: MouseEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [menu]);

  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  }, []);

  // Any completed navigation closes both. Adjusted during render rather than in
  // an effect, so neither ever paints over the new route for a frame.
  const [navKey, setNavKey] = useState(pathname);
  if (navKey !== pathname) {
    setNavKey(pathname);
    if (open) setOpen(false);
    if (menu) setMenu(null);
  }

  // A short grace period on leave: moving the pointer from the trigger down
  // into the panel crosses a few pixels of gap, and closing on that gap makes
  // the menu impossible to use.
  const scheduleClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMenu(null), 120);
  };
  const cancelClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  };

  const header = (
    <header
      data-scrolled={scrolled ? "" : undefined}
      className="sticky top-0 z-50 border-b border-transparent bg-surface/70 backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-medium data-scrolled:border-line/70 data-scrolled:bg-surface/95 data-scrolled:shadow-soft"
    >
      <div className="mx-auto flex h-[var(--header-h)] max-w-wide items-center gap-3 px-5 sm:px-8 lg:px-10">
        <Link
          href="/"
          spinner={false}
          className="flex shrink-0 items-center gap-2.5"
          onClick={() => setOpen(false)}
        >
          <Wordmark />
        </Link>

        <nav
          ref={navRef}
          className="ms-6 hidden items-center gap-0.5 text-[15px] lg:flex"
          aria-label="التنقل"
        >
          {NAV.map((item) =>
            item.children ? (
              <div
                key={item.href}
                className="relative"
                onMouseEnter={() => {
                  cancelClose();
                  setMenu(item.href);
                }}
                onMouseLeave={scheduleClose}
              >
                <button
                  type="button"
                  aria-expanded={menu === item.href}
                  aria-haspopup="true"
                  onClick={() => setMenu((m) => (m === item.href ? null : item.href))}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-medium transition-colors duration-fast ${
                    isActive(item.href) || menu === item.href
                      ? "text-accent"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {item.label}
                  <Chevron open={menu === item.href} />
                  {isActive(item.href) && <ActiveRule reduced={!!reduced} />}
                </button>

                <AnimatePresence>
                  {menu === item.href && (
                    <motion.div
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                      transition={{ duration: seconds(FAST), ease: EASE.enter }}
                      className="absolute end-0 top-full z-50 w-[19rem] pt-2"
                      onMouseEnter={cancelClose}
                      onMouseLeave={scheduleClose}
                    >
                      <ul className="panel overflow-hidden p-2 shadow-float">
                        {item.children.map((child) => (
                          <li key={child.href + child.label}>
                            <AppLink
                              href={child.href}
                              spinner={false}
                              onClick={() => setMenu(null)}
                              className="block rounded-2xl px-3.5 py-2.5 transition-colors duration-fast hover:bg-accent-soft"
                            >
                              <span className="block text-[15px] font-semibold text-ink">
                                {child.label}
                              </span>
                              {child.hint && (
                                <span className="mt-0.5 block text-[13px] leading-snug text-ink-faint">
                                  {child.hint}
                                </span>
                              )}
                            </AppLink>
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <AppLink
                key={item.href}
                href={item.href}
                spinner={false}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={`relative inline-flex items-center rounded-xl px-3.5 py-2 font-medium transition-colors duration-fast group-has-[[data-pending]]:text-accent ${
                  isActive(item.href) ? "text-accent" : "text-ink-muted hover:text-ink"
                }`}
              >
                {item.label}
                {isActive(item.href) && <ActiveRule reduced={!!reduced} />}
              </AppLink>
            ),
          )}
        </nav>

        <div className="ms-auto hidden shrink-0 items-center gap-2 lg:flex">
          <AccountSlot />
          <AppLink
            href={CTA_SECOND.href}
            spinner={false}
            className="rounded-xl px-3 py-2 text-[15px] font-medium text-ink-muted transition-colors duration-fast hover:text-accent"
          >
            {CTA_SECOND.label}
          </AppLink>
          <CtaLink cta={CTA} ready={mounted} className="btn btn-primary px-5 py-2.5 text-sm" />
        </div>

        <div className="ms-auto flex items-center gap-1 lg:hidden">
          <CtaLink cta={CTA} ready={mounted} className="btn btn-primary hidden px-4 py-2 text-[13px] sm:inline-flex" />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
            className="grid size-10 place-items-center rounded-xl text-ink-muted transition-colors duration-fast hover:bg-accent-soft hover:text-accent"
          >
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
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
      </div>
    </header>
  );

  return (
    <>
      {header}
      {/* The drawer is portalled to <body>, and that is not tidiness — it is the
          only thing that makes it full height. The header sets `backdrop-blur`,
          and `backdrop-filter` makes an element a containing block for
          fixed-position descendants: rendered inside the header, `inset-y-0`
          resolved against the header's own height and the drawer opened as a
          sliver with every link clipped out of it. */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="scrim"
                onClick={() => setOpen(false)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: seconds(FAST) }}
                className="fixed inset-0 z-70 bg-deep/45 backdrop-blur-[2px] lg:hidden"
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
                className="fixed inset-y-0 right-0 z-71 flex w-[min(22rem,88vw)] flex-col bg-surface shadow-float outline-none lg:hidden"
              >
                <div className="flex h-[var(--header-h)] shrink-0 items-center gap-2.5 border-b border-line/70 px-5">
                  <Wordmark size={30} />
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="إغلاق القائمة"
                    className="ms-auto grid size-10 place-items-center rounded-xl text-ink-muted transition-colors duration-fast hover:bg-accent-soft hover:text-accent"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <line x1="6" y1="6" x2="18" y2="18" />
                      <line x1="18" y1="6" x2="6" y2="18" />
                    </svg>
                  </button>
                </div>

                <nav aria-label="التنقل" className="flex-1 overflow-y-auto overscroll-contain px-3 py-4">
                  <ul className="flex flex-col gap-1">
                    {NAV.map((item, i) => (
                      <li
                        key={item.href}
                        style={
                          reduced
                            ? undefined
                            : { animation: `rise-in ${MEDIUM}ms var(--ease-enter) ${i * 40}ms both` }
                        }
                      >
                        <AppLink
                          href={item.href}
                          spinner={false}
                          onClick={() => setOpen(false)}
                          aria-current={isActive(item.href) ? "page" : undefined}
                          className={`flex items-center rounded-2xl px-4 py-3 text-[15px] font-semibold transition-colors ${
                            isActive(item.href)
                              ? "bg-accent-soft text-accent"
                              : "text-ink hover:bg-ground"
                          }`}
                        >
                          {item.label}
                        </AppLink>

                        {item.children && (
                          <ul className="mb-1 mt-0.5 flex flex-col border-s-2 border-line/70 ps-3 ms-4">
                            {item.children.slice(1).map((child) => (
                              <li key={child.href + child.label}>
                                <AppLink
                                  href={child.href}
                                  spinner={false}
                                  onClick={() => setOpen(false)}
                                  className="block rounded-xl px-3 py-2 text-sm text-ink-muted transition-colors hover:text-accent"
                                >
                                  {child.label}
                                </AppLink>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </nav>

                <div className="shrink-0 space-y-2.5 border-t border-line/70 px-4 py-4">
                  <div className="pb-1">
                    <AccountSlot />
                  </div>
                  <CtaLink cta={CTA} ready={mounted} onClick={() => setOpen(false)} className="btn btn-primary w-full" />
                  <AppLink
                    href={CTA_SECOND.href}
                    spinner={false}
                    onClick={() => setOpen(false)}
                    className="btn btn-outline w-full"
                  >
                    {CTA_SECOND.label}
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

/**
 * The active-route marker. One element with a shared `layoutId`, so it slides
 * between items rather than cutting — one thing moving reads as one navigation,
 * where two fading rules read as two unrelated things.
 */
function ActiveRule({ reduced }: { reduced: boolean }) {
  if (reduced) {
    return <span className="absolute inset-x-3.5 bottom-1 h-[2.5px] rounded-full bg-accent" />;
  }
  return (
    <motion.span
      layoutId="nav-underline"
      className="absolute inset-x-3.5 bottom-1 h-[2.5px] rounded-full bg-accent"
      transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
    />
  );
}
