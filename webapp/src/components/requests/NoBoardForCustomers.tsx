// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The projects board is not a customer's: the app's `seesProjectsBoard` (projects_board.dart) — a guest and a contractor see
 * it, a signed-in customer never does (the owner, 12 Nov 2026: «projects listing should not appear to the normal user»;
 * «no keep it for the guest»). The app's customer has no way to it: no «المشاريع» tab, no strip on the home, no saved
 * projects, no notice that falls back to it. Their projects are «مشاريعي» on «حسابي» (home_page.dart, 16 Nov 2026), and that
 * is where the site sends a customer who reaches the board by its address or an old link.
 *
 * The board is one page for every visitor, so who is looking is asked here, after hydration, as the home's strip asks it
 * (`SeesProjectsBoard`): a guest is asked nothing. A signed-in visitor's browser reads its own account (B1, GET /me, shared
 * with any other read of it in flight), once and again each time the tab comes back into view. Only an answer that says
 * customer sends anyone away: a failure decides nothing, so a contractor whose read failed keeps the board. Nothing drawn.
 */
import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { CUSTOMER_PROJECTS, boardViewerOf } from "@/lib/models/boardOwn";
import { askAndReadOnReturn } from "@/components/HiddenFromOwner";

export function NoBoardForCustomers() {
  const router = useRouter();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  useEffect(() => {
    if (builtSignIn !== "api" || !marked) return;
    // `accountId` "" names nobody: the read is the visitor's own account, and only its role is read.
    return askAndReadOnReturn({ accountId: "" }, boardViewerOf, (viewer) => {
      if (viewer === "customer") router.replace(CUSTOMER_PROJECTS);
    });
  }, [marked, router]);
  return null;
}
