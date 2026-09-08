// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The four shortlists, and how each one keys its documents.
 *
 * Plain module, no `"use client"`, on purpose. `ownedItemId` used to live in
 * `components/SaveToggle.tsx` — a client module — and the two server pages that
 * build ids called it directly. A function exported from a client module cannot
 * be *called* from a server component, only rendered as one, so `/marketplace/
 * [slug]` and `/requests/[slug]` threw:
 *
 *     Attempted to call ownedItemId() from the server but ownedItemId is on
 *     the client.
 *
 * The initial HTML render survived it and the client-side navigation did not,
 * which is why the pages looked fine until somebody tapped through from a
 * board. Anything both sides need lives here instead.
 */

export type SavedKind =
  | "saved"
  | "savedProperties"
  | "savedGoods"
  | "savedRequests";

/**
 * The id `savedGoods` and `savedRequests` key by.
 *
 * A listing or a project is unique only within its own seller's or customer's
 * subcollection, so the owner's phone is half of the id — unlike a contractor
 * (a phone is unique on its own) or a property (a top-level collection, so the
 * bare document id will do).
 *
 * Built here so the toggle that writes the shortlist, the pages that address a
 * row in it, and `/me/saved` which reads it back, cannot disagree. This is
 * `SavedGoods.idFor` / `SavedRequests.idFor` in the app, and the separator has
 * to stay `|`: the two front ends share these documents.
 */
export const ownedItemId = (ownerPhone: string, date: string): string =>
  `${ownerPhone}|${date}`;
