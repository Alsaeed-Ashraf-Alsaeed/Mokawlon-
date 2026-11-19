// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { MeShell } from "@/components/me/MeShell";

/**
 * The inbox's shell, held above its states: the rows (page.tsx), the skeleton while they come (loading.tsx) and a first page
 * that failed (error.tsx) all sit under «الإشعارات», as the app's page keeps its bar over each of them, and the header is
 * drawn once rather than again as the skeleton gives way to the rows. A group, `(inbox)`, so a project's notice door beside it
 * (../project/[id]) is under none of the three: a tap on such a row keeps the inbox in view while the door reads, where a
 * skeleton of the inbox would flash.
 */
export default function InboxLayout({ children }: { children: React.ReactNode }) {
  return <MeShell title="الإشعارات">{children}</MeShell>;
}
