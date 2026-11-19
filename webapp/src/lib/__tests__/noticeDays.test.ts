// منصة مقاولون — the inbox's day headers (arabic_relative_time.dart `arabicDayLabel`, `dayBucket`; notifications_page.dart
// `_buildList`), counted in Riyadh, and the rows' «منذ …» (the site's arabicRelativeTime), held to the Dart they mirror.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ARABIC_MONTHS, ARABIC_WEEKDAYS, arabicDayLabel, dayBucket, withDayHeaders } from "@/lib/models/noticeDays";

const ROOT = join(__dirname, "../../../..");
const dart = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/notifications/arabic_relative_time.dart"), "utf8");
const page = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/notifications_page.dart"), "utf8");
const list = readFileSync(join(ROOT, "webapp/src/components/me/NotificationList.tsx"), "utf8");

/** A Riyadh wall-clock moment (UTC+3). */
const riyadh = (y: number, mo: number, d: number, h = 12, mi = 0) => Date.UTC(y, mo - 1, d, h - 3, mi);
const NOW = riyadh(2026, 11, 19, 10); // a Thursday

describe("the day headers are the app's", () => {
  it("the weekdays, Monday first, the months, «اليوم» and «أمس»", () => {
    for (const w of ARABIC_WEEKDAYS) expect(dart).toContain(`'${w}',`);
    expect(dart.indexOf(`'${ARABIC_WEEKDAYS[0]}'`)).toBeLessThan(dart.indexOf(`'${ARABIC_WEEKDAYS[6]}'`));
    for (const m of ARABIC_MONTHS) expect(dart).toContain(`'${m}',`);
    expect(dart).toContain("if (daysAgo <= 0) return 'اليوم';");
    expect(dart).toContain("if (daysAgo == 1) return 'أمس';");
    expect(dart).toContain("if (daysAgo < 7) return arabicWeekday(day);");
    expect(page).toContain("rows.add(arabicDayLabel(notification.createdAt, now: now));");
  });

  it("by whole calendar days in Riyadh: 23:00 yesterday is «أمس» two hours before 01:00 today", () => {
    expect(arabicDayLabel(riyadh(2026, 11, 19, 0, 30), NOW)).toBe("اليوم");
    expect(arabicDayLabel(riyadh(2026, 11, 18, 23), riyadh(2026, 11, 19, 1))).toBe("أمس");
    expect(arabicDayLabel(riyadh(2026, 11, 20, 9), NOW)).toBe("اليوم");
    expect(arabicDayLabel(riyadh(2026, 11, 17), NOW)).toBe("الثلاثاء");
    expect(arabicDayLabel(riyadh(2026, 11, 16), NOW)).toBe("الاثنين");
    expect(arabicDayLabel(riyadh(2026, 11, 15), NOW)).toBe("الأحد");
    expect(arabicDayLabel(riyadh(2026, 11, 13), NOW)).toBe("الجمعة");
    expect(arabicDayLabel(riyadh(2026, 11, 12), NOW)).toBe("12 نوفمبر 2026");
    expect(arabicDayLabel(riyadh(2026, 3, 1, 2), NOW)).toBe("1 مارس 2026");
  });

  it("a header wherever the day changes down a newest-first list; a row with no time takes none", () => {
    const rows = [riyadh(2026, 11, 19, 9), riyadh(2026, 11, 19, 1), riyadh(2026, 11, 18, 23), null, riyadh(2026, 11, 1)];
    const out = withDayHeaders(rows, (ms) => ms, NOW);
    expect(out.map((r) => (r.kind === "day" ? r.label : "·"))).toEqual(["اليوم", "·", "·", "أمس", "·", "·", "1 نوفمبر 2026", "·"]);
    expect(dayBucket(riyadh(2026, 11, 18, 23))).toBe(20261118);
    expect(dayBucket(Date.UTC(2026, 10, 18, 21, 30))).toBe(20261119);
  });

  it("the list draws the headers and «منذ …» for each row, the exact time on hover", () => {
    expect(list).toContain("withDayHeaders(visible, (n) => n.createdAtMs ?? null)");
    expect(list).toContain("{arabicRelativeTime(new Date(n.createdAtMs))}");
    expect(list).toContain("title={NOTIFICATION_TIME.format(new Date(n.createdAtMs))}");
  });
});
