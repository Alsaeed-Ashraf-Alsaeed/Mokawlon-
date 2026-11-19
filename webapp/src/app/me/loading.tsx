// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { PageSkeleton } from "@/components/PageSkeleton";

export default function Loading() {
  return <PageSkeleton variant="list" rows={5} />;
}
