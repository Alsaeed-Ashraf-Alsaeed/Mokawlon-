// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * THE CONTRACT LINE (the owner, 13 Nov 2026, first-hand: «add to the top of the chats that this is your contract with the
 * user», «that chatting with the user is the contract», then «not in the chat . if should be in the main chats cards in the
 * top it has to be this is the contract»): what the card at the top of «المحادثات» says, above every conversation, word for
 * word the app's (mobile-app/lib/ui/widgets/chat/chats_contract.dart, `chatsContractText`). Not inside a room.
 */
export const CHATS_CONTRACT_TEXT = "محادثتك مع المستخدم هي العقد بينكما";

/** One card under the page's title, above the tabs, whatever the tab holds: its conversations or none. Read cost: none. */
export function ChatsContract() {
  return (
    <div className="mb-5 flex items-center gap-3 rounded-2xl border border-accent/25 bg-tint/35 px-4 py-3">
      {/* A signed paper: the conversation is the agreement. */}
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
        strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent">
        <path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21H17.5a1.5 1.5 0 0 0 1.5-1.5V8z" />
        <path d="M14 3v5h5M8.5 13h7M8.5 16.5h3.5" />
      </svg>
      <p className="text-[14px] font-semibold leading-relaxed text-ink">{CHATS_CONTRACT_TEXT}</p>
    </div>
  );
}
