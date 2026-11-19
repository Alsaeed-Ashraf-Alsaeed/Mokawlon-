// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A conversation on the new backend (W-14b) — `ChatRoom`'s counterpart for a build whose visitors sign in through
 * the API. The page renders the newest messages (J3, read on the server as the visitor); the room then follows the
 * conversation live (J7, `LiveRoom`), sends (J5), marks it read (J6) and reads older pages (J4, «رسائل أقدم»).
 *
 * A photograph picked waits in the box, above the words, until «إرسال», as the app's room holds it (chat_room_page.dart,
 * phone's 9cea9a52; owner 8 Nov): «إرسال» uploads it, one size, private (`uploadChatPhoto`), and sends it with the
 * words as one message, J5 with its upload id (CHAT-PHOTOS, owner 6 Nov; 0364). A photo the API holds is drawn
 * from the API's own address for it (`chatPhotoPath`), which answers a party with a signed GET; a migrated one from
 * the address it kept. «إبلاغ» and «حظر» name the other party by their account, which only the conversation's two
 * parties are told (J3's `otherId`).
 *
 * A chat closed with its advert (W2 of the closed-chats plan, the app's B4; `./roomClosure`): read-only, the composer gives
 * way to «هذه المحادثة مغلقة لأن الإعلان أُغلق» («… المشروع …» for a project) and a line under the header says the advert
 * closed; the two who agreed keep the composer, and the line says they may go on. A send J5 refuses because the advert closed
 * closes the room at once and offers the words back («نسخ الرسالة»). Back on the tab, the room reads J3 once, so it closes,
 * or opens again, while the visitor looks away. An account that is gone is said first: «هذا الحساب غير موجود» where the
 * composer was, and «حساب غير موجود» as their name.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { refresh } from "@/lib/api/auth";
import {
  chatPhotoPath, markChatRead, olderChatMessages, openChatStream, readChat, sendChatMessage, sendChatPhoto,
} from "@/lib/api/chat";
import { apiMessage, photoMessage } from "@/lib/api/messages";
import { uploadChatPhoto } from "@/lib/api/uploads";
import { rejectionReason } from "@/lib/moderation/contentFilter";
import { fullOnlyPhoto } from "@/lib/photoLadder";
import { photoRetry } from "@/lib/photoRetry";
import { safeImageUrl } from "@/lib/safe";
import { answerProjectAsk, askProjectClose, proposeMilestone, readMilestones, withdrawProjectAsk } from "@/lib/api/milestones";
import {
  bandView, hireEndedOf, milestoneRefuseHeading, plansLive, roomAboutOf, roomCards, type RoomAbout,
} from "@/lib/models/chatAbout";
import { CONFIRM_CLOSE_WORDS, askIsEnd, riyadhDay, type ConfirmWords, type Day } from "@/lib/models/projectMilestones";
import { ConfirmStep } from "@/components/milestones/ConfirmStep";
import { MilestoneAskCard, MilestoneEndLine } from "@/components/milestones/MilestoneChatCard";
import { MilestoneMenu } from "@/components/milestones/MilestoneMenu";
import { MilestoneSheet } from "@/components/milestones/MilestoneSheet";
import { ReasonSheet } from "@/components/milestones/ReasonSheet";
import { ChatAboutBand } from "./ChatAboutBand";
import {
  LiveRoom, NO_STEPS, RoomSteps, messageTime, roomMessages, sleepFor, type RoomMessage, type RoomView, type StepsView,
} from "./chatRoomEngine";
import {
  COPY_UNSENT, GONE_NOTICE, RoomClosing, closedNotice, closingPlan, isAdvertClosed, roomName, type ClosingView, type RoomClosure,
} from "./roomClosure";

/** The Firebase room's sentence for a photo that did not go (ChatRoom's sendImage). */
export const PHOTO_FAILED = "تعذر رفع الصورة";

/** The photo picker's types: the ones `fullOnlyPhoto` turns into a photo. A GIF is refused there, so it is not
 *  offered here (REVIEW-CP, finding 6). */
const CHAT_PHOTO_TYPES = "image/jpeg,image/png,image/webp";

/**
 * One photograph in a message. The API's address for THIS message (`chatPhotoPath`) is the visitor's own, on this
 * origin, with the session's cookie: an `<img>`, never the image optimizer, which would fetch it from the server with
 * no visitor at all. One that fails is asked once more after a refresh, as a milestone's evidence is (`photoRetry`).
 * Anything else is a migrated picture, any string a Firestore client once wrote, and goes through the allowlist
 * (`safeImageUrl`) as before: a bare `/api/v1/` prefix would let one party make the other's browser send a signed-in
 * GET to any route of the API (REVIEW-CP, finding 1).
 */
function MessagePhoto({ url, chatId, messageId }: { url: string; chatId: string; messageId: string }) {
  const [src, setSrc] = useState(url);
  if (url !== chatPhotoPath(chatId, messageId)) {
    return <Image src={safeImageUrl(url)} alt="" width={320} height={240} className="mb-2 max-h-64 w-full rounded-xl object-cover" />;
  }
  const retry = () => {
    const again = photoRetry(url, src);
    if (again) void refresh().then((r) => { if (r.ok) setSrc(again); });
  };
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="صورة مرسلة" loading="lazy" onError={retry} className="mb-2 max-h-64 w-full rounded-xl object-cover" />;
}

export function ChatRoomApi({
  chatId,
  otherId,
  otherName,
  initial,
  initialUnread,
  hasOlder,
  closure,
  about: initialAbout = null,
  today = riyadhDay(),
}: {
  chatId: string;
  /** The other party's account, for «إبلاغ» and «حظر» (J3's `otherId`). Kept for a deleted account too — J3 blanks
   *  only its name and picture — so both show for a deleted party, as the app's ModerationMenu does. */
  otherId: string;
  /** Their name as J3 gave it («أحد المستخدمين» for none); the room says «حساب غير موجود» instead once they are gone. */
  otherName: string;
  /** The newest messages, oldest first, as the page read them. */
  initial: RoomMessage[];
  /** The visitor's unread count as the page read it: the room marks the conversation read on opening only when it
   *  is not zero. */
  initialUnread: number;
  /** The page read a whole page, so there may be older messages to ask for. */
  hasOlder: boolean;
  /** Whether the chat closed with its advert, and how; whether it is about a project; whether the other party is gone:
   *  as the page's J3 read it (`roomClosure`). */
  closure: RoomClosure;
  /** What the chat is about, as the page's J3 read it (`roomAboutOf`): the top card, a project's hire and milestones row. Null
   *  for the pair's general chat. Each later J3 the room reads (RoomClosing) brings it again. */
  about?: RoomAbout | null;
  /** Riyadh's day as the page drew it, so the server's render and the browser's name the same day. */
  today?: Day;
}) {
  const [view, setView] = useState<RoomView>({ messages: initial, notice: null, ended: false });
  const room = useRef<LiveRoom | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [older, setOlder] = useState(hasOlder);
  const [olderBusy, setOlderBusy] = useState(false);
  // The photograph picked, waiting in the box until «إرسال» (the app's _pendingPhoto); picking again replaces it.
  const [pending, setPending] = useState<File | null>(null);
  // «إرسال» shows the photograph going up, as the app's send button does.
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const preview = useMemo(() => (pending ? URL.createObjectURL(pending) : null), [pending]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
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
    // Back on the tab: a read mark held back while it was hidden is sent, and the stream is asked again at once, from
    // the last message it carried — after a while hidden it may be quietly gone (a laptop that slept), as the app's room
    // asks again when the app comes back (ChatNudge.appBack).
    const shown = () => {
      live.seen();
      if (document.visibilityState === "visible") live.again();
    };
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

  // The closing (`./roomClosure`), from the page's read; made once, on the first render, and holding no listener or clock
  // until the effect below or a refused send gives it one.
  const [closing, setClosing] = useState<ClosingView>(() => ({ closure, unsent: null }));
  const closer = useRef<RoomClosing | null>(null);
  const [about, setAbout] = useState<RoomAbout | null>(initialAbout);
  if (closer.current === null) {
    closer.current = new RoomClosing(closure, () => readChat(chatId), setClosing, (thread) => setAbout(roomAboutOf(thread)));
  }

  // A project's milestones, from the room (`RoomSteps`): a card's answer, a request taken back, the «+». One step at a time; each
  // reads J3 again after it, so the top card says what it left, and a refused one asks the conversation again.
  const [steps, setSteps] = useState<StepsView>(NO_STEPS);
  const stepper = useRef<RoomSteps | null>(null);
  if (stepper.current === null) {
    stepper.current = new RoomSteps({
      page: () => readMilestones(chatId),
      answer: (askId, accept, reason, revision) => answerProjectAsk(askId, { accept, reason, revision }),
      withdraw: (askId) => withdrawProjectAsk(askId),
      propose: (values) => proposeMilestone(chatId, values),
      askClose: () => askProjectClose(chatId),
      readAgain: () => void closer.current?.readAgain(),
      nudge: () => room.current?.again(),
    }, setSteps);
  }
  const lastWords = useRef<ConfirmWords>(CONFIRM_CLOSE_WORDS);
  if (steps.confirm) lastWords.current = steps.confirm;

  // A card from the other side (0481): what the top card's «المراحل» row says may have moved with it, so J3 once — for a card
  // that arrives, not for the ones the page drew.
  const newestSeen = useRef(initial[initial.length - 1]?.id ?? "");

  const newest = view.messages[view.messages.length - 1];
  useEffect(() => {
    if (!newest || newest.id === newestSeen.current) return;
    newestSeen.current = newest.id;
    if (!newest.mine && newest.ask) void closer.current?.readAgain();
  }, [newest]);

  // Back on the tab: J3 once, so a chat that closed (or opened again) while the visitor looked away says so. One read per
  // return; none while the tab is hidden, and none on opening, which the page has just read.
  useEffect(() => {
    const c = closer.current;
    if (!c) return;
    const back = () => {
      if (document.visibilityState === "visible") void c.readAgain();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      c.quiet();
    };
  }, []);

  /**
   * Sends what the box holds, as the app's _send: the words, the waiting photograph, or both in one message (J5). Both
   * leave the box at once and come back if the send fails, unless something new was typed meanwhile; words typed while
   * a photograph goes up are kept (REVIEW-CP, finding 4).
   */
  async function send() {
    // The button is disabled while busy; Enter in the textarea is not.
    if (busy || view.ended) return;
    const body = text.trim();
    const photo = pending;
    if (!body && !photo) return;
    // Guideline 1.2, where abuse is most direct — as the app's send refuses it (ContentFilter), before anything is sent
    // or uploaded.
    const refused = body ? rejectionReason(body) : null;
    if (refused) {
      setError(refused);
      return;
    }
    setBusy(true);
    setError(null);
    setText("");
    setPending(null);
    setSendingPhoto(photo !== null);
    let ok = false;
    try {
      ok = photo ? await sendPhoto(photo, body) : await sendWords(body);
    } finally {
      setBusy(false);
      setSendingPhoto(false);
      if (!ok) {
        if (photo) setPending((now) => now ?? photo);
        setText((now) => (now.trim() ? now : body));
      }
    }
  }

  async function sendWords(body: string): Promise<boolean> {
    const r = await sendChatMessage(chatId, body);
    if (r.ok) {
      room.current?.take([{ id: r.data.id, mine: true, text: body, imageUrl: null, sentAt: r.data.sentAt }]);
      return true;
    }
    // The advert closed (0448): the room is read-only at once, and the words can be copied from the bar, since the box
    // that keeps them gives way to the notice.
    if (isAdvertClosed(r.error)) closer.current?.refused(body);
    else if (r.error.code === "not_found" || r.error.code === "blocked") room.current?.end(apiMessage(r.error));
    else setError(apiMessage(r.error));
    return false;
  }

  /** The waiting photograph, with the words as its caption: uploaded now, at «إرسال», never at the pick. */
  async function sendPhoto(file: File, body: string): Promise<boolean> {
    try {
      const photo = await fullOnlyPhoto(file);
      if (!photo.ok) {
        setError(photoMessage({ code: photo.code }));
        return false;
      }
      const up = await uploadChatPhoto({ contentType: photo.contentType, full: photo.full });
      if (!up.ok) {
        setError(photoMessage(up.error));
        return false;
      }
      const r = await sendChatPhoto(chatId, up.data.id, body);
      if (r.ok) {
        room.current?.take([{ id: r.data.id, mine: true, text: body, imageUrl: chatPhotoPath(chatId, r.data.id), sentAt: r.data.sentAt }]);
        return true;
      }
      if (r.error.code === "not_found" || r.error.code === "blocked") {
        room.current?.end(apiMessage(r.error));
      } else if (isAdvertClosed(r.error)) {
        // As the words' refusal; a photograph alone leaves nothing to copy.
        closer.current?.refused(body);
      } else if (r.error.code === "conflict" && r.error.reason === "already_used") {
        // Sent already. Each send uploads anew, so the room never sends one upload twice itself; this is J5's answer
        // for a retry the door below it made (apiRequest after a refresh). The stream brings the message.
        return true;
      } else if (r.error.code === "conflict" && r.error.reason === "unknown_photo") {
        setError(PHOTO_FAILED);
      } else {
        setError(apiMessage(r.error));
      }
      return false;
    } catch {
      setError(PHOTO_FAILED);
      return false;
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

  /** «نسخ الرسالة»: what was typed, to the clipboard; the bar goes, as a bar's action takes it away. */
  function copyUnsent(typed: string) {
    void navigator.clipboard?.writeText(typed).catch(() => {});
    closer.current?.dismiss();
  }

  const said = view.notice ?? error;
  const plan = closingPlan(closing.closure, { empty: view.messages.length === 0, ended: view.ended, notice: view.notice });
  const name = roomName(otherName, closing.closure.gone);
  const notice = closedNotice(closing.closure.project);
  const unsent = closing.unsent;
  const s = stepper.current;
  const live = plansLive(about, { gone: closing.closure.gone, readOnly: closing.closure.closedAs === "readOnly" }) && !view.ended;
  const cards = roomCards(view.messages, { endedHere: steps.endedHere, live, hireEnded: hireEndedOf(about) });
  const thisYear = Number(today.slice(0, 4));
  const band = about ? bandView(about, { chatId, otherId, today }) : null;

  return (
    <>
      <div className="panel flex h-[calc(100dvh-var(--header-h)-15rem)] min-h-[26rem] flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-black/5 px-5 py-3">
          <span className="truncate text-sm font-semibold">{name}</span>
        </div>

        {/* The top card: what the chat is about, and a project's offer or milestones row (chatAbout.ts). */}
        {band && <ChatAboutBand band={band} />}

        {/* What became of the advert, a line of its own under the header (the app draws it in its top card, which the
            site's room does not have): the quiet ink and a lock when it closed, the confirmed green and a check for the two
            who agreed. */}
        {plan.line && (
          <p
            data-closed-line={plan.line.agreed ? "agreed" : "readOnly"}
            className={`flex items-center gap-2 border-b border-black/5 px-5 py-2.5 text-[13px] font-semibold leading-relaxed ${
              plan.line.agreed ? "text-[#2F8F5B]" : "text-ink-muted"
            }`}
          >
            <RoomMark name={plan.line.agreed ? "taskAlt" : "lock"} size={16} />
            {plan.line.text}
          </p>
        )}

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
          {plan.middle === "invite" && (
            // The app's empty room (chat_room_page.dart's _empty), word for word; a room ended with nothing to show says
            // only why (its _closedEmpty).
            <li className="py-16 text-center">
              <p className="font-semibold text-ink-muted">ابدأ المحادثة برسالة</p>
              <p className="mt-1 text-sm text-ink-faint">اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فوراً.</p>
            </li>
          )}
          {(plan.middle === "gone" || plan.middle === "closed") && (
            // Nobody to write to, or nothing that can be sent: an empty room says so in its middle, as the app's
            // AppEmptyState does, rather than inviting a first message.
            <li data-notice={plan.middle} className="flex flex-col items-center py-16 text-center">
              <span className="grid size-16 place-items-center rounded-full bg-[#C62828]/[0.08] text-[#C62828]">
                <RoomMark name={plan.middle === "gone" ? "personOff" : "lock"} size={30} />
              </span>
              <p className="mt-4 font-bold text-ink">{plan.middle === "gone" ? GONE_NOTICE : notice}</p>
            </li>
          )}
          {view.messages.map((m) => m.ask && askIsEnd(m.ask) ? (
            // An answer or a withdrawal: a line across the chat.
            <li key={m.id} className="mt-3 flex justify-center"><MilestoneEndLine messageId={m.id} ask={m.ask} /></li>
          ) : m.ask ? (
            // A request: a card on its sender's side; buttons only on the newest card of one still open.
            <li key={m.id} className={`mt-3 flex ${m.mine ? "justify-end" : "justify-start"}`}>
              <MilestoneAskCard
                messageId={m.id}
                ask={m.ask}
                state={cards.stateOf(m.ask)}
                otherName={name}
                thisYear={thisYear}
                time={messageTime(m.sentAt)}
                actions={cards.carriesButtons(m.id, m.ask)}
                waiting={steps.busy !== null}
                busy={steps.busy?.key === m.ask.id && steps.busy.kind !== "plus" ? steps.busy.kind : null}
                onAccept={() => s.accept(m.ask!)}
                onReject={() => s.refuse(m.ask!)}
                onWithdraw={() => s.withdraw(m.ask!)}
              />
            </li>
          ) : (
            // Own bubbles on the leading edge, as `ChatRoom` draws them.
            <li key={m.id} className={`mt-3 flex ${m.mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[78%] px-4 py-2.5 ${
                  m.mine
                    ? "rounded-2xl rounded-es-md bg-accent text-white shadow-soft"
                    : "rounded-2xl rounded-ee-md border border-line bg-surface"
                }`}
              >
                {m.imageUrl && <MessagePhoto url={m.imageUrl} chatId={chatId} messageId={m.id} />}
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

        {steps.said && (
          // A refused step, or whose close waits (the app's snack bar).
          <p key={steps.said.n} role="status" data-milestone-said="" className="mx-5 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            {steps.said.text}
          </p>
        )}

        {said && (
          <p role="alert" className="mx-5 mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {said}
          </p>
        )}

        {/* Where the composer was, under the messages, as the app's _RoomNotice: the gone account first, then the closing. */}
        {plan.bottom && (
          <p data-notice={plan.bottom} className="mx-5 mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {plan.bottom === "gone" ? GONE_NOTICE : notice}
          </p>
        )}

        {plan.composer && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="border-t border-line/70 bg-ground/60 p-4"
          >
            {/* The waiting photograph, above the words, with «×» to take it out of the box (the app's
                _pendingPhotoPreview). */}
            {pending && preview && (
              <div className="relative mb-3 ms-[3.375rem] inline-block">
                {/* A picture in this browser's memory, never fetched: an <img>, not the image optimizer. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt="الصورة المرفقة" className="size-[72px] rounded-xl object-cover" />
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  disabled={busy}
                  aria-label="إزالة الصورة"
                  title="إزالة الصورة"
                  className="absolute -end-2 -top-2 grid size-7 place-items-center rounded-full bg-black/80 text-white disabled:opacity-50"
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
            )}
            <div className="flex items-end gap-2.5">
              {/* P1: milestones and the close, on a project's chat whose hire is under way only. */}
              {live && (
                <MilestoneMenu
                  open={steps.menu !== null}
                  reading={steps.busy?.key === "+"}
                  waiting={steps.busy !== null}
                  otherName={name}
                  projectTitle={about?.title || about?.summary || ""}
                  onPlus={() => void s.plus(name)}
                  onChoose={(choice) => s.chose(choice, name)}
                />
              )}
              {/* As the Firebase room's: `sr-only`, not `hidden`, so the input stays in the tab order. */}
              <label title="إرفاق صورة" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-accent-soft text-accent transition-colors duration-fast hover:bg-tint focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 11.5 12.3 19a4.6 4.6 0 0 1-6.5-6.5l7.9-7.9a3.1 3.1 0 0 1 4.3 4.3l-7.8 7.9a1.5 1.5 0 0 1-2.2-2.2l7.1-7.1" />
                </svg>
                <span className="sr-only">إرفاق صورة</span>
                <input
                  type="file"
                  accept={CHAT_PHOTO_TYPES}
                  className="sr-only"
                  disabled={busy || view.ended}
                  onChange={(e) => {
                    // Into the box, not sent: «إرسال» sends it. Picking again replaces the one waiting.
                    const file = e.target.files?.[0] ?? null;
                    if (file) setPending(file);
                    // Cleared so the same file, picked again after it was taken out, fires `change` again.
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
                disabled={view.ended}
                placeholder="اكتب رسالتك"
                aria-label="نص الرسالة"
                className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={busy || view.ended || (!text.trim() && !pending)}
                aria-busy={sendingPhoto}
                className="btn btn-primary h-11 shrink-0 px-5 disabled:opacity-50"
              >
                {sendingPhoto && (
                  <span aria-hidden="true" className="me-2 inline-block size-4 animate-spin rounded-full border-2 border-white/40 border-t-white align-[-3px]" />
                )}
                إرسال
              </button>
            </div>
          </form>
        )}
      </div>
      {/* The milestones' sheets and questions, opened from a card or the «+» (D-M1's shared layer). */}
      <ReasonSheet
        open={steps.refusing !== null}
        heading={steps.refusing ? milestoneRefuseHeading(steps.refusing.kind) : ""}
        otherName={name}
        onSubmit={(reason) => s.refuseSend(reason)}
        onClose={() => s.refuseClosed()}
      />
      <ConfirmStep open={steps.confirm !== null} words={lastWords.current} onAnswer={(yes) => s.answered(yes)} />
      <MilestoneSheet open={steps.adding} mode="add" otherName={name} today={today} onSubmit={(v) => s.propose(v)} onClose={() => s.addClosed()} />
      {otherId && (
        <ReportOrBlock
          subject={{ account: otherId }}
          kind="chatMessage"
          contentId={chatId}
          contentSummary={`محادثة مع ${name}`}
        />
      )}
      {/* The send the server refused because the advert closed, said as the app's bar says it, with the words to copy
          (none for a photograph alone); it goes by itself after six seconds. Over the centre's seal (z-40), as the
          notifications' bar is. */}
      {unsent && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-4 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-xl"
        >
          <span>{unsent.said}</span>
          {unsent.typed !== "" && (
            <button type="button" onClick={() => copyUnsent(unsent.typed)} className="shrink-0 font-bold text-amber-200 hover:text-white">
              {COPY_UNSENT}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** The few marks the closing draws, in outline as the app's Material ones are (W1's card draws the same): a lock, a
 *  check in a circle, and a person struck out. None carries a word on its own. */
function RoomMark({ name, size }: { name: "lock" | "taskAlt" | "personOff"; size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}
      strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      {name === "lock" && <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>}
      {name === "taskAlt" && <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.8" /></>}
      {name === "personOff" && <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0M3 3l18 18" /></>}
    </svg>
  );
}
