// منصة مقاولون — the inbox's older pages, as the app loads them (notifications_page.dart `onScroll` → NotificationsCubit
// .loadMore, `_ListFooter`): the page added under the rest, the ask that renews a lapsed sign-in once, the watch on the list's
// end, and the footer's words, each held to the Dart.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NEAR_END_PX, NOTICE_PAGE_SIZE, appendOlder, withMarks, type NoticePage } from "@/lib/models/noticePages";
import { NOTICE_COPY } from "@/lib/models/noticeActions";
import { askOlder } from "@/components/me/notifications/olderNotices";
import { NoticesEnd, watchEnd, type ObserverClass } from "@/components/me/notifications/NoticesEnd";

const ROOT = join(__dirname, "..", "..", "..", "..");
const PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/notifications_page.dart"), "utf8");
const CUBIT = readFileSync(join(ROOT, "mobile-app/lib/logic/notifications_cubit/notifications_cubit.dart"), "utf8");

const view = (id: string, read = false) => ({ id, title: id, body: "", type: "system", read, createdAtMs: null, href: null, gone: false, opens: false, reply: false });

describe("the app's words and numbers", () => {
  it("«إعادة المحاولة» is the footer's (`_ListFooter`), the ask comes within the app's two hundred pixels, and a failed page holds the scroll", () => {
    const footer = PAGE.slice(PAGE.indexOf("class _ListFooter extends StatelessWidget"));
    expect(footer.slice(0, footer.indexOf("\n}\n"))).toContain(`label: Text('${NOTICE_COPY.retry}'`);
    expect(PAGE).toContain(`position.pixels >= position.maxScrollExtent - ${NEAR_END_PX}`);
    expect(PAGE).toMatch(/if \(notificationsCubit\.pageFailed\) return;/);
    // The footer words its failure as the page's other failures: arabicNotificationsError (noticeErrorText, pinned case by case
    // in notificationsInbox.test.ts), after its spinner.
    expect(PAGE).toMatch(/error:\s*pageError == null \? null : arabicNotificationsError\(pageError\)/);
    expect(PAGE).toMatch(/onRetry: \(\) => notificationsCubit\.loadMore\(\)/);
    // One page out at a time, none once the list is complete.
    expect(CUBIT).toMatch(/if \(phone\.isEmpty \|\| completed \|\| _loadingMore \|\| _loadingFirstPage\) return;/);
  });

  it("each page is the app's twenty, the first and every older one: NotificationsInbox.pageSize, sent as K1's limit for both", () => {
    const inbox = readFileSync(join(ROOT, "mobile-app/lib/data/api/notifications_inbox.dart"), "utf8");
    const size = /abstract class NotificationsInbox \{[^}]*?static const int pageSize = (\d+);/.exec(inbox);
    expect(size, "the app's inbox names its page size").not.toBeNull();
    expect(NOTICE_PAGE_SIZE).toBe(Number(size![1]));
    // One count for both pages: the API's inbox sends it as the limit, with the cursor only for an older page.
    expect(inbox).toContain("static const int pageSize = NotificationsInbox.pageSize;");
    expect(inbox).toMatch(/'limit': '\$pageSize',\s*if \(after is String && after\.isNotEmpty\) 'cursor': after,/);
    // The cubit reads the first page and each older one through that same fetch.
    expect(CUBIT).toContain("await _inbox.fetchPage(phone: phone);");
    expect(CUBIT).toContain("await _inbox.fetchPage(phone: phone, startAfter: cursor);");
    // The site's page asks K1 for that count for both (its read is held to K1's values in notificationsInbox.test.ts).
    const site = readFileSync(join(ROOT, "webapp/src/app/me/notifications/(inbox)/page.tsx"), "utf8");
    expect(site.match(/limit: NOTICE_PAGE_SIZE/g)).toHaveLength(1);
    expect(site).not.toMatch(/limit: \d/);
  });
});

describe("appendOlder (the cubit's `_mergeAll` for a next page)", () => {
  it("adds the page under the rows in its order; a row already drawn keeps its place and what was done to it, and no row comes twice", () => {
    const rows = [view("a", true), view("b")];
    expect(appendOlder(rows, [view("c"), view("a"), view("d"), view("c")]).map((n) => [n.id, n.read]))
      .toEqual([["a", true], ["b", false], ["c", false], ["d", false]]);
    expect(appendOlder(rows, [])).toEqual(rows);
    expect(appendOlder(rows, []), "a new list, never the one drawn").not.toBe(rows);
  });
});

describe("withMarks (the cubit's `_withMarks`, a8e0c971)", () => {
  it("a row marked here is drawn read whatever the page says; the rest as the page says them; no marks, the page itself", () => {
    const page = [view("a"), view("b"), view("c", true)];
    const kept = withMarks(page, new Set(["a", "c", "z"]));
    expect(kept.map((n) => [n.id, n.read])).toEqual([["a", true], ["b", false], ["c", true]]);
    // A row the marks do not change is the page's own: one read already, or one never marked.
    expect(kept[1]).toBe(page[1]);
    expect(kept[2]).toBe(page[2]);
    expect(withMarks(page, new Set())).toBe(page);
    expect(page[0].read, "the page's rows are not changed in place").toBe(false);
    // The cubit keeps the ids its marks named and draws each page through them, the first and the next.
    expect(CUBIT).toMatch(/!n\.read && _markedRead\.contains\(n\.id\) \? n\.copyWith\(read: true\) : n/);
    expect(CUBIT).toMatch(/notifications = _withMarks\(_visible\(page\.notifications\)\);/);
    expect(CUBIT).toMatch(/for \(final NotificationModel item in _withMarks\(incoming\)\)/);
  });
});

