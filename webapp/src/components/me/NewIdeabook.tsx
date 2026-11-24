// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «دفتر جديد», on the shelf page (round 18, batch I): the app's «+» in the bar of «دفاتر أفكاري» (ideabooks_page.dart `_create`).
 *
 *  - A FULL SHELF is refused before anything is asked: «وصلت إلى الحد الأقصى 20 دفاتر», as the app's alert toast, and no prompt
 *    (`Ideabooks.instance.isFull`). The count is the shelf the page was drawn from.
 *  - The PROMPT is the app's (`showIdeabookTitleDialog`): titled «دفتر جديد», the name «أفكاري» already in the field, the hint «مثلا:
 *    تشطيب الدور الأرضي», at most 60 units, «حفظ» (and the return key) or «إلغاء»; dismissing it makes nothing. An empty name is not
 *    refused: it is «أفكاري» (`Ideabook.cleanTitle`, `cleanBookTitle`).
 *  - THE BOOK is made empty, through the build's engine (N3 with no photos on the new backend) at an id minted ONCE when the prompt opens (the
 *    app mints one in `createBook`): a «حفظ» again after an answer was lost re-sends the same id, which replaces the same book and never makes a
 *    second one (the round 18 review's R2-L2). It lands at the top of the shelf, the most
 *    recently touched first: the page is read again (`router.refresh()`), so it appears with no reload. The app says nothing when it is
 *    made. A twenty-first the server refuses (the page's count was stale) says the same toast; a book that was not made says its line
 *    inside the prompt, which stays open (the app's books are on the phone first, so it has no such failure; a failed write must never
 *    be silent here).
 *
 * A guest has no shelf (`/me` sends them to sign in), so there is nothing to refuse them here.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/Dialog";
import { sayAlert } from "@/components/properties/sayToast";
import { MAX_BOOKS, SHELF_FULL_SAID } from "@/components/ideabookSave/saveSheetEngine";
import { cutText } from "@/lib/models/chatOpen";
import { DEFAULT_BOOK_TITLE, MAX_BOOK_TITLE, NEW_BOOK_WORDS, cleanBookTitle } from "@/lib/models/ideabookNew";
import { loadIdeabookEngine } from "./ideabooks/ideabookChoice";
import { NOT_CREATED } from "./ideabooks/ideabookEngine";

const FORM = "new-ideabook-form";

/** The prompt's two answers are ONE size: a fixed 3rem and no padding of their own. The outline's border (1.5px a side) made it 48 px beside the
 *  primary's 46, a step between the two (the round 18 review's R2-L6); a height that is stated is the same whatever the look draws around it. */
const ANSWER = "btn h-12 flex-1 rounded-full px-6 py-0 text-sm";

export function NewIdeabook({ owner, count, say = sayAlert, mint = () => crypto.randomUUID() }: {
  /** The Firestore path's phone in a Firebase build; the new backend's engine ignores it. */
  owner: string;
  /** How many books the page was drawn with. */
  count: number;
  say?: (message: string) => unknown;
  /** The new book's id, minted once for each opening of the prompt. */
  mint?: () => string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(DEFAULT_BOOK_TITLE);
  const [bookId, setBookId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** The «+»: a full shelf says why and asks nothing; otherwise the prompt, with the default name in it. */
  function start() {
    if (count >= MAX_BOOKS) {
      say(SHELF_FULL_SAID);
      return;
    }
    setName(DEFAULT_BOOK_TITLE);
    setError(null);
    setBookId(mint());
    setOpen(true);
  }

  /** «إلغاء», the scrim and Escape: nothing is made. Not while the book is being made. */
  function dismiss() {
    if (busy) return;
    setOpen(false);
  }

  async function submit(e?: { preventDefault?: () => void }) {
    e?.preventDefault?.();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadIdeabookEngine()).create(owner, cleanBookTitle(name), bookId);
      if (done.ok) {
        setOpen(false);
        router.refresh();
      } else if (done.message === SHELF_FULL_SAID) {
        setOpen(false);
        say(SHELF_FULL_SAID);
        router.refresh();
      } else {
        setError(done.message);
      }
    } catch {
      setError(NOT_CREATED);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        title={NEW_BOOK_WORDS.title}
        className="btn btn-primary min-h-11 gap-2 rounded-full px-5 text-sm font-extrabold"
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
        {NEW_BOOK_WORDS.title}
      </button>
      <Dialog
        open={open}
        onClose={dismiss}
        title={NEW_BOOK_WORDS.title}
        actions={
          <>
            <button type="submit" form={FORM} disabled={busy} className={`${ANSWER} btn-primary font-extrabold disabled:opacity-60`}>
              {NEW_BOOK_WORDS.save}
            </button>
            <button type="button" onClick={dismiss} disabled={busy} className={`${ANSWER} btn-outline font-bold`}>
              {NEW_BOOK_WORDS.cancel}
            </button>
          </>
        }
      >
        <form id={FORM} onSubmit={submit}>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(cutText(e.target.value, MAX_BOOK_TITLE))}
            placeholder={NEW_BOOK_WORDS.hint}
            aria-label={NEW_BOOK_WORDS.title}
            disabled={busy}
            className="w-full rounded-xl border border-line bg-card px-4 py-2.5 text-sm outline-none focus:border-accent"
          />
          {error && (
            <p role="alert" className="mt-3 text-sm font-medium text-red-700">
              {error}
            </p>
          )}
        </form>
      </Dialog>
    </>
  );
}
