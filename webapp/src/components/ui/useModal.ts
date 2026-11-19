// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, type RefObject } from "react";
import { trapFocus } from "./logic";

/**
 * What every modal surface (`Sheet`, `Dialog`) owes the page while it is open:
 *
 *  * the page behind it does not scroll — and does not jump sideways when its
 *    scrollbar goes, because the width it took is given back as padding;
 *  * focus moves into it, Tab and Shift+Tab stay inside it (`trapFocus`), and
 *    Escape closes it;
 *  * when it closes, focus goes back to whatever opened it.
 *
 * Modals stack (a dialog over a sheet): only the top one hears the keyboard.
 */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

export function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.closest("[inert]") && el.getClientRects().length > 0,
  );
}

const stack: symbol[] = [];

export function useModal(open: boolean, onClose: () => void, panel: RefObject<HTMLElement | null>) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const me = Symbol("modal");
    stack.push(me);
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const body = document.body;
    const before = { overflow: body.style.overflow, padding: body.style.paddingInlineEnd };
    const gutter = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (gutter > 0) body.style.paddingInlineEnd = `${gutter}px`;

    // After the panel has mounted and started to arrive.
    const frame = requestAnimationFrame(() => {
      const root = panel.current;
      if (!root || root.contains(document.activeElement)) return;
      const first = root.querySelector<HTMLElement>("[data-autofocus]") ?? focusableIn(root)[0] ?? root;
      first.focus({ preventScroll: true });
    });

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
        return;
      }
      const root = panel.current;
      if (e.key !== "Tab" || !root) return;
      const items = focusableIn(root);
      const to = trapFocus(items.indexOf(document.activeElement as HTMLElement), items.length, e.shiftKey);
      if (items.length === 0) e.preventDefault();
      else if (to !== null) {
        e.preventDefault();
        items[to].focus();
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      stack.splice(stack.indexOf(me), 1);
      body.style.overflow = before.overflow;
      body.style.paddingInlineEnd = before.padding;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, panel]);
}
