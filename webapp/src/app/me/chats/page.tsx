// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myThreads } from "@/lib/data/chat";
import { displayName, otherParty } from "@/lib/models/chat";
import { partyName } from "@/components/chat/chatRoomEngine";
import { MeShell, Empty } from "@/components/me/MeShell";
import { Reveal } from "@/components/motion/Reveal";
import { BadCursorError, myThreads as inbox } from "../../../../../backend/core/src/chat.ts";

export const dynamic = "force-dynamic";

/** How many conversations a page draws: the Firebase read's limit, and J1's largest page. */
const SHOWN = 50;

/** One row of the list, from whichever sign-in this build runs. */
interface ThreadRow {
  id: string;
  name: string;
  summary: string;
  last: string;
  unread: number;
}

/** The list from Firestore, as before; null for nobody signed in. */
async function firebaseThreads(): Promise<{ rows: ThreadRow[]; next: null } | null> {
  const phone = await currentPhone();
  if (!phone) return null;
  const rows = (await myThreads(phone)).map((t) => {
    const other = otherParty(t, phone);
    return {
      id: t.id,
      name: displayName(t, other) || other,
      summary: t.projectSummary,
      last: t.lastMessageText,
      unread: t.unread[phone] ?? 0,
    };
  });
  return { rows, next: null };
}

/**
 * The same on the new backend (W-14b): the visitor's conversations, newest activity first, a pair a block has closed
 * left out, read in their own transaction (core's myThreads, the API's J1, under the conversations' row security).
 * Fifty to a page, and the next page by J1's cursor (`?cursor=`); a cursor that is not J1's starts again from the
 * first. Null for nobody signed in.
 */
async function apiThreads(cursor: string | null): Promise<{ rows: ThreadRow[]; next: string | null } | "again" | null> {
  const found = await asVisitor(async (tx) => {
    try {
      return await inbox(tx, { cursor, limit: SHOWN });
    } catch (error) {
      if (error instanceof BadCursorError) return null;
      throw error;
    }
  });
  if (!found) return null;
  if (!found.value) return "again";
  const rows = found.value.items.map((t) => ({
    id: t.id,
    name: partyName(t.otherName),
    summary: t.projectSummary,
    last: t.lastMessageText,
    unread: t.unread,
  }));
  return { rows, next: found.value.nextCursor };
}

export default async function ChatsPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const raw = (await searchParams).cursor;
  const listed =
    signInFrom(process.env) === "api"
      ? await apiThreads(typeof raw === "string" && raw !== "" ? raw : null)
      : await firebaseThreads();
  if (!listed) redirect("/login?next=%2Fme%2Fchats");
  if (listed === "again") redirect("/me/chats");
  const { rows: threads, next } = listed;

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
      {next && (
        <div className="mt-6 text-center">
          <Link href={`/me/chats?cursor=${encodeURIComponent(next)}`} className="btn btn-quiet px-5 py-2 text-sm">
            محادثات أقدم
          </Link>
        </div>
      )}
    </MeShell>
  );
}
