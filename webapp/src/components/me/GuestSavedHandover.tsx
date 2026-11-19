// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { handGuestSavedOnce } from "@/lib/guestSaved";

/**
 * «المحفوظات», opened straight after a sign-in: the projects this browser saved as a guest join the account first
 * (`handGuestSavedOnce`, once per account per browser, as the app's store inherits the device's list), and the page,
 * drawn from the server's list, is read again when any did. Draws nothing; asks nothing when there is no guest list.
 */
export function GuestSavedHandover() {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    handGuestSavedOnce()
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
