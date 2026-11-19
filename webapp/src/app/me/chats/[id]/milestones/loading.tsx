// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «مراحل المشروع»'s own skeleton while the page is on its way: the page's shell with the timeline's skeleton — the same one
 * the page's Suspense draws while its read runs — and not the list's rows that `/me/loading.tsx` above would draw here first.
 * One skeleton from the press to the page, instead of the list's giving way to the timeline's.
 */
import { MilestonesPageFallback } from "@/components/milestones/MilestonesSkeleton";

export default function Loading() {
  return <MilestonesPageFallback />;
}
