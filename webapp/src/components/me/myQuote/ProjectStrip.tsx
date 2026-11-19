// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The project «عرضي على هذا المشروع» is about, at its top (the app's ProjectStrip): its first photo, its title, its
 * place, the customer's budget read against the offer («ميزانية العميل: …») and «عرض المشروع», the whole card opening
 * the project's public page. The photo through next/image at the strip's own size, never the original.
 */
import Image from "next/image";
import { CardLink } from "@/components/nav/CardLink";
import { safeImageUrl } from "@/lib/safe";
import type { ProjectStripView } from "./myQuotePage";
import { Onward } from "./icons";

export function ProjectStrip({ strip }: { strip: ProjectStripView }) {
  return (
    <CardLink
      href={strip.href}
      data-card="project"
      className="lift rise-in flex items-center gap-4 overflow-hidden rounded-panel border border-card-edge bg-card p-3.5 shadow-soft sm:p-4"
    >
      <span className="relative size-16 shrink-0 overflow-hidden rounded-2xl bg-accent sm:size-[72px]">
        {strip.photo ? (
          <Image
            src={safeImageUrl(strip.photo)}
            alt=""
            fill
            sizes="72px"
            className="object-cover transition-transform duration-[var(--duration-slow)] group-hover:scale-105"
          />
        ) : (
          <span className="grid size-full place-items-center bg-gradient-to-br from-accent to-accent-strong text-white">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7 fill-none stroke-current stroke-2">
              <path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-[15px] font-extrabold leading-snug text-ink">{strip.title}</span>
        {strip.place && <span className="truncate text-sm text-ink-muted">{strip.place}</span>}
        <span data-budget="" className="truncate text-sm font-bold text-accent">
          {strip.budget}
        </span>
        <span className="text-sm font-bold text-accent">عرض المشروع</span>
      </span>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent transition-transform duration-[var(--duration-medium)] group-hover:-translate-x-1">
        <Onward className="size-5" />
      </span>
    </CardLink>
  );
}
