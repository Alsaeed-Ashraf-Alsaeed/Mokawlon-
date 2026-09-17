// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { typeSpec, PROPERTY_TYPES } from "@/lib/generated/propertySchema";

/** Listings per board page, on either database. */
export const PAGE_SIZE = 12;

/** The type keys one `type` filter value asks the query for. */
export function typeKeys(type: string | undefined): string[] {
  if (!type) return [];
  if (typeSpec(type)) return [type];
  const group = PROPERTY_TYPES.filter((t) => t.group === type);
  return group.map((t) => t.key);
}
