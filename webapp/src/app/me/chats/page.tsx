// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myThreads } from "@/lib/data/chat";
import { places } from "@/lib/data/placeCatalogue";
import { trades } from "@/lib/data/tradeCatalogue";
import { displayName, otherParty } from "@/lib/models/chat";
import {
  advertKindOf, cardAboutOf, cardPersonOf, chatCardView, chipKindOf, placeIdsOf, type CardNames, type ChatCardView,
} from "@/lib/models/chatCard";
import { chatsEmptyText, chatsHref, chatsTabFrom, threadsQueryOf, type ChatsTab } from "@/lib/models/chatTabs";
import { MeShell, Empty } from "@/components/me/MeShell";
import { Reveal } from "@/components/motion/Reveal";
import { ChatCard } from "@/components/chat/ChatCard";
import { ChatsContract } from "@/components/chat/ChatsContract";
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

/** One tab on the new backend: its cards, its next page, and every tab's count. */
interface Listed {
  counts: UnreadTabs["tabs"];
  cards: ChatCardView[];
  next: string | null;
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
    return { page, counts: await chatUnreadTabs(tx) };
  });
  if (!found) return null;
  if (!found.value) return "again";
  const { counts, page } = found.value;
  const names = await namesFor(page.items);
  const now = new Date();
  return { counts: counts.tabs, cards: page.items.map((t, i) => chatCardView(t, names[i], now)), next: page.nextCursor };
}

/**
 * The names each card needs, from the catalogues the boards read (loaded once per process): a place only where a card names
 * one, a person's trades only where they have some, and neither catalogue asked when no card needs it. A catalogue that
 * cannot be read names nothing: the card leaves those names out, as the app's does (ChatApi._namesFor).
 */
async function namesFor(threads: Thread[]): Promise<CardNames[]> {
  const wanted = threads.map((t) => {
    const advert = advertKindOf(t);
    const person = chipKindOf(advert) === "people" && !t.otherGone ? cardPersonOf(t.person) : null;
    return { place: placeIdsOf(cardAboutOf(advert, t.about)), tradeIds: person?.contractor ? person.tradeIds : [] };
  });
  const pl = wanted.some((w) => w.place !== null) ? places() : null;
  const tr = wanted.some((w) => w.tradeIds.length > 0) ? trades() : null;
  return Promise.all(wanted.map(async (w) => {
    const [place, labels] = await Promise.all([
      w.place && pl ? pl.cardPlaceNames(w.place).catch(() => null) : null,
      w.tradeIds.length > 0 && tr ? tr.tradeNames(w.tradeIds).catch(() => []) : [],
    ]);
    return { city: place?.city ?? "", district: place?.district ?? "", trades: labels };
  }));
}

export default async function ChatsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  if (signInFrom(process.env) !== "api") return firebasePage();

  const tab = chatsTabFrom(q);
  const cursor = typeof q.cursor === "string" && q.cursor !== "" ? q.cursor : null;
  const listed = await apiThreads(tab, cursor);
  if (!listed) redirect(`/login?next=${encodeURIComponent(chatsHref(tab))}`);
  if (listed === "again") redirect(chatsHref(tab));
  const { counts, cards, next } = listed;

  return (
    <MeShell title="المحادثات">
      {/* The contract line, at the top of the page on every tab and never inside a room, as the app's (W3). */}
      <ChatsContract />
      <ChatsTabs tab={tab} counts={counts} />
      <div className="mt-5">
        {cards.length === 0 ? (
          <Empty text={chatsEmptyText(tab)} />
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
