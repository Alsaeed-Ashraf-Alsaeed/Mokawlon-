// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The home's projects strip drawn for whoever the app shows the board (`seesProjectsBoard`, projects_board.dart): a
 * guest and a contractor, never a customer (the owner, 12 Nov 2026: «projects listing should not appear to the normal
 * user»; «no keep it for the guest»), nor a signed-in account whose profile has not arrived yet, «so a customer's
 * screen never flashes the board while the profile is read; a contractor's appears when it lands».
 *
 * The home is one cached page for every visitor, so who is looking is asked here, after hydration, as `ContractorsOnly`
 * asks it: a guest (no sign-in mark) is asked nothing and keeps what the page draws for one. A signed-in visitor's
 * browser reads its own account (B1, GET /me, shared with any other read of it in flight), once and again each time
 * the tab comes back into view (`askAndReadOnReturn`), and the strip waits for that answer. The mark is heard as every
 * gate but HiddenFromOwner's hears it (`subscribeToMark`, apiDoor.test.ts). A contractor's strip then
 * drops what only a guest is offered (`data-board-viewer`: «أنشر طلبك»). A build for Firebase draws it as before.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { seesBoardFromAnswer } from "@/lib/models/homeProjects";
import { askAndReadOnReturn } from "@/components/HiddenFromOwner";

export function SeesProjectsBoard({ children }: { children: React.ReactNode }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn !== "api" || !marked) return <div className="group/board">{children}</div>;
  return <SignedInBoard>{children}</SignedInBoard>;
}

/** A signed-in visitor's strip: drawn on their account's answer alone (exported for its test). */
export function SignedInBoard({ children }: { children: React.ReactNode }) {
  // Null until the account answers: nothing drawn meanwhile, as the app draws nothing until the profile arrives.
  const [sees, setSees] = useState<boolean | null>(null);
  // `accountId` "" names nobody: the read is the visitor's own account (`ownerReadPath`), and only its role is read.
  useEffect(() => askAndReadOnReturn({ accountId: "" }, seesBoardFromAnswer, setSees), []);
  if (!sees) return null;
  return (
    <div className="group/board" data-board-viewer="contractor">
      {children}
    </div>
  );
}
