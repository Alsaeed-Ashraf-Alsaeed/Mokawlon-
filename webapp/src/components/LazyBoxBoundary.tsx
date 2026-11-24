// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { Component, type ReactNode } from "react";

/**
 * A box whose code is fetched the first time it is wanted (`next/dynamic` is `React.lazy`) cannot be drawn if that fetch fails,
 * and a failed lazy import is rethrown while the page renders, to the nearest error boundary: with none in between, to the route's
 * `error.tsx`, which replaces the WHOLE page by its error screen. This is that boundary, for the rating boxes (the finished plan's
 * card, the hired card and the profile's review form): on a failure it draws nothing and calls `onFailed` once, with the error, and
 * the opener closes the box (which also ends the button's spinner) and says its own sentence, or nothing, where nobody pressed
 * anything. The error also goes to the console, as the site's other boundaries tell it what failed (`app/error.tsx`): the box says
 * the same sentence for a chunk that would not load and for a bug in the box, and that line, with the error handed to `onFailed`,
 * is how a person reading the console, or an error reporter added later, tells the two apart.
 *
 * It is not a retry. The bundler never fetches a chunk that failed again, and React keeps the lazy's rejection, so rendering the box
 * again fails at once, in the same way. So a press after a failure (`open` turning true again) renders the box once more, which
 * fails at once and says its sentence again, instead of leaving a press that does nothing. Anything else the box throws while it
 * renders lands here too, and is said the same way: the page stays.
 */
export class LazyBoxBoundary extends Component<
  { open: boolean; onFailed?: (error: unknown) => void; children?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    // A client chunk's message names no document and no field (the worry in `app/error.tsx`, which logs the digest for a server error).
    console.error("lazy box failed", error instanceof Error ? error.message : error);
    this.props.onFailed?.(error);
  }

  componentDidUpdate(before: { open: boolean }): void {
    if (this.state.failed && this.props.open && !before.open) this.setState({ failed: false });
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
