// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { InboxSkeleton } from "@/components/me/notifications/NoticeSkeletons";

/**
 * The first page while it loads (notifications_page.dart: `SkeletonList(count: 7, itemHeight: 76.h)`), seven rows shaped like
 * the notices that replace them, inside the inbox's shell — not the account's generic rows that `/me/loading.tsx` draws.
 */
export default function Loading() {
  return <InboxSkeleton />;
}
