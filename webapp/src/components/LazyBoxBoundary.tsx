// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { Component, type ReactNode } from "react";

/**
 * A box whose code is fetched the first time it is wanted (`next/dynamic` is `React.lazy`) cannot be drawn if that fetch fails,
 * and a failed lazy import is rethrown while the page renders, to the nearest error boundary: with none in between, to the route's
 * `error.tsx`, which replaces the WHOLE page by its error screen. This is that boundary, for the rating boxes (the finished plan's
 * card and the hired card): on a failure it draws nothing and calls `onFailed` once, and the opener closes the box (which also ends
 * the button's spinner) and says its own sentence.
 *
 * It is not a retry. The bundler never fetches a chunk that failed again, and React keeps the lazy's rejection, so rendering the box
 * again fails at once, in the same way. So a press after a failure (`open` turning true again) renders the box once more, which
 * fails at once and says its sentence again, instead of leaving a press that does nothing. Anything else the box throws while it
 * renders lands here too, and is said the same way: the page stays.
 */
export class LazyBoxBoundary extends Component<{ open: boolean; onFailed: () => void; children?: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(): void {
    this.props.onFailed();
  }

  componentDidUpdate(before: { open: boolean }): void {
    if (this.state.failed && this.props.open && !before.open) this.setState({ failed: false });
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
