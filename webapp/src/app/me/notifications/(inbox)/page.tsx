// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myNotifications } from "@/lib/data/me";
import { viewFromCore, viewFromFirestoreRow, type NotificationView } from "@/lib/models/notification";
import type { NoticePage } from "@/lib/models/noticePages";
import { NotificationList } from "@/components/me/NotificationList";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { InboxMessage } from "@/components/me/notifications/InboxMessage";
import { NOTICE_COPY } from "@/lib/models/noticeActions";
import { BadCursorError, myNotifications as inbox, standingOf, targetStandings } from "../../../../../../backend/core/src/notifications.ts";
import { moderatorStanding } from "../../../../../../backend/core/src/me.ts";

export const dynamic = "force-dynamic";

/** How many each page of the inbox draws, the first and every older one: the Firebase read's limit, and K1's largest page. */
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
 * The same on the new backend (W-2y): a page of the visitor's notifications, newest first, read in their own transaction
 * (core's myNotifications, the API's K1, under the inbox's row security), each pointed at its page by the row's id; the first
 * page with no cursor, an older one by K1's own cursor (MINE-SET). Null for nobody signed in; "bad_cursor" for a cursor that
 * is not K1's.
 */
async function apiNotifications(cursor: string | null): Promise<Listed | "bad_cursor" | null> {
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
  if (!found.value) return "bad_cursor";
  const { standings, moderator } = found.value;
  return { rows: found.value.items.map((n) => viewFromCore(n, { standing: standingOf(standings, n), moderator })), next: found.value.nextCursor };
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ gone?: string | string[] }> }) {
  const asked = await searchParams;
  // A project's notice whose door found nothing to open (/me/notifications/project/[id]): said on its row, as the app's toast.
  const gone = typeof asked.gone === "string" && asked.gone !== "" ? asked.gone : null;
  const api = signInFrom(process.env) === "api";

  /**
   * The page after `cursor`, as the list's end comes near (the app's `loadMore`): the same read as the first page's, so its rows
   * are pointed as theirs are, in the visitor's own transaction. A Server Function can be called by anyone who can post to
   * this page, so it asks for the sign-in itself and takes only a string; what fails comes back as the code the list words as
   * the app's footer does (`arabicNotificationsError`). On Firebase there is no older page: its read is the newest fifty. It
   * closes over nothing of the render: the cursor is its one input.
   */
  async function olderNotices(cursor: unknown): Promise<NoticePage> {
    "use server";
    if (signInFrom(process.env) !== "api") return { rows: [], next: null };
    if (typeof cursor !== "string" || cursor === "") return { failed: "bad_cursor" };
    try {
      const page = await apiNotifications(cursor);
      if (page === null) return { failed: "unauthenticated" };
      if (page === "bad_cursor") return { failed: "bad_cursor" };
      return page;
    } catch (error) {
      console.error("inbox: an older page failed", error);
      return { failed: "internal" };
    }
  }

  // The first page; older ones follow under it as the reader nears its end. A cursor in the address is not read: the
  // site's link to the next page, which carried one, gave way to the app's scroll.
  const listed = api ? await apiNotifications(null) : await firebaseNotifications();
  if (!listed || listed === "bad_cursor") redirect("/login?next=%2Fme%2Fnotifications");
  const { rows, next } = listed;

  // Inside the inbox's shell, which its group's layout draws, so the skeleton before this page (loading.tsx) and a first page
  // that failed (error.tsx) sit under the same header as the rows.
  return (
    <>
      {/* Read again, quietly, when the page is shown again: the tab back in view, a back-forward return, a return inside the
          site (the app's notifications page is ReadsAgainWhenShown). Its server read runs again, and the list takes its rows
          and pages on from its cursor. */}
      <ReadsAgainWhenShown />
      {rows.length === 0 ? (
        // notifications_page.dart: nothing received is `_NotificationsMessage(icon: Icons.notifications_off_outlined,
        // message: 'لا توجد إشعارات')`, with no retry: the placeholder's neutral tone.
        <InboxMessage glyph="notifications_off_outlined" message={NOTICE_COPY.empty} />
      ) : (
        <NotificationList initial={rows} gone={gone} next={next} {...(api ? { more: olderNotices } : {})} />
      )}
    </>
  );
}
