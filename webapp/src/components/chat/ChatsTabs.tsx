// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import {
  CHATS_KIND_LABEL, CHATS_STATE_HINT, CHATS_STATE_LABEL, CHATS_STATES, chatsHref, chipsOf, countLabel, tabCount,
  type ChatsState, type ChatsTab,
} from "@/lib/models/chatTabs";
import type { UnreadTabs } from "../../../../backend/core/src/chat.ts";
import { Icon } from "./ChatCard";

/** Each top tab's mark, the app's (chats_page.dart's `_topIcon`): a conversation going on, a deal made, a lock. */
const TOP_ICON: Readonly<Record<ChatsState, "forum" | "handshake" | "lock">> = { open: "forum", agreed: "handshake", readOnly: "lock" };

/**
 * What the tab shown holds, then «نشطة | مكتملة | مغلقة» and the chips under the top tab shown, as LINKS (the app's
 * chats_page.dart: `_hint`, `_topTabs`, `_chipsRow`). The hint is a small grey line above the top tabs, the app's words for the
 * tab shown (the owner, 14 Nov 2026: «a small hint so to tell the user what each means», «more smaller and descriptive»). Each
 * tab has its red unread count from J8, the top tabs' beside the word and the chips' on the chip's corner, «99+» above 99 and
 * nothing at 0. A top tab opens its own «الكل»: a link carries no memory of the chip it was left on. The chips WRAP where the
 * app's row scrolls: a page drawn on the server cannot scroll the chosen chip into view, and a chip half off a phone's edge
 * would be chosen and unseen. A tab and a chip give under a press, and a red count pops in where it lands.
 */
export function ChatsTabs({ tab, counts }: { tab: ChatsTab; counts: UnreadTabs["tabs"] | null }) {
  return (
    <div>
      <p data-hint={tab.state} aria-live="polite" className="mb-2 flex items-start gap-1.5 px-1 text-[11.5px] leading-5 text-ink-muted">
        <span data-mark="info" className="mt-[3px] inline-flex shrink-0 text-ink-faint"><Icon name="info" size={13} /></span>
        <span>{CHATS_STATE_HINT[tab.state]}</span>
      </p>
      <nav aria-label="المحادثات" className="grid grid-cols-3 gap-1 rounded-xl bg-tint/35 p-1">
        {CHATS_STATES.map((state) => {
          const on = state === tab.state;
          const count = countLabel(tabCount(counts, { state, kind: "all" }));
          return (
            <Link
              key={state}
              href={chatsHref({ state, kind: "all" })}
              spinner={false}
              aria-current={on ? "page" : undefined}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[15px] max-sm:min-h-11 transition-[color,background-color,border-color,box-shadow,scale] duration-fast active:scale-[0.96] motion-reduce:active:scale-100 ${
                on ? "bg-white font-bold text-accent shadow-soft" : "font-semibold text-ink-muted hover:text-ink"
              }`}
            >
              <span data-mark={TOP_ICON[state]} className="inline-flex shrink-0"><Icon name={TOP_ICON[state]} size={16} /></span>
              {CHATS_STATE_LABEL[state]}
              {count && <CountPill count={count} />}
            </Link>
          );
        })}
      </nav>

      <nav aria-label={CHATS_STATE_LABEL[tab.state]} className="mt-1 flex flex-wrap gap-x-1.5 gap-y-3 pt-3">
        {chipsOf(tab.state).map((kind) => {
          const on = kind === tab.kind;
          const count = countLabel(tabCount(counts, { state: tab.state, kind }));
          return (
            <Link
              key={kind}
              href={chatsHref({ state: tab.state, kind })}
              spinner={false}
              aria-current={on ? "true" : undefined}
              className={`relative shrink-0 rounded-full px-3 py-1.5 text-[13px] before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-[''] transition-[color,background-color,border-color,box-shadow,scale] duration-fast active:scale-[0.96] motion-reduce:active:scale-100 ${
                on
                  ? "bg-accent font-bold text-white"
                  : "border border-line bg-surface font-semibold text-ink hover:border-accent/50 hover:text-accent"
              }`}
            >
              {CHATS_KIND_LABEL[kind]}
              {count && (
                <span className="absolute -end-1.5 -top-2 min-w-[18px] rounded-full border-2 border-white bg-[#E53935] px-1 text-center text-[10px] font-bold leading-[14px] text-white transition-[opacity,scale] duration-[var(--duration-medium)] ease-[var(--ease-pop)] starting:scale-50 starting:opacity-0" dir="ltr">
                  {count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/** The red count, the app's (Colors.red.shade600, white and bold); a numeral kept left to right, so «99+» never reads «+99». */
function CountPill({ count }: { count: string }) {
  return (
    <span className="rounded-full bg-[#E53935] px-1.5 text-[11px] font-bold leading-[18px] text-white transition-[opacity,scale] duration-[var(--duration-medium)] ease-[var(--ease-pop)] starting:scale-50 starting:opacity-0" dir="ltr">
      {count}
    </span>
  );
}
