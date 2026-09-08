// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * One previous work in a contractor's portfolio, ported from
 * `mobile-app/lib/data/models/project.dart`.
 *
 * Not a document — an entry in the `projects` array on the user document
 * itself, which is why the profile gets the whole portfolio in the read it was
 * already paying for.
 */
import { asString } from "./parse";

export interface PortfolioProject {
  name: string;
  date: string;
  comment: string;
  imageUrl: string;
}

export function projectFromJson(e: unknown): PortfolioProject | null {
  if (typeof e !== "object" || e === null) return null;
  const r = e as Record<string, unknown>;
  const p = {
    name: asString(r.name),
    date: asString(r.date),
    comment: asString(r.comment),
    imageUrl: asString(r.imageUrl),
  };
  // A row with neither a photo nor a word of text renders as an empty tile;
  // the app filters the same way.
  return p.name || p.comment || p.imageUrl ? p : null;
}

export function portfolioOf(raw: unknown[]): PortfolioProject[] {
  return raw.map(projectFromJson).filter((p): p is PortfolioProject => p !== null);
}
