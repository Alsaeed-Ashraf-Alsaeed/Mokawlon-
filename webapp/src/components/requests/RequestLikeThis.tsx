// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { MorphButton } from "@/components/ui/MorphButton";
import type { MorphState } from "@/components/ui/logic";
import { toast } from "@/components/ui/toastStore";
import { readSignedIn } from "@/components/auth/AccountMenu";
import { AppLink as Link } from "@/components/nav/AppLink";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { apiGet } from "@/lib/api/client";
import { EASE, FAST, seconds } from "@/lib/motion";
import {
  BOOK_EMPTY,
  REQUEST_FROM_BOOK,
  REQUEST_LIKE_THIS,
  SIGN_IN_TO_POST,
  bookAttachLine,
  bookImages,
  formFromBook,
  formFromIdea,
  ideaIdOf,
  startRequest,
} from "@/lib/models/requestStart";

/**
 * The app's doors from an idea into «انشر مشروعك» (idea_photo_page.dart's _requestLikeThis, ideabook_page.dart's
 * _requestFromBook): a guest's tap says «الرجاء تسجيل الدخول لنشر طلب» and opens nothing (here with the way to sign in
 * and land in the form, as the site's other guest doors do); a signed-in tap turns to a spinner while the account is
 * read — one `GET /me`, at the tap, so the pages around it stay one render for every visitor — and an account that is
 * not a customer's is told «نشر الطلبات متاح لحسابات العملاء فقط» and stays; a customer's opens the form, which reads
 * what it starts from by its id.
 */
function useStartRequest(form: string) {
  const router = useRouter();
  const [state, setState] = useState<MorphState>("idle");
  const [asked, setAsked] = useState(false);
  async function start() {
    if (state !== "idle") return;
    await startRequest({
      signedIn: readSignedIn(),
      api: builtSignIn === "api",
      readRole: async () => {
        const me = await apiGet<{ role?: unknown }>("/me");
        return me.ok ? { ok: true, role: me.data.role } : { ok: false };
      },
      askSignIn: () => setAsked(true),
      busy: (on) => setState(on ? "busy" : "idle"),
      say: (message, tone) => toast(message, { tone }),
      open: () => router.push(form),
    });
  }
  return { state, asked, start };
}

/** The guest's line under a door, with the way in: sign-in returns to the form it was asked for. */
function SignInLine({ shown, form }: { shown: boolean; form: string }) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {shown && (
        <motion.p
          role="status"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: seconds(FAST), ease: EASE.enter }}
          className="mt-2.5 text-center text-sm text-ink-muted"
        >
          {SIGN_IN_TO_POST}{" "}
          <Link href={`/login?next=${encodeURIComponent(form)}`} className="font-bold text-accent underline">
            تسجيل الدخول
          </Link>
        </motion.p>
      )}
    </AnimatePresence>
  );
}

/** «اطلب عرض سعر لعمل مثل هذا» on an idea's page, by the page's own address. */
export function RequestLikeThis({ ideaPath, className = "" }: { ideaPath: string; className?: string }) {
  const id = ideaIdOf(ideaPath);
  const form = id === null ? "/me/requests/new" : formFromIdea(id);
  const { state, asked, start } = useStartRequest(form);
  return (
    <div className={className}>
      <MorphButton state={state} onClick={start} busyLabel={REQUEST_LIKE_THIS} doneLabel={REQUEST_LIKE_THIS} className="w-full">
        <QuoteIcon />
        {REQUEST_LIKE_THIS}
      </MorphButton>
      <SignInLine shown={asked} form={form} />
    </div>
  );
}

/**
 * «اطلب عروض أسعار من هذا الدفتر» under a book (the app's _requestBar): drawn only for a book that holds a photograph,
 * with the line that says how many go with the request. A bar of glass that stays in reach at the foot of the window
 * while the book scrolls under it.
 */
export function RequestFromBook({ bookId, images }: { bookId: string; images: readonly string[] }) {
  const form = formFromBook(bookId);
  const { state, asked, start } = useStartRequest(form);
  if (images.length === 0) return null;
  const photos = bookImages(images.map((imageUrl) => ({ imageUrl }))).length;
  return (
    <div className="glass sticky bottom-4 z-20 mt-8 rounded-[var(--radius-hero)] border border-card-edge p-4 shadow-raised">
      <MorphButton
        state={state}
        onClick={() => (images.length === 0 ? toast(BOOK_EMPTY, { tone: "info" }) : start())}
        busyLabel={REQUEST_FROM_BOOK}
        doneLabel={REQUEST_FROM_BOOK}
        className="w-full"
      >
        <SendIcon />
        {REQUEST_FROM_BOOK}
      </MorphButton>
      <p className="mt-1.5 text-center text-xs text-ink-faint">{bookAttachLine(photos, images.length)}</p>
      <SignInLine shown={asked} form={form} />
    </div>
  );
}

function QuoteIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 3.5h7.5L19 8v12.5H7z" />
      <path d="M14 3.5V8h5M10 12.5h5M10 16h3.5" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="-scale-x-100">
      <path d="M4 12 20 4l-4 16-4-6.5z" />
      <path d="m12 13.5 8-9.5" />
    </svg>
  );
}
