// منصة مقاولون — opening a conversation on the new backend (W-14c): what J2 is asked with, and what its answer does,
// as the app's API build opens one (ChatApi.open, ChatCubit.openFailure; mobile-app/lib/data/api/chat_store.dart).
//
// Imports no React: the «مراسلة» button (`StartChatApi`) and the offers list both read it.
import { apiMessage } from "@/lib/api/messages";
import type { ApiResult } from "@/lib/api/client";
import { isApiId } from "@/lib/models/moderationApi";

/** Whom a conversation is opened with (J2's `oneOf`): an account — with the project it is about, where there is one —
 *  or an advert, whose publisher the server finds (the owner's rule, 27 Oct 2026): a property, a listing, or a sponsored ad
 *  (the app's sponsored_ad_page.dart, by `sponsoredAdId`; contact is through the app only, the owner, 10 Nov 2026). */
export type ChatWith =
  | { otherUserId: string; requestId?: string }
  | { propertyId: string }
  | { listingId: string }
  | { sponsoredAdId: string };

/** J2's `projectSummary` limit (`backend/api/src/chat-routes.ts`; ChatApi.maxProjectSummary). */
export const MAX_PROJECT_SUMMARY = 200;

/** J2's 409 `self` on an advert: the visitor's own, which the page cannot tell (it names no publisher, D1) — the
 *  app's `own_advert` (api_messages.dart). By account, `self` keeps apiMessage's own sentence. */
export const OWN_ADVERT = "هذا إعلانك، ولا يمكنك مراسلة نفسك";

/**
 * `text` cut to at most `max` UTF-16 units without splitting a letter — the app's cutText (lib/data/text_cut.dart),
 * which counts Dart's units, the same ones. A character the cut would split is left out whole.
 */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  let kept = "";
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)) {
    if (kept.length + segment.length > max) break;
    kept += segment;
  }
  return kept;
}

/** A project's line in a conversation about it: its details on one line, at most 80 units and «...» after — the app's
 *  projectLabelOf (applications_section.dart). */
export function projectLabelOf(serviceDetails: string): string {
  const raw = serviceDetails.trim().replace(/\s+/g, " ");
  return raw.length <= 80 ? raw : `${cutText(raw, 80)}...`;
}

/** Whom an offer's conversation is with, on a build for the new backend: its contractor's account, about its project
 *  (J2 with `requestId`, as applications_section.dart's _chatParty and _message); none on Firebase, or for an offer
 *  that names no account. */
export function offerChatWith(contractorId: string | undefined, requestId: string, built: string): ChatWith | null {
  return built === "api" && contractorId ? { otherUserId: contractorId, requestId } : null;
}

const byAccount = (to: ChatWith): to is { otherUserId: string; requestId?: string } => "otherUserId" in to;

/** J2's body, as ChatApi.open sends it: whom; the summary trimmed and cut to J2's limit, and none when it is empty;
 *  the project only beside an account, and only an id of the API's (J2 refuses one beside an advert). */
export function openBody(to: ChatWith, projectSummary: string): Record<string, string> {
  const body: Record<string, string> = byAccount(to)
    ? { otherUserId: to.otherUserId, ...(to.requestId && isApiId(to.requestId) ? { requestId: to.requestId } : {}) }
    : "propertyId" in to ? { propertyId: to.propertyId }
    : "listingId" in to ? { listingId: to.listingId } : { sponsoredAdId: to.sponsoredAdId };
  const summary = cutText(projectSummary.trim(), MAX_PROJECT_SUMMARY);
  if (summary) body.projectSummary = summary;
  return body;
}

/**
 * What J2's answer does: the room to go to, or the sentence to say, as ChatApi.open and ChatCubit.openFailure decide.
 *
 * - A refusal is the API's, in the app's words (`apiMessage`: 403 blocked, 409 self, 404 not found, 429…), but for
 *   `self` on an advert, which is said as the visitor's own advert (`OWN_ADVERT`).
 * - `otherId: null` is a conversation a block has closed, whatever `created` says (J3 answers 404 on it): said as the
 *   block it is, and nobody is sent to a room that is not there. Null, and not absent.
 * - An answer naming no conversation, or nobody the API names — no `otherId`, or one that is not an id — is no answer:
 *   the app's `network`.
 */
export function openedTo(r: ApiResult<{ id?: unknown; otherId?: unknown }>, to: ChatWith): { go: string } | { say: string } {
  if (!r.ok) {
    if (!byAccount(to) && r.error.code === "conflict" && r.error.reason === "self") return { say: OWN_ADVERT };
    return { say: apiMessage(r.error) };
  }
  const data = (r.data ?? {}) as { id?: unknown; otherId?: unknown };
  const id = typeof data.id === "string" ? data.id : "";
  if (id === "") return { say: apiMessage({ code: "network" }) };
  if ("otherId" in data && data.otherId === null) return { say: apiMessage({ code: "blocked" }) };
  if (typeof data.otherId !== "string" || !isApiId(data.otherId)) return { say: apiMessage({ code: "network" }) };
  return { go: `/me/chats/${encodeURIComponent(id)}` };
}
