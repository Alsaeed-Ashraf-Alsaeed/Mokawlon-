// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «تحقق من رخصة فال» inside a FAL-hidden ad's card (my_properties_page.dart's `_renewFal`, 650525ef): the FAL card in a
 * sheet. A valid check is the renewal (rega_check_record): the hidden ads come back by themselves and the server tells
 * the owner «عادت إعلاناتك»; the sheet closes on the FAL reading current, says «تم التحقق من رخصة فال — عادت إعلاناتك
 * المخفية» in the site's toast for the app's four seconds, and the list reads again.
 */
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type { FalView } from "@/lib/rega";
import { MY_PROPERTY_WORDS as W } from "@/lib/models/myProperty";
import { Sheet } from "@/components/ui/Sheet";
import { FalCheckCard } from "./FalCheckCard";
import { sayDone } from "./sayToast";

/** Whether what the FAL card handed up ends the renewal: the account's FAL current. */
export const falRenewed = (fal: FalView | null): boolean => fal?.current === true;

export function FalRenewal({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const changed = useCallback((fal: FalView | null) => {
    if (!falRenewed(fal)) return;
    setOpen(false);
    sayDone(W.falRenewed);
    router.refresh();
  }, [router]);

  return (
    <>
      <button
        type="button"
        data-fal-renew={id}
        onClick={() => setOpen(true)}
        className="rounded-lg px-3 py-1.5 text-sm font-bold text-red-800 max-sm:min-h-11 transition-[background-color,transform,scale] duration-fast hover:bg-red-100 active:scale-[0.97]"
      >
        {W.falRenew}
      </button>
      {/* The site's sheet: it rises from the foot of a phone, as the app's bottom sheet does, and slides in from the
          side on a wide screen; named by the words that opened it. */}
      <Sheet open={open} onClose={() => setOpen(false)} title={W.falRenew} size="sm">
        <FalCheckCard enabled onChanged={changed} />
      </Sheet>
    </>
  );
}
