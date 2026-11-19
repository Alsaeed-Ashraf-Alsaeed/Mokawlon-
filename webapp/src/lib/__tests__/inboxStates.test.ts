// منصة مقاولون — the inbox's first page has the app's own states (notifications_page.dart): seven rows shaped like the notices
// while it loads, and on a failure the app's placeholder with its sentence and «إعادة المحاولة», both inside the inbox's shell.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Effects are recorded, not run, so the boundary can be called as the function it is and its log run by hand.
const effects = vi.hoisted(() => ({ run: [] as Array<() => void> }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useEffect: (effect: () => void) => {
    effects.run.push(effect);
  },
}));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { title: string; children?: unknown }) { return p.children ?? null; },
}));

import Loading from "@/app/me/notifications/(inbox)/loading";
import InboxError from "@/app/me/notifications/(inbox)/error";
import InboxLayout from "@/app/me/notifications/(inbox)/layout";
import { MeShell } from "@/components/me/MeShell";
import { MarkAllButton } from "@/components/me/notifications/MarkAllButton";
import { INBOX_MESSAGE_CSS, InboxMessage } from "@/components/me/notifications/InboxMessage";
import { FIRST_PAGE_SKELETONS } from "@/components/me/notifications/NoticeSkeletons";
import { FIRST_PAGE_FAILED, NOTICE_COPY, noticeErrorText } from "@/lib/models/noticeActions";

const SRC = join(__dirname, "..", "..");
const APP = join(SRC, "..", "..", "mobile-app", "lib");
const PAGE = readFileSync(join(APP, "ui/pages/notifications_page.dart"), "utf8");
const EMPTY_STATE = readFileSync(join(APP, "ui/widgets/empty_state.dart"), "utf8");
const INBOX = join(SRC, "app/me/notifications");

/** What a reader reads: the markup's words, the hoisted sheet's rules left out. */
const words = (html: string) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "");
const count = (html: string, s: string) => html.split(s).length - 1;

type El = { type: unknown; props: Record<string, unknown> };
function find(node: unknown, pick: (el: El) => boolean): El[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pick));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const el = node as El;
  return [...(pick(el) ? [el] : []), ...find(el.props.children, pick)];
}

afterEach(() => {
  effects.run.length = 0;
  vi.restoreAllMocks();
});

