// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Chat threads, read on the server for the first paint.
 *
 * The list arrives rendered and the client then attaches a live listener, so a
 * conversation is readable before any JavaScript has run and updates once it
 * has. Reading with the Admin SDK is safe here in the narrow sense that
 * `chats/{chatId}` is `allow read: if true` — but a thread id is two phone
 * numbers, so it is guessable, and that is exactly why every function below
 * takes the caller's phone from the session and filters on `participants`
 * rather than trusting an id from a URL.
 */
import { adminDb } from "@/lib/firebase/admin";
import { threadFromJson, otherParty, type ChatThread } from "@/lib/models/chat";
import { blockedSet, isBlocked } from "@/lib/data/blocked";

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

/**
 * The caller's conversations, minus anyone they have blocked.
 *
 * The block filter is applied *here* rather than in the page, because
 * `/me/blocked` promises "ولا تصلك رسائلها" — their messages do not reach you —
 * and a promise kept in one caller and forgotten in the next is not kept. It is
 * a post-filter for the reason `blocked.ts` explains: no Firestore query can
 * express "not in this other collection", and no rule can either.
 *
 * Fetched over-limit so blocking somebody does not shorten the inbox: filtering
 * 50 rows down to 43 and calling it a page would quietly hide seven
 * conversations that are not blocked at all.
 */
export async function myThreads(phone: string, limit = 50): Promise<ChatThread[]> {
  if (!configured()) return [];
  const [snap, blocked] = await Promise.all([
    adminDb()
      .collection("chats")
      .where("participants", "array-contains", phone)
      .orderBy("lastMessageAt", "desc")
      .limit(limit * 2)
      .get(),
    blockedSet(phone),
  ]);

  const threads = snap.docs.map((d) =>
    threadFromJson(d.data() as Record<string, unknown>, d.id),
  );
  if (blocked.size === 0) return threads.slice(0, limit);

  return threads
    .filter((t) => !isBlocked(blocked, otherParty(t, phone)))
    .slice(0, limit);
}

/**
 * One thread, but only if the caller is in it.
 *
 * The membership check is the point. A thread id is derivable from two phone
 * numbers, so without this anyone could read any conversation by constructing
 * the id — the rules cannot express "only a participant may read" for the same
 * reason they could not before sign-in existed, so the check lives here.
 */
export async function myThread(
  phone: string,
  chatId: string,
): Promise<ChatThread | null> {
  if (!configured()) return null;
  const doc = await adminDb().collection("chats").doc(chatId).get();
  if (!doc.exists) return null;
  const thread = threadFromJson(doc.data() as Record<string, unknown>, doc.id);
  const digits = (s: string) => s.replace(/\D/g, "");
  if (!thread.participants.some((p) => digits(p) === digits(phone))) return null;

  // A blocked conversation is gone, not merely absent from the list. Filtering
  // only `myThreads` would leave the thread reachable by URL — and it is a URL
  // the reader has already visited, so it is in their own history.
  const blocked = await blockedSet(phone);
  if (isBlocked(blocked, otherParty(thread, phone))) return null;

  return thread;
}

export async function totalUnread(phone: string): Promise<number> {
  if (!configured()) return 0;
  try {
    const threads = await myThreads(phone);
    return threads.reduce((n, t) => n + (t.unread[phone] ?? 0), 0);
  } catch {
    return 0;
  }
}
