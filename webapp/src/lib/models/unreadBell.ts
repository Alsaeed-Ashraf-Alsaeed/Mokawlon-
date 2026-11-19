// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

// THE BELL'S UNREAD COUNT: the site half of mobile-app/lib/ui/widgets/notifications/notifications_bell.dart (the bell at the top
// of «حسابي», profile_page.dart, and `NotificationsUnreadBadge` on the «الإشعارات» tab, home_page.dart) over the count the app
// asks of the API, K2 (notifications_inbox.dart `NotificationsApi.recount`). The words, the cap and the muted types are the
// app's; what is pure lives here, and the bell (components/me/notifications/NotificationsBell.tsx) draws it.
import type { ApiResult } from "@/lib/api/wire";
import { allowsType, type NotificationChannel } from "@/lib/prefs";

/** notifications_inbox.dart `NotificationsInbox.unreadBadgeCap`: the count stops here and the bell says `20+` beyond it. */
export const UNREAD_BADGE_CAP = 20;

/** The bell's words, notifications_bell.dart: its name, and its name with the count while something is unread. */
export const BELL_NAME = "الإشعارات";
export const BELL_UNREAD = "غير مقروء";

/**
 * notification_model.dart's `NotificationType`, in the enum's order: the names K2's `muted=` takes (core's NOTIFICATION_TYPES,
 * the database's `notification_type`; unreadBell.test.ts holds all three equal).
 */
export const NOTICE_TYPES = [
  "newRating", "newComment", "serviceRequested", "matchingProject", "goodInterest", "applicationUpdate",
  "requestUpdate", "contactRequest", "newMessage", "sponsoredAdUpdate", "propertyUpdate", "listingUpdate", "system",
  "dealProposed", "dealConfirmed", "dealDeclined", "propertyRated", "moderation", "projectMilestone",
] as const;

/** The app's `UnreadSnapshot.counted`: how many, saturating at the cap, and whether there are more. */
export interface UnreadBadge {
  count: number;
  capped: boolean;
}

/** Nothing unread: the bell with no badge. */
export const NO_UNREAD: UnreadBadge = { count: 0, capped: false };

/**
 * K2's answer as the app reads it (`recount`): `count` a number or 0, `capped` true only when the server says so, and a capped
 * count saturating at twenty (K2 counts to twenty-one to know there are more). Null for an answer that is not the envelope.
 */
export function badgeFromJson(json: unknown): UnreadBadge | null {
  if (typeof json !== "object" || json === null) return null;
  const raw = (json as { count?: unknown }).count;
  const count = typeof raw === "number" && Number.isFinite(raw) ? Math.trunc(raw) : 0;
  const capped = (json as { capped?: unknown }).capped === true;
  return { count: capped && count > UNREAD_BADGE_CAP ? UNREAD_BADGE_CAP : count, capped };
}

/** The badge's figure: `20+` past the cap, the count otherwise (always drawn left to right: «20+», never «+20»). */
export const bellBadgeText = (badge: UnreadBadge): string => (badge.capped ? `${UNREAD_BADGE_CAP}+` : `${badge.count}`);

/** The bell's name for a screen reader (its `Semantics` label): «الإشعارات، 3 غير مقروء», or «الإشعارات» with nothing unread. */
export const bellLabel = (badge: UnreadBadge): string =>
  badge.count > 0 ? `${BELL_NAME}، ${badge.count} ${BELL_UNREAD}` : BELL_NAME;

/**
 * The types muted in this browser, each once and in the enum's order: what the cubit tells the inbox (`_tellMuted`, every type
 * `NotificationPrefs.allows` refuses) and `recount` sends comma-joined. The site's switches are the same channels
 * (`@/lib/prefs`, `channelFor`), so the count leaves out exactly the rows the inbox hides; the two channels nobody may switch off
 * never are.
 */
export const mutedTypes = (muted: ReadonlySet<NotificationChannel>): string[] =>
  NOTICE_TYPES.filter((type) => !allowsType(type, muted as Set<NotificationChannel>));

/** The read the store asks: K2 with the muted types. */
export interface BellDoors {
  read(muted: readonly string[]): Promise<ApiResult<unknown>>;
}

/** Two returns closer than this are one (ReadsAgainWhenShown's QUIET_MS): two bells on a page hear one return once. */
export const BELL_QUIET_MS = 1500;

