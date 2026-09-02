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
import { threadFromJson, type ChatThread } from "@/lib/models/chat";

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

export async function myThreads(phone: string): Promise<ChatThread[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("chats")
    .where("participants", "array-contains", phone)
    .orderBy("lastMessageAt", "desc")
    .limit(50)
    .get();
  return snap.docs.map((d) =>
    threadFromJson(d.data() as Record<string, unknown>, d.id),
  );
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
  return thread.participants.some((p) => digits(p) === digits(phone))
    ? thread
    : null;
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
