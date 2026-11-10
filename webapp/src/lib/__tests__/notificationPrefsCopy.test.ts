// منصة مقاولون — the notification switches' words are the app's (NotificationChannel's `label` and `description` in
// notification_prefs.dart), read from the Dart rather than restated. The first switch's changed on 10 Nov 2026, when
// publishing a project began to tell every contractor (0392; the owner: "if any user published a job or a project you
// have to notify all the contractors about it too") instead of up to 25 in the matching trades.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CHANNELS, CHANNEL_DESCRIPTION, CHANNEL_LABEL } from "@/lib/prefs";

const dart = readFileSync(
  join(__dirname, "..", "..", "..", "..", "mobile-app/lib/logic/notifications_prefs/notification_prefs.dart"),
  "utf8",
);

/** `case NotificationChannel.<c>: return '<words>';` inside the getter named `head`, one entry per case. */
function getter(head: string): Map<string, string> {
  const start = dart.indexOf(head);
  expect(start, head).toBeGreaterThan(-1);
  const body = dart.slice(start, dart.indexOf("\n  }", start));
  return new Map([...body.matchAll(/case NotificationChannel\.(\w+):\s*return '([^']*)';/g)].map((m) => [m[1], m[2]]));
}

describe("the notification switches say what the app's say", () => {
  const label = getter("String get label {");
  const description = getter("String get description {");

  it("the same four channels, in the app's order", () => {
    expect([...label.keys()]).toEqual([...CHANNELS]);
    expect([...description.keys()]).toEqual([...CHANNELS]);
  });

  it("each switch's name and line, word for word", () => {
    for (const c of CHANNELS) {
      expect(CHANNEL_LABEL[c], c).toBe(label.get(c));
      expect(CHANNEL_DESCRIPTION[c], c).toBe(description.get(c));
    }
  });

  it("the new-projects switch is about every project now, not the contractor's trades", () => {
    expect(CHANNEL_LABEL.matchingProjects).toBe("مشاريع جديدة");
    expect(CHANNEL_DESCRIPTION.matchingProjects).toBe("يصلك إشعار عند نشر أي مشروع جديد على المنصة");
    for (const old of ["تناسب تخصصك", "في أحد تخصصاتك"]) {
      expect(Object.values(CHANNEL_LABEL).join(" ") + Object.values(CHANNEL_DESCRIPTION).join(" ")).not.toContain(old);
    }
  });
});
