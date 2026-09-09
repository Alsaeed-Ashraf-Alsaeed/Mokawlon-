// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
import { ModerationMenuLive } from "@/components/ModerationMenuLive";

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
  myNameRepair = "",
}: {
  chatId: string;
  me: string;
  other: string;
  otherName: string;
  initial: ChatMessage[];
  /** My unread count as the server read it with the thread. Lets the open
   *  skip the "clear my counter" write when there is nothing to clear. */
  initialUnread: number;
  /** My own display name, passed ONLY when the thread is missing it — see the
   *  note in `me/chats/[id]/page.tsx`. Folded into the next message's batch so
   *  the push the other side receives is titled with a name. */
  myNameRepair?: string;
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
          // Only when it is missing — see `myNameRepair`. `merge: true` means
          // this adds the one key and leaves the other party's alone.
          ...(myNameRepair ? { participantNames: { [me]: myNameRepair } } : {}),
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
    <div className="panel flex h-[calc(100dvh-var(--header-h)-15rem)] min-h-[26rem] flex-col overflow-hidden">
      {/* «إبلاغ» and «حظر», the two Guideline 1.2 controls.
          `ModerationMenuLive` was already on the six public pages and was
          missing from the one surface where abuse is actually directed at a
          person: a private one-to-one thread. Someone being harassed here had
          no way to report or block from the browser at all — the app's
          `blocked_accounts_page` was the only door, and `/me/blocked` could
          only ever *un*block.

          `contentId` is the thread, so a moderator opening the report knows
          which conversation it came from without needing to be handed the
          messages themselves. */}
      <div className="flex items-center justify-between gap-3 border-b border-black/5 px-5 py-3">
        <span className="truncate text-sm font-semibold">{otherName}</span>
        <ModerationMenuLive
          reportedPhone={other}
          kind="chatMessage"
          contentId={chatId}
          contentSummary={`محادثة مع ${otherName}`}
        />
      </div>

      {/* `polite` so an arriving message is announced without interrupting
          whatever the user is doing; `relevant="additions"` so the whole
          conversation is not re-read when the list re-renders. */}
      <ol
        className="flex-1 overflow-y-auto px-5 py-5"
        aria-live="polite"
        aria-relevant="additions"
      >
        {messages.length === 0 && (
          <li className="py-16 text-center text-ink-faint">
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
              className={`mt-3 flex ${mine ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[78%] px-4 py-2.5 ${
                  mine
                    ? "rounded-2xl rounded-es-md bg-accent text-white shadow-soft"
                    : "rounded-2xl rounded-ee-md border border-line bg-surface"
                }`}
              >
                {m.imageUrl && (
                  <Image
                    src={safeImageUrl(m.imageUrl)}
                    alt=""
                    width={320}
                    height={240}
                    className="mb-2 max-h-64 w-full rounded-xl object-cover"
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
        <p role="alert" className="mx-5 mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex items-end gap-2.5 border-t border-line/70 bg-ground/60 p-4"
      >
        {/* `hidden` would take the input out of the tab order, leaving the only
            way to attach a photo a mouse click on the label. `sr-only` keeps it
            focusable and operable by keyboard while staying invisible. */}
        <label className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-accent-soft text-accent transition-colors duration-fast hover:bg-tint focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 11.5 12.3 19a4.6 4.6 0 0 1-6.5-6.5l7.9-7.9a3.1 3.1 0 0 1 4.3 4.3l-7.8 7.9a1.5 1.5 0 0 1-2.2-2.2l7.1-7.1" />
          </svg>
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
          className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="btn btn-primary h-11 shrink-0 px-5 disabled:opacity-50"
        >
          إرسال
        </button>
      </form>
    </div>
  );
}
