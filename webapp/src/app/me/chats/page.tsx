// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myThreads } from "@/lib/data/chat";
import { trades } from "@/lib/data/tradeCatalogue";
import { displayName, otherParty } from "@/lib/models/chat";
import { advertKindOf, cardPersonOf, chatCardView, chipKindOf, type CardNames, type ChatCardView } from "@/lib/models/chatCard";
import { chatsEmptyIcon, chatsEmptyText, chatsHref, chatsTabFrom, threadsQueryOf, type ChatsTab } from "@/lib/models/chatTabs";
import { MeShell, Empty } from "@/components/me/MeShell";
import { Reveal } from "@/components/motion/Reveal";
import { ChatCard, Icon } from "@/components/chat/ChatCard";
import { ChatsContractDialog } from "@/components/chat/ChatsContract";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { ChatsTabs } from "@/components/chat/ChatsTabs";
import {
  BadCursorError, chatUnreadTabs, myThreads as inbox, type Page, type Thread, type UnreadTabs,
} from "../../../../../backend/core/src/chat.ts";

export const dynamic = "force-dynamic";

/**
 * A page of one tab on the new backend: the app's (ChatStore.threadsPageSize), and the page core's card decoration was
 * planned and measured at (PLAN §5: the card's subqueries run for the 21 rows a page reads, never for the caller's others).
 */
const SHOWN = 20;

type Search = { cursor?: string | string[]; state?: string | string[]; kind?: string | string[] };

/** One row of the Firebase build's list, as it always was. */
interface FirebaseRow {
  id: string;
  name: string;
  summary: string;
  last: string;
  unread: number;
}

/** The list from Firestore, as before; null for nobody signed in. */
async function firebaseThreads(): Promise<FirebaseRow[] | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  return (await myThreads(phone)).map((t) => {
    const other = otherParty(t, phone);
    return {
      id: t.id,
      name: displayName(t, other) || other,
      summary: t.projectSummary,
      last: t.lastMessageText,
      unread: t.unread[phone] ?? 0,
    };
  });
}

/** One tab on the new backend: its cards, its next page, every tab's count, and whose they are. */
interface Listed {
  counts: UnreadTabs["tabs"];
  cards: ChatCardView[];
  next: string | null;
  /** The visitor's account, the one their own transaction was read as: what the contract dialog's box is kept under. */
  account: string;
}

/**
 * One tab on the new backend (W1 of the closed-chats plan), read in the visitor's own transaction: the tab's page from J1
 * (core's myThreads with its `state` and `kind`, under the conversations' row security, each row decorated with its card),
 * then every tab's red count from ONE J8 (core's chatUnreadTabs, the sums of the per-thread counters). The next page by J1's
 * cursor, which names its tab: a cursor that is not this tab's reads the tab from the top, and nothing is counted for it.
 * Null for nobody signed in.
 */
async function apiThreads(tab: ChatsTab, cursor: string | null): Promise<Listed | "again" | null> {
  const found = await asVisitor(async (tx) => {
    let page: Page<Thread>;
    try {
      page = await inbox(tx, { cursor, limit: SHOWN, ...threadsQueryOf(tab) });
    } catch (error) {
      if (error instanceof BadCursorError) return null;
      throw error;
    }
    const counts = await chatUnreadTabs(tx);
    return { page, counts };
  });
  if (!found) return null;
  if (!found.value) return "again";
  const { counts, page } = found.value;
  const names = await namesFor(page.items);
  const now = new Date();
  // Whose chats these are, for the contract dialog's box (kept per account, as the app keeps it): the account this
  // transaction was read as (asVisitor's, held to the sign-in's token), with no statement of the page's own.
  return {
    counts: counts.tabs, cards: page.items.map((t, i) => chatCardView(t, names[i], now)), next: page.nextCursor,
    account: found.accountId,
  };
}

/**
 * The names each card needs, from the catalogue the boards read (loaded once per process): a contractor's trades on a people
 * chat, and the catalogue not asked when no card needs it. No place: a listing's row names none since 14 Nov (the owner: the
 * name, the price and the status «are enough»). A catalogue that cannot be read names nothing: the card leaves the trades
 * out, as the app's does (ChatApi._namesFor).
 */
