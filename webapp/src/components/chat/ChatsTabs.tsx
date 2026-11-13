// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import {
  CHATS_KIND_LABEL, CHATS_STATE_LABEL, CHATS_STATES, chatsHref, chipsOf, countLabel, tabCount,
  type ChatsTab,
} from "@/lib/models/chatTabs";
import type { UnreadTabs } from "../../../../backend/core/src/chat.ts";

/**
 * «مفتوحة | مغلقة» and the chips under the top tab shown, as LINKS (the app's chats_page.dart: `_topTabs`, `_chipsRow`): each
 * with its red unread count from J8, the top tabs' beside the word and the chips' on the chip's corner, «99+» above 99 and
 * nothing at 0. A top tab opens its own «الكل»: a link carries no memory of the chip it was left on. The chips WRAP where
 * the app's row scrolls: a page drawn on the server cannot scroll the chosen chip into view, and a chip half off a phone's
 * edge would be chosen and unseen.
 */
export function ChatsTabs({ tab, counts }: { tab: ChatsTab; counts: UnreadTabs["tabs"] | null }) {
  return (
    <div>
      <nav aria-label="المحادثات" className="grid grid-cols-2 gap-1 rounded-xl bg-tint/35 p-1">
        {CHATS_STATES.map((state) => {
          const on = state === tab.state;
          const count = countLabel(tabCount(counts, { state, kind: "all" }));
          return (
            <Link
              key={state}
              href={chatsHref({ state, kind: "all" })}
              spinner={false}
              aria-current={on ? "page" : undefined}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-[15px] transition-colors duration-fast ${
                on ? "bg-white font-bold text-accent shadow-soft" : "font-semibold text-ink-muted hover:text-ink"
              }`}
            >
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
              className={`relative shrink-0 rounded-full px-3 py-1.5 text-[13px] transition-colors duration-fast ${
                on
                  ? "bg-accent font-bold text-white"
                  : "border border-line bg-surface font-semibold text-ink hover:border-accent/50 hover:text-accent"
              }`}
            >
              {CHATS_KIND_LABEL[kind]}
              {count && (
                <span className="absolute -end-1.5 -top-2 min-w-[18px] rounded-full border-2 border-white bg-[#E53935] px-1 text-center text-[10px] font-bold leading-[14px] text-white" dir="ltr">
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
    <span className="rounded-full bg-[#E53935] px-1.5 text-[11px] font-bold leading-[18px] text-white" dir="ltr">
      {count}
    </span>
  );
}
