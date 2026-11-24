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
 * or opens again, while the visitor looks away; and once when the visitor comes back to it inside the site (the router's back
 * or forward, `ReadsAgainOnReturn`), which restores the page as the router kept it. An account that is gone is said first:
 * «هذا الحساب غير موجود» where the composer was, and «حساب غير موجود» as their name.
 *
 * Once a project's hire has ended, the foot of the conversation asks each side to rate the other (R3: `RoomRating`, chatAbout.ts,
 * and `RateInChat`), for as long as the hire's page says this person may.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { shownAgain } from "@/components/nav/ReadsAgainWhenShown";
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
  PROJECT_CANCELLED, RoomRating, STEP_DONE_MS, bandView, cardHolding, hireEndedOf, landedStep, milestoneRefuseHeading, plansLive, rateStart, roomAboutOf,
  roomCards, type RateOn, type RateView, type RoomAbout,
} from "@/lib/models/chatAbout";
import { askIsEnd, riyadhDay, type ConfirmWords, type Day } from "@/lib/models/projectMilestones";
import { ConfirmStep } from "@/components/milestones/ConfirmStep";
import { MilestoneAskCard, MilestoneEndLine, OfferMilestonesCard } from "@/components/milestones/MilestoneChatCard";
import { MilestoneMenu } from "@/components/milestones/MilestoneMenu";
import { MilestoneSheet } from "@/components/milestones/MilestoneSheet";
import { ReasonSheet } from "@/components/milestones/ReasonSheet";
import { ChatAboutBand } from "./ChatAboutBand";
import { PersonAvatar } from "./PersonAvatar";
import { toast } from "@/components/ui/toastStore";
import { AppLink as Link } from "@/components/nav/AppLink";
import { profileHref } from "@/lib/models/publicProfile";
import { DealBands, DealDialogs } from "./DealStrip";
import { refreshDealTasks, sayDealToast } from "@/components/deals/DealTasksBanner";
import { chatDealDoors } from "@/lib/api/chatDeal";
import { NO_DEAL, RoomDeal, dealBandsOf, dealName, type DealView } from "@/lib/models/chatDeal";
import {
  LiveRoom, NO_STEPS, OLDER_FAILED, OLDER_RETRY, RoomSteps, STEP_SAID_MS, freshSaid, messageTime, olderEnd, overTheRoom, reportFormOpen,
  roomMessages, sleepFor,
  type RoomMessage, type RoomView, type StepsView,
} from "./chatRoomEngine";
import { RateBox, RateInChat, sendCustomerRating } from "./RateInChat";
import {
  COPY_UNSENT, GONE_NAME, GONE_NOTICE, RoomClosing, closedNotice, closingPlan, isAdvertClosed, roomClosure, roomName, type ClosingView,
  type RoomClosure,
} from "./roomClosure";
import { requireNafath } from "@/components/me/nafath/requireNafath";

