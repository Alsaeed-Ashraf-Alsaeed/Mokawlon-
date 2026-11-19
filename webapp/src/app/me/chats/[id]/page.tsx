// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myThread } from "@/lib/data/chat";
import { adminDb } from "@/lib/firebase/admin";
import { displayName, messageFromJson, otherParty } from "@/lib/models/chat";
import { ChatRoom } from "@/components/chat/ChatRoom";
import { ChatRoomApi } from "@/components/chat/ChatRoomApi";
import { partyName, roomMessages } from "@/components/chat/chatRoomEngine";
import { roomClosure, roomName } from "@/components/chat/roomClosure";
import { hireEndedOf, rateOnOf, roomAboutOf } from "@/lib/models/chatAbout";
import { milestonesPage } from "@/lib/models/projectMilestones";
import { MeShell } from "@/components/me/MeShell";
import { decodeSegment } from "@/lib/safe";
import { AppLink as Link } from "@/components/nav/AppLink";
import { threadWithMessages } from "../../../../../../backend/core/src/chat.ts";
import { threadMilestones } from "../../../../../../backend/core/src/milestones.ts";
import { readMe } from "../../../../../../backend/core/src/me.ts";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** J3's page: the room asks for older messages only after a whole one. */
const FIRST_PAGE = 25;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const signIn = (chatId: string) => `/login?next=${encodeURIComponent(`/me/chats/${encodeURIComponent(chatId)}`)}`;

const allChats = (
  <Link href="/me/chats" spinner={false} className="btn btn-quiet px-4 py-2 text-sm">
    كل المحادثات
  </Link>
);

export default async function ChatRoomPage({ params }: Params) {
  const chatId = decodeSegment((await params).id);
  return signInFrom(process.env) === "api" ? apiRoom(chatId) : firebaseRoom(chatId);
}

/**
 * The room on the new backend (W-14b): the thread and its newest messages read as the visitor (core's
 * threadWithMessages, the API's J3, under the conversations' row security), so a conversation that is not theirs —
 * and one a block has closed — is not found, as J3 answers 404 for both. A conversation's id is a uuid there; any
 * other is no conversation, and is not asked.
 *
 * The same read says whether the chat closed with its advert and how, and whether the other party deleted their account
 * (`roomClosure`, W2 of the closed-chats plan): the room draws both from it with no read of its own, and the heading names
 * a gone account «حساب غير موجود», as the room does. The same read names what the chat is about (`roomAboutOf`): the room's top
 * card, a project's offer row or its milestones row, and the milestone cards' rules, with no read of their own.
 *
 * R3: once the project's hire has ended (done or cancelled, as J3's `about.hire` says) and the other account is here, the same
 * transaction reads the hire's page (core's threadMilestones, the API's GET /chats/:id/milestones) for whether the visitor may rate
 * the other side now (`canReview`) and from which side; nothing is read for it while the hire is under way, on any other chat, or
 * about an account that is gone.
 *
 * Each message has its sender's picture beside it (the app's 1052c855): the other party's is J3's (`otherImageUrl`, blanked for an
 * account that is gone), the visitor's own their account's (core's readMe, the same transaction, as «تقييماتي» and an own ad's
 * page read it), read only for a conversation that is theirs. Core calls per page: two (threadWithMessages, readMe), three for a
 * chat whose hire has ended.
 *
 * The same readMe says whether the visitor is shown the projects board (a contractor; the app's seesProjectsBoard), for what the top
 * card's first row reads on tap: nothing more is read for it.
 */
async function apiRoom(chatId: string) {
  if (!UUID.test(chatId)) notFound();
  const found = await asVisitor(async (tx) => {
    const room = await threadWithMessages(tx, chatId, FIRST_PAGE);
    if (!room) return null;
    const ended = hireEndedOf(roomAboutOf(room.thread)) && !room.thread.otherGone;
    const hire = ended ? await threadMilestones(tx, chatId) : null;
    const me = await readMe(tx);
    return { ...room, hire, me: { name: me?.name ?? "", picture: me?.imageUrl ?? "" }, seesBoard: me?.role === "contractor" };
  });
  if (!found) redirect(signIn(chatId));
  if (!found.value) notFound();
  const { thread, messages, hire, me, seesBoard } = found.value;
  const name = partyName(thread.otherName);
  const closure = roomClosure(thread);
  const about = roomAboutOf(thread);

  return (
    <MeShell title={roomName(thread.otherName, closure.gone)} lede={thread.projectSummary || undefined} action={allChats}>
      <ChatRoomApi
        chatId={thread.id}
        otherId={thread.otherId}
        otherName={name}
        initial={roomMessages(messages)}
        initialUnread={thread.unread}
        hasOlder={messages.length >= FIRST_PAGE}
        closure={closure}
        about={about ?? undefined}
        rating={rateOnOf(about, milestonesPage(hire), closure.gone) ?? undefined}
        otherPicture={closure.gone ? "" : thread.otherImageUrl}
        me={me}
        seesBoard={seesBoard}
      />
    </MeShell>
  );
}

async function firebaseRoom(chatId: string) {
  const phone = await currentPhone();
  if (!phone) redirect(signIn(chatId));

  // `myThread` returns null unless the caller is in `participants`. A thread id
  // is two phone numbers joined, so it is guessable — without that check,
  // constructing an id would be enough to read someone else's conversation.
  const thread = await myThread(phone, chatId);
  if (!thread) notFound();

  const other = otherParty(thread, phone);

  // The first page is rendered on the server so the conversation is readable
  // before any JavaScript runs; the client then attaches the live listener.
  const snap = await adminDb()
    .collection("chats")
    .doc(chatId)
    .collection("messages")
    .orderBy("sentAt", "desc")
    .limit(50)
    .get();

  const initial = snap.docs
    .map((d) => messageFromJson(d.data() as Record<string, unknown>, d.id))
    .reverse();

  // Threads opened by an older build of this site recorded only the OTHER
  // party's name, and `onChatMessageCreated` titles the push with
  // `participantNames[senderPhone]` — so every message this user sends in such
  // a thread reaches the other phone titled «رسالة جديدة» rather than their
  // name. `StartChatButtonLive` no longer creates threads that way; this is
  // what repairs the ones already out there.
  //
  // One read, only when the name is actually missing, and it rides into the
  // next message's existing batch rather than costing a write of its own.
  let myNameRepair = "";
  if (!thread.participantNames[phone]) {
    const me = await adminDb().collection("users").doc(phone).get();
    myNameRepair = String(me.get("name") ?? me.get("userName") ?? "");
  }

  return (
    <MeShell
      title={displayName(thread, other) || other}
      lede={thread.projectSummary || undefined}
      action={allChats}
    >
      <ChatRoom
        chatId={chatId}
        me={phone}
        other={other}
        otherName={displayName(thread, other) || other}
        initial={initial}
        initialUnread={thread.unread[phone] ?? 0}
        myNameRepair={myNameRepair}
      />
    </MeShell>
  );
}
