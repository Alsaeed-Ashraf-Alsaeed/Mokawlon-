// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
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

      // The signed-in user's own display name is not to hand here, and the
      // thread only needs it for the *other* party's list. An empty string
      // falls back to the phone number in `displayName`, which is what the app
      // shows for a participant whose name it has not learned yet.
      await runTransaction(db, async (tx) => {
        const existing = await tx.get(ref);
        if (existing.exists()) return;
        tx.set(ref, {
          participants: [phone, otherPhone],
          participantNames: { [otherPhone]: otherName },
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
