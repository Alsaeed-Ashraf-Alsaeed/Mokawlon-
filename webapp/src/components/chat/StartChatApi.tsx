// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «مراسلة» on a build for the new backend (W-14c) — `StartChatButton`'s counterpart, by an account or by an advert
 * (J2, `ChatWith`), where the app's API build opens a conversation: a contractor's page by their account, a property's
 * and a listing's page by the advert (the owner's rule, 27 Oct 2026), an offer by its contractor's account and the
 * project.
 *
 * A visitor without the API's sign-in mark gets the same control as a link to sign in that comes back to `back`, as
 * `StartChatButton` does for a guest on Firebase; the mark is listened to as every gate that draws by it is. Signed
 * in, the press asks J2 and goes to the room — or says why not, in the app's words (`openedTo`): a block, the
 * visitor's own account or advert, an advert gone. Nothing is asked before the press. A guest's link and a signed-in
 * visitor's button are the same control to the eye; the page renders the link and the mark decides after hydration.
 */
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { openChat } from "@/lib/api/chat";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { openedTo, type ChatWith } from "@/lib/models/chatOpen";

export function StartChatApi({
  to,
  projectSummary = "",
  back,
  className,
  children,
}: {
  to: ChatWith;
  /** What the conversation is about, as the app sends it: an advert's title, a project's line; '' for none. */
  projectSummary?: string;
  /** This page's path, where a sign-in comes back to. */
  back: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!marked) {
    return (
      <Link href={`/login?next=${encodeURIComponent(back)}`} className={className}>
        {children ?? "مراسلة"}
      </Link>
    );
  }

  async function open() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const out = openedTo(await openChat(to, projectSummary), to);
    if ("go" in out) {
      router.push(out.go);
      return;
    }
    setError(out.say);
    setBusy(false);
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
