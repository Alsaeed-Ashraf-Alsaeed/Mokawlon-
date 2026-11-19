// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myNotifications } from "@/lib/data/me";
import { viewFromCore, viewFromFirestoreRow, type NotificationView } from "@/lib/models/notification";
import { NotificationList } from "@/components/me/NotificationList";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { MeShell, Empty } from "@/components/me/MeShell";
import { BadCursorError, myNotifications as inbox, standingOf, targetStandings } from "../../../../../backend/core/src/notifications.ts";
import { moderatorStanding } from "../../../../../backend/core/src/me.ts";

export const dynamic = "force-dynamic";

/** How many of the newest the page draws: the Firebase read's limit, and K1's largest page. */
const SHOWN = 50;

/** A page of the inbox, and the cursor for the next; null after the last, and always on Firebase, which pages none. */
type Listed = { rows: NotificationView[]; next: string | null };

/** The inbox from Firestore, as before; null for nobody signed in. */
async function firebaseNotifications(): Promise<Listed | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  return { rows: (await myNotifications(phone)).map(viewFromFirestoreRow), next: null };
}

/**
 * The same on the new backend (W-2y): the visitor's newest notifications, read in their own transaction (core's
 * myNotifications, the API's K1, under the inbox's row security), each pointed at its page by the row's id. The next
 * page by K1's own cursor (`?cursor=`, MINE-SET), as /me/properties pages (MINE-CURSOR). Null for nobody signed in.
 */
async function apiNotifications(cursor: string | null): Promise<Listed | "again" | null> {
  const found = await asVisitor(async (tx) => {
    try {
      const page = await inbox(tx, { cursor, limit: SHOWN });
      // Where each row's target stands for this visitor, in one more read for the page (NOTIFICATION TAPS), and whether
      // they are a listed moderator, whose queue opens a target they cannot read here.
      return { ...page, standings: await targetStandings(tx, page.items), moderator: (await moderatorStanding(tx)) !== "none" };
    } catch (error) {
      if (error instanceof BadCursorError) return null;
      throw error;
    }
  });
  if (!found) return null;
  // A cursor that is not the inbox's, or one past rows since removed, starts again from the first page.
  if (!found.value || (cursor !== null && found.value.items.length === 0)) return "again";
  const { standings, moderator } = found.value;
  return { rows: found.value.items.map((n) => viewFromCore(n, { standing: standingOf(standings, n), moderator })), next: found.value.nextCursor };
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[]; gone?: string | string[] }> }) {
  const asked = await searchParams;
  const raw = asked.cursor;
  // A project's notice whose door found nothing to open (/me/notifications/project/[id]): said on its row, as the app's toast.
  const gone = typeof asked.gone === "string" && asked.gone !== "" ? asked.gone : null;
  const cursor = typeof raw === "string" && raw !== "" ? raw : null;
  const listed = signInFrom(process.env) === "api" ? await apiNotifications(cursor) : await firebaseNotifications();
  if (!listed) redirect("/login?next=%2Fme%2Fnotifications");
  if (listed === "again") redirect("/me/notifications");
  const { rows, next } = listed;

  return (
    <MeShell title="الإشعارات">
      {/* Read again, quietly, when the page is shown again: the tab back in view, a back-forward return, a return inside the
          site (the app's notifications page is ReadsAgainWhenShown). Its server read runs again and the list takes its rows. */}
      <ReadsAgainWhenShown />
      {rows.length === 0 ? (
        <Empty text="لا توجد إشعارات" />
      ) : (
        // Keyed by the page: the list holds its rows in state, which a client navigation to the next page would keep.
        <NotificationList key={cursor ?? ""} initial={rows} gone={gone} />
      )}
      {next && (
        <div className="mt-6 text-center">
          <Link href={`/me/notifications?cursor=${encodeURIComponent(next)}`} className="btn btn-quiet px-5 py-2 text-sm">
            إشعارات أقدم
          </Link>
        </div>
      )}
    </MeShell>
  );
}
