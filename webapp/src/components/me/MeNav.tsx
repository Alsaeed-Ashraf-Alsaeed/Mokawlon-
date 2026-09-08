// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { usePathname } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { MeNavIcon } from "@/components/me/MeNavIcon";
import {
  ME_GROUP_LABEL,
  ME_GROUP_ORDER,
  ME_SECTIONS,
} from "@/components/me/sections";

/**
 * The account rail.
 *
 * A client component only because it needs `usePathname` to mark the current
 * page — everything else it renders is static. That single fact is what turns
 * `/me/*` from thirteen unconnected screens into one area of a website.
 *
 * On a phone it becomes a horizontal scroller pinned under the header: the
 * same links, in the shape a narrow viewport can actually hold.
 */
export function MeNav() {
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {/* Desktop rail */}
      <nav
        aria-label="أقسام الحساب"
        className="hidden lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:block lg:self-start"
      >
        <Link
          href="/me"
          spinner={false}
          aria-current={pathname === "/me" ? "page" : undefined}
          className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-bold transition-colors duration-fast ${
            pathname === "/me"
              ? "bg-accent-soft text-accent"
              : "text-ink hover:bg-ground"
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
              {ME_SECTIONS.filter((s) => s.group === group).map((s) => (
                <li key={s.href}>
                  <Link
                    href={s.href}
                    spinner={false}
                    aria-current={isActive(s.href) ? "page" : undefined}
                    className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm transition-colors duration-fast ${
                      isActive(s.href)
                        ? "bg-accent-soft font-bold text-accent"
                        : "text-ink-muted hover:bg-ground hover:text-ink"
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
        aria-label="أقسام الحساب"
        className="-mx-5 mb-7 overflow-x-auto border-b border-line/70 px-5 lg:hidden"
      >
        <ul className="flex w-max gap-1.5 pb-3">
          {[{ href: "/me", title: "اللوحة", icon: "user" }, ...ME_SECTIONS].map((s) => {
            const active = s.href === "/me" ? pathname === "/me" : isActive(s.href);
            return (
              <li key={s.href}>
                <Link
                  href={s.href}
                  spinner={false}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors duration-fast ${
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