describe("while the first page loads", () => {
  it("seven rows shaped like the notices, the app's SkeletonList count, said once as loading", () => {
    const loading = /if \(state is NotificationsLoadingState\) \{[\s\S]*?return SkeletonList\(\s*count: (\d+),\s*itemHeight: 76\.h,/.exec(PAGE);
    expect(loading, "the app's loading state is a SkeletonList").not.toBeNull();
    expect(FIRST_PAGE_SKELETONS).toBe(Number(loading![1]));
    const html = renderToStaticMarkup(Loading() as ReactElement);
    expect(count(html, 'data-notice-skeleton=""')).toBe(7);
    // Each row as the list's: the card rising in its place of the stagger, the type's tile, then three lines.
    expect(count(html, 'class="rise-in card flex items-start gap-3 p-5 ps-6"')).toBe(7);
    expect(count(html, "size-10 shrink-0 rounded-[11px]")).toBe(7);
    expect(count(html, 'role="status"')).toBe(1);
    expect(words(html)).toBe("جارٍ التحميل…");
    // The list's own layout ahead of the rows, so nothing moves when they land: the mark-all's place, the first day's pill.
    expect(count(html, "h-8 w-40")).toBe(1);
    expect(count(html, "h-6 w-16")).toBe(1);
  });
});

describe("a first page that failed", () => {
  it("the app's placeholder: no connection on the error's disc, the sentence for a failure it cannot name, «إعادة المحاولة»", () => {
    expect(PAGE).toMatch(/if \(state is NotificationsErrorState\) \{\s*return _NotificationsMessage\(\s*icon: Icons\.wifi_off_rounded,\s*message: arabicNotificationsError\(state\.error\),\s*onRetry: onRefresh,\s*\);/);
    // The site's server read tells the browser nothing but a digest: the app's default sentence.
    expect(PAGE).toMatch(/default:\s*return 'حدث خطأ، حاول مرة أخرى';/);
    expect(noticeErrorText(FIRST_PAGE_FAILED)).toBe("حدث خطأ، حاول مرة أخرى");
    const html = renderToStaticMarkup(createElement(InboxError, { error: Object.assign(new Error("x"), { digest: "d1" }), retry: () => {} }));
    // «تحديد الكل كمقروء» first, in the bar the app keeps over this state too; at rest until the bell counts something.
    expect(words(html)).toBe("تحديد الكل كمقروء" + "حدث خطأ، حاول مرة أخرى" + "إعادة المحاولة");
    expect(count(html, 'disabled=""')).toBe(1);
    expect(html).toContain('data-inbox-message="error"');
    expect(html).toContain('data-glyph="wifi_off_rounded"');
    expect(count(html, 'role="alert"')).toBe(1);
    expect(html).not.toContain("x</");
  });

  it("«إعادة المحاولة» reads the first page again (the app's onRefresh): the boundary hands the router's `retry`, and logs the digest", () => {
    const retry = vi.fn();
    const drawn = InboxError({ error: Object.assign(new Error("the read failed"), { digest: "d2" }), retry }) as unknown as El;
    const [message] = find(drawn, (e) => e.type === InboxMessage);
    expect(message.props).toEqual({ glyph: "wifi_off_rounded", message: "حدث خطأ، حاول مرة أخرى", onRetry: retry });
    // Above it the bar's «تحديد الكل كمقروء» with no row: it wakes on the bell's count alone (K5 marks them all).
    const [bar] = find(drawn, (e) => e.type === MarkAllButton);
    expect(bar.props).toEqual({});
    const order = (drawn.props.children as El[]).map((c) => (find(c, (e) => e.type === MarkAllButton).length ? "bar" : c.type === InboxMessage ? "message" : "?"));
    expect(order).toEqual(["bar", "message"]);
    // The app: the pushed page's AppBar keeps the action over its error state, as over every other.
    expect(PAGE).toMatch(/actions: <Widget>\[_MarkAllAction\(onMarkAll: markAllAsRead\)\]/);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const effect of effects.run) effect();
    expect(logged).toHaveBeenCalledWith("inbox: the first page failed", "d2");
  });
});

describe("the placeholder (`_NotificationsMessage` over AppEmptyState)", () => {
  const button = (el: unknown) => find(el, (e) => e.type === "button");

  it("a retry is passed only on a failure, and is what turns it to the error's tone; pressed, it asks again", () => {
    expect(PAGE).toMatch(/actionLabel: onRetry == null \? null : 'إعادة المحاولة',\s*onAction: onRetry == null \? null : \(\) => onRetry!\(\),\s*tone: onRetry == null \? EmptyStateTone\.neutral : EmptyStateTone\.error,/);
    // The error's red is the site's danger token, the app's #C62828.
    expect(EMPTY_STATE).toContain("tone == EmptyStateTone.error ? const Color(0xFFC62828) : AppTheme.accent");
    expect(readFileSync(join(SRC, "app/globals.css"), "utf8")).toMatch(/--color-danger: #c62828;/i);

    const neutral = renderToStaticMarkup(createElement(InboxMessage, { glyph: "notifications_off_outlined", message: NOTICE_COPY.empty }));
    expect(words(neutral)).toBe("لا توجد إشعارات");
    expect(neutral).toContain('data-inbox-message="neutral"');
    expect(neutral).toContain("bg-tint text-accent");
    expect(neutral).not.toContain("<button");
    expect(neutral).not.toContain("role=");

    const onRetry = vi.fn();
    const failed = renderToStaticMarkup(createElement(InboxMessage, { glyph: "wifi_off_rounded", message: "m", onRetry }));
    expect(failed).toContain("bg-danger/8 text-danger");
    expect(failed).not.toContain("bg-tint text-accent");
    const [press] = button(InboxMessage({ glyph: "wifi_off_rounded", message: "m", onRetry }));
    (press.props.onClick as () => void)();
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(button(InboxMessage({ glyph: "notifications_off_outlined", message: "m" }))).toEqual([]);
  });

  it("the disc settles in with the app's overshoot, and nothing moves under reduced motion", () => {
    expect(EMPTY_STATE).toMatch(/duration: AppMotion\.deliberate,\s*curve: AppMotion\.pop,/);
    expect(INBOX_MESSAGE_CSS).toContain("var(--duration-deliberate) var(--ease-pop)");
    const [, still] = INBOX_MESSAGE_CSS.split("@media (prefers-reduced-motion: no-preference)");
    expect(still, "the animation is only under no-preference").toContain("animation: mk-inbox-disc");
    expect(INBOX_MESSAGE_CSS.split("@media")[0]).not.toContain("animation:");
  });
});

describe("the states wrap the inbox alone, inside its shell", () => {
  it("the group's layout draws «الإشعارات» around page, skeleton and failure; the project door beside it is under none of them", () => {
    const shell = InboxLayout({ children: "ROWS" }) as unknown as El;
    expect(shell.type).toBe(MeShell);
    expect(shell.props).toEqual({ title: "الإشعارات", children: "ROWS" });
    for (const f of ["layout.tsx", "loading.tsx", "error.tsx", "page.tsx"]) expect(existsSync(join(INBOX, "(inbox)", f)), f).toBe(true);
    // Above the door, or beside it, a skeleton of the inbox would stand in while the door reads; the app keeps the row in view.
    for (const f of ["layout.tsx", "loading.tsx", "error.tsx", "page.tsx", "project/[id]/loading.tsx", "project/[id]/error.tsx"])
      expect(existsSync(join(INBOX, f)), f).toBe(false);
    expect(existsSync(join(INBOX, "project/[id]/page.tsx"))).toBe(true);
    // The boundary is a client component, as Next requires, and the shell stays the server's.
    expect(readFileSync(join(INBOX, "(inbox)/error.tsx"), "utf8")).toMatch(/^(\/\/[^\n]*\n)*"use client";/);
  });
});
