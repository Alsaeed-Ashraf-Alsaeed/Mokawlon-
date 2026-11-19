// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The home's Nafath introduction (nafath_notice.dart's NafathPromptSheet and NafathPromptWhenShown; ff096127, db4a9f2f): while
 * a signed-in account is not verified and the server offers Nafath in the app, the Nafath sheet opens over the home on its
 * introduction — the gate's title and words, «توثيق الآن» on to the national id, «لاحقًا» to close — or on the number of an
 * attempt still live. The app asks on every cold start and again after half an hour or more in the background (the owner,
 * 18 Nov 2026: «a nafath bottom sheet that appears every time the user opens the app»); the site asks once per browser
 * session (the tab's sessionStorage, and this page's memory where storage is refused) and again when the tab is shown after
 * half an hour or more hidden. Never over another sheet or dialog, as the app's waits while a page or a sheet is over the
 * shell; neither answer removes «حسابي»'s card or the header's dot.
 *
 * A Firebase build draws nothing: its pages keep their own prompt. Read cost: at most three GETs per ask (askNafathPrompt:
 * /me, /nafath/mfa/current, /config/nafath), one ask per browser session plus one per return after half an hour hidden; a
 * guest none.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { markNafathCookie } from "@/lib/nafath";
import { askNafathPrompt, nafathAsksAgain, type NafathPromptAnswer } from "@/lib/nafathMfa";
import { NafathSheet } from "./NafathSheet";

/** The tab's note that this browser session has been asked (the app's «this cold start»). */
export const NAFATH_ASKED_KEY = "nafathIntroAsked";

/** This page's own note, for a browser that refuses the tab's storage (a private window, site data blocked). */
let askedHere = false;
/** Verified, as an ask found it or the sheet made it: asked no more while this page lives. */
let verifiedHere = false;

/** The tab's storage, or none where reading it throws. */
function tabStore(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Whether this browser session has been asked already. */
export function askedThisSession(store: Pick<Storage, "getItem"> | null = tabStore()): boolean {
  if (askedHere) return true;
  try {
    return store?.getItem(NAFATH_ASKED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Notes that this browser session has been asked. */
export function noteAsked(store: Pick<Storage, "setItem"> | null = tabStore()): void {
  askedHere = true;
  try {
    store?.setItem(NAFATH_ASKED_KEY, "1");
  } catch {
    // This page's own note stands in.
  }
}

/** For tests: forgets this page's notes. */
export function forgetAskedHere(): void {
  askedHere = false;
  verifiedHere = false;
}

/** What of the page's document the re-ask listens to. */
export interface WatchedTab {
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
  readonly visibilityState?: DocumentVisibilityState;
}

/**
 * Calls `ask` when the tab is shown again after half an hour or more hidden (home_page.dart's didChangeAppLifecycleState:
 * `_backgroundSince` from the first hide, nafathAsksAgain on the return, then cleared). Pure of React; returns the stop.
 */
export function watchAskAgain(ask: () => void, doc: WatchedTab, now: () => number = () => Date.now()): () => void {
  let hiddenSince: number | null = doc.visibilityState === "hidden" ? now() : null;
  const onChange = () => {
    if (doc.visibilityState === "hidden") {
      hiddenSince ??= now();
      return;
    }
    if (doc.visibilityState !== "visible") return;
    const again = nafathAsksAgain(hiddenSince, now());
    hiddenSince = null;
    if (again) ask();
  };
  doc.addEventListener("visibilitychange", onChange);
  return () => doc.removeEventListener("visibilitychange", onChange);
}

/** A sheet or a dialog is up (every modal here is `aria-modal`): the introduction waits rather than open over it. */
export const overAnotherModal = (doc: Pick<Document, "querySelector"> = document): boolean =>
  doc.querySelector('[aria-modal="true"]') !== null;

/**
 * Where an answer leads: verified is noted and asks no more; nothing owed is noted for the session; an introduction owed
 * opens unless another modal is up, in which case nothing is noted and it is asked again next time.
 */
export function afterAnswer(answer: NafathPromptAnswer, modalUp: boolean): "verified" | "noted" | "open" | "wait" {
  if (answer.kind === "verified") return "verified";
  if (answer.kind === "nothing") return "noted";
  return modalUp ? "wait" : "open";
}

/** The introduction over the home. No props: mounted once on the home page. */
export function NafathPrompt() {
  return builtSignIn === "api" ? <AskWhenShown /> : null;
}

function AskWhenShown() {
  const router = useRouter();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  const [owed, setOwed] = useState<Extract<NafathPromptAnswer, { kind: "owed" }> | null>(null);
  const [open, setOpen] = useState(false);
  const openNow = useRef(false);

  useEffect(() => {
    openNow.current = open;
  }, [open]);

  useEffect(() => {
    if (!marked) return;
    let alive = true;
    let asking = false;
    const ask = async () => {
      if (asking || openNow.current || verifiedHere) return;
      asking = true;
      try {
        const answer = await askNafathPrompt();
        // Left before it answered: the introduction never had its chance, so the session is not noted.
        if (!alive) return;
        const next = afterAnswer(answer, overAnotherModal());
        if (next === "wait") return;
        noteAsked();
        if (next === "verified") {
          verifiedHere = true;
          markNafathCookie(true);
        } else if (next === "open" && answer.kind === "owed") {
          setOwed(answer);
          setOpen(true);
        }
      } finally {
        asking = false;
      }
    };
    if (!askedThisSession()) void ask();
    const stop = watchAskAgain(() => void ask(), document);
    return () => {
      alive = false;
      stop();
    };
  }, [marked]);

  if (!owed) return null;
  return (
    <NafathSheet
      open={open}
      intro
      gate={owed.gate}
      resume={owed.resume}
      onClose={() => setOpen(false)}
      onVerified={() => {
        verifiedHere = true;
        router.refresh();
      }}
    />
  );
}
