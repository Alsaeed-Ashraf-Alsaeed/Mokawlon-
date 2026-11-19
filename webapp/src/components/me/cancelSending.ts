// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { createContext } from "react";

/**
 * Who waits while a cancel is out: the close card around the button (E1's HireCloseCard, CompleteProject.tsx) hands its
 * setter here, as the app's card holds both of its exits under `_cancelling` («إلغاء المشروع» under way: both of the card's
 * exits wait for it). Told `true` when the cancel is sent and `false` when it is refused. A cancel that landed is never let
 * go: the page reads itself again and the card goes with the hire, as the app's card offers neither exit once the hire has
 * ended. With no card around it (no accepted quote: the cancel stands alone) nobody is told.
 */
export const CancelSending = createContext<((sending: boolean) => void) | null>(null);
