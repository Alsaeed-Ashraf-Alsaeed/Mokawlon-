// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { threadIdFor } from "@/lib/models/chat";
import { useSession } from "@/lib/auth/useSession";

/**
 * Opens a conversation with a contractor.
 *
 * The site could read and reply to threads but had no way to *start* one, while
 * `/me/chats`'s empty state told the user to go and do exactly that. This is the
 * missing half.
 *
 * Ported from `ChatFirestore.openThread`: a transaction that creates the thread
 * only when it does not already exist. The transaction is what matters — the id
 * is derived from the two phone numbers, so both parties tapping "message" at
 * once resolve to the same document, and a plain `set` from the slower one would
 * blank the other's `participantNames` and unread counts.
 *
 * `unread` starts at 0 for both. A thread with no messages must not arrive
 * wearing a badge.
 */
export function StartChatButtonLive({
  otherPhone,
  otherName,
  projectSummary = "",
  className,
  children,
}: {
  otherPhone: string;
  otherName: string;
  projectSummary?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const { phone, loading } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Messaging yourself is not a conversation.
  const self =
    phone && phone.replace(/\D/g, "") === otherPhone.replace(/\D/g, "");
  if (loading || self) return null;

  async function open() {
    if (!phone) {
      router.push(
        `/login?next=${encodeURIComponent(`/contractor/${encodeURIComponent(otherPhone)}`)}`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const chatId = threadIdFor(phone, otherPhone);
      const ref = doc(db, "chats", chatId);

      // BOTH names, exactly as `ChatFirestore.openThread` writes them.
      //
      // Only the other party's used to be written, on the reasoning that the
      // thread needs it for their list. It needs the sender's too, and not
      // only for the app's own chat list: `onChatMessageCreated` titles the
      // PUSH with `participantNames[senderPhone]`, so every message sent from
      // a thread opened here arrived on the recipient's phone titled «رسالة
      // جديدة» instead of the sender's name — for the life of the thread, on
      // Android and iOS both.
      //
      // One document read, once, and only when a thread is actually being
      // created. The app has this in memory; the browser does not.
      let myName = "";
      try {
        const me = await getDoc(doc(db, "users", phone));
        myName = String(me.get("name") ?? me.get("userName") ?? "");
      } catch {
        // Blank is what this wrote before, and `displayName` still falls back
        // to the phone number. A failed read must not stop a conversation.
      }

      await runTransaction(db, async (tx) => {
        const existing = await tx.get(ref);
        if (existing.exists()) return;
        tx.set(ref, {
          participants: [phone, otherPhone],
          participantNames: { [phone]: myName, [otherPhone]: otherName },
          lastMessageText: "",
          lastMessageAt: serverTimestamp(),
          lastMessageSender: "",
          unread: { [phone]: 0, [otherPhone]: 0 },
          projectSummary,
        });
      });

      router.push(`/me/chats/${encodeURIComponent(chatId)}`);
    } catch {
      setError("تعذر فتح المحادثة، برجاء المحاولة مرة أخرى");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={open} disabled={busy} className={className}>
        {busy ? "..." : (children ?? "مراسلة")}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </>
  );
}
