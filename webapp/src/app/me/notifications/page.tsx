// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myNotifications } from "@/lib/data/me";
import { NotificationList } from "@/components/me/NotificationList";
import { MeShell, Empty } from "@/components/me/MeShell";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const phone = await currentPhone();
  if (!phone) redirect("/login?next=%2Fme%2Fnotifications");

  const rows = await myNotifications(phone);

  return (
    <MeShell title="الإشعارات">
      {rows.length === 0 ? (
        <Empty text="لا توجد إشعارات" />
      ) : (
        <NotificationList phone={phone} initial={rows} />
      )}
    </MeShell>
  );
}
