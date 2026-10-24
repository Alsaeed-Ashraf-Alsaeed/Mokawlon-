// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myNotifications } from "@/lib/data/me";
import { viewFromCore, viewFromFirestoreRow, type NotificationView } from "@/lib/models/notification";
import { NotificationList } from "@/components/me/NotificationList";
import { MeShell, Empty } from "@/components/me/MeShell";
import { myNotifications as inbox } from "../../../../../backend/core/src/notifications.ts";

export const dynamic = "force-dynamic";

/** How many of the newest the page draws: the Firebase read's limit, and K1's largest page. */
const SHOWN = 50;

/** The inbox from Firestore, as before; null for nobody signed in. */
async function firebaseNotifications(): Promise<NotificationView[] | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  return (await myNotifications(phone)).map(viewFromFirestoreRow);
}

/**
 * The same on the new backend (W-2y): the visitor's newest notifications, read in their own transaction (core's
 * myNotifications, the API's K1, under the inbox's row security), each pointed at its page by the row's id. Null for
 * nobody signed in.
 */
async function apiNotifications(): Promise<NotificationView[] | null> {
  const found = await asVisitor((tx) => inbox(tx, { limit: SHOWN }));
  return found && found.value.items.map(viewFromCore);
}

export default async function NotificationsPage() {
  const rows = signInFrom(process.env) === "api" ? await apiNotifications() : await firebaseNotifications();
  if (!rows) redirect("/login?next=%2Fme%2Fnotifications");

  return (
    <MeShell title="الإشعارات">
      {rows.length === 0 ? (
        <Empty text="لا توجد إشعارات" />
      ) : (
        <NotificationList initial={rows} />
      )}
    </MeShell>
  );
}
