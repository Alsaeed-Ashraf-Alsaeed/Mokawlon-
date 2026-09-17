// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { typesInGroup } from "@/lib/generated/listingSchema";
import type { ListingCondition } from "./listing";

/** Listings per marketplace board page, on either database. */
export const PAGE_SIZE = 24;

/**
 * The catalogue keys a `category` filter value means: one leaf key, or every leaf of a
 * group. Only the leaf is stored on a listing, so a group expands here. Firestore slices
 * this to ten (`lib/data/listings.ts`); Postgres takes the whole group as one bound array.
 * An unknown value is passed through as a key — it matches nothing, as on Firestore.
 */
export function categoryKeys(value: string | undefined): string[] {
  if (!value) return [];
  const inGroup = typesInGroup(value);
  if (inGroup.length) return inGroup.map((t) => t.key);
  return [value];
}

/**
 * A condition as the board's filter names it, as Postgres's `listing_condition` label.
 * The wire name `new` is `isNew` there (Dart cannot name an enum member `new`); asking
 * Postgres for `new` is not an empty board but an invalid enum input — a 500.
 */
export function conditionLabel(c: Exclude<ListingCondition, "">): string {
  return c === "new" ? "isNew" : c;
}