async function namesFor(threads: Thread[]): Promise<CardNames[]> {
  const wanted = threads.map((t) => {
    const person = chipKindOf(advertKindOf(t)) === "people" && !t.otherGone ? cardPersonOf(t.person) : null;
    return person?.contractor ? person.tradeIds : [];
  });
  const tr = wanted.some((ids) => ids.length > 0) ? trades() : null;
  return Promise.all(wanted.map(async (ids) => ({
    trades: ids.length > 0 && tr ? await tr.tradeNames(ids).catch(() => []) : [],
  })));
}

export default async function ChatsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  if (signInFrom(process.env) !== "api") return firebasePage();

  const tab = chatsTabFrom(q);
  const cursor = typeof q.cursor === "string" && q.cursor !== "" ? q.cursor : null;
  const listed = await apiThreads(tab, cursor);
  if (!listed) redirect(`/login?next=${encodeURIComponent(chatsHref(tab))}`);
  if (listed === "again") redirect(chatsHref(tab));
  const { counts, cards, next, account } = listed;

  return (
    <MeShell title="المحادثات">
      {/* «محادثتك مع المستخدم هي العقد بينكما», once, in a dialog over the chats on every tab and never inside a room (the
          owner, 16 Nov 2026; the app's 440069ff): the card that said it above the conversations is gone. */}
      <ChatsContractDialog account={account} />
      {/* The list read again, quietly, when the page is shown again (the app's ChatsPage is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      <ChatsTabs tab={tab} counts={counts} />
      <div className="mt-5">
        {cards.length === 0 ? (
          // The app's picture for the empty tab (chatsEmptyIcon) in a soft disc that sits on the block's top edge and pops
          // in after it; the block and its words are MeShell's Empty, as before.
          <div className="relative pt-9">
            <span
              aria-hidden="true"
              data-empty-mark={chatsEmptyIcon(tab)}
              className="absolute inset-x-0 top-0 z-[1] mx-auto grid size-[4.5rem] place-items-center rounded-full bg-accent-soft text-accent shadow-[var(--shadow-ring)] ring-8 ring-surface transition-[opacity,scale] delay-[var(--duration-fast)] duration-[var(--duration-deliberate)] ease-[var(--ease-pop)] starting:scale-50 starting:opacity-0 motion-reduce:delay-0"
            >
              <Icon name={chatsEmptyIcon(tab)} size={30} />
            </span>
            <Empty text={chatsEmptyText(tab)} />
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {cards.map((card, i) => (
              <li key={card.id}>
                <Reveal index={i % 6}>
                  <ChatCard view={card} />
                </Reveal>
              </li>
            ))}
          </ul>
        )}
      </div>
      {next && (
        <div className="mt-6 text-center">
          <Link href={chatsHref(tab, next)} className="btn btn-quiet px-5 py-2 text-sm">
            محادثات أقدم
          </Link>
        </div>
      )}
    </MeShell>
  );
}

/** The Firebase build's page, as it was: one list, no tabs. */
async function firebasePage() {
  const threads = await firebaseThreads();
  if (!threads) redirect("/login?next=%2Fme%2Fchats");

  return (
    <MeShell title="المحادثات">
      {threads.length === 0 ? (
        <Empty
          text="لا توجد محادثات"
          cta={
            <Link href="/contractors" className="btn btn-primary">
              تصفح المقاولين وابدأ محادثة
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {threads.map((t, i) => (
            <li key={t.id}>
              <Reveal index={i % 6}>
                <Link
                  href={`/me/chats/${encodeURIComponent(t.id)}`}
                  className="card lift flex items-center gap-4 p-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold">{t.name}</p>
                    {t.summary && (
                      <p className="truncate text-xs text-ink-faint">
                        {t.summary}
                      </p>
                    )}
                    <p className="mt-0.5 truncate text-sm text-ink-muted">
                      {t.last}
                    </p>
                  </div>
                  {t.unread > 0 && (
                    <span className="grid min-w-6 shrink-0 place-items-center rounded-full bg-accent px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">
                      {t.unread}
                    </span>
                  )}
                </Link>
              </Reveal>
            </li>
          ))}
        </ul>
      )}
    </MeShell>
  );
}