/** No name and no picture: a person in the circle, until the page hands the visitor's own. */
const NOBODY = { name: "", picture: "" } as const;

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
  rating = null,
  today = riyadhDay(),
  otherPicture = "",
  me = NOBODY,
  seesBoard = false,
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
  /** R3, as the page read the hire's page (only once the hire has ended): the visitor's side and the project while they may rate
   *  the other side; null while there is nothing to offer. Each later J3 the room reads asks the hire's page again. */
  rating?: RateOn | null;
  /** Riyadh's day as the page drew it, so the server's render and the browser's name the same day. */
  today?: Day;
  /** The other party's picture as J3 named it (`otherImageUrl`), '' for none and for an account that is gone: beside each of
   *  their messages and in the header (the app's 1052c855). */
  otherPicture?: string;
  /** The visitor's own name and picture, from their account (core's readMe, the page's same transaction): beside each of their
   *  own messages, as the app's room takes them from the profile. */
  me?: { name: string; picture: string };
  /** The visitor is shown the projects board (a contractor: the app's seesProjectsBoard, from their account's role): the top card's
   *  first row then reads a project that is not theirs from the board before it opens it. */
  seesBoard?: boolean;
}) {
  const [view, setView] = useState<RoomView>({ messages: initial, notice: null, ended: false });
  const room = useRef<LiveRoom | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // What one action failed with — a send, the words' filter, a photograph, an older page — said once, in the site's toast, and gone
  // by itself: the app's `_say`, a SnackBar for each (chat_room_page.dart). The room's own state (an outage, a room the server
  // ended) stays a line: `view.notice`.
  const sayFailed = (sentence: string) => toast(sentence, { tone: "error", duration: STEP_SAID_MS });
  const [older, setOlder] = useState(hasOlder);
  const [olderBusy, setOlderBusy] = useState(false);
  // The last older page failed (the app's `olderFailed`): the oldest end says so, with «إعادة المحاولة», until one comes.
  const [olderFailed, setOlderFailed] = useState(false);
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
  // R3 (`RoomRating`, chatAbout.ts): the page's read of the hire's page; then the hire's page again on each J3 the room takes, once
  // the hire has ended, and the box's send (`sendCustomerRating`).
  const [rate, setRate] = useState<RateView>(() => rateStart(rating));
  const rater = useRef<RoomRating | null>(null);
  if (rater.current === null) {
    rater.current = new RoomRating({ on: rating, about: initialAbout, gone: closure.gone }, {
      page: () => readMilestones(chatId),
      rateCustomer: (requestId, stars, body, criteria) => sendCustomerRating(requestId, stars, body, criteria),
    }, setRate);
  }
  if (closer.current === null) {
    closer.current = new RoomClosing(closure, () => readChat(chatId), setClosing, (thread) => {
      const now = roomAboutOf(thread);
      setAbout(now);
      void rater.current?.thread(now, roomClosure(thread).gone);
    });
  }

  // The property or good deal (`RoomDeal`, the app's DealCubit): read on opening, after each of its own steps, when the room is
  // shown again, and — at most every twenty seconds — when the other side writes. Its question is asked in a dialog too (E6),
  // never to an account that is gone or in a chat the advert's closing made read-only, where the card offers no deal; and only
  // while the room is on top (the app's `ModalRoute.isCurrent`): not over a milestone sheet or question, R3's box or the report
  // form (`overTheRoom`, asked at the moment of asking), and a question held back is not marked asked, so the next read asks it.
  const [deal, setDeal] = useState<DealView>(NO_DEAL);
  const dealGate = useRef(true);
  dealGate.current = !closing.closure.gone && closing.closure.closedAs !== "readOnly";
  const reportAt = useRef<HTMLDivElement | null>(null);
  const dealer = useRef<RoomDeal | null>(null);
  if (dealer.current === null) {
    dealer.current = new RoomDeal(chatDealDoors(chatId), setDeal, {
      say: sayDealToast,
      mayAsk: () => dealGate.current
        && !overTheRoom(stepper.current?.view() ?? NO_STEPS, rater.current?.view() ?? null, reportFormOpen(reportAt.current)),
      moved: refreshDealTasks,
    });
  }
  useEffect(() => {
    const d = dealer.current;
    if (!d) return;
    d.open();
    void d.load();
    return () => d.close();
  }, []);

  // A project's milestones, from the room (`RoomSteps`): a card's answer, a request taken back, the «+». One step at a time; each
  // reads J3 again after it, so the top card says what it left, and a refused one asks the conversation again.
  const [steps, setSteps] = useState<StepsView>(NO_STEPS);
  // A step that landed on a card (`landedStep`): its button's ✓, the card's buttons held STEP_DONE_MS before they give way.
  const [landed, setLanded] = useState<{ key: string; kind: "accept" | "reject" | "withdraw" } | null>(null);
  const stepsSeen = useRef<StepsView>(NO_STEPS);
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
    }, (next) => {
      const done = landedStep(stepsSeen.current, next);
      // A refused step, whose close waits, or a failed read of the page: said once, in the site's toast, and gone by itself.
      const said = freshSaid(stepsSeen.current, next);
      stepsSeen.current = next;
      setSteps(next);
      if (done) setLanded(done);
      if (said) toast(said.text, { tone: said.tone, duration: STEP_SAID_MS });
    });
  }
  useEffect(() => {
    if (landed === null) return;
    const t = setTimeout(() => setLanded(null), STEP_DONE_MS);
    return () => clearTimeout(t);
  }, [landed]);
  // The question's words, kept while it slides away; nothing is drawn before the first question opens.
  const lastWords = useRef<ConfirmWords>({ title: "", body: "", yes: "", danger: false });
  if (steps.confirm) lastWords.current = steps.confirm;

  // A card from the other side (0481): what the top card's «المراحل» row says may have moved with it, so J3 once — for a card
  // that arrives, not for the ones the page drew.
  const newestSeen = useRef(initial[initial.length - 1]?.id ?? "");

  const newest = view.messages[view.messages.length - 1];
  useEffect(() => {
    if (!newest || newest.id === newestSeen.current) return;
    newestSeen.current = newest.id;
    if (!newest.mine && newest.ask) void closer.current?.readAgain();
    // The other party is writing: they may have answered, or proposed, since the strip was read.
    if (!newest.mine) void dealer.current?.refresh();
  }, [newest]);

  // Back on the tab: J3 once, so a chat that closed (or opened again) while the visitor looked away says so. One read per
  // return; none while the tab is hidden, and none on opening, which the page has just read.
  useEffect(() => {
    const c = closer.current;
    if (!c) return;
    const back = () => {
      if (document.visibilityState !== "visible") return;
      void c.readAgain();
      void dealer.current?.load();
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
    // Nafath first (requireNafath; 0498), before the box is cleared, so what was typed stays when it is closed unverified.
    if (!(await requireNafath())) return;
    // Guideline 1.2, where abuse is most direct — as the app's send refuses it (ContentFilter), before anything is sent
    // or uploaded.
    const refused = body ? rejectionReason(body) : null;
    if (refused) {
      sayFailed(refused);
      return;
    }
    setBusy(true);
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
    else sayFailed(apiMessage(r.error));
    return false;
  }

  /** The waiting photograph, with the words as its caption: uploaded now, at «إرسال», never at the pick. */
  async function sendPhoto(file: File, body: string): Promise<boolean> {
    try {
      const photo = await fullOnlyPhoto(file);
      if (!photo.ok) {
        sayFailed(photoMessage({ code: photo.code }));
        return false;
      }
      const up = await uploadChatPhoto({ contentType: photo.contentType, full: photo.full });
      if (!up.ok) {
        sayFailed(photoMessage(up.error));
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
        sayFailed(PHOTO_FAILED);
      } else {
        sayFailed(apiMessage(r.error));
      }
      return false;
    } catch {
      sayFailed(PHOTO_FAILED);
      return false;
    }
  }

  async function loadOlder() {
    const oldest = view.messages[0];
    if (olderBusy || !oldest) return;
    setOlderBusy(true);
    try {
      const r = await olderChatMessages(chatId, oldest.id);
      if (!r.ok) {
        setOlderFailed(true);
        sayFailed(apiMessage(r.error));
        return;
      }
      setOlderFailed(false);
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

  const said = view.notice;
  const oldestEnd = olderEnd({ more: older, empty: view.messages.length === 0, busy: olderBusy, failed: olderFailed });
  // R3's card is drawn while it is offered and the other account is here (the app's `_rateOn != null && !_otherGone`); an empty room
  // draws it in its list, in place of the invitation.
  const rateCard = rate.on !== null && !closing.closure.gone;
  const plan = closingPlan(closing.closure, { empty: view.messages.length === 0, ended: view.ended, notice: view.notice, rate: rateCard });
  const foot = (plan.middle === "messages" || plan.middle === "invite") && (rateCard || rate.thanked || rate.said !== null);
  const r = rater.current;
  // The card a landed step is on: the newest card of its request, an answer's line aside.
  const holder = landed ? cardHolding(view.messages, landed.key) : null;
  const name = roomName(otherName, closing.closure.gone);
  const notice = closedNotice(closing.closure.project);
  const unsent = closing.unsent;
  const s = stepper.current;
  const live = plansLive(about, { gone: closing.closure.gone, readOnly: closing.closure.closedAs === "readOnly" }) && !view.ended;
  const cards = roomCards(view.messages, { endedHere: steps.endedHere, live, hireEnded: hireEndedOf(about) });
  const thisYear = Number(today.slice(0, 4));
  const band = about ? bandView(about, { chatId, otherId, today, seesBoard }) : null;
  // The deal's rows (deal_strip.dart: `hidden` for a gone account, `deals: false` for a read-only chat); the closed line is not
  // drawn over a confirmed deal's band when it says the two agreed (`saidByBand`).
  const dealBands = closing.closure.gone || closing.closure.closedAs === "readOnly" ? [] : dealBandsOf(deal.data);
  const closedLine = plan.line && !(plan.line.agreed && dealBands.some((b) => b.kind === "confirmed")) ? plan.line : null;
  const dealWho = dealName(otherName);
  // Each sender's picture (the app's _PersonAvatar at 30): the other party's under the name the room gives them, «حساب غير موجود»'s
  // letter once they are gone, whose picture J3 blanks; the visitor's own from their account.
  const otherFace = closing.closure.gone ? "" : otherPicture;
  const mineFace = <PersonAvatar name={me.name} picture={me.picture} size={30} who="mine" />;
  const otherFaceAt = <PersonAvatar name={name} picture={otherFace} size={30} who="other" />;

  return (
    <>
      <div className="panel flex h-[calc(100dvh-var(--header-h)-15rem)] min-h-[26rem] flex-col overflow-hidden">
        {/* Who this is: their picture beside their name (1052c855), the whole a way to their public profile THROUGH this chat (the
            app's header, S-C1: the door `by-thread`, answered to the chat's two parties only). */}
        <div className="flex items-center justify-between gap-3 border-b border-black/5 px-5 py-3">
          <Link
            href={profileHref("thread", chatId)}
            spinner={false}
            data-room-header=""
            className="group flex min-w-0 items-center gap-2.5 rounded-full pe-2 transition-colors duration-fast hover:text-accent"
          >
            <span className="transition-transform duration-fast group-hover:scale-105">
              <PersonAvatar name={name} picture={otherFace} size={34} who="other" />
            </span>
            <span className="truncate text-sm font-semibold">{name}</span>
          </Link>
        </div>

        {/* ONE card at the top (the app's DealStrip `_Card`; the owner, 13 Nov 2026): what the chat is about, and a project's
            offer or milestones row (chatAbout.ts); what became of the advert — the quiet ink and a lock when it closed, the
            confirmed green and a check for the two who agreed, but not over a confirmed deal's band, which says the same; and
            the deal (`DealBands`), none while the other account is gone or the chat is read-only. */}
        <ChatAboutBand
          band={band}
          deal={
            dealBands.length > 0 ? (
              <DealBands
                bands={dealBands}
                busy={deal.busy}
                name={dealWho}
                headed={band !== null}
                aboutAdvertId={about?.advertId ?? null}
                on={{
                  onPick: () => dealer.current?.pick(),
                  onWithdraw: () => void dealer.current?.withdraw(),
                  onAnswer: (accept) => void dealer.current?.answer(accept),
                  onRate: (d) => dealer.current?.rate(d),
                }}
              />
            ) : null
          }
        >
          {closedLine && (
            <p
              data-closed-line={closedLine.agreed ? "agreed" : "readOnly"}
              className={`flex items-center gap-2.5 px-4 py-2.5 text-[13px] font-semibold leading-relaxed ${
                closedLine.agreed ? "text-[#2F8F5B]" : "text-ink-muted"
              }`}
            >
              <RoomMark name={closedLine.agreed ? "taskAlt" : "lock"} size={16} />
              {closedLine.text}
            </p>
          )}
        </ChatAboutBand>

        {/* «تم إلغاء هذا المشروع» under the top card, to both sides, above the messages (the app's ProjectCancelledBanner): from the
            same J3 the card is drawn from, and from each J3 after it, so a cancel made while the room is open arrives with the next
            read. */}
        <ProjectCancelledBand on={about?.cancelled === true} />

        {/* `polite` so an arriving message is announced without interrupting; `additions` so the whole
            conversation is not re-read when the list re-renders. */}
        <ol className="flex-1 overflow-y-auto px-5 py-5" aria-live="polite" aria-relevant="additions">
          {oldestEnd !== "none" && (
            <li className="mb-2 text-center">
              {oldestEnd === "failed" ? (
                // The app's ListEndFooter with its error: the line in red, and «إعادة المحاولة» asking the same page again.
                <div data-older="failed" className="flex flex-col items-center gap-1 py-2">
                  <p className="text-[13px] text-red-700">{OLDER_FAILED}</p>
                  <button type="button" onClick={loadOlder} className="text-[13px] font-bold text-accent hover:underline">
                    {OLDER_RETRY}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={loadOlder}
                  disabled={oldestEnd === "busy"}
                  className="btn btn-quiet px-4 py-1.5 text-sm disabled:opacity-50"
                >
                  {oldestEnd === "busy" ? "…" : "رسائل أقدم"}
                </button>
              )}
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
            <li key={m.id} className={`mt-3 flex items-end gap-1.5 ${sideOf(m.mine)}`}>
              {m.mine && mineFace}
              <MilestoneAskCard
                messageId={m.id}
                ask={m.ask}
                state={cards.stateOf(m.ask)}
                otherName={name}
                thisYear={thisYear}
                time={messageTime(m.sentAt)}
                // Once its step landed the card keeps its buttons a moment, the one that took it showing its ✓, the others waiting.
                actions={cards.carriesButtons(m.id, m.ask) || (landed !== null && holder === m.id)}
                waiting={steps.busy !== null || (landed !== null && holder === m.id)}
                busy={steps.busy?.key === m.ask.id && steps.busy.kind !== "plus" ? steps.busy.kind : null}
                landed={landed !== null && holder === m.id ? landed.kind : null}
                onAccept={() => s.accept(m.ask!)}
                onReject={() => s.refuse(m.ask!)}
                onWithdraw={() => s.withdraw(m.ask!)}
              />
              {!m.mine && otherFaceAt}
            </li>
          ) : m.offerMilestones ? (
            // The hire's card of the accepted offer's milestones (0503), on its sender's side; it opens the milestones page.
            <li key={m.id} className={`mt-3 flex items-end gap-1.5 ${sideOf(m.mine)}`}>
              {m.mine && mineFace}
              <OfferMilestonesCard chatId={chatId} messageId={m.id} card={m.offerMilestones} mine={m.mine} today={today}
                time={messageTime(m.sentAt)} />
              {!m.mine && otherFaceAt}
            </li>
          ) : (
            // A message on its sender's side: one's own from the right of the Arabic page, the other's at its left; the sender's
            // picture beside it at the page's edge, at the bubble's foot, where its clipped corner points (the app's _MessageRow).
            <li key={m.id} className={`mt-3 flex items-end gap-1.5 ${sideOf(m.mine)}`}>
              {m.mine && mineFace}
              <div
                className={`min-w-0 max-w-[78%] px-4 py-2.5 ${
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
              {!m.mine && otherFaceAt}
            </li>
          ))}
          {foot && (
            // R3, at the foot of the conversation: the newest thing in it, under the last message.
            <li className="mt-5 flex justify-center">
              <RateInChat view={rate} offered={rateCard} otherName={name} onOpen={() => r.open()} />
            </li>
          )}
          <div ref={bottom} />
        </ol>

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
            // Tighter below `sm`: with «+» beside the clip, a 390px room left the box 76px inside its padding, and «اكتب رسالتك»
            // broke over two lines it could not show (D10, 19 Nov). The gaps, the box's own padding and «إرسال»'s give way first.
            className="border-t border-line/70 bg-ground/60 p-3 sm:p-4"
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
            <div data-composer-row="" className="flex items-end gap-2 sm:gap-2.5">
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
                className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-2xl border border-line bg-surface px-3 py-2.5 outline-none sm:px-4 transition-colors duration-fast hover:border-accent/50 focus:border-accent disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={busy || view.ended || (!text.trim() && !pending)}
                aria-busy={sendingPhoto}
                className="btn btn-primary h-11 shrink-0 px-4 disabled:opacity-50 sm:px-5"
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
      {/* R3's box, opened from the card at the foot; kept here so a read that takes the card away leaves the box as it is. */}
      <RateBox
        view={rate}
        otherId={otherId}
        otherName={name}
        // The contractor's box names the customer as the app does (`customerName: _otherName`): the name as the room holds it, «حساب غير
        // موجود» once the account is gone, none when the room has none («قيّم العميل»).
        customerName={closing.closure.gone ? GONE_NAME : otherName}
        projectTitle={about?.title || about?.summary || ""}
        onClose={() => r.closed()}
        onRate={(stars, body, criteria) => void r.rate(stars, body, criteria)}
        onReviewed={() => r.reviewed()}
        onReviewRefused={(refused) => void r.reviewRefused(refused)}
        onReviewSending={(settled) => void r.reviewSending(settled)}
      />
      <ReadsAgainOnReturn read={() => (void closer.current?.readAgain(), void dealer.current?.load())} />
      <DealDialogs
        view={deal}
        name={dealWho}
        onPick={(pick) => void dealer.current?.propose(pick)}
        onBack={() => dealer.current?.back()}
        onAnswer={(accept, dealId) => void dealer.current?.answer(accept, dealId)}
        onLater={() => dealer.current?.later()}
        onCloseRating={() => dealer.current?.closeRating()}
        onSendRating={(stars, words) => dealer.current?.sendRating(stars, words) ?? Promise.resolve(null)}
      />
      {/* Held so the deal's question can tell its report form is open (`reportFormOpen`); `contents` draws no box of its own. */}
      {otherId && (
        <div ref={reportAt} className="contents">
          <ReportOrBlock
            subject={{ account: otherId }}
            kind="chatMessage"
            contentId={chatId}
            contentSummary={`محادثة مع ${name}`}
          />
        </div>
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

/**
 * The side of the room a message or a request's card sits on (the owner, 12 Nov 2026, first-hand: «the chat messages should be
 * reversed as of Arabic»; the app's 1052c855, chat_room_page.dart `_MessageRow`: `mine ? AlignmentDirectional.centerStart :
 * AlignmentDirectional.centerEnd`): what this person writes starts from the right of the Arabic page, what the other writes ends on
 * its left — by the page's direction (`justify-start` / `justify-end` under `dir="rtl"`), never a side of the screen.
 */
export const sideOf = (mine: boolean): string => (mine ? "justify-start" : "justify-end");

/**
 * A RETURN INSIDE THE SITE: the visitor comes back to the room by the router's back or forward, which restores the page as its
 * cache kept it — the messages the stream then brings up to date, the closing, the top card and R3 as they stood. The room reads J3
 * once then (`read`: RoomClosing.readAgain, which hands the thread to the top card and to R3). A fresh visit was read on the server
 * just now and reads nothing (`shownAgain`: the router keeps a page's bfcacheId for a back or forward, and makes a new one for
 * every fresh visit; this mount's own record, so another caller on the path never answers for it). One read per return, from this
 * mount alone: the tab coming back into view is the room's own listener, and a second one here would read twice.
 */
function ReadsAgainOnReturn({ read }: { read: () => void }) {
  const router = useRouter();
  const path = usePathname();
  const bfcacheId = (router as { bfcacheId?: string }).bfcacheId;
  useEffect(() => {
    const mine = shownAgain(path, bfcacheId);
    if (mine.returned) read();
    return mine.gone;
    // Once per mount, by the page's own id: a new `read` each render is the same read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, bfcacheId]);
  return null;
}

/** The red band of a cancelled project (project_cancelled_banner.dart: Icons.block and the words, bold, red.shade800 on
 *  red.shade50), sliding in when a read brings it; a fade only under reduced motion. */
function ProjectCancelledBand({ on }: { on: boolean }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <AnimatePresence initial={false}>
      {on && (
        <motion.p
          key="cancelled"
          role="status"
          data-project-cancelled=""
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
          className="mx-3 mt-2 flex items-center gap-2 rounded-xl border border-red-100 bg-red-50 px-4 py-2 text-[13px] font-bold text-red-800"
        >
          <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
            strokeLinecap="round" className="shrink-0">
            <circle cx="12" cy="12" r="9" />
            <path d="M5.6 5.6l12.8 12.8" />
          </svg>
          {PROJECT_CANCELLED}
        </motion.p>
      )}
    </AnimatePresence>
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
