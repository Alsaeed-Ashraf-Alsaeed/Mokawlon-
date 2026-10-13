// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The Saudi Business Center's verification seal — «متجر موثّق» — which the owner was issued for
 * https://mokawlon.com/ (certificate 0000334048) and which must be shown (owner, 13 October 2026).
 *
 * THE CENTRE'S EMBED IS A DIV AND A SCRIPT, and the script does one thing: it puts an iframe of
 * `EAuthSealApi/seal?token=…&lang=…&pos=…` on the page, 120×44, fixed 18px from the corner the div's
 * `data-position` names, and resizes it to whatever size the frame posts (`{sbcSeal: true, width,
 * height}`) when its card opens. Read on 13 October 2026 from
 * https://eauthenticate.saudibusiness.gov.sa/EAuthSealApi/seal.js, the same bytes the reviewer fetched
 * that day (Last-Modified 23 July 2026).
 *
 * So the site renders that iframe itself and loads no script of the centre's. A third party's script
 * runs with the page's own rights, on every page, and `mokawlon_uid` — the signed-in phone number — is a
 * cookie script can read; a cross-origin frame can read nothing of the page. The seal the visitor sees,
 * and the verification it links to, are the centre's own page either way. If the centre changes its
 * embed, read seal.js again: this is a copy of what it does, and nothing tells us when it changes.
 *
 * WHAT IT COSTS is the centre's to change, and it does. Measured by the reviewer in Chromium and WebKit, a
 * first page view fetched 110,377 bytes on 13 October 2026, Google's fonts among them, and 77,865 on 14
 * October, after the centre redesigned the page overnight with fonts of its own: the frame's document,
 * `no-store` and so fetched again on every full page load, its emblem and its logo. The page's load event
 * waited about a second for it, and `loading="lazy"` changed nothing, because the frame is fixed and always
 * in view. So the frame mounts after the page's own load (`whenPageLoaded`), and the server's HTML carries
 * it inside <noscript> for a browser that runs no script.
 */

/** The centre's origin: the frame's, and the only one whose messages resize it. */
export const SBC_SEAL_ORIGIN = "https://eauthenticate.saudibusiness.gov.sa";

/** The owner's token, as the centre issued it in the embed code. Public: the embed puts it in the page. */
export const SBC_SEAL_TOKEN = "aTNQNFVxTTJTOG1VVW56bXBoa3d0Zz09";

/** The corner the embed code names. */
export const SBC_SEAL_POSITION = "bottom-left";

/** The badge's size before the frame says otherwise, as seal.js sets it. */
export const SBC_SEAL_SIZE = { width: 120, height: 44 } as const;

/** How far from the corner the badge sits, as seal.js places it. */
export const SBC_SEAL_INSET = 18;

/**
 * What the end of every page leaves free under the badge: its inset, its height and a gap of 18. The
 * badge is fixed, so at the end of a page nothing scrolls out from under it; without this the footer's
 * last row, «تقديم شكوى» in it, sat under the badge on every page (the reviewer, 13 October 2026).
 */
export const SBC_SEAL_CLEARANCE = SBC_SEAL_INSET + SBC_SEAL_SIZE.height + 18;

/**
 * The largest size a message may set, in either dimension. seal.js takes any number the frame posts. The open
 * card posts 322×625, measured in Chromium and WebKit, by hover on a desktop and by a tap on a phone (14 October
 * 2026; the reviewer measured 288×511 the day before), and 600, the first bound, cut 25 pixels off it. 720 leaves
 * room above that; a frame that asks for more is held to it.
 */
export const SBC_SEAL_MAX = 720;

/**
 * The frame's sandbox. Without one, a click inside the frame lets it send our tab anywhere, on every
 * page. With these four the seal works as it does unsandboxed (the reviewer, 13 October 2026, Chromium
 * and WebKit): scripts run its card; `allow-same-origin` keeps the frame its own origin, without which
 * every resize arrives from origin `null` and is refused; and «عرض التحقق» opens the certificate in a
 * window of its own, outside the sandbox. Not granted: navigating our tab, forms, downloads, dialogs.
 */