/**
 * The site's one count, shared by every bell drawn (the app's one `NotificationsCubit`: «dropping several of these on different
 * screens costs nothing extra»). Read once per page shown, whichever bell on it asks first; again when the page is shown again
 * (`returned`), after the visitor's own mark, «تحديد الكل كمقروء» or delete (`afterOwnMark`, as the cubit recounts once the server
 * took each), and when this browser's muted types moved (`mutedMoved`, the cubit's `_tellMuted`). An answer overtaken by a later
 * ask is dropped (`_asked`). A count that could not be read leaves the last one drawn (never silently zeroed); a refused sign-in
 * draws none. Nothing is polled.
 */
export class UnreadBellStore {
  private readonly doors: BellDoors;
  private readonly muted: () => readonly string[];
  private readonly now: () => number;
  private snap: UnreadBadge | null = null;
  private asked = 0;
  private shownPath: string | null = null;
  private mutedAsked: string | null = null;
  private lastReturn = Number.NEGATIVE_INFINITY;
  private readonly listeners = new Set<() => void>();

  constructor(doors: BellDoors, muted: () => readonly string[], now: () => number = () => Date.now()) {
    this.doors = doors;
    this.muted = muted;
    this.now = now;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** What the bells draw: null before the first answer and for nobody signed in. */
  readonly getSnapshot = (): UnreadBadge | null => this.snap;

  private set(next: UnreadBadge | null): void {
    if (next === this.snap) return;
    if (next !== null && this.snap !== null && next.count === this.snap.count && next.capped === this.snap.capped) return;
    this.snap = next;
    for (const listener of this.listeners) listener();
  }

  /** A page shown at `path`, to a signed-in visitor: one read for it, whichever bell on it asks first. */
  pageShown(path: string): void {
    if (path === this.shownPath) return;
    this.shownPath = path;
    void this.ask();
  }

  /** The page shown again (the tab back in view, a back-forward restore): one read for one return, however many bells heard it. */
  returned(): void {
    if (this.shownPath === null) return;
    const at = this.now();
    if (at - this.lastReturn < BELL_QUIET_MS) return;
    this.lastReturn = at;
    void this.ask();
  }

  /** The visitor's own mark, mark-all or delete, once the server took it: asked again, while a bell is shown. */
  afterOwnMark(): void {
    if (this.shownPath !== null) void this.ask();
  }

  /** This browser's switches moved: asked again only when the muted types it was last asked with did. */
  mutedMoved(): void {
    if (this.mutedAsked === null || this.muted().join(",") === this.mutedAsked) return;
    void this.ask();
  }

  /** Signed out, or another account: nothing drawn, an answer out dropped, and the next sign-in reads again. */
  clear(): void {
    this.asked++;
    this.shownPath = null;
    this.mutedAsked = null;
    this.set(null);
  }

  /** K2, now. */
  async ask(): Promise<void> {
    const asked = ++this.asked;
    const muted = this.muted();
    this.mutedAsked = muted.join(",");
    let res: ApiResult<unknown>;
    try {
      res = await this.doors.read(muted);
    } catch {
      return;
    }
    if (asked !== this.asked) return;
    if (res.ok) {
      const badge = badgeFromJson(res.data);
      if (badge !== null) this.set(badge);
    } else if (res.status === 401) {
      this.set(null);
    }
  }
}

/** easeOutCubic (motion.ts `EASE.enter`, the curve CountUp counts with): the figure shown at `p` (0..1) of a count from `from` to `to`. */
export const countStep = (from: number, to: number, p: number): number =>
  Math.round(from + (to - from) * (1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3)));

/**
 * How the bell moves when its count changes (BRIEF «A fantastic 2026 website», motion.ts): the figure counts from the last one to
 * the new, the badge pops, and the bell rings once when the count went up. Under reduced motion none of it: the new figure at once,
 * and the badge only fades in (SPRING's rule: an opacity tween of FAST).
 */
export function bellMotion(reduced: boolean, from: number, to: number): { countUp: boolean; ring: boolean; pop: boolean } {
  if (reduced) return { countUp: false, ring: false, pop: false };
  return { countUp: from !== to, ring: to > from, pop: from !== to };
}

/**
 * Whether «تحديد الكل كمقروء» has anything to do: the cubit's `hasUnread`, «unreadCount > 0 || notifications.any(!read)» — the
 * bell's count, which also covers an unread row on a page not drawn yet, or an unread row the list holds (it holds no muted one).
 */
export const inboxHasUnread = (bell: UnreadBadge | null, rows: readonly { read: boolean }[]): boolean =>
  (bell?.count ?? 0) > 0 || rows.some((n) => !n.read);
