// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * G3: «إخفاء المحتوى» on a live page, for a listed moderator only (B1's `isListedModerator`, asked once by the
 * visitor's browser and shared with every other "is this mine" on the page). The decision is the review's rejection
 * (`lib/models/moderatorTakedown.ts`): the route needs the step-up, and without it says so and links the admin page.
 *
 * On the four pages it is held back with the heart until the owner-only read has said the item is not the visitor's
 * (`HiddenFromOwner waits`), and it is mounted only then, so asking B1 from the button would come AFTER that read: two round
 * trips in series for a moderator. `ModeratorRead` stands above the wrapper and asks B1 when the page does, beside the owner-only
 * read, and the button takes its answer from there (the Opus review of hG, L3). Where nothing stands above it (the moderators'
 * own history rows) the button asks for itself.
 *
 * WHAT HAPPENS AFTER A TAKEDOWN depends on the page the button is on, as the app's does:
 *  - on a LIVE advert's own page (no `after`), the page now answers 404 for everyone, the moderator too, so it is not read again (it
 *    would take the sentence with it): the sentence stands under the button until the moderator leaves;
 *  - on a moderator's history list (`after="refresh"`) the row's status moved, so the page is read again from where it stood, as the
 *    app's history footer does (queue_history.dart `_hide`: `showDoneToast`, then `_load(_cursor)`): the row's badge and «عرض» change, and
 *    a toast says it, since the row's button leaves with its footer;
 *  - on the advert's VIEW from that list (`after={{ leave: <the list's address> }}`) the page is left for the list, as the app leaves the
 *    advert's page on success (moderator_takedown.dart: `showDoneToast`, then `maybePop`).
 * Both are the owner's rule, «every action updates the page that shows it» (12 Nov 2026).
 */
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/api/client";
import { askIfMine } from "@/lib/api/ownAdvert";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { toast } from "@/components/ui/toastStore";
import {
  TAKEDOWN_COPY, TAKEDOWN_NOTE_MAX, drawsTakedown, takedownAnswer, takedownBody, takedownNote, takedownPath,
  type TakedownKind,
} from "@/lib/models/moderatorTakedown";

/** What `ModeratorRead` has learned of the visitor: `undefined` where nothing asks for the button (it asks for itself), `null`
 *  while B1's read is out, then whether the visitor is a listed moderator. */
const ModeratorAnswer = createContext<boolean | null | undefined>(undefined);

/** Asks B1 once, when the page does, for the takedown below it (a signed-in visitor's browser only: a guest is asked nothing).
 *  Draws nothing of its own. The answer lives as long as this component does, so a sign-out takes it away. */
export function ModeratorRead({ children }: { children: React.ReactNode }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  const [answer, setAnswer] = useState<boolean | null>(null);
  useEffect(() => {
    if (!marked) return;
    let live = true;
    void askIfMine({ accountId: "me" }).then((r) => { if (live) setAnswer(drawsTakedown(r)); });
    // A sign-out takes the answer with it, so the next sign-in on this page is asked afresh and shows nothing of the last one.
    return () => { live = false; setAnswer(null); };
  }, [marked]);
  return <ModeratorAnswer.Provider value={marked ? answer : undefined}>{children}</ModeratorAnswer.Provider>;
}

/** What the page does once the takedown is done: read itself again (a list), or leave for an address (an advert's view). Plain data, since the
 *  button's callers are server components. */
export type TakedownAfter = "refresh" | { leave: string };

export function ModeratorTakedown({ kind, id, after }: { kind: TakedownKind; id: string; after?: TakedownAfter }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  return marked ? <Asked kind={kind} id={id} after={after} /> : null;
}

function Asked({ kind, id, after }: { kind: TakedownKind; id: string; after?: TakedownAfter }) {
  const router = useRouter();
  const ahead = useContext(ModeratorAnswer);
  const [asked, setAsked] = useState(false);
  const moderator = ahead === undefined ? asked : ahead === true;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<"done" | "stepUp" | "failed" | null>(null);
  const alone = ahead === undefined;
  useEffect(() => {
    if (!alone) return;
    let live = true;
    void askIfMine({ accountId: "me" }).then((r) => { if (live) setAsked(drawsTakedown(r)); });
    return () => { live = false; };
  }, [alone]);
  if (!moderator) return null;
  const note = takedownNote(reason);

  async function hide() {
    if (note === null) return;
    setBusy(true);
    const answer = takedownAnswer(await apiPost(takedownPath(kind, id), takedownBody(note)));
    setBusy(false);
    setSaid(answer);
    if (answer !== "done") return;
    setOpen(false);
    // The moderators' own pages (`after`): said as the app says it, a toast (`showDoneToast`), since the row's button and this sentence leave
    // with the row's footer; then the list is read again from where it stood, or the view is left for it. A live advert's own page (no
    // `after`) does neither: it answers 404 now, and a read would take this sentence with it.
    if (after === undefined) return;
    toast(TAKEDOWN_COPY.done, { tone: "success" });
    if (after === "refresh") router.refresh();
    else router.replace(after.leave);
  }

  return (
    <div className="w-full">
      {!open && said !== "done" && (
        <button type="button" onClick={() => { setOpen(true); setSaid(null); }}
          className="text-sm text-red-700 underline underline-offset-4 hover:text-red-800">
          {TAKEDOWN_COPY.button}
        </button>
      )}
      {open && (
        <div className="mt-2 flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50/60 p-3">
          <label htmlFor={`takedown-${id}`} className="text-sm font-medium text-ink-muted">{TAKEDOWN_COPY.reason}</label>
          <textarea id={`takedown-${id}`} rows={3} maxLength={TAKEDOWN_NOTE_MAX} value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border border-line bg-card px-3 py-2 text-[15px] outline-none focus:border-accent" />
          <div className="flex gap-2">
            <button type="button" onClick={hide} disabled={busy || note === null}
              className="btn bg-red-600 px-5 text-white hover:bg-red-700 disabled:opacity-50">
              {busy ? "…" : TAKEDOWN_COPY.confirm}
            </button>
            <button type="button" onClick={() => { setOpen(false); setReason(""); setSaid(null); }} disabled={busy}
              className="btn btn-quiet px-5">
              {TAKEDOWN_COPY.cancel}
            </button>
          </div>
        </div>
      )}
      {said === "done" && <p role="status" className="mt-2 text-sm text-ink-muted">{TAKEDOWN_COPY.done}</p>}
      {said === "stepUp" && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {TAKEDOWN_COPY.stepUp} — <a href="/admin" className="underline underline-offset-4">الإدارة</a>
        </p>
      )}
      {said === "failed" && <p role="alert" className="mt-2 text-sm text-red-700">{TAKEDOWN_COPY.failed}</p>}
    </div>
  );
}
