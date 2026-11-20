// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, MEDIUM, SPRING, STAGGER, seconds } from "@/lib/motion";
import { Sheet } from "@/components/ui/Sheet";
import { Magnetic } from "@/components/ui/Magnetic";
import { AccountMenu, SignInLink, useSignedIn } from "@/components/auth/AccountMenu";
import { NotificationsBell } from "@/components/me/notifications/NotificationsBell";
import { SIGN_IN, headerCta, type HeaderCta } from "@/lib/headerCta";
import { AppLink, AppLink as Link } from "@/components/nav/AppLink";
import { useHydrated } from "@/lib/useHydrated";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { boardViewerOf } from "@/lib/models/boardOwn";
import { askAndReadOnReturn } from "@/components/HiddenFromOwner";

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

/** The projects board's entry: the app's «المشاريع» tab. */
const BOARD_HREF = "/requests";

/**
 * The nav a visitor is shown: all of it, but a customer's has no projects entry, as the app's bar has no «المشاريع» tab
 * for one (home_page.dart `if (!isGuestUser && seesBoard)`: the board is `seesProjectsBoard`'s, a guest's and a
 * contractor's, never a customer's; the owner, 12 Nov 2026: «projects listing should not appear to the normal user»).
 * A customer's projects are «مشاريعي» on «حسابي». The row and the sheet both draw this one list.
 */
export function navFor(customer: boolean): NavItem[] {
  return customer ? NAV.filter((i) => i.href !== BOARD_HREF) : NAV;
}

/**
 * Whether the visitor is a customer, as their own account says (B1, GET /me: me_api.dart's `wasCustomer` is `role ==
 * 'customer'`). The header is drawn for every visitor alike, by the server too, so who is looking is asked here, after
 * hydration, as the board's own gate asks it (`NoBoardForCustomers`): a guest, and a build for Firebase, ask nothing. A
 * signed-in visitor's browser reads its own account (shared with any other read of it in flight), once and again each
 * time the tab comes back into view. Until the answer the entry stays, as the server drew it, so a contractor never
 * loses it for a moment; an answer that is not the account's decides nothing; a sign-out forgets the answer, so the
 * next account in this tab is asked afresh.
 */
