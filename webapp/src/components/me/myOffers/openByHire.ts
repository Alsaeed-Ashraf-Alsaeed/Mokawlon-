// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// J2 BY HIRE, from the browser: the conversation of a project the visitor is HIRED on, opened (or the one there is found)
// by the project, whose customer the server finds — the app's ChatApi.open with `ChatParty(hiredOnRequestId: …)`
// (mobile-app/lib/data/api/chat_store.dart), which «عروضي»'s «مراسلة العميل» and «عرضي على هذا المشروع»'s «فتح المحادثة»
// both ask. `POST /requests/:id/chat` (backend/api/src/chat-routes.ts): the body names no one and no request, only the
// project's line when there is one, trimmed and cut to J2's 200; one 404 for every way of not being hired on it, 403 on a
// pair a block has closed. The site's own J2 (`openChat`, src/lib/api/chat.ts, and `openBody`/`openedTo` in
// src/lib/models/chatOpen.ts) asks by an account or an advert only, so the by-hire door lives here until it moves beside
// them. Imports no React.
import { apiRequest, type ApiResult } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/messages";
import { cutText, MAX_PROJECT_SUMMARY } from "@/lib/models/chatOpen";
import { isApiId } from "@/lib/models/moderationApi";

/** J2's answer: the conversation, whether this call opened it, and whom it is with — null on one a block has closed. */
export interface OpenedByHire {
  id: string;
  created: boolean;
  otherId: string | null;
}

/** What the app's ChatCubit.openFailure says for a failure that is not the API's own refusal. */
export const OPEN_CHAT_FAILED = "تعذر فتح المحادثة، حاول مرة أخرى";

/** The app's `canOpen` for a hire: only a project the API names — a uuid (`isApiId`). Anything else draws no door. */
export const canOpenByHire = (requestId: string): boolean => isApiId(requestId);

/** J2 by hire's path: the project is the path's. */
export const byHirePath = (requestId: string): string => `/requests/${encodeURIComponent(requestId)}/chat`;

/** J2 by hire's body, as ChatApi.open sends it: the project's line trimmed and cut to J2's limit, and nothing when it is
 *  empty — never a name, an account or a request (the schema is `additionalProperties: false`). */
export function byHireBody(projectSummary: string): Record<string, string> {
  const summary = cutText(projectSummary.trim(), MAX_PROJECT_SUMMARY);
  return summary ? { projectSummary: summary } : {};
}

/** POST /requests/:id/chat (J2 by hire), signed or not at all: a conversation is only ever a signed-in visitor's. */
export function openChatByHire(
  requestId: string, projectSummary: string, fetcher?: typeof fetch,
): Promise<ApiResult<OpenedByHire>> {
  return apiRequest<OpenedByHire>("POST", byHirePath(requestId), byHireBody(projectSummary), fetcher, { signedOnly: true });
}

/**
 * What J2 by hire's answer does: the room to go to, or the sentence to say — ChatApi.open and ChatCubit.openFailure.
 *
 * - A refusal is the API's, in the app's words (`apiMessage`): 404 «العنصر غير موجود» for every way of not being hired on
 *   the project, 403 blocked, a sign-in that ended. By hire there is no advert, so no «هذا إعلانك» (`self` never comes).
 * - `otherId: null` is a conversation a block has closed, whatever `created` says: said as the block it is, and nobody is
 *   sent to a room that is not there. Null, and not absent.
 * - An answer naming no conversation, or nobody the API names, is no answer: the app's `network`.
 */
export function openedByHire(r: ApiResult<{ id?: unknown; otherId?: unknown }>): { go: string } | { say: string } {
  if (!r.ok) return { say: apiMessage(r.error) };
  const data = (r.data ?? {}) as { id?: unknown; otherId?: unknown };
  const id = typeof data.id === "string" ? data.id : "";
  if (id === "") return { say: apiMessage({ code: "network" }) };
  if ("otherId" in data && data.otherId === null) return { say: apiMessage({ code: "blocked" }) };
  if (typeof data.otherId !== "string" || !isApiId(data.otherId)) return { say: apiMessage({ code: "network" }) };
  return { go: `/me/chats/${encodeURIComponent(id)}` };
}
