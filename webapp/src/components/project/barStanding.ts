// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The offer form's word to the bar around it: what its one D12 read found (`BarStanding`), by the project it read.
 *
 * The project page is a server page and the form one of its inline children, so the bar cannot hand the form a
 * callback; the form tells this instead, from inside its read, and the bar listens (`useSyncExternalStore`). So there is
 * still ONE read of the contractor's quote on the page — the form's — and the bar draws only its own words beside it
 * (projectPage.ts's `barWords`): never the quote's standing, which is the form's to draw.
 */
import type { BarStanding } from "@/lib/models/projectPage";

const told = new Map<string, BarStanding>();
const ears = new Set<() => void>();

/** One key per project, the same on both sides: the form's two address props, as the page hands them to both. */
export const standingKey = (at: { customerPhone: string; serviceDate: string }): string => `${at.customerPhone}|${at.serviceDate}`;

/** The form says what its read found; only a change is told. */
export function tellStanding(key: string, standing: BarStanding): void {
  if (told.get(key) === standing) return;
  told.set(key, standing);
  for (const ear of [...ears]) ear();
}

/** What the form last said of this project: «none» until it has said anything. */
export const standingOf = (key: string): BarStanding => told.get(key) ?? "none";

export function hearStanding(ear: () => void): () => void {
  ears.add(ear);
  return () => {
    ears.delete(ear);
  };
}
