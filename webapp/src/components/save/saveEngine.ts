// منصة مقاولون — what the save toggle asks of the sign-in the build runs (W-2u): whether the thing is on the signed-in
// visitor's list, and to save or unsave it. Firebase's engine makes the toggle's own reads and writes; the new
// backend's asks the API. Chosen by saveChoice.ts.
import type { SavedKind } from "@/lib/models/saved";

export interface SaveEngine {
  /** Whether `itemId` is on the visitor's list of `kind`. Null when there is nobody to save for, or when the thing is
   *  the visitor's own profile, which is no shortlist entry: the toggle draws nothing. A read that fails is false. */
  open(kind: SavedKind, itemId: string): Promise<boolean | null>;
  /** Saves (`on`) or unsaves it, and answers the state the list now holds: null when the list refuses it as the
   *  visitor's own profile (the toggle then draws nothing); a failure answers the state before, unsaid — a failed
   *  save is not worth an error surface on somebody's listing. */
  set(kind: SavedKind, itemId: string, on: boolean): Promise<boolean | null>;
}