export const SBC_SEAL_SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";

/**
 * Where the badge does not show, a route and everything under it. The moderators' console: nobody there
 * needs a trust badge, and it keeps a third party's frame off it. The full-screen map: the badge's corner
 * is the listing sheet's at every rest, and the sheet's own row cannot give up the badge's width on a
 * phone. Both are this session's decisions (14 October 2026), the owner's to overturn; every other page
 * shows it.
 */
export const SBC_SEAL_HIDDEN_ON = ["/admin", "/properties/map"];

/** How long the badge waits for the page's own load before mounting anyway: a request that never ends must not hide it. */
export const SBC_SEAL_LOAD_WAIT_MS = 4000;

/** Whether the badge shows on [pathname]. */
export function sealShownOn(pathname: string): boolean {
  return !SBC_SEAL_HIDDEN_ON.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

/** The frame's address, as seal.js builds it: the token, the page's language, and top or bottom. */
export function sealFrameUrl(lang = "ar"): string {
  const vertical = SBC_SEAL_POSITION.includes("bottom") ? "bottom" : "top";
  return `${SBC_SEAL_ORIGIN}/EAuthSealApi/seal?token=${encodeURIComponent(SBC_SEAL_TOKEN)}`
    + `&lang=${encodeURIComponent(lang.slice(0, 2))}&pos=${vertical}`;
}

/**
 * The size a message asks the seal to take, or null when the message is not the seal's.
 *
 * seal.js matches the sender against its frames and nothing else. This also requires the centre's
 * origin, a size that is a number of pixels, and no more than SBC_SEAL_MAX, so no other frame or window
 * can resize the badge, and the badge cannot be made to cover the page.
 */
export function sealSizeFrom(
  event: { origin: string; source: unknown; data: unknown },
  frameWindow: unknown,
): { width?: number; height?: number } | null {
  if (event.origin !== SBC_SEAL_ORIGIN || frameWindow == null || event.source !== frameWindow) return null;
  const data = event.data as { sbcSeal?: unknown; width?: unknown; height?: unknown } | null;
  if (data === null || typeof data !== "object" || data.sbcSeal !== true) return null;
  const px = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), SBC_SEAL_MAX) : undefined;
  const width = px(data.width), height = px(data.height);
  return width === undefined && height === undefined ? null : { width, height };
}

/**
 * The seal's resize, wired: every message [target] hears that sealSizeFrom accepts from the frame
 * [frameWindow] names at that moment goes to [apply]. Returns the unhook. The component's effect is this
 * call and nothing else, so what the effect does is tested here.
 */
export function listenForSealSize(
  target: Pick<EventTarget, "addEventListener" | "removeEventListener">,
  frameWindow: () => unknown,
  apply: (size: { width?: number; height?: number }) => void,
): () => void {
  const onMessage = (event: Event) => {
    const next = sealSizeFrom(event as MessageEvent, frameWindow());
    if (next) apply(next);
  };
  target.addEventListener("message", onMessage);
  return () => target.removeEventListener("message", onMessage);
}

/**
 * Runs [mount] once the page's own load is over — at once, if it already is — or after [waitMs] if the
 * load never ends. Returns the cancel.
 */
export function whenPageLoaded(
  doc: { readyState: string },
  win: Pick<EventTarget, "addEventListener" | "removeEventListener">,
  mount: () => void,
  waitMs = SBC_SEAL_LOAD_WAIT_MS,
): () => void {
  if (doc.readyState === "complete") {
    mount();
    return () => {};
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    win.removeEventListener("load", run);
    clearTimeout(timer);
  };
  function run() {
    stop();
    mount();
  }
  win.addEventListener("load", run);
  timer = setTimeout(run, waitMs);
  return stop;
}
