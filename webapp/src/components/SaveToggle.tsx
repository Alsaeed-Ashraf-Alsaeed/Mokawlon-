// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `SaveToggleLive`. Signed-out visitors see nothing either
 * way, so for them there is no reason to fetch the Firebase SDK the Live half
 * needs — which matters most here, because these render on cards, many to a
 * page. See `BumpPropertyViews`.
 *
 * In a build for the new backend (W-2u) the cookie read is the API's sign-in
 * mark (`mk_in`, `@/lib/auth/signedInMark`), as the offer form's gate reads it,
 * and the Live half asks the API — no Firebase at all.
 *
 * A CONTRACTOR'S heart there is not this toggle's (`ContractorHeart`): it is the app's one heart (`SaveContractorButton`), which
 * shares one copy of the list with the cards on the same page and says the app's words. So for that kind the mark does not gate it:
 * the heart itself draws for a guest and for an account.
 *
 * A GUEST SAVES NOTHING (the owner, 24 Nov 2026: «the user can't save anything unless they are signed in»): in a build for the new
 * backend the property's, the listing's and the project's toggle are drawn for a guest too, as not saved (the app: «A guest sees the
 * heart, drawn as not saved, and a tap saves nothing and says «سجل الدخول لاستخدام حسابك»»), after hydration only, and a tap says the
 * sentence and nothing else: no list, no storage, no request, and the lazy half (the engine) is never fetched for them. A Firebase
 * build still draws nothing for a signed-out visitor.
 *
 * THE ROOM GOES WITH THE DOOR WHERE THE DOOR IS GONE FOR GOOD (the round 17 review of batch G, R4-L2; the round 18 review's L1). The one door the
 * API ever takes away as the visitor's OWN item is the heart on a contractor's page: only `saved_contractors` has the CHECK that answers 409 `self`
 * (migration 0150, `account_id <> contractor_id`; core maps only `saved_contractors_check`), so the property's, the listing's and the project's toggle
 * can never meet it. When the page learns the profile is the visitor's own (the account read, or a press refused with `self`), the heart draws
 * nothing and tells this gate (`onNoDoor`), which draws no room, so the box is empty again. Where a door draws nothing for another reason the room
 * STAYS, rightly: a list read that answers 401 (the session ended) is followed by the sign-in mark clearing, and the guest's door, the same size, is
 * drawn in its place; and on that page `HiddenFromOwner` takes the whole gate away, room and all, once its owner read says the profile is theirs.
 */
import { useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";
import { useHydrated } from "@/lib/useHydrated";
import { saySignInToUse } from "@/components/save/signInToUse";
import { SaveDoorRoom } from "@/components/save/SaveDoorRoom";
import type { SavedKind } from "@/lib/models/saved";
import { SaveToggleButton } from "./SaveToggleButton";

const Live = dynamic(
  () => import("./SaveToggleLive").then((m) => m.SaveToggleLive),
  { ssr: false },
);

// Drawn on the client alone (it reads the page's saved list), so nothing of it is in the page's HTML either way.
const Heart = dynamic(
  () => import("./contractors/ContractorHeart").then((m) => m.ContractorHeart),
  { ssr: false },
);

export function SaveToggle(props: {
  kind: SavedKind;
  itemId: string;
  className?: string;
  compact?: boolean;
}) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  // Not in the server's HTML, nor before hydration says who is looking: a signed-in visitor's browser must not draw a guest's heart first.
  const hydrated = useHydrated();
  // The door's room, in the server's HTML and until the door is drawn beside it (`SaveDoorRoom`): the page is cached for everybody and the
  // door is drawn on the client, so nothing beside it moves when it arrives. A build for the new backend only; an item with no id has no door.
  const [noDoor, setNoDoor] = useState(false);
  const room = builtSignIn === "api" && props.itemId && !noDoor ? <SaveDoorRoom compact={props.compact} /> : null;
  if (builtSignIn === "api" && props.kind === "saved") return props.itemId ? <>{room}<Heart id={props.itemId} look="page" onNoDoor={setNoDoor} /></> : null;
  if (builtSignIn === "api" && !marked) return props.itemId ? (hydrated ? <>{room}<GuestToggle {...props} /></> : room) : null;
  if (builtSignIn === "api" ? !marked : !uid) return null;
  return <>{room}<Live {...props} /></>;
}

/** A guest's toggle: drawn as not saved, and a tap says why nothing is saved (`signedInOrToast`) and does nothing else. */
export function GuestToggle({ kind, className, compact, say = saySignInToUse }: {
  kind: SavedKind;
  className?: string;
  compact?: boolean;
  say?: () => void;
}) {
  return <SaveToggleButton kind={kind} saved={false} onPress={() => say()} className={className} compact={compact} />;
}
