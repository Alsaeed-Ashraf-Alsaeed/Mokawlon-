// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import type { Application } from "@/lib/models/application";
import { PriceTalk } from "./PriceTalkActions";

/**
 * The contractor's half of a price talk, for the form that drew these answers before the talk had moves
 * (`OfferFormLive`): what the app offers the contractor now (0489; the app's 7ae3a4f6) — while the customer's price waits
 * on them, «قبول السعر X ريال», «رفض السعر» and «سعر آخر»; after a refusal by either side, «سعر جديد». On a staged offer
 * whose milestones carry amounts, a new price re-splits them in the same sheet, and an acceptance they do not add up to
 * opens «عدّل مبالغ المراحل» first: one write, as the door asks. `PriceTalkActions` is the same, by the project's id.
 *
 * **Accepting is not approving.** It records the customer's price as agreed; `status` is untouched, so the customer still
 * has to hire — the owner's pick (18 Nov 2026: agreeing a price does not hire).
 *
 * The write is the build's engine's (quoteChoice.ts, W-2s): the new backend's D15 by the quote's own address, which tells
 * the customer, or Firebase's round on the offer document. The form reads itself again through `onDone`.
 */
export function ContractorRoundActions({
  customerPhone,
  serviceDate,
  offer,
  onDone,
}: {
  customerPhone: string;
  serviceDate: string;
  offer: Application;
  onDone: () => void;
}) {
  return (
    <div className="mt-3 empty:hidden">
      <PriceTalk side="contractor" requestId={serviceDate} offer={offer} onDone={onDone} customerPhone={customerPhone} refresh={false} />
    </div>
  );
}
