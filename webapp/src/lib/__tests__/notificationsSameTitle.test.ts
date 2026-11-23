// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A moderator's bell may hold two or more notices with the SAME title inside one quarter hour (0509, the server half of the owner's
// «alert again», 23 Nov 2026: a moderator who has already READ the quarter hour's digest is told again of the next new submission,
// so the same «مشاريع جديدة بانتظار المراجعة» is a second row, with its own id). The inbox draws each as its own row: keyed by the
// notice's id, never by its title, its type or its place, and a page of older ones adds a row by its id alone.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, prefetch: () => {} }), usePathname: () => "/me/notifications" }));
vi.mock("@/components/me/notifications/notificationChoice", () => ({ loadNotificationEngine: async () => ({}) }));

import { NotificationList } from "@/components/me/NotificationList";
import { viewFromCore, type NotificationView } from "@/lib/models/notification";
import { appendOlder } from "@/lib/models/noticePages";
import { withDayHeaders } from "@/lib/models/noticeDays";

const SRC = join(__dirname, "..", "..");
const DIGEST = "مشاريع جديدة بانتظار المراجعة";
const row = (id: string, minute: number, read = false) => ({
  id, title: DIGEST, body: "وردت طلبات مشاريع جديدة بانتظار المراجعة في قائمة المشاريع.", type: "system", read,
  createdAt: `2026-11-23T10:${String(minute).padStart(2, "0")}:00Z`, targetType: "projectQueue", targetId: null,
});
const A = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a01";
const B = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a02";
const C = "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a03";
/** Newest first, as K1 lists them: the digest read at :02, the next one told again at :07 and a third at :11. */
const views = (): NotificationView[] => [row(C, 11), row(B, 7), row(A, 2, true)].map((n) => viewFromCore(n, { moderator: true }));

describe("two or more notices with one title are as many rows", () => {
  it("each is its own view: the same title, type and place, three ids, the read one still read", () => {
    const v = views();
    expect(v.map((n) => n.title)).toEqual([DIGEST, DIGEST, DIGEST]);
    expect(v.map((n) => n.id)).toEqual([C, B, A]);
    expect(v.map((n) => n.read)).toEqual([false, false, true]);
    expect(new Set(v.map((n) => n.href))).toEqual(new Set(["/admin/projects"]));
  });

  it("the list draws three rows for them, each keyed by its id: no row stands for another with its title", () => {
    const html = renderToStaticMarkup(createElement(NotificationList, { initial: views() }));
    expect(html.split(`>${DIGEST}</p>`).length - 1, "the title is drawn once per row").toBe(3);
    // Each row is a list item; the day header is not one of these.
    const items = html.match(/<li(?![^>]*data-day-header)[^>]*>/g) ?? [];
    expect(items).toHaveLength(3);
    // The rail's unread mark is per row: two unread, one read.
    expect(html.split("إشعار غير مقروء").length - 1).toBe(2);
    expect(html.split("إشعار مقروء").length - 1).toBe(1);
  });

  it("an older page adds a row by its id alone: the same title is a new row, the same id is not", () => {
    const [c, b, a] = views();
    expect(appendOlder([c], [b, a]).map((n) => n.id)).toEqual([C, B, A]);
    // CONTROL: a row already drawn is not drawn twice.
    expect(appendOlder([c, b], [b, a]).map((n) => n.id)).toEqual([C, B, A]);
  });

  it("the day's header does not fold rows: three rows, one header", () => {
    const v = views();
    const out = withDayHeaders(v, (n) => n.createdAtMs, Date.parse("2026-11-23T12:00:00Z"));
    expect(out.filter((x) => x.kind === "item")).toHaveLength(3);
    expect(out.filter((x) => x.kind === "day")).toHaveLength(1);
  });
});

describe("where it is held", () => {
  const list = readFileSync(join(SRC, "components/me/NotificationList.tsx"), "utf8");
  const pages = readFileSync(join(SRC, "lib/models/noticePages.ts"), "utf8");

  it("the row's key is the notice's id; nothing in the list or its pages folds by title, type or place", () => {
    expect(list).toContain('<li key={n.id} className="relative">');
    expect(list).not.toMatch(/new (Set|Map)\([^)]*\.(title|body|targetType|type)\b/);
    expect(pages).toContain("const drawn = new Set(rows.map((n) => n.id));");
    expect(pages).toContain("if (drawn.has(n.id)) continue;");
    expect(pages).not.toMatch(/\.title|targetType/);
  });
});
