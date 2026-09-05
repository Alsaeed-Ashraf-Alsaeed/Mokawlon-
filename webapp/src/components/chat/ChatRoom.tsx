"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { messageFromJson, messagePayload, type ChatMessage } from "@/lib/models/chat";
import { ACCEPTED, uploadPublicImage } from "@/lib/uploadImage";
import { safeImageUrl } from "@/lib/safe";

/** Mirrors `ChatFirestore.imagePreviewText`. KEEP THE TWO IN SYNC — the push
 *  notification body is built from the same string on the server side. */
const IMAGE_PREVIEW = "📷 صورة";

/** Messages per open. KEEP IN SYNC with the server's `limit(50)` in
 *  `me/chats/[id]/page.tsx`. */
const MESSAGE_WINDOW = 50;

/**
 * Pinned to Riyadh, never to the runtime's own zone.
 *
 * This component is server-rendered for the first paint and then hydrated, and
 * the two runtimes do not share a clock: Vercel runs UTC, a Saudi visitor's
 * browser runs Asia/Riyadh. Leaving the zone unset renders every timestamp
 * three hours apart in the HTML and after hydration — a React hydration
 * mismatch, and, for the moments before it resolves, a conversation that claims
 * to have happened three hours ago. `riyadhStamp` made this same call for the
 * same reason: a browser is not a Saudi phone, so say which clock is meant.
 */
const MESSAGE_TIME = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", {
  timeStyle: "short",
  timeZone: "Asia/Riyadh",
});

/**
 * A conversation.
 *
 * Messages arrive through `onSnapshot`, which is the one place on this site
 * that genuinely needs a live listener: everything else is a directory that can
 * be revalidated, and a chat that only updates on refresh is not a chat.
 *
 * ## Why the send is a batch
 *
 * `onChatMessageCreated` reads the thread to send a push and writes nothing
 * back. The thread's preview and unread counts are the **client's** job, and
 * the app writes both in one batch alongside the message. Splitting them would
 * leave a window where a message exists but the thread it belongs to still
 * shows the previous preview — visible on the other person's list as a message
 * that arrived without arriving.
 *
 * Messages are immutable by rule (`allow update, delete: if false`), so there
 * is no edit or delete here. That is deliberate on the app's side and not an
 * omission on this one.
 */
