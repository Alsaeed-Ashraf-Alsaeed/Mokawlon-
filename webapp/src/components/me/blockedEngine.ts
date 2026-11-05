// منصة مقاولون — what the block list asks of the sign-in its build runs (W-2e): to unblock one account. Firebase's
// engine deletes the account's mirror document; the new backend's asks the API (M3). Chosen by blockedChoice.ts.

/** A row of the block list: the account's id as the build's sign-in names it, and what the row shows. */
export interface BlockedRow {
  id: string;
  /** Firebase's: the blocked number, shown left to right; the new backend's: `blockedLabel`. */
  label: string;
  ltr: boolean;
}

export type UnblockResult = { ok: true } | { ok: false; message: string };

export interface BlockedEngine {
  /** Unblock `id` for the signed-in `owner` (Firebase's document path needs the number; the new backend does not). */
  unblock(owner: string, id: string): Promise<UnblockResult>;
}

/**
 * What a row of the new backend's list shows: the account's name where the visitor may read it (accounts_read: the
 * directory, or a tie); else, for a block made from an advert's or a request's page (M2b), the title of what it was
 * made from, which the visitor saw there (0354; the owner, 5 Nov 2026: no name is revealed); else «حساب».
 */
export function blockedLabel(name: string, via: { kind: string; title: string } | null): string {
  if (name !== "") return name;
  if (via && via.title !== "") return `${via.kind === "request" ? "صاحب طلب" : "معلن"}: ${via.title}`;
  return "حساب";
}

/** What the list says when an unblock fails for a reason the engine does not name. */
export const UNBLOCK_FAILED = "تعذر إلغاء الحظر، برجاء المحاولة مرة أخرى";