export function useIsCustomer(): boolean {
  const signedIn = useSignedIn();
  const [customer, setCustomer] = useState(false);
  useEffect(() => {
    if (builtSignIn !== "api" || !signedIn) return;
    // `accountId` "" names nobody: the read is the visitor's own account, and only its role is read.
    const stop = askAndReadOnReturn({ accountId: "" }, boardViewerOf, (viewer) => {
      if (viewer !== null) setCustomer(viewer === "customer");
    });
    return () => {
      stop();
      setCustomer(false);
    };
  }, [signedIn]);
  return signedIn && customer;
}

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
      className="rounded-xl object-contain shadow-[0_4px_14px_-4px_rgba(16,40,27,0.35)] transition-transform duration-medium ease-[var(--ease-glide)] group-data-scrolled/header:scale-90"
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
 * At rest it is no surface at all: the logo, the nav and the actions sit on the
 * top of the page, and the page's own ground runs up behind them. Once the page
 * moves, a floating island of glass fades in behind the row — blurred, lit along
 * its top edge, inset from the window's edges — and the logo draws in a little.
 * That is the 2026 shape of a site header, and all of it is opacity and
 * transform on one layer: the header's box keeps its height, so nothing under it
 * moves, and the sticky bars that sit at `--header-h` still meet it.
 *
 * The glass is a child layer rather than the header itself, which carries no
 * filter, opacity or name of its own: any of those would make the header a
 * backdrop root and leave the island blurring nothing. The view-transition name
 * the route change needs is given only while one runs (globals.css).
 *
 * `scrolled` is written by a passive scroll listener only when it flips.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const reduced = useReducedMotion();
  const navRef = useRef<HTMLElement>(null);
  const closeTimer = useRef<number | null>(null);

  const mounted = useHydrated();
  const CTA = headerCta(useSignedIn());
  const nav = navFor(useIsCustomer());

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

  const item = (active: boolean) =>
    `relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 font-medium transition-colors duration-fast ${
      active ? "text-accent" : "text-ink-muted hover:text-ink"
    }`;

  return (
    <header
      data-scrolled={scrolled ? "" : undefined}
      className="site-header group/header sticky top-0 z-50 h-[var(--header-h)]"
    >
      {/* The island. Inset from the window, as wide as the content row. */}
      <div
        aria-hidden="true"
        className="glass pointer-events-none absolute inset-x-2 inset-y-1.5 mx-auto max-w-[calc(var(--container-wide)+1rem)] scale-[0.985] rounded-[var(--radius-island)] opacity-0 transition-[opacity,transform,scale] duration-medium ease-[var(--ease-glide)] group-data-scrolled/header:scale-100 group-data-scrolled/header:opacity-100 sm:inset-x-4"
      />
      <div className="relative mx-auto flex h-full max-w-wide items-center gap-3 px-5 sm:px-8 lg:px-10">
        <Link
          href="/"
          spinner={false}
          className="-my-1.5 flex shrink-0 items-center gap-2.5 py-1.5"
          onClick={() => setOpen(false)}
        >
          <Wordmark />
        </Link>

        <nav
          ref={navRef}
          className="ms-6 hidden items-center gap-0.5 text-[15px] lg:flex"
          aria-label="التنقل"
          onMouseLeave={() => setHovered(null)}
        >
          {nav.map((entry) => (
            <div
              key={entry.href}
              className="relative"
              onMouseEnter={() => {
                setHovered(entry.href);
                if (!entry.children) return;
                cancelClose();
                setMenu(entry.href);
              }}
              onMouseLeave={entry.children ? scheduleClose : undefined}
            >
              {/* The hover pill: one element that follows the pointer from item
                  to item rather than each item lighting up on its own. */}
              {hovered === entry.href && (
                <motion.span
                  layoutId={reduced ? undefined : "nav-hover"}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-ink/[0.05]"
                  transition={SPRING.snappy}
                />
              )}
              {entry.children ? (
                <button
                  type="button"
                  aria-expanded={menu === entry.href}
                  aria-haspopup="true"
                  onClick={() => setMenu((m) => (m === entry.href ? null : entry.href))}
                  className={item(isActive(entry.href) || menu === entry.href)}
                >
                  {entry.label}
                  <Chevron open={menu === entry.href} />
                  {isActive(entry.href) && <ActiveRule reduced={!!reduced} />}
                </button>
              ) : (
                <AppLink
                  href={entry.href}
                  spinner={false}
                  aria-current={isActive(entry.href) ? "page" : undefined}
                  className={`${item(isActive(entry.href))} group-has-[[data-pending]]:text-accent`}
                >
                  {entry.label}
                  {isActive(entry.href) && <ActiveRule reduced={!!reduced} />}
                </AppLink>
              )}

              {entry.children && (
                <AnimatePresence>
                  {menu === entry.href && (
                    <motion.div
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
                      transition={reduced ? { duration: seconds(FAST) } : SPRING.snappy}
                      style={{ transformOrigin: "top right" }}
                      className="absolute end-0 top-full z-50 w-[20rem] pt-3"
                      onMouseEnter={cancelClose}
                      onMouseLeave={scheduleClose}
                    >
                      <ul className="glass overflow-hidden rounded-[var(--radius-island)] p-2 shadow-overlay">
                        {entry.children.map((child, i) => (
                          <li
                            key={child.href + child.label}
                            style={reduced ? undefined : { animation: `rise-in ${MEDIUM}ms var(--ease-enter) ${i * STAGGER * 0.6}ms both` }}
                          >
                            <AppLink
                              href={child.href}
                              spinner={false}
                              onClick={() => setMenu(null)}
                              className="flex items-center gap-3 rounded-2xl px-3.5 py-2.5 transition-colors duration-fast hover:bg-accent-soft/80"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block text-[15px] font-semibold text-ink">{child.label}</span>
                                {child.hint && (
                                  <span className="mt-0.5 block text-[13px] leading-snug text-ink-faint">{child.hint}</span>
                                )}
                              </span>
                              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 translate-x-1 text-accent opacity-0 transition-[opacity,transform,translate] duration-fast group-hover:translate-x-0 group-hover:opacity-100">
                                <path d="M15 6l-6 6 6 6" />
                              </svg>
                            </AppLink>
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>
          ))}
        </nav>

        <div className="ms-auto hidden shrink-0 items-center gap-2 lg:flex">
          <NotificationsBell />
          <AccountSlot />
          <AppLink
            href={CTA_SECOND.href}
            spinner={false}
            className="rounded-full px-3.5 py-2 text-[15px] font-medium text-ink-muted transition-colors duration-fast hover:bg-ink/[0.05] hover:text-accent"
          >
            {CTA_SECOND.label}
          </AppLink>
          <Magnetic>
            <CtaLink cta={CTA} ready={mounted} className="btn btn-primary px-5 py-2.5 text-sm" />
          </Magnetic>
        </div>

        <div className="ms-auto flex items-center gap-1.5 lg:hidden">
          <NotificationsBell />
          <CtaLink cta={CTA} ready={mounted} className="btn btn-primary hidden px-4 py-2 text-[13px] sm:inline-flex" />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
            className="focus-ring group/burger grid size-11 place-items-center rounded-full text-ink transition-colors duration-fast hover:bg-accent-soft hover:text-accent"
          >
            <Burger open={open} />
          </button>
        </div>
      </div>

      {/* The menu, as a sheet: a bottom sheet a thumb can reach on a phone,
          a side sheet from the reading-start edge on a tablet. `Sheet` portals
          itself to <body> — rendered inside this header it would be sized to
          the header — and owns the scroll lock, the focus and Escape. */}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        id="mobile-nav"
        label="القائمة"
        size="sm"
        title={
          <span className="flex items-center gap-2.5">
            <Wordmark size={30} />
          </span>
        }
        footer={
          <div className="space-y-2.5">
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
        }
      >
        <nav aria-label="التنقل" className="-mx-2">
          <ul className="flex flex-col gap-1">
            {nav.map((entry, i) => (
              <li
                key={entry.href}
                style={reduced ? undefined : { animation: `rise-in ${MEDIUM}ms var(--ease-enter) ${80 + i * STAGGER}ms both` }}
              >
                <AppLink
                  href={entry.href}
                  spinner={false}
                  onClick={() => setOpen(false)}
                  aria-current={isActive(entry.href) ? "page" : undefined}
                  className={`flex items-center justify-between rounded-2xl px-4 py-3.5 text-[17px] font-bold transition-colors ${
                    isActive(entry.href) ? "bg-accent-soft text-accent" : "text-ink hover:bg-ground"
                  }`}
                >
                  {entry.label}
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-ink-faint">
                    <path d="M15 6l-6 6 6 6" />
                  </svg>
                </AppLink>

                {entry.children && (
                  <ul className="mb-1.5 mt-0.5 grid grid-cols-2 gap-1 px-2">
                    {entry.children.slice(1).map((child) => (
                      <li key={child.href + child.label}>
                        <AppLink
                          href={child.href}
                          spinner={false}
                          onClick={() => setOpen(false)}
                          className="block rounded-xl bg-ground/70 px-3 py-2.5 text-sm font-medium text-ink-muted transition-colors hover:bg-accent-soft hover:text-accent"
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
      </Sheet>
    </header>
  );
}

/** Three lines that fold into a cross: two rotate, the middle one fades. */
function Burger({ open }: { open: boolean }) {
  const line = "absolute inset-x-0 h-[2px] rounded-full bg-current transition-[translate,rotate,scale,opacity] duration-medium ease-[var(--ease-glide)]";
  return (
    <span aria-hidden="true" className="relative block h-3.5 w-5">
      <span className={`${line} top-0 ${open ? "translate-y-[6px] rotate-45" : ""}`} />
      <span className={`${line} top-[6px] ${open ? "scale-x-0 opacity-0" : ""}`} />
      <span className={`${line} top-[12px] ${open ? "-translate-y-[6px] -rotate-45" : ""}`} />
    </span>
  );
}

/**
 * The active-route marker. One element with a shared `layoutId`, so it slides
 * between items rather than cutting — one thing moving reads as one navigation,
 * where two fading rules read as two unrelated things.
 */
function ActiveRule({ reduced }: { reduced: boolean }) {
  if (reduced) {
    return <span className="absolute inset-x-4 bottom-0.5 h-[2.5px] rounded-full bg-accent" />;
  }
  return (
    <motion.span
      layoutId="nav-underline"
      className="absolute inset-x-4 bottom-0.5 h-[2.5px] rounded-full bg-accent shadow-[0_0_10px_rgba(13,133,77,0.55)]"
      transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
    />
  );
}
