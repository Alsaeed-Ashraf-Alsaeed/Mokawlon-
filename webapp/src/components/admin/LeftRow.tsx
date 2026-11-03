// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The sentence of a row that left a queue's list, and where that row stood in the list drawn when it was pressed. */
export interface Left {
  at: number;
  message: string;
  /** A decision that landed (the reports queue's «تم…»): a status, not an alert. */
  done?: boolean;
}

/**
 * A queue's drawn rows, with the sentence of one that left drawn where it stood (rev11's CDB-a, FEATURE REVIEW 12).
 * The moderator pressed at the foot of that card. Above a tall list the sentence was off-screen, 1,811 px at 1280 and
 * 2,812 px at 390 on the complaints register, and what they saw was the card leaving, which is what a decision that
 * landed looks like. In the card's place it is the row their eye is on, and it is scrolled there once, since the rows
 * below move up into the room the card left. The page's new read keeps it at the same place until the next press
 * clears it. A list emptied by it has no place: the half draws the sentence above the empty state, in view.
 */
export function withLeft(drawn: ReactNode[], left: Left | null): ReactNode[] {
  if (!left) return drawn;
  const at = Math.min(Math.max(left.at, 0), drawn.length);
  return [...drawn.slice(0, at), <LeftRow key="left-row" left={left} />, ...drawn.slice(at)];
}

function LeftRow({ left }: { left: Left }) {
  const ref = useRef<HTMLLIElement>(null);
  // Once per sentence: the new read redraws the list under it, and must not pull the view back each time.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center" });
  }, [left.message, left.at]);
  return (
    <li ref={ref} className={`rounded-2xl border border-dashed px-5 py-4 ${left.done ? "border-emerald-300" : "border-red-300"}`}>
      <p role={left.done ? "status" : "alert"} className={`text-sm ${left.done ? "text-emerald-700" : "text-red-700"}`}>
        {left.message}
      </p>
    </li>
  );
}