describe("askOlder: the page's own read, as the app's ApiClient asks K1", () => {
  const page: NoticePage = { rows: [view("x")], next: "c2" };
  it("a page comes back as it came, asked once by the cursor", async () => {
    const more = vi.fn(async () => page);
    const renew = vi.fn(async () => ({ ok: true }));
    expect(await askOlder(more, "c1", renew)).toBe(page);
    expect(more.mock.calls).toEqual([["c1"]]);
    expect(renew).not.toHaveBeenCalled();
  });

  it("refused for a lapsed sign-in: one refresh, then the same page asked once more; a refresh refused leaves the refusal", async () => {
    const answers: NoticePage[] = [{ failed: "unauthenticated" }, page];
    const more = vi.fn(async () => answers.shift()!);
    const renew = vi.fn(async () => ({ ok: true }));
    expect(await askOlder(more, "c1", renew)).toBe(page);
    expect([more.mock.calls, renew.mock.calls.length]).toEqual([[["c1"], ["c1"]], 1]);
    const still = vi.fn(async (): Promise<NoticePage> => ({ failed: "unauthenticated" }));
    expect(await askOlder(still, "c1", async () => ({ ok: false }))).toEqual({ failed: "unauthenticated" });
    expect(still).toHaveBeenCalledTimes(1);
    // A refresh that threw is one that did not renew.
    expect(await askOlder(still, "c1", async () => { throw new Error("no answer"); })).toEqual({ failed: "unauthenticated" });
    // Renewed and refused again: that refusal stands, with no second refresh.
    const renewOnce = vi.fn(async () => ({ ok: true }));
    expect(await askOlder(still, "c1", renewOnce)).toEqual({ failed: "unauthenticated" });
    expect(renewOnce).toHaveBeenCalledTimes(1);
  });

  it("any other failure is the read's own and comes back as it is, with no refresh; a call with no answer is the app's `unavailable`", async () => {
    const renew = vi.fn(async () => ({ ok: true }));
    for (const failed of ["internal", "bad_cursor"]) expect(await askOlder(async () => ({ failed }), "c1", renew)).toEqual({ failed });
    expect(await askOlder(async () => { throw new TypeError("Failed to fetch"); }, "c1", renew)).toEqual({ failed: "unavailable" });
    expect(renew).not.toHaveBeenCalled();
  });
});

describe("watchEnd: the list's end, watched within the app's two hundred pixels", () => {
  function fakeObserver() {
    const made: Array<{ report: (e: Array<{ isIntersecting: boolean }>) => void; options: { rootMargin: string }; seen: Element[]; gone: boolean }> = [];
    const IO = class {
      entry: (typeof made)[number];
      constructor(report: (e: Array<{ isIntersecting: boolean }>) => void, options: { rootMargin: string }) {
        this.entry = { report, options, seen: [], gone: false };
        made.push(this.entry);
      }
      observe(el: Element) { this.entry.seen.push(el); }
      disconnect() { this.entry.gone = true; }
    } as unknown as ObserverClass;
    return { made, IO };
  }
  it("asks when the end comes into the viewport's bottom two hundred pixels, not before, and the watch ends when it is stopped", () => {
    const { made, IO } = fakeObserver();
    const el = {} as Element;
    const near = vi.fn();
    const stop = watchEnd(el, near, IO);
    expect(made.map((m) => [m.options.rootMargin, m.seen])).toEqual([[`0px 0px ${NEAR_END_PX}px 0px`, [el]]]);
    made[0].report([{ isIntersecting: false }]);
    expect(near).not.toHaveBeenCalled();
    made[0].report([{ isIntersecting: false }, { isIntersecting: true }]);
    expect(near).toHaveBeenCalledTimes(1);
    stop();
    expect(made[0].gone).toBe(true);
  });

  it("a browser with no IntersectionObserver gets no watch, and nothing breaks", () => {
    const near = vi.fn();
    const stop = watchEnd({} as Element, near, undefined);
    stop();
    expect(near).not.toHaveBeenCalled();
  });
});

describe("NoticesEnd: the footer under the last page", () => {
  const draw = (p: Partial<Parameters<typeof NoticesEnd>[0]>) =>
    renderToStaticMarkup(createElement(NoticesEnd, { armed: false, busy: false, failed: null, onNear: () => {}, onRetry: () => {}, ...p }));
  const text = (html: string) => html.replace(/<[^>]+>/g, "");

  it("while a page is out: the shapes of the rows it brings, said once as loading, and no failure", () => {
    const html = draw({ busy: true, failed: "unavailable" });
    expect(html).toContain('role="status"');
    expect(html.match(/class="rise-in card /g)).toHaveLength(2);
    expect(text(html)).toBe("جارٍ التحميل…");
  });

  it("after a failure: its sentence, as the app's page words it, and «إعادة المحاولة»", () => {
    expect(text(draw({ failed: "unavailable" }))).toBe("تعذر الاتصال بالإنترنت، حاول مرة أخرىإعادة المحاولة");
    expect(text(draw({ failed: "internal" }))).toBe("حدث خطأ، حاول مرة أخرىإعادة المحاولة");
    expect(text(draw({ failed: "unauthenticated" }))).toBe("لا تملك صلاحية عرض الإشعارات" + "إعادة المحاولة");
  });

  it("armed or at rest: only the watched end, saying nothing", () => {
    for (const armed of [true, false]) {
      const html = draw({ armed });
      expect(text(html)).toBe("");
      expect(html).not.toContain("role=");
    }
  });
});
