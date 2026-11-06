// منصة مقاولون — the view counters on the new backend (W-2x): G11 for a property, D8 for a project, H8 for a listing and
// I7 for an announcement (rev11's FEATURE REVIEW 27, F-1), by the API's id,
// signed by the session's cookies. The server counts once per viewer per day and not the owner's own view, so neither
// is asked here; what it answers changes nothing on the page, and apiRequest answers every failure rather than throw.
//
// Every open asks, with no guard in the tab as Firebase's engine keeps: the server's once a day is the one that counts,
// and a guard here could only undercount — a tab marked before a request that went unsigned or failed, and a tab
// marked by one account and opened by the next (the W-2x review's F1 and F3). A request refused for its token is
// asked once more after one refresh, by the door (`apiRequest`).
import { recordAdView, recordListingView, recordPropertyView, recordRequestView } from "@/lib/api/views";
import type { ViewEngine } from "./viewEngine";

export const apiViewEngine: ViewEngine = {
  async property(id) {
    if (!id) return;
    await recordPropertyView(id);
  },
  async request(id) {
    if (!id) return;
    await recordRequestView(id);
  },
  async listing(id) {
    if (!id) return;
    await recordListingView(id);
  },
  async ad(id) {
    if (!id) return;
    await recordAdView(id);
  },
};
