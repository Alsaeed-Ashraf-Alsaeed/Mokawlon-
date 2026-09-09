// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { notFound, redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { myThread } from "@/lib/data/chat";
import { adminDb } from "@/lib/firebase/admin";
import { displayName, messageFromJson, otherParty } from "@/lib/models/chat";
import { ChatRoom } from "@/components/chat/ChatRoom";
import { MeShell } from "@/components/me/MeShell";
import { decodeSegment } from "@/lib/safe";
import { AppLink as Link } from "@/components/nav/AppLink";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function ChatRoomPage({ params }: Params) {
  const phone = await currentPhone();
  const chatId = decodeSegment((await params).id);
  if (!phone) {
    redirect(`/login?next=${encodeURIComponent(`/me/chats/${encodeURIComponent(chatId)}`)}`);
  }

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
      action={
        <Link href="/me/chats" spinner={false} className="btn btn-quiet px-4 py-2 text-sm">
          كل المحادثات
        </Link>
      }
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
