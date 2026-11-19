// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import type { Application } from "@/lib/models/application";
import { PriceTalk } from "./PriceTalkActions";

/**
 * The customer's moves on an offer's price talk, for the page that drew this form before the talk had moves
 * (`OffersList`): what the app offers the customer now (0489; the app's 7ae3a4f6) — while the contractor's price waits on
 * them, «قبول السعر X ريال», «رفض السعر» and «سعر آخر»; while nobody's price waits, «سعر مقابل», its sheet asking a price
 * that is not the one on the table and a message, as the door does. `PriceTalkActions` is the same, by the project's id.
 *
 * **A round never changes `status`.** Agreeing a price hires nobody (the owner's pick, 18 Nov 2026): «قبلت العرض» keeps
 * meaning the one thing it has always meant — the approval in `OffersList`.
 *
 * The write is the build's engine's (`offersChoice.ts`, W-2o): the API's D15 on the new backend, which tells the
 * contractor; a Firebase build files the counter alone. The page reads itself again through `onDone`, once a round is in.
 */
export function CounterOfferForm({
  customerPhone,
  serviceDate,
  offer,
  onDone,
}: {
  customerPhone: string;
  /** The project's own id: Firebase's document (its date), or the new backend's. */
  serviceDate: string;
  offer: Application;
  onDone: () => void;
}) {
  return (
    <div className="mt-3 empty:hidden">
      <PriceTalk side="customer" requestId={serviceDate} offer={offer} onDone={onDone} customerPhone={customerPhone} refresh={false} />
    </div>
  );
}