export function ChatRoom({
  chatId,
  me,
  other,
  otherName,
  initial,
  initialUnread,
}: {
  chatId: string;
  me: string;
  other: string;
  otherName: string;
  initial: ChatMessage[];
  /** My unread count as the server read it with the thread. Lets the open
   *  skip the "clear my counter" write when there is nothing to clear. */
  initialUnread: number;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The same window the server rendered (`me/chats/[id]/page.tsx`). It was
    // 100 here against 50 there, so every open re-billed a hundred reads and
    // the conversation jumped as the second fifty arrived.
    const q = query(
      collection(db, "chats", chatId, "messages"),
      orderBy("sentAt", "desc"),
      limit(MESSAGE_WINDOW),
    );
    return onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => messageFromJson(d.data(), d.id));
        // Queried newest-first because that is what the index serves; reversed
        // for display because a conversation reads oldest-first.
        rows.reverse();
        setMessages(rows);
      },
      () => setError("انقطع الاتصال بالمحادثة"),
    );
  }, [chatId]);

  // Clearing my own unread counter on open — but only when it is not already
  // zero. The page already read the thread to authorise the open, so the
  // count is known for free; re-opening a conversation with nothing unread
  // used to be a billed write every time.
  useEffect(() => {
    if (initialUnread <= 0) return;
    setDoc(doc(db, "chats", chatId), { unread: { [me]: 0 } }, { merge: true }).catch(
      () => {},
    );
  }, [chatId, me, initialUnread]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send(imageUrl?: string) {
    // The button is disabled while busy; Enter in the textarea is not, so two
    // presses before `setText("")` landed posted the same message twice and
    // bumped the other side's unread count twice with it.
    if (busy) return;
    const body = text.trim();
    if (!body && !imageUrl) return;

    setBusy(true);
    setError(null);
    try {
      const batch = writeBatch(db);
      const messageRef = doc(collection(db, "chats", chatId, "messages"));

      batch.set(messageRef, {
        ...messagePayload(me, body, imageUrl),
        // A server timestamp, so ordering cannot be skewed by a device with a
        // wrong clock.
        sentAt: serverTimestamp(),
      });

      batch.set(
        doc(db, "chats", chatId),
        {
          participants: [me, other],
          // A photo with a caption previews as the caption: the words are what
          // the sender chose to say, and the glyph only stands in when there
          // are none.
          lastMessageText: body || IMAGE_PREVIEW,
          lastMessageAt: serverTimestamp(),
          lastMessageSender: me,
          unread: { [other]: increment(1) },
        },
        { merge: true },
      );

      await batch.commit();
      setText("");
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(
        code === "permission-denied"
          ? "تعذر الإرسال: تأكد من أنك مسجل الدخول"
          : "تعذر إرسال الرسالة",
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendImage(file: File | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const { url } = await uploadPublicImage(file);
      await send(url);
    } catch {
      setError("تعذر رفع الصورة");
      setBusy(false);
    }
  }

  return (
    <div className="flex h-[calc(100dvh-14rem)] min-h-80 flex-col">
      {/* `polite` so an arriving message is announced without interrupting
          whatever the user is doing; `relevant="additions"` so the whole
          conversation is not re-read when the list re-renders. */}
      <ol
        className="flex-1 overflow-y-auto pb-4"
        aria-live="polite"
        aria-relevant="additions"
      >
        {messages.length === 0 && (
          <li className="py-10 text-center text-ink-faint">
            ابدأ المحادثة مع {otherName}
          </li>
        )}
        {messages.map((m) => {
          const mine = m.senderPhone.replace(/\D/g, "") === me.replace(/\D/g, "");
          return (
            // Own bubbles sit on the *leading* edge, which under RTL is the
            // left — `AlignmentDirectional.centerEnd` in the app. Using
            // `justify-start` here would mirror the layout against the app.
            <li
              key={m.id}
              className={`mt-2 flex ${mine ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[78%] rounded-card px-3 py-2 ${
                  mine ? "bg-accent text-white" : "card"
                }`}
              >
                {m.imageUrl && (
                  <Image
                    src={safeImageUrl(m.imageUrl)}
                    alt=""
                    width={320}
                    height={240}
                    className="mb-1.5 max-h-64 w-full rounded-lg object-cover"
                  />
                )}
                {m.text && (
                  <p className="whitespace-pre-line break-words leading-relaxed">
                    {m.text}
                  </p>
                )}
                {m.sentAtMs && (
                  <time
                    dateTime={new Date(m.sentAtMs).toISOString()}
                    className={`mt-1 block text-[11px] ${mine ? "text-white/70" : "text-ink-faint"}`}
                  >
                    {MESSAGE_TIME.format(new Date(m.sentAtMs))}
                  </time>
                )}
              </div>
            </li>
          );
        })}
        <div ref={bottom} />
      </ol>

      {error && (
        <p role="alert" className="pb-2 text-sm text-red-600">
          {error}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex items-end gap-2 border-t border-line pt-3"
      >
        {/* `hidden` would take the input out of the tab order, leaving the only
            way to attach a photo a mouse click on the label. `sr-only` keeps it
            focusable and operable by keyboard while staying invisible. */}
        <label className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-tint text-accent focus-within:outline focus-within:outline-2 focus-within:outline-accent">
          <span aria-hidden="true">+</span>
          <span className="sr-only">إرفاق صورة</span>
          <input
            type="file"
            accept={ACCEPTED}
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              sendImage(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
        </label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          maxLength={4000}
          placeholder="اكتب رسالة"
          aria-label="نص الرسالة"
          className="max-h-32 min-h-10 flex-1 resize-none rounded-card border border-line px-3 py-2 outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="h-10 shrink-0 rounded-card bg-accent px-4 font-semibold text-white transition-opacity duration-fast disabled:opacity-50"
        >
          إرسال
        </button>
      </form>
    </div>
  );
}
