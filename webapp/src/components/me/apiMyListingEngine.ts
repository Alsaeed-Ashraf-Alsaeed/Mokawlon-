// منصة مقاولون — the new backend's writes to a seller's listing (W-2g): the availability route and the withdrawal, as
// the app's API build sends them. A refusal reads as the app's sentence for its code (apiMessage); the client answers
// every failure as one, so nothing here throws.
import { deleteListing, patchListingAvailability } from "@/lib/api/listings";
import { apiMessage } from "@/lib/api/messages";
import type { MyListingEngine } from "./myListingEngine";

export const apiMyListingEngine: MyListingEngine = {
  async setAvailability(id, flags) {
    const done = await patchListingAvailability(id, flags);
    if (done.ok) return { ok: true };
    // The page read the run as going and the server reads it as over: the card is redrawn from a fresh read.
    if (done.error.code === "run_ended") return { ok: false, message: apiMessage(done.error), reload: true };
    return { ok: false, message: apiMessage(done.error) };
  },
  async remove(id) {
    const done = await deleteListing(id);
    return done.ok ? { ok: true } : { ok: false, message: apiMessage(done.error) };
  },
};
