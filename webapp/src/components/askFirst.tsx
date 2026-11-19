// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * The app's showConfirmDialog (home_dialogs.dart) in V's Dialog: a title, the message, then the confirming answer and
 * «إلغاء», in the words the caller gives, never the browser's own box. «إلغاء», the scrim and Escape only close it; the
 * confirming answer closes it and then acts. For client components (V's Dialog is one).
 *
 * A function returning the Dialog element, not a component of its own, so the question stands in its caller's tree as V's
 * Dialog itself: what a test of the caller finds and answers.
 *
 * `tone` is the look, not the words: "danger" for a deletion (V's danger mark, a red answer, as the app's red one); a
 * question that removes nothing (a renewal) answers in the brand's colour.
 */
import { Dialog } from "@/components/ui/Dialog";

/** What a question says: showConfirmDialog's title, message, confirmText and cancelText. */
export interface AskWords {
  title: string;
  body: string;
  confirm: string;
  cancel: string;
}

export function askFirst({ open, words, tone = "danger", onConfirm, onClose }: {
  open: boolean;
  words: AskWords;
  tone?: "default" | "danger";
  onConfirm: () => void;
  onClose: () => void;
}) {
  const answer = tone === "danger"
    ? "bg-danger text-white hover:brightness-110"
    : "bg-accent text-white shadow-raised hover:brightness-110";
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={words.title}
      description={words.body}
      tone={tone}
      actions={
        <>
          <button
            type="button"
            onClick={() => {
              onClose();
              onConfirm();
            }}
            className={`btn min-h-11 flex-1 rounded-full px-6 text-sm font-extrabold transition-[filter,transform,scale] duration-fast active:scale-[0.97] ${answer}`}
          >
            {words.confirm}
          </button>
          <button type="button" onClick={onClose} className="btn btn-outline min-h-11 flex-1 rounded-full px-6 text-sm font-bold">
            {words.cancel}
          </button>
        </>
      }
    />
  );
}
