// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { handGuestContractorsOnce, handGuestSavedOnce } from "@/lib/guestSaved";

/**
 * «المفضلة» and «الطلبات المحفوظة», opened straight after a sign-in: the projects and the contractors this browser saved as a guest join the
 * account first (`handGuestSavedOnce` and `handGuestContractorsOnce`, once per account per browser, as the app's stores
 * inherit the device's lists), and the page, drawn from the server's lists, is read again when any did. Draws nothing;
 * asks nothing when there is no guest list.
 */
export function GuestSavedHandover() {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    Promise.all([handGuestSavedOnce(), handGuestContractorsOnce()])
      .then(([projects, contractors]) => projects + contractors)
      .then((taken) => {
        if (live && taken > 0) router.refresh();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [router]);
  return null;
}
