// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The inbox's motions play (N10's look pass, seen in a browser): Tailwind's `scale-*`, `translate-*` and `rotate-*` write the
// `scale`, `translate` and `rotate` properties, not `transform`, so a class that moves one of them under an arbitrary
// `transition-[…]` must name it there, or the move lands in one frame. Measured before this pin: the unread dot vanished in one
// frame where it was to shrink, the row jumped where it was to lift, the × snapped where it was to turn.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..", "..");
const FILES = [
  "components/me/NotificationList.tsx",
  "components/me/notifications/NoticesEnd.tsx",
  "components/me/notifications/MarkAllButton.tsx",
  "components/me/notifications/InboxMessage.tsx",
  "components/me/notifications/NoticeIcon.tsx",
  "components/me/notifications/NoticeSkeletons.tsx",
  "components/me/notifications/NotificationsBell.tsx",
];
/** Every class string in a file: className="…" and className={`…`}, the template's own conditional parts included. */
const classes = (src: string) => [...src.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => m[1] ?? m[2]);
/** The properties an arbitrary transition names, or null for none (`transition-transform` names all four itself). */
const transitioned = (cls: string) => cls.match(/(?:^|\s)transition-\[([^\]]+)\]/)?.[1].split(",") ?? null;
const MOVES = { scale: /(?:^|[\s:"])-?scale-/, translate: /(?:^|[\s:"])-?translate-/, rotate: /(?:^|[\s:"])-?rotate-/ } as const;

describe("the inbox's transitions name what they move", () => {
  const all = FILES.flatMap((f) => classes(readFileSync(join(SRC, f), "utf8")).map((c) => ({ f, c })));

  it("finds the inbox's moving classes: the row's lift, its dot, its ×, «تحديد الكل كمقروء», the footer's retry", () => {
    const moving = all.filter(({ c }) => transitioned(c) !== null && Object.values(MOVES).some((re) => re.test(c)));
    expect(moving.length).toBeGreaterThanOrEqual(5);
  });

  it("an arbitrary transition names scale, translate and rotate wherever its class moves them", () => {
    for (const { f, c } of all) {
      const named = transitioned(c);
      if (named === null) continue;
      for (const [prop, re] of Object.entries(MOVES)) if (re.test(c)) expect(named, `${f}: ${c.slice(0, 120)}`).toContain(prop);
    }
  });
});
