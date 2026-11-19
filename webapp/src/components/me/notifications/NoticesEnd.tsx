// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef } from "react";
import { NoticeSkeletons } from "./NoticeSkeletons";
import { NEAR_END_PX } from "@/lib/models/noticePages";
import { NOTICE_COPY, noticeErrorText } from "@/lib/models/noticeActions";

type Seen = { isIntersecting: boolean };
type Observer = { observe(el: Element): void; disconnect(): void };
export type ObserverClass = new (report: (entries: Seen[]) => void, options: { rootMargin: string }) => Observer;

/**
 * Calls `near` when `el` comes within NEAR_END_PX of the bottom of the viewport, as the app's scroll listener asks for the
 * next page within two hundred pixels of the list's end. A new watch reports where `el` already is, so a page that landed
 * with the end still in view (its rows hidden by a muted channel, say) is followed by the next at once. Returns the
 * watch's end. With no IntersectionObserver in the browser there is no watch, and the rows drawn stay as they are.
 */
export function watchEnd(el: Element, near: () => void, IO: ObserverClass | undefined = globalThis.IntersectionObserver): () => void {
  if (typeof IO !== "function") return () => {};
  const io = new IO((entries) => {
    if (entries.some((e) => e.isIntersecting)) near();
  }, { rootMargin: `0px 0px ${NEAR_END_PX}px 0px` });
  io.observe(el);
  return () => io.disconnect();
}

/**
 * The inbox's end (notifications_page.dart `_ListFooter`, and the scroll listener above it): watched while a next page may
 * be asked (`armed`: there is one, none is out, and the last one did not fail), shapes of the coming rows while one is out
 * (the app's spinner, drawn as the rows it stands for), and after a failure its sentence with «إعادة المحاولة» — no page is
 * asked again until that is pressed, as the app's `pageFailed` holds its scroll listener. Nothing past the last page.
 */
export function NoticesEnd({ armed, busy, failed, onNear, onRetry }: {
  armed: boolean;
  busy: boolean;
  /** The last page's failure, as its code (`noticeErrorText` words it), or null. */
  failed: string | null;
  onNear: () => void;
  onRetry: () => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  // The list's latest asker, so the watch is not built again on every draw of the list: only when it is armed again.
  const latest = useRef(onNear);
  useEffect(() => {
    latest.current = onNear;
  });
  useEffect(() => {
    const el = end.current;
    if (!armed || !el) return;
    return watchEnd(el, () => latest.current());
  }, [armed]);

  return (
    <div data-notices-end="">
      <div ref={end} aria-hidden="true" className="h-px" />
      {busy && <NoticeSkeletons count={2} className="mt-3" />}
      {failed !== null && !busy && (
        <div className="rise-in mt-4 flex flex-col items-center gap-1.5 py-2 text-center">
          <p role="alert" className="text-sm text-ink-muted">
            {noticeErrorText(failed)}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="group inline-flex items-center gap-1.5 rounded-pill px-4 py-1.5 text-sm font-bold text-accent transition-[transform,background-color] duration-fast hover:bg-tint active:scale-95"
          >
            {/* Material's refresh arrow, as the app's TextButton.icon draws it, turning once on hover. */}
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 transition-transform duration-medium ease-pop group-hover:-rotate-180" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7" />
            </svg>
            {NOTICE_COPY.retry}
          </button>
        </div>
      )}
    </div>
  );
}
