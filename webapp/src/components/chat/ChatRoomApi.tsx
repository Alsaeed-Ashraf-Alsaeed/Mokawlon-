// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A conversation on the new backend (W-14b) — `ChatRoom`'s counterpart for a build whose visitors sign in through
 * the API. The page renders the newest messages (J3, read on the server as the visitor); the room then follows the
 * conversation live (J7, `LiveRoom`), sends (J5), marks it read (J6) and reads older pages (J4, «رسائل أقدم»).
 *
 * Words only: a photo has no door on this backend yet (J-3), so the room offers no attachment, as the app's API
 * build offers none. A photo already in the conversation is drawn. «إبلاغ» and «حظر» name the other party by their
 * account, which only the conversation's two parties are told (J3's `otherId`).
 */
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { markChatRead, olderChatMessages, openChatStream, readChat, sendChatMessage } from "@/lib/api/chat";
import { apiMessage } from "@/lib/api/messages";
import { rejectionReason } from "@/lib/moderation/contentFilter";
import { safeImageUrl } from "@/lib/safe";
import { LiveRoom, messageTime, roomMessages, sleepFor, type RoomMessage, type RoomView } from "./chatRoomEngine";

export function ChatRoomApi({
  chatId,
  otherId,
  otherName,
  initial,
  initialUnread,
  hasOlder,
}: {
  chatId: string;
  /** The other party's account, for «إبلاغ» and «حظر» (J3's `otherId`). Kept for a deleted account too — J3 blanks
   *  only its name and picture — so both show for a deleted party, as the app's ModerationMenu does. */
  otherId: string;
  otherName: string;
  /** The newest messages, oldest first, as the page read them. */
  initial: RoomMessage[];
  /** The visitor's unread count as the page read it: the room marks the conversation read on opening only when it
   *  is not zero. */
  initialUnread: number;
  /** The page read a whole page, so there may be older messages to ask for. */
  hasOlder: boolean;
}) {
  const [view, setView] = useState<RoomView>({ messages: initial, notice: null, ended: false });
  const room = useRef<LiveRoom | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [older, setOlder] = useState(hasOlder);
  const [olderBusy, setOlderBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const live = new LiveRoom(
      initial,
      initialUnread,
      {
        open: (lastEventId, signal) => openChatStream(chatId, lastEventId, signal),
        read: () => readChat(chatId),
        markRead: () => markChatRead(chatId),
        visible: () => document.visibilityState === "visible",
        sleep: sleepFor,
      },
      setView,
    );
    room.current = live;
    const shown = () => live.seen();
    document.addEventListener("visibilitychange", shown);
    live.start();
    return () => {
      document.removeEventListener("visibilitychange", shown);
      live.leave();
      if (room.current === live) room.current = null;
    };
  }, [chatId, initial, initialUnread]);

  // To the newest message when one arrives, and not when an older page lands above.
  const newestId = view.messages[view.messages.length - 1]?.id;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [newestId]);

  async function send() {
    // The button is disabled while busy; Enter in the textarea is not.
    if (busy || view.ended) return;
    const body = text.trim();
    if (!body) return;
    // Guideline 1.2, where abuse is most direct — as the app's send refuses it (ContentFilter), before anything is sent.
    const refused = rejectionReason(body);
    if (refused) {
      setError(refused);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await sendChatMessage(chatId, body);
      if (r.ok) {
        room.current?.take([{ id: r.data.id, mine: true, text: body, imageUrl: null, sentAt: r.data.sentAt }]);
        setText("");
      } else if (r.error.code === "not_found" || r.error.code === "blocked") {
        room.current?.end(apiMessage(r.error));
      } else {
        setError(apiMessage(r.error));
      }
    } finally {
      setBusy(false);
    }
  }

  async function loadOlder() {
    const oldest = view.messages[0];
    if (olderBusy || !oldest) return;
    setOlderBusy(true);
    setError(null);
    try {
      const r = await olderChatMessages(chatId, oldest.id);
      if (!r.ok) {
        setError(apiMessage(r.error));
        return;
      }
      const page = roomMessages(r.data.items);
      room.current?.take(page);
      setOlder(page.length > 0 && r.data.nextCursor !== null);
    } finally {
      setOlderBusy(false);
    }
  }

  const said = view.notice ?? error;

  return (
    <>
      <div className="panel flex h-[calc(100dvh-var(--header-h)-15rem)] min-h-[26rem] flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-black/5 px-5 py-3">
          <span className="truncate text-sm font-semibold">{otherName}</span>
        </div>

        {/* `polite` so an arriving message is announced without interrupting; `additions` so the whole
            conversation is not re-read when the list re-renders. */}
        <ol className="flex-1 overflow-y-auto px-5 py-5" aria-live="polite" aria-relevant="additions">
          {older && view.messages.length > 0 && (
            <li className="mb-2 text-center">
              <button
                type="button"
                onClick={loadOlder}
                disabled={olderBusy}
                className="btn btn-quiet px-4 py-1.5 text-sm disabled:opacity-50"
              >
                {olderBusy ? "…" : "رسائل أقدم"}
              </button>
            </li>
          )}
          {view.messages.length === 0 && (
            <li className="py-16 text-center text-ink-faint">ابدأ المحادثة مع {otherName}</li>
          )}
          {view.messages.map((m) => (
            // Own bubbles on the leading edge, as `ChatRoom` draws them.
            <li key={m.id} className={`mt-3 flex ${m.mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[78%] px-4 py-2.5 ${
                  m.mine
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
                {m.text && <p className="whitespace-pre-line break-words leading-relaxed">{m.text}</p>}
                <time
                  dateTime={m.sentAt}
                  className={`mt-1 block text-[11px] ${m.mine ? "text-white/70" : "text-ink-faint"}`}
                >
                  {messageTime(m.sentAt)}
                </time>
              </div>
            </li>
          ))}
          <div ref={bottom} />
        </ol>

        {said && (
          <p role="alert" className="mx-5 mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {said}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex items-end gap-2.5 border-t border-line/70 bg-ground/60 p-4"
        >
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
            disabled={view.ended}
            placeholder="اكتب رسالة"
            aria-label="نص الرسالة"
            className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={busy || view.ended || !text.trim()}
            className="btn btn-primary h-11 shrink-0 px-5 disabled:opacity-50"
          >
            إرسال
          </button>
        </form>
      </div>
      {otherId && (
        <ReportOrBlock
          subject={{ account: otherId }}
          kind="chatMessage"
          contentId={chatId}
          contentSummary={`محادثة مع ${otherName}`}
        />
      )}
    </>
  );
}
