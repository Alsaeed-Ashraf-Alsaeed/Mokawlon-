// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 *
 * The signed-in press is V's morphing button, in the app's words for each state: at rest the caller's label
 * («مراسلة», «مراسلة المقاول»); while J2 is out a spinner beside that same word, as the app's button puts its
 * CircularProgressIndicator where its icon was and keeps its label (`_openingChat`: each_worker_page.dart,
 * property_page.dart, listing_page.dart, sponsored_ad_page.dart); a drawn ✓ beside it while the room is on its way,
 * held until this page goes (the app goes straight to the room and says nothing of its own); and a refusal said in
 * the site's toast for the app's four seconds (showAlertToast; the offer section's SnackBar), the button at rest
 * again at once, as the app's `finally` puts it.
 */
import { isValidElement, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { sayAlert } from "@/components/properties/sayToast";
import { MorphButton } from "@/components/ui/MorphButton";
import type { MorphState } from "@/components/ui/logic";
import { requireNafath } from "@/components/me/nafath/requireNafath";
import { openChat } from "@/lib/api/chat";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { openedTo, type ChatWith } from "@/lib/models/chatOpen";

/** The app's word on every door that opens a conversation («مراسلة»), where the caller names none. */
export const CHAT_LABEL = "مراسلة";

/** The words a label holds, its icons left out: «مراسلة» from `<Icon /><span>مراسلة</span>`. */
export function labelText(node: ReactNode): string {
  const walk = (n: ReactNode): string =>
    typeof n === "string" || typeof n === "number" ? String(n)
      : Array.isArray(n) ? n.map(walk).join(" ")
        : isValidElement<{ children?: ReactNode }>(n) ? walk(n.props.children)
          : "";
  return walk(node).replace(/\s+/g, " ").trim();
}

type Weight = "primary" | "outline" | "quiet";

/**
 * How the morphing button wears the caller's class. A `btn` caller keeps its weight (`btn-primary`, `btn-quiet`,
 * `btn-outline`; primary when it names none), which the morph draws itself. A caller that draws its own frame — an
 * offer's door, a cell of the card's last row — keeps that frame: the quiet weight with its border, ground and shadow
 * taken off, as the row's other morphing doors wear it (OffersList's Door), and its icon over its word when the cell
 * stacks them (`flex-col`).
 */
export function chatButtonFrame(className = ""): { variant: Weight; className: string; ownFrame: boolean; stacked: boolean } {
  if (/(^|\s)btn(\s|$)/.test(className)) {
    const variant = (/(?:^|\s)btn-(primary|outline|quiet)(?=\s|$)/.exec(className)?.[1] ?? "primary") as Weight;
    const rest = className.split(/\s+/).filter((c) => c !== "" && c !== "btn" && c !== `btn-${variant}`).join(" ");
    return { variant, className: rest, ownFrame: false, stacked: false };
  }
  const stacked = /(^|\s)flex-col(\s|$)/.test(className);
  return { variant: "quiet", className: `${className} rounded-none border-0 bg-transparent shadow-none`.trim(), ownFrame: true, stacked };
}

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
  const [state, setState] = useState<MorphState>("idle");

  if (!marked) {
    return (
      <Link href={`/login?next=${encodeURIComponent(back)}`} className={className}>
        {children ?? CHAT_LABEL}
      </Link>
    );
  }

  const label = children ?? CHAT_LABEL;
  const words = labelText(label);
  const frame = chatButtonFrame(className);

  async function open() {
    if (state !== "idle") return;
    setState("busy");
    // Contact: Nafath first (requireNafath; the app's c4013f8db, 0498). Closed unverified, the button is at rest again.
    if (!(await requireNafath())) return setState("idle");
    const out = openedTo(await openChat(to, projectSummary), to);
    if ("go" in out) {
      setState("done");
      router.push(out.go);
      return;
    }
    sayAlert(out.say);
    setState("idle");
  }

  return (
    <MorphButton
      state={state}
      onClick={open}
      variant={frame.variant}
      className={frame.className}
      busyLabel={words}
      showBusyLabel={!frame.ownFrame}
      doneLabel={words}
    >
      {frame.stacked ? <span className="flex flex-col items-center gap-1">{label}</span> : label}
    </MorphButton>
  );
}
