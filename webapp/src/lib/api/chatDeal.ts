// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DEAL IN THE CHAT ROOM (S-A, S-G2), on the new backend, as the app's DealApi asks it (mobile-app/lib/data/api/deals_api.dart):
//   GET  /chats/:id/deal         this pair's open proposal or newest deal, and the caller's ads this person contacted that can be
//                                proposed (at most five) (deal-routes.ts)
//   POST /properties/:id/deal    {threadId}  the publisher proposes a property ad
//   POST /goods/:id/deal         {threadId}  the publisher proposes a goods listing: the same body and answers as a property's
//   POST /deals/:id/withdraw                 the publisher takes an open proposal back
// The answer (POST /deals/:id/answer) and the rating (POST /deals/:id/review) are N's doors (`./dealTasks`), shared with the banner.
// Every one signed, or not sent at all. A 200 that does not carry a deal is read as a failed call by the room (`RoomDeal`).
import { apiRequest, type ApiResult } from "./client";
import { answerDeal, reviewDeal } from "./dealTasks";
import type { ChatDealDoors, DealCandidate } from "@/lib/models/chatDeal";

/** Past the browser's HTTP cache: the strip is read again to be current. */
const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

export function readThreadDeal(chatId: string, fetcher: typeof fetch = fresh): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>("GET", `/chats/${encodeURIComponent(chatId)}/deal`, undefined, fetcher, { signedOnly: true });
}

/** Each kind has its own door, with the same body and the same answers. */
export function proposeDeal(pick: DealCandidate, chatId: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  const door = pick.thing === "good" ? "goods" : "properties";
  return apiRequest<unknown>(
    "POST", `/${door}/${encodeURIComponent(pick.advertId)}/deal`, { threadId: chatId }, fetcher, { signedOnly: true },
  );
}

export function withdrawDeal(dealId: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>("POST", `/deals/${encodeURIComponent(dealId)}/withdraw`, {}, fetcher, { signedOnly: true });
}

/** The room's doors for `chatId` (`RoomDeal`). */
export const chatDealDoors = (chatId: string): ChatDealDoors => ({
  read: () => readThreadDeal(chatId),
  propose: (pick) => proposeDeal(pick, chatId),
  answer: (dealId, accept) => answerDeal(dealId, accept),
  withdraw: (dealId) => withdrawDeal(dealId),
  review: (dealId, rate, body) => reviewDeal(dealId, rate, body),
});
