// منصة مقاولون — one conversation on the new backend, from the browser (W-14b): its older messages (J4), a message
// sent (J5), the read mark (J6), the conversation read once (J3) and its stream (J7, `./sse`), and opening one (J2,
// W-14c), all signed or not at all — a conversation is only ever a signed-in visitor's, and a guest's request could
// only be refused again (`Asked.signedOnly`). `backend/api/src/chat-routes.ts` and `stream-routes.ts` answer them.
//
// The reads are asked past the browser's HTTP cache: the API names no cache policy for J3 or J4, and a conversation
// read from a copy is one that misses what was written since.
import { apiRequest, type ApiResult } from "./client";
import { openEvents, type Opened } from "./sse";
import { openBody, type ChatWith } from "@/lib/models/chatOpen";

/** A message as J3, J4 and J7 answer it (core's `Message`). */
export interface WireMessage {
  id: string;
  senderId: string;
  mine: boolean;
  text: string;
  imageUrl: string | null;
  sentAt: string;
}

const path = (id: string) => `/chats/${encodeURIComponent(id)}`;

const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

/** GET /chats/:id (J3): the thread and its newest 25 messages, oldest first; 404 for a conversation that is not the
 *  visitor's or that a block has closed. The thread is read by `roomClosure` (whether it closed, whether its other party
 *  is gone), so it is left unshaped here. */
export function readChat(id: string, fetcher: typeof fetch = fresh): Promise<ApiResult<{ thread: unknown; messages: WireMessage[] }>> {
  return apiRequest("GET", path(id), undefined, fetcher, { signedOnly: true });
}

/** GET /chats/:id/messages?before= (J4): the messages before `before` (a message id), oldest of the page first, and
 *  the next page's cursor — null at the conversation's start. */
export function olderChatMessages(
  id: string, before: string, fetcher: typeof fetch = fresh,
): Promise<ApiResult<{ items: WireMessage[]; nextCursor: string | null }>> {
  return apiRequest("GET", `${path(id)}/messages?before=${encodeURIComponent(before)}`, undefined, fetcher, { signedOnly: true });
}

/** POST /chats (J2): the conversation with `to` — opened, or the one there is — and whom it is with, `otherId`, null
 *  on a conversation a block has closed. 403 `blocked`, 409 `self`, 404 (the account, the advert or the project
 *  gone), 429 by advert. */
export function openChat(
  to: ChatWith, projectSummary = "", fetcher?: typeof fetch,
): Promise<ApiResult<{ id: string; created: boolean; otherId: string | null }>> {
  return apiRequest("POST", "/chats", openBody(to, projectSummary), fetcher, { signedOnly: true });
}

/** POST /chats/:id/messages (J5): words, 1–4000 characters; 403 `blocked`, 404 for a conversation that is not the
 *  visitor's or that a block has closed. */
export function sendChatMessage(
  id: string, text: string, fetcher?: typeof fetch,
): Promise<ApiResult<{ id: string; sentAt: string }>> {
  return apiRequest("POST", `${path(id)}/messages`, { text }, fetcher, { signedOnly: true });
}

/** POST /chats/:id/messages (J5) with a photograph: its upload id (`uploadChatPhoto`) and the words beside it, if
 *  any. 409 `unknown_photo` (not the visitor's finished chat picture), 409 `already_used` (sent already: the first send
 *  landed), and J5's own refusals. */
export function sendChatPhoto(
  id: string, uploadId: string, text: string, fetcher?: typeof fetch,
): Promise<ApiResult<{ id: string; sentAt: string }>> {
  return apiRequest("POST", `${path(id)}/messages`, text ? { text, uploadId } : { uploadId }, fetcher, { signedOnly: true });
}

/** The API's address for a message's photograph (core's chatPhotoPath): a party's GET is answered with a short-lived
 *  signed address on the store. */
export const chatPhotoPath = (chatId: string, messageId: string): string =>
  `/api/v1/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/photo`;

/** POST /chats/:id/read (J6): the visitor's unread count on it goes to zero. 204, or 404. */
export function markChatRead(id: string, fetcher?: typeof fetch): Promise<ApiResult<null>> {
  return apiRequest("POST", `${path(id)}/read`, {}, fetcher, { signedOnly: true });
}

/** J7's keepalive is a byte every 25 s (`backend/api/src/stream-routes.ts`, PING_MS): a stream silent for twice that,
 *  and ten seconds more, is a connection gone. */
export const CHAT_STREAM_IDLE_MS = 60_000;

/** GET /chats/:id/stream (J7) through the stream door (`openEvents`): from after `lastEventId`, or a snapshot when
 *  it is ''; let go, and its events thrown, after `CHAT_STREAM_IDLE_MS` of silence. */
export function openChatStream(id: string, lastEventId: string, signal: AbortSignal, fetcher?: typeof fetch): Promise<Opened> {
  return openEvents(`${path(id)}/stream`, { lastEventId: lastEventId || undefined, signal, idleMs: CHAT_STREAM_IDLE_MS }, fetcher);
}
